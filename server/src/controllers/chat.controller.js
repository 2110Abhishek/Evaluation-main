const mongoose = require('mongoose');
const Chat = require('../models/chat.model');
const ChatPreference = require('../models/chatPreference.model');
const Message = require('../models/message.model');
const User = require('../models/user.model');
const asyncHandler = require('../utils/asyncHandler');
const HttpError = require('../utils/httpError');
const { isId, requireChatFor, otherParticipant, emitToParticipants } = require('../utils/chatAccess');
const { emitToUser, isOnline, isOnlineAsync } = require('../socket/realtime');
const { createMessage } = require('../services/messageService');

const partnerFields = 'name avatarUrl about lastSeenAt publicKey';

const serializeUserAsync = async (u) => ({ ...u.toJSON(), online: await isOnlineAsync(u._id) });

const withChatSummaryAsync = async (chat, viewerId, extra = {}) => {
	const viewerStr = String(viewerId);
	const participants = await Promise.all((chat.participants || []).map(serializeUserAsync));
	const partner = chat.isGroup ? null : participants.find((p) => String(p._id) !== viewerStr) || null;
	return {
		_id: String(chat._id),
		isGroup: !!chat.isGroup,
		name: chat.isGroup ? chat.name : undefined,
		avatarUrl: chat.isGroup ? chat.avatarUrl : undefined,
		admins: chat.isGroup ? (chat.admins || []).map((a) => String(a._id || a)) : undefined,
		participants: chat.isGroup ? participants : undefined,
		partner,
		lastActivityAt: chat.lastActivityAt,
		createdAt: chat.createdAt,
		pinnedAt: extra.pinnedAt ?? null,
		muted: !!extra.muted,
		archived: !!extra.archived,
		...extra,
	};
};

const requireAdmin = (chat, userId) => {
	if (!chat.isGroup) throw new HttpError(400, 'This is not a group chat');
	if (!(chat.admins || []).some((a) => String(a._id || a) === String(userId))) {
		throw new HttpError(403, 'Only group admins can do this');
	}
};

const broadcastChatUpdate = async (chat, excludeUserId = null) => {
	await chat.populate('participants', partnerFields);
	const participants = await Promise.all((chat.participants || []).map(serializeUserAsync));
	emitToParticipants(chat, excludeUserId, (uid) => {
		const partner = chat.isGroup ? null : participants.find((p) => String(p._id) !== String(uid)) || null;
		emitToUser(uid, 'chat_updated', {
			chat: {
				_id: String(chat._id),
				isGroup: !!chat.isGroup,
				name: chat.isGroup ? chat.name : undefined,
				avatarUrl: chat.isGroup ? chat.avatarUrl : undefined,
				admins: chat.isGroup ? (chat.admins || []).map((a) => String(a._id || a)) : undefined,
				participants: chat.isGroup ? participants : undefined,
				partner,
				lastActivityAt: chat.lastActivityAt,
				createdAt: chat.createdAt,
			},
		});
	});
};

// POST /api/chats { userId }: opens the 1:1 chat with that person, creating it the first time
const accessChat = asyncHandler(async (req, res) => {
	const { userId } = req.body;
	if (!isId(userId)) throw new HttpError(400, 'A valid user id is required');
	if (String(userId) === String(req.user._id)) throw new HttpError(400, "You can't chat with yourself");
	if (!(await User.exists({ _id: userId }))) throw new HttpError(404, 'User not found');

	const pairKey = Chat.makePairKey(req.user._id, userId);
	let created = false;
	let chat = await Chat.findOne({ pairKey });
	if (!chat) {
		try {
			chat = await Chat.create({ isGroup: false, participants: [req.user._id, userId], pairKey });
			created = true;
		} catch (err) {
			if (err.code !== 11000) throw err;
			chat = await Chat.findOne({ pairKey });
		}
	}
	await chat.populate('participants', partnerFields);
	const pref = await ChatPreference.findOne({ user: req.user._id, chat: chat._id }).lean();
	res.status(created ? 201 : 200).json({
		success: true,
		chat: await withChatSummaryAsync(chat, req.user._id, {
			pinnedAt: pref?.pinnedAt || null,
			muted: !!pref?.muted,
			archived: !!pref?.archived,
		}),
	});
});

// POST /api/chats/group { name, participantIds }
const createGroup = asyncHandler(async (req, res) => {
	const name = String(req.body.name || '').trim();
	if (!name || name.length > 80) throw new HttpError(400, 'Group name must be 1 to 80 characters');
	const rawIds = Array.isArray(req.body.participantIds) ? req.body.participantIds : [];
	const uniqueIds = [...new Set([String(req.user._id), ...rawIds.map(String)])];
	if (!uniqueIds.every(isId)) throw new HttpError(400, 'Invalid participant id');
	if (uniqueIds.length < 2) throw new HttpError(400, 'Please pick at least one other person for the group');

	const count = await User.countDocuments({ _id: { $in: uniqueIds } });
	if (count !== uniqueIds.length) throw new HttpError(404, 'One or more users not found');

	const chat = await Chat.create({
		isGroup: true,
		name,
		admins: [req.user._id],
		participants: uniqueIds,
		pairKey: undefined,
	});
	await chat.populate('participants', partnerFields);
	await createMessage({
		chat,
		senderId: req.user._id,
		content: `${req.user.name} created group "${name}"`,
		type: 'system',
	});
	await broadcastChatUpdate(chat, null);
	res.status(201).json({ success: true, chat: await withChatSummaryAsync(chat, req.user._id) });
});

// PATCH /api/chats/:chatId/group { name }
const renameGroup = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	requireAdmin(chat, req.user._id);
	const name = String(req.body.name || '').trim();
	if (!name || name.length > 80) throw new HttpError(400, 'Group name must be 1 to 80 characters');
	chat.name = name;
	await chat.save();
	await createMessage({
		chat,
		senderId: req.user._id,
		content: `${req.user.name} changed the group name to "${name}"`,
		type: 'system',
	});
	await broadcastChatUpdate(chat, null);
	res.json({ success: true, chat: await withChatSummaryAsync(chat, req.user._id) });
});

// POST /api/chats/:chatId/members { userId?, userIds? }
const addGroupMembers = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	requireAdmin(chat, req.user._id);
	const incoming = Array.isArray(req.body.userIds) ? req.body.userIds : req.body.userId ? [req.body.userId] : [];
	const candidateIds = [...new Set(incoming.map(String))];
	if (!candidateIds.length || !candidateIds.every(isId)) throw new HttpError(400, 'Valid user id(s) required');

	const existing = new Set(chat.participants.map((p) => String(p)));
	const addedIds = candidateIds.filter((id) => !existing.has(id));
	if (!addedIds.length) throw new HttpError(400, 'User(s) are already in the group');

	const users = await User.find({ _id: { $in: addedIds } }, { name: 1 }).lean();
	if (users.length !== addedIds.length) throw new HttpError(404, 'User not found');

	chat.participants.push(...addedIds);
	await chat.save();

	const names = users.map((u) => u.name).join(', ');
	await createMessage({
		chat,
		senderId: req.user._id,
		content: `${req.user.name} added ${names}`,
		type: 'system',
	});
	await broadcastChatUpdate(chat, null);
	res.json({ success: true, chat: await withChatSummaryAsync(chat, req.user._id) });
});

// DELETE /api/chats/:chatId/members/:userId
const removeGroupMember = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	if (!chat.isGroup) throw new HttpError(400, 'This is not a group chat');
	const targetId = String(req.params.userId);
	if (!isId(targetId)) throw new HttpError(400, 'Invalid user id');
	const isSelf = targetId === String(req.user._id);
	if (!isSelf) requireAdmin(chat, req.user._id);

	if (!chat.participants.some((p) => String(p) === targetId)) throw new HttpError(404, 'Member not found in group');
	const targetUser = await User.findById(targetId, { name: 1 }).lean();

	chat.participants = chat.participants.filter((p) => String(p) !== targetId);
	chat.admins = (chat.admins || []).filter((a) => String(a) !== targetId);
	if (chat.participants.length > 0 && chat.admins.length === 0) {
		chat.admins.push(chat.participants[0]);
	}
	await chat.save();

	if (chat.participants.length > 0) {
		await createMessage({
			chat,
			senderId: req.user._id,
			content: isSelf ? `${req.user.name} left the group` : `${req.user.name} removed ${targetUser?.name || 'a member'}`,
			type: 'system',
		});
		await broadcastChatUpdate(chat, null);
	}
	emitToUser(targetId, 'chat_removed', { chatId: String(chat._id) });
	res.json({ success: true, chat: await withChatSummaryAsync(chat, req.user._id) });
});

// PATCH /api/chats/:chatId/admins/:userId { admin: boolean }
const setGroupAdmin = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	requireAdmin(chat, req.user._id);
	const targetId = String(req.params.userId);
	if (!isId(targetId) || !chat.participants.some((p) => String(p) === targetId)) {
		throw new HttpError(404, 'Member not found in group');
	}
	const makeAdmin = req.body.admin !== false;
	if (makeAdmin) {
		if (!chat.admins.some((a) => String(a) === targetId)) chat.admins.push(targetId);
	} else {
		if (chat.admins.length <= 1 && chat.admins.some((a) => String(a) === targetId)) {
			throw new HttpError(400, 'Group must keep at least one admin');
		}
		chat.admins = chat.admins.filter((a) => String(a) !== targetId);
	}
	await chat.save();
	await broadcastChatUpdate(chat, null);
	res.json({ success: true, chat: await withChatSummaryAsync(chat, req.user._id) });
});

// PATCH /api/chats/:chatId/settings { pinned?, muted?, archived? }
const updateChatSettings = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	const setFields = {};
	if (req.body.pinned !== undefined) setFields.pinnedAt = req.body.pinned ? new Date() : null;
	if (req.body.muted !== undefined) setFields.muted = !!req.body.muted;
	if (req.body.archived !== undefined) setFields.archived = !!req.body.archived;

	const pref = await ChatPreference.findOneAndUpdate(
		{ user: req.user._id, chat: chat._id },
		{ $set: setFields },
		{ upsert: true, new: true }
	).lean();

	const settings = {
		chatId: String(chat._id),
		pinnedAt: pref.pinnedAt || null,
		muted: !!pref.muted,
		archived: !!pref.archived,
	};
	emitToUser(req.user._id, 'chat_settings', settings);
	res.json({ success: true, ...settings });
});

// GET /api/chats: my chats, pinned first then newest activity first, with last message, unread count, and preferences
const listChats = asyncHandler(async (req, res) => {
	const me = new mongoose.Types.ObjectId(String(req.user._id));
	const chats = await Chat.find({ participants: me }).sort({ lastActivityAt: -1 }).populate('participants', partnerFields);
	if (!chats.length) return res.json({ success: true, chats: [] });

	const chatIds = chats.map((c) => c._id);
	const [latest, unread, prefs] = await Promise.all([
		Message.aggregate([
			{ $match: { chat: { $in: chatIds }, deletedFor: { $ne: me } } },
			{ $sort: { createdAt: -1, _id: -1 } },
			{
				$group: {
					_id: '$chat',
					content: { $first: '$content' },
					hasAttachments: { $first: { $gt: [{ $size: { $ifNull: ['$attachments', []] } }, 0] } },
					messageId: { $first: '$_id' },
					senderId: { $first: '$sender' },
					status: { $first: '$status' },
					type: { $first: '$type' },
					deletedForEveryoneAt: { $first: '$deletedForEveryoneAt' },
					editedAt: { $first: '$editedAt' },
					encrypted: { $first: '$encrypted' },
					encryptionIv: { $first: '$encryptionIv' },
					senderPublicKey: { $first: '$senderPublicKey' },
					createdAt: { $first: '$createdAt' },
				},
			},
		]),
		Message.aggregate([
			{
				$match: {
					chat: { $in: chatIds },
					sender: { $ne: me },
					type: { $ne: 'system' },
					deletedFor: { $ne: me },
					deletedForEveryoneAt: null,
					readBy: { $ne: me },
					status: { $ne: 'read' },
				},
			},
			{ $group: { _id: '$chat', count: { $sum: 1 } } },
		]),
		ChatPreference.find({ user: me, chat: { $in: chatIds } }).lean(),
	]);

	const latestBy = new Map(latest.map((m) => [String(m._id), m]));
	const unreadBy = new Map(unread.map((u) => [String(u._id), u.count]));
	const prefBy = new Map(prefs.map((p) => [String(p.chat), p]));

	const result = await Promise.all(
		chats.map(async (chat) => {
			const last = latestBy.get(String(chat._id));
			const pref = prefBy.get(String(chat._id));
			const deleted = !!last?.deletedForEveryoneAt;
			return withChatSummaryAsync(chat, me, {
				pinnedAt: pref?.pinnedAt || null,
				muted: !!pref?.muted,
				archived: !!pref?.archived,
				lastMessage: last
					? {
							_id: String(last.messageId),
							content: deleted ? '' : last.content,
							hasAttachments: !deleted && last.hasAttachments,
							senderId: String(last.senderId),
							status: last.status,
							type: last.type || 'text',
							deleted,
							editedAt: last.editedAt || null,
							encrypted: !deleted && !!last.encrypted,
							encryptionIv: !deleted ? last.encryptionIv || '' : '',
							senderPublicKey: !deleted ? last.senderPublicKey || '' : '',
							createdAt: last.createdAt,
						}
					: null,
				unreadCount: unreadBy.get(String(chat._id)) || 0,
			});
		})
	);

	result.sort((a, b) => {
		const ap = a.pinnedAt ? new Date(a.pinnedAt).getTime() : 0;
		const bp = b.pinnedAt ? new Date(b.pinnedAt).getTime() : 0;
		if (Boolean(ap) !== Boolean(bp)) return bp ? 1 : -1;
		if (ap !== bp) return bp - ap;
		return new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime();
	});

	res.json({ success: true, chats: result });
});

// GET /api/chats/:chatId
const getChat = asyncHandler(async (req, res) => {
	const chat = await requireChatFor(req.params.chatId, req.user._id);
	await chat.populate('participants', partnerFields);
	const pref = await ChatPreference.findOne({ user: req.user._id, chat: chat._id }).lean();
	res.json({
		success: true,
		chat: await withChatSummaryAsync(chat, req.user._id, {
			pinnedAt: pref?.pinnedAt || null,
			muted: !!pref?.muted,
			archived: !!pref?.archived,
		}),
	});
});

module.exports = {
	accessChat,
	createGroup,
	renameGroup,
	addGroupMembers,
	removeGroupMember,
	setGroupAdmin,
	updateChatSettings,
	listChats,
	getChat,
	otherParticipant,
	isOnline,
};
