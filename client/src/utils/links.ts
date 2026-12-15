const URL_PATTERN = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])|(www\.[^\s<]+[^\s<.,;:!?)\]'"])/gi;

/** Splits message text into plain text and links, so the links can be shown as links */
export const splitLinks = (text = ''): { text: string; href?: string }[] => {
	const parts: { text: string; href?: string }[] = [];
	let last = 0;
	for (const match of text.matchAll(URL_PATTERN)) {
		const index = match.index ?? 0;
		if (index > last) parts.push({ text: text.slice(last, index) });
		const raw = match[0];
		parts.push({ text: raw, href: raw.startsWith('http') ? raw : `https://${raw}` });
		last = index + raw.length;
	}
	if (last < text.length) parts.push({ text: text.slice(last) });
	return parts;
};
