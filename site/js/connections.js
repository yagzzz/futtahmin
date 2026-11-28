/* Football Connections: four provenance-backed, non-overlapping groups. */
(function () {
  'use strict';
  const A = FZArcade;
  const C = FZArcadeCategories;
  const MAX_MISTAKES = 4;
  let puzzle;
  let selected = new Set();
  let attempts = 0;
  let mistakes = 0;
  let settle = null;
  let finished = false;

  function installControls() {
    const toolbar = document.querySelector('.arcade-toolbar');
    if (!toolbar || document.getElementById('connectionsHint')) return;
    const hint = document.createElement('button');
    hint.id = 'connectionsHint'; hint.type = 'button'; hint.className = 'btn-secondary'; hint.textContent = 'İpucu';
    hint.addEventListener('click', showHint);
    const shuffle = document.createElement('button');
    shuffle.id = 'connectionsShuffle'; shuffle.type = 'button'; shuffle.className = 'btn-secondary'; shuffle.textContent = 'Kartları karıştır';
    shuffle.addEventListener('click', () => { if (!finished) { puzzle.cards = C.shuffle(puzzle.cards); render(); } });
    toolbar.append(hint, shuffle);
  }

  function createPuzzle() {
    const board = C.connectionsBoard();
    if (!C.assertSolvable('connections', board)) throw Error('Bulmacanın çözüm doğrulaması yapılamadı.');
    return board;
  }

  function showHint() {
    if (finished || !puzzle) return;
    const group = puzzle.groups.find(item => !item.solved);
    const player = group?.players.find(item => !selected.has(item.id));
    if (group && player) A.setStatus('connectionsStatus', `İpucu: ${player.name}, “${group.label}” grubunda.`, 'info');
  }

  function render() {
    const solved = A.$('connectionsSolved');
    solved.replaceChildren();
    for (const group of puzzle.groups.filter(group => group.solved)) {
      const node = document.createElement('div');
      node.className = 'solved-group';
      node.innerHTML = `<strong>${A.esc(group.label)}</strong><span>${group.players.map(player => A.esc(player.name)).join(' · ')}</span>`;
      solved.append(node);
    }
    const grid = A.$('connectionsGrid');
    grid.replaceChildren();
    for (const player of puzzle.cards) {
      const group = puzzle.groups.find(item => item.players.includes(player));
      if (group.solved) continue;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'player-tile' + (selected.has(player.id) ? ' selected' : '');
      button.innerHTML = `${A.esc(player.name)}<small>${A.esc(player.club)} · ${A.esc(A.positionGroup(player))}</small>`;
      button.addEventListener('click', () => toggle(player.id));
      grid.append(button);
    }
    A.$('connectionsSubmit').disabled = selected.size !== 4 || finished;
    const solvedCount = puzzle.groups.filter(group => group.solved).length;
    A.setStatus('connectionsStatus', `${solvedCount}/4 grup bulundu · ${attempts} deneme · ${Math.max(0, MAX_MISTAKES - mistakes)} hata hakkı`);
  }

  function toggle(id) {
    if (finished) return;
    if (selected.has(id)) selected.delete(id);
    else if (selected.size < 4) selected.add(id);
    render();
  }

  async function finish(outcome, title, copy) {
    finished = true;
    if (outcome === 'loss') puzzle.groups.forEach(group => { group.solved = true; });
    const result = await settle(outcome, attempts || 1);
    A.finishPanel('connectionsResult', title, `${copy}${result?.score ? ` Sunucu puanı: ${result.score}.` : ''}`, start);
    render();
  }

  async function submit() {
    if (selected.size !== 4 || finished) return;
    attempts += 1;
    const group = puzzle.groups.find(item => !item.solved && item.players.every(player => selected.has(player.id)));
    selected.clear();
    if (group) {
      group.solved = true;
      A.setStatus('connectionsStatus', `Doğru grup: ${group.label}.`, 'success');
      if (puzzle.groups.every(item => item.solved)) {
        await finish('win', 'Dört bağlantı bulundu', `${attempts} denemede tüm grupları çözdün.`);
        return;
      }
    } else {
      mistakes += 1;
      A.setStatus('connectionsStatus', `Bu dört oyuncu aynı çözüm grubuna ait değil. ${Math.max(0, MAX_MISTAKES - mistakes)} hata hakkın kaldı.`, 'error');
      if (mistakes >= MAX_MISTAKES) {
        await finish('loss', 'Çözüm tahtada', 'Hata hakkın bitti; gruplar ve oyuncular açıklandı.');
        return;
      }
    }
    render();
  }

  async function start() {
    finished = false; selected = new Set(); attempts = 0; mistakes = 0;
    A.$('connectionsResult').hidden = true;
    try {
      settle = await A.openRound('connections');
      puzzle = createPuzzle();
      render();
    } catch (error) {
      A.setStatus('connectionsStatus', error.message, 'error');
    }
  }

  A.ready.then(() => {
    installControls();
    A.$('connectionsSubmit').addEventListener('click', submit);
    start();
  });
})();
