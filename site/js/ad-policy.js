/* Configuration is data, never markup or executable code. */
(function (root) {
	'use strict';
	function safeUrl(value) {
		if (typeof value !== 'string' || !value || value.length > 2048 || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return null;
		try {
			const url = new URL(value);
			return url.protocol === 'https:' && url.hostname && !url.username && !url.password ? url.href : null;
		} catch (_) { return null; }
	}
	function text(value, max, required = false) {
		if (value === undefined && !required) return '';
		if (typeof value !== 'string' || value.length > max || (required && !value.trim())) return null;
		return value.trim();
	}
	function placement(ads, page, type) {
		const prefix = page === 'account.html' ? 'profile' : ['draft.html', 'duello.html', 'tahmin.html'].includes(page) ? 'game' : null;
		if (!prefix || !['banner', 'video', 'native'].includes(type) || !ads || ads.enabled !== true) return null;
		const item = ads.placements && ads.placements[prefix + '_' + type];
		if (!item || item.enabled !== true || item.type !== type) return null;
		const title = text(item.title, 120, true);
		const body = text(item.body, 500);
		const href = safeUrl(item.href);
		if (!title || body === null || !href) return null;
		const result = { type, title, body, href };
		if (type === 'banner') { result.imageUrl = safeUrl(item.imageUrl); if (!result.imageUrl) return null; }
		if (type === 'video') { result.videoUrl = safeUrl(item.videoUrl); if (!result.videoUrl) return null; }
		return Object.freeze(result);
	}
	function adsense(ads, page) {
		if (!ads || ads.enabled !== true || ads.provider !== 'adsense' || typeof ads.publisherId !== 'string' || !/^ca-pub-\d{16}$/.test(ads.publisherId) || !ads.slots || typeof ads.slots !== 'object') return null;
		const scope = ['draft.html', 'duello.html', 'tahmin.html', 'gunluk-tahmin.html', 'connections.html', 'bingo.html', 'heatmap.html', 'tikitoe.html', 'pack11.html'].includes(page) ? ['game_left', 'game_right', 'game_middle', 'game_end'] : [];
		const slots = scope.map(name => ({ name, ...ads.slots[name] })).filter(item => item.enabled === true && typeof item.slot === 'string' && /^\d{1,20}$/.test(item.slot));
		return slots.length ? Object.freeze({ publisherId: ads.publisherId, slots: Object.freeze(slots) }) : null;
	}
	const policy = Object.freeze({ safeUrl, placement, adsense });
	if (typeof module !== 'undefined' && module.exports) module.exports = policy;
	else root.FZAdPolicy = policy;
})(typeof window !== 'undefined' ? window : globalThis);
