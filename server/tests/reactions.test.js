const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { startTestServer } = require('./helpers');

let t, ann, bob, cat, chatId, otherChatId, messageId;

before(async () => {
	t = await startTestServer();
	[ann, bob, cat] = [await t.register('Ann'), await t.register('Bob'), await t.register('Cat')];
	chatId = (await t.api('POST', '/chats', { token: ann.token, body: { userId: bob.user._id } })).body.chat._id;
	otherChatId = (await t.api('POST', '/chats', { token: ann.token, body: { userId: cat.user._id } })).body.chat._id;

	const a = await t.socketFor(ann.token);
	const sent = t.waitFor(a, 'messageSent');
	messageId = '65f000000000000000000101';
	a.emit('newMessage', { chatId, message: 'react to me', _id: messageId });
	await sent;
});
after(() => t.stop());

test('reacting via socket updates both users live and persists after reload', async () => {
	const [a, b] = [await t.socketFor(ann.token), await t.socketFor(bob.token)];

	const annEvent = t.waitFor(a, 'message_reaction');
	const bobEvent = t.waitFor(b, 'message_reaction');
	const ack = await new Promise((r) => b.emit('message_reaction', { chatId, messageId, emoji: '❤️' }, r));
	assert.equal(ack.ok, true);
	assert.deepEqual(ack.reactions, [{ user: bob.user._id, emoji: '❤️' }]);

	const [gotA, gotB] = await Promise.all([annEvent, bobEvent]);
	assert.deepEqual(gotA, { chatId, messageId, reactions: [{ user: bob.user._id, emoji: '❤️' }] });
	assert.deepEqual(gotB, gotA);

	const { body } = await t.api('GET', `/messages/${chatId}`, { token: ann.token });
	const msg = body.messages.find((m) => m._id === messageId);
	assert.deepEqual(msg.reactions, [{ user: bob.user._id, emoji: '❤️' }]);
});

test('one reaction per user per message: changeable, removable, and independent per user', async () => {
	const [a, b] = [await t.socketFor(ann.token), await t.socketFor(bob.token)];

	// Ann adds 👍 alongside Bob's ❤️
	const annAck = await new Promise((r) => a.emit('message_reaction', { chatId, messageId, emoji: '👍' }, r));
	assert.equal(annAck.ok, true);
	assert.equal(annAck.reactions.length, 2);

	// Bob changes ❤️ to 😂 (still only one reaction for Bob)
	const bobChange = await new Promise((r) => b.emit('message_reaction', { chatId, messageId, emoji: '😂' }, r));
	assert.equal(bobChange.ok, true);
	assert.deepEqual(bobChange.reactions, [
		{ user: ann.user._id, emoji: '👍' },
		{ user: bob.user._id, emoji: '😂' },
	]);

	// Bob clicks 😂 again -> toggles off
	const bobRemove = await new Promise((r) => b.emit('message_reaction', { chatId, messageId, emoji: '😂' }, r));
	assert.equal(bobRemove.ok, true);
	assert.deepEqual(bobRemove.reactions, [{ user: ann.user._id, emoji: '👍' }]);
});

test('REST endpoint sets and clears reactions and notifies the partner live', async () => {
	const b = await t.socketFor(bob.token);
	const live = t.waitFor(b, 'message_reaction');
	const res = await t.api('PUT', `/messages/${chatId}/${messageId}/reaction`, {
		token: bob.token,
		body: { emoji: '😮' },
	});
	assert.equal(res.status, 200);
	assert.equal(res.body.reactions.length, 2);
	assert.equal((await live).messageId, messageId);

	// Clear Bob's reaction with null
	const cleared = await t.api('PUT', `/messages/${chatId}/${messageId}/reaction`, {
		token: bob.token,
		body: { emoji: null },
	});
	assert.equal(cleared.status, 200);
	assert.deepEqual(cleared.body.reactions, [{ user: ann.user._id, emoji: '👍' }]);
});

test('outsiders, invalid emojis, and cross-chat message ids are rejected', async () => {
	const c = await t.socketFor(cat.token);
	const a = await t.socketFor(ann.token);

	// Outsider socket + REST
	const outsiderAck = await new Promise((r) => c.emit('message_reaction', { chatId, messageId, emoji: '👍' }, r));
	assert.equal(outsiderAck.ok, false);
	assert.equal((await t.api('PUT', `/messages/${chatId}/${messageId}/reaction`, { token: cat.token, body: { emoji: '👍' } })).status, 404);

	// Invalid emoji strings
	const badText = await new Promise((r) => a.emit('message_reaction', { chatId, messageId, emoji: 'not-an-emoji' }, r));
	assert.equal(badText.ok, false);
	assert.equal((await t.api('PUT', `/messages/${chatId}/${messageId}/reaction`, { token: ann.token, body: { emoji: '<script>' } })).status, 400);

	// Cross-chat message id
	const wrongChat = await new Promise((r) => a.emit('message_reaction', { chatId: otherChatId, messageId, emoji: '👍' }, r));
	assert.equal(wrongChat.ok, false);
	assert.equal((await t.api('PUT', `/messages/${otherChatId}/${messageId}/reaction`, { token: ann.token, body: { emoji: '👍' } })).status, 404);
});

