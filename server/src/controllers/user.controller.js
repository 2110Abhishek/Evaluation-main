const User = require('../models/user.model');
const Chat = require('../models/chat.model');
const asyncHandler = require('../utils/asyncHandler');
const HttpError = require('../utils/httpError');
const { removeUploadedFiles } = require('../middleware/upload');
const { emitToUser } = require('../socket/realtime');

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// People you can start a chat with. GET /api/users?search=ann
const searchUsers = asyncHandler(async (req, res) => {
	const search = String(req.query.search || '').trim().slice(0, 60);
	const filter = { _id: { $ne: req.user._id } };
	if (search) filter.$or = [{ name: { $regex: escapeRegex(search), $options: 'i' } }, { email: search.toLowerCase() }];
	const users = await User.find(filter).sort({ name: 1 }).limit(30);
	res.json({ success: true, users });
});

// PATCH /api/users/me: update name, about, avatar, or E2E publicKey
const updateProfile = asyncHandler(async (req, res) => {
	const updates = {};
	if (req.body.name !== undefined) {
		const name = String(req.body.name).trim();
		if (!name || name.length > 60) throw new HttpError(400, 'Please enter a name (1 to 60 characters)');
		updates.name = name;
	}
	if (req.body.about !== undefined) {
		const about = String(req.body.about).trim();
		if (about.length > 140) throw new HttpError(400, 'About must be at most 140 characters');
		updates.about = about;
	}
	if (req.body.publicKey !== undefined) {
		const publicKey = String(req.body.publicKey || '').trim();
		if (publicKey.length > 2000) throw new HttpError(400, 'Invalid public key');
		updates.publicKey = publicKey;
	}

	const oldAvatarUrl = req.user.avatarUrl;
	if (req.file) {
		updates.avatarUrl = `/uploads/${req.file.filename}`;
	} else if (req.body.removeAvatar === 'true' || req.body.removeAvatar === true) {
		updates.avatarUrl = '';
	}

	if (!Object.keys(updates).length) {
		return res.json({ success: true, user: req.user });
	}

	const user = await User.findByIdAndUpdate(req.user._id, { $set: updates }, { new: true });
	if ((req.file && oldAvatarUrl && oldAvatarUrl !== user.avatarUrl) || (updates.avatarUrl === '' && oldAvatarUrl)) {
		await removeUploadedFiles([{ url: oldAvatarUrl }]);
	}

	const payload = { user: user.toJSON() };
	emitToUser(req.user._id, 'user_updated', payload);
	const chats = await Chat.find({ participants: req.user._id }, { participants: 1 }).lean();
	const notified = new Set([String(req.user._id)]);
	for (const c of chats) {
		for (const p of c.participants) {
			const pid = String(p);
			if (!notified.has(pid)) {
				notified.add(pid);
				emitToUser(pid, 'user_updated', payload);
			}
		}
	}

	res.json({ success: true, user });
});

module.exports = { searchUsers, updateProfile };
