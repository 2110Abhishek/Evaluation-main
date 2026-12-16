// Lets any part of the server (REST controllers, socket handlers) push live events to a person.
// Every logged-in socket joins the room "user:<id>", so a person with the app open on a phone and a laptop gets the event on both.
// When Redis presence is attached (D2 multi-instance scaling), presence checks query Redis across all server processes.
let io = null;
let redisPresence = null;

const userRoom = (userId) => `user:${userId}`;
const presenceKey = (userId) => `presence:user:${userId}`;

const setIO = (instance) => {
	io = instance;
};

const setPresenceClient = (client) => {
	redisPresence = client;
};

const emitToUser = (userId, event, payload) => {
	if (io) io.to(userRoom(userId)).emit(event, payload);
};

const isOnline = (userId) => (io?.sockets.adapter.rooms.get(userRoom(userId))?.size || 0) > 0;

const isOnlineAsync = async (userId) => {
	if (redisPresence) {
		const count = await redisPresence.sCard(presenceKey(userId));
		return count > 0;
	}
	return isOnline(userId);
};

const markSocketConnected = async (userId, socketId) => {
	if (redisPresence) {
		const key = presenceKey(userId);
		await redisPresence.sAdd(key, socketId);
		await redisPresence.expire(key, 300);
		return (await redisPresence.sCard(key)) === 1;
	}
	return (io?.sockets.adapter.rooms.get(userRoom(userId))?.size || 0) === 1;
};

const markSocketDisconnected = async (userId, socketId) => {
	if (redisPresence) {
		const key = presenceKey(userId);
		await redisPresence.sRem(key, socketId);
		return (await redisPresence.sCard(key)) > 0;
	}
	return isOnline(userId);
};

module.exports = {
	setIO,
	setPresenceClient,
	userRoom,
	emitToUser,
	isOnline,
	isOnlineAsync,
	markSocketConnected,
	markSocketDisconnected,
};
