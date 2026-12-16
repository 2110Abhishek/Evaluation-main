import { SmilePlus } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import type { MessageReaction } from '~/types';

export const REACTION_EMOJIS = ['👍', '❤️', '😂', '😮', '😢', '🙏'] as const;

interface GroupedReaction {
	emoji: string;
	count: number;
	mine: boolean;
}

export const groupReactions = (reactions: MessageReaction[] | undefined, myUserId: string): GroupedReaction[] => {
	if (!reactions?.length) return [];
	const map = new Map<string, GroupedReaction>();
	for (const r of reactions) {
		const existing = map.get(r.emoji);
		const isMine = r.user === myUserId;
		if (existing) {
			existing.count += 1;
			if (isMine) existing.mine = true;
		} else {
			map.set(r.emoji, { emoji: r.emoji, count: 1, mine: isMine });
		}
	}
	return [...map.values()];
};

interface ReactionPickerProps {
	open: boolean;
	openBelow?: boolean;
	alignRight: boolean;
	myEmoji?: string;
	onSelect: (emoji: string) => void;
	onClose: () => void;
}

/** Floating quick-emoji bar shown above (or below) a message bubble on hover/long-press */
export const ReactionPicker = ({ open, openBelow = false, alignRight, myEmoji, onSelect, onClose }: ReactionPickerProps) => {
	const trayRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (e: PointerEvent) => {
			const target = e.target as HTMLElement | null;
			if (trayRef.current?.contains(target)) return;
			if (target?.closest('[data-reaction-trigger="true"]')) return;
			onClose();
		};
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') onClose();
		};
		document.addEventListener('pointerdown', onPointerDown);
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('keydown', onKeyDown);
		};
	}, [open, onClose]);

	if (!open) return null;

	return (
		<div
			ref={trayRef}
			role='toolbar'
			aria-label='React to message'
			className={`absolute z-30 flex items-center gap-1 rounded-full border border-purple-100 bg-white px-2 py-1 shadow-lg animate-in fade-in zoom-in-95 duration-100 ${
				openBelow ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
			} ${alignRight ? 'right-0' : 'left-0'}`}
		>
			{REACTION_EMOJIS.map((emoji) => {
				const active = myEmoji === emoji;
				return (
					<button
						key={emoji}
						type='button'
						aria-label={active ? `Remove ${emoji} reaction` : `React with ${emoji}`}
						aria-pressed={active}
						title={active ? 'Click to remove reaction' : `React with ${emoji}`}
						onClick={() => {
							onSelect(emoji);
							onClose();
						}}
						className={`flex h-8 w-8 items-center justify-center rounded-full text-lg transition-transform hover:scale-125 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#641368] ${
							active ? 'bg-purple-100 ring-1 ring-[#641368]/40' : 'hover:bg-gray-100'
						}`}
					>
						{emoji}
					</button>
				);
			})}
		</div>
	);
};

interface ReactionTriggerButtonProps {
	open: boolean;
	onToggle: (triggerEl: HTMLButtonElement) => void;
}

/** Subtle hover/focus button beside a message bubble to open the reaction picker */
export const ReactionTriggerButton = ({ open, onToggle }: ReactionTriggerButtonProps) => (
	<button
		type='button'
		data-reaction-trigger='true'
		aria-label='Add reaction'
		aria-expanded={open}
		title='React to message'
		onClick={(e) => onToggle(e.currentTarget)}
		className={`flex h-7 w-7 shrink-0 items-center justify-center self-center rounded-full border border-gray-200 bg-white text-gray-500 shadow-sm transition-opacity hover:border-purple-200 hover:text-[#641368] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#641368] ${
			open ? 'opacity-100 text-[#641368]' : 'opacity-0 group-hover:opacity-100'
		}`}
	>
		<SmilePlus className='h-4 w-4' />
	</button>
);

interface ReactionPillsProps {
	reactions?: MessageReaction[];
	myUserId: string;
	alignRight: boolean;
	onToggle: (emoji: string) => void;
}

/** Reaction summary chips rendered directly beneath a message bubble */
export const ReactionPills = ({ reactions, myUserId, alignRight, onToggle }: ReactionPillsProps) => {
	const grouped = useMemo(() => groupReactions(reactions, myUserId), [reactions, myUserId]);
	if (!grouped.length) return null;

	return (
		<div className={`mt-1 flex flex-wrap gap-1 ${alignRight ? 'justify-end' : 'justify-start'}`}>
			{grouped.map(({ emoji, count, mine }) => (
				<button
					key={emoji}
					type='button'
					onClick={() => onToggle(emoji)}
					aria-pressed={mine}
					aria-label={`${emoji} reaction, ${count}. ${mine ? 'Click to remove' : 'Click to react'}`}
					title={mine ? 'Click to remove your reaction' : 'Click to react'}
					className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#641368] ${
						mine
							? 'border-[#641368]/40 bg-purple-100 text-[#641368] hover:bg-purple-200/80'
							: 'border-gray-200 bg-white text-gray-700 hover:bg-gray-100'
					}`}
				>
					<span className='leading-none'>{emoji}</span>
					<span className='tabular-nums text-[11px] leading-none'>{count}</span>
				</button>
			))}
		</div>
	);
};

