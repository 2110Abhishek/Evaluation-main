import { useQueryClient } from '@tanstack/react-query';
import { Check, Crown, Loader2, Search, Shield, UserMinus, UserPlus, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { useAuth } from '~/context/AuthContext';
import { INBOX_KEY } from '~/hooks/useChatInbox';
import { api, errorMessage, fileUrl } from '~/lib/api';
import type { ChatSummary, User } from '~/types';

/** Create a new group chat (D1) */
export const NewGroupDialog = ({ onClose }: { onClose: () => void }) => {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [name, setName] = useState('');
	const [search, setSearch] = useState('');
	const [people, setPeople] = useState<User[]>([]);
	const [selected, setSelected] = useState<User[]>([]);
	const [loading, setLoading] = useState(true);
	const [creating, setCreating] = useState(false);

	useEffect(() => {
		setLoading(true);
		const t = setTimeout(() => {
			api
				.get('/users', { params: { search } })
				.then(({ data }) => setPeople(data.users))
				.catch((err) => toast.error(errorMessage(err)))
				.finally(() => setLoading(false));
		}, 200);
		return () => clearTimeout(t);
	}, [search]);

	const toggleUser = (u: User) => {
		setSelected((prev) => (prev.some((x) => x._id === u._id) ? prev.filter((x) => x._id !== u._id) : [...prev, u]));
	};

	const create = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!name.trim()) return toast.error('Enter a group name');
		if (selected.length < 1) return toast.error('Pick at least one member');
		setCreating(true);
		try {
			const { data } = await api.post('/chats/group', {
				name: name.trim(),
				participantIds: selected.map((u) => u._id),
			});
			const chat = data.chat as ChatSummary;
			queryClient.setQueryData<ChatSummary[]>(INBOX_KEY, (prev = []) => (prev.some((c) => c._id === chat._id) ? prev : [chat, ...prev]));
			navigate(`/chats/${chat._id}`);
			onClose();
		} catch (err) {
			toast.error(errorMessage(err, 'Could not create group'));
		} finally {
			setCreating(false);
		}
	};

	return (
		<Dialog open onOpenChange={(o) => !o && onClose()}>
			<DialogContent className='flex max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-2xl border-purple-100 p-0 sm:max-w-md'>
				<div className='px-5 pb-2 pt-5'>
					<DialogTitle className='flex items-center gap-2 text-xl font-bold text-[#641368]'>
						<Users size={20} /> New group
					</DialogTitle>
				</div>
				<form onSubmit={create} className='flex min-h-0 flex-1 flex-col'>
					<div className='space-y-2 px-4 pb-2'>
						<Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder='Group name' aria-label='Group name' />
						<label className='flex h-9 items-center gap-2 rounded-full bg-gray-100 px-3 text-gray-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-purple-200'>
							<Search size={16} />
							<input
								value={search}
								onChange={(e) => setSearch(e.target.value)}
								placeholder='Search people to add'
								className='min-w-0 flex-1 bg-transparent text-sm text-gray-900 outline-none'
							/>
						</label>
						{selected.length > 0 && (
							<div className='flex flex-wrap gap-1'>
								{selected.map((u) => (
									<button
										key={u._id}
										type='button'
										onClick={() => toggleUser(u)}
										className='rounded-full bg-purple-100 px-2.5 py-0.5 text-xs font-medium text-[#641368] hover:bg-purple-200'
									>
										{u.name} ×
									</button>
								))}
							</div>
						)}
					</div>
					<ul className='min-h-[120px] flex-1 overflow-y-auto pb-2'>
						{loading ? (
							<li className='flex justify-center py-6'>
								<Loader2 className='animate-spin text-purple-500' />
							</li>
						) : (
							people.map((p) => {
								const picked = selected.some((x) => x._id === p._id);
								return (
									<li key={p._id}>
										<button type='button' onClick={() => toggleUser(p)} className='flex w-full items-center gap-3 px-4 py-2 text-left hover:bg-gray-50'>
											<img src={p.avatarUrl ? fileUrl(p.avatarUrl) : '/assets/person.jpg'} alt={p.name} className='h-10 w-10 rounded-full object-cover' />
											<span className='min-w-0 flex-1 truncate text-sm font-medium text-gray-900'>{p.name}</span>
											{picked && <Check size={18} className='text-[#641368]' />}
										</button>
									</li>
								);
							})
						)}
					</ul>
					<div className='flex justify-end gap-2 border-t px-4 py-3'>
						<Button type='button' variant='ghost' onClick={onClose}>
							Cancel
						</Button>
						<Button type='submit' disabled={creating} className='bg-[#641368] text-white hover:bg-[#7a1a7e]'>
							{creating && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
							Create ({selected.length})
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
};

/** View & manage group participants, admins, rename, or leave group (D1) */
export const GroupInfoDialog = ({ chat, onClose }: { chat: ChatSummary; onClose: () => void }) => {
	const { user } = useAuth();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [name, setName] = useState(chat.name || '');
	const [search, setSearch] = useState('');
	const [candidates, setCandidates] = useState<User[]>([]);
	const [addingMode, setAddingMode] = useState(false);
	const [busy, setBusy] = useState(false);

	const me = user?._id || '';
	const isAdmin = !!chat.admins?.includes(me);
	const members = chat.participants || [];

	useEffect(() => {
		if (!addingMode) return;
		const t = setTimeout(() => {
			api
				.get('/users', { params: { search } })
				.then(({ data }) => {
					const existing = new Set(members.map((m) => m._id));
					setCandidates((data.users as User[]).filter((u) => !existing.has(u._id)));
				})
				.catch(() => {});
		}, 200);
		return () => clearTimeout(t);
	}, [addingMode, search, members]);

	const syncChat = (updated: ChatSummary) => {
		queryClient.setQueryData<ChatSummary[]>(INBOX_KEY, (prev = []) => prev.map((c) => (c._id === updated._id ? { ...c, ...updated } : c)));
		queryClient.setQueryData(['chat', updated._id], updated);
	};

	const rename = async () => {
		if (!name.trim() || name.trim() === chat.name) return;
		setBusy(true);
		try {
			const { data } = await api.patch(`/chats/${chat._id}/group`, { name: name.trim() });
			syncChat(data.chat);
			toast.success('Group renamed');
		} catch (err) {
			toast.error(errorMessage(err));
		} finally {
			setBusy(false);
		}
	};

	const addMember = async (userId: string) => {
		setBusy(true);
		try {
			const { data } = await api.post(`/chats/${chat._id}/members`, { userId });
			syncChat(data.chat);
			setAddingMode(false);
		} catch (err) {
			toast.error(errorMessage(err));
		} finally {
			setBusy(false);
		}
	};

	const removeMember = async (userId: string) => {
		setBusy(true);
		try {
			const { data } = await api.delete(`/chats/${chat._id}/members/${userId}`);
			if (userId === me) {
				queryClient.setQueryData<ChatSummary[]>(INBOX_KEY, (prev = []) => prev.filter((c) => c._id !== chat._id));
				onClose();
				navigate('/chats');
			} else {
				syncChat(data.chat);
			}
		} catch (err) {
			toast.error(errorMessage(err));
		} finally {
			setBusy(false);
		}
	};

	const toggleAdmin = async (userId: string, makeAdmin: boolean) => {
		setBusy(true);
		try {
			const { data } = await api.patch(`/chats/${chat._id}/admins/${userId}`, { admin: makeAdmin });
			syncChat(data.chat);
		} catch (err) {
			toast.error(errorMessage(err));
		} finally {
			setBusy(false);
		}
	};

	return (
		<Dialog open onOpenChange={(o) => !o && onClose()}>
			<DialogContent className='flex max-h-[85dvh] flex-col overflow-hidden rounded-2xl border-purple-100 sm:max-w-md'>
				<DialogTitle className='text-xl font-bold text-[#641368]'>Group info</DialogTitle>

				{isAdmin ? (
					<div className='flex gap-2'>
						<Input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} aria-label='Group name' />
						<Button type='button' onClick={rename} disabled={busy || !name.trim() || name.trim() === chat.name} className='bg-[#641368] text-white hover:bg-[#7a1a7e]'>
							Save
						</Button>
					</div>
				) : (
					<p className='font-semibold text-gray-900'>{chat.name}</p>
				)}

				<div className='flex items-center justify-between pt-2'>
					<span className='text-xs font-semibold uppercase tracking-wide text-gray-500'>{members.length} members</span>
					{isAdmin && (
						<Button type='button' variant='ghost' size='sm' onClick={() => setAddingMode((a) => !a)} className='h-7 gap-1 text-xs text-[#641368]'>
							<UserPlus size={14} /> {addingMode ? 'Done' : 'Add member'}
						</Button>
					)}
				</div>

				{addingMode && (
					<div className='rounded-xl border border-purple-100 bg-purple-50/40 p-2'>
						<Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder='Search user to add…' className='mb-2 h-8 bg-white text-xs' />
						<div className='max-h-36 space-y-1 overflow-y-auto'>
							{candidates.length === 0 ? (
								<p className='py-2 text-center text-xs text-gray-500'>No users found</p>
							) : (
								candidates.map((u) => (
									<button key={u._id} type='button' disabled={busy} onClick={() => addMember(u._id)} className='flex w-full items-center justify-between rounded-lg px-2 py-1.5 text-left text-xs hover:bg-white'>
										<span>{u.name}</span>
										<span className='font-medium text-[#641368]'>+ Add</span>
									</button>
								))
							)}
						</div>
					</div>
				)}

				<ul className='min-h-0 flex-1 space-y-1 overflow-y-auto pr-1'>
					{members.map((m) => {
						const memberIsAdmin = !!chat.admins?.includes(m._id);
						return (
							<li key={m._id} className='flex items-center gap-2.5 rounded-xl px-2 py-1.5 hover:bg-gray-50'>
								<img src={m.avatarUrl ? fileUrl(m.avatarUrl) : '/assets/person.jpg'} alt={m.name} className='h-9 w-9 rounded-full object-cover' />
								<div className='min-w-0 flex-1'>
									<div className='flex items-center gap-1.5'>
										<span className='truncate text-sm font-medium text-gray-900'>{m._id === me ? 'You' : m.name}</span>
										{memberIsAdmin && (
											<span className='inline-flex items-center gap-0.5 rounded-full bg-purple-100 px-1.5 py-0.5 text-[10px] font-semibold text-[#641368]'>
												<Crown size={10} /> Admin
											</span>
										)}
									</div>
									<p className='truncate text-xs text-gray-500'>{m.online ? 'Online' : m.about || ''}</p>
								</div>
								{isAdmin && m._id !== me && (
									<div className='flex items-center gap-1'>
										<button
											type='button'
											disabled={busy}
											title={memberIsAdmin ? 'Dismiss as admin' : 'Make admin'}
											onClick={() => toggleAdmin(m._id, !memberIsAdmin)}
											className='rounded-lg p-1.5 text-gray-500 hover:bg-purple-50 hover:text-[#641368]'
										>
											<Shield size={14} />
										</button>
										<button
											type='button'
											disabled={busy}
											title='Remove member'
											onClick={() => removeMember(m._id)}
											className='rounded-lg p-1.5 text-gray-500 hover:bg-red-50 hover:text-red-600'
										>
											<UserMinus size={14} />
										</button>
									</div>
								)}
							</li>
						);
					})}
				</ul>

				<div className='flex justify-between border-t pt-3'>
					<Button type='button' variant='ghost' disabled={busy} onClick={() => removeMember(me)} className='text-red-600 hover:bg-red-50 hover:text-red-700'>
						Leave group
					</Button>
					<Button type='button' variant='ghost' onClick={onClose}>
						Close
					</Button>
				</div>
			</DialogContent>
		</Dialog>
	);
};

