// =============================================
// FUT TAHMIN - FORMASYON & POZİSYON KURALLARI
// Menajer Ligi (Draft & Auction) modu için
// =============================================

// Küçük Kadro: 1 Kaleci + 4 Orta Saha + 1 Santrafor (6 kişi)
const FORMATION_SMALL = {
  key: 'kucuk',
  label: 'Küçük Kadro (1-4-1)',
  defaultBudget: 50,
  defaultBench: 3,
  slots: [
    { id: 'GK1',  group: 'GK', label: 'Kaleci',      eligible: ['GK'], pos: { x: 50, y: 89 } },
    { id: 'MF1',  group: 'MF', label: 'Orta Saha 1', eligible: ['CM','CDM','CAM','LM','RM'], pos: { x: 20, y: 55 } },
    { id: 'MF2',  group: 'MF', label: 'Orta Saha 2', eligible: ['CM','CDM','CAM','LM','RM'], pos: { x: 40, y: 58 } },
    { id: 'MF3',  group: 'MF', label: 'Orta Saha 3', eligible: ['CM','CDM','CAM','LM','RM'], pos: { x: 60, y: 58 } },
    { id: 'MF4',  group: 'MF', label: 'Orta Saha 4', eligible: ['CM','CDM','CAM','LM','RM'], pos: { x: 80, y: 55 } },
    { id: 'ST1',  group: 'FW', label: 'Santrafor',   eligible: ['ST','CF','SS','LW','RW'], pos: { x: 50, y: 15 } }
  ]
};

// Büyük Kadro: Klasik kanatlı 4-2-3-1 (11 kişi)
const FORMATION_BIG = {
  key: 'buyuk',
  label: 'Büyük Kadro (4-2-3-1 Kanatlı)',
  defaultBudget: 100,
  defaultBench: 7,
  slots: [
    { id: 'GK1', group: 'GK', label: 'Kaleci',        eligible: ['GK'], pos: { x: 50, y: 89 } },
    { id: 'RB1', group: 'DF', label: 'Sağ Bek',       eligible: ['RB','RWB'], pos: { x: 86, y: 70 } },
    { id: 'CB1', group: 'DF', label: 'Stoper 1',      eligible: ['CB'], pos: { x: 62, y: 70 } },
    { id: 'CB2', group: 'DF', label: 'Stoper 2',      eligible: ['CB'], pos: { x: 38, y: 70 } },
    { id: 'LB1', group: 'DF', label: 'Sol Bek',       eligible: ['LB','LWB'], pos: { x: 14, y: 70 } },
    { id: 'CDM1',group: 'MF', label: 'Def. Orta Saha 1', eligible: ['CDM','CM'], pos: { x: 38, y: 51 } },
    { id: 'CDM2',group: 'MF', label: 'Def. Orta Saha 2', eligible: ['CDM','CM'], pos: { x: 62, y: 51 } },
    { id: 'RW1', group: 'MF', label: 'Sağ Kanat',     eligible: ['RW','RM'], pos: { x: 82, y: 31 } },
    { id: 'CAM1',group: 'MF', label: 'On Numara',     eligible: ['CAM','CM'], pos: { x: 50, y: 31 } },
    { id: 'LW1', group: 'MF', label: 'Sol Kanat',     eligible: ['LW','LM'], pos: { x: 18, y: 31 } },
    { id: 'ST1', group: 'FW', label: 'Santrafor',     eligible: ['ST','CF','SS'], pos: { x: 50, y: 12 } }
  ]
};

const FORMATION_442 = {
  key: '442', label: '4-4-2', defaultBudget: 100, defaultBench: 7,
  slots: [
    { id: 'GK1', group: 'GK', label: 'Kaleci', eligible: ['GK'], pos: { x: 50, y: 89 } },
    { id: 'RB1', group: 'DF', label: 'Sağ Bek', eligible: ['RB','RWB'], pos: { x: 86, y: 70 } },
    { id: 'CB1', group: 'DF', label: 'Stoper 1', eligible: ['CB'], pos: { x: 62, y: 70 } },
    { id: 'CB2', group: 'DF', label: 'Stoper 2', eligible: ['CB'], pos: { x: 38, y: 70 } },
    { id: 'LB1', group: 'DF', label: 'Sol Bek', eligible: ['LB','LWB'], pos: { x: 14, y: 70 } },
    { id: 'RM1', group: 'MF', label: 'Sağ Orta', eligible: ['RM','RW','CM'], pos: { x: 82, y: 48 } },
    { id: 'CM1', group: 'MF', label: 'Merkez 1', eligible: ['CM','CDM','CAM'], pos: { x: 60, y: 49 } },
    { id: 'CM2', group: 'MF', label: 'Merkez 2', eligible: ['CM','CDM','CAM'], pos: { x: 40, y: 49 } },
    { id: 'LM1', group: 'MF', label: 'Sol Orta', eligible: ['LM','LW','CM'], pos: { x: 18, y: 48 } },
    { id: 'ST1', group: 'FW', label: 'Forvet 1', eligible: ['ST','CF','SS'], pos: { x: 38, y: 17 } },
    { id: 'ST2', group: 'FW', label: 'Forvet 2', eligible: ['ST','CF','SS'], pos: { x: 62, y: 17 } }
  ]
};

const FORMATION_433 = {
  key: '433', label: '4-3-3', defaultBudget: 100, defaultBench: 7,
  slots: [
    { id: 'GK1', group: 'GK', label: 'Kaleci', eligible: ['GK'], pos: { x: 50, y: 89 } },
    { id: 'RB1', group: 'DF', label: 'Sağ Bek', eligible: ['RB','RWB'], pos: { x: 86, y: 70 } },
    { id: 'CB1', group: 'DF', label: 'Stoper 1', eligible: ['CB'], pos: { x: 62, y: 70 } },
    { id: 'CB2', group: 'DF', label: 'Stoper 2', eligible: ['CB'], pos: { x: 38, y: 70 } },
    { id: 'LB1', group: 'DF', label: 'Sol Bek', eligible: ['LB','LWB'], pos: { x: 14, y: 70 } },
    { id: 'CM1', group: 'MF', label: 'Merkez 1', eligible: ['CM','CDM'], pos: { x: 25, y: 49 } },
    { id: 'CM2', group: 'MF', label: 'Merkez 2', eligible: ['CM','CDM','CAM'], pos: { x: 50, y: 42 } },
    { id: 'CM3', group: 'MF', label: 'Merkez 3', eligible: ['CM','CAM'], pos: { x: 75, y: 49 } },
    { id: 'RW1', group: 'FW', label: 'Sağ Kanat', eligible: ['RW','RM','ST'], pos: { x: 82, y: 20 } },
    { id: 'ST1', group: 'FW', label: 'Santrafor', eligible: ['ST','CF','SS'], pos: { x: 50, y: 13 } },
    { id: 'LW1', group: 'FW', label: 'Sol Kanat', eligible: ['LW','LM','ST'], pos: { x: 18, y: 20 } }
  ]
};

const FORMATION_352 = {
  key: '352', label: '3-5-2', defaultBudget: 100, defaultBench: 7,
  slots: [
    { id: 'GK1', group: 'GK', label: 'Kaleci', eligible: ['GK'], pos: { x: 50, y: 89 } },
    { id: 'CB1', group: 'DF', label: 'Stoper 1', eligible: ['CB'], pos: { x: 24, y: 68 } },
    { id: 'CB2', group: 'DF', label: 'Stoper 2', eligible: ['CB'], pos: { x: 50, y: 73 } },
    { id: 'CB3', group: 'DF', label: 'Stoper 3', eligible: ['CB'], pos: { x: 76, y: 68 } },
    { id: 'RWB1', group: 'MF', label: 'Sağ Kanat Bek', eligible: ['RWB','RB','RM'], pos: { x: 88, y: 48 } },
    { id: 'CM1', group: 'MF', label: 'Merkez 1', eligible: ['CM','CDM'], pos: { x: 34, y: 51 } },
    { id: 'CM2', group: 'MF', label: 'Merkez 2', eligible: ['CM','CDM','CAM'], pos: { x: 50, y: 45 } },
    { id: 'CM3', group: 'MF', label: 'Merkez 3', eligible: ['CM','CAM'], pos: { x: 66, y: 51 } },
    { id: 'LWB1', group: 'MF', label: 'Sol Kanat Bek', eligible: ['LWB','LB','LM'], pos: { x: 12, y: 48 } },
    { id: 'ST1', group: 'FW', label: 'Forvet 1', eligible: ['ST','CF','SS'], pos: { x: 38, y: 16 } },
    { id: 'ST2', group: 'FW', label: 'Forvet 2', eligible: ['ST','CF','SS'], pos: { x: 62, y: 16 } }
  ]
};

const FORMATION_343 = {
  key: '343', label: '3-4-3', defaultBudget: 100, defaultBench: 7,
  slots: [
    { id: 'GK1', group: 'GK', label: 'Kaleci', eligible: ['GK'], pos: { x: 50, y: 89 } },
    { id: 'CB1', group: 'DF', label: 'Stoper 1', eligible: ['CB'], pos: { x: 24, y: 68 } },
    { id: 'CB2', group: 'DF', label: 'Stoper 2', eligible: ['CB'], pos: { x: 50, y: 73 } },
    { id: 'CB3', group: 'DF', label: 'Stoper 3', eligible: ['CB'], pos: { x: 76, y: 68 } },
    { id: 'RM1', group: 'MF', label: 'Sağ Orta', eligible: ['RM','RWB','CM'], pos: { x: 82, y: 48 } },
    { id: 'CM1', group: 'MF', label: 'Merkez 1', eligible: ['CM','CDM','CAM'], pos: { x: 60, y: 49 } },
    { id: 'CM2', group: 'MF', label: 'Merkez 2', eligible: ['CM','CDM','CAM'], pos: { x: 40, y: 49 } },
    { id: 'LM1', group: 'MF', label: 'Sol Orta', eligible: ['LM','LWB','CM'], pos: { x: 18, y: 48 } },
    { id: 'RW1', group: 'FW', label: 'Sağ Kanat', eligible: ['RW','RM','ST'], pos: { x: 82, y: 20 } },
    { id: 'ST1', group: 'FW', label: 'Santrafor', eligible: ['ST','CF','SS'], pos: { x: 50, y: 13 } },
    { id: 'LW1', group: 'FW', label: 'Sol Kanat', eligible: ['LW','LM','ST'], pos: { x: 18, y: 20 } }
  ]
};

const FORMATION_532 = {
  key: '532', label: '5-3-2', defaultBudget: 100, defaultBench: 7,
  slots: [
    { id: 'GK1', group: 'GK', label: 'Kaleci', eligible: ['GK'], pos: { x: 50, y: 89 } },
    { id: 'RWB1', group: 'DF', label: 'Sağ Kanat Bek', eligible: ['RWB','RB'], pos: { x: 88, y: 63 } },
    { id: 'CB1', group: 'DF', label: 'Stoper 1', eligible: ['CB'], pos: { x: 68, y: 71 } },
    { id: 'CB2', group: 'DF', label: 'Stoper 2', eligible: ['CB'], pos: { x: 50, y: 74 } },
    { id: 'CB3', group: 'DF', label: 'Stoper 3', eligible: ['CB'], pos: { x: 32, y: 71 } },
    { id: 'LWB1', group: 'DF', label: 'Sol Kanat Bek', eligible: ['LWB','LB'], pos: { x: 12, y: 63 } },
    { id: 'CM1', group: 'MF', label: 'Merkez 1', eligible: ['CM','CDM'], pos: { x: 30, y: 46 } },
    { id: 'CM2', group: 'MF', label: 'Merkez 2', eligible: ['CM','CDM','CAM'], pos: { x: 50, y: 42 } },
    { id: 'CM3', group: 'MF', label: 'Merkez 3', eligible: ['CM','CAM'], pos: { x: 70, y: 46 } },
    { id: 'ST1', group: 'FW', label: 'Forvet 1', eligible: ['ST','CF','SS'], pos: { x: 38, y: 16 } },
    { id: 'ST2', group: 'FW', label: 'Forvet 2', eligible: ['ST','CF','SS'], pos: { x: 62, y: 16 } }
  ]
};

const FORMATIONS = Object.freeze({
  kucuk: FORMATION_SMALL, buyuk: FORMATION_BIG, '442': FORMATION_442,
  '433': FORMATION_433, '352': FORMATION_352, '343': FORMATION_343, '532': FORMATION_532
});

function getFormation(modeKey) {
  return FORMATIONS[modeKey] || FORMATION_SMALL;
}

// Bir oyuncunun belirli bir slota uygun olup olmadığını kontrol eder
function isPlayerEligibleForSlot(player, slot) {
  return slot.eligible.includes(player.position);
}

// Takımın (squad) belirli bir oyuncu pozisyonu için uygun BOŞ slotunu bulur
// (önce XI slotları, sonra kadro sırasına göre); yoksa null döner
function findOpenSlotForPosition(team, formation, position) {
  for (const slot of formation.slots) {
    if (team.squad[slot.id]) continue; // dolu
    if (slot.eligible.includes(position)) return slot;
  }
  return null;
}

// Takımın kaç boş XI slotu ve boş yedek kulübesi kaldığını hesaplar
function countEmptySlots(team, formation) {
  const emptyXI = formation.slots.filter(s => !team.squad[s.id]).length;
  const emptyBench = team.benchSize - team.bench.length;
  return { emptyXI, emptyBench, total: emptyXI + emptyBench };
}

// Takımın bu pozisyondaki oyuncuyu XI'de veya yedekte barındırabilecek
// hiç boş yeri olup olmadığını (yani bu oyuncuyla ilgilenip ilgilenemeyeceğini) kontrol eder
function canTeamHostPosition(team, formation, position) {
  const openXI = findOpenSlotForPosition(team, formation, position);
  if (openXI) return true;
  return team.bench.length < team.benchSize; // yedek kulübesinde pozisyon serbesttir
}

globalThis.FZFormations = Object.freeze({ all: FORMATIONS, getFormation });
