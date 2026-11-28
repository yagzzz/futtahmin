/* Metadata stays in HTML. This compatibility entry only loads local shared UI. */
(function () {
	'use strict';
	if (location.pathname.split('/').pop().startsWith('admin') || window.FZSharedLoading) return;
	window.FZSharedLoading = true;
	if (!document.querySelector('link[href*="css/ui.css"]')) {
		const css = document.createElement('link');
		css.rel = 'stylesheet';
		css.href = new URL('css/ui.css', document.baseURI).href;
		document.head.append(css);
	}
	const sharedUi = () => {
		for (const source of ['js/locale.js', 'js/ui.js']) {
			const script = document.createElement('script');
			script.src = new URL(source, document.baseURI).href;
			document.head.append(script);
		}
	};
	const policy = document.createElement('script');
	policy.src = new URL('js/ad-policy.js', document.baseURI).href;
	policy.onload = sharedUi;
	policy.onerror = sharedUi; // Chrome remains usable if ads cannot initialize.
	document.head.append(policy);
})();