// Pixel-map icons. Each map is a list of rows; characters pick a colour from the palette.
// They become crisp SVGs (one rect per run) so they scale cleanly at any size.
import { makeCanvas, rect, ellipse, line, outline, shade } from './pixel.js';

const PAL = { k: '#060b26', w: '#ffffff', W: '#dfe8ff', y: '#ffd23f', Y: '#f39b0f', o: '#c97a00', r: '#e23b3b', R: '#9b1f1f', g: '#3ccf4e', G: '#1f8a36', b: '#3d8bff', B: '#1d4fb8', n: '#1d2f7a', s: '#9fb2d9', p: '#a55cff', c: '#7df9ff', t: '#c99a5b', T: '#7a4a24' };

const MAPS = {
  coin: ['..kkkk..', '.kyyyyk.', 'kyywwyYk', 'kywyyyYk', 'kyyyyyYk', 'kyyyyYYk', '.kYYYYk.', '..kkkk..'],
  plus: ['..kkkk..', '..kwwk..', 'kkkwwkkk', 'kwwwwwwk', 'kwwwwwwk', 'kkkwwkkk', '..kwwk..', '..kkkk..'],
  trophy: ['kkkkkkkkkk', 'kyyyyyyyyk', 'yykyyyykyy', 'ykkyyyykky', '.kyyyyyyk.', '..kyyyyk..', '...kyyk...', '...kYYk...', '..kkYYkk..', '..kYYYYk..', '..kkkkkk..'],
  gift: ['.kk...kk.', 'krrk.krrk', '.kkrkrkk.', 'kkkkrkkkk', 'kgggrgggk', 'kkkkrkkkk', '.kggrggk.', '.kggrggk.', '.kGGrGGk.', '.kkkkkkk.'],
  gear: ['...kk...', '.kksskk.', '.kssssk.', 'ksskkssk', 'ksk..ksk', 'ksskkssk', '.kssssk.', '.kksskk.', '...kk...'],
  cart: ['kk........', 'kwk.......', '.kwkkkkkkk', '.kwwwwwwwk', '.kwwwwwwk.', '.kwwwwwk..', '.kkkkkkk..', '..kk..kk..', '..kk..kk..'],
  chart: ['.......kk', '......kgk', '...kk.kgk', '..kbk.kgk', 'kkkbk.kgk', 'kyykbkkgk', 'kyykbkkgk', 'kkkkkkkkk'],
  user: ['..kkkk..', '.kwwwwk.', '.kwwwwk.', '.kwwwwk.', '..kkkk..', '.kbbbbk.', 'kbbbbbbk', 'kbbbbbbk', 'kkkkkkkk'],
  chat: ['kkkkkkkkk', 'kwwwwwwwk', 'kwkkkkkwk', 'kwwwwwwwk', 'kwkkkkwwk', 'kwwwwwwwk', 'kkkwkkkkk', '..kk.....', '.k.......'],
  menu: ['kkkkkkkk', 'kwwwwwwk', 'kkkkkkkk', '........', 'kkkkkkkk', 'kwwwwwwk', 'kkkkkkkk', '........', 'kkkkkkkk', 'kwwwwwwk', 'kkkkkkkk'],
  play: ['kk.....', 'kwkk...', 'kwwwkk.', 'kwwwwwk', 'kwwwkk.', 'kwkk...', 'kk.....'],
  back: ['...kk', '..kwk', '.kwwk', 'kwwwk', '.kwwk', '..kwk', '...kk'],
  clock: ['..kkkk..', '.kwwwwk.', 'kwwkwwwk', 'kwwkwwwk', 'kwwkkkwk', 'kwwwwwwk', '.kwwwwk.', '..kkkk..'],
  people: ['.kk...kk.', 'kwwk.kwwk', 'kwwk.kwwk', '.kk...kk.', 'kbbk.krrk', 'kbbbkkrrrk', 'kbbbkkrrrk', 'kkkkkkkkkk'],
  crown: ['y..y..y', 'yy.y.yy', 'yyyyyyy', 'yyyyyyy', 'yYyYyYy', 'kkkkkkk'],
  check: ['......kk', '.....kgk', 'kk..kgk.', 'kgkkgk..', '.kggk...', '..kk....'],
  lock: ['..kkk..', '.ks.sk.', '.k...k.', 'kkkkkkk', 'kyyyyyk', 'kyykyyk', 'kyyyyyk', 'kkkkkkk'],
  copy: ['kkkkk..', 'kwwwk..', 'kwkkkkk', 'kwkwwwk', 'kkkwwwk', '..kwwwk', '..kkkkk'],
  sound: ['...k...', '..kk.k.', 'kkwk..k', 'kwwk..k', 'kkwk..k', '..kk.k.', '...k...'],
  star: ['...k...', '..kyk..', 'kkkyykk', 'kyyyyyk', '.kyyyk.', '.kykyk.', 'kk...kk'],
  puck: ['.kkkkkk.', 'kssssssk', 'kkkkkkkk', 'kkkkkkkk', '.kkkkkk.'],
  ice: ['...w...', '.w.w.w.', '..www..', 'wwwwwww', '..www..', '.w.w.w.', '...w...'],
  close: ['kk...kk', 'kwk.kwk', '.kwkwk.', '..kwk..', '.kwkwk.', 'kwk.kwk', 'kk...kk'],
  help: ['.kkkkk.', 'kwwwwwk', 'kkk.kwk', '..kwwk.', '..kwk..', '..kkk..', '..kwk..', '..kkk..'],
  fire: ['...r...', '..rr.r.', '.ryr.rr', '.ryyrr.', 'ryyyyr.', 'ryywyyr', '.ryyyr.', '..rrr..'],
};

const cache = {};
export function icon(name, size = 24, title = '') {
  const key = name + size;
  if (cache[key]) return cache[key];
  const map = MAPS[name]; if (!map) return '';
  const w = Math.max(...map.map(r => r.length)), h = map.length;
  let rects = '';
  map.forEach((row, y) => {
    let x = 0;
    while (x < row.length) {
      const ch = row[x]; let n = 1;
      while (x + n < row.length && row[x + n] === ch) n++;
      if (ch !== '.' && ch !== ' ' && PAL[ch]) rects += `<rect x="${x}" y="${y}" width="${n}" height="1" fill="${PAL[ch]}"/>`;
      x += n;
    }
  });
  const svg = `<svg class="ico" viewBox="0 0 ${w} ${h}" width="${Math.round(size * w / Math.max(w, h))}" height="${Math.round(size * h / Math.max(w, h))}" shape-rendering="crispEdges" aria-hidden="${title ? 'false' : 'true'}">${title ? `<title>${title}</title>` : ''}${rects}</svg>`;
  cache[key] = svg;
  return svg;
}

// ---------------------------------------------------------------- shop item thumbnails
/** Draw a 32x32 thumbnail canvas for a shop item. */
export function itemThumb(cat, it) {
  const [c, g] = makeCanvas(32, 32);
  const dk = col => shade(col, -0.3);
  switch (cat) {
    case 'jersey': case 'goalieJersey': {
      const m = it.main, s = it.stripe;
      rect(g, 8, 6, 16, 22, m); rect(g, 3, 6, 6, 11, m); rect(g, 23, 6, 6, 11, m);
      rect(g, 3, 13, 6, 2, s); rect(g, 23, 13, 6, 2, s); rect(g, 8, 22, 16, 2, s);
      rect(g, 13, 6, 6, 3, dk(m)); rect(g, 12, 5, 8, 1, s);
      if (cat === 'jersey') { rect(g, 13, 12, 2, 6, it.num); rect(g, 17, 12, 3, 1, it.num); rect(g, 19, 12, 1, 6, it.num); }
      else { ellipse(g, 16, 14, 3, 3, s); }
      if (it.glow) { g.globalAlpha = 0.5; rect(g, 8, 25, 16, 1, it.glow); g.globalAlpha = 1; }
      break;
    }
    case 'helmet':
      ellipse(g, 16, 16, 11, 10, it.main); rect(g, 5, 18, 22, 6, it.main); rect(g, 5, 23, 22, 2, dk(it.main));
      ellipse(g, 12, 11, 4, 3, shade(it.main, 0.3)); rect(g, 22, 15, 5, 7, 'rgba(200,230,255,0.9)');
      if (it.shine) { rect(g, 10, 9, 2, 2, '#fff'); }
      break;
    case 'gloves':
      rect(g, 7, 6, 16, 16, it.main); rect(g, 7, 6, 16, 4, shade(it.main, 0.2)); rect(g, 22, 10, 4, 7, it.main);
      rect(g, 7, 22, 16, 5, it.cuff); for (let x = 9; x < 22; x += 4) rect(g, x, 11, 1, 9, dk(it.main));
      break;
    case 'pants':
      rect(g, 6, 6, 20, 10, it.main); rect(g, 6, 16, 9, 12, it.main); rect(g, 17, 16, 9, 12, it.main); rect(g, 6, 8, 20, 2, shade(it.main, 0.2)); rect(g, 15, 16, 2, 10, dk(it.main));
      break;
    case 'stick':
      line(g, 24, 2, 11, 24, dk(it.shaft), 4); line(g, 24, 2, 11, 24, it.shaft, 3); line(g, 24, 2, 22, 6, it.tape, 3);
      rect(g, 4, 24, 10, 4, it.blade); rect(g, 6, 25, 6, 2, it.tape);
      break;
    case 'mask':
      ellipse(g, 16, 15, 10, 12, it.main); ellipse(g, 12, 9, 4, 4, shade(it.main, 0.25));
      if (it.art) { rect(g, 7, 9, 18, 3, it.art); }
      if (!it.noCage) { for (let x = 10; x <= 22; x += 3) rect(g, x, 16, 1, 9, '#3a3f55'); rect(g, 9, 19, 15, 1, '#3a3f55'); rect(g, 9, 23, 15, 1, '#3a3f55'); }
      else { rect(g, 10, 15, 4, 3, '#1a1c26'); rect(g, 18, 15, 4, 3, '#1a1c26'); }
      break;
    case 'pads':
      for (const x of [5, 17]) { rect(g, x, 3, 10, 26, it.main); rect(g, x, 9, 10, 2, it.trim); rect(g, x, 17, 10, 2, it.trim); rect(g, x + 1, 3, 2, 26, shade(it.main, 0.2)); }
      break;
    case 'trail': {
      const k = it.kind;
      const cols = { none: ['#9aa6c8'], ice: ['#ffffff', '#bfe4ff'], fire: ['#d8321f', '#ff9a1f', '#fff3a0'], lightning: ['#4fb4ff', '#e8f8ff'], rainbow: ['#ff4f4f', '#ff9f1f', '#ffe14f', '#4fdc63', '#4fa8ff', '#9b5cff'], golden: ['#f39b0f', '#ffc928', '#fff6b0'] }[k];
      if (k === 'rainbow') cols.forEach((c2, i) => rect(g, 3, 11 + i * 2, 18, 2, c2));
      else if (k === 'lightning') { line(g, 2, 20, 8, 14, cols[0], 3); line(g, 8, 14, 12, 19, cols[0], 3); line(g, 12, 19, 20, 14, cols[0], 3); line(g, 2, 20, 8, 14, cols[1], 1); line(g, 8, 14, 12, 19, cols[1], 1); line(g, 12, 19, 20, 14, cols[1], 1); }
      else if (k !== 'none') cols.forEach((c2, i) => { rect(g, 3 + i * 5, 14 - i, 9, 4 + i * 2 > 8 ? 6 : 4, c2); });
      ellipse(g, 24, 16, 6, 4, '#0b0c12'); rect(g, 19, 13, 10, 1, '#3a3d4a');
      break;
    }
    case 'celly': {
      // little skater silhouette in the celebration pose
      const k = it.kind;
      rect(g, 12, 14, 9, 11, '#1d2f7a'); ellipse(g, 16, 10, 4, 4, '#1d2f7a'); rect(g, 12, 25, 4, 5, '#16245e'); rect(g, 17, 25, 4, 5, '#16245e');
      if (k === 'stick') { line(g, 20, 15, 25, 6, '#1d2f7a', 3); line(g, 24, 2, 26, 14, '#c99a5b', 2); }
      if (k === 'arms' || k === 'legend' || k === 'team') { line(g, 12, 15, 6, 5, '#1d2f7a', 3); line(g, 20, 15, 26, 5, '#1d2f7a', 3); }
      if (k === 'bow') { line(g, 12, 16, 4, 14, '#1d2f7a', 3); line(g, 20, 16, 26, 15, '#1d2f7a', 3); line(g, 3, 10, 3, 20, '#c99a5b', 1); }
      if (k === 'team') { rect(g, 1, 18, 6, 9, '#c4202f'); rect(g, 26, 18, 6, 9, '#c4202f'); }
      if (k === 'legend') { for (const [x, y] of [[4, 4], [27, 8], [6, 24], [28, 24], [16, 2]]) { rect(g, x, y, 2, 2, '#ffd23f'); } }
      break;
    }
  }
  outline(c, '#060b26');
  return c;
}
