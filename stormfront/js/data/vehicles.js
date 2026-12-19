// Collectible research vehicles. All designs are fictional; several take inspiration from the
// visual identity of famous chase vehicles (armoured intercept trucks, mobile Doppler trucks)
// without copying their real construction.

export const VEHICLES = [
  {
    id: 'scout', name: 'Prairie Scout', maker: 'Halvorsen', year: 1994, cls: 'Starter SUV', price: 0,
    desc: 'A tired old two-door SUV with a bolted-on roof rack. Rust, character and 290,000 miles.',
    art: 'scout', len: 92, wb: [17, 72], wr: 9,
    stats: { top: 145, accel: 0.42, brake: 0.5, grip: 0.5, armor: 0.08, fuel: 70, ride: 0.45 },
    slots: 2, builtin: [], unlockRep: 0,
    paint: { body: '#8c6b4a', accent: '#e8e0cc', trim: '#2a2622' },
    engine: { type: 'i6', idle: 34, cyl: 6, rough: 0.35 },
  },
  {
    id: 'cirrus', name: 'Cirrus Research Van', maker: 'Atlas', year: 2014, cls: 'Research Van', price: 18500,
    desc: 'High-roof cargo van with a mobile mesonet mast and room for a two-person instrument crew.',
    art: 'van', len: 108, wb: [20, 84], wr: 9,
    stats: { top: 150, accel: 0.4, brake: 0.52, grip: 0.55, armor: 0.12, fuel: 90, ride: 0.55 },
    slots: 4, builtin: ['mesonet'], unlockRep: 200,
    paint: { body: '#e9edf2', accent: '#2f7cf6', trim: '#20242c' },
    engine: { type: 'v6', idle: 38, cyl: 6, rough: 0.2 },
  },
  {
    id: 'meridian', name: 'Meridian XR', maker: 'Kestrel', year: 2024, cls: 'Research SUV', price: 32000,
    desc: 'Modern full-size research SUV. Quick, comfortable and the backbone of every serious chase team.',
    art: 'suv', len: 104, wb: [19, 82], wr: 10,
    stats: { top: 190, accel: 0.62, brake: 0.68, grip: 0.66, armor: 0.18, fuel: 95, ride: 0.6 },
    slots: 4, builtin: [], unlockRep: 500,
    paint: { body: '#f1f2f4', accent: '#1d2b52', trim: '#1a1c22' },
    engine: { type: 'v8', idle: 30, cyl: 8, rough: 0.25 },
  },
  {
    id: 'hauler', name: 'Doppler Hauler DH-6', maker: 'Ironbark', year: 2019, cls: 'Mobile Radar Truck', price: 68000,
    desc: 'Medium-duty flatbed carrying an X-band Doppler dish. Slow, tall and the best data collector on the road.',
    art: 'radar', len: 128, wb: [22, 100], wr: 11,
    stats: { top: 125, accel: 0.3, brake: 0.42, grip: 0.58, armor: 0.25, fuel: 160, ride: 0.7 },
    slots: 5, builtin: ['doppler'], unlockRep: 1400,
    paint: { body: '#f4f4f0', accent: '#d8382b', trim: '#22252b' },
    engine: { type: 'diesel', idle: 26, cyl: 6, rough: 0.5 },
  },
  {
    id: 'bastion', name: 'Bastion Interceptor', maker: 'Custom', year: 2021, cls: 'Armored Interceptor', price: 96000,
    desc: 'Heavy pickup wrapped in angular armour plate, polycarbonate glass and hydraulic ground anchors.',
    art: 'bastion', len: 112, wb: [20, 88], wr: 11,
    stats: { top: 165, accel: 0.5, brake: 0.55, grip: 0.62, armor: 0.62, fuel: 130, ride: 0.62 },
    slots: 4, builtin: ['anchors'], unlockRep: 2600,
    paint: { body: '#1c1e22', accent: '#d9381e', trim: '#0f1012' },
    engine: { type: 'turbodiesel', idle: 28, cyl: 8, rough: 0.45 },
  },
  {
    id: 'viv1', name: 'VIV-1 Ironclad', maker: 'Workshop Build', year: 2008, cls: 'Tornado Intercept Vehicle', price: 124000,
    desc: 'Hand-built armoured truck with riveted steel skin, a turret hatch and drop-down side skirts.',
    art: 'viv1', len: 116, wb: [20, 92], wr: 12,
    stats: { top: 135, accel: 0.38, brake: 0.5, grip: 0.6, armor: 0.78, fuel: 150, ride: 0.72 },
    slots: 5, builtin: ['anchors', 'probes'], unlockRep: 4200,
    paint: { body: '#6c6f6a', accent: '#c9a227', trim: '#2a2b28' },
    engine: { type: 'v8', idle: 27, cyl: 8, rough: 0.55 },
  },
  {
    id: 'expedition', name: 'Overland Expedition 4x4', maker: 'Nordkap', year: 2022, cls: 'Expedition Truck', price: 142000,
    desc: 'Off-road expedition cab with a habitation box, roof cargo and serious ground clearance. Goes anywhere, any season.',
    art: 'expedition', len: 132, wb: [22, 102], wr: 14,
    stats: { top: 140, accel: 0.4, brake: 0.5, grip: 0.82, armor: 0.4, fuel: 220, ride: 0.5 },
    slots: 6, builtin: ['mesonet'], unlockRep: 5200,
    paint: { body: '#c8b58e', accent: '#3b4a3a', trim: '#1e2119' },
    engine: { type: 'turbodiesel', idle: 24, cyl: 6, rough: 0.4 },
  },
  {
    id: 'viv2', name: 'VIV-2 Leviathan', maker: 'Stormfront R&D', year: 2027, cls: 'Tornado Intercept Vehicle', price: 265000,
    desc: 'The flagship: six-wheel armoured hull, rotating IMAX-style camera turret and hydraulic skirts that drop to the pavement.',
    art: 'viv2', len: 140, wb: [22, 74, 112], wr: 13,
    stats: { top: 150, accel: 0.44, brake: 0.56, grip: 0.7, armor: 0.95, fuel: 200, ride: 0.78 },
    slots: 6, builtin: ['anchors', 'probes', 'turret'], unlockRep: 8000,
    paint: { body: '#2c3136', accent: '#e8eef2', trim: '#141618' },
    engine: { type: 'turbodiesel', idle: 22, cyl: 8, rough: 0.5 },
  },
];
export const VEHICLE = Object.fromEntries(VEHICLES.map(v => [v.id, v]));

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
