# SLOT EMPIRE

A 16-bit pixel-art slot machine simulator. You start broke in a rainy alley with one rusty machine and spin, upgrade and travel your way up to a penthouse above the city.

**All coins are fictional.** There is no real-money betting, no purchases, no deposits and no cash-outs.

## Run it
Open `index.html` in any modern browser. It needs no build step and no server, and works from `file://`.
To serve it locally instead: `npx serve slot-empire`. On Vercel it is live at `/slot-empire/`.

## Controls
| Key | Action |
| --- | --- |
| Space / Enter | Spin (or skip a win animation) |
| A | Toggle auto spin |
| ← / → or - / + | Change bet |
| U | Upgrades panel |
| Esc | Close panel / modal |

You can also pull the lever, or click the reels or the machine's SPIN button.

## Features
- **3 reels that grow to 5** with the Extra Reel upgrade. Cherries, lemons, bells, BARs, sevens, coins, diamonds, wilds, bonus tickets and jackpot crowns.
- **10 upgrades** with multiple levels: Luck, Spin Speed, Payout Multiplier, Better Reels (replaces junk symbols), Extra Reel, Jackpot Chance, Bonus Spins, Machine Quality (visibly repairs the Rust Bucket), Auto Spin and Coin Bonus.
- **6 locations**, unlocked permanently by lifetime net worth: The Alley, The Backroom ($50K), Neon Casino ($250K), The Grand ($2.5M), Billionaire's Club ($100M) and The Skyline ($1B). Each has its own animated scene, chiptune, outfit and payout bonus.
- **7 machines**, each with its own look, voice and exclusive perk: Rust Bucket, Lucky Seven, Neon Fortune, Diamond Deluxe, Golden Emperor, Royal Jackpot and Cosmic Riches.
- **Random events:** Lucky Spin, Jackpot Hour, Golden Symbol, Machine Overload and Mystery Reward gifts.
- **Achievements** with coin rewards, ranks, and local leaderboards.
- **Settings:** master, music and SFX volume, mute, screen shake, flashing effects and rain.
- **Saving:** autosaves to `localStorage` every few seconds and when the tab closes. Reset is in Settings and asks for confirmation.
- **Layouts:** responsive for desktop, plus portrait and landscape phones.

## How it's built
Plain JavaScript in classic `<script>` files that share a `window.SE` namespace. All art is drawn procedurally into a low-resolution canvas at integer scale. All sound is synthesised with Web Audio.

| File | Contents |
| --- | --- |
| `js/data.js` | Symbols, upgrades, machines, locations, ranks, achievements |
| `js/engine.js` | Reel roll, payouts, economy, purchases, unlock checks |
| `js/pixel.js` | Pixel drawing helpers, dithering, bitmap font |
| `js/sprites.js` | Symbol and icon sprites |
| `js/props.js`, `js/scenes.js` | Location backgrounds and animated scenery |
| `js/machine.js` | Slot machine cabinets, reels and damage states |
| `js/character.js` | Player character in every outfit |
| `js/fx.js` | Coins, confetti, sparks, shake, flash |
| `js/audio.js` | Sound effects and music |
| `js/ui.js` | HUD, panels and modals |
| `js/main.js` | Game loop, layout, spin flow, events, save/load |

Font: [Pixelify Sans](https://fonts.google.com/specimen/Pixelify+Sans) (SIL Open Font License, see `fonts/OFL.txt`), embedded in `css/style.css`.
