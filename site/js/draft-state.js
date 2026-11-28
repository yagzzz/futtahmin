// =============================================
// FUT TAHMIN - MENAJER LİGİ - ODA/DURUM YÖNETİMİ
// =============================================
// Tüm oyun durumu (draft, takımlar, lig, maçlar) tek bir
// "room" (oda) nesnesinde tutulur ve FZStore'da saklanır.
// Bu sayede sayfa kapansa bile kaldığı yerden devam edilebilir.
// =============================================

const DRAFT_STORAGE_PREFIX = 'fz_draft_room_';
const DRAFT_LAST_ROOM_KEY  = 'fz_draft_last_room';

function generateRoomId() {
  return 'oda' + Math.random().toString(36).slice(2, 8).toUpperCase();
}

// ── Yeni Oda Oluştur ─────────────────────────────────
function createRoom(settings) {
  const { modeKey, teamCount, budget, benchSize, deviceMode, simulationSpeed = 650 } = settings;
  const formation = getFormation(modeKey);
  if (!['kucuk', 'buyuk', '442', '433', '352', '343', '532'].includes(modeKey) || !Number.isInteger(teamCount) || teamCount < 2 || teamCount > 6 ||
      !Number.isInteger(benchSize) || benchSize < 0 || benchSize > 9 ||
      !Number.isInteger(budget) || budget < formation.slots.length + benchSize ||
      !['hotseat', 'online'].includes(deviceMode) || ![300, 650, 1000].includes(simulationSpeed)) throw new Error('Geçersiz lig ayarları.');
  const teams = [];
  for (let i = 0; i < teamCount; i++) {
    teams.push(createEmptyTeam(i, budget, benchSize));
  }

  const room = {
    roomId: generateRoomId(),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    settings: {
      modeKey,                                   // 'kucuk' | 'buyuk'
      teamCount,
      budget,
      benchSize,
      deviceMode,                                 // 'hotseat' | 'online'
      simulationSpeed
    },
    phase: 'setup',        // setup -> draft -> teambuilder -> league -> finished
    teams,
    draft: null,           // auction.js tarafından doldurulur
    fixtures: [],
    currentMatchIndex: 0,
    adjustment: null,
    usedManagerIds: []
  };

  saveRoom(room);
  return room;
}

function createEmptyTeam(index, budget, benchSize) {
  return {
    id: 'team' + index,
    ownerName: `Oyuncu ${index + 1}`,
    ownerUsername: null, // descriptive peer identity, not an authentication proof
    teamName: `Takım ${index + 1}`,
    budget,
    remainingBudget: budget,
    squad: {},          // { slotId: playerId }
    bench: [],          // [playerId, ...]
    benchSize,
    managerId: null,
    tactic: 'balanced',
    kit: { primary: '#3fb950', secondary: '#161b22' },
    ready: false
  };
}

// A departing lobby guest leaves a hole in team numbering. Reuse that hole
// rather than deriving an ID from the current participant count.
function nextAvailablePeerTeamId(participants, teamCount) {
  const used = new Set(Array.from(participants || [], participant => participant?.teamId));
  for (let index = 1; index < teamCount; index++) {
    const teamId = 'team' + index;
    if (!used.has(teamId)) return teamId;
  }
  return null;
}

// ── Kaydet / Yükle ───────────────────────────────────
function saveRoom(room) {
  room.updatedAt = Date.now();
  FZStore.setItem(DRAFT_STORAGE_PREFIX + room.roomId, JSON.stringify(room));
  FZStore.setItem(DRAFT_LAST_ROOM_KEY, room.roomId);
}

function loadRoom(roomId) {
  try {
    const raw = FZStore.getItem(DRAFT_STORAGE_PREFIX + roomId);
    const room = raw ? JSON.parse(raw) : null;
    
    // Veri bütünlüğü kontrol et
    if (room) {
      validateRoomData(room);
    }
    return room;
  } catch (e) { return null; }
}

// ── Veri Doğrulama ───────────────────────────────────
function validateRoomData(room) {
  // 1. Room ID formatı kontrol et
  if (!room.roomId || typeof room.roomId !== 'string' || !room.roomId.startsWith('oda')) {
    console.warn('Invalid roomId:', room.roomId);
    throw new Error('Invalid room');
  }
  
  // 2. Takımlar kontrol et
  if (!Array.isArray(room.teams)) {
    console.warn('Teams is not an array');
    throw new Error('Invalid room');
  }
  
  room.teams.forEach((team, idx) => {
    // 3. Her takımdaki player ID'leri doğrula
    if (team.squad && typeof team.squad === 'object') {
      Object.entries(team.squad).forEach(([slot, playerId]) => {
        if (playerId && !getPlayerById(playerId)) {
          console.warn(`Invalid playerId in team ${idx}, slot ${slot}: ${playerId}`);
          team.squad[slot] = null; // Geçersiz ID'yi temizle
        }
      });
    }
    
    // 4. Bench oyuncularını doğrula
    if (Array.isArray(team.bench)) {
      team.bench = team.bench.filter(playerId => {
        if (!playerId || !getPlayerById(playerId)) {
          console.warn(`Invalid playerId in team ${idx} bench: ${playerId}`);
          return false;
        }
        return true;
      });
    }
  });
}

function loadLastRoom() {
  const lastId = FZStore.getItem(DRAFT_LAST_ROOM_KEY);
  return lastId ? loadRoom(lastId) : null;
}

function deleteRoom(roomId) {
  FZStore.removeItem(DRAFT_STORAGE_PREFIX + roomId);
  FZStore.removeItem('fz_draft_result_' + roomId);
  if (FZStore.getItem(DRAFT_LAST_ROOM_KEY) === roomId) FZStore.removeItem(DRAFT_LAST_ROOM_KEY);
}

// Stored only in this owner's FZStore; never include round IDs in peer snapshots.
async function startManagerRound(room, teamId) {
  const round = await FZAccount.startGame('menajer-ligi', 'medium');
  const roundId = round?.id || round?.round?.id;
  if (!roundId) throw new Error('Sunucu oyun kimliği vermedi.');
  return { roundId, teamId, owner: FZAccount.current()?.username || null, submitted: false };
}

function managerOutcome(room, teamId) {
  if (!isLeagueComplete(room)) return null;
  const standings = computeStandings(room), top = standings[0];
  const own = standings.find(row => row.teamId === teamId);
  if (!own || !top) return null;
  const tied = row => row.points === top.points && row.goalsFor - row.goalsAgainst === top.goalsFor - top.goalsAgainst && row.goalsFor === top.goalsFor;
  if (!tied(own)) return 'loss';
  return standings.filter(tied).length > 1 ? 'draw' : 'win';
}

// ── Yardımcılar ──────────────────────────────────────
function getTeamPlayerIds(team) {
  const xiIds = Object.values(team.squad).filter(Boolean);
  return [...xiIds, ...team.bench];
}

function getAllClaimedPlayerIds(room) {
  const ids = [];
  room.teams.forEach(t => ids.push(...getTeamPlayerIds(t)));
  return ids;
}

function getPlayerById(id) {
  return PLAYERS.find(p => p.id === id) || null;
}

function isSquadComplete(team, formation) {
  const xiFull = formation.slots.every(s => !!team.squad[s.id]);
  const benchFull = team.bench.length >= team.benchSize;
  return xiFull && benchFull;
}

function isRoomDraftComplete(room) {
  const formation = getFormation(room.settings.modeKey);
  return room.teams.every(t => isSquadComplete(t, formation));
}
