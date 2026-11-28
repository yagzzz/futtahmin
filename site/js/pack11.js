/* Pack 11: build an eleven-player squad using only verified roster facts. */
(function () {
  'use strict';
  const A = FZArcade;
  const groupIs = group => player => A.normalize(A.positionGroup(player)) === A.normalize(group);
  const slots = [
    { key: 'gk', label: 'Kaleci', match: groupIs('Kaleci') },
    { key: 'defense', label: 'Defans', match: groupIs('Defans') },
    { key: 'defense', label: 'Defans', match: groupIs('Defans') },
    { key: 'defense', label: 'Defans', match: groupIs('Defans') },
    { key: 'defense', label: 'Defans', match: groupIs('Defans') },
    { key: 'midfield', label: 'Orta saha', match: groupIs('Orta saha') },
    { key: 'midfield', label: 'Orta saha', match: groupIs('Orta saha') },
    { key: 'midfield', label: 'Orta saha', match: groupIs('Orta saha') },
    { key: 'forward', label: 'Forvet', match: groupIs('Forvet') },
    { key: 'forward', label: 'Forvet', match: groupIs('Forvet') },
    { key: 'forward', label: 'Forvet', match: groupIs('Forvet') }
  ];
  let packs;
  let squad;
  let packIndex;
  let settle;
  let finished;

  function distinctOptions(slot, used) {
    const candidates = A.pool().filter(player => slot.match(player) && !used.has(player.id));
    return A.sample(candidates, 3);
  }
  function buildPacks() {
    const used = new Set();
    const generated = [];
    for (const slot of slots) {
      const options = distinctOptions(slot, used);
      if (options.length !== 3) throw Error(`“${slot.label}” paketi için yeterli doğrulanabilir oyuncu bulunamadı.`);
      generated.push({ slot, options });
      options.forEach(player => used.add(player.id));
    }
    return generated;
  }
  function verifiedFactCount() {
    return new Set(squad.map(player => player.league)).size + new Set(squad.map(player => player.nationality)).size;
  }
  function render() {
    const options = A.$('packOptions');
    options.replaceChildren();
    if (packIndex < packs.length) {
      const pack = packs[packIndex];
      const title = document.createElement('p');
      title.className = 'eyebrow'; title.textContent = `${packIndex + 1}. seçim · ${pack.slot.label}`;
      options.append(title);
      pack.options.forEach(player => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'player-tile';
        button.innerHTML = `${A.esc(player.name)}<small>${A.esc(player.club)} · ${A.esc(player.league)} · ${A.esc(A.positionGroup(player))}</small>`;
        button.addEventListener('click', () => choose(player));
        options.append(button);
      });
    } else {
      options.textContent = '11 oyunculuk kadro tamamlandı.';
    }
    const list = A.$('packSquad');
    list.replaceChildren();
    squad.forEach((player, index) => {
      const item = document.createElement('li');
      item.textContent = `${index + 1}. ${player.name} — ${player.club} (${A.positionGroup(player)})`;
      list.append(item);
    });
    A.$('packAverage').textContent = squad.length ? `Kadro: ${squad.length}/11 · ${verifiedFactCount()} farklı doğrulanmış bağ` : 'Henüz seçim yok';
    A.$('packFinalize').disabled = squad.length !== slots.length || finished;
    A.setStatus('packStatus', `Paket ${Math.min(packIndex + 1, slots.length)}/${slots.length} · Her seçim yalnızca lig, kulüp ve mevki kaydına dayanır.`);
  }
  function choose(player) {
    if (finished || packIndex >= packs.length) return;
    squad.push(player); packIndex += 1; render();
  }
  async function finish() {
    if (squad.length !== slots.length || finished) return;
    finished = true;
    const variety = verifiedFactCount();
    const outcome = variety >= 9 ? 'win' : 'draw';
    const result = await settle(outcome, Math.max(1, 15 - variety));
    A.finishPanel('packResult', outcome === 'win' ? 'Kadro hazır' : 'Kadro tamamlandı', `${squad.length} oyuncu, ${new Set(squad.map(player => player.league)).size} lig ve ${new Set(squad.map(player => player.nationality)).size} milliyetle seçildi. Bu bir gerçek dünya performans puanı değildir.${result?.score ? ` Sunucu puanı: ${result.score}.` : ''}`, start);
    render();
  }
  async function start() {
    finished = false; squad = []; packIndex = 0;
    A.$('packResult').hidden = true;
    try {
      settle = await A.openRound('pack-11');
      packs = buildPacks();
      render();
    } catch (error) {
      A.setStatus('packStatus', error.message, 'error');
    }
  }
  A.ready.then(() => { A.$('packFinalize').addEventListener('click', finish); start(); });
})();
