/**
 * Per-user sliding-window rate limiter + duplicate-spam guard for Socket.IO events (D4).
 * Tracks timestamps per (userId, event) in memory so a script flooding 1000 events/sec
 * is stopped with a clear ack without affecting other users.
 */
const DEFAULT_RULES = {
	newMessage: { windowMs: 10_000, max: 30, burstWindowMs: 1_000, burstMax: 15, duplicateWindowMs: 5_000, duplicateMax: 8 },
	message_reaction: { windowMs: 10_000, max: 30 },
	message_edit: { windowMs: 10_000, max: 20 },
	message_delete: { windowMs: 10_000, max: 20 },
	typing: { windowMs: 10_000, max: 20 },
	stopTyping: { windowMs: 10_000, max: 20 },
};

const createSocketRateLimiter = (overrides = {}) => {
	const rules = { ...DEFAULT_RULES, ...overrides };
	const buckets = new Map();
	const recentTexts = new Map();

	const check = (userId, event, content = null) => {
		const rule = rules[event];
		if (!rule) return { allowed: true };

		const now = Date.now();
		const key = `${userId}:${event}`;
		const stamps = (buckets.get(key) || []).filter((t) => now - t < rule.windowMs);

		if (stamps.length >= rule.max) {
			buckets.set(key, stamps);
			return { allowed: false, error: 'Rate limit exceeded: please slow down' };
		}

		if (rule.burstMax && rule.burstWindowMs) {
			const burstCount = stamps.filter((t) => now - t < rule.burstWindowMs).length;
			if (burstCount >= rule.burstMax) {
				buckets.set(key, stamps);
				return { allowed: false, error: 'Too many requests in a short burst' };
			}
		}

		if (content && rule.duplicateMax && rule.duplicateWindowMs) {
			const spamKey = `${userId}:${content}`;
			const dupes = (recentTexts.get(spamKey) || []).filter((t) => now - t < rule.duplicateWindowMs);
			if (dupes.length >= rule.duplicateMax) {
				recentTexts.set(spamKey, dupes);
				return { allowed: false, error: 'Spam detected: repeated identical messages' };
			}
			dupes.push(now);
			recentTexts.set(spamKey, dupes);
		}

		stamps.push(now);
		buckets.set(key, stamps);
		return { allowed: true };
	};

	const prune = () => {
		const now = Date.now();
		for (const [k, stamps] of buckets) {
			const kept = stamps.filter((t) => now - t < 15_000);
			if (kept.length) buckets.set(k, kept);
			else buckets.delete(k);
		}
		for (const [k, stamps] of recentTexts) {
			const kept = stamps.filter((t) => now - t < 10_000);
			if (kept.length) recentTexts.set(k, kept);
			else recentTexts.delete(k);
		}
	};

	return { check, prune };
};

module.exports = { createSocketRateLimiter, DEFAULT_RULES };

