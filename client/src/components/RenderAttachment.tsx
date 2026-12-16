/* eslint-disable jsx-a11y/media-has-caption */
import { useEffect, useMemo, useRef, useState } from 'react';
import { FileText, Download, MoreVertical, Pause, Play } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '~/components/ui/dropdown-menu';

interface RenderAttachmentProps {
	file: 'video' | 'image' | 'audio' | 'document' | 'file' | string;
	url: string;
	/** original file name, when the server kept it */
	name?: string;
}

const SPEEDS = [1, 1.5, 2];
const BAR_COUNT = 28;

const formatTime = (seconds: number) => {
	if (!Number.isFinite(seconds) || seconds < 0) return '0:00';
	const whole = Math.floor(seconds);
	return `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

const fallbackBars = (seed: string) =>
	Array.from({ length: BAR_COUNT }, (_, i) => {
		const code = seed.charCodeAt(i % seed.length) || 65;
		return 0.25 + (((code * (i + 3)) % 75) / 100);
	});

const posKey = (url: string) => `vedaz-audio-pos:${url}`;

/**
 * Voice note player with decoded waveform bars (C1), clickable seek, playback speed (1x/1.5x/2x),
 * and remembered playback position across reloads/scrolling.
 */
const AudioPlayer = ({ url }: { url: string }) => {
	const ref = useRef<HTMLAudioElement>(null);
	const fixingRef = useRef(false);
	const restoredRef = useRef(false);
	const [playing, setPlaying] = useState(false);
	const [current, setCurrent] = useState(0);
	const [duration, setDuration] = useState(0);
	const [speed, setSpeed] = useState(1);
	const defaultBars = useMemo(() => fallbackBars(url), [url]);
	const [bars, setBars] = useState<number[]>(defaultBars);

	// Decode waveform peaks from the audio file
	useEffect(() => {
		let cancelled = false;
		const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
		if (!AudioCtx) return;

		(async () => {
			try {
				const res = await fetch(url);
				if (!res.ok) return;
				const buf = await res.arrayBuffer();
				const ctx = new AudioCtx();
				try {
					const decoded = await ctx.decodeAudioData(buf);
					const channel = decoded.getChannelData(0);
					const step = Math.max(1, Math.floor(channel.length / BAR_COUNT));
					const peaks: number[] = [];
					for (let i = 0; i < BAR_COUNT; i++) {
						const start = i * step;
						let max = 0;
						for (let j = start; j < Math.min(start + step, channel.length); j++) {
							const v = Math.abs(channel[j] || 0);
							if (v > max) max = v;
						}
						peaks.push(max);
					}
					const peakMax = Math.max(...peaks, 0.01);
					if (!cancelled) {
						setBars(peaks.map((p) => Math.max(0.18, Math.min(1, p / peakMax))));
					}
				} finally {
					await ctx.close().catch(() => {});
				}
			} catch {
				/* fallback bars remain */
			}
		})();

		return () => {
			cancelled = true;
		};
	}, [url]);

	useEffect(() => {
		const audio = ref.current;
		if (!audio) return;
		restoredRef.current = false;

		const restorePosition = (dur: number) => {
			if (restoredRef.current || !Number.isFinite(dur) || dur <= 0) return;
			restoredRef.current = true;
			try {
				const saved = Number(sessionStorage.getItem(posKey(url)) || 0);
				if (saved > 0.2 && saved < dur - 0.3) {
					audio.currentTime = saved;
					setCurrent(saved);
				}
			} catch {
				/* ignore */
			}
		};

		const readDuration = () => {
			if (Number.isFinite(audio.duration)) {
				setDuration(audio.duration);
				if (fixingRef.current) {
					fixingRef.current = false;
					audio.currentTime = 0;
					setCurrent(0);
				}
				restorePosition(audio.duration);
			}
		};
		const onMeta = () => {
			if (audio.duration === Infinity || Number.isNaN(audio.duration)) {
				fixingRef.current = true;
				audio.currentTime = 1e101;
			} else {
				readDuration();
			}
		};
		const onTime = () => {
			readDuration();
			if (!fixingRef.current) {
				setCurrent(audio.currentTime);
				try {
					sessionStorage.setItem(posKey(url), String(audio.currentTime));
				} catch {
					/* ignore */
				}
			}
		};
		const onPlay = () => setPlaying(true);
		const onPause = () => setPlaying(false);
		const onEnded = () => {
			setPlaying(false);
			setCurrent(0);
			try {
				sessionStorage.removeItem(posKey(url));
			} catch {
				/* ignore */
			}
		};
		audio.addEventListener('loadedmetadata', onMeta);
		audio.addEventListener('durationchange', readDuration);
		audio.addEventListener('timeupdate', onTime);
		audio.addEventListener('play', onPlay);
		audio.addEventListener('pause', onPause);
		audio.addEventListener('ended', onEnded);
		return () => {
			audio.removeEventListener('loadedmetadata', onMeta);
			audio.removeEventListener('durationchange', readDuration);
			audio.removeEventListener('timeupdate', onTime);
			audio.removeEventListener('play', onPlay);
			audio.removeEventListener('pause', onPause);
			audio.removeEventListener('ended', onEnded);
		};
	}, [url]);

	const toggle = () => {
		const audio = ref.current;
		if (!audio) return;
		if (audio.paused) audio.play().catch(() => setPlaying(false));
		else audio.pause();
	};

	const seekRatio = (ratio: number) => {
		const audio = ref.current;
		if (!audio || !duration) return;
		const next = Math.max(0, Math.min(duration, ratio * duration));
		audio.currentTime = next;
		setCurrent(next);
		try {
			sessionStorage.setItem(posKey(url), String(next));
		} catch {
			/* ignore */
		}
	};

	const changeSpeed = (value: number) => {
		setSpeed(value);
		if (ref.current) ref.current.playbackRate = value;
	};

	const progress = duration > 0 ? Math.min(1, current / duration) : 0;

	return (
		<div className='flex w-[270px] max-w-full items-center gap-2 rounded-full bg-white/80 px-2 py-1.5'>
			<audio ref={ref} src={url} preload='metadata' className='hidden' />
			<button
				type='button'
				onClick={toggle}
				aria-label={playing ? 'Pause' : 'Play'}
				className='flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-[#641368] text-white hover:bg-[#4f0f52]'
			>
				{playing ? <Pause size={14} /> : <Play size={14} className='ml-0.5' />}
			</button>

			{/* Interactive waveform */}
			<div
				role='slider'
				tabIndex={0}
				aria-label='Audio waveform seek'
				aria-valuemin={0}
				aria-valuemax={Math.round(duration)}
				aria-valuenow={Math.round(current)}
				onClick={(e) => {
					const rect = e.currentTarget.getBoundingClientRect();
					seekRatio((e.clientX - rect.left) / Math.max(1, rect.width));
				}}
				onKeyDown={(e) => {
					if (e.key === 'ArrowRight') seekRatio(progress + 0.05);
					if (e.key === 'ArrowLeft') seekRatio(progress - 0.05);
				}}
				className='flex h-7 min-w-0 flex-1 cursor-pointer items-center gap-[2px]'
			>
				{bars.map((height, i) => {
					const filled = i / bars.length <= progress;
					return (
						<span
							key={i}
							className={`flex-1 rounded-full transition-colors ${filled ? 'bg-[#641368]' : 'bg-purple-200'}`}
							style={{ height: `${Math.round(height * 100)}%` }}
						/>
					);
				})}
			</div>

			<span className='flex-shrink-0 text-[11px] tabular-nums text-gray-600'>
				{formatTime(playing || current > 0 ? current : duration)}
			</span>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<button
						type='button'
						aria-label='More options'
						className='flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-gray-600 hover:bg-gray-100'
					>
						<MoreVertical size={16} />
					</button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align='end' className='w-44'>
					<DropdownMenuItem asChild>
						<a href={url} download target='_blank' rel='noopener noreferrer' className='flex cursor-pointer items-center gap-2'>
							<Download size={14} />
							Download
						</a>
					</DropdownMenuItem>
					{SPEEDS.map((value) => (
						<DropdownMenuItem key={value} onSelect={() => changeSpeed(value)} className='flex cursor-pointer items-center justify-between'>
							<span>Speed {value}x</span>
							{speed === value && <span className='text-[#641368]'>✓</span>}
						</DropdownMenuItem>
					))}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
};

const extensionOf = (url: string, name?: string) => {
	const source = name || url.split('?')[0];
	const ext = source.includes('.') ? source.split('.').pop() : '';
	return (ext || '').toUpperCase().slice(0, 5);
};

const RenderAttachment = ({ file, url, name }: RenderAttachmentProps) => {
	switch (file) {
		case 'video':
			return <video className='w-[240px] max-w-full rounded-lg bg-black' src={url} preload='metadata' controls playsInline />;

		case 'image':
			return (
				<a href={url} target='_blank' rel='noopener noreferrer' className='block'>
					<img src={url} alt={name || 'Attachment'} className='max-h-[220px] w-auto max-w-[240px] rounded-lg object-cover' />
				</a>
			);

		case 'audio':
			return <AudioPlayer url={url} />;

		default: {
			const ext = extensionOf(url, name);
			return (
				<a
					href={url}
					target='_blank'
					rel='noopener noreferrer'
					download={name || true}
					className='flex w-[240px] max-w-full items-center gap-3 rounded-lg border border-purple-100 bg-white/80 p-2.5 text-left no-underline hover:bg-purple-50'
				>
					<span className='flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-md bg-[#641368] text-white'>
						<FileText size={20} />
					</span>
					<span className='min-w-0 flex-1'>
						<span className='block truncate text-sm font-medium text-gray-900'>{name || (ext ? `${ext} document` : 'Document')}</span>
						<span className='block text-[11px] text-gray-500'>{ext || 'FILE'} · Tap to open</span>
					</span>
					<Download size={16} className='flex-shrink-0 text-gray-500' />
				</a>
			);
		}
	}
};

export default RenderAttachment;
