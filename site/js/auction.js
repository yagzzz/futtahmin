// =============================================
// FUT TAHMIN - MÜZAYEDE (AÇIK ARTIRMA) MOTORU
// =============================================
// Kural: Havuzdan rastgele bir oyuncu gelir, $1'dan başlar.
// Uygun (pozisyon + bütçe) katılımcılar sırayla "Artır (+$1)"
// veya "Pas Geç" seçer. Son kalan tek katılımcı oyuncuyu kazanır.
// Her karar için süreli (zaman aşımlı) tur uygulanır — süre
// dolarsa o katılımcı otomatik pas geçer.
// =============================================

const AUCTION_TURN_SECONDS = 12;

// ── Başlatma ──────────────────────────────────────────
function initAuction(room) {
  // Havuz FZPool tarafından filtrelenir: sadece bilinen oyuncular
  // (Tier 1-2 + Türkiye 4 büyüklerinin tanınan isimleri).
  // Alt lig ve tanınmayan kadro oyuncuları müzayedeye girmez.
  const draftPool = (typeof FZPool !== 'undefined' && FZPool.forDraft)
    ? FZPool.forDraft()
    : PLAYERS;
  const allIds = draftPool.map(p => p.id);
  // Fisher-Yates karıştırma
  for (let i = allIds.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [allIds[i], allIds[j]] = [allIds[j], allIds[i]];
  }
  room.draft = {
    pool: allIds,
    current: null,
    soldLog: [],
    skippedIds: [],
    finished: false
  };
  saveRoom(room);
}

// ── Bütçe / Uygunluk Hesapları ────────────────────────
function getMaxAllowedBid(team, formation) {
  const { total } = countEmptySlots(team, formation); // bu oyuncu dahil boş yer sayısı
  if (total <= 0) return 0;
  const otherEmptyAfter = Math.max(0, total - 1);      // bu oyuncuyu alınca kalan boşluk
  return team.remainingBudget - otherEmptyAfter;
}

function isTeamEligibleForPlayer(team, formation, player) {
  if (!canTeamHostPosition(team, formation, player.position)) return false;
  return getMaxAllowedBid(team, formation) >= 1;
}

function canTeamRaise(team, formation, currentPrice) {
  return getMaxAllowedBid(team, formation) >= currentPrice + 1;
}

// ── Sıradaki Oyuncuyu Çek ─────────────────────────────
// Dönen sonuç: { type: 'bidding' | 'auto_won' | 'no_bidders' | 'pool_empty', ... }
function drawNextPlayer(room) {
  const formation = getFormation(room.settings.modeKey);
  const draft = room.draft;

  if (isRoomDraftComplete(room)) {
    draft.finished = true;
    room.phase = 'teambuilder';
    saveRoom(room);
    return { type: 'draft_complete' };
  }

  while (draft.pool.length > 0) {
    const playerId = draft.pool.pop();
    const player = getPlayerById(playerId);
    if (!player) continue;

    const eligibleTeams = room.teams.filter(t => isTeamEligibleForPlayer(t, formation, player));

    if (eligibleTeams.length === 0) {
      draft.skippedIds.push(playerId);
      continue; // kimse ilgilenmiyor, bir sonrakine geç
    }

    if (eligibleTeams.length === 1) {
      // Rakip yok, otomatik $1'a kazanır
      const winner = eligibleTeams[0];
      finalizeSale(room, winner.id, playerId, 1);
      saveRoom(room);
      return { type: 'auto_won', playerId, teamId: winner.id, price: 1 };
    }

    // Açık artırma başlat
    draft.current = {
      playerId,
      price: 1,
      activeTeamIds: eligibleTeams.map(t => t.id),
      passedTeamIds: [],
      turnDeadline: Date.now() + AUCTION_TURN_SECONDS * 1000,
      log: []
    };
    saveRoom(room);
    return { type: 'bidding', playerId, activeTeamIds: draft.current.activeTeamIds };
  }

  // Havuz tükendi ama kadrolar tam değil — güvenlik ağı
  draft.finished = true;
  saveRoom(room);
  return { type: 'pool_empty' };
}

// ── Katılımcı Aksiyonları ─────────────────────────────
function getCurrentTurnTeamId(room) {
  const cur = room.draft.current;
  if (!cur || cur.activeTeamIds.length === 0) return null;
  return cur.activeTeamIds[0];
}

// Artır: sıradaki takım fiyatı $1 yükseltir, sıra en sona döner
function actionRaise(room) {
  const formation = getFormation(room.settings.modeKey);
  const cur = room.draft.current;
  if (!cur) return { type: 'error', reason: 'no_active_auction' };

  const teamId = cur.activeTeamIds[0];
  const team = room.teams.find(t => t.id === teamId);
  if (!team) return { type: 'error', reason: 'team_not_found' };

  if (!canTeamRaise(team, formation, cur.price)) {
    // Bütçesi yetmiyor, otomatik pas
    return actionPass(room);
  }

  cur.price += 1;
  cur.log.push({ teamId, action: 'raise', price: cur.price });
  // A team that cannot afford the standing bid cannot win it by another
  // participant passing. Keep the raiser eligible and retire unaffordable bids.
  cur.activeTeamIds = cur.activeTeamIds.filter(id => {
    const eligible = getMaxAllowedBid(room.teams.find(t => t.id === id), formation) >= cur.price;
    if (!eligible) cur.passedTeamIds.push(id);
    return eligible;
  });
  if (cur.activeTeamIds.length === 1) {
    const playerId = cur.playerId, price = cur.price;
    finalizeSale(room, teamId, playerId, price);
    saveRoom(room);
    return { type: 'sold', teamId, playerId, price };
  }
  // sırayı rotasyona sok: ilk elemanı sona at
  cur.activeTeamIds.push(cur.activeTeamIds.shift());
  cur.turnDeadline = Date.now() + AUCTION_TURN_SECONDS * 1000;

  saveRoom(room);
  return { type: 'raised', teamId, price: cur.price };
}

// Pas Geç: sıradaki takım müzayededen çekilir
function actionPass(room) {
  const cur = room.draft.current;
  if (!cur) return { type: 'error', reason: 'no_active_auction' };

  const teamId = cur.activeTeamIds.shift();
  cur.passedTeamIds.push(teamId);
  cur.log.push({ teamId, action: 'pass', price: cur.price });

  if (cur.activeTeamIds.length === 1) {
    const winnerId = cur.activeTeamIds[0];
    const price = cur.price;
    const playerId = cur.playerId;
    finalizeSale(room, winnerId, playerId, price);
    saveRoom(room);
    return { type: 'sold', teamId: winnerId, playerId, price };
  }

  cur.turnDeadline = Date.now() + AUCTION_TURN_SECONDS * 1000;
  saveRoom(room);
  return { type: 'passed', teamId };
}

// Süre doldu -> otomatik pas
function actionTimeout(room) {
  return actionPass(room);
}

// ── Satışı Sonlandır ──────────────────────────────────
function finalizeSale(room, teamId, playerId, price) {
  const formation = getFormation(room.settings.modeKey);
  const team = room.teams.find(t => t.id === teamId);
  const player = getPlayerById(playerId);
  if (!team || !player || !Number.isInteger(price) || price < 1 ||
      getAllClaimedPlayerIds(room).includes(playerId) ||
      !canTeamHostPosition(team, formation, player.position) ||
      price > getMaxAllowedBid(team, formation)) return false;

  const openSlot = findOpenSlotForPosition(team, formation, player.position);
  if (openSlot) {
    team.squad[openSlot.id] = playerId;
  } else {
    team.bench.push(playerId);
  }

  team.remainingBudget -= price;
  room.draft.soldLog.push({ playerId, teamId, price });
  room.draft.current = null;

  if (isRoomDraftComplete(room)) {
    room.draft.finished = true;
    room.phase = 'teambuilder';
  }
  return true;
}

// ── Güvenlik Ağı: Havuz Tükenirse Kalan Boşlukları Doldur ──
function forceFillRemainingSlots(room) {
  const formation = getFormation(room.settings.modeKey);
  const claimed = new Set(getAllClaimedPlayerIds(room));
  // Önce kaliteli havuzdan doldur; yetmezse tüm veritabanına düş
  const preferred = (typeof FZPool !== 'undefined' && FZPool.forDraft)
    ? FZPool.forDraft()
    : PLAYERS;
  const preferredIds = new Set(preferred.map(p => p.id));
  let leftovers = PLAYERS
    .filter(p => !claimed.has(p.id))
    .sort((a, b) => (preferredIds.has(b.id) ? 1 : 0) - (preferredIds.has(a.id) ? 1 : 0));

  room.teams.forEach(team => {
    formation.slots.forEach(slot => {
      if (team.squad[slot.id]) return;
      const idx = leftovers.findIndex(p => slot.eligible.includes(p.position));
      if (idx >= 0 && team.remainingBudget >= 1) {
        team.squad[slot.id] = leftovers[idx].id;
        team.remainingBudget--;
        leftovers.splice(idx, 1);
      }
    });
    while (team.bench.length < team.benchSize && leftovers.length > 0 && team.remainingBudget >= 1) {
      team.bench.push(leftovers.shift().id);
      team.remainingBudget--;
    }
  });

  room.draft.finished = isRoomDraftComplete(room);
  room.phase = room.draft.finished ? 'teambuilder' : 'draft';
  saveRoom(room);
  return room.draft.finished;
}
