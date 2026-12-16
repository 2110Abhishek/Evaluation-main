import type { ReplyPreview } from '~/types';

/**
 * Offline Outbox (C2):
 * Messages composed while offline are stored in localStorage with their client-generated `_id`,
 * rendered immediately as "sending", survive page reloads, and flush in order when Socket.IO reconnects.
 */
export interface OutboxItem {
	_id: string;
	chatId: string;
	sender: string;
	content: string;
	displayContent: string;
	replyTo?: ReplyPreview | null;
	encrypted?: boolean;
	encryptionIv?: string;
	senderPublicKey?: string;
	createdAt: string;
}

const keyFor = (userId: string) => `vedaz-outbox:${userId}`;

export const readOutbox = (userId: string): OutboxItem[] => {
	if (!userId) return [];
	try {
		const raw = localStorage.getItem(keyFor(userId));
		const list = raw ? (JSON.parse(raw) as OutboxItem[]) : [];
		return Array.isArray(list) ? list : [];
	} catch {
		return [];
	}
};

const writeOutbox = (userId: string, items: OutboxItem[]) => {
	if (!userId) return;
	try {
		if (items.length === 0) localStorage.removeItem(keyFor(userId));
		else localStorage.setItem(keyFor(userId), JSON.stringify(items));
	} catch {
		/* storage full */
	}
};

export const enqueueOutbox = (userId: string, item: OutboxItem) => {
	const current = readOutbox(userId).filter((i) => i._id !== item._id);
	current.push(item);
	current.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
	writeOutbox(userId, current);
};

export const removeOutbox = (userId: string, messageId: string) => {
	const next = readOutbox(userId).filter((i) => i._id !== messageId);
	writeOutbox(userId, next);
};

export const getChatOutbox = (userId: string, chatId: string) =>
	readOutbox(userId)
		.filter((i) => i.chatId === chatId)
		.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

