// Web Mercator (EPSG:3857) projection shared by the radar, world map and live overlays.
// Using the same projection as public WMS radar mosaics means real imagery and simulated
// weather line up exactly.
import { DEG, clamp } from '../core/util.js';
import { GEO } from '../data/geo.js';

export const R = 6378137;
export const mx = lon => R * lon * DEG;
export const my = lat => R * Math.log(Math.tan(Math.PI / 4 + clamp(lat, -85, 85) * DEG / 2));
export const lonOf = x => x / R / DEG;
export const latOf = y => (2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) / DEG;

export class View {
  constructor(w, h) { this.w = w; this.h = h; this.cx = 0; this.cy = 0; this.scale = 1; this.fit(-126, 23.5, -66, 50); }
  resize(w, h) { this.w = w; this.h = h; }
  fit(lon0, lat0, lon1, lat1, pad = 0.04) {
    const x0 = mx(lon0), x1 = mx(lon1), y0 = my(lat0), y1 = my(lat1);
    this.cx = (x0 + x1) / 2; this.cy = (y0 + y1) / 2;
    this.scale = Math.min(this.w / (x1 - x0), this.h / (y1 - y0)) * (1 - pad);
  }
  toScreen(lat, lon) { return [(mx(lon) - this.cx) * this.scale + this.w / 2, (this.cy - my(lat)) * this.scale + this.h / 2]; }
  toLL(sx, sy) { return [latOf(this.cy - (sy - this.h / 2) / this.scale), lonOf(this.cx + (sx - this.w / 2) / this.scale)]; }
  bbox() { // mercator meters [minx, miny, maxx, maxy]
    return [this.cx - this.w / 2 / this.scale, this.cy - this.h / 2 / this.scale, this.cx + this.w / 2 / this.scale, this.cy + this.h / 2 / this.scale];
  }
  zoomAt(sx, sy, f, minS, maxS) {
    const [la, lo] = this.toLL(sx, sy);
    this.scale = clamp(this.scale * f, minS, maxS);
    const [x, y] = [mx(lo), my(la)];
    this.cx = x - (sx - this.w / 2) / this.scale; this.cy = y + (sy - this.h / 2) / this.scale;
  }
  kmPerPx(lat = 38) { return 1 / this.scale / 1000 * Math.cos(lat * DEG); }
  key() { return `${this.w}x${this.h}:${this.cx.toFixed(0)}:${this.cy.toFixed(0)}:${this.scale.toExponential(5)}`; }
}

// Draw the geographic base map (ocean, land, lakes, borders) in the radar reference style.
export function drawBaseMap(ctx, view, o = {}) {
  // near-black land, slate water, faint grey borders (national radar reference style)
  const st = Object.assign({ ocean: '#2c373d', land: '#0e0e0e', lake: '#2c373d', state: 'rgba(66,68,72,0.95)', country: 'rgba(92,96,102,0.95)', coast: 'rgba(0,0,0,0)' }, o);
  ctx.fillStyle = st.ocean; ctx.fillRect(0, 0, view.w, view.h);
  const path = rings => {
    ctx.beginPath();
    for (const r of rings) {
      for (let i = 0; i < r.length; i += 2) {
        const [x, y] = view.toScreen(r[i + 1], r[i]);
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath();
    }
  };
  path(GEO.land); ctx.fillStyle = st.land; ctx.fill();
  ctx.lineWidth = 1; ctx.strokeStyle = st.coast; ctx.stroke();
  path(GEO.lakes); ctx.fillStyle = st.lake; ctx.fill(); ctx.strokeStyle = st.coast; ctx.stroke();
  const lines = (ls, col, w) => {
    ctx.beginPath();
    for (const r of ls) for (let i = 0; i < r.length; i += 2) { const [x, y] = view.toScreen(r[i + 1], r[i]); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.stroke();
  };
  lines(GEO.stateLines, st.state, o.stateW || 1);
  lines(GEO.countryLines, st.country, o.countryW || 1.2);
}

export function pointInState(lat, lon) {
  for (const s of GEO.states) {
    if (lon < s.bb[0] || lon > s.bb[2] || lat < s.bb[1] || lat > s.bb[3]) continue;
    for (const r of s.rings) {
      let ins = false;
      for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) {
        const xi = r[i], yi = r[i + 1], xj = r[j], yj = r[j + 1];
        if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) ins = !ins;
      }
      if (ins) return s.name;
    }
  }
  return null;
}
