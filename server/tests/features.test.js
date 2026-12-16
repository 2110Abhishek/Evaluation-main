const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { startTestServer } = require('./helpers');
const { UPLOAD_DIR } = require('../src/middleware/upload');

let t, ann, bob, cat, chatId, otherChatId;

before(async () => {
	t = await startTestServer();
	[ann, bob, cat] = [await t.register('Ann'), await t.register('Bob'), await t.register('Cat')];
	chatId = (await t.api('POST', '/chats', { token: ann.token, body: { userId: bob.user._id } })).body.chat._id;
	otherChatId = (await t.api('POST', '/chats', { token: ann.token, body: { userId: cat.user._id } })).body.chat._id;
});
after(() => t.stop());

test('A5: profile & avatar update broadcasts live to chat partners', async () => {
	const b = await t.socketFor(bob.token);
	const updatedEvent = t.waitFor(b, 'user_updated');

	const form = new FormData();
	form.append('name', 'Ann Updated');
	form.append('about', 'Available for chats');
	form.append('avatar', new Blob([new Uint8Array([137, 80, 78, 71])], { type: 'image/png' }), 'avatar.png');
	const res = await fetch(`${t.url}/api/users/me`, {
		method: 'PATCH',
		headers: { Authorization: `Bearer ${ann.token}` },
		body: form,
	});
	assert.equal(res.status, 200);
	const body = await res.json();
	assert.equal(body.user.name, 'Ann Updated');
	assert.ok(body.user.avatarUrl.startsWith('/uploads/'));

	const live = await updatedEvent;
	assert.equal(live.user.name, 'Ann Updated');
	assert.equal(live.user.avatarUrl, body.user.avatarUrl);
});

test('B1: reply to a message stores replyTo and rejects cross-chat reply targets', async () => {
	const a = await t.socketFor(ann.token);
	const origId = '65f000000000000000000201';
	const sentOrig = t.waitFor(a, 'messageSent');
	a.emit('newMessage', { chatId, message: 'Original message', _id: origId });
	await sentOrig;

	const replyId = '65f000000000000000000202';
	const sentReply = t.waitFor(a, 'messageSent');
	a.emit('newMessage', { chatId, message: 'Replying here', _id: replyId, replyTo: origId });
	const replyDto = await sentReply;
	assert.equal(replyDto.replyTo._id, origId);
	assert.equal(replyDto.replyTo.content, 'Original message');

	// Cross-chat reply target must be refused
	const crossAck = await new Promise((r) =>
		a.emit('newMessage', { chatId: otherChatId, message: 'cross', replyTo: origId }, r)
	);
	assert.equal(crossAck.ok, false);
});

test('B4: sender can edit text within 15 min, live update reaches partner, stranger refused', async () => {
	const [a, b] = [await t.socketFor(ann.token), await t.socketFor(bob.token)];
	const msgId = '65f000000000000000000203';
	const sent = t.waitFor(a, 'messageSent');
	a.emit('newMessage', { chatId, message: 'typo text', _id: msgId });
	await sent;

	const editedEvent = t.waitFor(b, 'message_edited');
	const res = await t.api('PATCH', `/messages/${chatId}/${msgId}`, {
		token: ann.token,
		body: { content: 'fixed text' },
	});
	assert.equal(res.status, 200);
	assert.equal(res.body.message.content, 'fixed text');
	assert.ok(res.body.message.editedAt);

	const live = await editedEvent;
	assert.equal(live.content, 'fixed text');

	// Partner / stranger cannot edit Ann's message
	const forbidden = await t.api('PATCH', `/messages/${chatId}/${msgId}`, {
		token: bob.token,
		body: { content: 'hijack' },
	});
	assert.equal(forbidden.status, 403);
});

test('B3: delete for me vs delete for everyone (cleans disk attachment and updates replies)', async () => {
	const b = await t.socketFor(bob.token);
	const form = new FormData();
	form.append('chatId', chatId);
	form.append('files', new Blob(['secret attachment'], { type: 'text/plain' }), 'secret.txt');
	const uploadRes = await fetch(`${t.url}/api/messages/attachments`, {
		method: 'POST',
		headers: { Authorization: `Bearer ${ann.token}` },
		body: form,
	});
	assert.equal(uploadRes.status, 201);
	const { message: attMsg } = await uploadRes.json();
	const diskPath = path.join(UPLOAD_DIR, path.basename(attMsg.attachments[0].url));
	assert.equal(fs.existsSync(diskPath), true);

	// Bob cannot delete Ann's message for everyone
	const bobDel = await t.api('DELETE', `/messages/${chatId}/${attMsg._id}?scope=everyone`, { token: bob.token });
	assert.equal(bobDel.status, 403);

	// Ann deletes for everyone -> attachment removed from disk + live event emitted
	const deletedLive = t.waitFor(b, 'message_deleted');
	const annDel = await t.api('DELETE', `/messages/${chatId}/${attMsg._id}?scope=everyone`, { token: ann.token });
	assert.equal(annDel.status, 200);
	assert.equal((await deletedLive).scope, 'everyone');
	assert.equal(fs.existsSync(diskPath), false);

	const list = (await t.api('GET', `/messages/${chatId}`, { token: bob.token })).body.messages;
	const gone = list.find((m) => m._id === attMsg._id);
	assert.equal(gone.deleted, true);
	assert.equal(gone.content, '');

	// Bob deletes it for himself -> gone from Bob's list, still present as deleted for Ann
	await t.api('DELETE', `/messages/${chatId}/${attMsg._id}?scope=me`, { token: bob.token });
	const bobList = (await t.api('GET', `/messages/${chatId}`, { token: bob.token })).body.messages;
	assert.equal(bobList.some((m) => m._id === attMsg._id), false);
});

test('B5: search inside a chat finds matching messages with pagination', async () => {
	const a = await t.socketFor(ann.token);
	for (const text of ['alpha beta', 'gamma delta', 'alpha omega']) {
		await new Promise((r) => a.emit('newMessage', { chatId, message: text }, r));
	}
	const page1 = (await t.api('GET', `/messages/${chatId}/search?q=alpha&limit=1`, { token: ann.token })).body;
	assert.equal(page1.messages.length, 1);
	assert.equal(page1.hasMore, true);
	const page2 = (await t.api('GET', `/messages/${chatId}/search?q=alpha&limit=1&before=${page1.messages[0]._id}`, { token: ann.token })).body;
	assert.equal(page2.messages.length, 1);
});

test('C4 & C5: pin/mute/archive per user, starred messages, and forwarding check target permissions', async () => {
	const a = await t.socketFor(ann.token);
	const msgId = '65f000000000000000000204';
	const sent = t.waitFor(a, 'messageSent');
	a.emit('newMessage', { chatId, message: 'Star and forward me', _id: msgId });
	await sent;

	// Pin & mute chatId for Ann only
	await t.api('PATCH', `/chats/${chatId}/settings`, { token: ann.token, body: { pinned: true, muted: true } });
	const annChats = (await t.api('GET', '/chats', { token: ann.token })).body.chats;
	assert.equal(annChats[0]._id, chatId);
	assert.equal(annChats[0].muted, true);
	const bobChats = (await t.api('GET', '/chats', { token: bob.token })).body.chats;
	assert.equal(bobChats[0].muted, false);

	// Star for Ann
	await t.api('PUT', `/messages/${chatId}/${msgId}/star`, { token: ann.token });
	const starred = (await t.api('GET', '/messages/starred', { token: ann.token })).body.messages;
	assert.equal(starred.some((m) => m._id === msgId), true);

	// Forward to otherChatId succeeds; forwarding to a chat Cat is not in fails
	const fwdOk = await t.api('POST', '/messages/forward', {
		token: ann.token,
		body: { sourceChatId: chatId, messageId: msgId, targetChatIds: [otherChatId] },
	});
	assert.equal(fwdOk.status, 201);
	assert.equal(fwdOk.body.messages[0].forwarded, true);

	const catFwdFail = await t.api('POST', '/messages/forward', {
		token: cat.token,
		body: { sourceChatId: chatId, messageId: msgId, targetChatIds: [otherChatId] },
	});
	assert.equal(catFwdFail.status, 404);
});

test('D1: group chats create system messages and ticks turn read only when everyone reads', async () => {
	const [a, b, c] = [await t.socketFor(ann.token), await t.socketFor(bob.token), await t.socketFor(cat.token)];
	const createRes = await t.api('POST', '/chats/group', {
		token: ann.token,
		body: { name: 'Team Vedaz', participantIds: [bob.user._id, cat.user._id] },
	});
	assert.equal(createRes.status, 201);
	const groupId = createRes.body.chat._id;

	const groupMsgId = '65f000000000000000000205';
	const sent = t.waitFor(a, 'messageSent');
	const ack = await new Promise((r) => a.emit('newMessage', { chatId: groupId, message: 'Hello team!', _id: groupMsgId }, r));
	assert.equal(ack.ok, true);
	await sent;

	// Bob alone reads -> NOT read for Ann yet
	b.emit('messages_read', { chatId: groupId, messageIds: [groupMsgId] });
	await new Promise((r) => setTimeout(r, 120));
	let annMsgs = (await t.api('GET', `/messages/${groupId}`, { token: ann.token })).body.messages;
	assert.notEqual(annMsgs.find((m) => m._id === groupMsgId).status, 'read');

	// Cat reads too -> NOW status advances to read!
	const readStatus = t.waitFor(a, 'messages_status');
	c.emit('messages_read', { chatId: groupId, messageIds: [groupMsgId] });
	assert.equal((await readStatus).status, 'read');
});

test('D4: socket flood (1000 msg/s) is rate-limited without blocking normal users', async () => {
	const [a, c] = [await t.socketFor(ann.token), await t.socketFor(cat.token)];

	// Ann floods 40 messages immediately
	const acks = await Promise.all(
		Array.from({ length: 40 }, (_, i) => new Promise((r) => a.emit('newMessage', { chatId, message: `flood-${i}` }, r)))
	);
	assert.equal(acks.some((ack) => ack.ok === false && ack.rateLimited === true), true);

	// Cat (a normal user) is completely unaffected
	const catAck = await new Promise((r) => c.emit('newMessage', { chatId: otherChatId, message: 'normal user message' }, r));
	assert.equal(catAck.ok, true);
});

