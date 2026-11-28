// =============================================
// FUT TAHMIN - LİG FİKSTÜRÜ & PUAN DURUMU
// =============================================

// İki takımda iç/dış saha rövanş, üç veya daha çok takımda tek devreli
// round-robin üretir. Tek sayıda takım varsa bir "bay" (bye) turu eklenir.
function generateRoundRobinFixtures(teamIds) {
  let ids = [...teamIds];
  const hasBye = ids.length % 2 !== 0;
  if (hasBye) ids.push(null); // bay turu

  const n = ids.length;
  const rounds = n - 1;
  const half = n / 2;
  const fixtures = [];

  let arr = [...ids];
  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < half; i++) {
      const home = arr[i];
      const away = arr[n - 1 - i];
      if (home !== null && away !== null) {
        fixtures.push({
          id: `md${r + 1}_${home}_${away}`,
          matchday: r + 1,
          leg: 1,
          home, away,
          played: false,
          homeGoals: null, awayGoals: null,
          events: null, stats: null
        });
      }
    }
    // ilk elemanı sabit tut, diğerlerini rotasyona sok
    const fixed = arr[0];
    const rest = arr.slice(1);
    rest.unshift(rest.pop());
    arr = [fixed, ...rest];
  }
  if (teamIds.length === 2 && fixtures.length === 1) {
    const first = fixtures[0];
    fixtures.push({
      id: `md2_${first.away}_${first.home}`,
      matchday: 2,
      leg: 2,
      rematchOf: first.id,
      home: first.away, away: first.home,
      played: false,
      homeGoals: null, awayGoals: null,
      events: null, stats: null
    });
  }
  return fixtures;
}

// Puan durumu tablosunu hesaplar
function computeStandings(room) {
  const table = {};
  room.teams.forEach(t => {
    table[t.id] = {
      teamId: t.id, teamName: t.teamName,
      played: 0, won: 0, draw: 0, lost: 0,
      goalsFor: 0, goalsAgainst: 0, points: 0
    };
  });

  room.fixtures.forEach(f => {
    if (!f.played) return;
    const home = table[f.home], away = table[f.away];
    if (!home || !away) return;

    home.played++; away.played++;
    home.goalsFor += f.homeGoals; home.goalsAgainst += f.awayGoals;
    away.goalsFor += f.awayGoals; away.goalsAgainst += f.homeGoals;

    if (f.homeGoals > f.awayGoals) { home.won++; home.points += 3; away.lost++; }
    else if (f.homeGoals < f.awayGoals) { away.won++; away.points += 3; home.lost++; }
    else { home.draw++; away.draw++; home.points += 1; away.points += 1; }
  });

  return Object.values(table).sort((a, b) => {
    if (b.points !== a.points) return b.points - a.points;
    const gdA = a.goalsFor - a.goalsAgainst, gdB = b.goalsFor - b.goalsAgainst;
    if (gdB !== gdA) return gdB - gdA;
    if (b.goalsFor !== a.goalsFor) return b.goalsFor - a.goalsFor;
    return a.teamName.localeCompare(b.teamName);
  });
}

function getNextUnplayedFixture(room) {
  return room.fixtures.find(f => !f.played) || null;
}

function isLeagueComplete(room) {
  const expected = room.teams.length === 2 ? 2 : room.teams.length * (room.teams.length - 1) / 2;
  return expected > 0 && room.fixtures.length === expected && room.fixtures.every(f => f.played);
}

function getChampion(room) {
  if (!isLeagueComplete(room)) return null;
  const standings = computeStandings(room);
  return standings[0] || null;
}
