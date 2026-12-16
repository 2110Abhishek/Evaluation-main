import {
	Ban,
	Check,
	CheckCheck,
	ChevronDown,
	Clock,
	CornerUpLeft,
	Forward,
	Info,
	LoaderCircle,
	Lock,
	LockOpen,
	MoreVertical,
	Pencil,
	Reply,
	Search,
	ShieldAlert,
	Star,
	Trash2,
	Users,
	WifiOff,
	X,
} from 'lucide-react';
import { Fragment, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MdArrowBack, MdAttachFile, MdDelete, MdFileCopy, MdImage, MdMic, MdPause, MdSend, MdVideocam } from 'react-icons/md';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '~/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import { Skeleton } from '~/components/ui/skeleton';
import { ChatComposer, composerActionClass, composerIconClass } from '~/components/chat-composer';
import { ChatSearchBar } from '~/components/ChatSearchBar';
import { EmojiPickerButton } from '~/components/EmojiPickerButton';
import { GroupInfoDialog } from '~/components/GroupDialogs';
import LinkifiedText from '~/components/LinkifiedText';
import { MediaPreviewModal, type StagedMediaItem } from '~/components/MediaPreviewModal';
import { DeleteMessageDialog, ForwardDialog } from '~/components/MessageDialogs';
import { ReactionPicker, ReactionPills, ReactionTriggerButton } from '~/components/MessageReactions';
import RenderAttachment from '~/components/RenderAttachment';
import { useAuth } from '~/context/AuthContext';
import { useSocket } from '~/context/SocketContext';
import { useConversation } from '~/hooks/useConversation';
import { fileUrl } from '~/lib/api';
import type { ChatSummary, Message, ReplyPreview } from '~/types';
import { isChatE2EEnabled, setChatE2EEnabled } from '~/utils/e2e';
import { fileFormat } from '~/utils/files';
import { formatClock, formatDayLabel, formatLastSeen } from '~/utils/format';

const MAX_STAGED = 5;
const FIFTEEN_MIN_MS = 15 * 60 * 1000;
const personPic = '/assets/person.jpg';

const sameDay = (a: string, b: string) => {
	const da = new Date(a);
	const db = new Date(b);
	return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth() && da.getDate() === db.getDate();
};

const renderHighlighted = (text: string, query: string) => {
	if (!query) return <LinkifiedText className='whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere] sm:text-base' text={text} />;
	const escaped = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
	const parts = text.split(new RegExp(`(${escaped})`, 'gi'));
	return (
		<p className='whitespace-pre-wrap text-sm leading-relaxed [overflow-wrap:anywhere] sm:text-base'>
			{parts.map((part, i) =>
				part.toLowerCase() === query.toLowerCase() ? (
					<mark key={i} className='rounded bg-yellow-200 px-0.5 text-black'>
						{part}
					</mark>
				) : (
					<Fragment key={i}>{part}</Fragment>
				)
			)}
		</p>
	);
};

/** One open 1:1 or group chat with all live features */
export const ConversationView = ({ chat, allChats = [] }: { chat: ChatSummary; allChats?: ChatSummary[] }) => {
	const navigate = useNavigate();
	const { user, e2eKeyLost, resetE2EKeys } = useAuth();
	const { onlineUsers, connected } = useSocket();
	const partner = chat.partner;
	const isGroup = !!chat.isGroup;
	const partnerPublicKey = !isGroup ? partner?.publicKey : undefined;

	const {
		messages,
		hasMore,
		loadingMore,
		loadOlder,
		uploads,
		loading,
		error,
		typingUserIds,
		partnerTyping,
		send,
		sendFiles,
		retry,
		reactToMessage,
		editMessage,
		deleteMessage,
		toggleStar,
		forwardMessage,
		notifyTyping,
	} = useConversation(chat._id, partnerPublicKey, isGroup);

	const bottomRef = useRef<HTMLDivElement>(null);
	const stickToBottom = useRef(true);
	const prevScrollHeightRef = useRef<number | null>(null);
	const prevMsgCountRef = useRef(0);
	const lastSeenMsgIdRef = useRef<string | null>(null);
	const msgRefs = useRef(new Map<string, HTMLDivElement>());

	const messageInputRef = useRef<HTMLTextAreaElement>(null);
	const imageRef = useRef<HTMLInputElement>(null);
	const fileRef = useRef<HTMLInputElement>(null);
	const videoRef = useRef<HTMLInputElement>(null);

	const [newMessage, setNewMessage] = useState('');
	const [unreadBelow, setUnreadBelow] = useState(0);
	const [showScrollBtn, setShowScrollBtn] = useState(false);

	// Interactive states
	const [reactionTarget, setReactionTarget] = useState<{ id: string; openBelow: boolean } | null>(null);
	const [replyingTo, setReplyingTo] = useState<Message | null>(null);
	const [editingMsg, setEditingMsg] = useState<Message | null>(null);
	const [deletingMsg, setDeletingMsg] = useState<Message | null>(null);
	const [forwardingMsg, setForwardingMsg] = useState<Message | null>(null);
	const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);
	const [showSearch, setShowSearch] = useState(false);
	const [searchQuery, setSearchQuery] = useState('');
	const [showGroupInfo, setShowGroupInfo] = useState(false);
	const [useE2E, setUseE2E] = useState(() => !isGroup && !!partnerPublicKey && isChatE2EEnabled(chat._id));

	const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
	const longPressStart = useRef<{ x: number; y: number } | null>(null);

	const me = user?._id ?? '';
	const online = !isGroup && !!partner && (onlineUsers.has(partner._id) || !!partner.online);

	const memberNameOf = useCallback(
		(senderId?: string) => {
			if (!senderId) return 'User';
			if (senderId === me) return 'You';
			if (!isGroup) return partner?.name || 'User';
			return chat.participants?.find((p) => p._id === senderId)?.name || 'Member';
		},
		[me, isGroup, partner?.name, chat.participants]
	);

	// Keep E2E state synced with local preference when partner key exists
	useEffect(() => {
		if (!isGroup && partnerPublicKey && isChatE2EEnabled(chat._id)) setUseE2E(true);
	}, [chat._id, isGroup, partnerPublicKey]);

	const toggleE2E = () => {
		if (isGroup) return;
		if (!partnerPublicKey) {
			return toast.info(`${partner?.name || 'Partner'} has not published an encryption key yet.`);
		}
		if (e2eKeyLost) {
			return toast.error('Reset your encryption key in Profile before enabling E2E.');
		}
		const next = !useE2E;
		setUseE2E(next);
		setChatE2EEnabled(chat._id, next);
		toast.success(next ? 'End-to-end encryption enabled for new messages' : 'End-to-end encryption turned off');
	};

	const clearLongPress = useCallback(() => {
		if (longPressTimer.current) {
			clearTimeout(longPressTimer.current);
			longPressTimer.current = null;
		}
		longPressStart.current = null;
	}, []);

	const closeReactionPicker = useCallback(() => setReactionTarget(null), []);

	const toggleReactionPicker = useCallback((msgId: string, anchorEl: HTMLElement | null) => {
		const containerTop = bottomRef.current?.getBoundingClientRect().top ?? 0;
		const anchorTop = anchorEl?.getBoundingClientRect().top ?? 0;
		setReactionTarget((prev) => (prev?.id === msgId ? null : { id: msgId, openBelow: anchorTop - containerTop < 64 }));
	}, []);

	useEffect(() => {
		setReactionTarget(null);
		setReplyingTo(null);
		setEditingMsg(null);
		setShowSearch(false);
		setSearchQuery('');
		setUnreadBelow(0);
		prevScrollHeightRef.current = null;
		prevMsgCountRef.current = 0;
		lastSeenMsgIdRef.current = null;
		return () => clearLongPress();
	}, [chat._id, clearLongPress]);

	// Scroll preservation on prepend (A1), auto-scroll on new bottom messages, and unread badge (A2)
	useLayoutEffect(() => {
		const el = bottomRef.current;
		if (!el) return;

		if (prevScrollHeightRef.current !== null) {
			const delta = el.scrollHeight - prevScrollHeightRef.current;
			el.scrollTop = delta;
			prevScrollHeightRef.current = null;
			prevMsgCountRef.current = messages.length;
			return;
		}

		const last = messages[messages.length - 1];
		const addedAtBottom =
			messages.length > prevMsgCountRef.current &&
			last &&
			last._id !== lastSeenMsgIdRef.current;

		if (stickToBottom.current || last?.sender === me || loading) {
			el.scrollTop = el.scrollHeight;
			setUnreadBelow(0);
		} else if (addedAtBottom && last && last.sender !== me && last.type !== 'system') {
			setUnreadBelow((n) => n + 1);
		}

		if (last) lastSeenMsgIdRef.current = last._id;
		prevMsgCountRef.current = messages.length;
	}, [messages, uploads, partnerTyping, loading, me]);

	const scrollToBottom = () => {
		const el = bottomRef.current;
		if (!el) return;
		stickToBottom.current = true;
		setUnreadBelow(0);
		setShowScrollBtn(false);
		el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
	};

	const triggerLoadOlder = async () => {
		const el = bottomRef.current;
		if (!el || loadingMore || !hasMore) return;
		prevScrollHeightRef.current = el.scrollHeight;
		await loadOlder();
	};

	const jumpToMessage = useCallback(
		async (targetId: string) => {
			const scrollAndFlash = (id: string) => {
				const node = msgRefs.current.get(id);
				if (!node) return false;
				node.scrollIntoView({ behavior: 'smooth', block: 'center' });
				setHighlightedMsgId(id);
				setTimeout(() => setHighlightedMsgId((cur) => (cur === id ? null : cur)), 2000);
				return true;
			};

			if (scrollAndFlash(targetId)) return;

			// Load older pages until found (up to 10 pages)
			let attempts = 0;
			let more = hasMore;
			while (more && attempts < 10) {
				attempts++;
				if (bottomRef.current) prevScrollHeightRef.current = bottomRef.current.scrollHeight;
				more = await loadOlder();
				await new Promise((r) => setTimeout(r, 60));
				if (scrollAndFlash(targetId)) return;
			}
			toast.info('Original message could not be loaded');
		},
		[hasMore, loadOlder]
	);

	// ---- Voice notes + Touch hold-to-record, slide-to-cancel (C1) ----
	const [recording, setRecording] = useState(false);
	const [recordingPaused, setRecordingPaused] = useState(false);
	const [recordingSeconds, setRecordingSeconds] = useState(0);
	const [holdRecording, setHoldRecording] = useState(false);
	const [slideCancelReady, setSlideCancelReady] = useState(false);
	const [mediaRecorder, setMediaRecorder] = useState<MediaRecorder | null>(null);
	const [audioUrl, setAudioUrl] = useState<string | null>(null);
	const [audioBlob, setAudioBlob] = useState<Blob | null>(null);
	const [isOpen, setIsOpen] = useState(false);
	const recordingIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
	const recordedChunksRef = useRef<Blob[]>([]);
	const sendWhenStoppedRef = useRef(false);
	const cancelHoldRef = useRef(false);
	const holdStartXRef = useRef<number | null>(null);
	const holdCancelledRef = useRef(false);
	const mediaStreamRef = useRef<MediaStream | null>(null);

	const onOpen = () => setIsOpen(true);
	const onClose = () => setIsOpen(false);

	const releaseMicrophone = () => {
		mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
		mediaStreamRef.current = null;
	};

	const startRecording = async (isHold = false) => {
		try {
			const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
			if (isHold && holdCancelledRef.current) {
				stream.getTracks().forEach((t) => t.stop());
				return;
			}
			mediaStreamRef.current = stream;
			const preferred = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
			const mimeType = preferred.find((type) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(type));
			const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
			recordedChunksRef.current = [];
			sendWhenStoppedRef.current = false;
			recorder.ondataavailable = (e) => {
				if (e.data && e.data.size > 0) recordedChunksRef.current.push(e.data);
			};
			recorder.onstop = () => {
				releaseMicrophone();
				const type = (recorder.mimeType || 'audio/webm').split(';')[0];
				const blob = new Blob(recordedChunksRef.current, { type });
				recordedChunksRef.current = [];
				if (cancelHoldRef.current || blob.size === 0) {
					cancelHoldRef.current = false;
					return;
				}
				if (sendWhenStoppedRef.current) {
					sendWhenStoppedRef.current = false;
					sendFiles(blob, 'audio', { replyTo: replyingTo ? toReplyPreview(replyingTo) : null });
					setReplyingTo(null);
					return;
				}
				setAudioBlob(blob);
				setAudioUrl(URL.createObjectURL(blob));
				onOpen();
			};
			setMediaRecorder(recorder);
			recorder.start();
			setRecording(true);
			setHoldRecording(isHold);
			setSlideCancelReady(false);
			setRecordingSeconds(0);
			if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
			recordingIntervalRef.current = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
		} catch (error) {
			console.error('Error accessing microphone:', error);
			releaseMicrophone();
			setRecording(false);
			setHoldRecording(false);
			toast.error('Error accessing microphone');
		}
	};

	const startRecordingTimer = () => {
		if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
		recordingIntervalRef.current = setInterval(() => setRecordingSeconds((s) => s + 1), 1000);
	};

	const togglePauseRecording = () => {
		if (!mediaRecorder) return;
		if (mediaRecorder.state === 'recording') {
			mediaRecorder.pause();
			if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
			setRecordingPaused(true);
		} else if (mediaRecorder.state === 'paused') {
			mediaRecorder.resume();
			startRecordingTimer();
			setRecordingPaused(false);
		}
	};

	const stopRecording = (sendNow = false) => {
		setRecordingPaused(false);
		setHoldRecording(false);
		setSlideCancelReady(false);
		sendWhenStoppedRef.current = sendNow;
		if (mediaRecorder && mediaRecorder.state !== 'inactive') mediaRecorder.stop();
		else releaseMicrophone();
		setRecording(false);
		if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
	};

	const cancelRecording = () => {
		cancelHoldRef.current = true;
		recordedChunksRef.current = [];
		sendWhenStoppedRef.current = false;
		if (mediaRecorder && mediaRecorder.state !== 'inactive') {
			mediaRecorder.onstop = () => {
				cancelHoldRef.current = false;
				releaseMicrophone();
			};
			mediaRecorder.stop();
		} else {
			releaseMicrophone();
		}
		setAudioUrl(null);
		setAudioBlob(null);
		setRecording(false);
		setHoldRecording(false);
		setSlideCancelReady(false);
		setRecordingPaused(false);
		setRecordingSeconds(0);
		if (recordingIntervalRef.current) clearInterval(recordingIntervalRef.current);
		onClose();
	};

	const sendAudioMessage = () => {
		if (!audioBlob) return;
		onClose();
		sendFiles(audioBlob, 'audio', { replyTo: replyingTo ? toReplyPreview(replyingTo) : null });
		setReplyingTo(null);
		setAudioUrl(null);
	};

	useEffect(() => () => releaseMicrophone(), []);

	// ---- Media preview before sending with caption (B6) ----
	const [stagedFiles, setStagedFiles] = useState<StagedMediaItem[]>([]);
	const [showPreviewModal, setShowPreviewModal] = useState(false);

	const stageFiles = (files: File[], openModal: boolean) => {
		if (!files.length) return;
		const room = Math.max(0, MAX_STAGED - stagedFiles.length);
		if (files.length > room) toast.info(`You can send up to ${MAX_STAGED} files at a time.`);
		const added = files.slice(0, room).map((file) => ({
			id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
			file,
			preview: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
		}));
		if (added.length) {
			setStagedFiles((prev) => [...prev, ...added]);
			if (openModal) setShowPreviewModal(true);
		}
	};

	const fileChangeHandler = (e: React.ChangeEvent<HTMLInputElement>, key: string) => {
		const files = e.target?.files ? Array.from(e.target.files) : [];
		e.target.value = '';
		if (!files.length) return;
		if (key === 'Images') {
			stageFiles(files, true);
		} else {
			sendFiles(files, key, { replyTo: replyingTo ? toReplyPreview(replyingTo) : null });
			setReplyingTo(null);
		}
	};

	const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
		const files = Array.from(e.clipboardData?.files || []);
		if (files.length === 0) return;
		e.preventDefault();
		stageFiles(files, true);
		messageInputRef.current?.focus();
	};

	const removeStagedFile = (id: string) => {
		const gone = stagedFiles.find((f) => f.id === id);
		if (gone?.preview) URL.revokeObjectURL(gone.preview);
		setStagedFiles((prev) => {
			const next = prev.filter((f) => f.id !== id);
			if (!next.length) setShowPreviewModal(false);
			return next;
		});
	};

	const clearStagedFiles = () => {
		stagedFiles.forEach((f) => f.preview && URL.revokeObjectURL(f.preview));
		setStagedFiles([]);
		setShowPreviewModal(false);
	};

	const sendStagedFiles = (caption = '') => {
		if (stagedFiles.length === 0) return;
		const files = stagedFiles.map((f) => f.file);
		clearStagedFiles();
		const replyTarget = replyingTo ? toReplyPreview(replyingTo) : null;
		setReplyingTo(null);
		const images = files.filter((f) => f.type.startsWith('image/'));
		const videos = files.filter((f) => f.type.startsWith('video/'));
		const others = files.filter((f) => !f.type.startsWith('image/') && !f.type.startsWith('video/'));
		if (images.length) sendFiles(images, 'Images', { caption, replyTo: replyTarget });
		if (videos.length) sendFiles(videos, 'Videos', { caption: images.length ? '' : caption, replyTo: replyTarget });
		if (others.length) sendFiles(others, 'Files', { caption: images.length || videos.length ? '' : caption, replyTo: replyTarget });
	};

	const toReplyPreview = (m: Message): ReplyPreview => ({
		_id: m._id,
		sender: m.sender,
		content: m.deleted ? '' : m.content,
		hasAttachments: !m.deleted && !!m.attachments?.length,
		deleted: !!m.deleted,
	});

	// A3: Insert emoji at cursor position
	const insertEmojiAtCursor = (emoji: string) => {
		const el = messageInputRef.current;
		if (!el) {
			setNewMessage((prev) => prev + emoji);
			return;
		}
		const start = el.selectionStart ?? newMessage.length;
		const end = el.selectionEnd ?? newMessage.length;
		const updated = newMessage.slice(0, start) + emoji + newMessage.slice(end);
		setNewMessage(updated);
		requestAnimationFrame(() => {
			el.focus();
			const caret = start + emoji.length;
			el.setSelectionRange(caret, caret);
		});
	};

	const handleEnterSend = async () => {
		if (editingMsg) {
			if (!newMessage.trim()) return;
			const ok = await editMessage(editingMsg._id, newMessage, useE2E);
			if (ok) {
				setEditingMsg(null);
				setNewMessage('');
				messageInputRef.current?.focus();
			}
			return;
		}
		if (stagedFiles.length > 0 && !showPreviewModal) {
			sendStagedFiles(newMessage.trim());
			setNewMessage('');
			return;
		}
		if (newMessage.trim()) {
			const reply = replyingTo ? toReplyPreview(replyingTo) : null;
			setReplyingTo(null);
			void send(newMessage, { replyTo: reply, useE2E });
			setNewMessage('');
			messageInputRef.current?.focus();
		}
	};

	const headerTitle = isGroup ? chat.name || 'Group chat' : partner?.name || 'Deleted user';
	const headerAvatar = isGroup ? chat.avatarUrl : partner?.avatarUrl;

	const typingText = useMemo(() => {
		if (!typingUserIds.length) return '';
		if (!isGroup) return 'typing…';
		if (typingUserIds.length === 1) return `${memberNameOf(typingUserIds[0])} is typing…`;
		return `${typingUserIds.length} people are typing…`;
	}, [typingUserIds, isGroup, memberNameOf]);

	const subtitleText = useMemo(() => {
		if (partnerTyping) return <span className='font-medium text-green-600'>{typingText}</span>;
		if (isGroup) return `${chat.participants?.length || 0} members`;
		if (online) return 'Online';
		if (partner?.lastSeenAt) return formatLastSeen(partner.lastSeenAt);
		return '';
	}, [partnerTyping, typingText, isGroup, chat.participants?.length, online, partner?.lastSeenAt]);

	return (
		<div className='relative flex h-[100dvh] min-h-0 w-full flex-col overflow-hidden bg-gray-50 md:h-full'>
			{/* Header */}
			<div className='sticky top-0 z-20 flex flex-shrink-0 items-center justify-between gap-2 border-b bg-white px-3 py-3 shadow-sm sm:px-4'>
				<div className='flex min-w-0 flex-1 items-center gap-3'>
					<Button variant='ghost' size='icon' className='-ml-2 text-gray-600 md:hidden' aria-label='Back to chats' onClick={() => navigate('/chats')}>
						<MdArrowBack size={24} />
					</Button>
					<button
						type='button'
						onClick={() => isGroup && setShowGroupInfo(true)}
						className={`flex min-w-0 flex-1 items-center gap-3 text-left ${isGroup ? 'cursor-pointer' : 'cursor-default'}`}
					>
						{isGroup && !headerAvatar ? (
							<div className='flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-purple-100 text-[#641368]'>
								<Users size={18} />
							</div>
						) : (
							<img
								className='h-10 w-10 flex-shrink-0 rounded-full object-cover'
								src={headerAvatar ? fileUrl(headerAvatar) : personPic}
								onError={(e) => {
									e.currentTarget.src = personPic;
								}}
								alt='profile'
							/>
						)}
						<div className='flex min-w-0 flex-1 flex-col'>
							<span className='truncate font-semibold text-gray-900'>{headerTitle}</span>
							<span className='h-4 truncate text-xs text-gray-500'>{subtitleText}</span>
						</div>
					</button>
				</div>

				<div className='flex shrink-0 items-center gap-1'>
					{!connected && (
						<span title='Offline: messages will queue in outbox' className='flex items-center gap-1 rounded-full bg-amber-100 px-2 py-1 text-[11px] font-medium text-amber-800'>
							<WifiOff size={13} /> Offline
						</span>
					)}
					{!isGroup && (
						<Button
							type='button'
							variant='ghost'
							size='icon'
							onClick={toggleE2E}
							aria-label={useE2E ? 'End-to-end encryption enabled' : 'Enable end-to-end encryption'}
							title={useE2E ? 'E2E encrypted (click to turn off)' : 'Turn on E2E encryption'}
							className={useE2E ? 'text-[#641368]' : 'text-gray-500'}
						>
							{useE2E ? <Lock size={18} /> : <LockOpen size={18} />}
						</Button>
					)}
					<Button
						type='button'
						variant='ghost'
						size='icon'
						onClick={() => setShowSearch((s) => !s)}
						aria-label='Search in chat'
						title='Search in chat'
						className={showSearch ? 'text-[#641368]' : 'text-gray-600'}
					>
						<Search size={18} />
					</Button>
					{isGroup && (
						<Button
							type='button'
							variant='ghost'
							size='icon'
							onClick={() => setShowGroupInfo(true)}
							aria-label='Group info'
							title='Group info'
							className='text-gray-600'
						>
							<Info size={18} />
						</Button>
					)}
				</div>
			</div>

			{showSearch && (
				<ChatSearchBar
					chatId={chat._id}
					loadedMessages={messages}
					onJumpToMessage={jumpToMessage}
					onHighlightQuery={setSearchQuery}
					onClose={() => {
						setShowSearch(false);
						setSearchQuery('');
					}}
				/>
			)}

			{!isGroup && e2eKeyLost && (
				<div className='flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900'>
					<span className='flex items-center gap-1.5'>
						<ShieldAlert size={14} className='shrink-0 text-amber-600' />
						Your E2E private key is missing on this device; old encrypted messages cannot be read here.
					</span>
					<button
						type='button'
						onClick={() => void resetE2EKeys().then(() => toast.success('Encryption keys reset'))}
						className='shrink-0 rounded-full bg-amber-700 px-2.5 py-1 font-semibold text-white hover:bg-amber-800'
					>
						Reset keys
					</button>
				</div>
			)}

			{/* Message list */}
			<div
				className='min-h-0 flex-1 space-y-4 overflow-y-auto overflow-x-hidden bg-gray-50 p-4'
				ref={bottomRef}
				onScroll={(e) => {
					const el = e.currentTarget;
					const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 120;
					stickToBottom.current = nearBottom;
					setShowScrollBtn(!nearBottom);
					if (nearBottom) setUnreadBelow(0);
					if (el.scrollTop < 80 && hasMore && !loadingMore && !loading) {
						void triggerLoadOlder();
					}
				}}
				style={{ scrollbarWidth: 'thin', scrollbarColor: '#641368 #f3e8ff' }}
			>
				{!loading ? (
					<>
						{loadingMore && (
							<div className='flex justify-center py-2'>
								<LoaderCircle className='h-5 w-5 animate-spin text-[#641368]' />
							</div>
						)}
						{hasMore && !loadingMore && (
							<div className='flex justify-center'>
								<button
									type='button'
									onClick={() => void triggerLoadOlder()}
									className='rounded-full border border-purple-100 bg-white px-3 py-1 text-xs font-medium text-[#641368] shadow-sm hover:bg-purple-50'
								>
									Load older messages
								</button>
							</div>
						)}
						{error && <p className='mx-auto w-fit rounded-lg bg-white px-4 py-2 text-sm text-red-600 shadow-sm'>{error}</p>}
						{!error && messages.length === 0 && uploads.length === 0 && (
							<div className='flex justify-center'>
								<p className='rounded-lg bg-white px-4 py-2 text-sm text-gray-500 shadow-sm'>No messages yet. Say hello 👋</p>
							</div>
						)}

						{messages.map((msg, msgIndex, list) => {
							const prevMsg = msgIndex > 0 ? list[msgIndex - 1] : null;
							const showDay = !prevMsg || !sameDay(prevMsg.createdAt, msg.createdAt);

							if (msg.type === 'system') {
								return (
									<Fragment key={msg._id}>
										{showDay && (
											<div className='flex justify-center'>
												<span className='rounded-full bg-white px-3 py-1 text-[11px] font-medium text-gray-500 shadow-sm'>
													{formatDayLabel(msg.createdAt)}
												</span>
											</div>
										)}
										<div className='flex justify-center'>
											<span className='rounded-full bg-purple-100/70 px-3 py-1 text-center text-xs text-purple-900'>
												{msg.content}
											</span>
										</div>
									</Fragment>
								);
							}

							const isUserMessage = msg.sender === me;
							const continuesGroup =
								!!prevMsg && !showDay && prevMsg.type !== 'system' && prevMsg.sender === msg.sender;
							const showTail = !continuesGroup;
							const canInteract = msg.status !== 'sending' && msg.status !== 'failed' && !msg.deleted;
							const within15Min = Date.now() - new Date(msg.createdAt).getTime() <= FIFTEEN_MIN_MS;
							const canEdit = canInteract && isUserMessage && !!msg.content && !msg.decryptionError && within15Min;
							const pickerOpen = reactionTarget?.id === msg._id;
							const myEmoji = msg.reactions?.find((r) => r.user === me)?.emoji;

							return (
								<Fragment key={msg._id}>
									{showDay && (
										<div className='flex justify-center'>
											<span className='rounded-full bg-white px-3 py-1 text-[11px] font-medium text-gray-500 shadow-sm'>
												{formatDayLabel(msg.createdAt)}
											</span>
										</div>
									)}
									<div
										ref={(node) => {
											if (node) msgRefs.current.set(msg._id, node);
											else msgRefs.current.delete(msg._id);
										}}
										className={`group flex flex-col ${isUserMessage ? 'items-end' : 'items-start'} ${continuesGroup ? '!mt-1' : ''}`}
									>
										<div className={`flex max-w-[85%] items-center gap-1 lg:max-w-2xl ${isUserMessage ? 'flex-row' : 'flex-row-reverse'}`}>
											{canInteract && (
												<div className='flex shrink-0 items-center gap-0.5'>
													<ReactionTriggerButton open={pickerOpen} onToggle={(el) => toggleReactionPicker(msg._id, el)} />
													<DropdownMenu>
														<DropdownMenuTrigger asChild>
															<button
																type='button'
																aria-label='Message actions'
																className='flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-500 opacity-0 shadow-sm transition-opacity hover:border-purple-200 hover:text-[#641368] focus-visible:opacity-100 group-hover:opacity-100'
															>
																<MoreVertical className='h-3.5 w-3.5' />
															</button>
														</DropdownMenuTrigger>
														<DropdownMenuContent align={isUserMessage ? 'end' : 'start'} className='w-44'>
															<DropdownMenuItem onSelect={() => { setReplyingTo(msg); messageInputRef.current?.focus(); }} className='cursor-pointer gap-2'>
																<Reply size={14} /> Reply
															</DropdownMenuItem>
															{canEdit && (
																<DropdownMenuItem
																	onSelect={() => {
																		setEditingMsg(msg);
																		setReplyingTo(null);
																		setNewMessage(msg.content);
																		setTimeout(() => messageInputRef.current?.focus(), 0);
																	}}
																	className='cursor-pointer gap-2'
																>
																	<Pencil size={14} /> Edit
																</DropdownMenuItem>
															)}
															<DropdownMenuItem onSelect={() => void toggleStar(msg._id)} className='cursor-pointer gap-2'>
																<Star size={14} className={msg.starred ? 'fill-amber-400 text-amber-500' : ''} />
																{msg.starred ? 'Unstar' : 'Star'}
															</DropdownMenuItem>
															<DropdownMenuItem onSelect={() => setForwardingMsg(msg)} className='cursor-pointer gap-2'>
																<Forward size={14} /> Forward
															</DropdownMenuItem>
															<DropdownMenuItem onSelect={() => setDeletingMsg(msg)} className='cursor-pointer gap-2 text-red-600 focus:text-red-600'>
																<Trash2 size={14} /> Delete
															</DropdownMenuItem>
														</DropdownMenuContent>
													</DropdownMenu>
												</div>
											)}

											<div
												onPointerDown={(e) => {
													if (!canInteract || e.pointerType !== 'touch') return;
													const targetEl = e.currentTarget;
													clearLongPress();
													longPressStart.current = { x: e.clientX, y: e.clientY };
													longPressTimer.current = setTimeout(() => {
														const containerTop = bottomRef.current?.getBoundingClientRect().top ?? 0;
														const anchorTop = targetEl.getBoundingClientRect().top;
														setReactionTarget({ id: msg._id, openBelow: anchorTop - containerTop < 64 });
														longPressTimer.current = null;
													}, 450);
												}}
												onPointerMove={(e) => {
													if (!longPressStart.current || !longPressTimer.current) return;
													const dx = Math.abs(e.clientX - longPressStart.current.x);
													const dy = Math.abs(e.clientY - longPressStart.current.y);
													if (dx > 10 || dy > 10) clearLongPress();
												}}
												onPointerUp={clearLongPress}
												onPointerCancel={clearLongPress}
												className={`relative min-w-0 rounded-xl border px-4 py-2.5 shadow-sm transition-shadow ${
													highlightedMsgId === msg._id ? 'ring-2 ring-[#641368]' : ''
												} ${
													isUserMessage ? 'border-[#FFE1FE] bg-[#FFE1FE] text-black' : 'border-gray-200 bg-white text-gray-900'
												} ${showTail ? (isUserMessage ? 'rounded-tr-none' : 'rounded-tl-none') : ''}`}
											>
												<ReactionPicker
													open={pickerOpen}
													openBelow={!!reactionTarget?.openBelow}
													alignRight={isUserMessage}
													myEmoji={myEmoji}
													onSelect={(emoji) => reactToMessage(msg._id, emoji)}
													onClose={closeReactionPicker}
												/>

												{showTail &&
													(isUserMessage ? (
														<svg aria-hidden width='10' height='12' viewBox='0 0 10 12' className='pointer-events-none absolute' style={{ top: -1, right: -9 }}>
															<path d='M0 0 H10 L2 12 H0 Z' fill='#FFE1FE' />
														</svg>
													) : (
														<svg aria-hidden width='10' height='12' viewBox='0 0 10 12' className='pointer-events-none absolute' style={{ top: -1, left: -9 }}>
															<path d='M10 0 H0 L8 12 H10 Z' fill='#FFFFFF' />
															<path d='M10 0.5 H0.9 L8.5 12' fill='none' stroke='#E5E7EB' strokeWidth='1' />
														</svg>
													))}

												{isGroup && !isUserMessage && showTail && (
													<p className='mb-1 text-xs font-semibold text-[#641368]'>{memberNameOf(msg.sender)}</p>
												)}

												{msg.forwarded && !msg.deleted && (
													<p className='mb-1 flex items-center gap-1 text-[11px] italic text-gray-500'>
														<Forward size={11} /> Forwarded
													</p>
												)}

												{msg.replyTo && !msg.deleted && (
													<button
														type='button'
														onClick={() => void jumpToMessage(msg.replyTo!._id)}
														className={`mb-2 block w-full rounded-lg border-l-4 border-[#641368] px-2.5 py-1.5 text-left text-xs ${
															isUserMessage ? 'bg-white/60 hover:bg-white/80' : 'bg-purple-50/70 hover:bg-purple-50'
														}`}
													>
														<span className='block font-semibold text-[#641368]'>{memberNameOf(msg.replyTo.sender)}</span>
														<span className='line-clamp-1 text-gray-600'>
															{msg.replyTo.deleted
																? 'Message deleted'
																: msg.replyTo.content || (msg.replyTo.hasAttachments ? '📎 Attachment' : 'Message')}
														</span>
													</button>
												)}

												{msg.deleted ? (
													<p className='flex items-center gap-1.5 text-sm italic text-gray-500'>
														<Ban size={14} /> This message was deleted
													</p>
												) : (
													<>
														{msg.attachments?.map((attachment, index) => (
															<div className='mb-2 max-w-[100%]' key={index}>
																<RenderAttachment file={fileFormat(attachment.url, attachment.kind)} url={fileUrl(attachment.url)} name={attachment.name} />
															</div>
														))}
														{msg.content && renderHighlighted(msg.content.trim(), searchQuery)}
													</>
												)}

												<p className={`mt-1 flex items-center justify-end gap-1 text-right text-[10px] ${isUserMessage ? 'text-black/60' : 'text-gray-400'}`}>
													{msg.encrypted && !msg.deleted && <Lock size={10} aria-label='End-to-end encrypted' />}
													{msg.starred && !msg.deleted && <Star size={10} className='fill-amber-400 text-amber-500' aria-label='Starred' />}
													{msg.editedAt && !msg.deleted && <span className='italic'>edited</span>}
													<span>{formatClock(msg.createdAt)}</span>
													{isUserMessage && (
														<span>
															{msg.status === 'sending' && <Clock className='inline h-3 w-3 text-gray-500' />}
															{msg.status === 'failed' && (
																<button type='button' onClick={() => retry(msg._id)} className='font-medium text-red-600 underline'>
																	Not sent, tap to retry
																</button>
															)}
															{(!msg.status || msg.status === 'sent') && <Check className='inline h-3 w-3 text-gray-500' />}
															{msg.status === 'delivered' && <CheckCheck className='inline h-3.5 w-3.5 text-gray-500' />}
															{msg.status === 'read' && <CheckCheck className='inline h-3.5 w-3.5 text-sky-500' />}
														</span>
													)}
												</p>
											</div>
										</div>

										{canInteract && (
											<ReactionPills reactions={msg.reactions} myUserId={me} alignRight={isUserMessage} onToggle={(emoji) => reactToMessage(msg._id, emoji)} />
										)}
									</div>
								</Fragment>
							);
						})}

						{uploads.map((u) => (
							<div className='flex justify-end' key={u.id}>
								<div className='flex items-center gap-2 rounded-xl border border-[#FFE1FE] bg-[#FFE1FE]/70 px-4 py-3 text-sm text-gray-700 shadow-sm'>
									<LoaderCircle className='h-4 w-4 animate-spin text-[#641368]' />
									<span>Sending {u.label}…</span>
								</div>
							</div>
						))}
					</>
				) : (
					<div className='flex flex-col items-center space-y-4'>
						{Array.from({ length: 4 }).map((_, index) => (
							<div key={index} className={`flex w-full ${index % 2 === 0 ? 'justify-end' : 'justify-start'}`}>
								<Skeleton className={`h-16 w-[70%] rounded-xl ${index % 2 === 0 ? 'bg-orange-100' : 'bg-gray-100'}`} />
							</div>
						))}
					</div>
				)}
			</div>

			{/* A2: Floating scroll-to-bottom button with unread new-message count */}
			{showScrollBtn && (
				<button
					type='button'
					onClick={scrollToBottom}
					aria-label='Scroll to bottom'
					className='absolute bottom-24 right-5 z-20 flex h-10 items-center gap-1.5 rounded-full border border-purple-200 bg-white px-3 text-[#641368] shadow-lg transition hover:bg-purple-50'
				>
					<ChevronDown size={18} />
					{unreadBelow > 0 && (
						<span className='flex h-5 min-w-5 items-center justify-center rounded-full bg-[#641368] px-1.5 text-[11px] font-bold text-white'>
							{unreadBelow}
						</span>
					)}
				</button>
			)}

			{/* Typing indicator bar */}
			{partnerTyping && (
				<div className='bg-transparent px-3 py-1.5 sm:px-4'>
					<div className='flex w-full items-center justify-start'>
						<div className='flex items-center gap-2 rounded-full border border-purple-200 bg-white/90 px-3.5 py-1.5 shadow-sm backdrop-blur-sm'>
							<span className='text-xs font-medium text-purple-700'>{typingText}</span>
							<div className='flex items-center gap-1'>
								<span className='h-1.5 w-1.5 animate-bounce rounded-full bg-purple-600' style={{ animationDelay: '0ms' }} />
								<span className='h-1.5 w-1.5 animate-bounce rounded-full bg-purple-600' style={{ animationDelay: '150ms' }} />
								<span className='h-1.5 w-1.5 animate-bounce rounded-full bg-purple-600' style={{ animationDelay: '300ms' }} />
							</div>
						</div>
					</div>
				</div>
			)}

			{/* Message Input */}
			<div className='sticky bottom-0 z-10 border-t border-purple-100/80 bg-white/95 px-2 pt-2 backdrop-blur sm:px-4' style={{ paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom))' }}>
				<input type='file' multiple accept='image/png, image/jpeg, image/jpg, image/gif, image/webp' style={{ display: 'none' }} onChange={(e) => fileChangeHandler(e, 'Images')} ref={imageRef} />
				<input type='file' multiple accept='.pdf,.doc,.docx' style={{ display: 'none' }} onChange={(e) => fileChangeHandler(e, 'Files')} ref={fileRef} />
				<input type='file' multiple accept='video/*' style={{ display: 'none' }} onChange={(e) => fileChangeHandler(e, 'Videos')} ref={videoRef} />

				{replyingTo && (
					<div className='mb-2 flex items-center justify-between gap-2 rounded-xl border-l-4 border-[#641368] bg-purple-50/70 px-3 py-2 text-xs'>
						<div className='min-w-0 flex-1'>
							<p className='flex items-center gap-1 font-semibold text-[#641368]'>
								<CornerUpLeft size={12} /> Replying to {memberNameOf(replyingTo.sender)}
							</p>
							<p className='truncate text-gray-600'>{replyingTo.content || '📎 Attachment'}</p>
						</div>
						<button type='button' onClick={() => setReplyingTo(null)} aria-label='Cancel reply' className='rounded-full p-1 text-gray-500 hover:bg-purple-100'>
							<X size={15} />
						</button>
					</div>
				)}

				{editingMsg && (
					<div className='mb-2 flex items-center justify-between gap-2 rounded-xl border-l-4 border-amber-500 bg-amber-50/80 px-3 py-2 text-xs'>
						<div className='min-w-0 flex-1'>
							<p className='flex items-center gap-1 font-semibold text-amber-800'>
								<Pencil size={12} /> Editing message
							</p>
							<p className='truncate text-gray-600'>{editingMsg.content}</p>
						</div>
						<button
							type='button'
							onClick={() => {
								setEditingMsg(null);
								setNewMessage('');
							}}
							aria-label='Cancel edit'
							className='rounded-full p-1 text-gray-500 hover:bg-amber-100'
						>
							<X size={15} />
						</button>
					</div>
				)}

				{stagedFiles.length > 0 && !showPreviewModal && (
					<div className='mb-2 flex gap-2 overflow-x-auto px-1 pb-1'>
						{stagedFiles.map(({ id, file, preview }) => (
							<div
								key={id}
								onClick={() => setShowPreviewModal(true)}
								className='relative flex h-20 w-20 flex-shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-lg border border-purple-100 bg-purple-50'
							>
								{preview ? (
									<img src={preview} alt={file.name || 'Pasted image'} className='h-full w-full object-cover' />
								) : (
									<span className='line-clamp-3 break-all px-1.5 text-center text-[10px] text-gray-700'>{file.name || 'File'}</span>
								)}
								<button
									type='button'
									aria-label='Remove'
									onClick={(e) => {
										e.stopPropagation();
										removeStagedFile(id);
									}}
									className='absolute right-1 top-1 flex h-5 w-5 items-center justify-center rounded-full bg-black/60 text-xs text-white hover:bg-black/80'
								>
									×
								</button>
							</div>
						))}
					</div>
				)}

				{holdRecording && (
					<div className={`mb-2 flex items-center justify-between rounded-full px-4 py-1.5 text-xs font-medium ${slideCancelReady ? 'bg-red-100 text-red-700' : 'bg-purple-50 text-[#641368]'}`}>
						<span>{slideCancelReady ? 'Release to cancel recording' : '← Slide left to cancel · Release to send'}</span>
						<span className='tabular-nums'>
							{Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
						</span>
					</div>
				)}

				<ChatComposer
					textareaRef={messageInputRef}
					placeholder={editingMsg ? 'Edit message…' : useE2E ? 'Type an encrypted message' : 'Type a message'}
					disabled={!isGroup && !partner}
					value={newMessage}
					onChange={(e) => {
						setNewMessage(e.target.value);
						if (e.target.value.trim() && !editingMsg) notifyTyping();
					}}
					onSend={() => void handleEnterSend()}
					onPaste={handlePaste}
					leading={
						<>
							<EmojiPickerButton onPick={insertEmojiAtCursor} disabled={!isGroup && !partner} />
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button variant='ghost' size='icon' type='button' aria-label='Attach a file' title='Attach a file' className={composerIconClass}>
										<MdAttachFile />
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent side='top' align='start' className='w-44 rounded-xl border-gray-200 p-1.5 shadow-lg'>
									<DropdownMenuItem onSelect={() => setTimeout(() => imageRef.current?.click(), 0)} className='cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-gray-700 focus:bg-purple-50 focus:text-purple-800'>
										<MdImage size={18} className='text-purple-600' />
										Photo
									</DropdownMenuItem>
									<DropdownMenuItem onSelect={() => setTimeout(() => videoRef.current?.click(), 0)} className='cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-gray-700 focus:bg-purple-50 focus:text-purple-800'>
										<MdVideocam size={18} className='text-purple-600' />
										Video
									</DropdownMenuItem>
									<DropdownMenuItem onSelect={() => setTimeout(() => fileRef.current?.click(), 0)} className='cursor-pointer gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium text-gray-700 focus:bg-purple-50 focus:text-purple-800'>
										<MdFileCopy size={18} className='text-purple-600' />
										Document
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
							{recording && !holdRecording && (
								<>
									<Button variant='ghost' size='icon' type='button' aria-label='Discard recording' title='Discard recording' onClick={cancelRecording} className={`${composerIconClass} text-red-500 hover:text-red-600`}>
										<MdDelete />
									</Button>
									<span className='ml-1 flex shrink-0 items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-1 text-xs font-semibold tabular-nums text-red-600'>
										<span className={`h-1.5 w-1.5 rounded-full bg-red-500 ${recordingPaused ? '' : 'animate-pulse'}`} />
										{Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}
									</span>
									<Button variant='ghost' size='icon' type='button' aria-label={recordingPaused ? 'Resume recording' : 'Pause recording'} title={recordingPaused ? 'Resume recording' : 'Pause recording'} onClick={togglePauseRecording} className={`${composerIconClass} text-red-500 hover:text-red-600`}>
										{recordingPaused ? <MdMic /> : <MdPause />}
									</Button>
								</>
							)}
						</>
					}
					action={
						recording && !holdRecording ? (
							<Button type='button' aria-label='Send voice message' title='Send voice message' onClick={() => stopRecording(true)} className={composerActionClass}>
								<MdSend className='ml-0.5' />
							</Button>
						) : newMessage.trim() || stagedFiles.length > 0 || editingMsg ? (
							<Button type='button' aria-label='Send message' title='Send message' onClick={() => void handleEnterSend()} className={composerActionClass}>
								{editingMsg ? <Check className='h-5 w-5' /> : <MdSend className='ml-0.5' />}
							</Button>
						) : (
							<Button
								type='button'
								aria-label='Record voice message'
								title='Tap or hold to record voice message (slide left to cancel on touch)'
								onClick={() => {
									if (!holdRecording && !recording) void startRecording(false);
								}}
								onTouchStart={(e) => {
									if (recording) return;
									holdCancelledRef.current = false;
									holdStartXRef.current = e.touches[0]?.clientX ?? null;
									void startRecording(true);
								}}
								onTouchMove={(e) => {
									if (!holdRecording || holdStartXRef.current === null) return;
									const x = e.touches[0]?.clientX ?? holdStartXRef.current;
									setSlideCancelReady(holdStartXRef.current - x > 70);
								}}
								onTouchEnd={(e) => {
									if (holdStartXRef.current === null) return;
									holdStartXRef.current = null;
									e.preventDefault();
									if (!recording) {
										holdCancelledRef.current = true;
										return;
									}
									if (slideCancelReady) cancelRecording();
									else stopRecording(true);
								}}
								onTouchCancel={() => {
									holdStartXRef.current = null;
									holdCancelledRef.current = true;
									if (holdRecording) cancelRecording();
								}}
								className={`${composerActionClass} ${holdRecording ? 'scale-110 bg-red-600 hover:bg-red-700' : 'sm:bg-transparent sm:text-gray-500 sm:shadow-none sm:hover:bg-gray-100 sm:hover:text-purple-700 sm:[&_svg]:size-[22px]'}`}
							>
								<MdMic />
							</Button>
						)
					}
				/>
			</div>

			{/* B6: Media preview modal before sending */}
			{showPreviewModal && stagedFiles.length > 0 && (
				<MediaPreviewModal
					items={stagedFiles}
					initialCaption={newMessage}
					onAddMore={() => imageRef.current?.click()}
					onRemove={removeStagedFile}
					onCancel={clearStagedFiles}
					onSend={(caption) => {
						sendStagedFiles(caption);
						setNewMessage('');
					}}
				/>
			)}

			{/* Voice Message Preview Modal */}
			<Dialog open={isOpen}>
				<DialogContent>
					<DialogTitle>Preview Voice Message</DialogTitle>
					<DialogClose />
					{audioUrl && <RenderAttachment file='audio' url={audioUrl} />}
					<div className='mt-4 flex justify-end'>
						<Button className='mr-3' onClick={cancelRecording}>
							Cancel
						</Button>
						<Button onClick={sendAudioMessage}>Send Voice Message</Button>
					</div>
				</DialogContent>
			</Dialog>

			{deletingMsg && (
				<DeleteMessageDialog
					canDeleteForEveryone={
						deletingMsg.sender === me && Date.now() - new Date(deletingMsg.createdAt).getTime() <= FIFTEEN_MIN_MS
					}
					onDelete={async (scope) => {
						await deleteMessage(deletingMsg._id, scope);
					}}
					onClose={() => setDeletingMsg(null)}
				/>
			)}

			{forwardingMsg && (
				<ForwardDialog
					chats={allChats}
					onForward={(targets) => forwardMessage(forwardingMsg._id, targets)}
					onClose={() => setForwardingMsg(null)}
				/>
			)}

			{showGroupInfo && isGroup && <GroupInfoDialog chat={chat} onClose={() => setShowGroupInfo(false)} />}
		</div>
	);
};
