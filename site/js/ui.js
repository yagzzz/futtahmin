/* Shared chrome and opt-in sponsor cards; no storage, trackers or ad scripts. */
(function () {
	'use strict';
	const page = location.pathname.split('/').pop() || 'index.html';
	if (page.startsWith('admin') || window.FZUI) return;
	const state = window.FZUI = { ready: null, consent: 'unset' };
	function el(tag, cls, text) {
		const node = document.createElement(tag);
		if (cls) node.className = cls;
		if (text) node.textContent = text;
		return node;
	}
	function link(href, label) { const a = el('a', '', label); a.href = href; return a; }
	function canShowSideRail() { return !window.matchMedia || window.matchMedia('(min-width: 1440px)').matches; }
	function loadAdsense(publisherId) {
		if (!/^ca-pub-\d{16}$/.test(publisherId) || window.adsbygoogle || [...document.querySelectorAll('script')].some(node => node.id === 'fz-adsense-loader')) return;
		const script = document.createElement('script');
		script.async = true;
		script.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(publisherId);
		script.crossOrigin = 'anonymous';
		script.id = 'fz-adsense-loader';
		document.head.append(script);
	}
	function footer() {
		let result = document.querySelector('.club-footer');
		if (result) return result;
		result = el('footer', 'club-footer');
		const top = el('div', 'footer-top');
		const brand = el('div');
		const wordmark = link('index.html', 'FUT TAHMİN');
		wordmark.className = 'footer-wordmark';
		wordmark.append(el('span', '', 'FUTBOL BİLGİ KULÜBÜ'));
		brand.append(wordmark, el('p', '', 'Tribünde konuştuğun futbol, burada oyuna dönüşür.'));
		top.append(brand);
		for (const [title, links] of [
			['OYUN SALONU', [['tahmin.html', 'Oyuncu Tahmini'], ['duello.html', 'Düello'], ['draft.html', 'Menajer Ligi']]],
			['KULÜP NOTLARI', [['index.html#rehberler', 'Oyun rehberleri'], ['account.html', 'Hesabım'], ['privacy.html', 'Gizlilik ve veriler'], ['terms.html', 'Kullanım koşulları'], ['contact.html', 'İletişim']]]
		]) {
			const nav = el('nav');
			nav.setAttribute('aria-label', 'Altbilgi ' + title);
			nav.append(el('h2', '', title));
			for (const [href, label] of links) nav.append(link(href, label));
			top.append(nav);
		}
		const bottom = el('div', 'footer-bottom');
		bottom.append(el('p', '', 'Bağımsız futbol oyunları. Kulüp veya liglerle resmî bağlantı yoktur.'), el('p', '', 'Veriler oyun amaçlıdır; güncel veya kesin olmayabilir.'));
		result.append(top, bottom);
		document.body.append(result);
		return result;
	}
	function feedbackButton() {
		// One fixed placement across every visitor-facing surface. Avoid the
		// feedback form itself and the separately protected admin area.
		if (page === 'feedback.html' || page.startsWith('admin') || document.querySelector('.feedback-fab')) return;
		const button = link('feedback.html?from=' + encodeURIComponent(page), 'Geri bildirim');
		button.className = 'feedback-fab'; button.setAttribute('aria-label', 'Bu oyun hakkında geri bildirim gönder');
		document.body.append(button);
	}

	async function boot() {
		const foot = footer();
		feedbackButton();
		if (!['draft.html', 'duello.html', 'tahmin.html', 'gunluk-tahmin.html', 'connections.html', 'bingo.html', 'heatmap.html', 'tikitoe.html', 'pack11.html'].includes(page) || !window.FZAdPolicy) return;
		try {
			const response = await fetch('/api/public/config', { credentials: 'same-origin', cache: 'no-store', redirect: 'error' });
			if (!response.ok) return;
			const data = await response.json();
			const ads = data && data.ads;
			const adsense = window.FZAdPolicy.adsense?.(ads, page);
			if (!adsense) return;
			const region = el('section', 'ad-preferences');
			region.setAttribute('aria-label', 'İsteğe bağlı reklamlar');
			foot.before(region);
			const slots = [];
			let gameLayout = null;
			const getGameLayout = () => {
				if (gameLayout) return gameLayout;
				const main = document.querySelector('main');
				if (!main) return null;
				gameLayout = el('div', 'game-ad-layout');
				main.before(gameLayout);
				gameLayout.append(main);
				return gameLayout;
			};
			const insert = (node, name) => {
				const main = document.querySelector('main');
				if ((name === 'game_left' || name === 'game_right') && main && canShowSideRail()) {
					const side = name === 'game_left' ? 'side-left' : 'side-right';
					const rail = el('aside', 'ad-rail ' + side); rail.setAttribute('aria-label', 'Google reklamı'); rail.append(node);
					const layout = getGameLayout();
					if (layout) { name === 'game_left' ? layout.prepend(rail) : layout.append(rail); }
					return;
				}
				if (name === 'game_end') {
					const editorial = document.querySelector('.game-editorial');
					if (editorial) { editorial.before(node); return; }
				}
				if (name === 'game_middle') {
					const editorial = document.querySelector('.game-editorial');
					if (editorial) { editorial.after(node); return; }
				}
				if (name !== 'game_left' && name !== 'game_right') foot.before(node);
			};
			function clearMedia() {
				for (const slot of slots.splice(0)) {
					for (const video of slot.querySelectorAll('video')) { video.pause(); video.removeAttribute('src'); video.load(); }
					slot.remove();
				}
			}
			function button(label, action) {
				const result = el('button', 'btn-secondary', label);
				result.type = 'button';
				result.addEventListener('click', action);
				return result;
			}
			function prompt() {
				region.replaceChildren(
					el('h2', '', 'İsteğe bağlı Google reklamları'),
					el('p', '', 'Google AdSense yükleyicisi ve reklam birimleri yalnızca izin verdiğinde eklenir. Google çerez ve teknik bağlantı bilgisi kullanabilir. Seçimin yalnızca bu sayfa açıkken geçerlidir; oyuna devam etmek için reklam kabul etmen gerekmez.'),
					button('Google reklamlarına izin ver', accept),
					button('Reklamsız devam et', decline),
					link('privacy.html#reklamlar', 'Gizlilik ayrıntıları')
				);
			}
			function decline() {
				state.consent = 'denied';
				clearMedia();
				region.replaceChildren(button('Reklam tercihini değiştir', prompt));
			}
			function accept() {
				state.consent = 'granted';
				clearMedia();
				loadAdsense(adsense.publisherId);
				region.replaceChildren(button('İzni geri al ve reklamları gizle', decline));
				for (const item of adsense.slots) {
					// Vertical units are a desktop-only peripheral placement. Do not
					// create hidden mobile slots or put an ad near touch controls.
					if ((item.name === 'game_left' || item.name === 'game_right') && !canShowSideRail()) continue;
					const slot = el('aside', 'ad-slot adsense-slot');
					slot.dataset.adSlot = item.name;
					slot.setAttribute('aria-label', 'Google reklamı');
					slot.append(el('div', 'ad-label', 'Reklam'));
					const unit = el('ins', 'adsbygoogle');
					unit.setAttribute('style', 'display:block'); unit.dataset.adClient = adsense.publisherId; unit.dataset.adSlot = item.slot;
					if (item.name === 'game_middle') {
						unit.dataset.adFormat = 'autorelaxed';
					} else {
						unit.dataset.adFormat = 'auto'; unit.dataset.fullWidthResponsive = 'true';
					}
					slot.append(unit); slots.push(slot); insert(slot, item.name);
					try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (_) { slot.remove(); }
				}
			}
			prompt();
		} catch (_) { /* Missing/offline/invalid configuration stays collapsed. */ }
	}
	const ready = document.readyState === 'loading'
		? new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
		: Promise.resolve();
	state.ready = ready.then(boot);
})();