const formatReply = (r) => {
	if (!r) return null;
	if (typeof r !== 'object' || !r._id) return { _id: String(r) };
	const deleted = !!r.deletedForEveryoneAt;
	return {
		_id: String(r._id),
		sender: String(r.sender?._id || r.sender),
		content: deleted ? '' : r.content || '',
		hasAttachments: !deleted && !!(r.attachments && r.attachments.length),
		deleted,
		encrypted: !!r.encrypted,
		encryptionIv: r.encryptionIv || '',
		senderPublicKey: r.senderPublicKey || '',
	};
};

// The shape of a message on the wire (REST and sockets use the same one)
const toMessageDto = (m, viewerId = null) => {
	const o = typeof m.toObject === 'function' ? m.toObject() : m;
	const deleted = !!o.deletedForEveryoneAt;
	const viewerStr = viewerId ? String(viewerId) : null;
	return {
		_id: String(o._id),
		chat: String(o.chat),
		sender: String(o.sender?._id || o.sender),
		content: deleted ? '' : o.content || '',
		attachments: deleted ? [] : o.attachments || [],
		type: o.type || 'text',
		status: o.status,
		replyTo: formatReply(o.replyTo),
		reactions: deleted
			? []
			: (o.reactions || []).map((r) => ({
					user: String(r.user?._id || r.user),
					emoji: r.emoji,
				})),
		deleted,
		deletedForEveryoneAt: o.deletedForEveryoneAt || null,
		editedAt: o.editedAt || null,
		forwarded: !!o.forwarded,
		starred: viewerStr ? (o.starredBy || []).some((u) => String(u) === viewerStr) : false,
		encrypted: !!o.encrypted,
		encryptionIv: o.encryptionIv || '',
		senderPublicKey: o.senderPublicKey || '',
		createdAt: o.createdAt,
	};
};

module.exports = { toMessageDto };
