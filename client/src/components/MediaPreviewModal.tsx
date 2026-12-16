import { FileText, Plus, Send, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '~/components/ui/dialog';
import { formatBytes } from '~/utils/format';

export interface StagedMediaItem {
	id: string;
	file: File;
	preview: string | null;
}

interface MediaPreviewModalProps {
	items: StagedMediaItem[];
	initialCaption?: string;
	onAddMore: () => void;
	onRemove: (id: string) => void;
	onCancel: () => void;
	onSend: (caption: string) => void;
}

/** Large image/media preview modal before sending, with caption & multi-image editing (B6) */
export const MediaPreviewModal = ({
	items,
	initialCaption = '',
	onAddMore,
	onRemove,
	onCancel,
	onSend,
}: MediaPreviewModalProps) => {
	const [activeIndex, setActiveIndex] = useState(0);
	const [caption, setCaption] = useState(initialCaption);

	useEffect(() => {
		if (activeIndex >= items.length && items.length > 0) {
			setActiveIndex(items.length - 1);
		}
	}, [items.length, activeIndex]);

	if (!items.length) return null;
	const current = items[Math.min(activeIndex, items.length - 1)]!;
	const isVideo = current.file.type.startsWith('video/');

	return (
		<Dialog open onOpenChange={(o) => !o && onCancel()}>
			<DialogContent className='flex max-h-[90dvh] flex-col gap-3 overflow-hidden rounded-2xl border-purple-100 p-4 sm:max-w-lg'>
				<DialogTitle className='text-base font-semibold text-[#641368]'>
					Preview ({items.length} file{items.length > 1 ? 's' : ''})
				</DialogTitle>

				<div className='relative flex min-h-[220px] max-h-[45dvh] items-center justify-center overflow-hidden rounded-xl bg-gray-900/5 p-2'>
					{current.preview ? (
						<img src={current.preview} alt={current.file.name} className='max-h-[42dvh] w-auto rounded-lg object-contain' />
					) : isVideo ? (
						<video src={URL.createObjectURL(current.file)} controls className='max-h-[42dvh] w-auto rounded-lg bg-black' />
					) : (
						<div className='flex flex-col items-center gap-2 p-6 text-center'>
							<FileText size={40} className='text-[#641368]' />
							<span className='text-sm font-medium text-gray-800'>{current.file.name}</span>
							<span className='text-xs text-gray-500'>{formatBytes(current.file.size)}</span>
						</div>
					)}
				</div>

				<div className='flex items-center gap-2 overflow-x-auto pb-1'>
					{items.map((item, idx) => (
						<div
							key={item.id}
							className={`relative h-14 w-14 shrink-0 cursor-pointer overflow-hidden rounded-lg border-2 ${
								idx === activeIndex ? 'border-[#641368]' : 'border-transparent'
							} bg-purple-50`}
							onClick={() => setActiveIndex(idx)}
						>
							{item.preview ? (
								<img src={item.preview} alt={item.file.name} className='h-full w-full object-cover' />
							) : (
								<span className='flex h-full w-full items-center justify-center p-1 text-center text-[9px] text-gray-700'>
									{item.file.name.slice(0, 14)}
								</span>
							)}
							<button
								type='button'
								aria-label='Remove file'
								onClick={(e) => {
									e.stopPropagation();
									onRemove(item.id);
								}}
								className='absolute right-0.5 top-0.5 flex h-4 w-4 items-center justify-center rounded-full bg-black/70 text-[10px] text-white'
							>
								<X size={10} />
							</button>
						</div>
					))}
					{items.length < 5 && (
						<button
							type='button'
							onClick={onAddMore}
							aria-label='Add more files'
							className='flex h-14 w-14 shrink-0 items-center justify-center rounded-lg border border-dashed border-purple-300 bg-purple-50/60 text-[#641368] hover:bg-purple-100'
						>
							<Plus size={20} />
						</button>
					)}
				</div>

				<form
					onSubmit={(e) => {
						e.preventDefault();
						onSend(caption);
					}}
					className='flex items-center gap-2'
				>
					<input
						type='text'
						value={caption}
						onChange={(e) => setCaption(e.target.value)}
						placeholder='Add a caption…'
						maxLength={4000}
						autoFocus
						className='h-10 min-w-0 flex-1 rounded-full border border-gray-200 px-4 text-sm outline-none focus:border-[#641368]'
					/>
					<Button type='submit' className='h-10 rounded-full bg-[#641368] px-4 text-white hover:bg-[#7a1a7e]'>
						<Send size={16} className='mr-1.5' /> Send
					</Button>
				</form>
			</DialogContent>
		</Dialog>
	);
};

