const { Server } = require('socket.io');
const { createClient } = require('redis');
const { createAdapter } = require('@socket.io/redis-adapter');
const User = require('../models/user.model');
const Chat = require('../models/chat.model');
const env = require('../config/env');
const { verifyToken } = require('../utils/token');
const { findChatFor, emitToParticipants } = require('../utils/chatAccess');
const {
	setIO,
	setPresenceClient,
	userRoom,
	emitToUser,
	isOnlineAsync,
	markSocketConnected,
	markSocketDisconnected,
} = require('./realtime');
const { createSocketRateLimiter } = require('./rateLimit');
const { createMessage, advanceStatus, reactToMessage, editMessage, deleteMessage } = require('../services/messageService');

const MAX_LENGTH = 4000;

const partnerIdsOf = async (userId) => {
	const chats = await Chat.find({ participants: userId }, { participants: 1 }).lean();
	const set = new Set();
	for (const c of chats) {
		for (const p of c.participants) {
			const id = String(p);
			if (id !== String(userId)) set.add(id);
		}
	}
	return [...set];
};

/**
 * Socket events (client -> server)
 *   newMessage { chatId, message, _id, replyTo?, encrypted?, encryptionIv?, senderPublicKey? }
 *   message_delivered { chatId, messageIds }
 *   messages_read { chatId, messageIds }
 *   message_reaction { chatId, messageId, emoji }
 *   message_edit { chatId, messageId, content, encrypted?, encryptionIv?, senderPublicKey? }
 *   message_delete { chatId, messageId, scope }
 *   typing { chatId } / stopTyping { chatId }
 * Socket events (server -> client)
 *   messageSent, newMessageReceived
 *   messages_status { chatId, messageIds, status }
 *   message_reaction { chatId, messageId, reactions }
 *   message_edited { chatId, messageId, content, editedAt, encrypted?, encryptionIv?, senderPublicKey? }
 *   message_deleted { chatId, messageId, scope, deletedForEveryoneAt? }
 *   message_starred { chatId, messageId, starred }
 *   typing / stopTyping { chatId, senderId }
 *   isOnline { userId, online, lastSeenAt? }, onlineUsers [ids]
 *   user_updated { user }, chat_updated { chat }, chat_removed { chatId }, chat_settings { chatId, pinnedAt, muted, archived }
 */
const setupSocket = (httpServer, options = {}) => {
	const io = new Server(httpServer, {
		cors: { origin: env.clientOrigins, credentials: true },
		pingInterval: 15000,
		pingTimeout: 10000,
	});
	setIO(io);

	const limiter = createSocketRateLimiter(options.rateLimits);
	const pruneTimer = setInterval(() => limiter.prune(), 30_000);
	pruneTimer.unref?.();

	let redisClients = null;
	if (env.redisUrl && !options.disableRedis) {
		const pubClient = createClient({ url: env.redisUrl });
		const subClient = pubClient.duplicate();
		redisClients = { pubClient, subClient };
		io.redisReady = Promise.all([pubClient.connect(), subClient.connect()])
			.then(() => {
				io.adapter(createAdapter(pubClient, subClient));
				setPresenceClient(pubClient);
			})
			.catch((err) => {
				console.error('[socket] Redis adapter failed, using in-memory adapter:', err.message);
			});
	} else {
		setPresenceClient(null);
		io.redisReady = Promise.resolve();
	}

	const origClose = io.close.bind(io);
	io.close = (cb) => {
		clearInterval(pruneTimer);
		setPresenceClient(null);
		const cleanupRedis = async () => {
			if (redisClients) {
				await Promise.allSettled([redisClients.pubClient.quit(), redisClients.subClient.quit()]);
			}
		};
		return origClose((err) => {
			cleanupRedis().finally(() => cb && cb(err));
		});
	};

	io.use((socket, next) => {
		try {
			const payload = verifyToken(socket.handshake.auth?.token);
			socket.data.userId = String(payload.sub);
			next();
		} catch {
			next(new Error('unauthorized'));
		}
	});

	io.on('connection', (socket) => {
		const me = socket.data.userId;
		const connectedAt = new Date();
		socket.join(userRoom(me));

		socket.on('newMessage', async (payload = {}, ack) => {
			const reply = typeof ack === 'function' ? ack : () => {};
			try {
				const content = String(payload.message ?? '').trim();
				if (!content) return reply({ ok: false, error: 'Message is empty' });
				if (content.length > MAX_LENGTH) return reply({ ok: false, error: `Message is too long (max ${MAX_LENGTH} characters)` });

				const rate = limiter.check(me, 'newMessage', content);
				if (!rate.allowed) return reply({ ok: false, error: rate.error, rateLimited: true });

				const chat = await findChatFor(payload.chatId, me);
				if (!chat) return reply({ ok: false, error: 'Chat not found' });

				await createMessage({
					chat,
					senderId: me,
					id: payload._id,
					content,
					replyTo: payload.replyTo || null,
					encrypted: !!payload.encrypted,
					encryptionIv: payload.encryptionIv || '',
					senderPublicKey: payload.senderPublicKey || '',
				});
				reply({ ok: true });
			} catch (err) {
				if (err.status && err.status < 500) return reply({ ok: false, error: err.message });
				console.error('[socket] newMessage failed:', err.message);
				reply({ ok: false, error: 'Could not send the message' });
			}
		});

		const statusHandler = (status) => async (payload = {}) => {
			try {
				const chat = await findChatFor(payload.chatId, me);
				if (!chat || !Array.isArray(payload.messageIds) || !payload.messageIds.length) return;
				await advanceStatus({ chatId: chat._id, receiverId: me, messageIds: payload.messageIds.slice(0, 500), status });
			} catch (err) {
				console.error(`[socket] ${status} failed:`, err.message);
			}
		};
		socket.on('message_delivered', statusHandler('delivered'));
		socket.on('messages_read', statusHandler('read'));

		socket.on('message_reaction', async (payload = {}, ack) => {
			const reply = typeof ack === 'function' ? ack : () => {};
			try {
				const rate = limiter.check(me, 'message_reaction');
				if (!rate.allowed) return reply({ ok: false, error: rate.error, rateLimited: true });

				const chat = await findChatFor(payload.chatId, me);
				if (!chat) return reply({ ok: false, error: 'Chat not found' });
				const { reactions } = await reactToMessage({
					chat,
					userId: me,
					messageId: payload.messageId,
					emoji: payload.emoji,
				});
				reply({ ok: true, reactions });
			} catch (err) {
				if (err.status && err.status < 500) return reply({ ok: false, error: err.message });
				console.error('[socket] message_reaction failed:', err.message);
				reply({ ok: false, error: 'Could not update reaction' });
			}
		});

		socket.on('message_edit', async (payload = {}, ack) => {
			const reply = typeof ack === 'function' ? ack : () => {};
			try {
				const rate = limiter.check(me, 'message_edit');
				if (!rate.allowed) return reply({ ok: false, error: rate.error, rateLimited: true });

				const chat = await findChatFor(payload.chatId, me);
				if (!chat) return reply({ ok: false, error: 'Chat not found' });
				const { dto } = await editMessage({
					chat,
					userId: me,
					messageId: payload.messageId,
					content: payload.content,
					encrypted: !!payload.encrypted,
					encryptionIv: payload.encryptionIv || '',
					senderPublicKey: payload.senderPublicKey || '',
				});
				reply({ ok: true, message: dto });
			} catch (err) {
				if (err.status && err.status < 500) return reply({ ok: false, error: err.message });
				console.error('[socket] message_edit failed:', err.message);
				reply({ ok: false, error: 'Could not edit message' });
			}
		});

		socket.on('message_delete', async (payload = {}, ack) => {
			const reply = typeof ack === 'function' ? ack : () => {};
			try {
				const rate = limiter.check(me, 'message_delete');
				if (!rate.allowed) return reply({ ok: false, error: rate.error, rateLimited: true });

				const chat = await findChatFor(payload.chatId, me);
				if (!chat) return reply({ ok: false, error: 'Chat not found' });
				const res = await deleteMessage({
					chat,
					userId: me,
					messageId: payload.messageId,
					scope: payload.scope || 'me',
				});
				reply({ ok: true, ...res });
			} catch (err) {
				if (err.status && err.status < 500) return reply({ ok: false, error: err.message });
				console.error('[socket] message_delete failed:', err.message);
				reply({ ok: false, error: 'Could not delete message' });
			}
		});

		const typingHandler = (event) => async ({ chatId } = {}) => {
			try {
				if (!limiter.check(me, event).allowed) return;
				const chat = await findChatFor(chatId, me);
				if (chat) {
					emitToParticipants(chat, me, (uid) => emitToUser(uid, event, { chatId: String(chat._id), senderId: me }));
				}
			} catch {
				/* typing is best effort */
			}
		};
		socket.on('typing', typingHandler('typing'));
		socket.on('stopTyping', typingHandler('stopTyping'));

		socket.on('disconnect', async () => {
			try {
				const stillOnline = await markSocketDisconnected(me, socket.id);
				if (stillOnline) return;
				const lastSeenAt = new Date();
				await User.updateOne({ _id: me }, { $set: { lastSeenAt } });
				(await partnerIdsOf(me)).forEach((p) => emitToUser(p, 'isOnline', { userId: me, online: false, lastSeenAt }));
			} catch (err) {
				console.error('[socket] disconnect cleanup failed:', err.message);
			}
		});

		// Register handlers before awaiting so events sent immediately on connect are never lost
		(async () => {
			try {
				const firstApp = await markSocketConnected(me, socket.id);
				const partners = await partnerIdsOf(me);
				if (firstApp) partners.forEach((p) => emitToUser(p, 'isOnline', { userId: me, online: true }));
				const onlineChecks = await Promise.all(partners.map(async (p) => ((await isOnlineAsync(p)) ? p : null)));
				socket.emit('onlineUsers', onlineChecks.filter(Boolean));

				const chats = await Chat.find({ participants: me }, { _id: 1 }).lean();
				for (const chat of chats) await advanceStatus({ chatId: chat._id, receiverId: me, status: 'delivered', beforeDate: connectedAt });
			} catch (err) {
				console.error('[socket] connect setup failed:', err.message);
			}
		})();
	});

	return io;
};

module.exports = setupSocket;
