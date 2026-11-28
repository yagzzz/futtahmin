/* Football Heatmap: generated, independently winnable category topology. */
(function () {
	'use strict';
	const A = FZArcade;
	const C = FZArcadeCategories;
	let board, current, selected, claimed, turns, combo, bestCombo, settle, finished;

	function neighbors(index) {
		return [index - 1, index + 1, index - 4, index + 4]
			.filter(next => next >= 0 && next < board.length && Math.abs((next % 4) - (index % 4)) + Math.abs(Math.floor(next / 4) - Math.floor(index / 4)) === 1);
	}
	function choosePlayer() {
		const remaining = board.filter((_, index) => !claimed.has(index));
		const candidate = C.shuffle(C.activePool().filter(player => remaining.some(cell => C.matches(cell, player))))[0];
		if (!candidate) throw Error('Açık alanlar için doğrulanabilir oyuncu bulunamadı.');
		return candidate;
	}
	function render() {
		const grid = A.$('heatmapGrid'); grid.replaceChildren();
		board.forEach((cell, index) => {
			const hit = claimed.has(index), match = current && C.matches(cell, current);
			const wrapper = document.createElement('div');
			wrapper.className = `heat-cell ${hit ? 'heat-hot' : match ? 'heat-warm' : 'heat-cool'}`;
			const button = document.createElement('button');
			button.type = 'button'; button.disabled = hit || finished; button.className = selected === index ? 'selected' : '';
			button.textContent = hit ? `✓ ${cell.label}` : cell.label;
			button.addEventListener('click', () => { selected = index; render(); });
			const note = document.createElement('small');
			note.textContent = hit ? 'Bu alan açıldı.' : match ? 'Bu oyuncu bu kategoriye uyuyor.' : 'Oyuncuyu dikkatle incele.';
			wrapper.append(button, note); grid.append(wrapper);
		});
		A.$('heatmapPlayer').textContent = current ? A.playerLine(current) : '—';
		A.$('heatmapSubmit').disabled = selected == null || finished;
		A.setStatus('heatmapStatus', `Açılan alan: ${claimed.size}/12 · Hamle: ${turns} · Seri: ${combo} · En iyi kombo: ${bestCombo}`);
	}
	async function finish() {
		finished = true;
		const result = await settle('win', turns);
		A.finishPanel('heatmapResult', 'Harita tamamlandı', `${turns} hamlede tüm alanları açtın. En iyi kombon ${bestCombo} alandı.${result?.score ? ` Sunucu puanı: ${result.score}.` : ''}`, start);
		render();
	}
	async function play() {
		if (selected == null || finished) return;
		turns += 1;
		const start = selected; selected = null;
		if (!C.matches(board[start], current)) {
			combo = 0;
			A.setStatus('heatmapStatus', 'Bu oyuncu seçilen kategoriye uymuyor; seri sıfırlandı.', 'error');
		} else {
			const gain = [start, ...neighbors(start).filter(index => !claimed.has(index) && C.matches(board[index], current))];
			gain.forEach(index => claimed.add(index));
			combo = gain.length; bestCombo = Math.max(bestCombo, combo);
			A.setStatus('heatmapStatus', `${gain.length} alan açıldı; komşu eşleşmeler komboya eklendi.`, 'success');
		}
		if (claimed.size === board.length) { await finish(); return; }
		current = choosePlayer(); render();
	}
	async function start() {
		finished = false; claimed = new Set(); selected = null; turns = 0; combo = 0; bestCombo = 0;
		A.$('heatmapResult').hidden = true;
		try {
			settle = await A.openRound('heatmap'); board = C.heatmapBoard();
			if (!C.assertSolvable('heatmap', board)) throw Error('Harita çözüm doğrulamasını geçemedi.');
			current = choosePlayer(); render();
		} catch (error) { A.setStatus('heatmapStatus', error.message, 'error'); }
	}
	A.ready.then(() => { A.$('heatmapSubmit').addEventListener('click', play); start(); });
})();
