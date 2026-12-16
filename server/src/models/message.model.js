const { Schema, model } = require('mongoose');

const attachmentSchema = new Schema(
	{
		url: { type: String, required: true },
		name: { type: String },
		// image | video | audio | file, so the chat knows how to show it
		kind: { type: String, enum: ['image', 'video', 'audio', 'file'], default: 'file' },
		mimetype: { type: String },
		size: { type: Number },
	},
	{ _id: false }
);

const reactionSchema = new Schema(
	{
		user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
		emoji: { type: String, required: true, trim: true, maxlength: 16 },
	},
	{ _id: false }
);

const messageSchema = new Schema(
	{
		chat: { type: Schema.Types.ObjectId, ref: 'Chat', required: true },
		sender: { type: Schema.Types.ObjectId, ref: 'User', required: true },
		content: { type: String, trim: true, maxlength: 4000, default: '' },
		attachments: { type: [attachmentSchema], default: [] },
		type: { type: String, enum: ['text', 'system'], default: 'text' },
		// sent -> delivered (all other participants have it) -> read (all other participants read it)
		status: { type: String, enum: ['sent', 'delivered', 'read'], default: 'sent' },
		deliveredTo: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
		readBy: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
		replyTo: { type: Schema.Types.ObjectId, ref: 'Message', default: null },
		reactions: { type: [reactionSchema], default: [] },
		deletedFor: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
		deletedForEveryoneAt: { type: Date, default: null },
		editedAt: { type: Date, default: null },
		starredBy: { type: [{ type: Schema.Types.ObjectId, ref: 'User' }], default: [] },
		forwarded: { type: Boolean, default: false },
		encrypted: { type: Boolean, default: false },
		encryptionIv: { type: String, default: '' },
		senderPublicKey: { type: String, default: '' },
	},
	{ timestamps: true }
);

messageSchema.index({ chat: 1, createdAt: -1 });
messageSchema.index({ chat: 1, sender: 1, status: 1 });
messageSchema.index({ content: 'text' });

module.exports = model('Message', messageSchema);
