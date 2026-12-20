// Collectible research vehicles. Each model with an entry in vehicle-art.js is drawn from
// the hand-made sprites in assets/vehicles (its length and wheel positions come from that art);
// the procedural renderer in render/vehicles.js remains as a fallback.
import { VEHICLE_ART } from './vehicle-art.js';

export const VEHICLES = [
  {
    id: 'scout', name: 'Prairie Scout', maker: 'Halvorsen', year: 1994, cls: 'Starter SUV', price: 0,
    desc: 'An ex-fleet full-size SUV wearing fresh STORMFRONT decals over 290,000 hard miles. Plain, honest and paid for.',
    art: 'scout', len: 92, wb: [17, 72], wr: 9,
    stats: { top: 145, accel: 0.42, brake: 0.5, grip: 0.5, armor: 0.08, fuel: 70, ride: 0.45 },
    slots: 2, builtin: [], unlockRep: 0,
    paint: { body: '#e8eaee', accent: '#1d2b52', trim: '#1a1c22' },
    engine: { type: 'i6', idle: 34, cyl: 6, rough: 0.35 },
  },
  {
    id: 'cirrus', name: 'Cirrus Chase SUV', maker: 'Atlas', year: 2014, cls: 'Chase SUV', price: 18500,
    desc: 'Full-size SUV with a roof rack of instruments, a mobile mesonet and spotlights for night work.',
    art: 'van', len: 108, wb: [20, 84], wr: 9,
    stats: { top: 150, accel: 0.4, brake: 0.52, grip: 0.55, armor: 0.12, fuel: 90, ride: 0.55 },
    slots: 4, builtin: ['mesonet'], unlockRep: 200,
    paint: { body: '#e9edf2', accent: '#2f7cf6', trim: '#20242c' },
    engine: { type: 'v6', idle: 38, cyl: 6, rough: 0.2 },
  },
  {
    id: 'meridian', name: 'Meridian XR', maker: 'Kestrel', year: 2024, cls: 'Extended Research SUV', price: 32000,
    desc: 'Long-wheelbase research SUV with a full equipment rack. Quick, comfortable and the backbone of every serious chase team.',
    art: 'suv', len: 104, wb: [19, 82], wr: 10,
    stats: { top: 190, accel: 0.62, brake: 0.68, grip: 0.66, armor: 0.18, fuel: 95, ride: 0.6 },
    slots: 4, builtin: [], unlockRep: 500,
    paint: { body: '#f1f2f4', accent: '#1d2b52', trim: '#1a1c22' },
    engine: { type: 'v8', idle: 30, cyl: 8, rough: 0.25 },
  },
  {
    id: 'hauler', name: 'Doppler Hauler DH-6', maker: 'Ironbark', year: 2019, cls: 'Mobile Radar Truck', price: 68000,
    desc: 'Medium-duty box truck with a radome-covered X-band Doppler on the roof. Slow, tall and the best data collector on the road.',
    art: 'radar', len: 128, wb: [22, 100], wr: 11,
    stats: { top: 125, accel: 0.3, brake: 0.42, grip: 0.58, armor: 0.25, fuel: 160, ride: 0.7 },
    slots: 5, builtin: ['doppler'], unlockRep: 1400,
    paint: { body: '#f4f4f0', accent: '#d8382b', trim: '#22252b' },
    engine: { type: 'diesel', idle: 26, cyl: 6, rough: 0.5 },
  },
  {
    id: 'bastion', name: 'Bastion Interceptor', maker: 'Custom', year: 2021, cls: 'Pursuit Interceptor', price: 96000,
    desc: 'Low, blacked-out sedan with a reinforced shell, polycarbonate glass and hydraulic ground anchors. Gets to the storm first.',
    art: 'bastion', len: 112, wb: [20, 88], wr: 11,
    stats: { top: 165, accel: 0.5, brake: 0.55, grip: 0.62, armor: 0.62, fuel: 130, ride: 0.62 },
    slots: 4, builtin: ['anchors'], unlockRep: 2600,
    paint: { body: '#1c1e22', accent: '#d9381e', trim: '#0f1012' },
    engine: { type: 'turbodiesel', idle: 28, cyl: 8, rough: 0.45 },
  },
  {
    id: 'viv1', name: 'VIV-1 Ironclad', maker: 'Workshop Build', year: 2008, cls: 'Tornado Intercept Vehicle', price: 124000,
    desc: 'Hand-built armoured intercept truck: weathered steel plate, slit windows, a sensor turret and drop-down side skirts.',
    art: 'viv1', len: 116, wb: [20, 92], wr: 12,
    stats: { top: 135, accel: 0.38, brake: 0.5, grip: 0.6, armor: 0.78, fuel: 150, ride: 0.72 },
    slots: 5, builtin: ['anchors', 'probes'], unlockRep: 4200,
    paint: { body: '#cfd2d6', accent: '#c9a227', trim: '#2a2b28' }, tintBand: [0.3, 1.0], // white nose, grey armour plates
    engine: { type: 'v8', idle: 27, cyl: 8, rough: 0.55 },
  },
  {
    id: 'expedition', name: 'Tempest D3', maker: 'Nordkap', year: 2022, cls: 'Armored Intercept SUV', price: 142000,
    desc: 'Black armoured intercept SUV with a low wedge nose, push bar, roof radar pod and anchoring hardware. Fast for its weight.',
    art: 'expedition', len: 132, wb: [22, 102], wr: 14,
    stats: { top: 140, accel: 0.4, brake: 0.5, grip: 0.82, armor: 0.4, fuel: 220, ride: 0.5 },
    slots: 6, builtin: ['mesonet'], unlockRep: 5200,
    paint: { body: '#25282d', accent: '#e8eef2', trim: '#141618' },
    engine: { type: 'turbodiesel', idle: 24, cyl: 6, rough: 0.4 },
  },
  {
    id: 'viv2', name: 'VIV-2 Leviathan', maker: 'Stormfront R&D', year: 2027, cls: 'Tornado Intercept Vehicle', price: 265000,
    desc: 'The flagship: faceted armoured hull, a weather mast, a roof sensor pod and hydraulic skirts that drop to the pavement.',
    art: 'viv2', len: 140, wb: [22, 74, 112], wr: 13,
    stats: { top: 150, accel: 0.44, brake: 0.56, grip: 0.7, armor: 0.95, fuel: 200, ride: 0.78 },
    slots: 6, builtin: ['anchors', 'probes', 'turret'], unlockRep: 8000,
    paint: { body: '#2c3136', accent: '#e8eef2', trim: '#141618' },
    engine: { type: 'turbodiesel', idle: 22, cyl: 8, rough: 0.5 },
  },
];
// Size every art-backed model from its sprite so collisions, lights and the camera match it.
for (const v of VEHICLES) {
  const a = VEHICLE_ART[v.id];
  if (!a) continue;
  v.len = a.w;
  if (a.wb) { v.wb = a.wb; v.wr = a.wr; } else { v.wb = []; v.wr = Math.round(a.h * 0.11); }
  v.factory = true; // decals and roof gear are part of the art
}
export const VEHICLE = Object.fromEntries(VEHICLES.map(v => [v.id, v]));
// Default paints that changed when the art arrived; saves still on them get the new default.
export const OLD_DEFAULT_PAINT = { scout: '#8c6b4a', viv1: '#6c6f6a', expedition: '#c8b58e' };

export const PAINTS = [
  ['Arctic White', '#f1f2f4'], ['Graphite', '#3a3e45'], ['Midnight', '#141a2a'], ['Storm Gray', '#6c727c'], ['Prairie Tan', '#c8b58e'],
  ['Rust Brown', '#8c6b4a'], ['Signal Red', '#c8281e'], ['Safety Orange', '#e8701e'], ['Caution Yellow', '#e8c22a'], ['Field Green', '#3f5a36'],
  ['Research Blue', '#2563c9'], ['Navy', '#1d2b52'], ['Teal', '#1f8a8a'], ['Sky', '#7fb2e5'], ['Black', '#16171a'],
  ['Purple Haze', '#5b3a8c', 'rep:3000'], ['Chrome Silver', '#b9c0c8', 'rep:4500'], ['Gold Rush', '#c9a227', 'ach:hurricane'], ['Vortex Teal', '#14c8b0', 'ach:ef4'],
];
export const LIVERIES = [
  { id: 'none', name: 'Clean' }, { id: 'stripe', name: 'Racing Stripe' }, { id: 'research', name: 'Research Decals' }, { id: 'checker', name: 'Checker Band', req: 'rep:1500' },
  { id: 'bolt', name: 'Lightning Bolt', req: 'rep:2500' }, { id: 'radar', name: 'Radar Sweep', req: 'ach:researcher' }, { id: 'flames', name: 'Storm Flames', req: 'rep:6000' },
];
export const WHEELS = [
  { id: 'steel', name: 'Steel', cost: 0 }, { id: 'spoke', name: 'Five Spoke', cost: 900 }, { id: 'offroad', name: 'Beadlock', cost: 1600 }, { id: 'turbine', name: 'Turbine', cost: 2400, req: 'rep:2000' },
];
export const ROOF = [
  { id: 'none', name: 'None', cost: 0 }, { id: 'rack', name: 'Roof Rack', cost: 400 }, { id: 'lightbar', name: 'Amber Light Bar', cost: 1200 }, { id: 'mast', name: 'Weather Mast', cost: 2200 },
];
// Performance upgrades: each has 3 levels.
export const UPGRADES = [
  { id: 'engine', name: 'Engine Tune', desc: 'Top speed and acceleration.', base: 2500, stat: ['top', 'accel'] },
  { id: 'brakes', name: 'Brake Package', desc: 'Stronger braking, less fade.', base: 1500, stat: ['brake'] },
  { id: 'tires', name: 'All-Terrain Tires', desc: 'Grip on wet, gravel and snow.', base: 1800, stat: ['grip'] },
  { id: 'suspension', name: 'Suspension', desc: 'Smoother ride, better control on rough roads.', base: 1600, stat: ['ride'] },
  { id: 'armor', name: 'Armour Plating', desc: 'Survive stronger winds and hail.', base: 4500, stat: ['armor'] },
  { id: 'tank', name: 'Long-Range Tank', desc: 'More fuel between stops.', base: 1200, stat: ['fuel'] },
];

export function vehicleStats(def, own) {
  const s = { ...def.stats };
  const u = (own && own.upgrades) || {};
  s.top += (u.engine || 0) * 10; s.accel += (u.engine || 0) * 0.05;
  s.brake += (u.brakes || 0) * 0.08; s.grip += (u.tires || 0) * 0.07;
  s.ride = Math.min(1, s.ride + (u.suspension || 0) * 0.08); s.armor = Math.min(1, s.armor + (u.armor || 0) * 0.08);
  s.fuel += (u.tank || 0) * 25;
  s.windLimit = Math.round(65 + s.armor * 190); // mph of wind the vehicle tolerates before damage
  return s;
}
