const mongoose = require('mongoose');
const Chat = require('../models/chat.model');
const Message = require('../models/message.model');
const HttpError = require('../utils/httpError');
const { isId, emitToParticipants } = require('../utils/chatAccess');
const { toMessageDto } = require('../utils/messageDto');
const { emitToUser, isOnline } = require('../socket/realtime');
const { removeUploadedFiles } = require('../middleware/upload');

const STATUS_RANK = { sent: 0, delivered: 1, read: 2 };
const EMOJI_RE = /\p{Extended_Pictographic}/u;
const EDIT_WINDOW_MS = 15 * 60 * 1000;
const DELETE_EVERYONE_WINDOW_MS = 15 * 60 * 1000;
const REPLY_SELECT = 'sender content attachments deletedForEveryoneAt encrypted encryptionIv senderPublicKey';

/**
 * Saves a message and delivers it live to all chat participants.
 * Supports 1:1 and group chats, replies, forwarding, system messages, and E2E metadata.
 */
const createMessage = async ({
	chat,
	senderId,
	id,
	content = '',
	attachments = [],
	replyTo = null,
	type = 'text',
	forwarded = false,
	encrypted = false,
	encryptionIv = '',
	senderPublicKey = '',
}) => {
	const _id = id && mongoose.isValidObjectId(id) ? new mongoose.Types.ObjectId(id) : new mongoose.Types.ObjectId();

	let replyTargetId = null;
	if (replyTo) {
		if (!isId(replyTo)) throw new HttpError(400, 'Invalid reply message id');
		const orig = await Message.findOne({ _id: replyTo, chat: chat._id, deletedFor: { $ne: senderId } }, { _id: 1 }).lean();
		if (!orig) throw new HttpError(400, 'Reply target does not belong to this chat');
		replyTargetId = orig._id;
	}

	let message = await Message.findById(_id);
	if (message) {
		// A retry of a message that was already saved: nothing new to store, tell the sender again
		if (String(message.sender) !== String(senderId)) throw new Error('Message id already used');
	} else {
		message = await Message.create({
			_id,
			chat: chat._id,
			sender: senderId,
			content,
			attachments,
			replyTo: replyTargetId,
			type,
			forwarded: !!forwarded,
			encrypted: !!encrypted,
			encryptionIv: encrypted ? String(encryptionIv || '') : '',
			senderPublicKey: encrypted ? String(senderPublicKey || '') : '',
			deliveredTo: [],
			readBy: [],
		});
		await Chat.updateOne({ _id: chat._id }, { $set: { lastActivityAt: message.createdAt } });
	}

	await message.populate('replyTo', REPLY_SELECT);
	const dto = toMessageDto(message, senderId);
	if (type === 'system') {
		emitToParticipants(chat, null, (uid) => emitToUser(uid, 'newMessageReceived', dto));
	} else {
		emitToUser(senderId, 'messageSent', dto);
		emitToParticipants(chat, senderId, (uid) => emitToUser(uid, 'newMessageReceived', { ...dto, starred: false }));
	}
	return { message, dto };
};

/**
 * Marks messages as delivered or read by `receiverId`.
 * In 1:1 chats, status advances immediately. In group chats, status advances to delivered/read only once
 * every participant other than the sender has received/read the message.
 */
const advanceStatus = async ({ chatId, receiverId, messageIds, status, beforeDate = null }) => {
	const chat = await Chat.findById(chatId, { participants: 1, isGroup: 1 }).lean();
	if (!chat) return [];

	const receiverObjId = new mongoose.Types.ObjectId(String(receiverId));
	const filter = {
		chat: chatId,
		sender: { $ne: receiverObjId },
		type: { $ne: 'system' },
	};
	if (beforeDate) filter.createdAt = { $lte: beforeDate };
	if (messageIds) filter._id = { $in: messageIds.filter((id) => mongoose.isValidObjectId(id)) };

	const addField = status === 'read' ? { $addToSet: { deliveredTo: receiverObjId, readBy: receiverObjId } } : { $addToSet: { deliveredTo: receiverObjId } };
	await Message.updateMany(filter, addField);

	// Recompute effective status for candidate messages where status is still behind `status`
	const statusFilter = {
		...filter,
		status: { $in: Object.keys(STATUS_RANK).filter((s) => STATUS_RANK[s] < STATUS_RANK[status]) },
	};
	const rows = await Message.find(statusFilter, { _id: 1, sender: 1, status: 1, deliveredTo: 1, readBy: 1 }).lean();
	if (!rows.length) return [];

	const participantIds = chat.participants.map((p) => String(p));
	const toUpdate = [];
	const bySender = new Map();

	for (const row of rows) {
		const senderStr = String(row.sender);
		const required = participantIds.filter((p) => p !== senderStr);
		const field = status === 'read' ? row.readBy || [] : row.deliveredTo || [];
		const seen = new Set(field.map((u) => String(u)));
		const everyone = !chat.isGroup || required.every((p) => seen.has(p));
		if (!everyone) continue;
		toUpdate.push(row._id);
		bySender.set(senderStr, [...(bySender.get(senderStr) || []), String(row._id)]);
	}

	if (!toUpdate.length) return [];
	await Message.updateMany({ _id: { $in: toUpdate } }, { $set: { status } });

	for (const [senderId, ids] of bySender) {
		emitToUser(senderId, 'messages_status', { chatId: String(chatId), messageIds: ids, status });
	}
	return toUpdate.map((id) => String(id));
};

/**
 * Sets, changes, or toggles off a user's reaction on a message in `chat`.
 */
const reactToMessage = async ({ chat, userId, messageId, emoji }) => {
	if (!isId(messageId)) throw new HttpError(400, 'Invalid message id');

	const trimmed = emoji == null ? '' : String(emoji).trim();
	if (trimmed) {
		if (trimmed.length > 16 || /[<>\s]/.test(trimmed) || !EMOJI_RE.test(trimmed)) {
			throw new HttpError(400, 'Invalid reaction emoji');
		}
	}

	const userObjectId = new mongoose.Types.ObjectId(String(userId));
	const updated = await Message.findOneAndUpdate(
		{
			_id: new mongoose.Types.ObjectId(String(messageId)),
			chat: chat._id,
			deletedForEveryoneAt: null,
			deletedFor: { $ne: userObjectId },
		},
		[
			{
				$set: {
					reactions: {
						$let: {
							vars: {
								others: {
									$filter: {
										input: { $ifNull: ['$reactions', []] },
										as: 'r',
										cond: { $ne: ['$$r.user', userObjectId] },
									},
								},
								hadSame: {
									$anyElementTrue: {
										$map: {
											input: { $ifNull: ['$reactions', []] },
											as: 'r',
											in: {
												$and: [{ $eq: ['$$r.user', userObjectId] }, { $eq: ['$$r.emoji', trimmed] }],
											},
										},
									},
								},
							},
							in: trimmed
								? {
										$cond: ['$$hadSame', '$$others', { $concatArrays: ['$$others', [{ user: userObjectId, emoji: trimmed }]] }],
									}
								: '$$others',
						},
					},
				},
			},
		],
		{ new: true }
	);

	if (!updated) throw new HttpError(404, 'Message not found');

	const dto = toMessageDto(updated);
	const payload = {
		chatId: String(chat._id),
		messageId: dto._id,
		reactions: dto.reactions,
	};
	emitToParticipants(chat, null, (uid) => emitToUser(uid, 'message_reaction', payload));
	return { message: updated, reactions: dto.reactions };
};

/**
 * Edits a text message within the 15-minute window (sender only).
 */
const editMessage = async ({ chat, userId, messageId, content, encrypted = false, encryptionIv = '', senderPublicKey = '' }) => {
	if (!isId(messageId)) throw new HttpError(400, 'Invalid message id');
	const trimmed = String(content ?? '').trim();
	if (!trimmed) throw new HttpError(400, 'Message cannot be empty');
	if (trimmed.length > 4000) throw new HttpError(400, 'Message is too long (max 4000 characters)');

	const message = await Message.findOne({ _id: messageId, chat: chat._id });
	if (!message) throw new HttpError(404, 'Message not found');
	if (String(message.sender) !== String(userId)) throw new HttpError(403, 'You can only edit your own messages');
	if (message.type !== 'text' || message.deletedForEveryoneAt) throw new HttpError(400, 'This message cannot be edited');
	if (Date.now() - new Date(message.createdAt).getTime() > EDIT_WINDOW_MS) {
		throw new HttpError(400, 'Messages can only be edited within 15 minutes');
	}

	message.content = trimmed;
	message.editedAt = new Date();
	if (encrypted) {
		message.encrypted = true;
		message.encryptionIv = String(encryptionIv || '');
		message.senderPublicKey = String(senderPublicKey || '');
	}
	await message.save();
	await message.populate('replyTo', REPLY_SELECT);

	const dto = toMessageDto(message, userId);
	const payload = {
		chatId: String(chat._id),
		messageId: dto._id,
		content: dto.content,
		editedAt: dto.editedAt,
		encrypted: dto.encrypted,
		encryptionIv: dto.encryptionIv,
		senderPublicKey: dto.senderPublicKey,
	};
	emitToParticipants(chat, null, (uid) => emitToUser(uid, 'message_edited', payload));
	return { message, dto };
};

/**
 * Deletes a message either for the caller only ("me") or for everyone (sender only, within 15 minutes).
 */
const deleteMessage = async ({ chat, userId, messageId, scope = 'me' }) => {
	if (!isId(messageId)) throw new HttpError(400, 'Invalid message id');
	if (scope !== 'me' && scope !== 'everyone') throw new HttpError(400, 'Invalid delete scope');

	const message = await Message.findOne({ _id: messageId, chat: chat._id });
	if (!message) throw new HttpError(404, 'Message not found');

	if (scope === 'me') {
		await Message.updateOne({ _id: message._id }, { $addToSet: { deletedFor: userId } });
		emitToUser(userId, 'message_deleted', { chatId: String(chat._id), messageId: String(message._id), scope: 'me' });
		return { scope: 'me', messageId: String(message._id) };
	}

	if (String(message.sender) !== String(userId)) throw new HttpError(403, 'Only the sender can delete for everyone');
	if (message.type === 'system') throw new HttpError(400, 'System messages cannot be deleted for everyone');
	if (Date.now() - new Date(message.createdAt).getTime() > DELETE_EVERYONE_WINDOW_MS) {
		throw new HttpError(400, 'Messages can only be deleted for everyone within 15 minutes');
	}

	const oldAttachments = message.attachments || [];
	message.content = '';
	message.attachments = [];
	message.reactions = [];
	message.encrypted = false;
	message.encryptionIv = '';
	message.senderPublicKey = '';
	message.deletedForEveryoneAt = new Date();
	await message.save();

	// Also clear deleted attachments from disk (unless still referenced by a forwarded copy)
	for (const att of oldAttachments) {
		const referenced = await Message.exists({ _id: { $ne: message._id }, 'attachments.url': att.url });
		if (!referenced) await removeUploadedFiles([att]);
	}

	const payload = {
		chatId: String(chat._id),
		messageId: String(message._id),
		scope: 'everyone',
		deletedForEveryoneAt: message.deletedForEveryoneAt,
	};
	emitToParticipants(chat, null, (uid) => emitToUser(uid, 'message_deleted', payload));
	return payload;
};

/**
 * Toggles star/bookmark on a message for `userId` only.
 */
const toggleStarMessage = async ({ chat, userId, messageId }) => {
	if (!isId(messageId)) throw new HttpError(400, 'Invalid message id');
	const userObjId = new mongoose.Types.ObjectId(String(userId));
	const msg = await Message.findOne({
		_id: messageId,
		chat: chat._id,
		deletedForEveryoneAt: null,
		deletedFor: { $ne: userObjId },
	});
	if (!msg) throw new HttpError(404, 'Message not found');

	const wasStarred = (msg.starredBy || []).some((u) => String(u) === String(userId));
	const update = wasStarred ? { $pull: { starredBy: userObjId } } : { $addToSet: { starredBy: userObjId } };
	await Message.updateOne({ _id: msg._id }, update);
	const starred = !wasStarred;

	emitToUser(userId, 'message_starred', { chatId: String(chat._id), messageId: String(msg._id), starred });
	return { messageId: String(msg._id), starred };
};

module.exports = {
	createMessage,
	advanceStatus,
	reactToMessage,
	editMessage,
	deleteMessage,
	toggleStarMessage,
	REPLY_SELECT,
	EDIT_WINDOW_MS,
	DELETE_EVERYONE_WINDOW_MS,
	isOnline,
};
