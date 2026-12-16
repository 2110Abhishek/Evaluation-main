import { useCallback, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { api, fileUrl } from '~/lib/api';
import { useAuth } from '~/context/AuthContext';
import { useSocket, useSocketEvent } from '~/context/SocketContext';
import type { ChatSummary, Message, MessageStatus, User } from '~/types';
import { previewOf } from '~/utils/messages';

export const INBOX_KEY = ['chats'];

const sortInbox = (list: ChatSummary[]) =>
	[...list].sort((a, b) => {
		const ap = a.pinnedAt ? new Date(a.pinnedAt).getTime() : 0;
		const bp = b.pinnedAt ? new Date(b.pinnedAt).getTime() : 0;
		if (Boolean(ap) !== Boolean(bp)) return bp ? 1 : -1;
		if (ap !== bp) return bp - ap;
		return new Date(b.lastActivityAt).getTime() - new Date(a.lastActivityAt).getTime();
	});

const isVisible = () => document.visibilityState === 'visible';

/**
 * The chat list: every 1:1 and group chat with its last message, unread count, pin/mute/archive flags,
 * browser notifications, and live presence/profile updates.
 */
export const useChatInbox = (openChatId?: string) => {
	const { user } = useAuth();
	const { socket } = useSocket();
	const queryClient = useQueryClient();
	const navigate = useNavigate();
	const openRef = useRef(openChatId);
	openRef.current = openChatId;

	const query = useQuery({
		queryKey: INBOX_KEY,
		queryFn: async () => (await api.get('/chats')).data.chats as ChatSummary[],
		enabled: !!user,
		refetchOnWindowFocus: false,
	});

	const update = useCallback(
		(fn: (chats: ChatSummary[]) => ChatSummary[]) => queryClient.setQueryData<ChatSummary[]>(INBOX_KEY, (prev) => fn(prev ?? [])),
		[queryClient]
	);

	const clearUnread = useCallback(
		(chatId: string) => update((chats) => chats.map((c) => (c._id === chatId && c.unreadCount ? { ...c, unreadCount: 0 } : c))),
		[update]
	);

	const applyMessage = useCallback(
		(msg: Message, mine: boolean) => {
			const chats = queryClient.getQueryData<ChatSummary[]>(INBOX_KEY) ?? [];
			const target = chats.find((c) => c._id === msg.chat);
			if (!target) {
				queryClient.invalidateQueries({ queryKey: INBOX_KEY });
				return;
			}
			const looking = openRef.current === msg.chat && isVisible();
			const countUnread = !mine && !looking && msg.type !== 'system';

			update((prev) =>
				sortInbox(
					prev.map((c) =>
						c._id !== msg.chat
							? c
							: {
									...c,
									lastActivityAt: msg.createdAt,
									lastMessage: {
										_id: msg._id,
										content: msg.content,
										hasAttachments: !!msg.attachments?.length,
										senderId: msg.sender,
										status: msg.status,
										type: msg.type,
										deleted: !!msg.deleted,
										editedAt: msg.editedAt || null,
										encrypted: !!msg.encrypted,
										encryptionIv: msg.encryptionIv || '',
										senderPublicKey: msg.senderPublicKey || '',
										createdAt: msg.createdAt,
									},
									unreadCount: countUnread ? (c.unreadCount || 0) + 1 : c.unreadCount,
								}
					)
				)
			);

			// Browser notification (C3): only when tab is hidden or user is looking at another chat, and chat is not muted
			if (
				!mine &&
				!looking &&
				!target.muted &&
				msg.type !== 'system' &&
				typeof Notification !== 'undefined' &&
				Notification.permission === 'granted'
			) {
				const title = target.isGroup ? target.name || 'Group chat' : target.partner?.name || 'New message';
				const senderName =
					target.isGroup && target.participants
						? target.participants.find((p) => p._id === msg.sender)?.name
						: undefined;
				const preview = previewOf(msg.content, !!msg.attachments?.length, {
					deleted: msg.deleted,
					encrypted: msg.encrypted,
				});
				const body = senderName ? `${senderName}: ${preview}` : preview;
				const icon = (target.isGroup ? target.avatarUrl : target.partner?.avatarUrl) || undefined;
				const n = new Notification(title, {
					body,
					icon: icon ? fileUrl(icon) : undefined,
					tag: `chat-${msg.chat}`,
				});
				n.onclick = () => {
					window.focus();
					navigate(`/chats/${msg.chat}`);
					n.close();
				};
			}
		},
		[queryClient, update, navigate]
	);

	useSocketEvent<Message>('messageSent', (msg) => applyMessage(msg, true));

	useSocketEvent<Message>('newMessageReceived', (msg) => {
		const mine = msg.sender === user?._id;
		applyMessage(msg, mine);
		if (mine || msg.type === 'system') return;
		const looking = openRef.current === msg.chat && isVisible();
		socket?.emit(looking ? 'messages_read' : 'message_delivered', { chatId: msg.chat, messageIds: [msg._id] });
	});

	useSocketEvent<{ chatId: string; messageIds: string[]; status: MessageStatus }>('messages_status', ({ chatId, messageIds, status }) =>
		update((chats) =>
			chats.map((c) =>
				c._id === chatId && c.lastMessage?._id && messageIds.includes(c.lastMessage._id)
					? { ...c, lastMessage: { ...c.lastMessage, status } }
					: c
			)
		)
	);

	// Live edit & delete updates for the inbox preview (B3, B4)
	useSocketEvent<{
		chatId: string;
		messageId: string;
		content: string;
		editedAt?: string;
		encrypted?: boolean;
		encryptionIv?: string;
		senderPublicKey?: string;
	}>('message_edited', (e) =>
		update((chats) =>
			chats.map((c) =>
				c._id === e.chatId && c.lastMessage?._id === e.messageId
					? {
							...c,
							lastMessage: {
								...c.lastMessage,
								content: e.content,
								editedAt: e.editedAt || new Date().toISOString(),
								encrypted: !!e.encrypted,
								encryptionIv: e.encryptionIv || '',
								senderPublicKey: e.senderPublicKey || '',
							},
						}
					: c
			)
		)
	);

	useSocketEvent<{ chatId: string; messageId: string; scope: 'me' | 'everyone' }>('message_deleted', (e) => {
		if (e.scope === 'me') {
			const hasLast = (queryClient.getQueryData<ChatSummary[]>(INBOX_KEY) ?? []).some(
				(c) => c._id === e.chatId && c.lastMessage?._id === e.messageId
			);
			if (hasLast) queryClient.invalidateQueries({ queryKey: INBOX_KEY });
			return;
		}
		update((chats) =>
			chats.map((c) =>
				c._id === e.chatId && c.lastMessage?._id === e.messageId
					? {
							...c,
							lastMessage: {
								...c.lastMessage,
								content: '',
								hasAttachments: false,
								deleted: true,
								encrypted: false,
							},
						}
					: c
			)
		);
	});

	// Live online / lastSeenAt updates (A4)
	useSocketEvent<{ userId: string; online: boolean; lastSeenAt?: string }>('isOnline', ({ userId, online, lastSeenAt }) =>
		update((chats) =>
			chats.map((c) => ({
				...c,
				partner:
					c.partner && c.partner._id === userId
						? { ...c.partner, online, lastSeenAt: lastSeenAt ?? c.partner.lastSeenAt }
						: c.partner,
				participants: c.participants?.map((p) =>
					p._id === userId ? { ...p, online, lastSeenAt: lastSeenAt ?? p.lastSeenAt } : p
				),
			}))
		)
	);

	// Live profile updates (A5, D3 publicKey)
	useSocketEvent<{ user: User }>('user_updated', ({ user: updatedUser }) => {
		update((chats) =>
			chats.map((c) => ({
				...c,
				partner: c.partner && c.partner._id === updatedUser._id ? { ...c.partner, ...updatedUser } : c.partner,
				participants: c.participants?.map((p) => (p._id === updatedUser._id ? { ...p, ...updatedUser } : p)),
			}))
		);
		queryClient.invalidateQueries({ queryKey: ['chat'] });
	});

	// Live group updates & per-user pin/mute/archive sync (C4, D1)
	useSocketEvent<{ chat: ChatSummary }>('chat_updated', ({ chat: next }) => {
		update((chats) => {
			const exists = chats.some((c) => c._id === next._id);
			if (!exists) return sortInbox([next, ...chats]);
			return sortInbox(
				chats.map((c) =>
					c._id === next._id
						? { ...c, ...next, pinnedAt: c.pinnedAt, muted: c.muted, archived: c.archived, unreadCount: c.unreadCount, lastMessage: c.lastMessage }
						: c
				)
			);
		});
		queryClient.setQueryData(['chat', next._id], (prev: ChatSummary | undefined) => (prev ? { ...prev, ...next } : next));
	});

	useSocketEvent<{ chatId: string }>('chat_removed', ({ chatId }) => {
		update((chats) => chats.filter((c) => c._id !== chatId));
	});

	useSocketEvent<{ chatId: string; pinnedAt: string | null; muted: boolean; archived: boolean }>('chat_settings', (s) => {
		update((chats) =>
			sortInbox(
				chats.map((c) => (c._id === s.chatId ? { ...c, pinnedAt: s.pinnedAt, muted: s.muted, archived: s.archived } : c))
			)
		);
	});

	useEffect(() => {
		if (openChatId) clearUnread(openChatId);
	}, [openChatId, query.data, clearUnread]);

	return { chats: query.data ?? [], loading: query.isLoading, error: query.error, clearUnread };
};
