import { ChevronDown, ChevronUp, Loader2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { api } from '~/lib/api';
import type { Message } from '~/types';

interface ChatSearchBarProps {
	chatId: string;
	loadedMessages: Message[];
	onJumpToMessage: (messageId: string) => Promise<void>;
	onHighlightQuery: (q: string) => void;
	onClose: () => void;
}

/** In-chat search bar (B5): queries server text index + loaded/decrypted messages and steps through hits */
export const ChatSearchBar = ({
	chatId,
	loadedMessages,
	onJumpToMessage,
	onHighlightQuery,
	onClose,
}: ChatSearchBarProps) => {
	const [query, setQuery] = useState('');
	const [hitIds, setHitIds] = useState<string[]>([]);
	const [activeIdx, setActiveIdx] = useState(0);
	const [searching, setSearching] = useState(false);

	useEffect(() => {
		const trimmed = query.trim();
		onHighlightQuery(trimmed);
		if (!trimmed) {
			setHitIds([]);
			setActiveIdx(0);
			return;
		}
		let cancelled = false;
		setSearching(true);
		const timer = setTimeout(async () => {
			try {
				const { data } = await api.get(`/messages/${chatId}/search`, { params: { q: trimmed, limit: 50 } });
				if (cancelled) return;
				const serverHits = (data.messages as Message[]).map((m) => m._id);
				const lower = trimmed.toLowerCase();
				const localHits = loadedMessages
					.filter((m) => !m.deleted && m.type !== 'system' && m.content.toLowerCase().includes(lower))
					.map((m) => m._id)
					.reverse();
				const merged = [...new Set([...localHits, ...serverHits])];
				setHitIds(merged);
				setActiveIdx(0);
				if (merged[0]) void onJumpToMessage(merged[0]);
			} catch {
				if (!cancelled) {
					const lower = trimmed.toLowerCase();
					const localHits = loadedMessages
						.filter((m) => !m.deleted && m.type !== 'system' && m.content.toLowerCase().includes(lower))
						.map((m) => m._id)
						.reverse();
					setHitIds(localHits);
					setActiveIdx(0);
					if (localHits[0]) void onJumpToMessage(localHits[0]);
				}
			} finally {
				if (!cancelled) setSearching(false);
			}
		}, 250);

		return () => {
			cancelled = true;
			clearTimeout(timer);
		};
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [query, chatId]);

	const step = (delta: number) => {
		if (!hitIds.length) return;
		const next = (activeIdx + delta + hitIds.length) % hitIds.length;
		setActiveIdx(next);
		void onJumpToMessage(hitIds[next]!);
	};

	return (
		<div className='flex items-center gap-2 border-b border-purple-100 bg-purple-50/50 px-3 py-2'>
			<input
				type='text'
				autoFocus
				value={query}
				onChange={(e) => setQuery(e.target.value)}
				onKeyDown={(e) => {
					if (e.key === 'Enter') {
						e.preventDefault();
						step(e.shiftKey ? -1 : 1);
					}
					if (e.key === 'Escape') onClose();
				}}
				placeholder='Search messages in this chat…'
				aria-label='Search messages in this chat'
				className='h-8 min-w-0 flex-1 rounded-full border border-purple-200 bg-white px-3 text-sm outline-none focus:border-[#641368]'
			/>
			{searching ? (
				<Loader2 size={16} className='animate-spin text-[#641368]' />
			) : query.trim() ? (
				<span className='shrink-0 text-xs tabular-nums text-gray-600'>
					{hitIds.length ? `${activeIdx + 1} of ${hitIds.length}` : '0 results'}
				</span>
			) : null}
			<button
				type='button'
				disabled={!hitIds.length}
				onClick={() => step(1)}
				aria-label='Older match'
				title='Older match'
				className='rounded-full p-1 text-gray-600 hover:bg-purple-100 disabled:opacity-40'
			>
				<ChevronUp size={18} />
			</button>
			<button
				type='button'
				disabled={!hitIds.length}
				onClick={() => step(-1)}
				aria-label='Newer match'
				title='Newer match'
				className='rounded-full p-1 text-gray-600 hover:bg-purple-100 disabled:opacity-40'
			>
				<ChevronDown size={18} />
			</button>
			<button
				type='button'
				onClick={() => {
					onHighlightQuery('');
					onClose();
				}}
				aria-label='Close search'
				className='rounded-full p-1 text-gray-600 hover:bg-purple-100'
			>
				<X size={18} />
			</button>
		</div>
	);
};

