// =============================================
// FUT TAHMIN - MENAJER LİGİ - UI KONTROLCÜSÜ
// =============================================
// setup -> draft -> teambuilder -> league -> match -> champion
// faz geçişlerini yönetir, tüm DOM olaylarını bağlar.
// =============================================

(function () {
  'use strict';

  // XSS koruması
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
  }

  let room = null;
  let timerHandle = null;
  let matchPlayback = null; // { events, index, timer, fixture }
  let lifecycle = 0, starting = false, resultTicket = null, resultPending = false;
  let peerRole = null, peerReady = false, peerIdentity = null, peerTeamId = null;
  const peerParticipants = new Map();
  let accountIdentity = null;
  let cancelTransportLoad = null;
  const delayed = new Set();
  function later(fn, ms) {
    const epoch = lifecycle;
    const id = setTimeout(() => { delayed.delete(id); if (epoch === lifecycle) fn(); }, ms);
    delayed.add(id);
  }
  const isOnline = () => room?.settings.deviceMode === 'online';
  const localTeamId = () => peerRole === 'guest' ? peerTeamId : 'team0';
  const ownsTeam = team => !isOnline() || (peerReady && team?.id === localTeamId());
  const isAuthority = () => !isOnline() || peerRole === 'host';
  const getLocalTeam = () => room?.teams.find(team => team.id === localTeamId()) || null;
  function persist() {
    if (!room) return;
    saveRoom(room);
      if (isOnline() && peerRole === 'host') {
        FZRoom.send('manager-state', room);
      }
  }

  // Setup ekranı geçici seçimleri
  const setupState = { deviceMode: 'online', teamCount: 3, squadMode: 'kucuk', benchSize: 3, budget: 50, simulationSpeed: 650 };

  // ── DOM Kısayolları ──────────────────────────────────
  const $ = id => document.getElementById(id);
  const screens = {};

  function showScreen(name) {
    Object.entries(screens).forEach(([key, el]) => {
      if (el) el.style.display = key === name ? '' : 'none';
    });
  }

  // ── Kısa bildirim ────────────────────────────────────
  function showToast(msg, type) {
    let host = document.getElementById('draftToastHost');
    if (!host) {
      host = document.createElement('div');
      host.id = 'draftToastHost';
      host.className = 'draft-toast-host';
      document.body.appendChild(host);
    }
    const t = document.createElement('div');
    t.className = 'draft-toast ' + (type || 'info');
    t.textContent = msg;
    host.appendChild(t);
    requestAnimationFrame(() => t.classList.add('show'));
    later(() => {
      t.classList.remove('show');
      later(() => t.remove(), 300);
    }, 2400);
  }

  // ── BAŞLAT ────────────────────────────────────────────
  function init() {
    accountIdentity = FZAccount.current()?.username || null;
    Object.assign(screens, { roomChoice: $('screenRoomChoice'), setup: $('screenSetup'), draft: $('screenDraft'), teambuilder: $('screenTeamBuilder'), league: $('screenLeague'), match: $('screenMatch'), champion: $('screenChampion') });
    if (!screens.setup) return;
    bindSetupScreen();
    bindDraftScreen();
    bindTeamBuilderScreen();
    bindLeagueScreen();
    bindMatchScreen();
    bindChampionScreen();
    $('newRoomBtn').addEventListener('click', onNewRoom);
    $('newRoomBtn').textContent = 'Ayrıl / Yeni Lig';
    document.querySelectorAll('.nav-back, #screenChampion a').forEach(a => a.addEventListener('click', () => onNewRoom()));
    window.addEventListener('pagehide', () => {
      // Hotseat progress may resume; live peer rooms must be re-hosted explicitly.
      if (isOnline()) onNewRoom();
      else stopRuntime();
    });
    window.addEventListener('fz:account-change', () => {
      const identity = FZAccount.current()?.username || null;
      if (identity === accountIdentity) return;
      accountIdentity = identity;
      // Store has already changed owner: never delete that owner's saved room.
      stopRuntime(); room = null; resultTicket = null;
      $('startDraftBtn').disabled = false; $('managerHostBtn').disabled = false;
      $('managerPeerStatus').textContent = 'Hesap değişti. Yeni oyun başlat.';
      $('roomBadge').style.display = 'none'; showScreen('roomChoice');
    });

    const last = loadLastRoom();
    if (last?.settings.deviceMode === 'online') {
      deleteRoom(last.roomId);
      showToast('Canlı oda kapanmış. Yeni oda aç veya oda koduyla katıl.', 'info');
      showScreen('roomChoice');
    } else if (last && last.phase !== 'setup') {
      room = last;
      try { resultTicket = JSON.parse(FZStore.getItem('fz_draft_result_' + room.roomId)); } catch (_) { resultTicket = null; }
      $('roomBadge').style.display = 'flex';
      $('roomIdText').textContent = room.roomId;
      resumeFromPhase();
    } else {
      showScreen('roomChoice');
    }
  }

  function resumeFromPhase() {
    if (room.phase === 'draft') { showScreen('draft'); renderDraftScreen(); ensureAuctionRunning(); }
    else if (room.phase === 'teambuilder' || room.phase === 'adjustment') { showScreen('teambuilder'); renderTeamBuilderScreen(); }
    else if (room.phase === 'league') { showScreen('league'); renderLeagueScreen(); }
    else if (room.phase === 'finished') { showScreen('champion'); renderChampionScreen(); }
    else showScreen('setup');
  }

  function stopRuntime() {
    lifecycle++;
    if (cancelTransportLoad) cancelTransportLoad();
    clearInterval(timerHandle); timerHandle = null;
    delayed.forEach(clearTimeout); delayed.clear();
    if (matchPlayback) clearTimeout(matchPlayback.timer);
    matchPlayback = null;
    window.FZRoom?.close();
    peerRole = null; peerReady = false; peerIdentity = null; peerTeamId = null; peerParticipants.clear(); starting = false; resultPending = false;
    tbSelectedManagerId = null; tbCandidates = []; tbSwapSel = null;
  }

  function onNewRoom() {
    const oldId = room?.roomId;
    stopRuntime();
    if (oldId) deleteRoom(oldId);
    room = null;
    resultTicket = null;
    $('auctionLog').innerHTML = ''; $('matchCommentary').innerHTML = '';
    $('draftToastHost')?.remove();
    $('managerPeerStatus').textContent = '';
    $('managerJoinCode').value = '';
    $('startDraftBtn').disabled = false;
    $('managerHostBtn').disabled = false;
    $('roomBadge').style.display = 'none';
    showScreen('roomChoice');
  }

  // ═════════════════════════════════════════════════════
  // FAZ 1: SETUP
  // ═════════════════════════════════════════════════════
  function setSetupDeviceMode(mode) {
    setupState.deviceMode = mode === 'online' ? 'online' : 'hotseat';
    const group = $('deviceModeChoice');
    group?.querySelectorAll('.choice-btn').forEach(button => {
      button.classList.toggle('active', button.dataset.value === setupState.deviceMode);
    });
  }

  function enterHotseat() {
    stopRuntime();
    room = null; resultTicket = null;
    setSetupDeviceMode('hotseat');
    $('managerPeerStatus').textContent = 'Tek cihaz modu: takımları sırayla yönetebilirsin.';
    $('startDraftBtn').disabled = false;
    showScreen('setup');
  }

  function bindSetupScreen() {
    bindChoiceRow('teamCountChoice', v => {
      setupState.teamCount = parseInt(v);
      renderTeamNameInputs();
      if (peerRole === 'host') updatePeerReadiness();
    });
    bindChoiceRow('squadModeChoice', v => {
      setupState.squadMode = v;
      renderBenchAndBudgetChoices();
    });
    bindChoiceRow('simulationSpeedChoice', v => { setupState.simulationSpeed = parseInt(v, 10); });
    bindChoiceRow('deviceModeChoice', v => {
      // A live room has to be opened before online mode is valid. Do not leave
      // the UI selected on a mode that would silently start as hotseat.
      if (v === 'online' && peerRole !== 'host') {
        setSetupDeviceMode('hotseat');
        showToast('Çevrim içi mod için önce Oda Kur ile bağlantı aç.', 'info');
        return;
      }
      setSetupDeviceMode(v);
    });

    renderBenchAndBudgetChoices();
    renderTeamNameInputs();
    $('managerHotseatBtn').addEventListener('click', enterHotseat);
    $('managerHostBtn').addEventListener('click', () => { setSetupDeviceMode('online'); openPeerRoom(false); });
    $('managerJoinConfirmBtn').addEventListener('click', () => openPeerRoom(true));
    const ownerNote = document.createElement('p');
    ownerNote.className = 'manager-owner-note';
    ownerNote.textContent = 'Aynı cihazda takımları sırayla yönetirsin. Farklı cihazlarda her katılımcı kendi takımını yönetir. Transfer bütçesi lig içidir; hesap puanı harcanmaz.';
    $('teamNameInputs').after(ownerNote);

    $('startDraftBtn').addEventListener('click', onStartDraft);
  }

  function updatePeerReadiness() {
    if (peerRole !== 'host') return;
    const required = setupState.teamCount - 1;
    peerReady = peerParticipants.size === required;
    $('startDraftBtn').disabled = !peerReady;
    if (peerParticipants.size > required) {
      $('managerPeerStatus').textContent = `Bu oda için ${required} konuk seçtin; yeni lig için daha küçük takım sayısı kullanılamaz.`;
    } else if (peerReady) {
      $('managerPeerStatus').textContent = 'Tüm menajerler katıldı. Müzayedeyi başlatabilirsin.';
    } else {
      $('managerPeerStatus').textContent = `${peerParticipants.size}/${required} konuk katıldı. Tüm katılımcılar gelince başlatılacak.`;
    }
  }

  function bindChoiceRow(containerId, onChange) {
    const container = $(containerId);
    container.querySelectorAll('.choice-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        if (starting || peerRole === 'guest') return;
        container.querySelectorAll('.choice-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        onChange(btn.dataset.value);
      });
    });
  }

  function renderBenchAndBudgetChoices() {
    const formation = getFormation(setupState.squadMode);
    const compact = setupState.squadMode === 'kucuk';
    const benchOptions = compact ? [2, 3, 4] : [5, 7, 9];
    const budgetOptions = compact ? [30, 50, 75] : [75, 100, 150];

    setupState.benchSize = formation.defaultBench;
    setupState.budget = formation.defaultBudget;

    const benchContainer = $('benchSizeChoice');
    benchContainer.innerHTML = '';
    benchOptions.forEach(n => {
      const btn = document.createElement('button');
      btn.className = 'choice-btn' + (n === formation.defaultBench ? ' active' : '');
      btn.dataset.value = n;
      btn.innerHTML = `<span>${n} Yedek</span>`;
      btn.addEventListener('click', () => {
        benchContainer.querySelectorAll('.choice-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        setupState.benchSize = n;
      });
      benchContainer.appendChild(btn);
    });

    const budgetContainer = $('budgetChoice');
    budgetContainer.innerHTML = '';
    budgetOptions.forEach(n => {
      const btn = document.createElement('button');
      btn.className = 'choice-btn' + (n === formation.defaultBudget ? ' active' : '');
      btn.dataset.value = n;
      btn.innerHTML = `<span>$${n}</span>`;
      btn.addEventListener('click', () => {
        budgetContainer.querySelectorAll('.choice-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        setupState.budget = n;
      });
      budgetContainer.appendChild(btn);
    });
  }

  function renderTeamNameInputs() {
    const container = $('teamNameInputs');
    const oldNames = Array.from(container.querySelectorAll('input'), input => input.value);
    container.innerHTML = '';
    for (let i = 0; i < setupState.teamCount; i++) {
      const input = document.createElement('input');
      input.type = 'text';
      input.placeholder = `Oyuncu ${i + 1} adı`;
      input.id = `teamNameInput${i}`;
      input.maxLength = 40;
      input.value = oldNames[i] || '';
      container.appendChild(input);
    }
  }

  async function onStartDraft() {
    if (starting || room) return;
    if (setupState.deviceMode === 'online' && (peerRole !== 'host' || !peerReady || !window.FZRoom?.isConnected())) {
      showToast('Önce oda aç ve diğer menajerin katılmasını bekle; aynı cihaza geçilmez.', 'warning'); return;
    }
    const epoch = lifecycle;
    starting = true; $('startDraftBtn').disabled = true;
    const ownerNames = [];
    for (let i = 0; i < setupState.teamCount; i++) {
      const val = $(`teamNameInput${i}`)?.value?.trim();
      ownerNames.push(val || `Oyuncu ${i + 1}`);
    }

    try {
    const created = createRoom({
      modeKey: setupState.squadMode,
      teamCount: setupState.teamCount,
      budget: setupState.budget,
      benchSize: setupState.benchSize,
      deviceMode: setupState.deviceMode,
      simulationSpeed: setupState.simulationSpeed
    });

    room = created;
    room.teams.forEach((t, i) => {
      t.ownerName = ownerNames[i];
      t.teamName = `${ownerNames[i]} FK`;
    });
    // On one device only team0 belongs to the signed-in owner; other names
    // are local participants, never proof of ownership of another account.
    room.teams[0].ownerUsername = FZAccount.current()?.username || null;
    if (isOnline()) {
      for (const guest of peerParticipants.values()) {
        const team = room.teams.find(item => item.id === guest.teamId);
        team.ownerName = guest.name;
        team.teamName = `${guest.name} FK`;
        team.ownerUsername = guest.username;
      }
    }
    const ticket = await startManagerRound(room, 'team0');
    if (epoch !== lifecycle) return;
    resultTicket = ticket;
    FZStore.setItem('fz_draft_result_' + room.roomId, JSON.stringify(ticket));
    if (isOnline()) {
      room.phase = 'setup'; persist();
      for (const guest of peerParticipants.values()) {
        FZRoom.send('manager-start', {...room, localTeamId: guest.teamId}, guest.peerId);
      }
      $('managerPeerStatus').textContent = `${peerParticipants.size}/${room.settings.teamCount - 1} konuk katıldı. Tüm katılımcılar gelince başlatılacak.`;
      return;
    }
    beginDraft();
    } catch (error) {
      if (epoch !== lifecycle) return;
      onNewRoom(); showToast('Oyun başlatılamadı: ' + error.message, 'error');
    } finally {
      if (epoch === lifecycle) { starting = false; $('startDraftBtn').disabled = false; }
    }
  }

  function beginDraft() {
    room.phase = 'draft';
    initAuction(room);
    persist();

    $('roomBadge').style.display = 'flex';
    $('roomIdText').textContent = room.roomId;

    showScreen('draft');
    renderDraftScreen();
    ensureAuctionRunning();
  }

  async function ensureRoomTransport() {
    if (window.FZRoom) return;
    await new Promise((resolve, reject) => {
      const script = document.createElement('script'); script.src = 'js/peer-room.js';
      let settled = false;
      const finish = error => {
        if (settled) return;
        settled = true; clearTimeout(timeout); cancelTransportLoad = null;
        if (error) { script.remove(); reject(error); } else resolve();
      };
      const timeout = setTimeout(() => finish(new Error('Oda bağlantısı yükleme zaman aşımı.')), 15000);
      cancelTransportLoad = () => finish(new Error('Oda bağlantısı iptal edildi.'));
      script.onload = () => finish();
      script.onerror = () => finish(new Error('Oda bağlantısı yüklenemedi.'));
      document.head.appendChild(script);
    });
  }

  async function openPeerRoom(join) {
    const code = $('managerJoinCode').value.trim();
    stopRuntime(); room = null; resultTicket = null;
    const epoch = lifecycle;
    peerRole = join ? 'guest' : 'host';
    $('managerHostBtn').disabled = true;
    $('startDraftBtn').disabled = true;
    $('managerPeerStatus').textContent = 'Bağlanılıyor…';
    try {
      await ensureRoomTransport();
      if (epoch !== lifecycle) return;
      if (join) {
        await FZRoom.joinRoom(code, () => {
          FZRoom.send('manager-hello', { name: FZAccount.current()?.username || 'Konuk', username: FZAccount.current()?.username || null });
          $('managerPeerStatus').textContent = 'Bağlandı. Ev sahibinin başlatması bekleniyor.';
        }, onPeerMessage, peerDisconnected, 'menajer-ligi');
      } else {
        const roomCode = await FZRoom.createRoom(() => {}, onPeerMessage, peerDisconnected, 'menajer-ligi');
        if (epoch !== lifecycle) return;
        $('managerPeerStatus').textContent = 'Oda kodu: ' + roomCode + ' — diğer menajer bekleniyor.';
        $('roomBadge').style.display = 'flex'; $('roomIdText').textContent = roomCode;
        showScreen('setup');
      }
    } catch (error) {
      if (epoch !== lifecycle) return;
      onNewRoom(); $('managerPeerStatus').textContent = error.message;
    }
  }

  function peerDisconnected(peerId) {
    if (peerRole === 'host' && room) {
      if (peerId) peerParticipants.delete(peerId);
      $('managerPeerStatus').textContent = 'Bir menajerin bağlantısı koptu. Yeni oda kurarak lig başlatabilirsin.';
      return;
    }
    onNewRoom();
    $('managerPeerStatus').textContent = 'Bağlantı koptu. Lig iptal edildi; galibiyet yazılmadı. Yeni oda aç veya katıl.';
  }

  async function onPeerMessage(message) {
    const { type, payload, from } = message || {};
    if (!peerRole) return;
    if (type === 'manager-hello' && peerRole === 'host' && !room) {
      if (peerParticipants.size >= setupState.teamCount - 1 || peerParticipants.has(from)) return;
      const teamId = nextAvailablePeerTeamId(peerParticipants.values(), setupState.teamCount);
      if (!teamId) return;
      const guest = { peerId: from, name: String(payload?.name || 'Konuk').slice(0, 40), username: typeof payload?.username === 'string' ? payload.username.slice(0, 40) : null, teamId };
      peerParticipants.set(from, guest);
      updatePeerReadiness();
    } else if (type === 'manager-start' && peerRole === 'guest' && !room && !starting) {
      const epoch = lifecycle;
      starting = true;
      try {
        validateRoomData(payload);
        if (payload.settings.deviceMode !== 'online' || payload.teams.length < 2 || payload.teams.length > 6 || payload.phase !== 'setup') throw new Error('Geçersiz oda.');
        room = payload;
        peerTeamId = payload.localTeamId;
        if (!room.teams.some(team => team.id === peerTeamId)) throw new Error('Bu oda için takım atanamadı.');
        const ticket = await startManagerRound(room, peerTeamId);
        if (epoch !== lifecycle) return;
        resultTicket = ticket; peerReady = true;
        FZStore.setItem('fz_draft_result_' + room.roomId, JSON.stringify(ticket));
        saveRoom(room);
        FZRoom.send('manager-ready', { roomId: room.roomId, teamId: peerTeamId });
      } catch (error) {
        if (epoch === lifecycle) { peerDisconnected(); showToast(error.message, 'error'); }
      } finally { if (epoch === lifecycle) starting = false; }
    } else if (type === 'manager-ready' && peerRole === 'host' && room?.phase === 'setup' && payload?.roomId === room.roomId) {
      const guest = peerParticipants.get(from);
      if (guest && payload.teamId === guest.teamId) guest.ready = true;
      if ([...peerParticipants.values()].every(item => item.ready)) beginDraft();
    } else if (type === 'manager-state' && peerRole === 'guest' && peerReady && room?.roomId === payload?.roomId) {
      try { validateRoomData(payload); } catch (_) { peerDisconnected(); return; }
      // The owner moves the shared room forward after a completed playback.
      // A guest does not click the owner's continue button, so clear the old
      // local playback before accepting the next lineup or league phase.
      if (matchPlayback && payload.phase !== 'league') {
        clearTimeout(matchPlayback.timer);
        matchPlayback = null;
      }
      room = payload; saveRoom(room);
      $('roomBadge').style.display = 'flex'; $('roomIdText').textContent = room.roomId;
      resumeFromPhase();
    } else if (type === 'manager-action' && peerRole === 'host' && peerReady && room?.roomId === payload?.roomId) {
      const guest = peerParticipants.get(from);
      if (room.phase === 'draft' && guest?.teamId === getCurrentTurnTeamId(room) && payload.playerId === room.draft.current?.playerId && payload.deadline === room.draft.current?.turnDeadline) {
        if (payload.action === 'raise' || payload.action === 'pass') handleAuctionActionResult(payload.action === 'raise' ? actionRaise(room) : actionPass(room));
      } else if ((room.phase === 'teambuilder' || room.phase === 'adjustment') && guest) {
        const team = room.teams.find(item => item.id === guest.teamId), formation = getFormation(room.settings.modeKey);
        if (!team || team.ready) return;
        if (payload.action === 'swap') {
          const selection = raw => {
            if (raw?.type === 'slot' && formation.slots.some(s => s.id === raw.slotId)) return { type: 'slot', slotId: raw.slotId, playerId: team.squad[raw.slotId] };
            if (raw?.type === 'bench' && Number.isInteger(raw.benchIndex) && raw.benchIndex >= 0 && raw.benchIndex < team.bench.length) return { type: 'bench', benchIndex: raw.benchIndex, playerId: team.bench[raw.benchIndex] };
            return null;
          };
          const a = selection(payload.a), b = selection(payload.b);
          if (a && b && tbSwapAllowed(team, formation, a, b)) {
            tbPerformSwap(team, formation, a, b);
            // The host validates the request but never renders a guest's XI.
            if (team.id === localTeamId()) renderTeamBuilderSquad(team, formation);
          }
        } else if (payload.action === 'ready' && team.managerCandidates?.includes(payload.managerId) && (!room.usedManagerIds.includes(payload.managerId) || team.managerId === payload.managerId)) {
          completeTeam(team, payload);
        }
      }
    } else if (type === 'manager-simulate' && peerRole === 'guest' && peerReady && room?.roomId === payload?.roomId) {
      startSynchronizedPlayback(payload);
    }
  }

  function auctionAction(action) {
    if (!room || room.phase !== 'draft' || !ownsTeam(room.teams.find(t => t.id === getCurrentTurnTeamId(room)))) return;
    if (isOnline() && peerRole === 'guest') {
      FZRoom.send('manager-action', { action, roomId: room.roomId, playerId: room.draft.current.playerId, deadline: room.draft.current.turnDeadline });
      return;
    }
    handleAuctionActionResult(action === 'raise' ? actionRaise(room) : actionPass(room));
  }

  // ═════════════════════════════════════════════════════
  // FAZ 2: MÜZAYEDE (AUCTION)
  // ═════════════════════════════════════════════════════
  function bindDraftScreen() {
    $('btnRaise').addEventListener('click', () => {
      auctionAction('raise');
    });
    $('btnPass').addEventListener('click', () => {
      auctionAction('pass');
    });
  }

  function ensureAuctionRunning() {
    if (!room?.draft || room.phase !== 'draft') return;
    if (!isAuthority()) { renderDraftScreen(); startAuctionTimer(); return; }
    if (room.draft.finished) { finishDraftPhase(); return; }
    if (!room.draft.current) {
      const result = drawNextPlayer(room);
      handleDrawResult(result);
    } else {
      startAuctionTimer();
      renderDraftScreen();
    }
  }

  function handleDrawResult(result) {
    persist();
    if (result.type === 'draft_complete' || result.type === 'pool_empty') {
      if (result.type === 'pool_empty' && !forceFillRemainingSlots(room)) {
        clearInterval(timerHandle);
        showToast('Bu ayarlar için yeterli uygun oyuncu yok. Yeni lig kur.', 'error');
        return;
      }
      finishDraftPhase();
      return;
    }
    if (result.type === 'auto_won') {
      const team = room.teams.find(t => t.id === result.teamId);
      const player = getPlayerById(result.playerId);
      logAuctionLine(`✅ Rakip çıkmadı: ${player.name} → ${team.teamName} ($${result.price})`);
      renderDraftScreen();
      if (room.draft.finished) { finishDraftPhase(); return; }
      later(() => ensureAuctionRunning(), 1100);
      return;
    }
    // bidding
    renderDraftScreen();
    startAuctionTimer();
  }

  function handleAuctionActionResult(result) {
    if (!result) return;
    persist();
    if (result.type === 'raised') {
      const team = room.teams.find(t => t.id === result.teamId);
      logAuctionLine(`⬆️ ${team.teamName} teklifi $${result.price}'a yükseltti.`);
      renderDraftScreen();
      startAuctionTimer();
    } else if (result.type === 'passed') {
      const team = room.teams.find(t => t.id === result.teamId);
      logAuctionLine(`✋ ${team.teamName} pas geçti.`);
      renderDraftScreen();
      startAuctionTimer();
    } else if (result.type === 'sold') {
      const team = room.teams.find(t => t.id === result.teamId);
      const player = getPlayerById(result.playerId);
      logAuctionLine(`🎉 SATILDI! ${player.name} → ${team.teamName} ($${result.price})`);
      if (timerHandle) clearInterval(timerHandle);
      renderDraftScreen();
      if (room.draft.finished) { finishDraftPhase(); return; }
      later(() => ensureAuctionRunning(), 1300);
    }
  }

  function startAuctionTimer() {
    if (timerHandle) clearInterval(timerHandle);
    timerHandle = setInterval(() => {
      const cur = room?.draft?.current;
      if (!cur) { clearInterval(timerHandle); return; }
      const remainingMs = cur.turnDeadline - Date.now();
      const pct = Math.max(0, Math.min(100, (remainingMs / (AUCTION_TURN_SECONDS * 1000)) * 100));
      const fill = $('auctionTimerFill');
      const text = $('auctionTimerText');
      if (fill) fill.style.width = pct + '%';
      if (text) text.textContent = Math.max(0, Math.ceil(remainingMs / 1000)) + 's';

      if (remainingMs <= 0) {
        clearInterval(timerHandle);
        if (!isAuthority()) return;
        const result = actionTimeout(room);
        handleAuctionActionResult(result);
      }
    }, 200);
  }

  function logAuctionLine(text) {
    const log = $('auctionLog');
    const line = document.createElement('div');
    line.textContent = text;
    log.prepend(line);
    while (log.children.length > 40) log.removeChild(log.lastChild);
  }

  function renderDraftScreen() {
    renderTeamsSidebar();
    renderAuctionCard();
  }

  function renderTeamsSidebar() {
    const container = $('teamsSidebar');
    const formation = getFormation(room.settings.modeKey);
    const totalSlots = formation.slots.length + room.settings.benchSize;
    const curActiveIds = room.draft?.current?.activeTeamIds || [];

    container.innerHTML = '';
    room.teams.forEach(team => {
      const filled = Object.values(team.squad).filter(Boolean).length + team.bench.length;
      const isTurn = curActiveIds[0] === team.id;

      const card = document.createElement('div');
      card.className = 'team-mini-card' + (isTurn ? ' turn-active' : '');
      card.innerHTML = `
        <div class="team-mini-header">
          <span class="team-mini-name">${esc(team.teamName)}</span>
          <span class="team-mini-budget">$${team.remainingBudget}</span>
        </div>
        <div class="team-mini-progress">${filled}/${totalSlots} oyuncu · ${esc(team.ownerName)}</div>
        <div class="team-mini-bar"><div class="team-mini-bar-fill" style="width:${(filled / totalSlots) * 100}%"></div></div>
      `;
      container.appendChild(card);
    });
  }

  function renderAuctionCard() {
    const cur = room.draft?.current;
    if (!cur) { $('btnRaise').disabled = true; $('btnPass').disabled = true; return; }
    const player = getPlayerById(cur.playerId);
    if (!player) return;

    $('auctionPlayerName').textContent = player.name;
    $('auctionPlayerMeta').textContent = `${player.flag} ${player.nationality} · ${POSITION_LABELS[player.position] || player.position} · ${player.club}`;
    $('auctionPrice').textContent = `$${cur.price}`;

    showAuctionPhoto(player);

    const turnTeamId = cur.activeTeamIds[0];
    const turnTeam = room.teams.find(t => t.id === turnTeamId);
    $('auctionTurnBanner').textContent = turnTeam ? `Sıra: ${turnTeam.teamName} (${turnTeam.ownerName})` : '—';

    const formation = getFormation(room.settings.modeKey);
    const canRaise = turnTeam ? canTeamRaise(turnTeam, formation, cur.price) : false;
    $('btnRaise').disabled = !canRaise || !ownsTeam(turnTeam);
    $('btnPass').disabled = !ownsTeam(turnTeam);

    const biddersEl = $('auctionBidders');
    biddersEl.innerHTML = '';
    room.teams.forEach(t => {
      const chip = document.createElement('span');
      let cls = 'bidder-chip';
      if (cur.passedTeamIds.includes(t.id)) cls += ' passed';
      else if (cur.activeTeamIds[0] === t.id) cls += ' active';
      else if (!cur.activeTeamIds.includes(t.id) && !cur.passedTeamIds.includes(t.id)) cls += ' passed'; // katılmadı
      chip.className = cls;
      chip.textContent = t.teamName;
      biddersEl.appendChild(chip);
    });

    const done = room.draft.soldLog.length;
    $('auctionProgress').textContent = `${done} oyuncu satıldı`;
  }

  function showAuctionPhoto(player) {
    const epoch = lifecycle;
    const img = $('auctionPlayerPhoto');
    const sil = $('auctionPlayerSilhouette');
    const url = player.photoUrl || '';
    if (url) {
      img.src = url; img.style.display = 'block'; sil.style.display = 'none';
    } else {
      img.style.display = 'none'; sil.style.display = 'flex';
      if (window.FZPhotos && typeof window.FZPhotos.fetchNow === 'function') {
        window.FZPhotos.fetchNow(player).then(u => {
          if (epoch === lifecycle && u && room?.draft?.current?.playerId === player.id) {
            img.src = u; img.style.display = 'block'; sil.style.display = 'none';
          }
        });
      }
    }
  }

  function finishDraftPhase() {
    if (!isAuthority()) return;
    if (timerHandle) clearInterval(timerHandle);
    room.phase = 'teambuilder';
    if (isOnline()) {
      const taken = new Set(room.usedManagerIds);
      room.teams.forEach(team => {
        if (!team.managerCandidates) {
          team.managerCandidates = getRandomManagerCandidates([...taken], 4).map(manager => manager.id);
          team.managerCandidates.forEach(id => taken.add(id));
        }
      });
    }
    persist();
    showScreen('teambuilder');
    renderTeamBuilderScreen();
  }

  // ═════════════════════════════════════════════════════
  // FAZ 3: TAKIM KURMA
  // ═════════════════════════════════════════════════════
  let tbSelectedManagerId = null;
  let tbCandidates = [];

  function bindTeamBuilderScreen() {
    $('tbReadyBtn').addEventListener('click', onTeamReady);
    $('tbKitPrimary').addEventListener('input', updateKitPreview);
    $('tbKitSecondary').addEventListener('input', updateKitPreview);
    $('tbTacticChoice').addEventListener('click', event => {
      const button = event.target.closest('[data-value]');
      const team = teamBuilderTeam();
      if (!button || !team || !ownsTeam(team) || team.ready) return;
      $('tbTacticChoice').querySelectorAll('[data-value]').forEach(node => node.classList.toggle('active', node === button));
    });
  }

  function getNextUnreadyTeam() {
    return room.teams.find(t => !t.ready) || null;
  }

  function teamBuilderTeam() {
    return isOnline() ? getLocalTeam() : getNextUnreadyTeam();
  }

  // ── İlk 11 ↔ Yedek Değişimi ──────────────────
  // Tıkla-seç-tıkla yöntemi: sürükle-bırakın aksine dokunmatik
  // cihazlarda da sorunsuz çalışır.
  let tbSwapSel = null; // { type:'slot'|'bench', slotId?, benchIndex?, playerId }

  function tbClearSwapSelection() {
    tbSwapSel = null;
    document.querySelectorAll('.slot-card.selected, .slot-card.swap-target')
      .forEach(el => el.classList.remove('selected', 'swap-target'));
  }

  function tbCanPlace(playerId, slot) {
    if (!playerId) return true;               // boş slota her şey konabilir
    const p = getPlayerById(playerId);
    return !!p && slot.eligible.includes(p.position);
  }

  /** İki seçimin yer değiştirmesi kurallara uygun mu? */
  function tbSwapAllowed(team, formation, a, b) {
    const slotOf = id => formation.slots.find(s => s.id === id);

    // Yedek ↔ Yedek: sıralama değişikliği, her zaman serbest
    if (a.type === 'bench' && b.type === 'bench') return true;

    if (a.type === 'slot' && b.type === 'slot') {
      const sa = slotOf(a.slotId), sb = slotOf(b.slotId);
      if (!sa || !sb) return false;
      return tbCanPlace(a.playerId, sb) && tbCanPlace(b.playerId, sa);
    }

    // slot ↔ yedek
    const s = a.type === 'slot' ? a : b;
    const bench = a.type === 'bench' ? a : b;
    const slot = slotOf(s.slotId);
    if (!slot) return false;
    return tbCanPlace(bench.playerId, slot);
  }

  function tbPerformSwap(team, formation, a, b) {
    if (a.type === 'bench' && b.type === 'bench') {
      const tmp = team.bench[a.benchIndex];
      team.bench[a.benchIndex] = team.bench[b.benchIndex];
      team.bench[b.benchIndex] = tmp;
    } else if (a.type === 'slot' && b.type === 'slot') {
      const tmp = team.squad[a.slotId];
      team.squad[a.slotId] = team.squad[b.slotId];
      team.squad[b.slotId] = tmp;
    } else {
      const s = a.type === 'slot' ? a : b;
      const bn = a.type === 'bench' ? a : b;
      const tmp = team.squad[s.slotId];
      team.squad[s.slotId] = team.bench[bn.benchIndex];
      team.bench[bn.benchIndex] = tmp;
    }
    persist();
  }

  /** Seçili karta göre uygun hedefleri vurgular */
  function tbHighlightTargets(team, formation) {
    if (!tbSwapSel) return;
    document.querySelectorAll('#tbFormationGrid .slot-card, #tbBenchGrid .slot-card')
      .forEach(el => {
        const cand = el.dataset.slotId
          ? { type: 'slot', slotId: el.dataset.slotId, playerId: team.squad[el.dataset.slotId] }
          : { type: 'bench', benchIndex: +el.dataset.benchIndex, playerId: team.bench[+el.dataset.benchIndex] };
        const same = (cand.type === tbSwapSel.type) &&
          (cand.slotId === tbSwapSel.slotId) &&
          (cand.benchIndex === tbSwapSel.benchIndex);
        if (!same && tbSwapAllowed(team, formation, tbSwapSel, cand)) {
          el.classList.add('swap-target');
        }
      });
  }

  function tbOnCardClick(team, formation, sel, el) {
    if (!ownsTeam(team)) return;
    if (!tbSwapSel) {
      tbSwapSel = sel;
      el.classList.add('selected');
      tbHighlightTargets(team, formation);
      return;
    }

    const same = (sel.type === tbSwapSel.type) &&
      (sel.slotId === tbSwapSel.slotId) &&
      (sel.benchIndex === tbSwapSel.benchIndex);

    if (same) { tbClearSwapSelection(); return; }

    if (!tbSwapAllowed(team, formation, tbSwapSel, sel)) {
      showToast('Bu oyuncu o pozisyonda oynayamaz', 'warning');
      // Seçimi yeni karta taşı
      tbClearSwapSelection();
      tbSwapSel = sel;
      el.classList.add('selected');
      tbHighlightTargets(team, formation);
      return;
    }

    if (isOnline() && peerRole === 'guest') FZRoom.send('manager-action', { action: 'swap', roomId: room.roomId, a: tbSwapSel, b: sel });
    else tbPerformSwap(team, formation, tbSwapSel, sel);
    tbClearSwapSelection();
    renderTeamBuilderSquad(team, formation);
  }

  /** Bir oyuncu için saha kartı (foto + reyting + isim) HTML'i üretir */
  function fzPlayerCardHtml(player, label) {
    const rating = player && window.FZPool ? FZPool.ratingOf(player) : null;
    const ratingClass = rating == null ? '' : rating >= 85 ? 'rt-elite' : rating >= 75 ? 'rt-good' : 'rt-avg';
    const photo = player && player.imageId
      ? `<img src="${getPlayerImageUrl(player.imageId)}" alt="" loading="lazy" onerror="this.style.display='none';this.nextElementSibling.style.display='flex';">`
      : '';
    const silhouette = `<div class="fz-player-sil" style="${player && player.imageId ? 'display:none;' : ''}">${player ? '👤' : '➕'}</div>`;
    return `
      <div class="fz-player-photo-wrap">
        ${photo}${silhouette}
        ${rating != null ? `<div class="fz-player-rating ${ratingClass}">${rating}</div>` : ''}
      </div>
      <div class="fz-player-name">${player ? esc(player.name) : label}</div>
      <div class="fz-player-pos">${player ? player.position : ''}</div>`;
  }

  /** Kadro + yedek kulübesini çizer (değişim olaylarıyla birlikte) — gerçek 11 saha görünümü */
  function renderTeamBuilderSquad(team, formation) {
    const gridEl = $('tbFormationGrid');
    gridEl.innerHTML = '<div class="fz-pitch" id="tbPitch"><div class="fz-pitch-mid"></div><div class="fz-pitch-circle"></div></div>';
    const pitch = $('tbPitch');

    formation.slots.forEach(slot => {
      const playerId = team.squad[slot.id];
      const player = playerId ? getPlayerById(playerId) : null;
      const card = document.createElement('div');
      card.className = 'fz-player slot-card swappable' + (player ? '' : ' empty');
      card.dataset.slotId = slot.id;
      card.title = player ? player.name + ' — ' + slot.label : slot.label;
      card.tabIndex = 0;
      card.setAttribute('role', 'button');
      card.setAttribute('aria-label', card.title);
      card.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); card.click(); } });
      const pos = slot.pos || { x: 50, y: 50 };
      card.style.left = pos.x + '%';
      card.style.top = pos.y + '%';
      card.innerHTML = fzPlayerCardHtml(player, slot.label);
      card.addEventListener('click', () =>
        tbOnCardClick(team, formation,
          { type: 'slot', slotId: slot.id, playerId: team.squad[slot.id] }, card));
      pitch.appendChild(card);
    });

    const benchEl = $('tbBenchGrid');
    benchEl.className = 'fz-lineup-bench';
    benchEl.innerHTML = '';
    team.bench.forEach((playerId, idx) => {
      const player = getPlayerById(playerId);
      const rating = player && window.FZPool ? FZPool.ratingOf(player) : null;
      const chip = document.createElement('div');
      chip.className = 'fz-bench-chip slot-card swappable';
      chip.dataset.benchIndex = String(idx);
      chip.title = 'İlk 11 ile değiştirmek için tıkla';
      const img = player && player.imageId ? `<img src="${getPlayerImageUrl(player.imageId)}" alt="" loading="lazy">` : '<span style="width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;">👤</span>';
      chip.innerHTML = `${img}<span>${player ? esc(player.name) : 'Boş'}</span>${rating != null ? `<span class="rt">${rating}</span>` : ''}`;
      chip.addEventListener('click', () =>
        tbOnCardClick(team, formation,
          { type: 'bench', benchIndex: idx, playerId: team.bench[idx] }, chip));
      benchEl.appendChild(chip);
    });
  }

  function renderTeamBuilderScreen() {
    const team = teamBuilderTeam();
    if (!team) { finishTeamBuilderPhase(); return; }

    const editable = ownsTeam(team) && !team.ready;
    $('tbActiveTeamLabel').textContent = `${team.ownerName} — kendi ilk 11'ini yapılandırıyor`;
    $('tbReadyBtn').disabled = !editable;
    $('tbTeamNameInput').disabled = !editable;
    $('tbKitPrimary').disabled = !editable; $('tbKitSecondary').disabled = !editable;
    $('tbTeamNameInput').value = team.teamName;
    $('tbKitPrimary').value = team.kit.primary;
    $('tbKitSecondary').value = team.kit.secondary;
    updateKitPreview();

    const formation = getFormation(room.settings.modeKey);
    $('tbTacticChoice').querySelectorAll('[data-value]').forEach(button => {
      button.classList.toggle('active', button.dataset.value === (team.tactic || 'balanced'));
      button.disabled = !editable;
    });

    const waiting = $('tbWaiting');
    if (isOnline() && team.ready) {
      const pending = room.teams.filter(item => !item.ready).length;
      waiting.hidden = false;
      waiting.textContent = pending ? `Takımın hazır. ${pending} menajer daha kadrosunu onaylıyor.` : 'Takımın hazır. Lig hazırlanıyor…';
    } else if (!isOnline() && room.phase === 'adjustment' && team.ready) {
      waiting.hidden = false;
      waiting.textContent = 'Bu takım rövanş için hazır. Sıradaki takımı düzenle.';
    } else {
      waiting.hidden = true;
    }

    tbClearSwapSelection();
    renderTeamBuilderSquad(team, formation);

    tbSelectedManagerId = room.phase === 'adjustment' ? team.managerId : null;
    if (!team.managerCandidates && isAuthority()) {
      team.managerCandidates = getRandomManagerCandidates(room.usedManagerIds, 4).map(m => m.id);
      persist();
    }
    tbCandidates = (team.managerCandidates || []).map(getManagerById).filter(Boolean);
    const mgrEl = $('tbManagerCandidates');
    mgrEl.innerHTML = '';
    const allowManagerChange = editable && room.phase !== 'adjustment';
    tbCandidates.forEach(mgr => {
      const card = document.createElement('div');
      card.className = 'manager-card' + (mgr.id === team.managerId ? ' selected' : '') + (allowManagerChange ? '' : ' locked');
      card.dataset.id = mgr.id;
      card.innerHTML = `
        <div class="manager-card-name">${esc(mgr.flag)} ${esc(mgr.name)}</div>
        <div class="manager-card-phil">${esc(mgr.philosophy)}</div>
        <div class="manager-card-desc">${esc(mgr.desc)}</div>
      `;
      card.addEventListener('click', () => {
        if (!allowManagerChange) return;
        mgrEl.querySelectorAll('.manager-card').forEach(c => c.classList.remove('selected'));
        card.classList.add('selected');
        tbSelectedManagerId = mgr.id;
      });
      mgrEl.appendChild(card);
    });
  }

  function updateKitPreview() {
    const p = $('tbKitPrimary').value;
    const s = $('tbKitSecondary').value;
    $('tbKitPreview').style.background = `repeating-linear-gradient(45deg, ${p}, ${p} 12px, ${s} 12px, ${s} 24px)`;
  }

  function onTeamReady() {
    const team = teamBuilderTeam();
    if (!team || !ownsTeam(team) || team.ready) return;

    if (!tbSelectedManagerId) {
      alert('Lütfen bir teknik direktör seç.');
      return;
    }

    const tactic = $('tbTacticChoice .active')?.dataset.value || 'balanced';
    const data = { teamName: $('tbTeamNameInput').value.trim(), kit: { primary: $('tbKitPrimary').value, secondary: $('tbKitSecondary').value }, managerId: tbSelectedManagerId, tactic };
    if (isOnline() && peerRole === 'guest') {
      FZRoom.send('manager-action', { ...data, action: 'ready', roomId: room.roomId }); return;
    }
    completeTeam(team, data);
  }

  function completeTeam(team, data) {
    if (!isSquadComplete(team, getFormation(room.settings.modeKey))) return;
    team.teamName = String(data.teamName || team.teamName).slice(0, 60);
    if (data.kit && /^#[0-9a-f]{6}$/i.test(data.kit.primary) && /^#[0-9a-f]{6}$/i.test(data.kit.secondary)) team.kit = data.kit;
    team.managerId = data.managerId;
    team.tactic = ['defense', 'balanced', 'attack'].includes(data.tactic) ? data.tactic : 'balanced';
    team.ready = true;
    if (!room.usedManagerIds.includes(data.managerId)) room.usedManagerIds.push(data.managerId);

    persist();
    if (isOnline()) {
      if (room.teams.every(item => item.ready)) finishTeamBuilderPhase();
      else renderTeamBuilderScreen();
      return;
    }
    renderTeamBuilderScreen();
  }

  function finishTeamBuilderPhase() {
    if (!isAuthority()) return;
    if (room.phase === 'adjustment') {
      room.adjustment = null;
      room.phase = 'league';
      persist();
      showScreen('league');
      renderLeagueScreen();
      return;
    }
    const teamIds = room.teams.map(t => t.id);
    room.fixtures = generateRoundRobinFixtures(teamIds);
    room.phase = 'league';
    persist();
    showScreen('league');
    renderLeagueScreen();
  }

  // ═════════════════════════════════════════════════════
  // FAZ 4: LİG (STANDİNGS + FİKSTÜR)
  // ═════════════════════════════════════════════════════
  function bindLeagueScreen() {
    $('playNextMatchBtn').addEventListener('click', onPlayNextMatch);
    $('prepareRematchBtn').addEventListener('click', prepareRematch);
  }

  function renderLeagueScreen() {
    const standings = computeStandings(room);
    const body = $('standingsBody');
    body.innerHTML = '';
    standings.forEach((row, i) => {
      const gd = row.goalsFor - row.goalsAgainst;
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td>${i + 1}</td><td>${esc(row.teamName)}</td><td>${row.played}</td><td>${row.won}</td>
        <td>${row.draw}</td><td>${row.lost}</td><td>${row.goalsFor}</td><td>${row.goalsAgainst}</td>
        <td>${gd > 0 ? '+' : ''}${gd}</td><td><b>${row.points}</b></td>
      `;
      body.appendChild(tr);
    });

    const fixturesEl = $('fixturesList');
    fixturesEl.innerHTML = '';
    room.fixtures.forEach(f => {
      const home = room.teams.find(t => t.id === f.home);
      const away = room.teams.find(t => t.id === f.away);
      const row = document.createElement('div');
      row.className = 'fixture-row' + (f.played ? ' played' : '');
      row.innerHTML = `
        <span>${esc(home.teamName)} vs ${esc(away.teamName)}</span>
        <span class="fixture-score">${f.played ? `${f.homeGoals} - ${f.awayGoals}` : 'Oynanmadı'}</span>
      `;
      fixturesEl.appendChild(row);
    });

    const next = getNextUnplayedFixture(room);
    $('playNextMatchBtn').style.display = next ? '' : 'none';
    $('playNextMatchBtn').disabled = !isAuthority();
    const rematch = room.teams.length === 2 && room.fixtures[0]?.played && next?.leg === 2;
    $('prepareRematchBtn').style.display = rematch ? '' : 'none';
    $('prepareRematchBtn').disabled = !isAuthority();

    if (!next && isLeagueComplete(room)) {
      room.phase = 'finished';
      persist();
      later(() => { showScreen('champion'); renderChampionScreen(); }, 400);
    }
  }

  function onPlayNextMatch() {
    if (!room || !isAuthority() || matchPlayback) return;
    const fixture = getNextUnplayedFixture(room);
    if (!fixture) return;
    const homeTeam = room.teams.find(t => t.id === fixture.home);
    const awayTeam = room.teams.find(t => t.id === fixture.away);
    const formation = getFormation(room.settings.modeKey);

    // Persist the simulation before playback so reload cannot reroll the match.
    const result = fixture.events ? { events: fixture.events } : simulateMatch(homeTeam, awayTeam, formation);
    fixture.events = result.events; fixture.stats = result.stats || fixture.stats;
    persist();
    const payload = { roomId:room.roomId, fixtureId:fixture.id, events:result.events, stats:fixture.stats, startAt:Date.now() + 500 };
    if (isOnline()) FZRoom.send('manager-simulate', payload);
    startSynchronizedPlayback(payload);
  }

  function startSynchronizedPlayback(payload) {
    if (!room || matchPlayback || payload?.roomId !== room.roomId) return;
    const fixture = room.fixtures.find(item => item.id === payload.fixtureId);
    if (!fixture || fixture.played || !Array.isArray(payload.events)) return;
    const homeTeam = room.teams.find(team => team.id === fixture.home);
    const awayTeam = room.teams.find(team => team.id === fixture.away);
    if (!homeTeam || !awayTeam) return;
    fixture.events = payload.events; fixture.stats = payload.stats || fixture.stats;
    matchPlayback = { fixture, homeTeam, awayTeam, events: payload.events, index: 0, homeGoals: 0, awayGoals: 0, startAt:payload.startAt || Date.now() };

    $('matchHomeName').textContent = homeTeam.teamName;
    $('matchAwayName').textContent = awayTeam.teamName;
    $('matchScore').textContent = '0 - 0';
    $('matchMinute').textContent = "0'";
    $('matchCommentary').innerHTML = '';
    $('matchContinueBtn').style.display = 'none';
    $('matchSkipBtn').style.display = '';
    $('matchSkipBtn').disabled = isOnline();

    showScreen('match');
    const delay = Math.max(0, matchPlayback.startAt - Date.now());
    matchPlayback.timer = setTimeout(playNextEvent, delay);
  }

  function playNextEvent() {
    if (!matchPlayback) return;
    if (matchPlayback.index >= matchPlayback.events.length) { endMatchPlayback(); return; }

    const ev = matchPlayback.events[matchPlayback.index++];
    $('matchMinute').textContent = `${ev.minute}'`;
    if (ev.type === 'goal') {
      if (ev.team === 'home') matchPlayback.homeGoals++; else matchPlayback.awayGoals++;
      $('matchScore').textContent = `${matchPlayback.homeGoals} - ${matchPlayback.awayGoals}`;
    }

    const commentary = $('matchCommentary');
    const line = document.createElement('div');
    line.className = 'commentary-line ' + ev.type;
    line.textContent = ev.text;
    commentary.appendChild(line);
    commentary.scrollTop = commentary.scrollHeight;

    matchPlayback.timer = setTimeout(playNextEvent, room.settings.simulationSpeed || 650);
  }

  function endMatchPlayback() {
    if (!matchPlayback || !room) return;
    if (matchPlayback.timer) clearTimeout(matchPlayback.timer);
    $('matchSkipBtn').style.display = 'none';
    $('matchSkipBtn').disabled = false;
    $('matchContinueBtn').style.display = '';

    if (isAuthority()) {
      const fixture = matchPlayback.fixture;
      fixture.played = true;
      fixture.homeGoals = matchPlayback.homeGoals;
      fixture.awayGoals = matchPlayback.awayGoals;
      fixture.events = null; // only unfinished playback needs persisted events (64 KB state limit)
      persist();
    }
  }

  function bindMatchScreen() {
    $('matchSkipBtn').addEventListener('click', () => {
      if (!matchPlayback) return;
      if (matchPlayback && matchPlayback.timer) clearTimeout(matchPlayback.timer);
      while (matchPlayback && matchPlayback.index < matchPlayback.events.length) {
        const ev = matchPlayback.events[matchPlayback.index++];
        if (ev.type === 'goal') {
          if (ev.team === 'home') matchPlayback.homeGoals++; else matchPlayback.awayGoals++;
        }
      }
      $('matchScore').textContent = `${matchPlayback.homeGoals} - ${matchPlayback.awayGoals}`;
      $('matchMinute').textContent = "90'";
      const commentary = $('matchCommentary');
      commentary.innerHTML = '';
      matchPlayback.events.forEach(ev => {
        const line = document.createElement('div');
        line.className = 'commentary-line ' + ev.type;
        line.textContent = ev.text;
        commentary.appendChild(line);
      });
      commentary.scrollTop = commentary.scrollHeight;
      endMatchPlayback();
    });

    $('matchContinueBtn').addEventListener('click', () => {
      if (matchPlayback) clearTimeout(matchPlayback.timer);
      matchPlayback = null;
      if (isAuthority() && room?.teams.length === 2 && room.fixtures[0]?.played && room.fixtures[1] && !room.fixtures[1].played && !room.adjustment) {
        prepareRematch();
        return;
      }
      showScreen('league');
      renderLeagueScreen();
    });
  }

  function prepareRematch() {
    if (!room || !isAuthority()) return;
    const next = getNextUnplayedFixture(room);
    if (!next || next.leg !== 2) return;
    room.phase = 'adjustment';
    room.adjustment = { rematchId:next.id };
    room.teams.forEach(team => { team.ready = false; });
    persist();
    showScreen('teambuilder');
    renderTeamBuilderScreen();
  }

  // ═════════════════════════════════════════════════════
  // FAZ 5: ŞAMPİYON
  // ═════════════════════════════════════════════════════
  function bindChampionScreen() {
    $('championNewRoomBtn').addEventListener('click', onNewRoom);
  }

  function renderChampionScreen() {
    const champ = getChampion(room);
    if (!champ) return;
    $('championName').textContent = `🏆 ${champ.teamName}`;
    $('championStats').textContent =
      `${champ.played} maç · ${champ.won}G ${champ.draw}B ${champ.lost}M · ${champ.goalsFor}-${champ.goalsAgainst} averaj · ${champ.points} puan`;

    recordManagerResult();
  }

  async function recordManagerResult() {
    if (!room || !resultTicket || resultTicket.submitted || resultPending) return;
    if ((FZAccount.current()?.username || null) !== resultTicket.owner) return;
    const outcome = managerOutcome(room, resultTicket.teamId);
    if (!outcome) return;
    const epoch = lifecycle;
    resultPending = true;
    try {
      await FZAccount.submitResult({ roundId: resultTicket.roundId, outcome, attempts: Math.min(10, room.fixtures.length) });
      if (epoch !== lifecycle) return;
      resultTicket.submitted = true;
      FZStore.setItem('fz_draft_result_' + room.roomId, JSON.stringify(resultTicket));
      showToast('Kendi takımının sonucu kaydedildi. Puanı sunucu belirler.', 'success');
    } catch (_) {
      if (epoch === lifecycle) showToast('Sonuç kaydedilemedi. Sayfayı yenileyerek tekrar deneyebilirsin.', 'error');
    } finally { if (epoch === lifecycle) resultPending = false; }
  }

  const domReady = document.readyState === 'loading'
    ? new Promise(resolve => document.addEventListener('DOMContentLoaded', resolve, { once: true }))
    : Promise.resolve();
  Promise.all([FZStore.ready, domReady]).then(init).catch(error => console.error('Menajer başlatılamadı:', error));
})();
