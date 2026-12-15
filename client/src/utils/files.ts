export type FileKind = 'image' | 'video' | 'audio' | 'file';

export const fileKindOf = (file: { type?: string }): FileKind =>
	file.type?.startsWith('image/') ? 'image' : file.type?.startsWith('video/') ? 'video' : file.type?.startsWith('audio/') ? 'audio' : 'file';

/** What kind of file an attachment is: image / video / audio / document / file */
export const fileFormat = (url = '', kind?: string) => {
	if (kind === 'image' || kind === 'video' || kind === 'audio') return kind;
	const fileExt = (url.split('?')[0].split('.').pop() || '').toLowerCase();
	if (['mp4', 'mov', 'm4v', 'ogv', 'mkv', '3gp', 'avi'].includes(fileExt)) return 'video';
	// voice notes are WebM (Chrome) or ogg/m4a
	if (['webm', 'weba', 'mp3', 'wav', 'ogg', 'oga', 'opus', 'm4a', 'aac'].includes(fileExt)) return 'audio';
	if (['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'heic'].includes(fileExt)) return 'image';
	if (fileExt === 'pdf') return 'document';
	return 'file';
};
