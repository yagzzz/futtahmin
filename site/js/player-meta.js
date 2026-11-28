// =============================================
// FUT TAHMIN - OYUNCU META & HAVUZ MOTORU
// ---------------------------------------------
// players.js'i DEĞİŞTİRMEDEN her oyuncu için türetilmiş
// "fame" (şöhret 0-100) ve "tier" (1-4) hesaplar.
// Tüm oyunlar oyuncu havuzunu buradan alır.
//
// YÜKLEME SIRASI: players.js  →  player-meta.js  →  oyun scripti
// =============================================

(function (global) {
  'use strict';

  // ─── LİG PRESTİJİ (0-100) ────────────────────
  const LEAGUE_PRESTIGE = {
    'Premier League':         100,
    'La Liga':                 95,
    'Serie A':                 90,
    'Bundesliga':              90,
    'Ligue 1':                 82,
    'Primeira Liga':           72,
    'Süper Lig':               70,
    'Eredivisie':              68,
    'Brasileirão':             62,
    'Saudi Pro League':        60,
    'MLS':                     55,
    'Russian Premier League':  46,
    'Greek Super League':      45,
    'Belgian Pro League':      52,
    'Championship':            48,
    '2. Bundesliga':           35,
    'TFF 1. Lig':              25
  };

  // Ülkelerin EN ÜST ligi mi? (Zor modda alt ligler elenir)
  const LOWER_DIVISIONS = new Set(['2. Bundesliga', 'TFF 1. Lig', 'Championship']);

  // ─── KULÜP PRESTİJİ (0-100) ──────────────────
  const CLUB_PRESTIGE = {
    // Avrupa eliti
    'Real Madrid': 100, 'Barcelona': 100, 'Manchester City': 100, 'Bayern München': 100,
    'Liverpool': 98, 'Paris Saint-Germain': 96, 'Manchester United': 95, 'Arsenal': 95,
    'Chelsea': 93, 'Juventus': 93, 'AC Milan': 92, 'Inter Milan': 92,
    'Borussia Dortmund': 90, 'Atletico Madrid': 90, 'Tottenham Hotspur': 86,

    // Güçlü Avrupa
    'Napoli': 84, 'Roma': 80, 'Lazio': 76, 'Atalanta': 78, 'Fiorentina': 72,
    'Sevilla': 78, 'Villarreal': 74, 'Real Sociedad': 74, 'Athletic Bilbao': 74,
    'Valencia': 72, 'Real Betis': 70,
    'Bayer Leverkusen': 82, 'RB Leipzig': 80, 'Eintracht Frankfurt': 72, 'VfB Stuttgart': 68,
    'Newcastle United': 78, 'Aston Villa': 76, 'West Ham United': 72, 'Everton': 68,
    'Brighton & Hove Albion': 66, 'Crystal Palace': 62, 'Fulham': 62, 'Brentford': 60,
    'Nottingham Forest': 60, 'AFC Bournemouth': 58, 'Wolverhampton Wanderers': 60,
    'Olympique Marseille': 76, 'Olympique Lyonnais': 74, 'AS Monaco': 76, 'Lille': 66,
    'Ajax': 78, 'PSV': 76, 'Feyenoord': 72,
    'Benfica': 80, 'Porto': 80, 'Sporting CP': 78,

    // Türkiye "4 Büyükler" — Menajer Ligi & Duello için kritik
    'Galatasaray': 86, 'Fenerbahçe': 86, 'Beşiktaş': 84, 'Trabzonspor': 82,

    // Türkiye diğer
    'Başakşehir': 46, 'Samsunspor': 40, 'Konyaspor': 38, 'Kasımpaşa': 34,
    'Göztepe': 38, 'Alanyaspor': 36, 'Gaziantep FK': 34, 'Çaykur Rizespor': 34,
    'Kocaelispor': 32, 'Gençlerbirliği': 32, 'Eyüpspor': 32, 'Antalyaspor': 36,
    'Erzurumspor': 28, 'Amedspor': 28, 'Çorum FK': 28, 'Sivasspor': 34,
    'Hatayspor': 30, 'Adana Demirspor': 32, 'Pendikspor': 28, 'İstanbulspor': 26,

    // Suudi / MLS / diğer
    'Al-Nassr': 66, 'Al-Hilal': 66, 'Al-Ittihad': 62, 'Al-Ahli': 60,
    'Inter Miami': 58, 'LA Galaxy': 52, 'Los Angeles FC': 52,
    'Santos': 58, 'Flamengo': 62, 'Palmeiras': 62, 'Corinthians': 58
  };

  const DEFAULT_CLUB_PRESTIGE = 30;

  // ─── EFSANELER ───────────────────────────────
  // Piyasa değeri düşse de herkesin tanıdığı isimler.
  // Bu listedekiler her zaman Tier 1 sayılır.
  const ICONS = [
    'Erling Haaland', 'Kylian Mbappe', 'Kylian Mbappé', 'Jude Bellingham', 'Harry Kane',
    'Lamine Yamal', 'Florian Wirtz', 'Jamal Musiala', 'Vinicius Junior', 'Vinícius Júnior',
    'Bukayo Saka', 'Cole Palmer', 'Rodri', 'Pedri', 'Bruno Fernandes', 'Declan Rice',
    'Victor Osimhen', 'Lautaro Martínez', 'Alexander Isak', 'Viktor Gyökeres',
    'Lionel Messi', 'Cristiano Ronaldo', 'Neymar', 'Neymar Jr.',
    'Karim Benzema', 'Luka Modric', 'Toni Kroos', 'Sergio Ramos',
    'Luis Suarez', 'Luis Suárez', 'Sergio Busquets', 'Robert Lewandowski',
    'Kevin De Bruyne', 'Mohamed Salah', 'Virgil van Dijk', 'Manuel Neuer',
    'Thomas Müller', 'Antoine Griezmann', 'Angel Di Maria', 'Ángel Di María',
    'Edinson Cavani', 'Zlatan Ibrahimovic', 'Gareth Bale', 'Eden Hazard',
    'Paul Pogba', 'Marcelo', 'Dani Alves', 'Thiago Silva', 'Jordi Alba',
    // Türk yıldızları
    'Arda Turan', 'Hakan Çalhanoğlu', 'Burak Yılmaz', 'Cenk Tosun',
    'Hamit Altıntop', 'Nuri Şahin', 'Emre Belözoğlu', 'Selçuk İnan',
    'Arda Güler', 'Kenan Yıldız', 'Ferdi Kadıoğlu', 'Merih Demiral',
    'Zeki Çelik', 'Orkun Kökçü', 'Barış Alper Yılmaz', 'Kerem Aktürkoğlu',
    'Uğurcan Çakır', 'Altay Bayındır', 'Cengiz Ünder', 'İrfan Can Kahveci',
    'Yunus Akgün', 'Abdülkerim Bardakcı', 'İsmail Yüksek', 'Salih Özcan',
    'Can Uzun', 'Yusuf Yazıcı', 'Okay Yokuşlu'
  ];

  const ICON_SET = new Set(ICONS.map(n => normalizeSearch(n)));

  // ─── YARDIMCILAR ─────────────────────────────
  function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }

  function leagueScore(league) {
    return LEAGUE_PRESTIGE[league] != null ? LEAGUE_PRESTIGE[league] : 40;
  }

  function clubScore(club) {
    return CLUB_PRESTIGE[club] != null ? CLUB_PRESTIGE[club] : DEFAULT_CLUB_PRESTIGE;
  }

  function isIcon(player) {
    // Same-name newcomers must not inherit a famous player's recognition.
    return (!player.espnId || player.legacyMatched) &&
      ICON_SET.has(normalizeSearch(player.name));
  }

  /**
   * Şöhret puanı (0-100).
  * Editorial game recognition: club/league prestige and legacy identity evidence.
  * Not market value, playing time or a verified real-world performance rating.
   */
  function computeFame(player) {
    const base =
      0.50 * clubScore(player.club) +
      0.25 * leagueScore(player.league); // Editorial recognition, NOT a market valuation.

    let bonus = 0;
    if (Array.isArray(player.clubHistory) && player.clubHistory.length >= 3) bonus += 5;
    else if (Array.isArray(player.clubHistory) && player.clubHistory.length >= 1) bonus += 2;
    if (player.imageId) bonus += 2;

    let fame = clamp(Math.round(base + bonus), 0, 100);

    // Efsaneler: piyasa değeri düşse de taban puan garantisi.
    // Sabit 100 vermiyoruz — gerçek süperstarların üstünlüğü korunsun.
    if (isIcon(player)) fame = Math.max(fame, 88);

    return fame;
  }

  /**
   * Tier: 1 = Süperstar, 2 = Yıldız, 3 = Tanınan, 4 = Uzman bilgisi
   */
  function fameToTier(fame) {
    if (fame >= 86) return 1;
    if (fame >= 70) return 2;
    if (fame >= 54) return 3;
    return 4;
  }

  // ─── META HESAPLAMA (tek seferlik) ───────────
  const PLAYER_META = new Map(); // id -> { fame, tier }

  function buildMeta(players) {
    PLAYER_META.clear();
    players.forEach(p => {
      const fame = computeFame(p);
      PLAYER_META.set(p.id, { fame, tier: fameToTier(fame) });
    });
  }

  function metaOf(player) {
    return PLAYER_META.get(player.id) || { fame: 0, tier: 4 };
  }

  function fameOf(player) { return metaOf(player).fame; }
  function tierOf(player) { return metaOf(player).tier; }

  /** Şöhreti (0-100) futbol reyting ölçeğine (55-99) oturtur — saha görünümü için. */
  function ratingOf(player) {
    const f = fameOf(player);
    // Simulation balance only; no EA/FIFA or real performance rating claim.
    return clamp(Math.round(52 + f * 0.40), 55, 92);
  }

  // ─── HAVUZ KURALLARI ─────────────────────────
  //
  // TAHMİN OYUNU — zorluk artık `difficulty` alanına değil,
  // hesaplanan recognition rankına bağlı.
  //
  // Kolay / Normal / Zor / Extreme, aynı havuzun birbirini dışlayan
  //  tanınırlık bantlarıdır. Yeni bir oyuncunun eski veriyle eşleşmemesi
  //  zorluk cezası değildir; sıralama yalnız editorial tanınırlık sinyaline
  //  dayanır.
  //
  function isTopDivision(player) {
    return !LOWER_DIVISIONS.has(player.league);
  }

  // players.js'teki PLAYERS `const` ile tanımlı olduğu için window'a
  // yazılmaz; klasik script scope'undan doğrudan okunur.
  function allPlayers() {
    if (typeof PLAYERS !== 'undefined' && Array.isArray(PLAYERS)) return PLAYERS;
    if (global.PLAYERS && Array.isArray(global.PLAYERS)) return global.PLAYERS;
    return [];
  }

  const DIFFICULTIES = Object.freeze(['easy', 'normal', 'hard', 'extreme']);
  const BAND_SHARES = Object.freeze([0.10, 0.23, 0.30, 0.37]);

  function splitRecognitionBands(players) {
    const ranked = players.slice().sort((left, right) => fameOf(right) - fameOf(left) || left.id - right.id);
    const bands = {easy: [], normal: [], hard: [], extreme: []};
    let start = 0;
    for (let index = 0; index < DIFFICULTIES.length; index += 1) {
      const difficulty = DIFFICULTIES[index];
      const end = index === DIFFICULTIES.length - 1
        ? ranked.length
        : Math.max(start + 1, Math.round(ranked.length * BAND_SHARES.slice(0, index + 1).reduce((sum, value) => sum + value, 0)));
      bands[difficulty] = ranked.slice(start, Math.min(end, ranked.length));
      start = end;
    }
    return bands;
  }

  /**
   * Guessing pools are deterministic, rank-band partitions. This keeps all
   * four difficulties disjoint both globally and after selecting one league.
   */
  function forGuess(difficulty, league) {
    const selectedDifficulty = DIFFICULTIES.includes(difficulty) ? difficulty : 'normal';
    const eligible = allPlayers().filter(p => !p.retired && p.dataStatus === 'snapshot' &&
      (!league || league === 'all' || p.league === league));
    return splitRecognitionBands(eligible)[selectedDifficulty];
  }

  /**
   * Menajer Ligi (açık artırma) havuzu.
   * Sadece bilinen oyuncular: Tier 1-2 + Türk 4 büyüklerinden Tier 3.
   */
  function forDraft(opts) {
    const o = opts || {};
    const minFame = o.minFame != null ? o.minFame : 72;
    return allPlayers().filter(p => {
      if (p.retired || p.dataStatus !== 'snapshot') return false;
      if (!isTopDivision(p)) return false;
      const m = metaOf(p);
      if (m.tier <= 2) return true;
      // Türkiye 4 büyüklerinin gerçekten tanınan isimleri de havuza girsin
      if (m.tier === 3 && clubScore(p.club) >= 80 && m.fame >= 64) return true;
      return m.fame >= minFame;
    });
  }

  /**
   * Duello havuzu — kariyer geçmişi olan, bilinen oyuncular.
   * clubHistory'si olmayan oyuncu duelloda cevap olamaz (tek kulüp = bağlantı yok).
   */
  function forDuello(opts) {
    const o = opts || {};
    const maxTier = o.maxTier != null ? o.maxTier : 3;
    return allPlayers().filter(p => {
      if (p.retired || p.dataStatus !== 'snapshot') return false;
      if (!isTopDivision(p)) return false;
      if (tierOf(p) > maxTier) return false;
      if (!Array.isArray(p.clubHistory) || p.clubHistory.length === 0) return false;
      return true;
    });
  }

  /** Şöhrete göre ağırlıklı rastgele seçim — ünlüler biraz daha sık gelir. */
  function weightedPick(pool) {
    if (!pool || pool.length === 0) return null;
    let total = 0;
    const weights = pool.map(p => {
      const w = 1 + (fameOf(p) / 100) * 1.5; // 1.0x – 2.5x
      total += w;
      return w;
    });
    let r = Math.random() * total;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) return pool[i];
    }
    return pool[pool.length - 1];
  }

  /** Günlük oyuncu — lig filtresine de saygı duyar. */
  function dailyPick(difficulty, league) {
    const pool = forGuess(difficulty, league);
    if (pool.length === 0) return null;
    const today = new Date().toISOString().slice(0, 10); // Shared UTC day.
    let hash = 0;
    for (let i = 0; i < today.length; i++) {
      hash = ((hash << 5) - hash) + today.charCodeAt(i);
      hash |= 0;
    }
    // Lig seçimi günlük sonucu da etkilesin ki her filtre farklı oyuncu versin
    const salt = String(league || 'all') + String(difficulty || 'normal');
    for (let i = 0; i < salt.length; i++) {
      hash = ((hash << 5) - hash) + salt.charCodeAt(i);
      hash |= 0;
    }
    // Sıralamayı sabitle ki dizideki değişimlerden en az etkilensin.
    const sorted = pool.slice().sort((a, b) => a.id - b.id);
    return sorted[Math.abs(hash) % sorted.length];
  }

  // ─── DIŞA AÇILAN API ─────────────────────────
  const FZPool = {
    // meta
    fameOf, tierOf, ratingOf, metaOf, computeFame, isTopDivision,
    leagueScore, clubScore, isIcon,
    // havuzlar
    forGuess, forDraft, forDuello,
    // seçiciler
    weightedPick, dailyPick,
    // tablolar (admin paneli için)
    LEAGUE_PRESTIGE, CLUB_PRESTIGE, LOWER_DIVISIONS, ICONS, splitRecognitionBands,
    // istatistik
    stats() {
      const players = allPlayers();
      const tiers = { 1: 0, 2: 0, 3: 0, 4: 0 };
      players.forEach(p => { tiers[tierOf(p)]++; });
      return {
        total: players.length,
        tiers,
        draftPool: forDraft().length,
        duelloPool: forDuello().length,
        guessPools: {
          easy: forGuess('easy', 'all').length,
          normal: forGuess('normal', 'all').length,
          hard: forGuess('hard', 'all').length,
          extreme: forGuess('extreme', 'all').length
        }
      };
    },
    rebuild() { buildMeta(allPlayers()); }
  };

  buildMeta(allPlayers());

  global.FZPool = FZPool;

  // Node.js (analiz scriptleri) desteği
  if (typeof module !== 'undefined' && module.exports) module.exports = FZPool;

})(typeof window !== 'undefined' ? window : globalThis);
