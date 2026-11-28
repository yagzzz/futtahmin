// =============================================
// FUT TAHMIN - MAÇ SİMÜLASYON MOTORU
// =============================================
// Kadro + teknik direktör verisinden takım güçlerini hesaplar,
// dakika dakika olay üreterek gerçekçi bir maç simüle eder.
// =============================================

// ── Oyuncu Reytingi (0-99 arası) ─────────────────────
function getPlayerRating(player) {
  if (!player) return 55;

  if (player.retired) {
    // Efsaneler: yaşa göre değil, ününe/zorluk kademesine göre reyting alır
    const legendTiers = { easy: 93, normal: 88, hard: 84, extreme: 80 };
    return legendTiers[player.difficulty] || 85;
  }


  // The roster intentionally does not claim current market valuations or
  // performance statistics. `FZPool.ratingOf` is an editorial game-balance
  // value derived from documented recognition metadata, not a real rating.
  const base = typeof FZPool !== 'undefined' && FZPool.ratingOf
    ? FZPool.ratingOf(player)
    : 60;

  // Yaş eğrisi (pozisyona göre kaleciler daha yavaş düşer)
  let ageFactor = 1.0;
  const age = player.age || 25;
  const isGK = player.position === 'GK';
  if (age < 19) ageFactor = 0.93;
  else if (age < 21) ageFactor = 0.97;
  else if (age <= 23) ageFactor = 1.00;
  else if (age <= 29) ageFactor = 1.06;
  else if (age <= 32) ageFactor = isGK ? 1.03 : 1.00;
  else if (age <= 35) ageFactor = isGK ? 0.98 : 0.92;
  else ageFactor = isGK ? 0.93 : 0.85;

  return Math.round(Math.max(50, Math.min(92, base * ageFactor)));
}

// ── Takım Güç Bileşenleri ─────────────────────────────
// formation.slots üzerinden grup bazlı ortalama reyting hesaplar
function computeTeamPower(team, formation) {
  const groups = { GK: [], DF: [], MF: [], FW: [] };

  formation.slots.forEach(slot => {
    const playerId = team.squad[slot.id];
    const player = playerId ? getPlayerById(playerId) : null;
    const rating = getPlayerRating(player);
    groups[slot.group].push(rating);
  });

  const avg = arr => arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 60;

  const gkRating   = avg(groups.GK);
  const defRating  = avg(groups.DF.length ? groups.DF : groups.GK); // küçük moddan DF yoksa GK baz al
  const mfRating   = avg(groups.MF);
  const fwRating   = avg(groups.FW);

  return {
    gk: gkRating,
    defense: (defRating * 0.75 + gkRating * 0.25),
    midfield: mfRating,
    attack: (fwRating * 0.7 + mfRating * 0.3)
  };
}

// Teknik direktör çarpanlarını uygular
function applyManagerStyle(power, manager) {
  if (!manager) return { ...power, pressing: 1.0 };
  const m = manager.mult;
  return {
    gk: power.gk,
    defense: power.defense * m.defense,
    midfield: power.midfield * m.midfield,
    attack: power.attack * m.attack,
    pressing: m.pressing
  };
}

// Oyun planı sadece simülasyon dengesi içindir; gerçek futbol taktiği veya
// oyuncu performansı iddiası değildir. Rövanş öncesi herkes değiştirebilir.
function applyTactic(power, tactic) {
  const plans = {
    defense: { defense: 1.08, midfield: 0.98, attack: 0.91, pressing: 0.92 },
    balanced: { defense: 1, midfield: 1, attack: 1, pressing: 1 },
    attack: { defense: 0.93, midfield: 1.03, attack: 1.09, pressing: 1.08 }
  };
  const plan = plans[tactic] || plans.balanced;
  return {
    gk: power.gk,
    defense: power.defense * plan.defense,
    midfield: power.midfield * plan.midfield,
    attack: power.attack * plan.attack,
    pressing: power.pressing * plan.pressing
  };
}

// ── Yardımcı: Kadrodan gol atma ihtimali yüksek oyuncu seç ──
function pickScorer(team, formation) {
  const weighted = [];
  formation.slots.forEach(slot => {
    const playerId = team.squad[slot.id];
    if (!playerId) return;
    const player = getPlayerById(playerId);
    if (!player) return;
    let weight = 1;
    if (slot.group === 'FW') weight = 6;
    else if (slot.group === 'MF') weight = 3;
    else if (slot.group === 'DF') weight = 1;
    else weight = 0.3; // GK
    weighted.push({ player, weight });
  });
  if (weighted.length === 0) return null;
  const total = weighted.reduce((s, w) => s + w.weight, 0);
  let r = Math.random() * total;
  for (const w of weighted) {
    r -= w.weight;
    if (r <= 0) return w.player;
  }
  return weighted[weighted.length - 1].player;
}

function pickCardedPlayer(team, formation) {
  const ids = formation.slots.map(s => team.squad[s.id]).filter(Boolean);
  if (ids.length === 0) return null;
  const player = getPlayerById(ids[Math.floor(Math.random() * ids.length)]);
  return player;
}

// ── Ana Simülasyon Fonksiyonu ─────────────────────────
// Döner: { homeGoals, awayGoals, events:[{minute,type,text,team}], stats }
function simulateMatch(homeTeam, awayTeam, formation) {
  const homeManager = getManagerById(homeTeam.managerId);
  const awayManager = getManagerById(awayTeam.managerId);

  const homeBasePower = applyTactic(applyManagerStyle(computeTeamPower(homeTeam, formation), homeManager), homeTeam.tactic);
  const awayBasePower = applyTactic(applyManagerStyle(computeTeamPower(awayTeam, formation), awayManager), awayTeam.tactic);

  const homeVariance = homeManager ? homeManager.variance : 1.0;
  const awayVariance = awayManager ? awayManager.variance : 1.0;

  const events = [];
  let homeGoals = 0, awayGoals = 0;
  let homeShots = 0, awayShots = 0, homeShotsOnTarget = 0, awayShotsOnTarget = 0;
  let homeCorners = 0, awayCorners = 0, homeCards = 0, awayCards = 0;
  let homePossessionTicks = 0;

  events.push({ minute: 0, type: 'start', text: `⚽ Maç başladı: ${homeTeam.teamName} vs ${awayTeam.teamName}`, team: null });

  // Orta saha + pres mücadelesi -> o dakika hangi takım baskın
  const homeMidControl = homeBasePower.midfield * homeBasePower.pressing;
  const awayMidControl = awayBasePower.midfield * awayBasePower.pressing;

  for (let minute = 1; minute <= 90; minute++) {
    // Yarı zaman
    if (minute === 46) {
      events.push({ minute, type: 'half', text: `⏸️ İlk yarı sona erdi: ${homeTeam.teamName} ${homeGoals} - ${awayGoals} ${awayTeam.teamName}`, team: null });
    }

    // Bu dakika hangi takım baskın (orta saha gücüne göre olasılık)
    const homeDominanceProb = homeMidControl / (homeMidControl + awayMidControl);
    const dominant = Math.random() < homeDominanceProb ? 'home' : 'away';
    if (dominant === 'home') homePossessionTicks++;

    const attackingPower = dominant === 'home' ? homeBasePower.attack : awayBasePower.attack;
    const defendingPower = dominant === 'home' ? awayBasePower.defense : homeBasePower.defense;
    const defendingGK    = dominant === 'home' ? awayBasePower.gk : homeBasePower.gk;
    const variance       = dominant === 'home' ? homeVariance : awayVariance;

    // Şans yaratma olasılığı (dakikada ~%14 baz, güç farkına göre skalalanır)
    const powerRatio = attackingPower / ((attackingPower + defendingPower) / 2);
    let chanceProb = 0.13 * powerRatio;
    chanceProb *= (0.85 + Math.random() * 0.3 * variance); // rastgelelik payı
    chanceProb = Math.min(0.32, Math.max(0.04, chanceProb));

    if (Math.random() < chanceProb) {
      const attTeam = dominant === 'home' ? homeTeam : awayTeam;
      const defTeamName = dominant === 'home' ? awayTeam.teamName : homeTeam.teamName;

      if (dominant === 'home') homeShots++; else awayShots++;

      // Şut isabetli mi?
      const onTargetProb = 0.42 + (attackingPower - defendingPower) / 400;
      const onTarget = Math.random() < Math.max(0.2, Math.min(0.75, onTargetProb));

      if (!onTarget) {
        // Kaçan şut / auta / direkten
        const flavor = Math.random();
        if (flavor < 0.4) {
          events.push({ minute, type: 'miss', text: `🎯 ${minute}' — ${attTeam.teamName} pozisyon buldu ama şut auta gitti.`, team: dominant });
        } else if (flavor < 0.55) {
          if (dominant === 'home') homeCorners++; else awayCorners++;
          events.push({ minute, type: 'corner', text: `🚩 ${minute}' — ${attTeam.teamName} korner kazandı.`, team: dominant });
        } else if (flavor < 0.65) {
          events.push({ minute, type: 'post', text: `🥅 ${minute}' — ${attTeam.teamName}'in şutu direkten döndü!`, team: dominant });
        }
        continue;
      }

      if (dominant === 'home') homeShotsOnTarget++; else awayShotsOnTarget++;

      // Kaleci kurtarışı mı, gol mü?
      const goalProb = Math.max(0.12, Math.min(0.75, (attackingPower - defendingGK * 0.6) / 100 + 0.32));
      const isGoal = Math.random() < goalProb;

      if (isGoal) {
        const scorer = pickScorer(attTeam, formation);
        const scorerName = scorer ? scorer.name : 'Bilinmeyen Oyuncu';
        if (dominant === 'home') { homeGoals++; } else { awayGoals++; }
        events.push({
          minute, type: 'goal',
          text: `⚽ GOL! ${minute}' — ${scorerName} (${attTeam.teamName}) skoru ${homeGoals}-${awayGoals} yaptı!`,
          team: dominant, scorer: scorerName
        });
      } else {
        events.push({ minute, type: 'save', text: `🧤 ${minute}' — ${defTeamName} kalecisi harika bir kurtarış yaptı!`, team: dominant });
      }
    }

    // Kart olasılığı (pres yüksek takımlarda biraz daha fazla)
    const cardBaseProb = 0.006 * ((homeBasePower.pressing + awayBasePower.pressing) / 2);
    if (Math.random() < cardBaseProb) {
      const cardedSide = Math.random() < 0.5 ? 'home' : 'away';
      const cardedTeam = cardedSide === 'home' ? homeTeam : awayTeam;
      const player = pickCardedPlayer(cardedTeam, formation);
      if (player) {
        if (cardedSide === 'home') homeCards++; else awayCards++;
        events.push({ minute, type: 'card', text: `🟨 ${minute}' — ${player.name} (${cardedTeam.teamName}) sarı kart gördü.`, team: cardedSide });
      }
    }
  }

  events.push({
    minute: 90, type: 'end',
    text: `🏁 Maç sona erdi: ${homeTeam.teamName} ${homeGoals} - ${awayGoals} ${awayTeam.teamName}`,
    team: null
  });

  const totalTicks = 90;
  return {
    homeGoals, awayGoals, events,
    stats: {
      home: { shots: homeShots, onTarget: homeShotsOnTarget, corners: homeCorners, cards: homeCards, possession: Math.round((homePossessionTicks / totalTicks) * 100) },
      away: { shots: awayShots, onTarget: awayShotsOnTarget, corners: awayCorners, cards: awayCards, possession: 100 - Math.round((homePossessionTicks / totalTicks) * 100) }
    }
  };
}
