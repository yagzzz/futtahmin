/* Tiki Taka Toe: same-device 3×3 category-intersection game. */
(function () {
  'use strict';
  const A = FZArcade;
  const C = FZArcadeCategories;
  const winningLines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];
  let board = [];
  let puzzle;
  let turn = 'X';
  let turns = 0;
  let selectedCell = null;
  let settleRound;
  let finished = false;

  function getWinner() {
    const line = winningLines.find(([first, second, third]) =>
      board[first] && board[first] === board[second] && board[second] === board[third]
    );
    return line ? board[line[0]] : null;
  }

  function render() {
    A.$('tikiTurn').textContent = `Sıra: ${turn} · bir kesişim karesi seç`;

    const grid = A.$('tikiGrid');
    grid.replaceChildren();
    for (let index = 0; index < 9; index += 1) {
      const row = puzzle.rows[Math.floor(index / 3)];
      const column = puzzle.columns[index % 3];
      const options = puzzle.intersections[index];
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'player-tile tiki-cell' + (selectedCell === index ? ' selected' : '');
      button.disabled = Boolean(board[index]) || finished;
      button.innerHTML = `<strong>${A.esc(row.label)} × ${A.esc(column.label)}</strong><small>${options.length} doğrulanmış cevap</small>${
        board[index] ? `<span class="mark">${board[index]}</span>` : ''
      }`;
      button.addEventListener('click', () => selectCell(index));
      grid.append(button);
    }

    A.setStatus('tikiStatus', `Hamle ${turns + 1} · Her kare satır ve sütun kategorisinin kesişimidir.`);
  }

  function ensureAnswerForm() {
    let form = document.getElementById('tikiAnswerForm');
    if (form) return form;
    form = document.createElement('form');
    form.id = 'tikiAnswerForm';
    form.className = 'arcade-actions tiki-answer-form';
    const label = document.createElement('label');
    label.htmlFor = 'tikiAnswerInput';
    label.textContent = 'Bir kare seç';
    const input = document.createElement('input');
    input.id = 'tikiAnswerInput'; input.autocomplete = 'off'; input.disabled = true;
    input.placeholder = 'Futbolcu adı';
    const submit = document.createElement('button');
    submit.type = 'submit'; submit.className = 'btn-primary'; submit.textContent = 'Cevabı Oyna'; submit.disabled = true;
    form.append(label, input, submit);
    form.addEventListener('submit', event => {
      event.preventDefault();
      if (selectedCell != null) move(selectedCell, input.value);
    });
    A.$('tikiGrid').after(form);
    return form;
  }

  function selectCell(index) {
    if (finished || board[index]) return;
    selectedCell = index;
    const row = puzzle.rows[Math.floor(index / 3)];
    const column = puzzle.columns[index % 3];
    const form = ensureAnswerForm();
    const input = form.querySelector('input');
    const submit = form.querySelector('button');
    form.querySelector('label').textContent = `${row.label} × ${column.label}`;
    input.disabled = false; submit.disabled = false; input.value = ''; input.focus();
    render();
	A.setStatus('tikiStatus', `“${row.label} × ${column.label}” için futbolcu adı yaz. Bu karede birden çok doğrulanmış cevap var.`);
  }

  async function endRound(outcome, title, copy, kind) {
    finished = true;
    const result = await settleRound(outcome, Math.max(1, turns));
    A.setStatus('tikiStatus', copy, kind);
    A.finishPanel(
      'tikiResult',
      title,
      `${copy}${result?.score ? ` Sunucu puanı: ${result.score}.` : ''}`,
      start
    );
  }

  async function move(index, answer) {
    if (finished || board[index]) return;

    const options = puzzle.intersections[index];
    if (!String(answer || '').trim()) {
      A.setStatus('tikiStatus', 'Cevabı yazmadan hamle yapılamaz.', 'error');
      return;
    }
    turns += 1;
    selectedCell = null;
    const form = ensureAnswerForm();
    form.querySelector('input').disabled = true;
    form.querySelector('button').disabled = true;
    form.querySelector('label').textContent = 'Bir kare seç';
    const normalizedAnswer = A.normalize(answer);
    const matches = options.some(player => A.normalize(player.name) === normalizedAnswer);
    if (!matches) {
      turn = turn === 'X' ? 'O' : 'X';
      A.setStatus('tikiStatus', 'Bu cevap kesişim için doğrulanmış değil; sıra değişti.', 'error');
      render();
      return;
    }
    board[index] = turn;
    const winner = getWinner();
    if (winner) {
      await endRound('win', `${winner} kazandı`, `${winner} üçlü çizgiyi tamamladı.`, 'success');
      render(); return;
    }
    if (board.every(Boolean)) {
      await endRound('loss', 'Berabere', 'Tahta doldu; bu turda üçlü çizgi oluşmadı.', '');
      render(); return;
    }
    turn = turn === 'X' ? 'O' : 'X';
    A.setStatus('tikiStatus', 'Doğru cevap. Sıra değişti.', 'success');
    render();
  }

  async function start() {
    finished = false;
    turn = 'X';
    turns = 0;
    selectedCell = null;
    board = Array(9).fill(null);
    A.$('tikiResult').hidden = true;

    try {
      settleRound = await A.openRound('tiki-taka-toe');
      puzzle = C.tikiBoard();
      if (!C.assertSolvable('tiki', puzzle)) throw Error('Tiki Taka Toe çözüm doğrulamasını geçemedi.');
      ensureAnswerForm();
      render();
    } catch (error) {
      A.setStatus('tikiStatus', error.message, 'error');
    }
  }

  A.ready.then(start);
})();
