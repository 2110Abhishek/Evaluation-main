const { Schema, model } = require('mongoose');

// Per-user chat inbox preferences (never shared with other participants)
const chatPreferenceSchema = new Schema(
	{
		user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
		chat: { type: Schema.Types.ObjectId, ref: 'Chat', required: true },
		pinnedAt: { type: Date, default: null },
		muted: { type: Boolean, default: false },
		archived: { type: Boolean, default: false },
	},
	{ timestamps: true }
);

chatPreferenceSchema.index({ user: 1, chat: 1 }, { unique: true });

module.exports = model('ChatPreference', chatPreferenceSchema);

