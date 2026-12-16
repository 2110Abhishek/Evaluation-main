export interface User {
	_id: string;
	name: string;
	email?: string;
	avatarUrl?: string;
	about?: string;
	lastSeenAt?: string | null;
	publicKey?: string;
}

export type MessageStatus = 'sending' | 'failed' | 'sent' | 'delivered' | 'read';

export interface Attachment {
	url: string;
	name?: string;
	kind?: 'image' | 'video' | 'audio' | 'file';
	mimetype?: string;
	size?: number;
}

export interface MessageReaction {
	user: string;
	emoji: string;
}

export interface ReplyPreview {
	_id: string;
	sender?: string;
	content?: string;
	hasAttachments?: boolean;
	deleted?: boolean;
	encrypted?: boolean;
	encryptionIv?: string;
	senderPublicKey?: string;
}

export interface Message {
	_id: string;
	chat: string;
	/** the sender's user id */
	sender: string;
	content: string;
	attachments?: Attachment[];
	type?: 'text' | 'system';
	status: MessageStatus;
	replyTo?: ReplyPreview | null;
	reactions?: MessageReaction[];
	deleted?: boolean;
	deletedForEveryoneAt?: string | null;
	editedAt?: string | null;
	forwarded?: boolean;
	starred?: boolean;
	encrypted?: boolean;
	encryptionIv?: string;
	senderPublicKey?: string;
	decryptionError?: boolean;
	createdAt: string;
}

export interface Partner extends User {
	online?: boolean;
}

export interface LastMessage {
	_id?: string;
	content: string;
	hasAttachments: boolean;
	senderId: string;
	status: MessageStatus;
	type?: 'text' | 'system';
	deleted?: boolean;
	editedAt?: string | null;
	encrypted?: boolean;
	encryptionIv?: string;
	senderPublicKey?: string;
	createdAt: string;
}

export interface ChatSummary {
	_id: string;
	isGroup?: boolean;
	name?: string;
	avatarUrl?: string;
	admins?: string[];
	participants?: Partner[];
	partner: Partner | null;
	lastActivityAt: string;
	lastMessage?: LastMessage | null;
	unreadCount?: number;
	pinnedAt?: string | null;
	muted?: boolean;
	archived?: boolean;
}
