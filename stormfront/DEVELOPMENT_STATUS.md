# STORMFRONT — Development Status

STORMFRONT is a side-view pixel-art storm-chasing and meteorology game written in plain
HTML, CSS and JavaScript (ES modules, HTML Canvas, WebAudio). It lives in `stormfront/`
and does not touch the PIXEL MOTORS game at the repository root.

Run it locally from the repository root:

```
python3 -m http.server 8000
# open http://localhost:8000/stormfront/
```

The game uses ES modules, so it must be served over HTTP. Opening `index.html` straight from
disk will not work.

## Status by phase

| Phase | Area | Status |
|---|---|---|
| 1 | Driving world: side view, parallax, perspective ground, towns, farms, props, bridges, rivers | Done |
| 1 | Vehicle physics: acceleration, braking, reverse, turning around, suspension, wheel spin, surfaces, fuel | Done |
| 2 | Shared weather simulation: thunderstorms, multicells, supercells, tornadoes, squall lines, tropical storms, hurricanes, blizzards, snow, rain, fog, heat waves; lifecycles; fronts; environment (CAPE, shear, lift, STP) | Done |
| 2 | Weather visuals: shaded storm sprites, overcast decks, tornadoes, rain, hail, snow, lightning, fog, night lighting, wet roads | Done (polish ongoing) |
| 3 | National radar: reflectivity, velocity, satellite, forecast; zoom, pan, region focus, locate me; simulated, live and archive sources | Done |
| 3 | Radar ↔ world sync: one geographic model; storms on the radar appear at the matching place along the highway; intercept travel | Done |
| 4 | Main menu, HUD, walkable garage (4 expansion levels), dealership, customisation, equipment | Done |
| 5 | Contracts (9 types incl. multi-stage investigations), research lab, forecast desk, photo scoring, archive | Done |
| 6 | Six regions with real highway corridors, world map, travel, unlocks | Done (art per biome) |
| 7 | Procedural audio: engines per vehicle, rain, wind, tornado roar, thunder with distance delay, tires, UI, radio, NOAA alert tones, wildlife | Done |
| 8 | Mobile/touch controls, responsive UI, saves, polish | In progress |

## Data honesty

* Gameplay weather is simulated and is always labelled **SIMULATED** on the radar.
* **LIVE NOAA** mode fetches real data at runtime from the player's browser:
  * NEXRAD reflectivity mosaic (Iowa Environmental Mesonet WMS)
  * GOES infrared satellite (NASA GIBS)
  * NWS alerts and latest station observations (api.weather.gov)
  * SPC Day 1 categorical outlook
* **ARCHIVE** mode shows real historical NEXRAD mosaics for notable events.
* If a live source fails, the radar says so and offers the simulation. It never presents
  simulated data as real.
* Observations shown are only ever real API responses. None are invented.

Live sources were blocked in the development sandbox, so live mode has only been tested for
graceful failure, not against real responses. It needs a check in a normal browser.

## Architecture

```
stormfront/
  index.html            shell (canvas + DOM UI layers)
  css/style.css         design system and HUD/screen styles
  fonts/                Barlow / Barlow Condensed (SIL OFL)
  js/main.js            boot, scene registry, main loop, global notifications
  js/core/              runtime (canvas, clock, scenes), state + saves, input, utilities
  js/data/              regions, vehicles, progression, geography (US states, lakes)
  js/weather/           simulation engine, live data adapters
  js/radar/             national radar screen, Web Mercator projection, base map
  js/world/             world renderer, props, sky/clouds/tornadoes, route geometry, view pipeline
  js/render/            pixel primitives, procedural vehicle sprites
  js/scenes/            menu, drive, garage
  js/systems/           missions (contracts), research (photos, archive, forecasting)
  js/ui/                HUD, overlay screens, icons, toasts/modals
  js/audio/             procedural WebAudio engine
  dev/                  storm and vehicle sprite galleries (development tools)
```

Key scale rules:

* 1 visual metre on the road equals 60 geographic metres.
* 1 real second equals 1 game minute.
* Because those two ratios match, the speedometer shows true speed.
* Each region's highway is a polyline of real lat/lon waypoints, so every point on the road
  has a real coordinate.

## Testing log

* Menu, garage, contracts, driving, radar and world map were checked in headless Chromium at
  1280×720. There were no console errors.
* Storm scenarios were checked at these distances: distant tornadic supercell, close
  tornado, under a hail core, and night with lightning. Photos were taken and scored.
* Mobile viewport: see the latest entries below.

## Known issues / next steps

* Squall-line shelf cloud art is serviceable but could be richer.
* Garage level 1 walls are plain. Levels 2–4 add more detail.
* The radar loop in live mode depends on IEM availability.

## Changelog

* v0.9.0 — first complete playable build: all core systems in place.
