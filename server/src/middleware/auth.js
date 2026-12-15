const User = require('../models/user.model');
const { verifyToken } = require('../utils/token');
const asyncHandler = require('../utils/asyncHandler');
const HttpError = require('../utils/httpError');

const isLoggedIn = asyncHandler(async (req, _res, next) => {
	const header = req.headers.authorization || '';
	const token = header.startsWith('Bearer ') ? header.slice(7) : null;
	if (!token) throw new HttpError(401, 'Not logged in');
	let payload;
	try {
		payload = verifyToken(token);
	} catch {
		throw new HttpError(401, 'Session expired, please log in again');
	}
	const user = await User.findById(payload.sub);
	if (!user) throw new HttpError(401, 'Account not found');
	req.user = user;
	next();
});

module.exports = { isLoggedIn };
