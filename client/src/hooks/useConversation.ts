import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage } from '~/lib/api';
import { useAuth } from '~/context/AuthContext';
import { useSocket, useSocketEvent } from '~/context/SocketContext';
import type { Message, MessageReaction, MessageStatus, ReplyPreview } from '~/types';
import { makeMessageId, mergeMessages } from '~/utils/messages';
import { decryptMessageDto, decryptText, encryptText } from '~/utils/e2e';
import { enqueueOutbox, getChatOutbox, removeOutbox } from '~/utils/outbox';
import { toast } from 'sonner';

const SEND_TIMEOUT_MS = 10_000;

interface SendOptions {
	replyTo?: ReplyPreview | null;
	useE2E?: boolean;
}

/**
 * Everything about one open conversation: messages, older pagination (A1), optimistic send & offline outbox (C2),
 * replies (B1), reactions (B2), delete (B3), edit (B4), stars & forwarding (C5), typing (D1), and E2E decryption (D3).
 */
export const useConversation = (chatId: string, partnerPublicKey?: string, isGroup = false) => {
	const { user } = useAuth();
	const { socket, connected } = useSocket();
	const [messages, setMessages] = useState<Message[]>([]);
	const [hasMore, setHasMore] = useState(false);
	const [loading, setLoading] = useState(true);
	const [loadingMore, setLoadingMore] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [typingUserIds, setTypingUserIds] = useState<string[]>([]);
	const typingTimers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
	const messagesRef = useRef<Message[]>([]);
	messagesRef.current = messages;
	const flushingRef = useRef(false);
	const me = user?._id ?? '';

	const decryptList = useCallback(
		async (list: Message[]) => {
			if (!me) return list;
			return Promise.all(list.map((m) => decryptMessageDto(m, me, partnerPublicKey)));
		},
		[me, partnerPublicKey]
	);

	const setStatus = useCallback((id: string, status: MessageStatus, onlyIf?: MessageStatus[]) => {
		setMessages((prev) => prev.map((m) => (m._id === id && (!onlyIf || onlyIf.includes(m.status)) ? { ...m, status } : m)));
	}, []);

	/** Tells the server that I have seen the other participants' messages that are not yet "read" */
	const reportRead = useCallback(
		(list: Message[]) => {
			const ids = list.filter((m) => m.sender !== me && m.type !== 'system' && m.status !== 'read').map((m) => m._id);
			if (ids.length && socket && document.visibilityState === 'visible') socket.emit('messages_read', { chatId, messageIds: ids });
		},
		[socket, chatId, me]
	);

	const outboxMessagesForChat = useCallback((): Message[] => {
		if (!me) return [];
		return getChatOutbox(me, chatId).map((item) => ({
			_id: item._id,
			chat: item.chatId,
			sender: item.sender,
			content: item.displayContent,
			replyTo: item.replyTo || null,
			status: 'sending' as MessageStatus,
			encrypted: !!item.encrypted,
			createdAt: item.createdAt,
		}));
	}, [me, chatId]);

	// Loads the latest page and keeps queued/pending messages intact.
	const load = useCallback(async () => {
		const { data } = await api.get(`/messages/${chatId}`);
		const serverMsgs = await decryptList(data.messages as Message[]);
		setHasMore(!!data.hasMore);
		const localPending = outboxMessagesForChat();
		setMessages((prev) => {
			const stillSending = prev.filter((m) => m.status === 'sending' || m.status === 'failed');
			return mergeMessages(serverMsgs, [...localPending, ...stillSending]);
		});
		reportRead(serverMsgs);
	}, [chatId, decryptList, outboxMessagesForChat, reportRead]);

	// A1: Load older messages before the oldest currently loaded message
	const loadOlder = useCallback(async (): Promise<boolean> => {
		if (loadingMore || !hasMore) return false;
		const oldest = messagesRef.current.find((m) => m.status !== 'sending' && m.status !== 'failed');
		if (!oldest) return false;
		setLoadingMore(true);
		try {
			const { data } = await api.get(`/messages/${chatId}`, { params: { limit: 50, before: oldest._id } });
			const older = await decryptList(data.messages as Message[]);
			setHasMore(!!data.hasMore);
			if (older.length) {
				setMessages((prev) => mergeMessages(older, prev));
				reportRead(older);
			}
			return !!data.hasMore;
		} catch (err) {
			toast.error(errorMessage(err, 'Could not load older messages'));
			return false;
		} finally {
			setLoadingMore(false);
		}
	}, [chatId, decryptList, hasMore, loadingMore, reportRead]);

	useEffect(() => {
		let cancelled = false;
		setLoading(true);
		setError(null);
		setHasMore(false);
		setMessages(outboxMessagesForChat());
		setTypingUserIds([]);
		load()
			.catch((err) => {
				if (!cancelled) setError(errorMessage(err, 'Could not load messages'));
			})
			.finally(() => {
				if (!cancelled) setLoading(false);
			});
		return () => {
			cancelled = true;
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [chatId, me]);

	// Re-decrypt when partner's publicKey updates
	useEffect(() => {
		if (!partnerPublicKey || !messagesRef.current.length) return;
		void decryptList(messagesRef.current).then((decrypted) => {
			setMessages((prev) => mergeMessages(prev, decrypted));
		});
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [partnerPublicKey]);

	// After a lost connection comes back, fetch missed messages
	useEffect(() => {
		if (!socket) return;
		const onReconnect = () => load().catch(() => {});
		socket.io.on('reconnect', onReconnect);
		return () => {
			socket.io.off('reconnect', onReconnect);
		};
	}, [socket, load]);

	// Coming back to this tab marks visible messages as read
	useEffect(() => {
		const onVisible = () => reportRead(messagesRef.current);
		document.addEventListener('visibilitychange', onVisible);
		return () => document.removeEventListener('visibilitychange', onVisible);
	}, [reportRead]);

	const emitOutboxItem = useCallback(
		(item: {
			_id: string;
			chatId: string;
			content: string;
			replyTo?: ReplyPreview | null;
			encrypted?: boolean;
			encryptionIv?: string;
			senderPublicKey?: string;
		}) =>
			new Promise<boolean>((resolve) => {
				if (!socket?.connected) return resolve(false);
				socket.timeout(SEND_TIMEOUT_MS).emit(
					'newMessage',
					{
						chatId: item.chatId,
						message: item.content,
						_id: item._id,
						replyTo: item.replyTo?._id || null,
						encrypted: !!item.encrypted,
						encryptionIv: item.encryptionIv || '',
						senderPublicKey: item.senderPublicKey || '',
					},
					(err: Error | null, res?: { ok: boolean; error?: string; rateLimited?: boolean }) => {
						if (err || !res?.ok) {
							if (res?.rateLimited) toast.error(res.error || 'Slow down!');
							resolve(false);
						} else {
							resolve(true);
						}
					}
				);
			}),
		[socket]
	);

	// C2: Flush offline outbox strictly in order whenever socket connects
	const flushOutbox = useCallback(async () => {
		if (!me || !socket?.connected || flushingRef.current) return;
		const items = getChatOutbox(me, chatId);
		if (!items.length) return;
		flushingRef.current = true;
		try {
			for (const item of items) {
				if (!socket.connected) break;
				setStatus(item._id, 'sending');
				const ok = await emitOutboxItem(item);
				if (ok) {
					removeOutbox(me, item._id);
				} else {
					setStatus(item._id, 'failed', ['sending']);
					break;
				}
			}
		} finally {
			flushingRef.current = false;
		}
	}, [me, chatId, socket, emitOutboxItem, setStatus]);

	useEffect(() => {
		if (connected) void flushOutbox();
	}, [connected, flushOutbox]);

	useSocketEvent<Message>('messageSent', (msg) => {
		if (msg.chat !== chatId) return;
		if (me) removeOutbox(me, msg._id);
		void decryptMessageDto(msg, me, partnerPublicKey).then((dec) => {
			setMessages((prev) => mergeMessages(prev, [dec]));
		});
	});

	useSocketEvent<Message>('newMessageReceived', (msg) => {
		if (msg.chat !== chatId) return;
		void decryptMessageDto(msg, me, partnerPublicKey).then((dec) => {
			setMessages((prev) => mergeMessages(prev, [dec]));
		});
		setTypingUserIds((prev) => prev.filter((id) => id !== msg.sender));
	});

	useSocketEvent<{ chatId: string; messageIds: string[]; status: MessageStatus }>('messages_status', (e) => {
		if (e.chatId !== chatId) return;
		setMessages((prev) => mergeMessages(prev, prev.filter((m) => e.messageIds.includes(m._id)).map((m) => ({ ...m, status: e.status }))));
	});

	useSocketEvent<{ chatId: string; messageId: string; reactions: MessageReaction[] }>('message_reaction', (e) => {
		if (e.chatId !== chatId) return;
		setMessages((prev) => prev.map((m) => (m._id === e.messageId ? { ...m, reactions: e.reactions } : m)));
	});

	useSocketEvent<{
		chatId: string;
		messageId: string;
		content: string;
		editedAt: string;
		encrypted?: boolean;
		encryptionIv?: string;
		senderPublicKey?: string;
	}>('message_edited', async (e) => {
		if (e.chatId !== chatId) return;
		let displayContent = e.content;
		let decryptionError = false;
		if (e.encrypted && e.encryptionIv) {
			const senderId = messagesRef.current.find((m) => m._id === e.messageId)?.sender;
			const key = senderId === me ? partnerPublicKey || '' : e.senderPublicKey || partnerPublicKey || '';
			const plain = await decryptText(me, e.content, e.encryptionIv, key);
			if (plain !== null) displayContent = plain;
			else {
				displayContent = '🔒 Unable to decrypt (key changed or missing on this device)';
				decryptionError = true;
			}
		}
		setMessages((prev) =>
			prev.map((m) =>
				m._id === e.messageId
					? { ...m, content: displayContent, editedAt: e.editedAt, encrypted: !!e.encrypted, decryptionError }
					: m
			)
		);
	});

	useSocketEvent<{ chatId: string; messageId: string; scope: 'me' | 'everyone'; deletedForEveryoneAt?: string }>('message_deleted', (e) => {
		if (e.chatId !== chatId) return;
		if (e.scope === 'me') {
			setMessages((prev) => prev.filter((m) => m._id !== e.messageId));
			return;
		}
		setMessages((prev) =>
			prev.map((m) => {
				if (m._id === e.messageId) {
					return {
						...m,
						content: '',
						attachments: [],
						reactions: [],
						deleted: true,
						deletedForEveryoneAt: e.deletedForEveryoneAt || new Date().toISOString(),
						encrypted: false,
					};
				}
				if (m.replyTo?._id === e.messageId) {
					return { ...m, replyTo: { ...m.replyTo, content: '', hasAttachments: false, deleted: true } };
				}
				return m;
			})
		);
	});

	useSocketEvent<{ chatId: string; messageId: string; starred: boolean }>('message_starred', (e) => {
		if (e.chatId !== chatId) return;
		setMessages((prev) => prev.map((m) => (m._id === e.messageId ? { ...m, starred: e.starred } : m)));
	});

	useSocketEvent<{ chatId: string; senderId: string }>('typing', (e) => {
		if (e.chatId !== chatId || e.senderId === me) return;
		setTypingUserIds((prev) => (prev.includes(e.senderId) ? prev : [...prev, e.senderId]));
		const existing = typingTimers.current.get(e.senderId);
		if (existing) clearTimeout(existing);
		typingTimers.current.set(
			e.senderId,
			setTimeout(() => setTypingUserIds((prev) => prev.filter((id) => id !== e.senderId)), 6000)
		);
	});

	useSocketEvent<{ chatId: string; senderId?: string }>('stopTyping', (e) => {
		if (e.chatId !== chatId) return;
		if (e.senderId) setTypingUserIds((prev) => prev.filter((id) => id !== e.senderId));
		else setTypingUserIds([]);
	});

	useEffect(
		() => () => {
			typingTimers.current.forEach((t) => clearTimeout(t));
			typingTimers.current.clear();
		},
		[]
	);

	// Files and voice notes: supports optional caption (B6) and replyTo (B1)
	const [uploads, setUploads] = useState<{ id: string; label: string }[]>([]);

	const sendFiles = useCallback(
		async (files: File[] | Blob, type: string, opts?: { caption?: string; replyTo?: ReplyPreview | null }) => {
			const list = Array.isArray(files) ? files : [files];
			if (!list.length) return;
			if (Array.isArray(files) && files.length > 5) return toast.info(`You can only send up to 5 ${type} at a time.`);
			const form = new FormData();
			form.append('chatId', chatId);
			if (opts?.caption?.trim()) form.append('content', opts.caption.trim());
			if (opts?.replyTo?._id) form.append('replyTo', opts.replyTo._id);
			if (Array.isArray(files)) files.forEach((f) => form.append('files', f));
			else {
				const mime = (files.type || 'audio/webm').split(';')[0];
				const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : mime.includes('wav') ? 'wav' : 'webm';
				form.append('files', files, `${type}_${Date.now()}.${ext}`);
			}
			const uploadId = `upload-${Date.now()}-${Math.random().toString(36).slice(2)}`;
			const label = type === 'audio' ? 'voice message' : `${list.length} ${type.toLowerCase().replace(/s$/, '')}${list.length > 1 ? 's' : ''}`;
			setUploads((prev) => [...prev, { id: uploadId, label }]);
			try {
				const { data } = await api.post('/messages/attachments', form, { timeout: 120_000 });
				const dec = await decryptMessageDto(data.message as Message, me, partnerPublicKey);
				setMessages((prev) => mergeMessages(prev, [dec]));
			} catch (err) {
				toast.error(errorMessage(err, `Failed to send ${type}`));
			} finally {
				setUploads((prev) => prev.filter((u) => u.id !== uploadId));
			}
		},
		[chatId, me, partnerPublicKey]
	);

	const send = useCallback(
		async (text: string, opts?: SendOptions) => {
			const plain = text.trim();
			if (!plain || !me) return;
			const id = makeMessageId();
			const createdAt = new Date().toISOString();

			let wireContent = plain;
			let encrypted = false;
			let encryptionIv = '';
			let senderPublicKey = '';

			if (opts?.useE2E && !isGroup && partnerPublicKey) {
				const enc = await encryptText(me, partnerPublicKey, plain);
				if (enc) {
					wireContent = enc.content;
					encrypted = true;
					encryptionIv = enc.encryptionIv;
					senderPublicKey = enc.senderPublicKey;
				}
			}

			const optimistic: Message = {
				_id: id,
				chat: chatId,
				sender: me,
				content: plain,
				replyTo: opts?.replyTo || null,
				status: 'sending',
				encrypted,
				createdAt,
			};
			setMessages((prev) => mergeMessages(prev, [optimistic]));

			const outboxItem = {
				_id: id,
				chatId,
				sender: me,
				content: wireContent,
				displayContent: plain,
				replyTo: opts?.replyTo || null,
				encrypted,
				encryptionIv,
				senderPublicKey,
				createdAt,
			};
			enqueueOutbox(me, outboxItem);
			socket?.emit('stopTyping', { chatId });

			if (socket?.connected) {
				void flushOutbox();
			}
		},
		[chatId, me, isGroup, partnerPublicKey, socket, flushOutbox]
	);

	const retry = useCallback(
		(id: string) => {
			if (!me) return;
			const item = getChatOutbox(me, chatId).find((i) => i._id === id);
			if (!item) return;
			setStatus(id, 'sending');
			void flushOutbox();
		},
		[me, chatId, setStatus, flushOutbox]
	);

	const reactToMessage = useCallback(
		async (messageId: string, emoji: string | null) => {
			if (!me) return;
			const target = messagesRef.current.find((m) => m._id === messageId);
			if (!target || target.status === 'sending' || target.status === 'failed' || target.deleted) return;

			const prevReactions = target.reactions || [];
			const alreadySame = !!emoji && prevReactions.some((r) => r.user === me && r.emoji === emoji);
			const nextReactions = prevReactions.filter((r) => r.user !== me);
			if (emoji && !alreadySame) nextReactions.push({ user: me, emoji });

			const setReactions = (reactions: MessageReaction[]) =>
				setMessages((prev) => prev.map((m) => (m._id === messageId ? { ...m, reactions } : m)));

			setReactions(nextReactions);

			if (socket?.connected) {
				socket
					.timeout(SEND_TIMEOUT_MS)
					.emit('message_reaction', { chatId, messageId, emoji }, (err: Error | null, res?: { ok: boolean; reactions?: MessageReaction[]; error?: string }) => {
						if (err || !res?.ok) {
							setReactions(prevReactions);
							toast.error(res?.error || 'Could not update reaction');
						} else if (res.reactions) {
							setReactions(res.reactions);
						}
					});
				return;
			}

			try {
				const { data } = await api.put(`/messages/${chatId}/${messageId}/reaction`, { emoji });
				if (Array.isArray(data.reactions)) setReactions(data.reactions);
			} catch (err) {
				setReactions(prevReactions);
				toast.error(errorMessage(err, 'Could not update reaction'));
			}
		},
		[chatId, me, socket]
	);

	const editMessage = useCallback(
		async (messageId: string, newText: string, useE2E = false) => {
			const plain = newText.trim();
			if (!plain || !me) return false;
			let wireContent = plain;
			let encrypted = false;
			let encryptionIv = '';
			let senderPublicKey = '';

			if (useE2E && !isGroup && partnerPublicKey) {
				const enc = await encryptText(me, partnerPublicKey, plain);
				if (enc) {
					wireContent = enc.content;
					encrypted = true;
					encryptionIv = enc.encryptionIv;
					senderPublicKey = enc.senderPublicKey;
				}
			}

			try {
				await api.patch(`/messages/${chatId}/${messageId}`, {
					content: wireContent,
					encrypted,
					encryptionIv,
					senderPublicKey,
				});
				return true;
			} catch (err) {
				toast.error(errorMessage(err, 'Could not edit message'));
				return false;
			}
		},
		[chatId, me, isGroup, partnerPublicKey]
	);

	const deleteMessage = useCallback(
		async (messageId: string, scope: 'me' | 'everyone') => {
			try {
				await api.delete(`/messages/${chatId}/${messageId}`, { params: { scope } });
				return true;
			} catch (err) {
				toast.error(errorMessage(err, 'Could not delete message'));
				return false;
			}
		},
		[chatId]
	);

	const toggleStar = useCallback(
		async (messageId: string) => {
			try {
				await api.put(`/messages/${chatId}/${messageId}/star`);
			} catch (err) {
				toast.error(errorMessage(err, 'Could not update star'));
			}
		},
		[chatId]
	);

	const forwardMessage = useCallback(
		async (messageId: string, targetChatIds: string[]) => {
			try {
				await api.post('/messages/forward', { sourceChatId: chatId, messageId, targetChatIds });
				toast.success(`Forwarded to ${targetChatIds.length} chat${targetChatIds.length > 1 ? 's' : ''}`);
				return true;
			} catch (err) {
				toast.error(errorMessage(err, 'Could not forward message'));
				return false;
			}
		},
		[chatId]
	);

	// "typing…" throttled to at most once every 2.5 s
	const lastTypingSent = useRef(0);
	const stopTimer = useRef<ReturnType<typeof setTimeout>>();
	const notifyTyping = useCallback(() => {
		const now = Date.now();
		if (now - lastTypingSent.current > 2500) {
			lastTypingSent.current = now;
			socket?.emit('typing', { chatId });
		}
		clearTimeout(stopTimer.current);
		stopTimer.current = setTimeout(() => {
			lastTypingSent.current = 0;
			socket?.emit('stopTyping', { chatId });
		}, 2000);
	}, [socket, chatId]);
	useEffect(() => () => clearTimeout(stopTimer.current), [chatId]);

	return {
		messages,
		hasMore,
		loadingMore,
		loadOlder,
		uploads,
		loading,
		error,
		typingUserIds,
		partnerTyping: typingUserIds.length > 0,
		send,
		sendFiles,
		retry,
		reactToMessage,
		editMessage,
		deleteMessage,
		toggleStar,
		forwardMessage,
		notifyTyping,
	};
};
