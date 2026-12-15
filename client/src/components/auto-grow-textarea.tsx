import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type { KeyboardEvent, TextareaHTMLAttributes } from 'react';

type AutoGrowTextareaProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'enterKeyHint' | 'onSubmit'> & {
	value: string;
	onSend: () => void;
};

const useIsCompactScreen = () => {
	const [isCompact, setIsCompact] = useState(false);
	useEffect(() => {
		// Only a narrow touch screen (phone, on-screen keyboard) is "compact": Enter adds a new line there and the send
		// button sends. A narrow desktop window has a physical keyboard, so Enter must still send.
		const mq = window.matchMedia('(max-width: 640px) and (pointer: coarse)');
		const update = () => setIsCompact(mq.matches);
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	}, []);
	return isCompact;
};

export const AutoGrowTextarea = forwardRef<HTMLTextAreaElement, AutoGrowTextareaProps>(({ value, onSend, onKeyDown, ...props }, ref) => {
	const innerRef = useRef<HTMLTextAreaElement>(null);
	useImperativeHandle(ref, () => innerRef.current as HTMLTextAreaElement);
	const isCompact = useIsCompactScreen();

	useEffect(() => {
		const el = innerRef.current;
		if (!el) return;
		el.style.height = 'auto';
		el.style.height = `${el.scrollHeight}px`;
	}, [value]);

	const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
			if (!isCompact) {
				event.preventDefault();
				onSend();
			}
			return;
		}
		onKeyDown?.(event);
	};

	return (
		<textarea
			{...props}
			ref={innerRef}
			value={value}
			enterKeyHint={isCompact ? 'enter' : 'send'}
			onKeyDown={handleKeyDown}
		/>
	);
});

AutoGrowTextarea.displayName = 'AutoGrowTextarea';
