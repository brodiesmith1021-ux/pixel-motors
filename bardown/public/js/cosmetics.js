// Pro Shop catalog. Purely cosmetic — nothing here changes scoring.
// Every item has a rarity (affects price and card colour) and the colours the sprite renderer uses.
export const RARITY = {
  common: { label: 'Common', color: '#c9d2e3' },
  uncommon: { label: 'Uncommon', color: '#3ccf4e' },
  rare: { label: 'Rare', color: '#33a8ff' },
  epic: { label: 'Epic', color: '#a55cff' },
  legendary: { label: 'Legendary', color: '#ffc928' },
};

// jersey: main / dark / stripe / number colours
const J = (id, name, rarity, price, main, stripe, num, extra = {}) => ({ id, name, rarity, price, main, stripe, num, ...extra });

export const CATALOG = {
  jersey: { label: 'Jerseys', items: [
    J('navy', 'Home Navy', 'common', 0, '#1d2f7a', '#ffffff', '#ffffff'),
    J('red', 'Goal Light Red', 'common', 150, '#c4202f', '#ffffff', '#ffffff'),
    J('white', 'Road Whites', 'common', 150, '#eef2fb', '#1d2f7a', '#1d2f7a'),
    J('green', 'Pond Green', 'uncommon', 300, '#1f8a46', '#f2c14e', '#ffffff'),
    J('black', 'Blackout', 'uncommon', 300, '#1a1c26', '#f2b705', '#f2b705'),
    J('gold', 'Gold Rush', 'rare', 600, '#e9a91a', '#1a1c26', '#1a1c26'),
    J('purple', 'Royal Purple', 'rare', 600, '#6b2fbf', '#ffd23f', '#ffffff'),
    J('teal', 'Ice Teal', 'rare', 600, '#13909a', '#ffffff', '#0b2240'),
    J('orange', 'Sunset Orange', 'rare', 650, '#e8661c', '#1a1c26', '#ffffff'),
    J('retro', 'Retro Cream', 'epic', 1100, '#efe2c2', '#a8231e', '#a8231e'),
    J('aurora', 'Aurora Borealis', 'epic', 1400, '#103e57', '#4dffb0', '#c6fff0', { glow: '#4dffb0' }),
    J('champ', 'Golden Goal', 'legendary', 2600, '#f5c542', '#ffffff', '#7a4b00', { glow: '#fff1a8' }),
  ] },
  helmet: { label: 'Helmets', items: [
    { id: 'navy', name: 'Team Navy', rarity: 'common', price: 0, main: '#1d2f7a' },
    { id: 'white', name: 'Clean White', rarity: 'common', price: 100, main: '#eef2fb' },
    { id: 'black', name: 'Matte Black', rarity: 'common', price: 100, main: '#1a1c26' },
    { id: 'red', name: 'Siren Red', rarity: 'uncommon', price: 220, main: '#c4202f' },
    { id: 'gold', name: 'Gilded', rarity: 'rare', price: 500, main: '#e9a91a' },
    { id: 'chrome', name: 'Chrome Dome', rarity: 'epic', price: 1000, main: '#b8c7e6', shine: true },
  ] },
  gloves: { label: 'Gloves', items: [
    { id: 'navy', name: 'Team Gloves', rarity: 'common', price: 0, main: '#1d2f7a', cuff: '#ffffff' },
    { id: 'brown', name: 'Old Time Leather', rarity: 'uncommon', price: 200, main: '#7a4a24', cuff: '#c99a5b' },
    { id: 'white', name: 'Snow Mitts', rarity: 'common', price: 120, main: '#eef2fb', cuff: '#c4202f' },
    { id: 'red', name: 'Hot Hands', rarity: 'uncommon', price: 220, main: '#c4202f', cuff: '#ffffff' },
    { id: 'gold', name: 'Golden Mitts', rarity: 'epic', price: 900, main: '#f5c542', cuff: '#ffffff' },
  ] },
  pants: { label: 'Pants', items: [
    { id: 'navy', name: 'Team Breezers', rarity: 'common', price: 0, main: '#16245e' },
    { id: 'black', name: 'Black Breezers', rarity: 'common', price: 100, main: '#15161d' },
    { id: 'red', name: 'Red Breezers', rarity: 'uncommon', price: 200, main: '#a51b28' },
    { id: 'white', name: 'Classic White', rarity: 'rare', price: 450, main: '#e6ecf8' },
  ] },
  stick: { label: 'Sticks', items: [
    { id: 'wood', name: 'Woodie', rarity: 'common', price: 0, shaft: '#c99a5b', blade: '#1a1c26', tape: '#ffffff' },
    { id: 'carbon', name: 'Carbon Twig', rarity: 'common', price: 120, shaft: '#2a2d3a', blade: '#2a2d3a', tape: '#ffffff' },
    { id: 'white', name: 'Whiteout', rarity: 'uncommon', price: 250, shaft: '#eef2fb', blade: '#eef2fb', tape: '#1a1c26' },
    { id: 'red', name: 'Red Rocket', rarity: 'uncommon', price: 260, shaft: '#c4202f', blade: '#1a1c26', tape: '#ffffff' },
    { id: 'neon', name: 'Neon Laser', rarity: 'epic', price: 950, shaft: '#38ff9c', blade: '#1a1c26', tape: '#ff4fd8' },
    { id: 'gold', name: 'The Golden Twig', rarity: 'legendary', price: 2400, shaft: '#f5c542', blade: '#f5c542', tape: '#ffffff', glow: true },
  ] },
  mask: { label: 'Goalie Masks', items: [
    { id: 'classic', name: 'Classic Cage', rarity: 'common', price: 0, main: '#eef2fb', art: null },
    { id: 'navy', name: 'Team Mask', rarity: 'common', price: 120, main: '#1d2f7a', art: '#ffffff' },
    { id: 'tiger', name: 'Tiger Stripes', rarity: 'rare', price: 600, main: '#f08a1c', art: '#1a1c26' },
    { id: 'flames', name: 'Flame Job', rarity: 'epic', price: 1000, main: '#1a1c26', art: '#ff6a1f' },
    { id: 'skull', name: 'Bone Collector', rarity: 'epic', price: 1000, main: '#e8e2cf', art: '#1a1c26' },
    { id: 'retro', name: 'Retro Fibreglass', rarity: 'uncommon', price: 300, main: '#f2ead6', art: '#a8231e', noCage: true },
    { id: 'gold', name: 'Golden Lid', rarity: 'legendary', price: 2200, main: '#f5c542', art: '#ffffff' },
  ] },
  pads: { label: 'Goalie Pads', items: [
    { id: 'white', name: 'Clean White', rarity: 'common', price: 0, main: '#eef2fb', trim: '#1d2f7a' },
    { id: 'brown', name: 'Vintage Leather', rarity: 'uncommon', price: 300, main: '#8a5a2b', trim: '#e4c48e' },
    { id: 'black', name: 'Blackout Pads', rarity: 'uncommon', price: 300, main: '#22242e', trim: '#f2b705' },
    { id: 'red', name: 'Brick Wall', rarity: 'rare', price: 550, main: '#c4202f', trim: '#ffffff' },
    { id: 'gold', name: 'Gold Standard', rarity: 'legendary', price: 2000, main: '#f5c542', trim: '#ffffff' },
  ] },
  goalieJersey: { label: 'Goalie Jerseys', items: [
    { id: 'blue', name: 'Visitor Blue', rarity: 'common', price: 0, main: '#2140a8', stripe: '#ffffff' },
    { id: 'red', name: 'Red Wall', rarity: 'common', price: 150, main: '#b81d2b', stripe: '#ffffff' },
    { id: 'black', name: 'Night Shift', rarity: 'uncommon', price: 280, main: '#1a1c26', stripe: '#f2b705' },
    { id: 'green', name: 'Forest', rarity: 'uncommon', price: 280, main: '#1f6b3a', stripe: '#ffffff' },
    { id: 'white', name: 'Snow Wall', rarity: 'rare', price: 500, main: '#eef2fb', stripe: '#c4202f' },
  ] },
  trail: { label: 'Puck Trails', items: [
    { id: 'none', name: 'No Trail', rarity: 'common', price: 0, kind: 'none' },
    { id: 'ice', name: 'Ice Shavings', rarity: 'common', price: 200, kind: 'ice' },
    { id: 'fire', name: 'Fire Trail', rarity: 'rare', price: 700, kind: 'fire' },
    { id: 'lightning', name: 'Blue Lightning', rarity: 'epic', price: 1200, kind: 'lightning' },
    { id: 'rainbow', name: 'Rainbow Rocket', rarity: 'epic', price: 1200, kind: 'rainbow' },
    { id: 'golden', name: 'Golden Legend', rarity: 'legendary', price: 2800, kind: 'golden' },
  ] },
  celly: { label: 'Celebrations', items: [
    { id: 'stick', name: 'Stick Raise', rarity: 'common', price: 0, kind: 'stick' },
    { id: 'arms', name: 'Arms Up', rarity: 'uncommon', price: 300, kind: 'arms' },
    { id: 'team', name: 'Team Pile-On', rarity: 'rare', price: 800, kind: 'team' },
    { id: 'bow', name: 'Bow & Arrow', rarity: 'epic', price: 1200, kind: 'bow' },
    { id: 'legend', name: 'Legend Spin', rarity: 'legendary', price: 3000, kind: 'legend' },
  ] },
};

// avatar field -> catalog category
export const SLOT_OF = { jersey: 'jersey', helmet: 'helmet', gloves: 'gloves', pants: 'pants', stick: 'stick', mask: 'mask', pads: 'pads', goalieJersey: 'goalieJersey', trail: 'trail', celly: 'celly' };

export function item(cat, id) {
  const c = CATALOG[cat]; if (!c) return null;
  return c.items.find(i => i.id === id) || c.items[0];
}

export const DEFAULT_EQUIP = Object.fromEntries(Object.keys(CATALOG).map(k => [k, CATALOG[k].items[0].id]));
export const DEFAULT_OWNED = Object.keys(CATALOG).map(k => `${k}:${CATALOG[k].items[0].id}`);

/** Resolve an avatar (ids) into concrete colours for the renderer. */
export function look(avatar = {}) {
  return {
    jersey: item('jersey', avatar.jersey), helmet: item('helmet', avatar.helmet), gloves: item('gloves', avatar.gloves),
    pants: item('pants', avatar.pants), stick: item('stick', avatar.stick), mask: item('mask', avatar.mask),
    pads: item('pads', avatar.pads), goalieJersey: item('goalieJersey', avatar.goalieJersey),
    trail: item('trail', avatar.trail), celly: item('celly', avatar.celly), number: avatar.number ?? 17,
  };
}
