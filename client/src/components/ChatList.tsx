import { Archive, ArchiveRestore, Bell, BellOff, CheckCheck, LogOut, MessageSquarePlus, MoreVertical, Pin, PinOff, Search, Star, Users, Volume2, VolumeX } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';
import { useAuth } from '~/context/AuthContext';
import { api, errorMessage, fileUrl } from '~/lib/api';
import type { ChatSummary } from '~/types';
import { formatListTime } from '~/utils/format';
import { previewOf } from '~/utils/messages';

type Filter = 'all' | 'unread' | 'archived';

interface ChatListProps {
	chats: ChatSummary[];
	loading: boolean;
	typing?: Record<string, boolean>;
	onNewChat: () => void;
	onNewGroup: () => void;
	onOpenProfile: () => void;
	onOpenStarred: () => void;
}

const TypingText = () => <span className='font-medium text-green-600'>typing…</span>;

const UnreadBadge = ({ count, muted }: { count?: number; muted?: boolean }) =>
	count ? (
		<span
			className={`flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white ${
				muted ? 'bg-gray-400' : 'bg-[#641368]'
			}`}
		>
			{count > 99 ? '99+' : count}
		</span>
	) : null;

const Avatar = ({ src, alt, isGroup }: { src?: string; alt: string; isGroup?: boolean }) =>
	isGroup && !src ? (
		<div className='flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-purple-100 text-[#641368]'>
			<Users size={20} />
		</div>
	) : (
		<img
			src={src ? fileUrl(src) : '/assets/person.jpg'}
			alt={alt}
			className='h-12 w-12 shrink-0 rounded-full object-cover'
			onError={(e) => {
				e.currentTarget.src = '/assets/person.jpg';
			}}
		/>
	);

let savedListScrollTop = 0;

const ChatList = ({ chats, loading, typing = {}, onNewChat, onNewGroup, onOpenProfile, onOpenStarred }: ChatListProps) => {
	const navigate = useNavigate();
	const { chatId } = useParams();
	const { user, logout, e2eKeyLost } = useAuth();
	const [query, setQuery] = useState('');
	const [filter, setFilter] = useState<Filter>('all');
	const [notifState, setNotifState] = useState<NotificationPermission | 'unsupported'>(() =>
		typeof Notification === 'undefined' ? 'unsupported' : Notification.permission
	);
	const [notifDismissed, setNotifDismissed] = useState(() => localStorage.getItem('vedaz-notif-dismissed') === '1');
	const listRef = useRef<HTMLDivElement>(null);

	useLayoutEffect(() => {
		if (listRef.current) listRef.current.scrollTop = savedListScrollTop;
	}, [chats.length > 0]);

	const activeChats = useMemo(() => chats.filter((c) => !c.archived), [chats]);
	const archivedCount = useMemo(() => chats.filter((c) => c.archived).length, [chats]);
	const unreadChats = useMemo(() => activeChats.filter((c) => c.unreadCount).length, [activeChats]);

	const q = query.trim().toLowerCase();
	const shown = useMemo(() => {
		const pool = filter === 'archived' ? chats.filter((c) => c.archived) : activeChats;
		return pool.filter((c) => {
			const title = (c.isGroup ? c.name : c.partner?.name) || '';
			return (!q || title.toLowerCase().includes(q)) && (filter !== 'unread' || !!c.unreadCount);
		});
	}, [chats, activeChats, q, filter]);

	const filters: { id: Filter; label: string; count?: number }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'unread', label: 'Unread', count: unreadChats },
		{ id: 'archived', label: 'Archived', count: archivedCount },
	];

	const updateSetting = async (c: ChatSummary, patch: { pinned?: boolean; muted?: boolean; archived?: boolean }) => {
		try {
			await api.patch(`/chats/${c._id}/settings`, patch);
		} catch (err) {
			toast.error(errorMessage(err, 'Could not update chat settings'));
		}
	};

	const requestNotifications = async () => {
		if (typeof Notification === 'undefined') return;
		try {
			const perm = await Notification.requestPermission();
			setNotifState(perm);
		} catch {
			/* ignore */
		}
	};

	return (
		<aside className={`${chatId ? 'hidden md:flex' : 'flex'} min-h-0 w-full shrink-0 flex-col border-r border-gray-200 bg-white md:w-[340px] lg:w-[380px]`}>
			<div className='flex items-center gap-1.5 px-4 pb-2 pt-4'>
				<button
					type='button'
					onClick={onOpenProfile}
					aria-label='Open profile'
					title='Your profile'
					className='relative mr-1 shrink-0 rounded-full ring-purple-200 transition hover:ring-2'
				>
					<img
						src={user?.avatarUrl ? fileUrl(user.avatarUrl) : '/assets/person.jpg'}
						alt={user?.name || 'Profile'}
						onError={(e) => {
							e.currentTarget.src = '/assets/person.jpg';
						}}
						className='h-9 w-9 rounded-full object-cover'
					/>
					{e2eKeyLost && <span className='absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-500 ring-2 ring-white' />}
				</button>
				<h1 className='flex-1 text-[22px] font-bold text-[#641368]'>Chats</h1>
				<button type='button' aria-label='Starred messages' title='Starred messages' onClick={onOpenStarred} className='rounded-full p-2 text-gray-600 hover:bg-gray-100'>
					<Star size={19} />
				</button>
				<button type='button' aria-label='New group' title='New group' onClick={onNewGroup} className='rounded-full p-2 text-gray-600 hover:bg-gray-100'>
					<Users size={20} />
				</button>
				<button type='button' aria-label='New chat' title='New chat' onClick={onNewChat} className='rounded-full p-2 text-gray-600 hover:bg-gray-100'>
					<MessageSquarePlus size={20} />
				</button>
				<button type='button' aria-label='Log out' title='Log out' onClick={logout} className='rounded-full p-2 text-gray-600 hover:bg-gray-100'>
					<LogOut size={19} />
				</button>
			</div>

			{notifState === 'default' && !notifDismissed && (
				<div className='mx-3 mb-2 flex items-center justify-between gap-2 rounded-xl border border-purple-100 bg-purple-50/70 px-3 py-2 text-xs'>
					<span className='flex items-center gap-1.5 text-gray-700'>
						<Bell size={14} className='shrink-0 text-[#641368]' />
						Get desktop notifications for new messages?
					</span>
					<div className='flex shrink-0 items-center gap-1'>
						<button type='button' onClick={requestNotifications} className='rounded-full bg-[#641368] px-2.5 py-1 font-semibold text-white hover:bg-[#7a1a7e]'>
							Enable
						</button>
						<button
							type='button'
							onClick={() => {
								setNotifDismissed(true);
								localStorage.setItem('vedaz-notif-dismissed', '1');
							}}
							className='rounded-full px-2 py-1 text-gray-500 hover:bg-purple-100'
						>
							Later
						</button>
					</div>
				</div>
			)}

			<div className='px-3 pb-2'>
				<label className='flex h-10 items-center gap-3 rounded-full bg-gray-100 px-4 text-gray-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-purple-200'>
					<Search size={18} />
					<input
						value={query}
						onChange={(e) => setQuery(e.target.value)}
						placeholder='Search chats'
						aria-label='Search chats'
						className='min-w-0 flex-1 bg-transparent text-[15px] text-gray-900 outline-none placeholder:text-gray-500'
					/>
				</label>
			</div>

			<div className='flex gap-2 overflow-x-auto px-3 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden'>
				{filters.map((f) => (
					<button
						key={f.id}
						type='button'
						onClick={() => setFilter(f.id)}
						className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-medium transition-colors ${
							filter === f.id ? 'bg-purple-100 text-[#641368]' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
						}`}
					>
						{f.label}
						{!!f.count && <span className='rounded-full bg-[#641368] px-1.5 text-[11px] font-semibold leading-4 text-white'>{f.count}</span>}
					</button>
				))}
			</div>

			<div
				ref={listRef}
				onScroll={(e) => {
					savedListScrollTop = e.currentTarget.scrollTop;
				}}
				className='min-h-0 flex-1 overflow-y-auto overflow-x-hidden [scrollbar-width:thin]'
			>
				{loading
					? Array.from({ length: 6 }).map((_, i) => (
							<div key={i} className='flex items-center gap-3 px-3 py-3'>
								<div className='h-12 w-12 animate-pulse rounded-full bg-gray-200' />
								<div className='flex-1 space-y-2'>
									<div className='h-3 w-1/2 animate-pulse rounded bg-gray-200' />
									<div className='h-3 w-3/4 animate-pulse rounded bg-gray-100' />
								</div>
							</div>
					  ))
					: shown.map((chat) => {
							const last = chat.lastMessage;
							const unread = chat.unreadCount || 0;
							const mine = !!last && last.senderId === user?._id && last.type !== 'system';
							const title = chat.isGroup ? chat.name || 'Group' : chat.partner?.name || 'Deleted user';
							const avatar = chat.isGroup ? chat.avatarUrl : chat.partner?.avatarUrl;

							return (
								<div
									key={chat._id}
									className={`group relative flex w-full items-center gap-3 px-3 transition-colors hover:bg-gray-50 ${
										chatId === chat._id ? 'bg-purple-50 hover:bg-purple-50' : ''
									}`}
								>
									<button type='button' onClick={() => navigate(`/chats/${chat._id}`)} className='flex min-w-0 flex-1 items-center gap-3 text-left'>
										<Avatar src={avatar} alt={title} isGroup={chat.isGroup} />
										<div className='flex min-w-0 flex-1 flex-col justify-center border-b border-gray-100 py-3'>
											<div className='flex items-center justify-between gap-2'>
												<span className='truncate text-[16px] font-medium capitalize text-gray-900'>{title}</span>
												<span className={`shrink-0 text-xs ${unread && !chat.muted ? 'font-semibold text-[#641368]' : 'text-gray-500'}`}>
													{formatListTime(last?.createdAt || chat.lastActivityAt)}
												</span>
											</div>
											<div className='mt-0.5 flex items-center justify-between gap-2'>
												<span className='flex min-w-0 items-center gap-1 truncate text-sm text-gray-500'>
													{typing[chat._id] ? (
														<TypingText />
													) : (
														<>
															{mine && last && <CheckCheck size={16} className={`shrink-0 ${last.status === 'read' ? 'text-purple-500' : 'text-gray-400'}`} />}
															<span className={`truncate ${unread ? 'font-medium text-gray-800' : ''}`}>
																{last
																	? previewOf(last.content, last.hasAttachments, {
																			deleted: last.deleted,
																			encrypted: last.encrypted,
																	  })
																	: 'No messages yet'}
															</span>
														</>
													)}
												</span>
												<div className='flex shrink-0 items-center gap-1'>
													{chat.pinnedAt && <Pin size={13} className='text-gray-400' aria-label='Pinned' />}
													{chat.muted && <BellOff size={13} className='text-gray-400' aria-label='Muted' />}
													<UnreadBadge count={unread} muted={chat.muted} />
												</div>
											</div>
										</div>
									</button>

									<DropdownMenu>
										<DropdownMenuTrigger asChild>
											<button
												type='button'
												aria-label={`Chat options for ${title}`}
												className='rounded-full p-1 text-gray-400 opacity-0 transition-opacity hover:bg-gray-200 hover:text-gray-700 focus-visible:opacity-100 group-hover:opacity-100'
											>
												<MoreVertical size={16} />
											</button>
										</DropdownMenuTrigger>
										<DropdownMenuContent align='end' className='w-44'>
											<DropdownMenuItem onSelect={() => updateSetting(chat, { pinned: !chat.pinnedAt })} className='cursor-pointer gap-2'>
												{chat.pinnedAt ? <PinOff size={14} /> : <Pin size={14} />}
												{chat.pinnedAt ? 'Unpin chat' : 'Pin chat'}
											</DropdownMenuItem>
											<DropdownMenuItem onSelect={() => updateSetting(chat, { muted: !chat.muted })} className='cursor-pointer gap-2'>
												{chat.muted ? <Volume2 size={14} /> : <VolumeX size={14} />}
												{chat.muted ? 'Unmute chat' : 'Mute chat'}
											</DropdownMenuItem>
											<DropdownMenuItem onSelect={() => updateSetting(chat, { archived: !chat.archived })} className='cursor-pointer gap-2'>
												{chat.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
												{chat.archived ? 'Unarchive' : 'Archive'}
											</DropdownMenuItem>
										</DropdownMenuContent>
									</DropdownMenu>
								</div>
							);
					  })}

				{!loading && shown.length === 0 && (
					<div className='px-6 py-16 text-center'>
						<p className='text-sm text-gray-500'>
							{q || filter !== 'all' ? 'No chats match' : 'No chats here yet'}
						</p>
						{!q && filter === 'all' && (
							<button type='button' onClick={onNewChat} className='mt-4 rounded-full bg-[#641368] px-5 py-2 text-sm font-semibold text-white hover:bg-[#7a1a7e]'>
								Start a chat
							</button>
						)}
					</div>
				)}
			</div>
		</aside>
	);
};

export default ChatList;
