// =============================================
// FUT TAHMIN - YILDIZ TAHMİNİ - OYUN MANTIĞI
// =============================================

class YildizTahmini {
  constructor() {
    this.difficulty = 'normal';
    this.league = 'all';
    this.imageMode = true;
    this.dailyOnly = Boolean(document.body?.dataset?.dailyGame === 'true');
    this.isDailyMode = this.dailyOnly;
    this.dailyState = null;
    this._dailyTimer = null;
    this.mysteryPlayer = null;
    this.guesses = [];
    this.hintsUsed = new Set();
    this.revealedInfo = new Set(); // Açılan bilgi kartları
    this.gameOver = false;
    this.won = false;
    this.wrongGuesses = 0;
    this.score = 0;
    this.sessionScore = 0;
    this.streak = 0;
    this.roundId = null;
    this.starting = false;
    this.settling = false;
    this._generation = 0;
    this._seenMemory = new Map();
    this._shuffleBags = new Map();
    this._failedPhotos = new Set();
    this._photoRecoveryAttempt = 0;
    this._submittedRounds = new Set();

    this.settings = {
      easy:    { maxGuesses: 10, maxHints: 4 },
      normal:  { maxGuesses: 8,  maxHints: 3 },
      hard:    { maxGuesses: 6,  maxHints: 2 },
      extreme: { maxGuesses: 5,  maxHints: 1 }
    };

    // İlk bakışta yüz ayrıntısını gizler; her hatalı tahminle kademeli açılır.
    this.blurLevels = [24, 18, 13, 9, 6, 4, 2, 0];
    // Canvas pixel widths control visual difficulty, not answer secrecy.
    // The browser still receives player records and image URLs; this is not anti-cheat.
    this.canvasSteps = [34, 52, 78, 118, 185, 300, 440, 500];

    // Görsel önbelleği (imageId -> yüklenmiş Image)
    this._imgCache = {};
    this._canvas = null;
    this._ctx = null;

    // DOM Elementleri
    this.els = {};
  }

  // ─── BAŞLATMA ──────────────────────────────
  async init() {
    this.cacheDOMElements();
    await window.FZPlayers?.ready;
    this.populateLeagues();
    this.readUrlParams();
    if (this.isDailyMode && !this.dailyOnly && typeof location.replace === 'function') {
      location.replace('gunluk-tahmin.html');
      return;
    }
    // Free play opens on a useful league chunk; the daily game always uses
    // the complete hard/extreme catalogue and has no user-selectable filter.
    if (!this.isDailyMode && !new URLSearchParams(location.search).get('league') && this.els.leagueSelect?.querySelector('option[value="Süper Lig"]')) {
      this.league = 'Süper Lig';
      this.els.leagueSelect.value = this.league;
    }
    if (this.isDailyMode) this.league = 'all';
    this.loadStats();
    this.bindEvents();
    this.updateScoreDisplay();
    this.startNewGame();
    this._identity = window.FZAccount?.current()?.username || null;
    window.addEventListener('fz:account-change', () => {
      const identity = window.FZAccount?.current()?.username || null;
      // A balance refresh also emits this event; it must not cancel the winning round.
      if (identity === this._identity) return;
      this._identity = identity;
      this._generation++;
      this.roundId = null;
      this.gameOver = true;
      this.starting = false;
      this.settling = false;
      this._seenMemory.clear();
      this.streak = 0;
      this.sessionScore = 0;
      this.score = 0;
      this.closeModals();
      this.setControlsDisabled(true);
      this.updateScoreDisplay();
      this.setStatus('Hesap değişti. Yeni bir tur başlatın.', true);
    });
    window.addEventListener('fz:store-error', () => this.setStatus('Sunucuya durum kaydedilemedi. Tekrar geçmişi bu oturumda korunuyor; sayfayı kapatmadan bağlantıyı kontrol edin.', this.gameOver && !this.settling));
  }

  /** Lig seçiciyi veritabanındaki liglerle doldurur. */
  populateLeagues() {
    const sel = this.els.leagueSelect;
    if (!sel || typeof PLAYERS === 'undefined') return;
    const leagues = (window.FZPlayers?.index?.leagues || []).map(item => item.league).sort((a, b) => a.localeCompare(b, 'tr'));
    sel.innerHTML = '<option value="all">🌍 Tüm Ligler</option>' +
      leagues.map(l => `<option value="${this.escapeHtml(l)}">${this.escapeHtml(l)}</option>`).join('');
    this._searchIndex = PLAYERS.filter(player => player.dataStatus === 'snapshot' && !player.retired)
      .map(player => ({ player, normalizedName: normalizeSearch(player.name) }));
  }

  /** Zorluk + lig filtresine göre gizli oyuncu havuzu (şöhret tabanlı). */
  getMysteryPool() {
    if (typeof FZPool !== 'undefined' && FZPool.forGuess) {
      const pool = FZPool.forGuess(this.difficulty, this.league);
      return pool || [];
    }
    // Yedek: eski zorluk alanı
    return getPlayersByDifficulty(this.difficulty).filter(p => this.league === 'all' || p.league === this.league);
  }

  escapeHtml(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    }[char]));
  }

  // ─── TEKRAR ETMEYEN HAVUZ ───────────────────
  // "Sürekli aynı oyuncular geliyor" sorunu: rastgele seçim havuz küçükse
  // aynı isimleri sık sık tekrar eder. Bunun yerine her zorluk+lig
  // kombinasyonu için "son görülenler" listesi tutulur (FZStore) ve
  // havuz tükenene kadar tekrar seçilmezler; tükenince liste sıfırlanır.
  seenKey() {
    return `fz_bag_v1_${this.imageMode ? 'image' : 'text'}_${this.difficulty}_${normalizeSearch(this.league)}`;
  }

  loadSeen() {
    if (this._seenMemory.has(this.seenKey())) return new Set(this._seenMemory.get(this.seenKey()));
    try {
      const saved = JSON.parse(window.FZStore.getItem(this.seenKey()) || '[]');
      return new Set(Array.isArray(saved) ? saved.filter(Number.isSafeInteger) : []);
    } catch (e) { return new Set(); }
  }

  saveSeen(set) {
    this._seenMemory.set(this.seenKey(), new Set(set));
    try {
      // Complete cycle: do not truncate large pools.
      const arr = [...set];
      window.FZStore.setItem(this.seenKey(), JSON.stringify(arr));
    } catch (e) {}
  }

  pickRandomNoRepeat(pool) {
    if (!pool.length) return null;
    const available = new Map(pool.map(player => [player.id, player]));
    let bag = this._shuffleBags.get(this.seenKey());
    if (!bag) {
      try { bag = JSON.parse(window.FZStore.getItem(this.seenKey()) || 'null'); } catch (_) { bag = null; }
    }
    let remaining = Array.isArray(bag?.remaining) ? bag.remaining.filter(id => available.has(id)) : [];
    const lastId = Number.isSafeInteger(bag?.lastId) ? bag.lastId : null;
    if (!remaining.length) {
      remaining = [...available.keys()];
      for (let index = remaining.length - 1; index > 0; index -= 1) {
        const swap = Math.floor(Math.random() * (index + 1));
        [remaining[index], remaining[swap]] = [remaining[swap], remaining[index]];
      }
      if (remaining.length > 1 && remaining[remaining.length - 1] === lastId) {
        [remaining[remaining.length - 1], remaining[0]] = [remaining[0], remaining[remaining.length - 1]];
      }
    }
    const id = remaining.pop();
    bag = { remaining, lastId: id };
    this._shuffleBags.set(this.seenKey(), bag);
    try { window.FZStore.setItem(this.seenKey(), JSON.stringify(bag)); } catch (_) { /* In-memory bag remains authoritative for this page. */ }
    return available.get(id) || null;
  }

  pickDailyFromPool(pool) {
    if (!pool.length) return null;
    const today = new Date().toISOString().slice(0, 10);
    let hash = 0;
    for (const char of today + String(this.league || 'all') + String(this.difficulty || 'normal')) {
      hash = ((hash << 5) - hash) + char.charCodeAt(0);
      hash |= 0;
    }
    const sorted = pool.slice().sort((left, right) => left.id - right.id);
    return sorted[Math.abs(hash) % sorted.length];
  }

  pickSeededFromPool(pool, seed) {
    if (!pool.length || typeof seed !== 'string' || !seed) return null;
    let hash = 2166136261;
    for (const char of seed) {
      hash ^= char.charCodeAt(0);
      hash = Math.imul(hash, 16777619);
    }
    const sorted = pool.slice().sort((left, right) => left.id - right.id);
    return sorted[(hash >>> 0) % sorted.length];
  }

  cacheDOMElements() {
    const q = id => document.getElementById(id);
    this.els = {
      playerImage:      q('playerImage'),
      playerSilhouette: q('playerSilhouette'),
      imageContainer:   q('imageContainer'),
      blurOverlay:      q('blurOverlay'),
      blurLevelText:    q('blurLevelText'),
      searchInput:      q('searchInput'),
      searchDropdown:   q('searchDropdown'),
      guessBtn:         q('guessBtn'),
      passBtn:          q('passBtn'),
      guessHistory:     q('guessHistory'),
      guessCounter:     q('guessCounter'),
      hintButtons:      document.querySelectorAll('.hint-btn'),
      infoCards:        document.querySelectorAll('.info-card'),
      scoreDisplay:     q('scoreDisplay'),
      streakDisplay:    q('streakDisplay'),
      sessionScoreDisplay: q('sessionScoreDisplay'),
      diffBtns:         document.querySelectorAll('.diff-btn'),
      imageModeToggle:  q('imageModeToggle'),
      leagueSelect:     q('leagueSelect'),
      gameStatus:       q('gameStatus'),
      winModal:         q('winModal'),
      loseModal:        q('loseModal'),
      newGameBtns:      document.querySelectorAll('.new-game-btn'),
      guessCounterText: q('guessCounterText'),
      dailyBadge:       q('dailyBadge'),
      dailyResultModal: q('dailyResultModal'),
      dailyCountdown:   q('dailyCountdown'),
      dailyCountdownValue: q('dailyCountdownValue'),
      progressBar:      q('progressBar')
    };
  }

  readUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const mode = params.get('mode') || 'random';
    const diff = params.get('diff') || 'normal';

    this.isDailyMode = this.dailyOnly || mode === 'daily';
    if (this.isDailyMode && this.els.dailyBadge) {
      this.els.dailyBadge.style.display = 'inline-flex';
    }

    const validDiffs = ['easy', 'normal', 'hard', 'extreme'];
    this.difficulty = validDiffs.includes(diff) ? diff : 'normal';

    // Seçili zorluk butonunu işaretle
    this.els.diffBtns.forEach(btn => {
      btn.classList.toggle('active', btn.dataset.diff === this.difficulty);
    });
  }

  bindEvents() {
    // Zorluk seçimi
    this.els.diffBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        if (this.starting || this.settling) return;
        this.els.diffBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.difficulty = btn.dataset.diff;
        this.startNewGame();
      });
    });

    // Resim modu toggle
    if (this.els.imageModeToggle) {
      this.els.imageModeToggle.addEventListener('change', () => {
        this.imageMode = this.els.imageModeToggle.checked;
          if (!this.starting && !this.settling) this.startNewGame();
      });
    }

    // Lig seçici
    if (this.els.leagueSelect) {
      this.els.leagueSelect.addEventListener('change', () => {
        if (this.starting || this.settling) return;
        this.league = this.els.leagueSelect.value || 'all';
        this.startNewGame();
      });
    }

    // Arama inputu
    if (this.els.searchInput) {
      this.els.searchInput.addEventListener('input', () => this.handleSearchInput());
      this.els.searchInput.addEventListener('keydown', e => this.handleSearchKeydown(e));
      document.addEventListener('click', e => {
        if (!e.target.closest('.search-wrapper')) this.closeDropdown();
      });
    }

    // Tahmin butonu
    if (this.els.guessBtn) {
      this.els.guessBtn.addEventListener('click', () => this.submitGuess());
    }

    // Pas butonu — bu oyuncuyu bilemedin, yenisine geç (ceza yok, seri bozulmaz)
    if (this.els.passBtn) {
      this.els.passBtn.addEventListener('click', () => this.passRound());
    }

    // İpucu butonları
    this.els.hintButtons.forEach((btn, i) => {
      btn.addEventListener('click', () => this.useHint(i));
    });

    // Yeni oyun butonları
    this.els.newGameBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        this.closeModals();
        this.startNewGame();
      });
    });
  }

  // ─── YENİ OYUN ─────────────────────────────
  async startNewGame({ reuseRound = false } = {}) {
    if (this.starting || this.settling) return;
    const generation = ++this._generation;
    this.starting = true;
    this.gameOver = true;
    if (!reuseRound) {
      this.roundId = null;
      this._photoRecoveryAttempt = 0;
    }
    this.mysteryPlayer = null;
    this.guesses = [];
    this.hintsUsed = new Set();
    this.revealedInfo = new Set();
    this.setControlsDisabled(true);
    this.closeDropdown();
    this.closeModals();
    this.resetInfoCards();
    this.resetHintButtons();
    this.clearGuessHistory();
    try {
      // The dedicated daily page needs the complete global hard/extreme pool
      // before applying its server-issued seed. Free play remains lazy.
      if (this.isDailyMode) {
        await window.FZPlayers?.loadAll?.();
      } else {
        const firstLeague = this.league === 'all' ? window.FZPlayers?.index?.leagues?.[0]?.league : this.league;
        await window.FZPlayers?.load(firstLeague || this.league);
        if (this.league === 'all') window.FZPlayers?.loadAll?.().then(() => {
          this._searchIndex = PLAYERS.map(player => ({ player, normalizedName: normalizeSearch(player.name) }));
        }).catch(() => {});
      }
      if (generation !== this._generation) return;
      this._searchIndex = PLAYERS.map(player => ({ player, normalizedName: normalizeSearch(player.name) }));
    } catch (error) {
      this.starting = false;
      this.setStatus(`Oyuncu verisi yüklenemedi: ${error.message}`, true);
      this.setControlsDisabled(true);
      return;
    }
    let dailyResult = null;
    if (!reuseRound && this.isDailyMode) {
      try {
        if (window.FZStore?.online === false) throw new Error('Günlük Tahmin, oyun sitesinin çevrimiçi sürümünde çalışır.');
        if (!window.FZAccount?.startDailyGame) throw new Error('Günlük Tahmin başlatılamadı.');
        this.setStatus('Günlük oyun hazırlanıyor…');
        dailyResult = await window.FZAccount.startDailyGame();
        if (generation !== this._generation) return;
        if (!dailyResult?.ok || !dailyResult.round?.id || !['hard', 'extreme'].includes(dailyResult.round.difficulty) || !dailyResult.daily?.seed) throw new Error(dailyResult?.error || 'Günlük oyun başlatılamadı.');
        this.roundId = dailyResult.round.id;
        this.difficulty = dailyResult.round.difficulty;
        this.dailyState = dailyResult;
        this.startDailyCountdown(dailyResult.daily);
      } catch (error) {
        if (generation !== this._generation) return;
        this.starting = false;
        this.setStatus(`Günlük oyun başlatılamadı: ${error.message}`, true);
        this.setControlsDisabled(true);
        return;
      }
    }
    const fullPool = this.getMysteryPool();
    const pool = this.imageMode
      ? fullPool.filter(player => getPlayerPhotoUrl(player) && !this._failedPhotos.has(player.id))
      : fullPool;
    if (!pool.length) {
      this.starting = false;
      this.setStatus(this.imageMode
        ? 'Bu filtrede doğrulanmış fotoğraf bulunmuyor. Resimli Modu kapatın veya başka bir lig/zorluk seçin.'
        : 'Bu lig ve zorluk için doğrulanabilir kadro kaydı yok. Başka filtre seçin.');
      this.setControlsDisabled(true);
      return;
    }
    if (!reuseRound && !this.isDailyMode) {
      try {
        if (!window.FZAccount?.startGame) throw new Error('Oyun sunucusu hazır değil.');
        this.setStatus('Tur sunucuda başlatılıyor…');
        const result = await window.FZAccount.startGame('oyuncu-tahmini', this.difficulty);
        if (generation !== this._generation) return;
        if (!result?.ok || !result.round?.id) throw new Error(result?.error || 'Tur başlatılamadı.');
        this.roundId = result.round.id;
      } catch (error) {
        if (generation !== this._generation) return;
        this.starting = false;
        this.setStatus(`Tur başlatılamadı: ${error.message}`, true);
        this.setControlsDisabled(true);
        return;
      }
    }
    this.starting = false;
    if (this.isDailyMode) {
      this.mysteryPlayer = this.pickSeededFromPool(pool, this.dailyState?.daily?.seed);
    } else {
      // Select uniformly from the eligible roster. `pickRandomNoRepeat` keeps
      // a separate cycle per difficulty and league so a player cannot recur
      // until every other eligible player has appeared.
      this.mysteryPlayer = this.pickRandomNoRepeat(pool);
    }

    this.gameOver = false;
    this.won = false;
    this.wrongGuesses = 0;
    this.score = this.getBaseScore();
    this.selectedPlayerId = null;
    this.roundHints = getPlayerHints(this.mysteryPlayer, this.difficulty, { league: this.league });

    if (this.isDailyMode && this.dailyState?.locked) {
      this.gameOver = true;
      this.won = this.dailyState.round.outcome === 'win';
      this.wrongGuesses = this.won ? Math.max(0, (this.dailyState.round.attempts || 1) - 1) : this.getCurrentSettings().maxGuesses;
      this.updateImageDisplay();
      this.clearBlur();
      this.updateGuessCounter();
      this.updateProgressBar();
      this.setControlsDisabled(true);
      this.setStatus('Bugünkü günlük oyun tamamlandı. Yarın tekrar gel.');
      this.showDailyResultModal(this.dailyState.round.outcome);
      return;
    }

    this.updateImageDisplay();
    this.updateBlur();
    this.resetInfoCards();
    this.resetHintButtons();
    this.clearGuessHistory();
    this.updateGuessCounter();
    this.updateProgressBar();
    this.updateHintButtonStates();

    if (this.els.searchInput) {
      this.els.searchInput.value = '';
      this.els.searchInput.disabled = false;
    }
    if (this.els.guessBtn) this.els.guessBtn.disabled = false;
    if (this.els.passBtn) this.els.passBtn.disabled = false;
    this.setControlsDisabled(false);
    this.setStatus(window.FZStore?.online
      ? 'Tur hazır. Puanın ve geçmişin sunucuda saklanır.'
      : 'Misafir modu: hesap olmadan oynuyorsun. Skor ve geçmiş bu sayfa kapatılınca silinir.');

    this.updateScoreDisplay();
    this.closeModals();
  }

  getBaseScore() {
    return 0; // Only the acknowledged server result supplies a score.
  }

  startDailyCountdown(daily) {
    const output = this.els.dailyCountdownValue;
    const container = this.els.dailyCountdown;
    const resetAt = Number(daily?.nextResetAt);
    const serverTime = Number(daily?.serverTime);
    if (!output || !Number.isFinite(resetAt) || !Number.isFinite(serverTime)) return;
    const offset = serverTime - Date.now();
    if (this._dailyTimer && typeof clearInterval === 'function') clearInterval(this._dailyTimer);
    const tick = () => {
      const seconds = Math.max(0, Math.ceil((resetAt - (Date.now() + offset)) / 1000));
      const h = String(Math.floor(seconds / 3600)).padStart(2, '0');
      const m = String(Math.floor(seconds % 3600 / 60)).padStart(2, '0');
      const s = String(seconds % 60).padStart(2, '0');
      output.textContent = `${h}:${m}:${s}`;
      container?.classList?.toggle('is-resetting', seconds === 0);
      if (seconds === 0) {
        if (this._dailyTimer && typeof clearInterval === 'function') clearInterval(this._dailyTimer);
        if (typeof globalThis.location?.reload === 'function') globalThis.location.reload();
      }
    };
    tick();
    if (typeof setInterval === 'function') this._dailyTimer = setInterval(tick, 1000);
  }

  getCurrentSettings() {
    if (this.isDailyMode) return { maxGuesses: 6, maxHints: 2 };
    return this.settings[this.difficulty] || this.settings.normal;
  }

  // ─── TAHMİN ────────────────────────────────
  submitGuess() {
    if (this.gameOver || this.starting || this.settling || !this.roundId || !this.mysteryPlayer) return;
    const inputVal = this.els.searchInput?.value?.trim();
    if (!inputVal) {
      this.showToast('Lütfen bir oyuncu seçin', 'warning');
      return;
    }

    const selected = PLAYERS.find(p => p.id === this.selectedPlayerId);
    const guessedPlayer = selected && normalizeSearch(selected.name) === normalizeSearch(inputVal) ? selected : getPlayerByName(inputVal);
    if (!guessedPlayer) {
      this.showToast('Oyuncu bulunamadı veya aynı adlı birden fazla oyuncu var. Takım bilgisiyle listeden seçin.', 'error');
      return;
    }

    if (this.guesses.find(g => g.player.id === guessedPlayer.id)) {
      this.showToast('Bu oyuncuyu zaten tahmin ettin!', 'warning');
      return;
    }

    const comparison = this.compareAttributes(guessedPlayer, this.mysteryPlayer);
    const isCorrect = guessedPlayer.id === this.mysteryPlayer.id;

    this.guesses.push({ player: guessedPlayer, comparison, isCorrect });

    if (isCorrect) {
      this.handleWin();
    } else {
      this.wrongGuesses++;
      this.updateBlur();
      this.updateProgressBar();
      this.checkAutoReveal(comparison);
		  this.updateHintButtonStates();

      const { maxGuesses } = this.getCurrentSettings();
      if (this.wrongGuesses >= maxGuesses) {
        this.handleLose();
      }
    }

    this.addGuessRow(guessedPlayer, comparison, isCorrect);
    this.updateGuessCounter();

    if (this.els.searchInput) {
      this.els.searchInput.value = '';
      this.selectedPlayerId = null;
      this.closeDropdown();
    }
  }

  // ─── KARŞILAŞTIRMA ─────────────────────────
  compareAttributes(guessed, mystery) {
    return {
      nationality: this.compareNationality(guessed.nationality, mystery.nationality),
      position:    this.compareExact(guessed.positionGroup || POSITION_GROUPS[guessed.position], mystery.positionGroup || POSITION_GROUPS[mystery.position]),
      club:        this.compareExact(guessed.club, mystery.club),
      league:      this.compareExact(guessed.league, mystery.league),
      age:         this.compareNumeric(guessed.age, mystery.age, 2),
      marketValue: this.compareNumeric(guessed.marketValue, mystery.marketValue, 25)
    };
  }

  compareNationality(a, b) {
    if (a === b) return { result: 'exact', arrow: '' };
    if (CONTINENTS[a] && CONTINENTS[a] === CONTINENTS[b])
      return { result: 'close', arrow: '' };
    return { result: 'none', arrow: '' };
  }

  comparePosition(a, b) {
    if (a === b) return { result: 'exact', arrow: '' };
    if (POSITION_GROUPS[a] && POSITION_GROUPS[a] === POSITION_GROUPS[b])
      return { result: 'close', arrow: '' };
    return { result: 'none', arrow: '' };
  }

  compareExact(a, b) {
    if (a == null || b == null || a === '' || b === '') return { result: 'unknown', arrow: '' };
    return { result: a === b ? 'exact' : 'none', arrow: '' };
  }

  compareNumeric(guessedVal, mysteryVal, tolerance) {
    if (!Number.isFinite(guessedVal) || !Number.isFinite(mysteryVal)) return { result: 'unknown', arrow: '' };
    const diff = mysteryVal - guessedVal;
    const arrow = diff > 0 ? '↑' : diff < 0 ? '↓' : '';
    if (diff === 0) return { result: 'exact', arrow: '' };
    if (Math.abs(diff) <= tolerance) return { result: 'close', arrow };
    return { result: 'none', arrow };
  }

  // ─── BİLGİ KARTI OTO-AÇMA ──────────────────
  checkAutoReveal(comparison) {
    if (comparison.nationality.result === 'exact') this.revealInfo('nationality');
    if (comparison.position.result === 'exact')    this.revealInfo('position');
    if (comparison.club.result === 'exact')         this.revealInfo('club');
    if (comparison.league.result === 'exact')       this.revealInfo('league');
    if (comparison.age.result === 'exact')          this.revealInfo('age');
    if (comparison.marketValue.result === 'exact')  this.revealInfo('marketValue');
  }

  revealInfo(key) {
    if (this.revealedInfo.has(key)) return;
    this.revealedInfo.add(key);
    const card = document.querySelector(`.info-card[data-key="${key}"]`);
    if (!card) return;

    const p = this.mysteryPlayer;
    const valueMap = {
      nationality: `${p.flag} ${p.nationality}`,
      position:    `${p.positionGroup || POSITION_LABELS[p.position] || p.position}`,
      club:        `${p.club}`,
      league:      `${p.league}`,
      age:         `${p.age} yaş`,
      marketValue: this.formatMarketValue(p)
    };

    const valueEl = card.querySelector('.info-value');
    if (valueEl) valueEl.textContent = valueMap[key] || '—';
    card.classList.add('revealed');
  }

  revealAllInfo() {
    ['nationality', 'position', 'club', 'league', 'age', 'marketValue'].forEach(k => this.revealInfo(k));
  }

  // ─── İPUCU ─────────────────────────────────
  useHint(index) {
    if (this.gameOver || this.starting || this.settling || !Number.isInteger(index) || index < 0) return;
    const { maxHints } = this.getCurrentSettings();
    if (index >= maxHints) {
      this.showToast(`Bu zorluk seviyesinde ${maxHints} ipucu hakkın var`, 'warning');
      return;
    }
  if (index > this.availableHintCount() - 1) {
    this.showToast('Bu ipucu bir sonraki hatalı tahminden sonra açılacak.', 'info');
    return;
  }
    if (this.hintsUsed.has(index)) {
      this.showToast('Bu ipucunu zaten kullandın', 'warning');
      return;
    }

    const hint = this.roundHints?.[index];
    if (!hint) return;
    this.hintsUsed.add(index);

    const hintText = hint.text;
    const btn = this.els.hintButtons[index];
    if (btn) {
      btn.classList.add('used');
      const label = btn.querySelector('.hint-text');
      if (label) label.textContent = hintText;
      btn.disabled = true;
    }

    // İpucuna göre bilgi kartı aç
    if (hint.key) this.revealInfo(hint.key);
    this.showToast('İpucu açıldı.', 'info');
    this.updateHintButtonStates();
    this.updateScoreDisplay();
  }

  // ─── KAZANMA / KAYBETME ─────────────────────
  handleWin() { return this.finishRound('win'); }

  handleLose() { return this.finishRound('loss'); }

  async finishRound(outcome) {
    const roundId = this.roundId;
    if (!roundId || this.gameOver || this._submittedRounds.has(roundId)) return false;
    const generation = this._generation;
    this._submittedRounds.add(roundId); // Set before awaiting: double clicks never submit twice.
    this.gameOver = true;
    this.settling = true;
    this.won = outcome === 'win';
    this.setControlsDisabled(true);
    this.clearBlur();
    this.revealAllInfo();
    this.setStatus('Sonuç sunucuya kaydediliyor…');
    try {
      const result = await window.FZAccount.submitResult({roundId, outcome, attempts: Math.max(1, Math.min(this.getCurrentSettings().maxGuesses, this.guesses.length))});
      if (generation !== this._generation) return false;
      if (!result?.ok || !Number.isSafeInteger(result.score) || result.score < 0) throw new Error(result?.error || 'Geçersiz sunucu yanıtı.');
      this.score = result.score;
      this.sessionScore += result.score;
      if (this.won) this.streak++;
      else if (outcome === 'loss') this.streak = 0;
      this.saveStats();
      this.updateScoreDisplay();
      this.setStatus(`Sonuç kaydedildi. Sunucu puanı: +${result.score}.`);
      if (this.isDailyMode) this.showDailyResultModal(outcome);
      else if (this.won) { this.showWinModal(this.guesses.length, result.score); this.launchConfetti(); }
      else if (outcome === 'loss') this.showLoseModal();
      return true;
    } catch (error) {
      if (generation === this._generation) {
        this.setStatus(`Sonuç kaydı onaylanamadı: ${error.message} Ekrana puan eklenmedi; aynı sonuç otomatik tekrar gönderilmez. Hesap bakiyesini yenileyerek kontrol edin.`, true);
      }
      return false;
    } finally {
      if (generation === this._generation) { this.settling = false; this.setControlsDisabled(true); }
    }
  }

  setStatus(message, retry = false) {
    if (!this.els.gameStatus) return;
    this.els.gameStatus.textContent = message;
    if (retry) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'btn-modal-primary';
      button.textContent = 'Yeni tur başlat';
      button.addEventListener('click', () => this.startNewGame());
      this.els.gameStatus.appendChild(button);
    }
  }

  setControlsDisabled(disabled) {
    for (const key of ['searchInput','guessBtn','passBtn']) if (this.els[key]) this.els[key].disabled = disabled;
	this.els.hintButtons?.forEach((button, index) => { button.disabled = disabled || this.hintsUsed.has(index) || index >= this.getCurrentSettings().maxHints || index >= this.availableHintCount(); });
    this.els.diffBtns?.forEach(button => { button.disabled = this.starting || this.settling; });
    this.els.newGameBtns?.forEach(button => { button.disabled = this.starting || this.settling; });
    if (this.els.leagueSelect) this.els.leagueSelect.disabled = this.starting || this.settling;
  }

  formatMarketValue(player) { return Number.isFinite(player.marketValue) ? `€${player.marketValue}M` : 'Doğrulanmış değer yok'; }

  /** Pas: bu turu cezasız bırak (seri/skor etkilenmez), doğru cevabı göster ve yeni oyuncuya geç. */
  async passRound() {
    if (this.gameOver || this.starting || this.settling) return;
    const generation = this._generation;
    const name = this.mysteryPlayer.name;
    if (await this.finishRound('draw')) {
      this.showToast(`⏭️ Pas geçildi: ${name}`, 'info');
      setTimeout(() => { if (generation === this._generation) this.startNewGame(); }, 900);
    }
  }

  // ─── IMAGE PRESENTATION ────────────────────
  // ESPN/FotMob image assets are drawn at reduced canvas resolution.
  // This obscures the displayed photo, but does not hide URLs from developer tools.
  ensureCanvas() {
    if (this._canvas) return;
    const cont = this.els.imageContainer;
    if (!cont) return;
    const cv = document.createElement('canvas');
    cv.id = 'playerCanvas';
    cv.width = 42; cv.height = 42;
    // <img> yerine canvas'ı kullan; img'i tamamen gizle
    if (this.els.playerImage) this.els.playerImage.style.display = 'none';
    cont.insertBefore(cv, cont.firstChild);
    this._canvas = cv;
    this._ctx = cv.getContext('2d');
  }

  loadPlayerImage(url, cb) {
    if (!url) { cb(null); return; }
    if (this._imgCache[url]) {
      const im = this._imgCache[url];
      if (im.complete) cb(im.naturalWidth ? im : null);
      else {
        im.addEventListener('load', () => cb(im), { once: true });
        im.addEventListener('error', () => cb(null), { once: true });
      }
      return;
    }
    const im = new Image();
    im.decoding = 'async';
    im.onload = () => cb(im);
    im.onerror = () => cb(null);
    im.src = url;
    this._imgCache[url] = im;
  }

  updateImageDisplay() {
    if (!this.els.imageContainer) return;
    const silEl = this.els.playerSilhouette;
    const generation = this._generation;
    const player = this.mysteryPlayer;
    const url = getPlayerPhotoUrl(player);
    this._loadedImg = null;
    if (this._ctx) this._ctx.clearRect(0, 0, this._canvas.width, this._canvas.height);
    if (this.imageMode && player && url) {
      this.ensureCanvas();
      if (this._canvas) this._canvas.style.display = 'block';
      if (silEl) silEl.style.display = 'none';
      this.loadPlayerImage(url, im => {
        if (generation !== this._generation || player !== this.mysteryPlayer || !this.imageMode) return;
        if (!im) {
          this._failedPhotos.add(player.id);
          if (this._canvas) this._canvas.style.display = 'none';
          if (this._photoRecoveryAttempt < 1 && !this.gameOver && !this.starting && !this.settling) {
            this._photoRecoveryAttempt += 1;
            this.setStatus('Görsel doğrulanamadı; başka bir doğrulanmış oyuncu hazırlanıyor…');
            this.startNewGame({ reuseRound: true });
          } else {
            this.mysteryPlayer = null;
            this.gameOver = true;
            this.setStatus('Görsel yüklenemedi. Yeni tur başlatıp tekrar deneyin.', true);
            this.setControlsDisabled(true);
          }
          return;
        }
        this._loadedImg = im;
        if (this.gameOver) this.clearBlur();
        else this.updateBlur();
      });
    } else {
      if (this._canvas) this._canvas.style.display = 'none';
      this._loadedImg = null;
      this.showSilhouette();
    }
    this.updateBlur();
  }

  showSilhouette() {
    const silEl = this.els.playerSilhouette;
    if (silEl) silEl.style.display = 'flex';
  }

  /** Görseli o anki kademede canvas'a çizer (piksel = gerçek bulanıklık). */
  drawCanvasStep(reveal) {
    if (!this._canvas || !this._ctx || !this._loadedImg) return;
    const idx = reveal ? this.canvasSteps.length - 1 : Math.min(this.wrongGuesses, this.canvasSteps.length - 1);
    const w = this.canvasSteps[idx];
    const im = this._loadedImg;
    const ar = im.naturalHeight / im.naturalWidth || 1;
    const cw = w, ch = Math.round(w * ar);
    this._canvas.width = cw; this._canvas.height = ch;
    this._ctx.imageSmoothingEnabled = false;
    this._ctx.clearRect(0, 0, cw, ch);
    this._ctx.drawImage(im, 0, 0, cw, ch);
    // Erken kademelerde canvas'ı yumuşatmak için hafif CSS blur; netleştikçe azalır
    const soften = Math.max(0, this.blurLevels[Math.min(this.wrongGuesses, this.blurLevels.length - 1)] * 0.18);
    this._canvas.style.filter = reveal ? 'none' : `blur(${soften.toFixed(1)}px)`;
  }

  updateBlur() {
    const { maxGuesses } = this.getCurrentSettings();
    const idx = Math.min(this.wrongGuesses, this.blurLevels.length - 1);
    const blurPx = this.blurLevels[idx];

    if (this.imageMode && this._loadedImg) {
      this.drawCanvasStep(false);
    }
    if (this.els.blurOverlay) {
      this.els.blurOverlay.style.opacity = Math.max(0, 0.32 - (this.wrongGuesses * 0.05));
    }
    if (this.els.blurLevelText) {
      this.els.blurLevelText.textContent = blurPx > 0 ? `🔍 Bulanıklık: ${blurPx}px` : '👁️ Net görünüm';
    }
  }

  clearBlur() {
    if (this._loadedImg) this.drawCanvasStep(true);
    if (this.els.blurOverlay) this.els.blurOverlay.style.opacity = '0';
    if (this.els.blurLevelText) this.els.blurLevelText.textContent = '👁️ Net görünüm';
  }

  // ─── GUESS HISTORY ──────────────────────────
  addGuessRow(player, comparison, isCorrect) {
    const container = this.els.guessHistory;
    if (!container) return;

    const emptyMsg = container.querySelector('.empty-guesses');
    if (emptyMsg) emptyMsg.remove();

    const row = document.createElement('div');
    row.className = `guess-row ${isCorrect ? 'correct-row' : ''}`;

    const ageArrow = comparison.age.arrow;
    const valArrow = comparison.marketValue.arrow;

    row.innerHTML = `
      <div class="guess-cell guess-name">${this.escapeHtml(player.name)}</div>
      <div class="guess-cell ${comparison.nationality.result}">
        <span class="cell-flag">${this.escapeHtml(player.flag)}</span>
        <span class="cell-label">${this.escapeHtml(player.nationality)}</span>
        ${comparison.nationality.result === 'close' ? '<span class="cell-hint">Aynı kıta</span>' : ''}
      </div>
      <div class="guess-cell ${comparison.position.result}">
        <span class="cell-label">${this.escapeHtml(player.positionGroup || POSITION_LABELS[player.position] || player.position)}</span>
        ${comparison.position.result === 'close' ? '<span class="cell-hint">Aynı grup</span>' : ''}
      </div>
      <div class="guess-cell ${comparison.club.result}">
        <span class="cell-label">${this.escapeHtml(player.club)}</span>
      </div>
      <div class="guess-cell ${comparison.league.result}">
        <span class="cell-label">${this.escapeHtml(player.league.replace('Premier League','PL').replace('Bundesliga','BL').replace('Serie A','SA').replace('La Liga','LL').replace('Ligue 1','L1'))}</span>
      </div>
      <div class="guess-cell ${comparison.age.result}">
        <span class="cell-label">${this.escapeHtml(player.age)}</span>
        ${ageArrow ? `<span class="cell-arrow">${ageArrow}</span>` : ''}
      </div>
      <div class="guess-cell ${comparison.marketValue.result}">
        <span class="cell-label">${this.escapeHtml(this.formatMarketValue(player))}</span>
        ${valArrow ? `<span class="cell-arrow">${valArrow}</span>` : ''}
      </div>
    `;

    // Animasyon
    row.style.opacity = '0';
    row.style.transform = 'translateX(-20px)';
    container.insertBefore(row, container.firstChild);
    requestAnimationFrame(() => {
      row.style.transition = 'all 0.4s ease';
      row.style.opacity = '1';
      row.style.transform = 'translateX(0)';
    });
  }

  clearGuessHistory() {
    if (!this.els.guessHistory) return;
    this.els.guessHistory.innerHTML = `
      <div class="empty-guesses">
        <i class="fas fa-search"></i>
        <p>Tahminlerin burada görünecek</p>
        <p class="hint-legend">
          <span class="legend-dot exact"></span> Tam eşleşme
          <span class="legend-dot close"></span> Yakın değer
          <span class="legend-dot none"></span> Yanlış
        </p>
      </div>
    `;
  }

  // ─── HEADER ─────────────────────────────────
  addGuessHistoryHeader() {
    const container = this.els.guessHistory;
    if (!container) return;
    const header = document.createElement('div');
    header.className = 'guess-header';
    header.innerHTML = `
      <div class="guess-cell-h">Oyuncu</div>
      <div class="guess-cell-h">Ülke</div>
      <div class="guess-cell-h">Mevki</div>
      <div class="guess-cell-h">Takım</div>
      <div class="guess-cell-h">Lig</div>
      <div class="guess-cell-h">Yaş</div>
      <div class="guess-cell-h">Değer</div>
    `;
    container.appendChild(header);
  }

  // ─── MODALLER ───────────────────────────────
  showWinModal(guessCount, finalScore) {
    const modal = this.els.winModal;
    if (!modal) return;
    const p = this.mysteryPlayer;
    const imgUrl = getPlayerPhotoUrl(p);

    modal.querySelector('#win-player-name').textContent = p.name;
    modal.querySelector('#win-club').textContent = `${p.flag} ${p.club}`;
    modal.querySelector('#win-guess-count').textContent = guessCount;
    modal.querySelector('#win-score').textContent = `+${finalScore}`;
    modal.querySelector('#win-streak').textContent = `🔥 ${this.streak} Seri`;

    const winImg = modal.querySelector('#win-player-img');
    if (winImg) {
      if (imgUrl) {
        winImg.style.display = '';
        winImg.src = imgUrl;
        winImg.onerror = () => { winImg.style.display = 'none'; };
      } else {
        winImg.style.display = 'none';
      }
    }
    modal.style.display = 'flex';
    requestAnimationFrame(() => modal.classList.add('visible'));
  }

  showLoseModal() {
    const modal = this.els.loseModal;
    if (!modal) return;
    const p = this.mysteryPlayer;
    const imgUrl = getPlayerPhotoUrl(p);

    modal.querySelector('#lose-player-name').textContent = p.name;
    modal.querySelector('#lose-club').textContent = `${p.flag} ${p.club}`;
    modal.querySelector('#lose-position').textContent = p.positionGroup || POSITION_LABELS[p.position] || p.position;
    modal.querySelector('#lose-league').textContent = p.league;
    modal.querySelector('#lose-value').textContent = this.formatMarketValue(p);

    const loseImg = modal.querySelector('#lose-player-img');
    if (loseImg) {
      if (imgUrl) {
        loseImg.style.display = '';
        loseImg.src = imgUrl;
        loseImg.onerror = () => { loseImg.style.display = 'none'; };
      } else {
        loseImg.style.display = 'none';
      }
    }
    modal.style.display = 'flex';
    requestAnimationFrame(() => modal.classList.add('visible'));
  }

  showDailyResultModal(outcome) {
    const modal = this.els.dailyResultModal;
    if (!modal || !this.mysteryPlayer) return;
    const won = outcome === 'win';
    const p = this.mysteryPlayer;
    const img = modal.querySelector('#daily-result-img');
    modal.querySelector('#daily-result-icon').textContent = won ? '🎉' : '🏁';
    modal.querySelector('#daily-result-label').textContent = won ? 'DOĞRU' : 'YANLIŞ';
    modal.querySelector('#daily-result-title').textContent = won ? "Günlük oyunu kazandın!" : "Günlük oyunu kaybettin.";
    modal.querySelector('#daily-result-message').textContent = won ? 'Doğru tahmin. Yarın tekrar dene.' : 'Yanlış tahmin. Yarın tekrar gel.';
    modal.querySelector('#daily-result-name').textContent = p.name;
    modal.querySelector('#daily-result-club').textContent = `${p.flag} ${p.club}`;
    const url = getPlayerPhotoUrl(p);
    if (img) {
      img.style.display = url ? '' : 'none';
      if (url) { img.src = url; img.onerror = () => { img.style.display = 'none'; }; }
    }
    modal.style.display = 'flex';
    requestAnimationFrame(() => modal.classList.add('visible'));
  }

  closeModals() {
    [this.els.winModal, this.els.loseModal, this.els.dailyResultModal].forEach(m => {
      if (m) {
        m.classList.remove('visible');
        setTimeout(() => { if (!m.classList.contains('visible')) m.style.display = 'none'; }, 300);
      }
    });
  }

  // ─── ARAMA / OTOTAMAMLAYıCı ─────────────────
  handleSearchInput() {
    this.selectedPlayerId = null;
    const val = this.els.searchInput.value.trim();
    if (val.length === 0) { this.closeDropdown(); return; }

    // Tahmin ederken TÜM havuz açık (lig/zorluk filtresi yalnızca gizli oyuncuya uygulanır)
    const results = this.searchAllPlayers(val);
    const alreadyGuessed = new Set(this.guesses.map(g => g.player.id));
    const filtered = results.filter(p => !alreadyGuessed.has(p.id));

    if (filtered.length === 0) { this.closeDropdown(); return; }
    this.renderDropdown(filtered);
  }

  searchAllPlayers(query) {
    if (typeof PLAYERS === 'undefined') return searchPlayers(query, this.difficulty);
    const n = normalizeSearch(query);
    if (!n) return [];
    const guessed = new Set(this.guesses.map(g => g.player.id));
    return (this._searchIndex || []).filter(entry => !guessed.has(entry.player.id) && entry.normalizedName.includes(n))
      .map(entry => entry.player)
      .sort((a,b) => Number(normalizeSearch(b.name) === n) - Number(normalizeSearch(a.name) === n) || a.name.localeCompare(b.name)).slice(0, 30);
  }

  renderDropdown(players) {
    const dd = this.els.searchDropdown;
    if (!dd) return;
    dd.innerHTML = '';
    players.forEach(p => {
      const item = document.createElement('div');
      item.className = 'dropdown-item';
      item.dataset.playerId = String(p.id);
      item.innerHTML = `
        <span class="d-name">${this.escapeHtml(p.name)}</span>
        <span class="d-meta">${this.escapeHtml(p.flag)} ${this.escapeHtml(p.club)} · ${this.escapeHtml(p.dateOfBirth || '')} · ${this.escapeHtml(p.positionGroup || POSITION_LABELS[p.position] || p.position)}</span>
      `;
      item.addEventListener('click', () => {
        this.els.searchInput.value = p.name;
        this.selectedPlayerId = p.id;
        this.closeDropdown();
        this.submitGuess();
      });
      dd.appendChild(item);
    });
    dd.style.display = 'block';
  }

  handleSearchKeydown(e) {
    const dd = this.els.searchDropdown;
    if (!dd || dd.style.display === 'none') {
      if (e.key === 'Enter') this.submitGuess();
      return;
    }
    const items = dd.querySelectorAll('.dropdown-item');
    const focused = dd.querySelector('.dropdown-item.focused');
    const idx = [...items].indexOf(focused);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (focused) focused.classList.remove('focused');
      const next = items[idx + 1] || items[0];
      next?.classList.add('focused');
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (focused) focused.classList.remove('focused');
      const prev = items[idx - 1] || items[items.length - 1];
      prev?.classList.add('focused');
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (focused) {
        const name = focused.querySelector('.d-name').textContent;
        this.selectedPlayerId = Number(focused.dataset.playerId);
        this.els.searchInput.value = name;
        this.closeDropdown();
        this.submitGuess();
      } else {
        this.submitGuess();
      }
    } else if (e.key === 'Escape') {
      this.closeDropdown();
    }
  }

  closeDropdown() {
    if (this.els.searchDropdown) this.els.searchDropdown.style.display = 'none';
  }

  // ─── UI GÜNCELLEMELERI ───────────────────────
  resetInfoCards() {
    this.els.infoCards.forEach(card => {
      card.classList.remove('revealed');
      const val = card.querySelector('.info-value');
      if (val) val.textContent = '?';
    });
  }

  resetHintButtons() {
    this.els.hintButtons.forEach((btn, i) => {
      btn.classList.remove('used', 'locked');
      btn.disabled = false;
      btn.querySelector('.hint-text').textContent = `İpucu ${i + 1}`;
    });
    this.updateHintButtonStates();
  }

  updateHintButtonStates() {
    const { maxHints } = this.getCurrentSettings();
    const available = this.availableHintCount();
    this.els.hintButtons.forEach((btn, i) => {
      const label = btn.querySelector('.hint-text');
      if (i >= maxHints) {
        btn.classList.add('locked');
        btn.disabled = true;
    if (label) label.textContent = '🔒 Kilitli';
    } else if (i >= available && !this.hintsUsed.has(i)) {
    btn.classList.add('locked');
    btn.disabled = true;
    if (label) label.textContent = `🔒 ${i === 1 ? '1 hatalı tahminden sonra' : `${i} hatalı tahminden sonra`}`;
    } else if (!this.hintsUsed.has(i)) {
    btn.classList.remove('locked');
    btn.disabled = this.gameOver || this.starting || this.settling;
    if (label) label.textContent = `İpucu ${i + 1}`;
      }
    });
  }

  availableHintCount() {
    // The broad first clue is available immediately. Each failed guess unlocks
    // one stronger clue, keeping the reveal order deterministic and fair.
    return Math.min(this.getCurrentSettings().maxHints, this.wrongGuesses + 1);
  }

  updateGuessCounter() {
    const { maxGuesses } = this.getCurrentSettings();
    const used = this.wrongGuesses;
    const remaining = maxGuesses - used;
    if (this.els.guessCounter) {
      this.els.guessCounter.innerHTML = '';
      for (let i = 0; i < maxGuesses; i++) {
        const dot = document.createElement('span');
        dot.className = `guess-dot ${i < used ? 'used' : 'available'}`;
        this.els.guessCounter.appendChild(dot);
      }
    }
    if (this.els.guessCounterText) {
      this.els.guessCounterText.textContent = `${remaining} tahmin kaldı`;
    }
  }

  updateProgressBar() {
    if (!this.els.progressBar) return;
    const { maxGuesses } = this.getCurrentSettings();
    const pct = (this.wrongGuesses / maxGuesses) * 100;
    this.els.progressBar.style.width = `${pct}%`;
    this.els.progressBar.style.backgroundColor = pct > 70 ? '#ef4444' : pct > 40 ? '#f59e0b' : '#3fb950';
  }

  updateScoreDisplay() {
    if (this.els.scoreDisplay) this.els.scoreDisplay.textContent = this.score;
    if (this.els.streakDisplay) this.els.streakDisplay.textContent = this.streak;
    if (this.els.sessionScoreDisplay) this.els.sessionScoreDisplay.textContent = this.sessionScore;
  }

  // ─── TOAST BİLDİRİMİ ───────────────────────
  showToast(msg, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.textContent = msg;
    document.body.appendChild(toast);
    requestAnimationFrame(() => toast.classList.add('show'));
    setTimeout(() => {
      toast.classList.remove('show');
      setTimeout(() => toast.remove(), 300);
    }, 2500);
  }

  // ─── KONFETİ ────────────────────────────────
  launchConfetti() {
    if (typeof confetti !== 'undefined') {
      const colors = ['#3fb950', '#f0b429', '#58a6ff', '#f85149', '#ffffff'];
      confetti({ particleCount: 120, spread: 80, origin: { y: 0.6 }, colors });
      setTimeout(() => confetti({ particleCount: 60, spread: 100, origin: { y: 0.4 }, colors }), 400);
    }
  }

  // ─── SERVER-BACKED DISPLAY STATS ─────────────
  saveStats() {
    // FZStore'a tutarlılık checksum'ı ekle (manipülasyon tespit)
    const data = { streak: this.streak, score: this.sessionScore };
    const checksum = this._calcChecksum(data);
    try {
      window.FZStore.setItem('fz_streak', this.streak);
      window.FZStore.setItem('fz_session', this.sessionScore);
      window.FZStore.setItem('fz_check', checksum);
    } catch (error) { this.setStatus('Sonuç kaydedildi; gösterim istatistikleri saklanamadı.'); }
  }

  loadStats() {
    let streak = 0, score = 0, storedCheck = '';
    try {
      streak = Number(window.FZStore.getItem('fz_streak') || '0');
      score = Number(window.FZStore.getItem('fz_session') || '0');
      storedCheck = window.FZStore.getItem('fz_check') || '';
    } catch (error) { /* Display-only counters fall back to memory, never wallet points. */ }
    
    // Veri bütünlüğü kontrol et
    const data = { streak, score };
    const expectedCheck = this._calcChecksum(data);
    
    // Doğrulama başarısız ya da negatif değerler → sıfırla
    if (storedCheck !== expectedCheck || !Number.isSafeInteger(streak) || !Number.isSafeInteger(score) || streak < 0 || score < 0) {
      this.streak = 0;
      this.sessionScore = 0;
      try {
        window.FZStore.removeItem('fz_streak');
        window.FZStore.removeItem('fz_session');
        window.FZStore.removeItem('fz_check');
      } catch (error) { /* Optional display statistics. */ }
    } else {
      this.streak = streak;
      this.sessionScore = score;
    }
    this.updateScoreDisplay();
  }

  // İç yardımcı: basit checksum hesapla
  _calcChecksum(data) {
    const str = JSON.stringify(data);
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // 32-bit integer
    }
    return Math.abs(hash).toString(36);
  }
}

// ─── BAŞLAT ─────────────────────────────────────
(function () {
  let initialized = false;
  async function start() {
    if (initialized) return;
    initialized = true;
    try {
      if (!window.FZStore) throw new Error('Sunucu depolaması yüklenemedi.');
      await window.FZStore.ready;
      await window.FZAccount?.ready;
      const game = new YildizTahmini();
      window.FZGuessGame = game;
      game.init();
    } catch (error) {
      const status = document.getElementById('gameStatus');
      if (status) status.textContent = `Oyun başlatılamadı: ${error.message} Sayfayı yenileyin.`;
    }
  }
  if (document.readyState === 'loading' || !document.readyState) document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
