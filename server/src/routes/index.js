const express = require('express');
const rateLimit = require('express-rate-limit');
const { isLoggedIn } = require('../middleware/auth');
const { attachmentUpload, avatarUpload } = require('../middleware/upload');
const auth = require('../controllers/auth.controller');
const users = require('../controllers/user.controller');
const chats = require('../controllers/chat.controller');
const messages = require('../controllers/message.controller');

const router = express.Router();
const authLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	limit: 50,
	standardHeaders: true,
	legacyHeaders: false,
	message: { success: false, message: 'Too many attempts, try again later' },
});

router.get('/health', (_req, res) => res.json({ ok: true }));

router.post('/auth/register', authLimiter, auth.register);
router.post('/auth/login', authLimiter, auth.login);
router.get('/auth/me', isLoggedIn, auth.me);

router.get('/users', isLoggedIn, users.searchUsers);
router.patch('/users/me', isLoggedIn, avatarUpload, users.updateProfile);

router.get('/chats', isLoggedIn, chats.listChats);
router.post('/chats', isLoggedIn, chats.accessChat);
router.post('/chats/group', isLoggedIn, chats.createGroup);
router.get('/chats/:chatId', isLoggedIn, chats.getChat);
router.patch('/chats/:chatId/group', isLoggedIn, chats.renameGroup);
router.post('/chats/:chatId/members', isLoggedIn, chats.addGroupMembers);
router.delete('/chats/:chatId/members/:userId', isLoggedIn, chats.removeGroupMember);
router.patch('/chats/:chatId/admins/:userId', isLoggedIn, chats.setGroupAdmin);
router.patch('/chats/:chatId/settings', isLoggedIn, chats.updateChatSettings);

router.get('/messages/starred', isLoggedIn, messages.listStarredMessages);
router.post('/messages/forward', isLoggedIn, messages.forwardMessagesHandler);
router.put('/messages/read/:chatId', isLoggedIn, messages.markChatRead);
router.post('/messages/attachments', isLoggedIn, attachmentUpload, messages.sendAttachments);
router.get('/messages/:chatId/search', isLoggedIn, messages.searchMessages);
router.get('/messages/:chatId', isLoggedIn, messages.listMessages);
router.put('/messages/:chatId/:messageId/reaction', isLoggedIn, messages.reactMessage);
router.put('/messages/:chatId/:messageId/star', isLoggedIn, messages.toggleStarHandler);
router.patch('/messages/:chatId/:messageId', isLoggedIn, messages.editMessageHandler);
router.delete('/messages/:chatId/:messageId', isLoggedIn, messages.deleteMessageHandler);

module.exports = router;
