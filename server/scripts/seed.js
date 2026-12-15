// Creates demo people and a short conversation so you can open two browsers and chat right away.
//   npm run seed         (password for every demo account: password123)
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const env = require('../src/config/env');
const User = require('../src/models/user.model');
const Chat = require('../src/models/chat.model');
const Message = require('../src/models/message.model');

const PEOPLE = [
	{ name: 'Asha Rao', email: 'asha@example.com' },
	{ name: 'Ben Carter', email: 'ben@example.com' },
	{ name: 'Chitra Nair', email: 'chitra@example.com' },
	{ name: 'Dev Patel', email: 'dev@example.com' },
];

(async () => {
	await mongoose.connect(env.mongoUri);
	const passwordHash = await bcrypt.hash('password123', 10);
	const users = [];
	for (const p of PEOPLE) {
		users.push(await User.findOneAndUpdate({ email: p.email }, { $setOnInsert: { ...p, passwordHash } }, { upsert: true, new: true }));
	}
	const [asha, ben, chitra] = users;

	const talk = async (a, b, lines) => {
		const pairKey = Chat.makePairKey(a._id, b._id);
		const chat = await Chat.findOneAndUpdate({ pairKey }, { $setOnInsert: { participants: [a._id, b._id], pairKey } }, { upsert: true, new: true });
		if (await Message.exists({ chat: chat._id })) return;
		let t = Date.now() - lines.length * 60_000;
		for (const [who, content, status] of lines) {
			await Message.create({ chat: chat._id, sender: who._id, content, status, createdAt: new Date((t += 60_000)), updatedAt: new Date(t) });
		}
		await Chat.updateOne({ _id: chat._id }, { $set: { lastActivityAt: new Date(t) } });
	};

	await talk(asha, ben, [
		[asha, 'Hey Ben! Are we still on for tomorrow?', 'read'],
		[ben, 'Yes! 10 am works for me.', 'read'],
		[asha, 'Great, see the plan here: https://example.com/plan', 'read'],
		[ben, 'Perfect, thanks 🙌', 'delivered'],
	]);
	await talk(asha, chitra, [
		[chitra, 'Did you get my notes?', 'sent'],
		[chitra, 'Let me know when you have a minute.', 'sent'],
	]);

	console.log('Seeded. Log in with asha@example.com / ben@example.com / chitra@example.com / dev@example.com, password: password123');
	await mongoose.disconnect();
})().catch((e) => {
	console.error(e);
	process.exit(1);
});
