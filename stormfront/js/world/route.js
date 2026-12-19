// Route geometry. A region's highway is a polyline of real lat/lon waypoints. The driving
// world is the 1D distance along that polyline, compressed by GEO_SCALE so a 500 km corridor
// is a few minutes of driving. Because the game clock runs at the same compression
// (1 real second = 1 game minute), speeds stay consistent: 100 km/h on the speedometer
// really covers 100 km of the radar map per game hour.
import { haversine, bearing, llToLocal, DEG, clamp } from '../core/util.js';

export const GEO_SCALE = 60;          // geographic metres per visual metre
export const PX_PER_M = 20;           // pixel-art scale on the road plane

const cache = new WeakMap();
function prep(R) {
  let c = cache.get(R);
  if (c) return c;
  const cum = [0];
  for (let i = 1; i < R.route.length; i++) cum.push(cum[i - 1] + haversine(...R.route[i - 1], ...R.route[i]));
  c = { cum, len: cum[cum.length - 1] };
  cache.set(R, c);
  return c;
}
export const routeLenKm = R => prep(R).len;
export const routeLenM = R => prep(R).len * 1000 / GEO_SCALE; // visual metres
export const xToFrac = (R, x) => clamp(x / routeLenM(R), 0, 1);
export const fracToX = (R, f) => f * routeLenM(R);

export function routePoint(R, frac) {
  const { cum, len } = prep(R);
  const d = clamp(frac, 0, 1) * len;
  let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
  const t = (d - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
  const a = R.route[i - 1], b = R.route[i];
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}
export function routeHeading(R, frac) {
  const { cum, len } = prep(R);
  const d = clamp(frac, 0, 1) * len;
  let i = 1; while (i < cum.length - 1 && cum[i] < d) i++;
  return bearing(...R.route[i - 1], ...R.route[i]);
}
// Project a lat/lon onto the route: fraction along it, perpendicular distance (km) and side.
export function routeProject(R, lat, lon) {
  const { cum, len } = prep(R);
  let best = { frac: 0, dist: 1e9, side: 1, along: 0 };
  for (let i = 1; i < R.route.length; i++) {
    const a = R.route[i - 1], b = R.route[i];
    const [bx, by] = llToLocal(a[0], a[1], b[0], b[1]);
    const [px, py] = llToLocal(a[0], a[1], lat, lon);
    const L2 = bx * bx + by * by || 1;
    const t = clamp((px * bx + py * by) / L2, 0, 1);
    const cx = bx * t, cy = by * t;
    const d = Math.hypot(px - cx, py - cy);
    if (d < best.dist) {
      const along = cum[i - 1] + t * Math.sqrt(L2);
      const cross = bx * py - by * px; // >0: point is left of travel direction
      best = { frac: along / len, dist: d, side: cross >= 0 ? 1 : -1, along };
    }
  }
  return best;
}
// Storm-relative coordinates in the driving frame: along-road offset (km, + ahead in the
// direction of increasing frac) and signed cross-road distance (km, + left of travel).
export function relToRoute(R, frac, lat, lon) {
  const [plat, plon] = routePoint(R, frac);
  const h = routeHeading(R, frac) * DEG;
  const [ex, ny] = llToLocal(plat, plon, lat, lon);
  const along = ex * Math.sin(h) + ny * Math.cos(h);
  const cross = -ex * Math.cos(h) + ny * Math.sin(h);
  return { along, cross };
}
