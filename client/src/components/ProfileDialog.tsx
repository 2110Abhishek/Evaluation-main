import { Camera, KeyRound, Loader2, ShieldAlert, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '~/components/ui/button';
import { Dialog, DialogContent, DialogTitle } from '~/components/ui/dialog';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { useAuth } from '~/context/AuthContext';
import { api, errorMessage, fileUrl } from '~/lib/api';
import { keyFingerprint } from '~/utils/e2e';

const personPic = '/assets/person.jpg';

/** Edit own name, about, and avatar (A5) + inspect/reset E2E encryption keys (D3) */
export const ProfileDialog = ({ onClose }: { onClose: () => void }) => {
	const { user, updateUser, e2eKeyLost, resetE2EKeys } = useAuth();
	const [name, setName] = useState(user?.name || '');
	const [about, setAbout] = useState(user?.about || '');
	const [avatarFile, setAvatarFile] = useState<File | null>(null);
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [removeAvatar, setRemoveAvatar] = useState(false);
	const [saving, setSaving] = useState(false);
	const [resettingKey, setResettingKey] = useState(false);
	const fileRef = useRef<HTMLInputElement>(null);

	useEffect(
		() => () => {
			if (previewUrl) URL.revokeObjectURL(previewUrl);
		},
		[previewUrl]
	);

	const handlePickAvatar = (e: React.ChangeEvent<HTMLInputElement>) => {
		const f = e.target.files?.[0];
		e.target.value = '';
		if (!f) return;
		if (!f.type.startsWith('image/') || f.type === 'image/svg+xml') {
			return toast.error('Please pick a PNG, JPG, GIF, or WebP image');
		}
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		setAvatarFile(f);
		setPreviewUrl(URL.createObjectURL(f));
		setRemoveAvatar(false);
	};

	const save = async (e: React.FormEvent) => {
		e.preventDefault();
		if (!name.trim()) return toast.error('Name cannot be empty');
		setSaving(true);
		try {
			const form = new FormData();
			form.append('name', name.trim());
			form.append('about', about.trim());
			if (avatarFile) form.append('avatar', avatarFile);
			else if (removeAvatar) form.append('removeAvatar', 'true');
			const { data } = await api.patch('/users/me', form);
			updateUser(data.user);
			toast.success('Profile updated');
			onClose();
		} catch (err) {
			toast.error(errorMessage(err, 'Could not update profile'));
		} finally {
			setSaving(false);
		}
	};

	const handleResetKey = async () => {
		setResettingKey(true);
		try {
			await resetE2EKeys();
			toast.success('New E2E encryption keys generated and published');
		} catch (err) {
			toast.error(errorMessage(err, 'Could not regenerate keys'));
		} finally {
			setResettingKey(false);
		}
	};

	const currentAvatar = previewUrl || (!removeAvatar && user?.avatarUrl ? fileUrl(user.avatarUrl) : personPic);

	return (
		<Dialog open onOpenChange={(o) => !o && onClose()}>
			<DialogContent className='max-h-[90dvh] overflow-y-auto rounded-2xl border-purple-100 sm:max-w-md'>
				<DialogTitle className='text-xl font-bold text-[#641368]'>Your profile</DialogTitle>
				<form onSubmit={save} className='mt-2 space-y-4'>
					<div className='flex flex-col items-center gap-2'>
						<div className='relative'>
							<img
								src={currentAvatar}
								alt={user?.name || 'Profile'}
								onError={(e) => {
									e.currentTarget.src = personPic;
								}}
								className='h-24 w-24 rounded-full border-2 border-purple-200 object-cover'
							/>
							<button
								type='button'
								onClick={() => fileRef.current?.click()}
								aria-label='Change avatar'
								className='absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full bg-[#641368] text-white shadow hover:bg-[#7a1a7e]'
							>
								<Camera size={15} />
							</button>
						</div>
						<input ref={fileRef} type='file' accept='image/png,image/jpeg,image/gif,image/webp' className='hidden' onChange={handlePickAvatar} />
						{(user?.avatarUrl || previewUrl) && !removeAvatar && (
							<button
								type='button'
								onClick={() => {
									setAvatarFile(null);
									setPreviewUrl(null);
									setRemoveAvatar(true);
								}}
								className='inline-flex items-center gap-1 text-xs text-gray-500 hover:text-red-600'
							>
								<Trash2 size={12} /> Remove photo
							</button>
						)}
					</div>

					<div className='space-y-1.5'>
						<Label htmlFor='profile-name'>Display name</Label>
						<Input id='profile-name' value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
					</div>

					<div className='space-y-1.5'>
						<Label htmlFor='profile-about'>About</Label>
						<Input id='profile-about' value={about} maxLength={140} onChange={(e) => setAbout(e.target.value)} />
					</div>

					<div className='rounded-xl border border-purple-100 bg-purple-50/50 p-3 text-xs'>
						<div className='flex items-center justify-between gap-2'>
							<span className='flex items-center gap-1.5 font-semibold text-[#641368]'>
								{e2eKeyLost ? <ShieldAlert size={15} className='text-amber-600' /> : <KeyRound size={15} />}
								E2E Encryption Key
							</span>
							<span className='font-mono text-[11px] text-gray-600'>{keyFingerprint(user?.publicKey)}</span>
						</div>
						{e2eKeyLost ? (
							<p className='mt-1.5 text-amber-800'>
								Your private key is missing on this browser (or changed elsewhere). Older encrypted messages cannot be decrypted here. Reset keys to resume encrypted chats.
							</p>
						) : (
							<p className='mt-1.5 text-gray-600'>ECDH P-256 private key is kept only in this browser.</p>
						)}
						<Button type='button' variant='outline' size='sm' onClick={handleResetKey} disabled={resettingKey} className='mt-2 h-7 text-xs'>
							{resettingKey && <Loader2 className='mr-1.5 h-3 w-3 animate-spin' />}
							{e2eKeyLost ? 'Reset & generate new keys' : 'Rotate encryption keys'}
						</Button>
					</div>

					<div className='flex justify-end gap-2 pt-2'>
						<Button type='button' variant='ghost' onClick={onClose}>
							Cancel
						</Button>
						<Button type='submit' disabled={saving} className='bg-[#641368] text-white hover:bg-[#7a1a7e]'>
							{saving && <Loader2 className='mr-2 h-4 w-4 animate-spin' />}
							Save changes
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
};

