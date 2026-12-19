// Real-world weather data. Everything returned from here is labelled with its source and
// timestamp and is never mixed into the gameplay simulation.
//
// Sources (all public, no key required, CORS-enabled):
//  - NEXRAD base reflectivity mosaic (current, 5-minute loop and historical archive):
//    Iowa Environmental Mesonet WMS  https://mesonet.agron.iastate.edu/ogc/
//  - GOES-East / GOES-West clean infrared satellite: NASA GIBS WMS  https://gibs.earthdata.nasa.gov/
//  - Surface observations and active warnings: National Weather Service API  https://api.weather.gov/
//  - Day 1 convective outlook: NOAA Storm Prediction Center GeoJSON  https://www.spc.noaa.gov/
import { OBS_STATIONS } from '../data/regions.js';

const IEM = 'https://mesonet.agron.iastate.edu/cgi-bin/wms/nexrad/';
const GIBS = 'https://gibs.earthdata.nasa.gov/wms/epsg3857/best/wms.cgi';
const NWS = 'https://api.weather.gov';

export const LIVE_SOURCES = {
  radar: 'NEXRAD base reflectivity mosaic · Iowa Environmental Mesonet',
  satellite: 'GOES-East/West ABI band 13 infrared · NASA GIBS',
  obs: 'Surface observations · National Weather Service',
  alerts: 'Active warnings · National Weather Service',
  outlook: 'Day 1 convective outlook · NOAA Storm Prediction Center',
};

function loadImage(url, timeout = 15000) {
  return new Promise((res, rej) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const tm = setTimeout(() => { img.src = ''; rej(new Error('timeout')); }, timeout);
    img.onload = () => { clearTimeout(tm); res(img); };
    img.onerror = () => { clearTimeout(tm); rej(new Error('image failed')); };
    img.src = url;
  });
}
const bboxStr = b => b.map(v => v.toFixed(0)).join(',');

// Current mosaic, or `minutesAgo` in 5-minute steps up to 50 minutes.
export function radarImage(bbox, w, h, minutesAgo = 0) {
  const layer = minutesAgo > 0 ? `nexrad-n0q-900913-m${String(Math.round(minutesAgo / 5) * 5).padStart(2, '0')}m` : 'nexrad-n0q-900913';
  const url = `${IEM}n0q.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&FORMAT=image/png&TRANSPARENT=true&LAYERS=${layer}&SRS=EPSG:3857&BBOX=${bboxStr(bbox)}&WIDTH=${w}&HEIGHT=${h}&_=${Math.floor(Date.now() / 120000)}`;
  return loadImage(url).then(img => ({ img, bbox, time: new Date(Date.now() - minutesAgo * 60000), src: LIVE_SOURCES.radar }));
}
// Historical mosaic from the IEM archive (5-minute resolution, 2010 onward for N0Q).
export function radarArchiveImage(bbox, w, h, date) {
  const t = new Date(Math.round(date.getTime() / 300000) * 300000).toISOString().slice(0, 19) + 'Z';
  const url = `${IEM}n0q-t.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&FORMAT=image/png&TRANSPARENT=true&LAYERS=nexrad-n0q-wmst&SRS=EPSG:3857&BBOX=${bboxStr(bbox)}&WIDTH=${w}&HEIGHT=${h}&TIME=${t}`;
  return loadImage(url).then(img => ({ img, bbox, time: new Date(t), src: LIVE_SOURCES.radar + ' (archive)' }));
}
export function satelliteImages(bbox, w, h, date) {
  const time = date ? '&TIME=' + new Date(Math.floor(date.getTime() / 600000) * 600000).toISOString().slice(0, 19) + 'Z' : '';
  const mk = layer => `${GIBS}?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&FORMAT=image/png&TRANSPARENT=true&LAYERS=${layer}&CRS=EPSG:3857&BBOX=${bboxStr(bbox)}&WIDTH=${w}&HEIGHT=${h}${time}`;
  return Promise.allSettled([loadImage(mk('GOES-West_ABI_Band13_Clean_Infrared')), loadImage(mk('GOES-East_ABI_Band13_Clean_Infrared'))]).then(([west, east]) => {
    if (west.status !== 'fulfilled' && east.status !== 'fulfilled') throw new Error('satellite unavailable');
    return { west: west.value, east: east.value, bbox, time: date || new Date(), src: LIVE_SOURCES.satellite };
  });
}

async function getJSON(url, timeout = 12000) {
  const ctl = new AbortController();
  const tm = setTimeout(() => ctl.abort(), timeout);
  try {
    const r = await fetch(url, { signal: ctl.signal, headers: { Accept: 'application/geo+json, application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return await r.json();
  } finally { clearTimeout(tm); }
}

let obsCache = null, obsTime = 0;
export async function observations() {
  if (obsCache && Date.now() - obsTime < 10 * 60000) return obsCache;
  const res = await Promise.allSettled(OBS_STATIONS.map(([id, city]) => getJSON(`${NWS}/stations/${id}/observations/latest`).then(j => {
    const p = j.properties || {};
    const c = j.geometry && j.geometry.coordinates;
    const tC = p.temperature && p.temperature.value;
    const wind = p.windSpeed && p.windSpeed.value; // km/h
    return { id, city, lat: c ? c[1] : null, lon: c ? c[0] : null, tempF: tC == null ? null : tC * 9 / 5 + 32, windMph: wind == null ? null : wind * 0.6214, windDir: p.windDirection && p.windDirection.value, text: p.textDescription || '', time: p.timestamp ? new Date(p.timestamp) : null };
  })));
  const ok = res.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!ok.length) throw new Error('observations unavailable');
  obsCache = { list: ok, fetched: new Date(), src: LIVE_SOURCES.obs }; obsTime = Date.now();
  return obsCache;
}

let alertCache = null, alertTime = 0;
export async function alerts() {
  if (alertCache && Date.now() - alertTime < 3 * 60000) return alertCache;
  const ev = ['Tornado Warning', 'Severe Thunderstorm Warning', 'Flash Flood Warning', 'Hurricane Warning', 'Tropical Storm Warning', 'Blizzard Warning', 'Winter Storm Warning'];
  const j = await getJSON(`${NWS}/alerts/active?status=actual&message_type=alert,update&event=${encodeURIComponent(ev.join(','))}`);
  const list = (j.features || []).filter(f => f.geometry).map(f => ({ event: f.properties.event, headline: f.properties.headline, area: f.properties.areaDesc, expires: f.properties.expires ? new Date(f.properties.expires) : null, geom: f.geometry }));
  alertCache = { list, total: (j.features || []).length, fetched: new Date(), src: LIVE_SOURCES.alerts }; alertTime = Date.now();
  return alertCache;
}

let outlookCache = null, outlookTime = 0;
export async function spcOutlook() {
  if (outlookCache && Date.now() - outlookTime < 20 * 60000) return outlookCache;
  const j = await getJSON('https://www.spc.noaa.gov/products/outlook/day1otlk_cat.nolyr.geojson');
  outlookCache = { features: j.features || [], fetched: new Date(), src: LIVE_SOURCES.outlook }; outlookTime = Date.now();
  return outlookCache;
}

// Notable historical events available in the NEXRAD archive (UTC times near peak activity).
export const HISTORIC_EVENTS = [
  { name: 'Super Outbreak · Alabama', date: '2011-04-27T21:00:00Z', center: [33.2, -87.5], zoom: 5 },
  { name: 'Joplin tornado · Missouri', date: '2011-05-22T22:40:00Z', center: [37.1, -94.5], zoom: 6 },
  { name: 'Moore tornado · Oklahoma', date: '2013-05-20T20:00:00Z', center: [35.3, -97.5], zoom: 6 },
  { name: 'El Reno tornado · Oklahoma', date: '2013-05-31T23:15:00Z', center: [35.5, -98.0], zoom: 6 },
  { name: 'Hurricane Harvey landfall · Texas', date: '2017-08-26T03:00:00Z', center: [28.3, -96.8], zoom: 4.5 },
  { name: 'Hurricane Michael landfall · Florida', date: '2018-10-10T17:30:00Z', center: [30.0, -85.5], zoom: 4.5 },
  { name: 'Midwest derecho · Iowa', date: '2020-08-10T17:00:00Z', center: [41.8, -91.5], zoom: 4.5 },
  { name: 'Quad-state tornado · Kentucky', date: '2021-12-11T03:30:00Z', center: [36.8, -88.6], zoom: 5 },
  { name: 'Hurricane Ian landfall · Florida', date: '2022-09-28T19:00:00Z', center: [26.8, -82.0], zoom: 4.5 },
  { name: 'Rolling Fork tornado · Mississippi', date: '2023-03-25T01:00:00Z', center: [32.9, -90.9], zoom: 5 },
];
