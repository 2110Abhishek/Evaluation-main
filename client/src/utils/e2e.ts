import type { Message, ReplyPreview } from '~/types';

/**
 * End-to-end encryption (D3) using browser Web Crypto API:
 *  - Identity keys: ECDH on P-256 generated locally per user, stored in localStorage.
 *  - Only the public JWK is uploaded to the server (`user.publicKey`).
 *  - Shared AES-GCM-256 key is derived per conversation from (myPrivateKey, peerPublicKey).
 *  - Message text is encrypted before leaving the browser; server stores base64 ciphertext + IV.
 */
const STORAGE_PREFIX = 'vedaz-e2e-keys:';
const PREF_PREFIX = 'vedaz-e2e-enabled:';

interface StoredKeyPair {
	publicJwk: JsonWebKey;
	privateJwk: JsonWebKey;
}

const hasSubtle = () => typeof window !== 'undefined' && !!window.crypto?.subtle;

const toBase64 = (buf: ArrayBuffer | Uint8Array) => {
	const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
	let str = '';
	for (let i = 0; i < bytes.length; i++) str += String.fromCharCode(bytes[i]!);
	return btoa(str);
};

const fromBase64 = (b64: string) => {
	const bin = atob(b64);
	const bytes = new Uint8Array(bin.length);
	for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
	return bytes;
};

export const loadStoredKeyPair = (userId: string): StoredKeyPair | null => {
	try {
		const raw = localStorage.getItem(`${STORAGE_PREFIX}${userId}`);
		return raw ? (JSON.parse(raw) as StoredKeyPair) : null;
	} catch {
		return null;
	}
};

export const isChatE2EEnabled = (chatId: string) => localStorage.getItem(`${PREF_PREFIX}${chatId}`) === '1';

export const setChatE2EEnabled = (chatId: string, enabled: boolean) => {
	if (enabled) localStorage.setItem(`${PREF_PREFIX}${chatId}`, '1');
	else localStorage.removeItem(`${PREF_PREFIX}${chatId}`);
};

export const generateAndStoreKeyPair = async (userId: string): Promise<string | null> => {
	if (!hasSubtle()) return null;
	const pair = await window.crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveKey']);
	const publicJwk = await window.crypto.subtle.exportKey('jwk', pair.publicKey);
	const privateJwk = await window.crypto.subtle.exportKey('jwk', pair.privateKey);
	localStorage.setItem(`${STORAGE_PREFIX}${userId}`, JSON.stringify({ publicJwk, privateJwk }));
	return JSON.stringify(publicJwk);
};

export const getPublicKeyString = (userId: string) => {
	const stored = loadStoredKeyPair(userId);
	return stored ? JSON.stringify(stored.publicJwk) : '';
};

export const hasKeyMismatch = (userId: string, serverPublicKey?: string) => {
	const stored = loadStoredKeyPair(userId);
	if (!serverPublicKey) return false;
	if (!stored) return true; // server has a key, local browser lost private key
	try {
		const a = JSON.parse(serverPublicKey);
		return a.x !== stored.publicJwk.x || a.y !== stored.publicJwk.y;
	} catch {
		return true;
	}
};

export const keyFingerprint = (publicKeyJson?: string) => {
	if (!publicKeyJson) return 'Not set';
	try {
		const jwk = JSON.parse(publicKeyJson);
		return `${String(jwk.x || '').slice(0, 6)}…${String(jwk.y || '').slice(0, 6)}`;
	} catch {
		return 'Invalid key';
	}
};

const deriveAesKey = async (myPrivateJwk: JsonWebKey, peerPublicJson: string) => {
	const privateKey = await window.crypto.subtle.importKey('jwk', myPrivateJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveKey']);
	const peerPublicJwk = JSON.parse(peerPublicJson) as JsonWebKey;
	const publicKey = await window.crypto.subtle.importKey('jwk', peerPublicJwk, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
	return window.crypto.subtle.deriveKey({ name: 'ECDH', public: publicKey }, privateKey, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
};

export const encryptText = async (
	myUserId: string,
	peerPublicKey: string,
	plaintext: string
): Promise<{ content: string; encryptionIv: string; senderPublicKey: string } | null> => {
	if (!hasSubtle() || !peerPublicKey) return null;
	const stored = loadStoredKeyPair(myUserId);
	if (!stored) return null;
	const aesKey = await deriveAesKey(stored.privateJwk, peerPublicKey);
	const iv = window.crypto.getRandomValues(new Uint8Array(12));
	const encoded = new TextEncoder().encode(plaintext);
	const cipher = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);
	return {
		content: toBase64(cipher),
		encryptionIv: toBase64(iv),
		senderPublicKey: JSON.stringify(stored.publicJwk),
	};
};

export const decryptText = async (
	myUserId: string,
	ciphertext: string,
	ivB64: string,
	peerOrSenderPublicKey: string
): Promise<string | null> => {
	if (!hasSubtle() || !ciphertext || !ivB64 || !peerOrSenderPublicKey) return null;
	const stored = loadStoredKeyPair(myUserId);
	if (!stored) return null;
	try {
		const aesKey = await deriveAesKey(stored.privateJwk, peerOrSenderPublicKey);
		const plain = await window.crypto.subtle.decrypt(
			{ name: 'AES-GCM', iv: fromBase64(ivB64) },
			aesKey,
			fromBase64(ciphertext)
		);
		return new TextDecoder().decode(plain);
	} catch {
		return null;
	}
};

export const decryptMessageDto = async (
	msg: Message,
	myUserId: string,
	partnerPublicKey?: string
): Promise<Message> => {
	let next = msg;
	if (msg.encrypted && msg.content && msg.encryptionIv) {
		const keyForDecrypt = msg.sender === myUserId ? partnerPublicKey || '' : msg.senderPublicKey || partnerPublicKey || '';
		const plain = await decryptText(myUserId, msg.content, msg.encryptionIv, keyForDecrypt);
		if (plain !== null) {
			next = { ...next, content: plain, decryptionError: false };
		} else {
			next = { ...next, content: '🔒 Unable to decrypt (key changed or missing on this device)', decryptionError: true };
		}
	}
	if (next.replyTo && next.replyTo.encrypted && next.replyTo.content && next.replyTo.encryptionIv) {
		const keyForReply =
			next.replyTo.sender === myUserId ? partnerPublicKey || '' : next.replyTo.senderPublicKey || partnerPublicKey || '';
		const plainReply = await decryptText(myUserId, next.replyTo.content, next.replyTo.encryptionIv, keyForReply);
		const reply: ReplyPreview = {
			...next.replyTo,
			content: plainReply !== null ? plainReply : '🔒 Encrypted message',
		};
		next = { ...next, replyTo: reply };
	}
	return next;
};

