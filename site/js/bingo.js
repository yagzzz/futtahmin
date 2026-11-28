/* Football Bingo: a generated card with a verifiable winning route. */
(function () {
  'use strict';
  const A = FZArcade;
  const C = FZArcadeCategories;
  const lines = [[0, 1, 2, 3], [4, 5, 6, 7], [8, 9, 10, 11], [12, 13, 14, 15], [0, 4, 8, 12], [1, 5, 9, 13], [2, 6, 10, 14], [3, 7, 11, 15], [0, 5, 10, 15], [3, 6, 9, 12]];
  let board;
  let player;
  let deck;
  let marks;
  let cursor;
  let passes;
  let settle;
  let finished;

  const complete = () => lines.some(line => line.every(index => marks.has(index)));
  function next() {
    player = deck[cursor % deck.length];
    cursor += 1;
    A.$('bingoPlayer').textContent = A.playerLine(player);
    A.$('bingoDetail').textContent = `${A.positionGroup(player)} · ${player.league} · ${Number.isFinite(player.age) ? `${player.age} yaş` : 'yaş doğrulanmadı'}`;
  }
  function render() {
    const grid = A.$('bingoGrid');
    grid.replaceChildren();
    board.cells.forEach((cell, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'player-tile' + (marks.has(index) ? ' marked' : '');
      button.disabled = marks.has(index) || finished;
      button.innerHTML = `${A.esc(cell.label)}<small>${marks.has(index) ? 'İşaretlendi' : 'Bu oyuncuyla eşleştir'}</small>`;
      button.addEventListener('click', () => mark(index));
      grid.append(button);
    });
    A.$('bingoPass').disabled = finished || passes >= 2;
    A.setStatus('bingoStatus', `İşaret: ${marks.size}/16 · Güvenli pas: ${passes}/2 · Çözüm yolu doğrulandı`);
  }
  async function mark(index) {
    if (finished || marks.has(index)) return;
    const cell = board.cells[index];
    if (C.matches(cell, player)) {
      marks.add(index);
      A.setStatus('bingoStatus', `Doğru: ${cell.label}.`, 'success');
      if (complete()) {
        finished = true;
        const result = await settle('win', Math.max(1, cursor - passes));
        A.finishPanel('bingoResult', 'Bingo!', `Bir satırı ${cursor} turda tamamladın.${result?.score ? ` Sunucu puanı: ${result.score}.` : ''}`, start);
      }
    } else {
      A.setStatus('bingoStatus', `${cell.label} bu oyuncuya uymuyor; yeni oyuncuya geçildi.`, 'error');
    }
    if (!finished) next();
    render();
  }
  function pass() {
    if (finished || passes >= 2) return;
    passes += 1;
    next();
    render();
  }
  async function start() {
    finished = false; marks = new Set(); passes = 0; cursor = 0;
    A.$('bingoResult').hidden = true;
    try {
      settle = await A.openRound('bingo');
      board = C.bingoBoard();
      if (!C.assertSolvable('bingo', board)) throw Error('Bingo kartının çözüm doğrulaması yapılamadı.');
      deck = board.solutionDeck;
      next(); render();
    } catch (error) {
      A.setStatus('bingoStatus', error.message, 'error');
    }
  }
  A.ready.then(() => { A.$('bingoPass').addEventListener('click', pass); start(); });
})();
