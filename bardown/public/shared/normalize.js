// Answer normalization + fuzzy matching. Shared by browser and server.
// Goal: "Pancakes", "pancake", "  PAN-CAKES!! " and "pancaks" all resolve to the same answer,
// so a spelling difference can never create fake rarity.

const WORD_MAP = { saint: 'st', mt: 'mount', mtn: 'mountain', n: 'and', '&': 'and', dr: 'doctor', mr: 'mister', jr: 'junior', usa: 'usa' };
const PROTECT = /(ss|us|is|ous)$/;

export function singular(w) {
  if (w.length <= 3) return w;
  if (/ies$/.test(w) && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(ches|shes|xes|sses|zzes)$/.test(w)) return w.slice(0, -2);
  if (/oes$/.test(w) && w.length > 4) return w.slice(0, -2);
  if (/s$/.test(w) && !PROTECT.test(w)) return w.slice(0, -1);
  return w;
}

/** Lowercase, strip accents/punctuation/articles, singularize every word. */
export function normalize(input) {
  let s = String(input ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  s = s.replace(/&/g, ' and ').replace(/['’`´]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  s = s.replace(/^(a|an|the|some|my)\s+/, '');
  if (!s) return '';
  return s.split(' ').map(w => singular(WORD_MAP[w] || w)).join(' ');
}

/** Spaceless key: makes "hot dog" == "hotdog" and "spider-man" == "spiderman". */
export function compact(input) { return normalize(input).replace(/ /g, ''); }

/** Optimal-string-alignment (Damerau) edit distance with an early-exit cap. */
export function editDistance(a, b, cap = 3) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  const n = a.length, m = b.length;
  let prev2 = null, prev = new Array(m + 1), cur;
  for (let j = 0; j <= m; j++) prev[j] = j;
  for (let i = 1; i <= n; i++) {
    cur = new Array(m + 1); cur[0] = i; let rowMin = i;
    for (let j = 1; j <= m; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v; if (v < rowMin) rowMin = v;
    }
    if (rowMin > cap) return cap + 1;
    prev2 = prev; prev = cur;
  }
  return prev[m];
}

/** How many typos we forgive for a key of this length. Short words must be exact. */
export function typoAllowance(len) { return len <= 5 ? 0 : len <= 9 ? 1 : 2; }

/** Generic words players tack on ("cheddar cheese", "oak tree", "mount everest") that we may strip. */
export const GENERIC_SUFFIXES = ['sandwich', 'soup', 'cake', 'pie', 'tree', 'flower', 'bird', 'fish', 'dog', 'breed', 'sauce', 'game', 'juice', 'cheese', 'pasta', 'noodle', 'bean', 'river', 'lake', 'island', 'mountain', 'desert', 'sea', 'ocean', 'city', 'country', 'team', 'fruit', 'berry', 'nut', 'pepper', 'candy', 'bar', 'cereal', 'drink', 'cocktail', 'sport', 'dance', 'instrument', 'movie', 'show', 'song', 'band', 'animal', 'creature', 'shark', 'whale', 'bear', 'cat', 'hat', 'pose', 'knot', 'castle', 'bridge', 'painting', 'tea', 'color', 'colour', 'shape'];
export const GENERIC_PREFIXES = ['mount', 'lake', 'river', 'the', 'a', 'an', 'saint', 'st', 'planet', 'dr', 'doctor', 'captain', 'king', 'queen', 'princess', 'prince', 'mister', 'sir'];

// A trailing word may only be dropped when the question is about that kind of thing:
// "oak tree" counts for "Name a tree", but "cream cheese" is not the colour cream.
const SUFFIX_FITS = { dog: ['breed'], breed: ['dog'], colour: ['color'], color: ['colour'], creature: ['animal'], drink: ['beverage'], cocktail: ['drink'], tea: ['drink'], juice: ['drink'], band: ['singer', 'music'], song: ['music'], show: ['tv', 'television', 'cartoon'], movie: ['film'], sea: ['ocean', 'water'], ocean: ['sea', 'water'], lake: ['water'], river: ['water'] };
function suffixFits(word, question) {
  if (question == null) return true;
  const q = new Set(normalize(question).split(' '));
  return q.has(word) || (SUFFIX_FITS[word] || []).some(w => q.has(w));
}

/** Variants of an input worth trying when there is no exact hit. */
export function variants(input, question = null) {
  const n = normalize(input); const out = new Set([n]);
  const words = n.split(' ');
  if (words.length > 1) {
    const last = words[words.length - 1];
    if (GENERIC_SUFFIXES.includes(last) && suffixFits(last, question)) out.add(words.slice(0, -1).join(' '));
    if (GENERIC_PREFIXES.includes(words[0])) out.add(words.slice(1).join(' '));
  }
  return [...out].filter(Boolean);
}

/** Returns true when a string looks like keyboard mashing rather than a word. */
export function looksLikeGibberish(input) {
  const c = compact(input);
  if (!c) return true;
  if (c.length > 40) return true;
  if (/(.)\1{3,}/.test(c)) return true; // aaaa
  if (c.length >= 6 && !/[aeiouy]/.test(c)) return true; // no vowels
  if (/[bcdfghjklmnpqrstvwxz]{6,}/.test(c)) return true; // consonant run
  return false;
}

export function titleCase(s) {
  return String(s).replace(/\b([a-z])/g, (m, c) => c.toUpperCase()).replace(/\b(And|Of|The|In|On|At|To|A|An|De|Du|La|Le|Von|Van|Da|Di)\b/g, (w, _m, i) => (i === 0 ? w : w.toLowerCase()))
    .replace(/\b(Usa|Uk|Uae|Nhl|Nba|Nfl|Mlb|Drc|Jfk|Fdr|Lbj|Bmw|Gmc|Kfc|Rv|Suv|Atv|Mri|Ct|Iv|Er|Icu|Cn|Dc|Ac|Bbq|Blt|Pbj|Edm|Rnb|Ddr|Gta|Cs|Tv|Ufo|Iss|Gps|Ai|Usb|Id|Mma|Bjj|Bmx|Hp|Ibm|Amd|Ups|Dhl|Bp|Vw|Gi|Rc|R2|Bb|C3po|K2|Ii|Iii|Iv|Vi)\b/g, w => w.toUpperCase());
}
