// =============================================
// FUT TAHMIN - TEKNİK DİREKTÖR VERİTABANI
// Tactical multipliers are fictional game balance, not real ratings or current employment claims.
// Menajer Ligi (Draft & Auction) modu için
// =============================================
// Her teknik direktörün oyun tarzı, maç motorunda
// takımın hücum/orta saha/defans/pres güçlerine
// çarpan (multiplier) olarak uygulanır.
// variance: maçtaki sürpriz/rastgelelik payını etkiler
//           (düşük = tutarlı/öngörülebilir, yüksek = cesur/dalgalı)
// =============================================

const MANAGERS = [
  {
    id: 'guardiola', name: 'Pep Guardiola', nationality: 'İspanya', flag: '🇪🇸',
    philosophy: 'Pozisyon Oyunu',
    desc: 'Topa sahip olmayı ve saha genişliğini kullanmayı önceleyen, dünyanın en etkili taktik beyinlerinden biri.',
    mult: { attack: 1.15, midfield: 1.22, defense: 0.95, pressing: 1.10 }, variance: 0.90
  },
  {
    id: 'klopp', name: 'Jürgen Klopp', nationality: 'Almanya', flag: '🇩🇪',
    philosophy: 'Gegenpressing',
    desc: 'Topu kaybettiği anda anında baskı kuran, yüksek tempolu ve duygusal bir futbol anlayışı.',
    mult: { attack: 1.16, midfield: 1.08, defense: 1.00, pressing: 1.28 }, variance: 1.05
  },
  {
    id: 'ancelotti', name: 'Carlo Ancelotti', nationality: 'İtalya', flag: '🇮🇹',
    philosophy: 'Denge Ustası',
    desc: 'Yıldızları yönetme sanatının efsanesi. Sakin, dengeli ve büyük maçlarda asla paniklemeyen bir duruş.',
    mult: { attack: 1.05, midfield: 1.06, defense: 1.08 , pressing: 0.95 }, variance: 0.80
  },
  {
    id: 'mourinho', name: 'José Mourinho', nationality: 'Portekiz', flag: '🇵🇹',
    philosophy: 'Kontra Atak',
    desc: '"Özel Bir Adam". Sağlam defans kurup rakibin hatasını kontra atakla cezalandıran pragmatik bir usta.',
    mult: { attack: 0.95, midfield: 0.95, defense: 1.38, pressing: 0.88 }, variance: 0.85, counterBonus: 1.20
  },
  {
    id: 'italiano', name: 'Vincenzo Italiano', nationality: 'İtalya', flag: '🇮🇹',
    philosophy: 'Yüksek Pres',
    desc: 'Topa sahip olarak ve sahanın her noktasında agresif pres uygulayarak oynamayı seven modern bir teknik adam.',
    mult: { attack: 1.20, midfield: 1.21, defense: 0.95, pressing: 1.38 }, variance: 1.05
  },
  {
    id: 'montella', name: 'Vincenzo Montella', nationality: 'İtalya', flag: '🇮🇹',
    philosophy: 'Zarif Hücum',
    desc: 'Estetik ve akıcı hücum futbolunu benimseyen, eski bir santrafor kökenli zarif bir teknik direktör.',
    mult: { attack: 1.12, midfield: 1.10, defense: 0.90, pressing: 1.00 }, variance: 1.08
  },
  {
    id: 'sergen', name: 'Sergen Yalçın', nationality: 'Türkiye', flag: '🇹🇷',
    philosophy: 'Cesur Hücum',
    desc: 'Vizyoner ve cüretkâr. Hücumda çok adam bulundurmaktan çekinmeyen, inişli çıkışlı ama etkileyici bir tarz.',
    mult: { attack: 1.18, midfield: 1.00, defense: 0.88, pressing: 1.05 }, variance: 1.25
  },
  {
    id: 'okan', name: 'Okan Buruk', nationality: 'Türkiye', flag: '🇹🇷',
    philosophy: 'Organize Denge',
    desc: 'Şampiyonluklar kazanmış disiplinli ve dengeli bir anlayış. Kanatları etkili kullanan organize bir sistem.',
    mult: { attack: 1.06, midfield: 1.06, defense: 1.04, pressing: 1.00 }, variance: 0.95
  },
  {
    id: 'kartal', name: 'İsmail Kartal', nationality: 'Türkiye', flag: '🇹🇷',
    philosophy: 'Pragmatik Düzen',
    desc: 'Tecrübeli ve sabırlı. Sağlam bir orta saha ile öngörülebilir, disiplinli bir oyun kurar.',
    mult: { attack: 1.00, midfield: 1.08, defense: 1.10, pressing: 1.00 }, variance: 0.88
  },
  {
    id: 'senol', name: 'Şenol Güneş', nationality: 'Türkiye', flag: '🇹🇷',
    philosophy: 'Demir Disiplin',
    desc: 'Türk futbolunun en tecrübeli isimlerinden. Sağlam savunma ve disiplinli takım oyunuyla tanınır.',
    mult: { attack: 0.94, midfield: 1.00, defense: 1.24, pressing: 0.90 }, variance: 0.80
  },
  {
    id: 'terim', name: 'Fatih Terim', nationality: 'Türkiye', flag: '🇹🇷',
    philosophy: "İmparator Ruhu",
    desc: 'Motivasyon ve büyük maç tecrübesinin efsanesi. Taraftarı ve takımı coşturan lider bir duruş.',
    mult: { attack: 1.10, midfield: 1.06, defense: 1.04, pressing: 1.00 }, variance: 1.00
  },
  {
    id: 'ardaturan', name: 'Arda Turan', nationality: 'Türkiye', flag: '🇹🇷',
    philosophy: 'Genç Cüret',
    desc: 'Oyunculuğundan gelen hücum içgüdüsünü teknik direktörlüğüne taşıyan, yüksek riskli/yüksek ödüllü genç bir isim.',
    mult: { attack: 1.26, midfield: 1.05, defense: 0.85, pressing: 1.05 }, variance: 1.28
  }
];

// Havuzdan N adet benzersiz, rastgele teknik direktör aday listesi döndürür
function getRandomManagerCandidates(excludeIds, count) {
  const excluded = new Set(excludeIds || []);
  const pool = MANAGERS.filter(m => !excluded.has(m.id));
  const shuffled = [...pool];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled.slice(0, Math.max(0, Number.isFinite(count) ? Math.floor(count) : 0));
}

function getManagerById(id) {
  return MANAGERS.find(m => m.id === id) || null;
}
