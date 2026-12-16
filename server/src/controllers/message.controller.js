const mongoose = require('mongoose');
const Chat = require('../models/chat.model');
const Message = require('../models/message.model');
const asyncHandler = require('../utils/asyncHandler');
const HttpError = require('../utils/httpError');
const { isId, requireChatFor } = require('../utils/chatAccess');
const { toMessageDto } = require('../utils/messageDto');
const { kindOfMime } = require('../middleware/upload');
const {
	createMessage,
	advanceStatus,
	reactToMessage,
	editMessage,
	deleteMessage,
	toggleStarMessage,
	REPLY_SELECT,
} = require('../services/messageService');

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// GET /api/messages/:chatId?limit=50&before=<messageId>
const listMessages = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || DEFAULT_LIMIT, 1), MAX_LIMIT);

	const filter = { chat: chat._id, deletedFor: { $ne: req.user._id } };
	if (req.query.before) {
		const cursor = await Message.findOne({ _id: req.query.before, chat: chat._id }, { createdAt: 1 }).lean();
		if (!cursor) throw new HttpError(400, 'Unknown "before" message');
		filter.$or = [{ createdAt: { $lt: cursor.createdAt } }, { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }];
	}
	const page = await Message.find(filter)
		.sort({ createdAt: -1, _id: -1 })
		.limit(limit + 1)
		.populate('replyTo', REPLY_SELECT)
		.lean();
	const hasMore = page.length > limit;
	const messages = page
		.slice(0, limit)
		.reverse()
		.map((m) => toMessageDto(m, req.user._id));
	res.json({ success: true, messages, hasMore });
});

// GET /api/messages/:chatId/search?q=...&limit=20&before=<messageId>
const searchMessages = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const q = String(req.query.q || '').trim().slice(0, 120);
	if (!q) return res.json({ success: true, messages: [], hasMore: false });

	const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), MAX_LIMIT);
	const base = {
		chat: chat._id,
		deletedFor: { $ne: req.user._id },
		deletedForEveryoneAt: null,
		type: 'text',
		encrypted: { $ne: true },
	};
	if (req.query.before) {
		const cursor = await Message.findOne({ _id: req.query.before, chat: chat._id }, { createdAt: 1 }).lean();
		if (!cursor) throw new HttpError(400, 'Unknown "before" message');
		base.$or = [{ createdAt: { $lt: cursor.createdAt } }, { createdAt: cursor.createdAt, _id: { $lt: cursor._id } }];
	}

	let page = await Message.find({ ...base, $text: { $search: q } })
		.sort({ createdAt: -1, _id: -1 })
		.limit(limit + 1)
		.populate('replyTo', REPLY_SELECT)
		.lean();

	if (!page.length) {
		page = await Message.find({ ...base, content: { $regex: escapeRegex(q), $options: 'i' } })
			.sort({ createdAt: -1, _id: -1 })
			.limit(limit + 1)
			.populate('replyTo', REPLY_SELECT)
			.lean();
	}

	const hasMore = page.length > limit;
	const messages = page.slice(0, limit).map((m) => toMessageDto(m, req.user._id));
	res.json({ success: true, messages, hasMore });
});

// PUT /api/messages/read/:chatId
const markChatRead = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const updated = await advanceStatus({ chatId: chat._id, receiverId: req.user._id, status: 'read' });
	res.json({ success: true, updated: updated.length });
});

// POST /api/messages/attachments (multipart: chatId, content?, id?, replyTo?, files[])
const sendAttachments = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.body.chatId, req.user._id);
	const files = req.files || [];
	if (!files.length) throw new HttpError(400, 'Please choose at least one file');
	const attachments = files.map((f) => ({
		url: `/uploads/${f.filename}`,
		name: f.originalname,
		kind: kindOfMime(f.mimetype),
		mimetype: f.mimetype,
		size: f.size,
	}));
	const { dto } = await createMessage({
		chat,
		senderId: req.user._id,
		id: req.body.id,
		content: String(req.body.content || '').trim().slice(0, 4000),
		attachments,
		replyTo: req.body.replyTo || null,
	});
	res.status(201).json({ success: true, message: dto });
});

// PUT /api/messages/:chatId/:messageId/reaction { emoji }
const reactMessage = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const { reactions } = await reactToMessage({
		chat,
		userId: req.user._id,
		messageId: req.params.messageId,
		emoji: req.body?.emoji,
	});
	res.json({ success: true, messageId: req.params.messageId, reactions });
});

// PATCH /api/messages/:chatId/:messageId { content, encrypted?, encryptionIv?, senderPublicKey? }
const editMessageHandler = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const { dto } = await editMessage({
		chat,
		userId: req.user._id,
		messageId: req.params.messageId,
		content: req.body?.content,
		encrypted: !!req.body?.encrypted,
		encryptionIv: req.body?.encryptionIv || '',
		senderPublicKey: req.body?.senderPublicKey || '',
	});
	res.json({ success: true, message: dto });
});

// DELETE /api/messages/:chatId/:messageId?scope=me|everyone
const deleteMessageHandler = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const scope = req.query.scope || req.body?.scope || 'me';
	const result = await deleteMessage({
		chat,
		userId: req.user._id,
		messageId: req.params.messageId,
		scope,
	});
	res.json({ success: true, ...result });
});

// PUT /api/messages/:chatId/:messageId/star
const toggleStarHandler = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const result = await toggleStarMessage({
		chat,
		userId: req.user._id,
		messageId: req.params.messageId,
	});
	res.json({ success: true, ...result });
});

// GET /api/messages/starred
const listStarredMessages = asyncHandler(async (req, res) => {
	const me = new mongoose.Types.ObjectId(String(req.user._id));
	const myChats = await Chat.find({ participants: me }, { _id: 1 }).lean();
	const chatIds = myChats.map((c) => c._id);
	if (!chatIds.length) return res.json({ success: true, messages: [] });

	const rows = await Message.find({
		chat: { $in: chatIds },
		starredBy: me,
		deletedFor: { $ne: me },
		deletedForEveryoneAt: null,
	})
		.sort({ createdAt: -1 })
		.limit(100)
		.populate('replyTo', REPLY_SELECT)
		.lean();

	res.json({
		success: true,
		messages: rows.map((m) => toMessageDto(m, req.user._id)),
	});
});

// POST /api/messages/forward { sourceChatId, messageId, targetChatIds[] }
const forwardMessagesHandler = asyncHandler(async (req, res) => {
	const { sourceChatId, messageId, targetChatIds } = req.body || {};
	if (!isId(messageId)) throw new HttpError(400, 'Invalid message id');
	if (!Array.isArray(targetChatIds) || !targetChatIds.length) throw new HttpError(400, 'Pick at least one target chat');
	if (targetChatIds.length > 10) throw new HttpError(400, 'You can forward to at most 10 chats at a time');

	const sourceChat = await requireChatFor(sourceChatId, req.user._id);
	const original = await Message.findOne({
		_id: messageId,
		chat: sourceChat._id,
		deletedFor: { $ne: req.user._id },
		deletedForEveryoneAt: null,
	}).lean();
	if (!original || original.type === 'system') throw new HttpError(404, 'Message not found');

	const uniqueTargets = [...new Set(targetChatIds.map(String))];
	const targetChats = [];
	for (const tid of uniqueTargets) {
		targetChats.push(await requireChatFor(tid, req.user._id));
	}

	const created = [];
	for (const targetChat of targetChats) {
		const { dto } = await createMessage({
			chat: targetChat,
			senderId: req.user._id,
			content: original.content,
			attachments: original.attachments || [],
			forwarded: true,
			encrypted: !!original.encrypted,
			encryptionIv: original.encryptionIv || '',
			senderPublicKey: original.senderPublicKey || '',
		});
		created.push(dto);
	}
	res.status(201).json({ success: true, messages: created });
});

module.exports = {
	listMessages,
	searchMessages,
	markChatRead,
	sendAttachments,
	reactMessage,
	editMessageHandler,
	deleteMessageHandler,
	toggleStarHandler,
	listStarredMessages,
	forwardMessagesHandler,
};
