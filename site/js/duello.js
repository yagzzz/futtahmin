// =============================================
// Fut Tahmin – Duello Modu Oyun Mantığı
// =============================================
'use strict';

// Bootstrap may load this file after DOMContentLoaded. Never bind before
// the owner-scoped server store and DOM are ready; no browser-store fallback.
const duelReady = Promise.all([
  FZStore.ready,
  document.readyState === 'loading'
    ? new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
    : Promise.resolve()
]);
function duelBind(id, event, handler) {
  duelReady.then(() => document.getElementById(id)?.addEventListener(event, handler));
}
let duelEpoch = 0;
let duelCopyTimer = null;
let duelIdentity = null;

const LEAGUES = ['Premier League', 'La Liga', 'Bundesliga', 'Serie A', 'Ligue 1', 'Süper Lig', 'MLS', 'Saudi Pro League', 'Primeira Liga', 'Eredivisie', 'TFF 1. Lig'];

// Güncel kadro anlık görüntüsü, emekli oyuncuların ve eski transferlerin tümünü
// barındırmaz. Düello için aşağıdaki kayıtlar doğrulanmış profesyonel kulüp
// geçmişlerinden oluşan küçük bir kariyer arşividir; yalnızca cevap/havuz
// eşleştirmesinde kullanılır, güncel kadro veya piyasa verisi sayılmaz.
const DUELLO_CAREER_ARCHIVE = Object.freeze([
  { id: 'duel-archive-tumer-metin', name: 'Tümer Metin', club: 'Larissa', league: 'Süper Lig', legacy: true, clubHistory: ['Samsunspor', 'Beşiktaş', 'Fenerbahçe', 'Larissa'] },
  { id: 'duel-archive-sergen-yalcin', name: 'Sergen Yalçın', club: 'Beşiktaş', league: 'Süper Lig', legacy: true, clubHistory: ['Beşiktaş', 'İstanbulspor', 'Fenerbahçe', 'Galatasaray', 'Trabzonspor', 'Etimesgut Şekerspor'] },
  { id: 'duel-archive-gokhan-zan', name: 'Gökhan Zan', club: 'Çanakkale Dardanelspor', league: 'Süper Lig', legacy: true, clubHistory: ['Çanakkale Dardanelspor', 'Beşiktaş', 'Galatasaray'] },
  { id: 'duel-archive-caner-erkin', name: 'Caner Erkin', club: 'Eyüpspor', league: 'Süper Lig', legacy: true, clubHistory: ['Manisaspor', 'CSKA Moskova', 'Galatasaray', 'Fenerbahçe', 'Inter', 'Beşiktaş', 'İstanbul Başakşehir', 'Fatih Karagümrük', 'Eyüpspor'] },
  { id: 'duel-archive-burak-yilmaz', name: 'Burak Yılmaz', club: 'Kasımpaşa', league: 'Süper Lig', legacy: true, clubHistory: ['Antalyaspor', 'Beşiktaş', 'Manisaspor', 'Fenerbahçe', 'Eskişehirspor', 'Trabzonspor', 'Galatasaray', 'Lille', 'Fortuna Sittard', 'Kayserispor', 'Kasımpaşa'] },
  { id: 'duel-archive-emre-belozoglu', name: 'Emre Belözoğlu', club: 'MKE Ankaragücü', league: 'Süper Lig', legacy: true, clubHistory: ['Galatasaray', 'Inter', 'Newcastle United', 'Fenerbahçe', 'Atlético Madrid', 'İstanbul Başakşehir', 'MKE Ankaragücü'] },
  { id: 'duel-archive-mehmet-topal', name: 'Mehmet Topal', club: 'İstanbul Başakşehir', league: 'Süper Lig', legacy: true, clubHistory: ['Çanakkale Dardanelspor', 'Galatasaray', 'Valencia', 'Fenerbahçe', 'İstanbul Başakşehir'] },
  { id: 'duel-archive-okan-buruk', name: 'Okan Buruk', club: 'İstanbul Başakşehir', league: 'Süper Lig', legacy: true, clubHistory: ['Galatasaray', 'Inter', 'Beşiktaş', 'İstanbul Başakşehir'] }
]);

// Historical records and current roster feeds use a few different official
// spellings for the same club. Keep the equivalence narrow and explicit so a
// real club name is never reduced to an unrelated substring.
const DUELLO_CLUB_ALIASES = Object.freeze({
  basaksehir: 'basaksehir',
  istanbulbasaksehir: 'basaksehir',
  istanbulbasaksehirfk: 'basaksehir',
  fatihkaragumruk: 'fatihkaragumruk',
  fatihkaragumruksk: 'fatihkaragumruk',
  ankaragucu: 'ankaragucu',
  mkeankaragucu: 'ankaragucu',
  inter: 'intermilan',
  internazionalemilano: 'intermilan',
  internazionalefc: 'intermilan',
  intermilan: 'intermilan',
  lille: 'lille',
  lilleosc: 'lille'
});

const S = {
  role: null,          // 'host' | 'guest'
  roomCode: null,
  phase: 'landing',
  resultRound: null,
  resultOwner: null,
  resultSent: false,
  resultPending: false,
  settings: { duration: 45, mode: 'race', rounds: 10, allowRepeat: 'yes', leagues: [...LEAGUES] },
  roundNum: 0,
  scores: { you: 0, opp: 0 },
  usedAnswers: new Set(),
  round: {
    myClub: null, oppClub: null,
    clubA: null, clubB: null,
    validAnswers: [],
    winnerDecided: false,
    hostLocalGuess: null,   // {name, time} — sadece host tarafında kullanılır
    buzzWinner: null,       // 'host' | 'guest'
    buzzerAnswerer: null    // sırayla kim cevap hakkına sahip
  },
  timer: { intervalId: null, endsAt: 0 }
};

// ── Yardımcı Fonksiyonlar ──────────────────────────────
// Duello havuzu: sadece bilinen (Tier 1-3) ve kariyer geçmişi olan
// oyuncular. Alt lig / tanınmayan kadro oyuncuları oyuna girmez.

// XSS koruması
function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function duelloPool() {
  const currentPlayers = (typeof FZPool !== 'undefined' && FZPool.forDuello)
    ? FZPool.forDuello()
    : PLAYERS;
  return [...currentPlayers, ...DUELLO_CAREER_ARCHIVE];
}

function getAllClubNames() {
  const clubsByKey = new Map();
  duelloPool().filter(p => S.settings.leagues.includes(p.league)).forEach(p => {
    [p.club, ...(p.clubHistory || [])].forEach(club => {
      const key = clubKey(club);
      if (key && !clubsByKey.has(key)) clubsByKey.set(key, club);
    });
  });
  return [...clubsByKey.values()].sort((a, b) => a.localeCompare(b, 'tr'));
}

function getPlayerAllClubs(player) {
  const list = [player.club, ...(player.clubHistory || [])];
  return [...new Set(list)];
}

function clubKey(club) {
  const normalized = normalizeSearch(club);
  return DUELLO_CLUB_ALIASES[normalized] || normalized;
}

function clubsMatch(a, b) {
  const left = clubKey(a), right = clubKey(b);
  return !!left && left === right;
}

function computeValidAnswers(clubA, clubB) {
  // A round needs two distinct clubs. Without this guard, selecting the same
  // club twice makes every player at that club appear to be a valid answer.
  if (!clubA || !clubB || clubsMatch(clubA, clubB)) return [];
  return duelloPool().filter(p => S.settings.leagues.includes(p.league)).filter(p => {
    const clubs = getPlayerAllClubs(p);
    const hasA = clubs.some(c => clubsMatch(c, clubA));
    const hasB = clubs.some(c => clubsMatch(c, clubB));
    return hasA && hasB;
  }).filter(p => S.settings.allowRepeat === 'yes' || !S.usedAnswers.has(normalizeSearch(p.name)));
}

function searchDuelloPlayers(query) {
  const normalized = normalizeSearch(query);
  if (!normalized) return [];
  return duelloPool().filter(player =>
    S.settings.leagues.includes(player.league) && normalizeSearch(player.name).includes(normalized)
  ).slice(0, 8);
}

function getDuelloPlayerByName(name) {
  const normalized = normalizeSearch(name);
  return duelloPool().find(player => normalizeSearch(player.name) === normalized) || null;
}

function showScreen(id) {
  document.querySelectorAll('.duello-screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
}

function setStatusMsg(el, msg, isError) {
  el.textContent = msg;
  el.style.color = isError ? 'var(--accent-red)' : 'var(--text-secondary)';
}

// ── Ekran: Landing ─────────────────────────────────────
let landingStatusMsg;

duelBind('btnCreateRoom', 'click', async () => {
  leaveGame();
  const epoch = duelEpoch;
  S.role = 'host';
  S.phase = 'connecting';
  setStatusMsg(landingStatusMsg, 'Oda oluşturuluyor…');
  try {
    const code = await FZRoom.createRoom(onGuestJoined, onMessage, onDisconnect);
    if (epoch !== duelEpoch) return;
    S.role = 'host';
    S.phase = 'lobby';
    S.roomCode = code;
    document.getElementById('roomBadge').style.display = 'flex';
    document.getElementById('roomIdText').textContent = code;
    document.getElementById('hostRoomCode').textContent = code;
    renderLeagueChecklist();
    showScreen('screenHostSettings');
  } catch (e) {
    if (epoch !== duelEpoch) return;
    leaveGame();
    setStatusMsg(landingStatusMsg, 'Oda oluşturulamadı: ' + e.message, true);
  }
});

duelBind('btnJoinRoom', 'click', async () => {
  const code = document.getElementById('joinCodeInput').value.trim().toUpperCase();
  if (code.length < 4) { setStatusMsg(landingStatusMsg, 'Geçerli bir oda kodu gir.', true); return; }
  leaveGame();
  const epoch = duelEpoch;
  S.role = 'guest';
  S.phase = 'connecting';
  setStatusMsg(landingStatusMsg, 'Bağlanılıyor…');
  try {
    await FZRoom.joinRoom(code, onHostConnected, onMessage, onDisconnect);
    if (epoch !== duelEpoch) return;
    S.role = 'guest';
    S.phase = 'lobby';
    S.roomCode = code;
    document.getElementById('roomBadge').style.display = 'flex';
    document.getElementById('roomIdText').textContent = code;
  } catch (e) {
    if (epoch !== duelEpoch) return;
    leaveGame();
    setStatusMsg(landingStatusMsg, 'Bağlanılamadı: ' + e.message, true);
  }
});

function onHostConnected() {
  S.phase = 'lobby';
  showScreen('screenGuestWaiting');
}

function onGuestJoined() {
  document.getElementById('guestJoinedHint').textContent = '✅ Arkadaşın katıldı! Ayarları yapıp oyunu başlatabilirsin.';
  document.getElementById('settingsGrid').style.display = 'grid';
  document.getElementById('btnStartGame').style.display = 'inline-flex';
}

function onDisconnect() {
  leaveGame();
  setStatusMsg(landingStatusMsg, 'Bağlantı koptu. Oyun iptal edildi; galibiyet yazılmadı. Yeni oda açabilir veya katılabilirsin.', true);
}

// ── Host Ayarları UI ────────────────────────────────────
function renderLeagueChecklist() {
  const grid = document.getElementById('leagueCheckGrid');
  grid.innerHTML = LEAGUES.map(lg => `
    <label class="league-check">
      <input type="checkbox" value="${esc(lg)}" checked>
      <span>${esc(lg)}</span>
    </label>
  `).join('');
}

duelReady.then(() => document.querySelectorAll('.pill-group').forEach(group => {
  group.addEventListener('click', (e) => {
    const btn = e.target.closest('.pill');
    if (!btn) return;
    group.querySelectorAll('.pill').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
  });
}));

duelBind('btnCopyCode', 'click', () => {
  if (!S.roomCode) return;
  navigator.clipboard?.writeText(S.roomCode).catch(() => {});
  const btn = document.getElementById('btnCopyCode');
  const old = btn.innerHTML;
  btn.innerHTML = '<i class="fas fa-check"></i>';
  clearTimeout(duelCopyTimer);
  duelCopyTimer = setTimeout(() => { btn.innerHTML = old; }, 1200);
});

duelBind('btnStartGame', 'click', async () => {
  if (S.role !== 'host' || S.phase !== 'lobby' || !FZRoom.isConnected()) return;
  const getPillValue = (setting) => document.querySelector(`.pill-group[data-setting="${setting}"] .pill.active`).dataset.value;
  const leagues = [...document.querySelectorAll('#leagueCheckGrid input:checked')].map(cb => cb.value);
  if (leagues.length === 0) { alert('En az bir lig seçmelisin.'); return; }

  S.settings = {
    duration: parseInt(getPillValue('duration')),
    mode: getPillValue('mode'),
    rounds: parseInt(getPillValue('rounds')),
    allowRepeat: getPillValue('allowRepeat'),
    leagues
  };
  if (!await beginGame()) return;
  FZRoom.send('settings', S.settings);
  FZRoom.send('game-start', {});
});

// ── Mesaj İşleyici ──────────────────────────────────────
function onMessage(msg) {
  if (!msg || !S.role) return;
  const { type, payload } = msg;
  const guestMessages = ['game-ready', 'club-pick', 'guess-submit', 'round-pass', 'buzz', 'buzzer-guess'];
  if (S.role === 'host' && !guestMessages.includes(type)) return;
  if (S.role === 'guest' && guestMessages.includes(type)) return;
  switch (type) {
    case 'settings':
      if (S.phase !== 'lobby') return;
        if (!payload || !Array.isArray(payload.leagues) || !payload.leagues.length || !payload.leagues.every(l => LEAGUES.includes(l)) ||
          ![5, 10, 15, 20].includes(payload.rounds) || ![0, 20, 30, 45, 60].includes(payload.duration) ||
          !['race', 'buzzer'].includes(payload.mode) || !['yes', 'no'].includes(payload.allowRepeat)) return;
      S.settings = payload;
      break;
    case 'game-start':
      if (S.phase === 'lobby') beginGame().then(ok => { if (ok) FZRoom.send('game-ready', {}); });
      break;
    case 'game-ready':
      if (S.phase === 'starting') nextRound();
      break;
    case 'club-pick':
      if (S.role === 'host') handleGuestClubPick(payload.club);
      break;
    case 'no-valid-answer':
      if (S.role === 'guest') {
        S.round.myClub = null;
        S.round.oppClub = null;
        resetClubPickUI(payload.message);
      }
      break;
    case 'round-ready':
      handleRoundReady(payload);
      break;
    case 'guess-submit':
      if (S.role === 'host') handleIncomingGuess('guest', payload);
      break;
    case 'round-pass':
      if (S.role === 'host') handleRoundPass('guest');
      break;
    case 'round-winner':
      handleRoundWinner(payload);
      break;
    case 'round-passed':
      handleRoundPassed(payload);
      break;
    case 'buzz':
      if (S.role === 'host') handleIncomingBuzz('guest');
      break;
    case 'buzz-result':
      handleBuzzResult(payload);
      break;
    case 'buzzer-guess':
      if (S.role === 'host') handleBuzzerGuess('guest', payload.name);
      break;
    case 'buzzer-guess-result':
      // Bu mesaj sadece guest'e ulaşır (host gönderir). answerer 'guest' ise bu bizim
      // kendi cevabımızın yankısı, 'host' ise rakibin cevabı.
      logGuess(payload.answerer === 'guest' ? 'Sen' : 'Rakip', payload.name, payload.correct);
      handleBuzzerGuessResult(payload);
      break;
    case 'round-timeout':
      handleRoundTimeout(payload);
      break;
    case 'next-round':
      if (S.role === 'guest' && payload.roundNum === S.roundNum + 1 && ['starting', 'result'].includes(S.phase)) {
        S.phase = 'picking';
        S.roundNum = payload.roundNum;
        S.round = { myClub: null, oppClub: null, clubA: null, clubB: null, validAnswers: [], winnerDecided: false, hostLocalGuess: null, buzzWinner: null, buzzerAnswerer: null };
        updateScoreboard();
        document.getElementById('clubPickInput').value = '';
        document.getElementById('btnConfirmClub').disabled = true;
        setStatusMsg(document.getElementById('pickStatusMsg'), '');
        showScreen('screenClubPick');
      }
      break;
    case 'game-over':
      if (S.role === 'guest' && S.phase === 'result' && S.roundNum === S.settings.rounds) {
        S.scores.you = payload.scores.guest;
        S.scores.opp = payload.scores.host;
        showGameOver();
      }
      break;
  }
}

// ── Oyun Akışı ──────────────────────────────────────────
async function beginGame() {
  if (S.phase !== 'lobby') return false;
  const epoch = duelEpoch;
  S.phase = 'starting';
  document.getElementById('btnStartGame').disabled = true;
  try {
    // Host and guest must calculate from the same selected league chunks;
    // otherwise a warm browser and a fresh browser can disagree on a pairing.
    if (window.FZPlayers?.load) await Promise.all(S.settings.leagues.map(league => window.FZPlayers.load(league)));
    const round = await FZAccount.startGame('duello', 'medium');
    if (epoch !== duelEpoch) return false;
    S.resultRound = round?.id || round?.round?.id;
    if (!S.resultRound) throw new Error('Sunucu oyun kimliği vermedi.');
    S.resultOwner = FZAccount.current()?.username || null;
    S.resultSent = false;
    S.resultPending = false;
  } catch (error) {
    if (epoch !== duelEpoch) return false;
    leaveGame();
    setStatusMsg(landingStatusMsg, 'Oyun başlatılamadı: ' + error.message, true);
    return false;
  }
  S.roundNum = 0;
  S.scores = { you: 0, opp: 0 };
  S.usedAnswers = new Set();
  document.getElementById('scoreboardBar').style.display = 'flex';
  return true;
}

function nextRound() {
  if (S.role !== 'host' || !['starting', 'result'].includes(S.phase)) return;
  S.roundNum++;
  if (S.roundNum > S.settings.rounds) {
    FZRoom.send('game-over', { scores: { host: S.scores.you, guest: S.scores.opp } });
    showGameOver();
    return;
  }

  S.phase = 'picking';
  S.round = { myClub: null, oppClub: null, clubA: null, clubB: null, validAnswers: [], winnerDecided: false, hostLocalGuess: null, buzzWinner: null, buzzerAnswerer: null };
  updateScoreboard();

  document.getElementById('clubPickInput').value = '';
  document.getElementById('btnConfirmClub').disabled = true;
  document.getElementById('btnNextRound').disabled = false;
  setStatusMsg(document.getElementById('pickStatusMsg'), '');
  FZRoom.send('next-round', { roundNum: S.roundNum });
  showScreen('screenClubPick');
}

function updateScoreboard() {
  document.getElementById('scoreYouValue').textContent = S.scores.you;
  document.getElementById('scoreOppValue').textContent = S.scores.opp;
  document.getElementById('roundIndicator').textContent = `Tur ${S.roundNum} / ${S.settings.rounds}`;
}

// ── Takım Seçimi ────────────────────────────────────────
let clubPickInput, clubSuggestions;

duelBind('clubPickInput', 'input', () => {
  const q = normalizeSearch(clubPickInput.value.trim());
  document.getElementById('btnConfirmClub').disabled = true;
  if (!q) { clubSuggestions.innerHTML = ''; return; }
  const matches = getAllClubNames().filter(c => normalizeSearch(c).includes(q)).slice(0, 8);
  clubSuggestions.innerHTML = matches.map(c => `<div class="suggestion-item" data-club="${esc(c)}">${esc(c)}</div>`).join('');
});

duelBind('clubSuggestions', 'click', (e) => {
  const item = e.target.closest('.suggestion-item');
  if (!item) return;
  clubPickInput.value = item.dataset.club;
  clubSuggestions.innerHTML = '';
  document.getElementById('btnConfirmClub').disabled = false;
});

duelBind('btnConfirmClub', 'click', () => {
  if (S.phase !== 'picking' || S.round.myClub) return;
  const club = clubPickInput.value.trim();
  if (!getAllClubNames().some(c => clubsMatch(c, club))) {
    setStatusMsg(document.getElementById('pickStatusMsg'), 'Listeden geçerli bir takım seç.', true);
    return;
  }
  S.round.myClub = club;
  document.getElementById('btnConfirmClub').disabled = true;
  setStatusMsg(document.getElementById('pickStatusMsg'), 'Rakibinin seçimi bekleniyor…');

  if (S.role === 'host') {
    tryFinalizeRound();
  } else {
    FZRoom.send('club-pick', { club });
  }
});

function handleGuestClubPick(club) {
  if (S.phase !== 'picking' || S.round.oppClub || !getAllClubNames().some(c => clubsMatch(c, club))) return;
  S.round.oppClub = club;
  tryFinalizeRound();
}

function tryFinalizeRound() {
  if (!S.round.myClub || !S.round.oppClub) return;
  const clubA = S.round.myClub, clubB = S.round.oppClub;
  let validAnswers = computeValidAnswers(clubA, clubB);

  if (validAnswers.length === 0) {
    // Ortak oyuncu yok — HER İKİ tarafa da bildir, ikisi de yeniden takım seçsin
    const msg = `"${clubA}" ve "${clubB}" için ortak oyuncu bulunamadı. Her ikiniz de farklı bir takım deneyin.`;
    S.round.myClub = null;
    S.round.oppClub = null;
    resetClubPickUI(msg);
    FZRoom.send('no-valid-answer', { message: msg });
    return;
  }

  S.round.clubA = clubA; S.round.clubB = clubB; S.round.validAnswers = validAnswers;
  const startTime = Date.now() + 400;
  FZRoom.send('round-ready', { clubA, clubB, roundNum: S.roundNum, startTime, duration: S.settings.duration, mode: S.settings.mode });
  handleRoundReady({ clubA, clubB, roundNum: S.roundNum, startTime, duration: S.settings.duration, mode: S.settings.mode });
}

function resetClubPickUI(msg) {
  document.getElementById('clubPickInput').value = '';
  document.getElementById('btnConfirmClub').disabled = true;
  setStatusMsg(document.getElementById('pickStatusMsg'), msg || '', !!msg);
  showScreen('screenClubPick');
}

function handleRoundReady(payload) {
  if (S.phase !== 'picking') return;
  S.phase = 'guessing';
  // Guest tarafı: kulüpleri host'tan alır. Host tarafı: kendi zaten hesapladı, aynısını tekrar uygular (idempotent).
  if (S.role === 'guest') {
    S.round.clubA = payload.clubA; S.round.clubB = payload.clubB;
    S.round.validAnswers = computeValidAnswers(payload.clubA, payload.clubB);
  }
  startGuessingScreen(payload);
}

// ── Tahmin Ekranı ───────────────────────────────────────
function startGuessingScreen(payload) {
  document.getElementById('matchupClubA').textContent = S.role === 'host' ? S.round.clubA : S.round.clubB;
  document.getElementById('matchupClubB').textContent = S.role === 'host' ? S.round.clubB : S.round.clubA;
  document.getElementById('guessLog').innerHTML = '';
  document.getElementById('guessInput').value = '';
  document.getElementById('buzzerGuessInput').value = '';
  document.getElementById('buzzerAnswerRow').style.display = 'none';
  document.getElementById('btnBuzz').disabled = false;
  document.getElementById('btnBuzz').style.display = 'inline-flex';
  document.getElementById('btnPassRound').disabled = false;
  setStatusMsg(document.getElementById('buzzerStatusMsg'), '');

  const isRace = payload.mode === 'race';
  document.getElementById('raceModeUI').style.display = isRace ? 'block' : 'none';
  document.getElementById('buzzerModeUI').style.display = isRace ? 'none' : 'block';

  showScreen('screenGuessing');
  startTimer(payload.startTime, payload.duration);
}

function startTimer(startTime, duration) {
  clearInterval(S.timer.intervalId);
  const timerWrap = document.getElementById('timerWrap');
  if (!duration) { timerWrap.style.display = 'none'; return; }
  timerWrap.style.display = 'block';
  S.timer.endsAt = startTime + duration * 1000;

  S.timer.intervalId = setInterval(() => {
    const remainingMs = S.timer.endsAt - Date.now();
    const remaining = Math.max(0, Math.ceil(remainingMs / 1000));
    document.getElementById('timerText').textContent = remaining;
    document.getElementById('timerFill').style.width = Math.max(0, (remainingMs / (duration * 1000)) * 100) + '%';
    if (remainingMs <= 0) {
      clearInterval(S.timer.intervalId);
      if (S.role === 'host' && !S.round.winnerDecided) {
        S.round.winnerDecided = true;
        const answers = S.round.validAnswers.map(p => p.name);
        FZRoom.send('round-timeout', { correctAnswers: answers });
        handleRoundTimeout({ correctAnswers: answers });
      }
    }
  }, 200);
}

// ── İlk Yazan Kazanır Modu ──────────────────────────────
let guessInput, guessSuggestions;

duelBind('guessInput', 'input', () => {
  const q = guessInput.value.trim();
  if (!q) { guessSuggestions.innerHTML = ''; return; }
  const matches = searchDuelloPlayers(q);
  // Tam adı yazıldıysa açılır liste gönder düğmesini örtmesin; kısmi aramada
  // oyuncu seçimi için liste görünmeye devam eder.
  guessSuggestions.innerHTML = matches.some(p => normalizeSearch(p.name) === normalizeSearch(q)) ? ''
    : matches.map(p => `<div class="suggestion-item" data-name="${esc(p.name)}">${esc(p.name)} <small>(${esc(p.club)})</small></div>`).join('');
});
duelBind('guessSuggestions', 'click', (e) => {
  const item = e.target.closest('.suggestion-item');
  if (!item) return;
  guessInput.value = item.dataset.name;
  guessSuggestions.innerHTML = '';
});

duelBind('btnSubmitGuess', 'click', () => {
  const name = guessInput.value.trim();
  if (!name) return;
  guessInput.value = '';
  guessSuggestions.innerHTML = '';
  submitRaceGuess(name);
});
duelBind('guessInput', 'keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('btnSubmitGuess').click();
});

duelBind('btnPassRound', 'click', () => {
  if (S.phase !== 'guessing' || S.round.winnerDecided) return;
  document.getElementById('btnPassRound').disabled = true;
  if (S.role === 'host') handleRoundPass('host');
  else FZRoom.send('round-pass', {});
});

function submitRaceGuess(name) {
  if (S.phase !== 'guessing' || S.round.winnerDecided || S.settings.mode !== 'race') return;
  const correct = S.round.validAnswers.some(p => normalizeSearch(p.name) === normalizeSearch(name));
  logGuess('Sen', name, correct);
  const payload = { name, correct, submitterTime: Date.now() };
  if (S.role === 'host') {
    handleIncomingGuess('host', payload);
  } else {
    FZRoom.send('guess-submit', payload);
  }
}

function handleIncomingGuess(who, payload) {
  // Sadece host çalıştırır. who: 'host' (kendi tahminimiz) | 'guest' (rakipten gelen)
  if (S.phase !== 'guessing' || S.round.winnerDecided || S.settings.mode !== 'race') return;
  const correct = S.round.validAnswers.some(p => normalizeSearch(p.name) === normalizeSearch(payload.name));
  if (who === 'guest') logGuess('Rakip', payload.name, correct);
  if (!correct) return;

  S.round.winnerDecided = true;
  clearInterval(S.timer.intervalId);
  const winner = who; // 'host' | 'guest'
  finalizeRoundWinner(winner, payload.name);
}

function finalizeRoundWinner(winner, playerName) {
  if (winner === 'host') S.scores.you++; else S.scores.opp++;
  S.usedAnswers.add(normalizeSearch(playerName));
  const resultPayload = { winner, playerName, correctAnswers: S.round.validAnswers.map(p => p.name), scores: { host: S.scores.you, guest: S.scores.opp } };
  FZRoom.send('round-winner', resultPayload);
  handleRoundWinner(resultPayload);
}

function handleRoundWinner(payload) {
  if (S.phase !== 'guessing') return;
  S.round.winnerDecided = true;
  S.usedAnswers.add(normalizeSearch(payload.playerName));
  clearInterval(S.timer.intervalId);
  if (S.role === 'guest') {
    S.scores.you = payload.scores.guest;
    S.scores.opp = payload.scores.host;
  } else {
    S.scores.you = payload.scores.host;
    S.scores.opp = payload.scores.guest;
  }
  const iWon = (S.role === 'host' && payload.winner === 'host') || (S.role === 'guest' && payload.winner === 'guest');
  showRoundResult(iWon ? 'you' : 'opp', payload.playerName, payload.correctAnswers);
}

function handleRoundTimeout(payload) {
  if (S.phase !== 'guessing') return;
  S.round.winnerDecided = true;
  clearInterval(S.timer.intervalId);
  showRoundResult('none', null, payload.correctAnswers);
}

function handleRoundPass(who) {
  // Host tur sonucunun tek otoritesidir. Pas, iki taraf için de bu turu
  // puansız tamamlar ve doğru cevapları görünür kılar.
  if (S.role !== 'host' || S.phase !== 'guessing' || S.round.winnerDecided) return;
  S.round.winnerDecided = true;
  clearInterval(S.timer.intervalId);
  const payload = { passedBy: who, correctAnswers: S.round.validAnswers.map(player => player.name) };
  FZRoom.send('round-passed', payload);
  handleRoundPassed(payload);
}

function handleRoundPassed(payload) {
  if (S.phase !== 'guessing') return;
  S.round.winnerDecided = true;
  clearInterval(S.timer.intervalId);
  showRoundResult('pass', payload.passedBy, payload.correctAnswers || []);
}

function logGuess(who, name, correct) {
  const log = document.getElementById('guessLog');
  const div = document.createElement('div');
  div.className = 'guess-log-item ' + (correct ? 'correct' : 'wrong');
  div.innerHTML = `<b>${esc(who)}:</b> ${esc(name)} ${correct ? '✅' : '❌'}`;
  log.prepend(div);
}

// ── Durdur Butonu Modu ──────────────────────────────────
duelBind('btnBuzz', 'click', () => {
  if (S.phase !== 'guessing' || S.settings.mode !== 'buzzer' || S.round.winnerDecided) return;
  document.getElementById('btnBuzz').disabled = true;
  const payload = { time: Date.now() };
  if (S.role === 'host') {
    handleIncomingBuzz('host');
  } else {
    FZRoom.send('buzz', payload);
    setStatusMsg(document.getElementById('buzzerStatusMsg'), 'Buzzer gönderildi, bekleniyor…');
  }
});

function handleIncomingBuzz(who) {
  if (S.phase !== 'guessing' || S.settings.mode !== 'buzzer' || S.round.winnerDecided || S.round.buzzWinner) return;
  S.round.buzzWinner = who;
  S.round.buzzerAnswerer = who;
  const resultPayload = { winner: who };
  FZRoom.send('buzz-result', resultPayload);
  handleBuzzResult(resultPayload);
}

function handleBuzzResult(payload) {
  S.round.buzzWinner = payload.winner;
  S.round.buzzerAnswerer = payload.winner;
  const iAmWinner = (S.role === 'host' && payload.winner === 'host') || (S.role === 'guest' && payload.winner === 'guest');
  document.getElementById('btnBuzz').style.display = 'none';
  if (iAmWinner) {
    document.getElementById('buzzerAnswerRow').style.display = 'block';
    setStatusMsg(document.getElementById('buzzerStatusMsg'), '🛑 Sen bastın! Cevabını yaz.');
    document.getElementById('buzzerGuessInput').focus();
  } else {
    setStatusMsg(document.getElementById('buzzerStatusMsg'), '🛑 Rakibin bastı, cevaplıyor…');
  }
}

let buzzerGuessInput, buzzerGuessSuggestions;
duelBind('buzzerGuessInput', 'input', () => {
  const q = buzzerGuessInput.value.trim();
  if (!q) { buzzerGuessSuggestions.innerHTML = ''; return; }
  const matches = searchDuelloPlayers(q);
  buzzerGuessSuggestions.innerHTML = matches.some(p => normalizeSearch(p.name) === normalizeSearch(q)) ? ''
    : matches.map(p => `<div class="suggestion-item" data-name="${esc(p.name)}">${esc(p.name)} <small>(${esc(p.club)})</small></div>`).join('');
});
duelBind('buzzerGuessSuggestions', 'click', (e) => {
  const item = e.target.closest('.suggestion-item');
  if (!item) return;
  buzzerGuessInput.value = item.dataset.name;
  buzzerGuessSuggestions.innerHTML = '';
});

duelBind('btnSubmitBuzzerGuess', 'click', () => {
  if (S.phase !== 'guessing' || S.round.buzzerAnswerer !== S.role) return;
  const name = buzzerGuessInput.value.trim();
  if (!name) return;
  document.getElementById('buzzerAnswerRow').style.display = 'none';
  const payload = { name, answerer: S.round.buzzerAnswerer };
  if (S.role === 'host') {
    handleBuzzerGuess('host', name);
  } else {
    FZRoom.send('buzzer-guess', payload);
  }
});

function handleBuzzerGuess(who, name) {
  // Sadece host çalıştırır
  if (S.phase !== 'guessing' || S.settings.mode !== 'buzzer' || S.round.winnerDecided || S.round.buzzerAnswerer !== who) return;
  S.round.buzzerTried = S.round.buzzerTried || [];
  if (S.round.buzzerTried.includes(who)) return;
  S.round.buzzerTried.push(who);
  const correct = S.round.validAnswers.some(p => normalizeSearch(p.name) === normalizeSearch(name));
  logGuess(who === 'host' ? 'Sen' : 'Rakip', name, correct);

  if (correct) {
    S.round.winnerDecided = true;
    finalizeRoundWinner(who, name);
    FZRoom.send('buzzer-guess-result', { correct: true, name, answerer: who });
    return;
  }

  // Yanlış cevap: sıradaki oyuncuya (diğer oyuncuya) cevap hakkı geç
  const other = who === 'host' ? 'guest' : 'host';
  const alreadyTriedOther = S.round.buzzerTried.includes(other);
  FZRoom.send('buzzer-guess-result', { correct: false, name, answerer: who, nextAnswerer: alreadyTriedOther ? null : other });

  if (alreadyTriedOther) {
    // İkisi de denedi, tur biter
    S.round.winnerDecided = true;
    clearInterval(S.timer.intervalId);
    const answers = S.round.validAnswers.map(p => p.name);
    FZRoom.send('round-timeout', { correctAnswers: answers });
    handleRoundTimeout({ correctAnswers: answers });
  } else {
    S.round.buzzerAnswerer = other;
    handleBuzzerGuessResult({ correct: false, name, answerer: who, nextAnswerer: other });
  }
}

function handleBuzzerGuessResult(payload) {
  if (!payload.correct) {
    S.round.buzzerAnswerer = payload.nextAnswerer;
    if (payload.nextAnswerer) {
      const iAmNext = (S.role === 'host' && payload.nextAnswerer === 'host') || (S.role === 'guest' && payload.nextAnswerer === 'guest');
      if (iAmNext) {
        document.getElementById('buzzerAnswerRow').style.display = 'block';
        setStatusMsg(document.getElementById('buzzerStatusMsg'), '❌ Rakibin yanlış bildi! Şimdi sıra sende.');
        document.getElementById('buzzerGuessInput').focus();
      } else {
        setStatusMsg(document.getElementById('buzzerStatusMsg'), '❌ Yanlış bildin, rakibine sıra geçti.');
      }
    }
  }
}

// ── Tur Sonucu ──────────────────────────────────────────
function showRoundResult(winner, playerName, correctAnswers) {
  S.phase = 'result';
  const icon = document.getElementById('resultIcon');
  const title = document.getElementById('resultTitle');
  const subtitle = document.getElementById('resultSubtitle');

  if (winner === 'you') { icon.textContent = '🏆'; title.textContent = 'Turu Kazandın!'; subtitle.textContent = `Doğru cevap: ${playerName}`; }
  else if (winner === 'opp') { icon.textContent = '😔'; title.textContent = 'Rakibin Kazandı'; subtitle.textContent = `Doğru cevap: ${playerName}`; }
  else if (winner === 'pass') { icon.textContent = '⏭️'; title.textContent = 'Tur Pas Geçildi'; subtitle.textContent = `${playerName === 'host' ? 'Sen' : 'Rakibin'} turu kapattı.`; }
  else { icon.textContent = '⏱️'; title.textContent = 'Süre Doldu!'; subtitle.textContent = 'Kimse doğru bilemedi.'; }

  const cardEl = document.getElementById('resultPlayerCard');
  const p = (winner === 'you' || winner === 'opp') ? getDuelloPlayerByName(playerName) : null;
  if (p) {
    const rating = !p.legacy && window.FZPool ? FZPool.ratingOf(p) : null;
    const photo = p.imageId ? `<img src="${getPlayerImageUrl(p.imageId)}" alt="" style="width:100%;height:100%;object-fit:cover;border-radius:50%;">` : '👤';
    cardEl.style.display = 'flex';
    cardEl.style.cssText = 'display:flex;align-items:center;gap:12px;justify-content:center;margin:0.75rem 0;';
    cardEl.innerHTML = `
      <div style="width:56px;height:56px;border-radius:50%;overflow:hidden;background:var(--bg-secondary);display:flex;align-items:center;justify-content:center;border:2px solid var(--accent-gold);font-size:1.6rem;position:relative;">
        ${photo}
      </div>
      <div style="text-align:left;">
        <div style="font-weight:800;">${esc(p.name)}</div>
        <div style="font-size:0.78rem;color:var(--text-muted);">${p.legacy ? 'Kariyer arşivi' : esc(p.club)} ${rating != null ? '· Reyting ' + rating : ''}</div>
      </div>`;
  } else {
    cardEl.style.display = 'none';
    cardEl.innerHTML = '';
  }

  const box = document.getElementById('validAnswersBox');
  const shown = correctAnswers.slice(0, 8);
  box.textContent = `Geçerli cevaplardan bazıları: ${shown.join(', ')}${correctAnswers.length > 8 ? ` ve ${correctAnswers.length - 8} kişi daha` : ''}`;

  document.getElementById('btnNextRound').disabled = false;
  document.getElementById('btnNextRound').innerHTML = S.role === 'host'
    ? '<i class="fas fa-arrow-right"></i> Sıradaki Tur'
    : '<i class="fas fa-arrow-right"></i> Hazırım, Başlat!';
  document.getElementById('nextRoundWaitMsg').textContent = '';

  updateScoreboard();
  showScreen('screenRoundResult');
}

duelBind('btnNextRound', 'click', () => {
  if (S.phase !== 'result') return;
  if (S.role === 'host') {
    nextRound();
  } else {
    setStatusMsg(document.getElementById('pickStatusMsg'), '');
    document.getElementById('btnNextRound').disabled = true;
    document.getElementById('nextRoundWaitMsg').textContent = 'Rakibin sıradaki turu başlatmasını bekliyorsun…';
  }
});

// ── Oyun Sonu ───────────────────────────────────────────
function showGameOver() {
  if (!['result', 'finished'].includes(S.phase) || S.roundNum < S.settings.rounds) return;
  S.phase = 'finished';
  clearInterval(S.timer.intervalId);
  document.getElementById('scoreboardBar').style.display = 'none';
  const icon = document.getElementById('gameoverIcon');
  const title = document.getElementById('gameoverTitle');
  if (S.scores.you > S.scores.opp) {
    icon.textContent = '🎉'; title.textContent = 'Kazandın!';
  }
  else if (S.scores.you < S.scores.opp) { icon.textContent = '😔'; title.textContent = 'Kaybettin'; }
  else { icon.textContent = '🤝'; title.textContent = 'Berabere!'; }
  document.getElementById('finalScoreYou').textContent = S.scores.you;
  document.getElementById('finalScoreOpp').textContent = S.scores.opp;
  showScreen('screenGameOver');
  recordDuelResult();
}

async function recordDuelResult() {
  if (S.phase !== 'finished' || !S.resultRound || S.resultSent || S.resultPending) return;
  if ((FZAccount.current()?.username || null) !== S.resultOwner) return;
  const epoch = duelEpoch;
  S.resultPending = true;
  const outcome = S.scores.you > S.scores.opp ? 'win' : S.scores.you < S.scores.opp ? 'loss' : 'draw';
  try {
    await FZAccount.submitResult({ roundId: S.resultRound, outcome, attempts: Math.min(10, S.settings.rounds) });
    if (epoch === duelEpoch) {
      S.resultSent = true;
      document.getElementById('duelResultStatus').textContent = 'Sonuç hesabına kaydedildi. Puanı sunucu belirler.';
    }
  } catch (_) {
    if (epoch === duelEpoch) document.getElementById('duelResultStatus').textContent = 'Sonuç kaydedilemedi. Tekrar kaydet düğmesini kullan.';
  } finally { if (epoch === duelEpoch) S.resultPending = false; }
}

function leaveGame() {
  duelEpoch++;
  clearInterval(S.timer.intervalId);
  clearTimeout(duelCopyTimer);
  FZRoom.close();
  S.role = null; S.roomCode = null; S.phase = 'landing';
  S.roundNum = 0; S.scores = { you: 0, opp: 0 }; S.usedAnswers.clear();
  S.resultRound = null; S.resultOwner = null; S.resultSent = false; S.resultPending = false;
  S.round = { myClub: null, oppClub: null, clubA: null, clubB: null, validAnswers: [], winnerDecided: false, buzzWinner: null, buzzerAnswerer: null };
  S.timer = { intervalId: null, endsAt: 0 };
  document.getElementById('roomBadge').style.display = 'none';
  document.getElementById('scoreboardBar').style.display = 'none';
  document.getElementById('settingsGrid').style.display = 'none';
  document.getElementById('btnStartGame').style.display = 'none';
  document.getElementById('btnStartGame').disabled = false;
  document.getElementById('btnCopyCode').textContent = 'Kopyala';
  document.getElementById('guestJoinedHint').textContent = 'Arkadaşının katılması bekleniyor…';
  document.getElementById('disconnectBanner')?.remove();
  ['clubSuggestions', 'guessSuggestions', 'buzzerGuessSuggestions', 'guessLog'].forEach(id => { document.getElementById(id).innerHTML = ''; });
  ['clubPickInput', 'guessInput', 'buzzerGuessInput', 'joinCodeInput'].forEach(id => { document.getElementById(id).value = ''; });
  showScreen('screenLanding');
}

duelReady.then(() => {
  duelIdentity = window.FZAccount?.current()?.username || null;
  landingStatusMsg = document.getElementById('landingStatusMsg');
  document.getElementById('joinCodeInput').maxLength = 8;
  clubPickInput = document.getElementById('clubPickInput');
  clubSuggestions = document.getElementById('clubSuggestions');
  guessInput = document.getElementById('guessInput');
  guessSuggestions = document.getElementById('guessSuggestions');
  buzzerGuessInput = document.getElementById('buzzerGuessInput');
  buzzerGuessSuggestions = document.getElementById('buzzerGuessSuggestions');
  const leave = document.createElement('button');
  leave.id = 'duelLeaveBtn'; leave.className = 'btn-secondary btn-sm';
  leave.textContent = 'Odadan Ayrıl / Yeni Oyun';
  leave.addEventListener('click', leaveGame);
  document.querySelector('.game-nav-right')?.appendChild(leave);
  const status = document.createElement('p');
  status.id = 'duelResultStatus'; status.setAttribute('role', 'status');
  status.textContent = 'Peer oyunları tarayıcıda doğrulanır; hileye karşı garantili değildir.';
  document.getElementById('screenGameOver').appendChild(status);
  const retry = document.createElement('button');
  retry.id = 'duelRetryResultBtn'; retry.className = 'btn-secondary'; retry.textContent = 'Sonucu tekrar kaydet';
  retry.addEventListener('click', recordDuelResult);
  document.getElementById('screenGameOver').appendChild(retry);
  document.querySelectorAll('a[href="duello.html"]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); leaveGame(); }));
  window.addEventListener('pagehide', leaveGame);
  window.addEventListener('fz:account-change', () => {
    const identity = FZAccount.current()?.username || null;
    if (identity === duelIdentity) return; // balance refresh is not an identity switch
    duelIdentity = identity;
    leaveGame(); setStatusMsg(landingStatusMsg, 'Hesap değişti. Yeni oyun başlat.');
  });
});
