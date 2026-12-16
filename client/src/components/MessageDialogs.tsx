import { Check, Loader2, Star, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '~/components/ui/dialog';
import { api, errorMessage, fileUrl } from '~/lib/api';
import type { ChatSummary, Message } from '~/types';
import { formatClock } from '~/utils/format';
import { previewOf } from '~/utils/messages';

/** Delete message confirmation dialog (B3): Delete for me vs Delete for everyone */
export const DeleteMessageDialog = ({
	canDeleteForEveryone,
	onDelete,
	onClose,
}: {
	canDeleteForEveryone: boolean;
	onDelete: (scope: 'me' | 'everyone') => Promise<void>;
	onClose: () => void;
}) => {
	const [busy, setBusy] = useState(false);

	const run = async (scope: 'me' | 'everyone') => {
		setBusy(true);
		await onDelete(scope);
		setBusy(false);
		onClose();
	};

	return (
		<Dialog open onOpenChange={(o) => !o && onClose()}>
			<DialogContent className='rounded-2xl border-purple-100 sm:max-w-sm'>
				<DialogTitle className='flex items-center gap-2 text-lg font-bold text-gray-900'>
					<Trash2 size={18} className='text-red-600' /> Delete message?
				</DialogTitle>
				<p className='text-sm text-gray-600'>
					{canDeleteForEveryone
						? 'Delete for everyone replaces this message with "This message was deleted" for all participants.'
						: 'This removes the message only from your view.'}
				</p>
				<div className='mt-2 flex flex-col gap-2'>
					{canDeleteForEveryone && (
						<Button type='button' disabled={busy} onClick={() => run('everyone')} className='w-full bg-red-600 text-white hover:bg-red-700'>
							Delete for everyone
						</Button>
					)}
					<Button type='button' variant='outline' disabled={busy} onClick={() => run('me')} className='w-full'>
						Delete for me
					</Button>
					<Button type='button' variant='ghost' disabled={busy} onClick={onClose} className='w-full'>
						Cancel
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
};

/** Forward a message to one or more chats (C5) */
export const ForwardDialog = ({
	chats,
	onForward,
	onClose,
}: {
	chats: ChatSummary[];
	onForward: (targetChatIds: string[]) => Promise<boolean>;
	onClose: () => void;
}) => {
	const [selected, setSelected] = useState<string[]>([]);
	const [sending, setSending] = useState(false);

	const toggle = (id: string) =>
		setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : prev.length < 10 ? [...prev, id] : prev));

	const submit = async () => {
		if (!selected.length) return;
		setSending(true);
		const ok = await onForward(selected);
		setSending(false);
		if (ok) onClose();
	};

	return (
		<Dialog open onOpenChange={(o) => !o && onClose()}>
			<DialogContent className='flex max-h-[80dvh] flex-col overflow-hidden rounded-2xl border-purple-100 sm:max-w-md'>
				<DialogTitle className='text-lg font-bold text-[#641368]'>Forward message to…</DialogTitle>
				<ul className='min-h-[120px] flex-1 space-y-1 overflow-y-auto'>
					{chats.map((c) => {
						const name = c.isGroup ? c.name || 'Group' : c.partner?.name || 'User';
						const avatar = c.isGroup ? c.avatarUrl : c.partner?.avatarUrl;
						const picked = selected.includes(c._id);
						return (
							<li key={c._id}>
								<button
									type='button'
									onClick={() => toggle(c._id)}
									className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${
										picked ? 'bg-purple-50' : 'hover:bg-gray-50'
									}`}
								>
									<img src={avatar ? fileUrl(avatar) : '/assets/person.jpg'} alt={name} className='h-10 w-10 rounded-full object-cover' />
									<span className='min-w-0 flex-1 truncate text-sm font-medium text-gray-900'>{name}</span>
									{picked && <Check size={18} className='text-[#641368]' />}
								</button>
							</li>
						);
					})}
				</ul>
				<div className='flex justify-end gap-2 border-t pt-3'>
					<Button type='button' variant='ghost' onClick={onClose}>
						Cancel
					</Button>
					<Button type='button' disabled={!selected.length || sending} onClick={submit} className='bg-[#641368] text-white hover:bg-[#7a1a7e]'>
						{sending && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
						Forward ({selected.length})
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
};

/** View all starred messages across chats (C5) */
export const StarredMessagesDialog = ({
	chats,
	onClose,
}: {
	chats: ChatSummary[];
	onClose: () => void;
}) => {
	const navigate = useNavigate();
	const [items, setItems] = useState<Message[]>([]);
	const [loading, setLoading] = useState(true);

	useEffect(() => {
		api
			.get('/messages/starred')
			.then(({ data }) => setItems(data.messages || []))
			.catch((err) => toast.error(errorMessage(err, 'Could not load starred messages')))
			.finally(() => setLoading(false));
	}, []);

	const chatNameOf = (chatId: string) => {
		const c = chats.find((x) => x._id === chatId);
		return c ? (c.isGroup ? c.name || 'Group' : c.partner?.name || 'Chat') : 'Chat';
	};

	return (
		<Dialog open onOpenChange={(o) => !o && onClose()}>
			<DialogContent className='flex max-h-[82dvh] flex-col overflow-hidden rounded-2xl border-purple-100 sm:max-w-md'>
				<DialogTitle className='flex items-center gap-2 text-lg font-bold text-[#641368]'>
					<Star size={18} className='fill-[#641368]' /> Starred messages
				</DialogTitle>
				<div className='min-h-[140px] flex-1 space-y-2 overflow-y-auto pr-1'>
					{loading ? (
						<div className='flex justify-center py-10'>
							<Loader2 className='animate-spin text-purple-500' />
						</div>
					) : items.length === 0 ? (
						<p className='py-10 text-center text-sm text-gray-500'>No starred messages yet.</p>
					) : (
						items.map((m) => (
							<button
								key={m._id}
								type='button'
								onClick={() => {
									navigate(`/chats/${m.chat}`);
									onClose();
								}}
								className='w-full rounded-xl border border-purple-100 bg-purple-50/40 p-3 text-left transition-colors hover:bg-purple-50'
							>
								<div className='flex items-center justify-between text-xs font-semibold text-[#641368]'>
									<span>{chatNameOf(m.chat)}</span>
									<span className='font-normal text-gray-400'>{formatClock(m.createdAt)}</span>
								</div>
								<p className='mt-1 line-clamp-2 text-sm text-gray-800'>
									{previewOf(m.content, !!m.attachments?.length, { deleted: m.deleted, encrypted: m.encrypted })}
								</p>
							</button>
						))
					)}
				</div>
			</DialogContent>
		</Dialog>
	);
};

