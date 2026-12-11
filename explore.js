// Questionario ed Esplora (tappa 7)
// Qui ci sono le domande del questionario e il "punteggio" dei luoghi suggeriti.
// Le risposte stanno nel viaggio: trip.prefs = { likes, pace, start, walk, food, spend, done, updatedAt }
// (il budget va in trip.budget e il mezzo in trip.travelMode, come già prima).

// ---------- Le 9 domande ----------
export const LIKES = [
  { value: 'arte', label: 'Arte e musei', icon: '🖼️' },
  { value: 'storia', label: 'Storia e monumenti', icon: '🏰' },
  { value: 'natura', label: 'Natura e parchi', icon: '🌳' },
  { value: 'mare', label: 'Mare e spiagge', icon: '🏖️' },
  { value: 'divertimento', label: 'Divertimento e parchi tematici', icon: '🎢' },
  { value: 'shopping', label: 'Shopping', icon: '🛍️' },
  { value: 'cibo', label: 'Cibo tipico', icon: '🍜' },
  { value: 'notte', label: 'Vita notturna', icon: '🌙' },
];
export const PACES = [
  { value: 'relax', label: 'Rilassato', sub: '2-3 tappe al giorno', icon: '🐢', max: 3 },
  { value: 'medium', label: 'Equilibrato', sub: '3-4 tappe al giorno', icon: '🚶', max: 4 },
  { value: 'intense', label: 'Intenso', sub: '5 o più tappe al giorno', icon: '🏃', max: 8 },
];
export const STARTS = [
  { value: 'early', label: 'Presto', sub: 'prima delle 9', icon: '🌅', time: '08:30' },
  { value: 'normal', label: 'Normale', sub: 'tra le 9 e le 10', icon: '☀️', time: '09:30' },
  { value: 'late', label: 'Con calma', sub: 'dopo le 10', icon: '😴', time: '10:30' },
];
// min = minuti a piedi tra una tappa e l'altra oltre cui suggeriamo un mezzo; radius = dove cercare (metri)
export const WALKS = [
  { value: 'little', label: 'Poco', sub: 'meno di 15 minuti tra le tappe', icon: '🪑', min: 15, radius: 1200 },
  { value: 'some', label: 'Abbastanza', sub: 'fino a 30 minuti', icon: '🚶', min: 30, radius: 2500 },
  { value: 'lots', label: 'Tanto', sub: 'camminare non ci pesa', icon: '🥾', min: 60, radius: 4500 },
];
export const FOODS = [
  { value: 'none', label: 'Nessuna', icon: '👍' },
  { value: 'veg', label: 'Vegetariano', icon: '🥗' },
  { value: 'vegan', label: 'Vegano', icon: '🌱' },
  { value: 'gluten', label: 'Senza glutine', icon: '🌾' },
  { value: 'kids', label: 'Cucina per bambini', icon: '🧒' },
  { value: 'local', label: 'Cucina locale', icon: '🍲' },
];
export const SPENDS = [
  { value: 'low', label: 'Economico', icon: '💶' },
  { value: 'mid', label: 'Medio', icon: '💶💶' },
  { value: 'high', label: 'Alto', icon: '💶💶💶' },
];
export const MOVES = [
  { value: 'walk', label: 'A piedi', sub: 'e qualche mezzo ogni tanto', icon: '🚶' },
  { value: 'transit', label: 'Mezzi pubblici', sub: 'metro, bus, treni', icon: '🚇' },
  { value: 'drive', label: 'Auto', sub: 'propria o a noleggio', icon: '🚗' },
];

export const QUESTIONS = [
  { n: 1, key: 'people', title: 'Chi viaggia?', hint: 'Nome e fascia d\'età di ognuno: con bambini o nonni i suggerimenti cambiano.' },
  { n: 2, key: 'likes', title: 'Che cosa vi piace di più?', hint: 'Scegline fino a 3.', options: LIKES, multi: 3 },
  { n: 3, key: 'pace', title: 'Che ritmo preferite?', options: PACES },
  { n: 4, key: 'start', title: 'A che ora iniziate la giornata?', options: STARTS },
  { n: 5, key: 'walk', title: 'Quanto volete camminare?', options: WALKS },
  { n: 6, key: 'food', title: 'Esigenze sul cibo?', hint: 'Puoi sceglierne più di una.', options: FOODS, multi: 6 },
  { n: 7, key: 'budget', title: 'Budget complessivo del viaggio?', hint: 'Facoltativo: serve per gli avvisi nelle Spese (all\'80% e al 100%).' },
  { n: 8, key: 'spend', title: 'Che stile di spesa per mangiare e divertirsi?', options: SPENDS },
  { n: 9, key: 'move', title: 'Come vi spostate sul posto?', options: MOVES },
];
export const TOTAL = QUESTIONS.length;

export const prefsOf = (trip) => (trip.prefs && typeof trip.prefs === 'object' ? trip.prefs : {});
const pick = (list, v) => list.find((x) => x.value === v) || null;
export const paceOf = (trip) => pick(PACES, prefsOf(trip).pace);
export const startOf = (trip) => pick(STARTS, prefsOf(trip).start);
export const walkOf = (trip) => pick(WALKS, prefsOf(trip).walk);
const hasAge = (trip, ages) => (trip.participants || []).some((p) => ages.includes(p.age));
export const withKids = (trip) => hasAge(trip, ['0-3', '4-10']);
export const withSeniors = (trip) => hasAge(trip, ['over65']);

// Minuti a piedi oltre cui suggeriamo un mezzo (con i nonni un po' meno)
export function walkLimitMin(trip) {
  const w = walkOf(trip);
  const base = w ? w.min : 30;
  return withSeniors(trip) ? Math.max(10, Math.round(base * 0.7)) : base;
}

// Le risposte scritte in breve, per le Impostazioni del viaggio
export function summary(trip) {
  const p = prefsOf(trip);
  const out = [];
  const likes = (p.likes || []).map((v) => pick(LIKES, v)).filter(Boolean);
  if (likes.length) out.push(['Vi piace', likes.map((x) => x.label.toLowerCase()).join(', ')]);
  if (paceOf(trip)) out.push(['Ritmo', `${paceOf(trip).label.toLowerCase()} (${paceOf(trip).sub})`]);
  if (startOf(trip)) out.push(['Si parte', `${startOf(trip).label.toLowerCase()} (${startOf(trip).sub})`]);
  if (walkOf(trip)) out.push(['A piedi', `${walkOf(trip).label.toLowerCase()} (${walkOf(trip).sub})`]);
  const food = (p.food || []).map((v) => pick(FOODS, v)).filter(Boolean);
  if (food.length) out.push(['Cibo', food.map((x) => x.label.toLowerCase()).join(', ')]);
  if (pick(SPENDS, p.spend)) out.push(['Spesa', pick(SPENDS, p.spend).label.toLowerCase()]);
  return out;
}

// Pulizia delle risposte arrivate da un backup
export function cleanPrefs(p) {
  if (!p || typeof p !== 'object') return null;
  const one = (list, v) => (pick(list, v) ? v : undefined);
  const many = (list, v, max) => (Array.isArray(v) ? [...new Set(v.filter((x) => pick(list, x)))].slice(0, max) : []);
  const out = {
    likes: many(LIKES, p.likes, 3), food: many(FOODS, p.food, 6),
    pace: one(PACES, p.pace), start: one(STARTS, p.start), walk: one(WALKS, p.walk), spend: one(SPENDS, p.spend),
    done: p.done === true, updatedAt: typeof p.updatedAt === 'string' ? p.updatedAt : '',
  };
  Object.keys(out).forEach((k) => out[k] === undefined && delete out[k]);
  return out;
}

// ---------- Esplora: le quattro grandi categorie ----------
// cats = categorie di Geoapify da chiedere; alt = di riserva se Geoapify rifiuta la ricerca
export const EXPLORE = [
  { value: 'poi', label: 'Punti d\'interesse', icon: '🏛️', kind: 'visita',
    cats: 'tourism.sights,tourism.attraction,heritage,religion.place_of_worship', alt: 'tourism.sights,tourism.attraction' },
  { value: 'attr', label: 'Attrazioni', icon: '🎟️', kind: 'visita',
    cats: 'entertainment.museum,entertainment.culture,entertainment.zoo,entertainment.aquarium,entertainment.theme_park,entertainment.water_park,tourism.attraction.viewpoint',
    alt: 'entertainment.museum,entertainment.zoo,entertainment.aquarium' },
  { value: 'fun', label: 'Divertimento', icon: '🎡', kind: 'svago',
    cats: 'leisure.park,leisure.playground,beach,entertainment.cinema,entertainment.bowling_alley,entertainment.miniature_golf,entertainment.activity_park,commercial.shopping_mall,commercial.marketplace,commercial.department_store,catering.bar,catering.pub,adult.nightclub',
    alt: 'leisure.park,leisure.playground,beach,entertainment.cinema,commercial.shopping_mall' },
  { value: 'food', label: 'Cibo e ristoranti', icon: '🍽️', kind: 'cibo',
    cats: 'catering.restaurant,catering.cafe,catering.ice_cream,catering.fast_food', alt: 'catering' },
];
export const exploreOf = (v) => EXPLORE.find((c) => c.value === v) || null;

// Le categorie che vi piacciono vengono per prime
export function exploreOrder(trip) {
  const likes = prefsOf(trip).likes || [];
  const weight = { poi: ['storia'], attr: ['arte', 'divertimento'], fun: ['natura', 'mare', 'divertimento', 'shopping', 'notte'], food: ['cibo'] };
  return EXPLORE.map((c, i) => ({ c, w: weight[c.value].filter((x) => likes.includes(x)).length, i }))
    .sort((a, b) => b.w - a.w || a.i - b.i).map((x) => x.c);
}

// Filtri sul cibo (chiesti direttamente a Geoapify)
export const DIETS = [
  { value: 'veg', label: 'Vegetariano', cond: 'vegetarian', has: (p) => p.veg || p.vegan },
  { value: 'vegan', label: 'Vegano', cond: 'vegan', has: (p) => p.vegan },
  { value: 'gluten', label: 'Senza glutine', cond: 'gluten_free', has: (p) => p.glutenFree },
];
export const defaultDiet = (trip) => {
  const f = prefsOf(trip).food || [];
  return f.includes('vegan') ? 'vegan' : f.includes('veg') ? 'veg' : f.includes('gluten') ? 'gluten' : '';
};

// Raggio di ricerca: dipende da quanto volete camminare e da come vi spostate
export function exploreRadius(trip) {
  const w = walkOf(trip);
  let r = w ? w.radius : 2000;
  if (withSeniors(trip)) r = Math.round(r * 0.7);
  if (trip.travelMode === 'drive') r = Math.max(r, 8000);
  else if (trip.travelMode === 'transit') r = Math.max(r, 5000);
  return r;
}

// La cucina del Paese del viaggio (per "Cucina locale" e "Cibo tipico")
const LOCAL_CUISINE = {
  it: ['italian', 'regional', 'pizza'], jp: ['japanese', 'ramen', 'sushi', 'udon', 'soba', 'tempura', 'yakitori', 'okonomiyaki', 'teppanyaki'],
  fr: ['french', 'crepe', 'regional'], es: ['spanish', 'tapas', 'regional'], pt: ['portuguese', 'regional'], gr: ['greek'],
  de: ['german', 'regional'], at: ['austrian', 'german'], gb: ['british', 'fish_and_chips'], ie: ['irish'], us: ['american', 'burger', 'barbecue'],
  mx: ['mexican'], th: ['thai'], cn: ['chinese'], in: ['indian'], tr: ['turkish', 'kebab'], ma: ['moroccan'], hr: ['croatian', 'regional'],
  vn: ['vietnamese'], kr: ['korean'], nl: ['dutch'], be: ['belgian'], ch: ['swiss'], hu: ['hungarian'], cz: ['czech'], pl: ['polish'],
};
const isLocalFood = (p, cc) => !!p.cuisine && (LOCAL_CUISINE[cc] || ['regional']).some((c) => p.cuisine.includes(c));

const has = (p, ...prefixes) => (p.categories || []).some((c) => prefixes.some((x) => c === x || c.startsWith(`${x}.`)));
const KIDS = ['leisure.playground', 'entertainment.zoo', 'entertainment.aquarium', 'entertainment.theme_park', 'entertainment.water_park', 'entertainment.miniature_golf', 'entertainment.activity_park', 'catering.ice_cream', 'beach'];
const NIGHT = ['catering.bar', 'catering.pub', 'adult.nightclub'];
const LIKE_CATS = {
  arte: ['entertainment.museum', 'entertainment.culture'],
  storia: ['tourism.sights', 'heritage', 'religion.place_of_worship', 'building.historic'],
  natura: ['leisure.park', 'natural', 'national_park', 'tourism.attraction.viewpoint'],
  mare: ['beach'],
  divertimento: ['entertainment.theme_park', 'entertainment.water_park', 'entertainment.zoo', 'entertainment.aquarium', 'entertainment.activity_park', 'entertainment.bowling_alley', 'entertainment.miniature_golf', 'entertainment.cinema'],
  shopping: ['commercial'],
  notte: NIGHT,
};

// ---------- Il punteggio di un luogo ----------
// ctx = { trip, cat, zoneLabel, nearStops: [{lat,lon}], radius }
// Restituisce { score, reasons } (reasons = frasi brevi, la prima è la più importante)
export function scorePlace(p, ctx, metersBetween) {
  const { trip, cat } = ctx;
  const pr = prefsOf(trip);
  const likes = pr.likes || [];
  const food = pr.food || [];
  const cc = (trip.geo && trip.geo.cc) || p.cc || '';
  let score = 0;
  const reasons = [];
  const add = (pts, why) => { score += pts; if (why && !reasons.includes(why)) reasons.push(why); };

  // 1. Quello che vi piace
  likes.forEach((l) => {
    if (LIKE_CATS[l] && has(p, ...LIKE_CATS[l])) add(3, `Vi piace: ${LIKES.find((x) => x.value === l).label.toLowerCase()}`);
  });
  if (likes.includes('cibo') && cat.value === 'food' && isLocalFood(p, cc)) add(3, 'Cibo tipico del posto');
  // Vita notturna solo se vi interessa
  if (has(p, ...NIGHT) && !likes.includes('notte')) score -= withKids(trip) ? 6 : 3;
  if (has(p, 'adult.nightclub') && withKids(trip)) score -= 10;

  // 2. Età di chi viaggia
  if (withKids(trip) && has(p, ...KIDS)) add(3, 'Adatto ai bambini');
  if (withKids(trip) && has(p, 'leisure.park') && !has(p, 'leisure.playground')) add(1);

  // 3. Luogo famoso (ha una pagina su Wikipedia)
  if (p.famous) add(cat.value === 'food' ? 1 : 3, cat.value === 'food' ? '' : 'Luogo famoso');

  // 4. Cibo: diete, cucina locale, stile di spesa
  if (cat.value === 'food') {
    if (food.includes('vegan') && p.vegan) add(3, 'Ha piatti vegani');
    else if ((food.includes('veg') || food.includes('vegan')) && (p.veg || p.vegan)) add(3, 'Ha piatti vegetariani');
    if (food.includes('gluten') && p.glutenFree) add(3, 'Ha piatti senza glutine');
    if (food.includes('local') && isLocalFood(p, cc)) add(2, 'Cucina locale');
    if (food.includes('kids') && has(p, 'catering.fast_food', 'catering.ice_cream', 'catering.restaurant.pizza')) add(1, 'Piace ai bambini');
    if (pr.spend === 'low' && has(p, 'catering.fast_food', 'catering.cafe', 'catering.restaurant.pizza', 'catering.restaurant.kebab', 'catering.restaurant.ramen', 'catering.restaurant.noodle')) add(1, 'Spesa contenuta');
    if (pr.spend === 'high' && has(p, 'catering.restaurant') && p.website) add(1);
    if (p.cuisine && !has(p, 'catering.fast_food')) add(0.5);
  }

  // 5. Vicinanza (alla zona scelta e alle tappe del giorno)
  const d = p.distance ?? 0;
  const r = ctx.radius || 2000;
  score += 2 * (1 - Math.min(1, d / r)); // più vicino = un po' meglio
  if (d <= 400) add(1, `Vicino ${ctx.zoneLabel || ''}`.trim());
  if (d > r) add(-3);
  if (ctx.nearStops && ctx.nearStops.length) {
    const close = ctx.nearStops.some((s) => metersBetween(s, p) <= 500);
    if (close) add(1.5, 'Vicino alle tappe del giorno');
  }
  // Senza indirizzo o con dati scarni: un pelo più giù
  if (p.website || p.hours) score += 0.3;
  return { score: Math.round(score * 10) / 10, reasons: reasons.slice(0, 3) };
}

// Ordina i risultati e toglie i doppioni (stesso nome a pochi metri)
export function rank(list, ctx, metersBetween) {
  const seen = new Set();
  return list
    .map((p) => ({ ...p, ...scorePlace(p, ctx, metersBetween) }))
    .filter((p) => {
      const k = `${p.name.toLowerCase()}|${p.lat.toFixed(3)}|${p.lon.toFixed(3)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .sort((a, b) => b.score - a.score || a.distance - b.distance);
}

// Il tipo di tappa per l'itinerario, in base al luogo
export function stopKind(p, cat) {
  if (has(p, 'catering')) return 'cibo';
  if (has(p, 'leisure.park', 'natural', 'beach', 'national_park')) return 'natura';
  if (has(p, 'commercial')) return 'shopping';
  if (has(p, 'entertainment.theme_park', 'entertainment.water_park', 'entertainment.cinema', 'entertainment.bowling_alley', 'entertainment.miniature_golf', 'entertainment.activity_park', 'leisure.playground', 'adult')) return 'svago';
  return cat ? cat.kind : 'visita';
}

// Un'icona per il singolo luogo
export function placeIcon(p, cat) {
  const map = [
    ['catering.ice_cream', '🍦'], ['catering.cafe', '☕'], ['catering.fast_food', '🍔'], ['catering.bar', '🍸'], ['catering.pub', '🍺'], ['catering', '🍽️'],
    ['adult.nightclub', '🪩'], ['entertainment.museum', '🖼️'], ['entertainment.culture', '🎭'], ['entertainment.zoo', '🦁'], ['entertainment.aquarium', '🐠'],
    ['entertainment.theme_park', '🎢'], ['entertainment.water_park', '🌊'], ['entertainment.cinema', '🎬'], ['tourism.attraction.viewpoint', '🔭'],
    ['leisure.playground', '🛝'], ['leisure.park', '🌳'], ['beach', '🏖️'], ['natural', '⛰️'], ['commercial', '🛍️'],
    ['religion', '⛪'], ['heritage', '🏰'], ['tourism.sights', '🏛️'], ['tourism', '📸'],
  ];
  const hit = map.find(([c]) => has(p, c));
  return hit ? hit[1] : cat ? cat.icon : '📍';
}
