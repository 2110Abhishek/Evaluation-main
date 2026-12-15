import type { ChangeEvent, ClipboardEvent, KeyboardEvent, ReactNode, Ref } from 'react';
import { AutoGrowTextarea } from '~/components/auto-grow-textarea';

export const composerActionClass =
	'flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-purple-600 p-0 text-white shadow-sm transition-transform hover:bg-purple-700 active:scale-95 disabled:cursor-not-allowed disabled:bg-purple-300 sm:h-10 sm:w-10 [&_svg]:size-5';

export const composerIconClass =
	'flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-transparent p-0 text-gray-500 shadow-none transition-colors hover:bg-gray-100 hover:text-purple-700 [&_svg]:size-[22px]';

interface ChatComposerProps {
	value: string;
	onChange: (e: ChangeEvent<HTMLTextAreaElement>) => void;
	onSend: () => void;
	action: ReactNode;
	leading?: ReactNode;
	placeholder?: string;
	disabled?: boolean;
	maxLength?: number;
	ariaLabel?: string;
	textareaRef?: Ref<HTMLTextAreaElement>;
	onKeyDown?: (e: KeyboardEvent<HTMLTextAreaElement>) => void;
	/** e.g. to send an image pasted with Ctrl+V */
	onPaste?: (e: ClipboardEvent<HTMLTextAreaElement>) => void;
}

export const ChatComposer = ({
	value,
	onChange,
	onSend,
	action,
	leading,
	placeholder,
	disabled,
	maxLength,
	ariaLabel = 'Message',
	textareaRef,
	onKeyDown,
	onPaste,
}: ChatComposerProps) => (
	<div className='flex w-full items-end gap-1.5 sm:gap-0'>
		<div className='flex min-w-0 flex-1 items-end rounded-[24px] border border-gray-200 bg-white px-1 shadow-sm transition-colors focus-within:border-purple-300'>
			{leading && <div className='flex h-12 shrink-0 items-center sm:h-[52px]'>{leading}</div>}
			<AutoGrowTextarea
				ref={textareaRef}
				rows={1}
				aria-label={ariaLabel}
				value={value}
				onChange={onChange}
				onSend={onSend}
				onKeyDown={onKeyDown}
				onPaste={onPaste}
				placeholder={placeholder}
				disabled={disabled}
				maxLength={maxLength}
				className={`block max-h-[148px] min-h-12 w-full min-w-0 flex-1 resize-none overflow-y-auto overscroll-contain bg-transparent py-3.5 pr-2 text-[15px] leading-5 text-gray-900 outline-none placeholder:text-gray-500 disabled:cursor-not-allowed disabled:opacity-70 sm:max-h-[172px] sm:min-h-[52px] sm:py-4 [scrollbar-color:#C084FC_transparent] [scrollbar-width:thin] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-purple-300 ${leading ? 'pl-2' : 'pl-4'}`}
			/>
			<div className='hidden h-[52px] shrink-0 items-center pr-1 sm:flex'>{action}</div>
		</div>
		<div className='flex shrink-0 sm:hidden'>{action}</div>
	</div>
);
