// Equipment, lab research, garage expansion, career levels and achievements.

export const EQUIPMENT = [
  { id: 'camera', name: 'Field Camera', desc: 'Basic DSLR for storm photography.', cost: 0, slot: 1, starter: true, icon: 'camera' },
  { id: 'camera_pro', name: 'Cinema Camera Rig', desc: 'Photos score 35% higher and capture wider frames.', cost: 6500, slot: 1, rep: 800, icon: 'camera' },
  { id: 'anemometer', name: 'Roof Anemometer', desc: 'Logs wind data automatically near storms (+RP).', cost: 2200, slot: 1, icon: 'wind' },
  { id: 'mesonet', name: 'Mobile Mesonet', desc: 'Continuous temperature, pressure and humidity logging near storms (+RP).', cost: 5200, slot: 1, rep: 400, icon: 'mast' },
  { id: 'doppler', name: 'Portable Doppler', desc: 'Scan storms within 40 km. Required for radar survey contracts.', cost: 14000, slot: 2, rep: 1200, icon: 'radar' },
  { id: 'probes', name: 'Instrument Probes', desc: 'Deploy armoured probes in a tornado\u2019s path for top-tier data.', cost: 9000, slot: 1, rep: 1800, icon: 'probe' },
  { id: 'drone', name: 'Research Drone', desc: 'Launch near storms for high-altitude photos and inflow data.', cost: 7800, slot: 1, rep: 2200, icon: 'drone' },
  { id: 'hailpad', name: 'Hail Pads', desc: 'Measure hail size. Bonus research in hail cores.', cost: 1500, slot: 1, icon: 'hail' },
  { id: 'uplink', name: 'Satellite Uplink', desc: 'Live storm tracking on the road: route radar shows storm cores and tornado warnings.', cost: 4200, slot: 1, rep: 600, icon: 'sat' },
];
export const EQUIP = Object.fromEntries(EQUIPMENT.map(e => [e.id, e]));

export const RESEARCH = [
  { id: 'structure1', name: 'Storm Structure I', desc: '+15% photo scores for supercells.', cost: 40, req: [] },
  { id: 'datapro', name: 'Data Processing', desc: '+25% research points from instruments.', cost: 60, req: [] },
  { id: 'forecast1', name: 'Forecasting I', desc: 'Adds wind shear and lift layers to the forecast desk.', cost: 50, req: [] },
  { id: 'structure2', name: 'Storm Structure II', desc: 'Radar shows mesocyclone and hook-echo markers.', cost: 120, req: ['structure1'] },
  { id: 'tornadogen', name: 'Tornadogenesis', desc: 'Radar shows tornado probability for every supercell.', cost: 180, req: ['structure2', 'forecast1'] },
  { id: 'forecast2', name: 'Forecasting II', desc: 'Forecast desk shows the composite Significant Tornado Parameter.', cost: 150, req: ['forecast1'] },
  { id: 'sponsor', name: 'Sponsorships', desc: '+20% money from all contracts.', cost: 140, req: ['datapro'] },
  { id: 'tropical', name: 'Tropical Dynamics', desc: 'Hurricane contracts pay 30% more; forecast cones shown.', cost: 160, req: ['forecast1'] },
  { id: 'winter', name: 'Winter Storms', desc: 'Better grip in snow; blizzard contracts unlocked.', cost: 110, req: ['datapro'] },
  { id: 'media', name: 'Media Network', desc: 'Photos earn licence income when filed in the archive.', cost: 220, req: ['sponsor', 'structure2'] },
];
export const RESEARCH_BY = Object.fromEntries(RESEARCH.map(r => [r.id, r]));

export const GARAGE_LEVELS = [
  { lvl: 1, name: 'Rented Workshop', bays: 2, cost: 0, rep: 0, desc: 'One leaky roof, two bays and a computer from 2009.' },
  { lvl: 2, name: 'Field Station', bays: 3, cost: 28000, rep: 700, desc: 'Third bay, a vehicle lift, a proper tool wall and better lighting.' },
  { lvl: 3, name: 'Research Center', bays: 4, cost: 85000, rep: 2200, desc: 'Radar control room, an office and a research lab.' },
  { lvl: 4, name: 'STORMFRONT Headquarters', bays: 6, cost: 210000, rep: 5000, desc: 'Six-bay R&D headquarters with glass offices and an operations floor.' },
];

export function levelXp(lvl) { return Math.round(400 * Math.pow(lvl, 1.55)); }
export const LEVEL_PERKS = {
  2: 'Contract board shows 4 contracts', 3: 'Forecast desk unlocked', 5: 'Hurricane monitoring contracts', 6: 'Multi-stage investigations',
  8: 'Contract board shows 5 contracts', 10: 'Elite contracts with double rewards', 12: 'Research campaigns',
};

export const ACHIEVEMENTS = [
  { id: 'first_photo', name: 'First Frame', desc: 'Photograph your first storm.', reward: 250 },
  { id: 'supercell', name: 'Mothership', desc: 'Photograph a mature supercell.', reward: 600 },
  { id: 'tornado', name: 'On the Ground', desc: 'Document a tornado.', reward: 1500 },
  { id: 'ef4', name: 'Violent', desc: 'Document an EF4 or stronger tornado.', reward: 6000 },
  { id: 'probe', name: 'Bullseye', desc: 'Get a probe hit from a tornado.', reward: 3000 },
  { id: 'hurricane', name: 'Eye of the Storm', desc: 'Collect data inside a hurricane.', reward: 4000 },
  { id: 'blizzard', name: 'Whiteout', desc: 'Document a blizzard.', reward: 1500 },
  { id: 'lightning', name: 'Bolt From the Blue', desc: 'Capture lightning in a photo.', reward: 500 },
  { id: 'contracts5', name: 'Contractor', desc: 'Complete 5 contracts.', reward: 1000 },
  { id: 'contracts25', name: 'Trusted Partner', desc: 'Complete 25 contracts.', reward: 5000 },
  { id: 'forecast', name: 'Nailed It', desc: 'Score 80+ on a forecast.', reward: 1200 },
  { id: 'regions3', name: 'Road Warrior', desc: 'Unlock three regions.', reward: 1500 },
  { id: 'regions6', name: 'Coast to Coast', desc: 'Unlock every region.', reward: 8000 },
  { id: 'fleet3', name: 'Fleet Manager', desc: 'Own three vehicles.', reward: 2000 },
  { id: 'fleet8', name: 'Full Collection', desc: 'Own every vehicle.', reward: 25000 },
  { id: 'garage4', name: 'Headquarters', desc: 'Expand the garage to headquarters.', reward: 10000 },
  { id: 'researcher', name: 'Researcher', desc: 'Earn 500 research points in total.', reward: 2000 },
  { id: 'survivor', name: 'Survivor', desc: 'Stay inside a tornado\u2019s damaging winds and come out intact.', reward: 3000 },
  { id: 'archive20', name: 'Archivist', desc: 'File 20 discoveries in the weather archive.', reward: 2500 },
  { id: 'night', name: 'Night Shift', desc: 'Photograph lightning at night.', reward: 800 },
];
export const ACH = Object.fromEntries(ACHIEVEMENTS.map(a => [a.id, a]));
