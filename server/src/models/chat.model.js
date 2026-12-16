const { Schema, model } = require('mongoose');

// A 1:1 or group conversation.
// For 1:1 chats, `pairKey` ("<smallerId>:<largerId>") ensures a pair of people has exactly one chat,
// even if both press "new chat" at the same moment. For group chats, `pairKey` is undefined.
const chatSchema = new Schema(
	{
		isGroup: { type: Boolean, default: false },
		name: { type: String, trim: true, maxlength: 80, default: '' },
		avatarUrl: { type: String, default: '' },
		admins: [{ type: Schema.Types.ObjectId, ref: 'User' }],
		participants: {
			type: [{ type: Schema.Types.ObjectId, ref: 'User' }],
			validate: [
				function (v) {
					return Array.isArray(v) && (this.isGroup ? v.length >= 1 : v.length === 2);
				},
				'Invalid chat participants',
			],
		},
		pairKey: { type: String, unique: true, sparse: true },
		// Bumped on every new message: the chat list is sorted by it
		lastActivityAt: { type: Date, default: Date.now },
	},
	{ timestamps: true }
);

chatSchema.index({ participants: 1, lastActivityAt: -1 });

chatSchema.statics.makePairKey = (a, b) => [String(a), String(b)].sort().join(':');

module.exports = model('Chat', chatSchema);
