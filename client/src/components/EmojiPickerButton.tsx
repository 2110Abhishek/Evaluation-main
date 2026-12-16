import { Smile } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '~/components/ui/button';
import { composerIconClass } from '~/components/chat-composer';

const CATEGORIES = [
	{
		id: 'smileys',
		label: 'Smileys',
		icon: '😀',
		emojis: ['😀', '😃', '😄', '😁', '😆', '😂', '🤣', '😊', '😇', '🙂', '😉', '😍', '🥰', '😘', '😋', '😎', '🤩', '🥳', '🤔', '😮', '😢', '😭', '😤', '🤯'],
	},
	{
		id: 'gestures',
		label: 'Gestures',
		icon: '👍',
		emojis: ['👍', '👎', '👏', '🙌', '🤝', '🙏', '✌️', '🤞', '👌', '🤙', '💪', '👋', '🫶', '🫡', '✍️', '👀'],
	},
	{
		id: 'hearts',
		label: 'Hearts',
		icon: '❤️',
		emojis: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💖', '💘', '💝', '✨', '🔥', '💯', '🎉', '🎊'],
	},
	{
		id: 'objects',
		label: 'Objects',
		icon: '☕',
		emojis: ['☕', '🍕', '🎂', '🚀', '💻', '📱', '📷', '🎵', '📌', '📎', '✅', '❌', '⭐', '🌟', '☀️', '🌙'],
	},
] as const;

interface EmojiPickerButtonProps {
	onPick: (emoji: string) => void;
	disabled?: boolean;
}

/** Built-in categorized emoji picker for the chat composer (A3) */
export const EmojiPickerButton = ({ onPick, disabled }: EmojiPickerButtonProps) => {
	const [open, setOpen] = useState(false);
	const [category, setCategory] = useState<string>(CATEGORIES[0].id);
	const rootRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		if (!open) return;
		const onPointerDown = (e: PointerEvent) => {
			if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
		};
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key === 'Escape') setOpen(false);
		};
		document.addEventListener('pointerdown', onPointerDown);
		document.addEventListener('keydown', onKeyDown);
		return () => {
			document.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('keydown', onKeyDown);
		};
	}, [open]);

	const activeCat = CATEGORIES.find((c) => c.id === category) || CATEGORIES[0];

	return (
		<div ref={rootRef} className='relative'>
			<Button
				type='button'
				variant='ghost'
				size='icon'
				disabled={disabled}
				aria-label='Insert emoji'
				aria-expanded={open}
				title='Insert emoji'
				onClick={() => setOpen((o) => !o)}
				className={`${composerIconClass} ${open ? 'text-[#641368]' : ''}`}
			>
				<Smile className='h-5 w-5' />
			</Button>

			{open && (
				<div
					role='dialog'
					aria-label='Emoji picker'
					className='absolute bottom-full left-0 z-40 mb-2 w-72 rounded-2xl border border-purple-100 bg-white p-2.5 shadow-xl'
				>
					<div className='mb-2 flex items-center gap-1 border-b border-gray-100 pb-1.5' role='tablist' aria-label='Emoji categories'>
						{CATEGORIES.map((c) => (
							<button
								key={c.id}
								type='button'
								role='tab'
								aria-selected={c.id === category}
								aria-label={c.label}
								title={c.label}
								onClick={() => setCategory(c.id)}
								className={`flex-1 rounded-lg py-1 text-base transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#641368] ${
									c.id === category ? 'bg-purple-100' : 'hover:bg-gray-100'
								}`}
							>
								{c.icon}
							</button>
						))}
					</div>
					<div className='grid grid-cols-8 gap-1'>
						{activeCat.emojis.map((emoji) => (
							<button
								key={emoji}
								type='button'
								aria-label={`Insert ${emoji}`}
								onClick={() => onPick(emoji)}
								className='flex h-8 w-8 items-center justify-center rounded-lg text-lg transition-transform hover:scale-110 hover:bg-purple-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#641368]'
							>
								{emoji}
							</button>
						))}
					</div>
				</div>
			)}
		</div>
	);
};

