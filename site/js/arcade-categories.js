/* Verified roster predicates and deterministic puzzle builders for arcade modes. */
(function (global) {
  'use strict';
  const A = global.FZArcade;
  if (!A) return;

  const normalized = value => A.normalize(value || '');
  const hasNationality = name => player => normalized(player.nationality).includes(normalized(name));
  const hasHistory = count => player => Array.isArray(player.clubHistory) && player.clubHistory.length >= count;
  const category = (id, label, matches, strength = 'medium') => Object.freeze({ id, label, matches, strength });

  const categories = Object.freeze([
    category('league-premier', 'Premier League', player => player.league === 'Premier League'),
    category('league-laliga', 'La Liga', player => player.league === 'La Liga'),
    category('league-seriea', 'Serie A', player => player.league === 'Serie A'),
    category('league-bundesliga', 'Bundesliga', player => player.league === 'Bundesliga'),
    category('league-superlig', 'Süper Lig', player => player.league === 'Süper Lig'),
    category('position-gk', 'Kaleci', player => A.positionGroup(player) === 'Kaleci'),
    category('position-defense', 'Defans', player => A.positionGroup(player) === 'Defans'),
    category('position-midfield', 'Orta saha', player => A.positionGroup(player) === 'Orta saha'),
    category('position-forward', 'Forvet', player => A.positionGroup(player) === 'Forvet'),
    category('age-under-25', '25 yaş ve altı', player => Number.isFinite(player.age) && player.age <= 25),
    category('age-over-30', '30 yaş ve üstü', player => Number.isFinite(player.age) && player.age >= 30),
    category('history-3', '3+ kulüp geçmişi', hasHistory(3)),
    category('nation-turkiye', 'Türkiye', hasNationality('Türkiye')),
    category('nation-brazil', 'Brezilya', hasNationality('Brezilya')),
    category('nation-france', 'Fransa', hasNationality('Fransa')),
    category('nation-spain', 'İspanya', hasNationality('İspanya')),
    category('nation-germany', 'Almanya', hasNationality('Almanya')),
    category('nation-portugal', 'Portekiz', hasNationality('Portekiz'))
  ]);

  const shuffle = items => {
    const copy = [...items];
    for (let index = copy.length - 1; index > 0; index -= 1) {
      const swap = Math.floor(Math.random() * (index + 1));
      [copy[index], copy[swap]] = [copy[swap], copy[index]];
    }
    return copy;
  };
  const defaultPool = Object.freeze(A.pool().filter(player => player && !player.retired));
  const matchCache = new Map();
	const intersectionCache = new Map();
  const activePool = () => defaultPool;
  const matches = (item, player) => Boolean(item?.matches?.(player));
  const eligible = (item, pool = activePool()) => {
    if (pool !== defaultPool) return pool.filter(player => matches(item, player));
    if (!matchCache.has(item.id)) matchCache.set(item.id, Object.freeze(defaultPool.filter(player => matches(item, player))));
    return matchCache.get(item.id);
  };
  const sampleDistinct = (pool, count, used = new Set()) => {
    const selected = [];
    for (const player of shuffle(pool)) {
      if (used.has(player.id)) continue;
      selected.push(player);
      used.add(player.id);
      if (selected.length === count) break;
    }
    return selected;
  };
  const boardCategories = (count, pool = activePool(), minCandidates = 4) => {
    const usable = categories.filter(item => eligible(item, pool).length >= minCandidates);
    if (usable.length < count) throw Error('Bu oyun için yeterli doğrulanabilir kategori bulunamadı.');
    return shuffle(usable).slice(0, count);
  };
  function connectionsBoard(pool = activePool()) {
    const candidates = shuffle(categories.filter(item => eligible(item, pool).length >= 4));
    for (let attempt = 0; attempt < 250; attempt += 1) {
      const definitions = shuffle(candidates).slice(0, 4);
      if (definitions.length !== 4) continue;
      const groups = definitions.map(item => {
        const exclusive = eligible(item, pool).filter(player => definitions.every(other => other === item || !matches(other, player)));
        return { ...item, players: sampleDistinct(exclusive, 4), solved: false };
      });
      if (groups.every(group => group.players.length === 4)) {
        return { groups, cards: shuffle(groups.flatMap(group => group.players)) };
      }
    }
    throw Error('Bu kadro ile belirsiz olmayan bir Bağlantılar bulmacası kurulamadı.');
  }
  function bingoBoard(pool = activePool()) {
    const cells = boardCategories(16, pool, 2);
    return { cells, solutionDeck: shuffle(pool.filter(player => cells.some(item => matches(item, player)))) };
  }
  function heatmapBoard(pool = activePool()) {
    return boardCategories(12, pool, 1);
  }
  function tikiBoard(pool = activePool()) {
    const usable = categories.filter(item => eligible(item, pool).length >= 5);
    const intersectionFor = (row, column) => {
      const key = `${row.id}:${column.id}`;
		if (pool !== defaultPool) return pool.filter(player => matches(row, player) && matches(column, player));
		if (!intersectionCache.has(key)) intersectionCache.set(key, Object.freeze(defaultPool.filter(player => matches(row, player) && matches(column, player))));
		return intersectionCache.get(key);
    };
    for (let attempt = 0; attempt < 250; attempt += 1) {
      const rows = shuffle(usable).slice(0, 3);
      const columns = shuffle(usable.filter(item => !rows.includes(item))).slice(0, 3);
      if (rows.length !== 3 || columns.length !== 3) continue;
      const cells = rows.flatMap(row => columns.map(column => intersectionFor(row, column)));
      if (cells.every(candidates => candidates.length >= 3)) return { rows, columns, intersections: cells };
    }
    throw Error('Bu tur için çözümü doğrulanmış kategori kesişimleri kurulamadı.');
  }
  function assertSolvable(kind, board, pool = activePool()) {
    if (kind === 'connections') return board.groups.length === 4 && board.groups.every(group => group.players.length === 4 && group.players.every(player => matches(group, player) && board.groups.every(other => other === group || !matches(other, player))));
    if (kind === 'bingo') return board.cells.length === 16 && board.solutionDeck.length > 0 && board.cells.every(item => eligible(item, pool).length >= 2);
    if (kind === 'heatmap') return board.length === 12 && board.every(item => eligible(item, pool).length > 0);
    if (kind === 'tiki') return board.rows?.length === 3 && board.columns?.length === 3 && board.intersections?.length === 9 && board.intersections.every(candidates => candidates.length >= 3 && candidates.every(player => {
      const index = board.intersections.indexOf(candidates);
      return matches(board.rows[Math.floor(index / 3)], player) && matches(board.columns[index % 3], player);
    }));
    return false;
  }

  global.FZArcadeCategories = Object.freeze({ categories, activePool, matches, eligible, shuffle, sampleDistinct, boardCategories, connectionsBoard, bingoBoard, heatmapBoard, tikiBoard, assertSolvable });
})(window);
