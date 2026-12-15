const bcrypt = require('bcryptjs');
const User = require('../models/user.model');
const asyncHandler = require('../utils/asyncHandler');
const HttpError = require('../utils/httpError');
const { signToken } = require('../utils/token');

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const register = asyncHandler(async (req, res) => {
	const name = String(req.body.name || '').trim();
	const email = String(req.body.email || '').trim().toLowerCase();
	const password = String(req.body.password || '');
	if (!name || name.length > 60) throw new HttpError(400, 'Please enter your name (up to 60 characters)');
	if (!EMAIL.test(email)) throw new HttpError(400, 'Please enter a valid email');
	if (password.length < 8) throw new HttpError(400, 'Password must be at least 8 characters');
	if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists');

	const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 10) });
	res.status(201).json({ success: true, token: signToken(user._id), user });
});

const login = asyncHandler(async (req, res) => {
	const email = String(req.body.email || '').trim().toLowerCase();
	const password = String(req.body.password || '');
	const user = await User.findOne({ email }).select('+passwordHash');
	// Same message for "no such account" and "wrong password"
	if (!user || !(await bcrypt.compare(password, user.passwordHash))) throw new HttpError(401, 'Wrong email or password');
	res.json({ success: true, token: signToken(user._id), user });
});

const me = (req, res) => res.json({ success: true, user: req.user });

module.exports = { register, login, me };
