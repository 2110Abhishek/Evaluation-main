const { Schema, model } = require('mongoose');

const userSchema = new Schema(
	{
		name: { type: String, required: true, trim: true, maxlength: 60 },
		email: { type: String, required: true, unique: true, lowercase: true, trim: true },
		passwordHash: { type: String, required: true, select: false },
		avatarUrl: { type: String, default: '' },
		about: { type: String, default: 'Hey there! I am using Vedaz Chat.', maxlength: 140 },
		lastSeenAt: { type: Date, default: null },
		publicKey: { type: String, default: '' },
	},
	{ timestamps: true }
);

userSchema.index({ name: 'text' });

userSchema.set('toJSON', {
	transform: (_doc, ret) => {
		delete ret.passwordHash;
		delete ret.__v;
		return ret;
	},
});

module.exports = model('User', userSchema);
