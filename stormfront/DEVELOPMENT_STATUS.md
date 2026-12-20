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
* Second pass, 1280×720 desktop and 844×390 touch (landscape phone), with no console errors:
  * Every overlay screen opened from a level-4 save: dealership, customise (all tabs),
    office, research lab, archive (historic radar list), forecast desk and settings.
  * Garage levels 2, 3 and 4, with several vehicles parked in the bays.
  * Travel to all six regions: Texas, Gulf, Front Range, Great Lakes, Florida and back to the
    Plains. Each one was driven and screenshotted.
  * Touch driving: the GAS pedal moves the vehicle. The speedometer and action buttons no
    longer sit under the pedals.
* Simulated temperatures were spot-checked against typical early-April values for Phoenix,
  Denver, Indianapolis, Oklahoma City, Minneapolis and Miami.
* v0.9.3 visual pass (1280×720 and 844×390), with no console errors:
  * Menu, garage levels 1–4 with the side menu, the "New contract" pop-up, the HUD while
    driving, and the national radar at national zoom and zoomed in on an outbreak.
  * World map with a simulated hurricane in the Gulf, and region cards.
  * All earlier flows were re-run (screens, storms, six regions, vehicle art).
* v0.9.4: menu (desktop and phone), a dusk storm with a wet road, rain, night, garage levels
  1–4 and the radar (regional and national, desktop and phone) were checked visually. All
  flows were re-run with no console errors.
* v0.9.6: tornadoes at far, mid and close range, a roping-out tornado, night, a lightning
  strike, a hail core, a tornado damage swath across the road, and the radar tornado path
  were checked in both painted and drawn modes. 1,800 simulated tornado-minutes were run to
  check that ratings rise and fall. All earlier flows were re-run with no console errors.
* v0.9.7: menu, garage levels 1–4 at dusk with lightning, a dusk supercell drive, and open
  countryside (cornfield, tree belts, guardrail) were checked visually. All earlier flows were
  re-run (desktop and phone, six regions, world map, radar, tornadoes) with no console errors.
* Not yet checked: real live-data endpoints. They are blocked in the build sandbox and are
  fetched from the player's browser at runtime.

## Known issues / next steps

* VIV-1, VIV-2 and Tempest D3 only exist as 3/4 views, so they look slightly angled on the
  side-view road. Side-view art can be added to `assets/src` and the build table.

* Squall-line shelf cloud art is serviceable but could be richer.
* The painted backdrop code (`js/render/scene-art.js`) is switched off and could be deleted
  along with `assets/scenes`.
* The world-map terrain is a stylised biome colouring, not satellite imagery.
* Region-card pictures are rendered once per session; the first open of a region takes a
  moment on slow devices.
* The radar loop in live mode depends on IEM availability.

## Changelog

* v0.9.7 — drawn art pass (the player's pictures are now art direction only):
  * Painted photo backdrops are retired. Every scene is drawn by the game and reacts to time
    of day, weather and region. The Settings choice was removed.
  * Storm clouds are rebuilt as soft, lit density fields: billowing towers, a fibrous anvil,
    a striated supercell base, a lowered wall cloud and an inflow tail, with rain and hail
    shafts. Lighting changes are cheap because the shape is cached apart from its colours.
  * A painterly overcast deck with a lumpy base, mammatus and warm underlighting at sunset.
    Fair-weather cumulus are softer and sun-lit.
  * Countryside: tree belts in two depth layers, a swaying cornfield, and a roadside
    guardrail; a darker, cleaner asphalt.
  * Menu: a drawn dusk farm scene (barn, windmill, silo, farmhouse) with a wedge tornado and
    wall cloud under the storm deck.
  * Garage: a blue-steel restyle on every level, see-through door and clerestory windows that
    show the live sky, passing storm clouds and lightning with thunder, softer lamp pools
    and floor reflections.

* v0.9.6 — tornadoes, damage and storm weather made more realistic:
  * Tornado look:
    * A dark, rain-wrapped funnel with feathered edges, a concave flare into the cloud base
      and helical striations that slide across it as it turns.
    * The shape follows the vortex: wedges when wide, cones when moderate, and a thin
      snaking rope as it dies.
    * A billowing debris cloud sits at the base. Debris specks orbit the funnel, are lofted
      up it and are flung out.
    * The sky behind it is backlit, so the funnel stands out as a silhouette. Lightning
      silhouettes it further.
  * The parent supercell is always drawn with a tornado:
    * A broad updraft base, a lowered rotating wall cloud and faint mesocyclone striations.
    * A brighter clear slot behind it (rear-flank downdraft).
    * The forward-flank rain and hail shafts beside it.
  * Changing strength:
    * A tornado no longer follows a fixed curve. Its winds cycle as the mesocyclone
      tightens and loosens, so it can strengthen, weaken and strengthen again before it
      ropes out.
    * Its EF rating is the real Enhanced Fujita band of its current winds. Width follows
      strength.
    * The radar card and the HUD show ▲ strengthening / ▼ weakening, and events report
      intensification and lifting with the peak rating.
    * The wind field uses the current winds and the current width.
  * Radar path: each tornado leaves a glowing red line along its damage track, thicker
    where it was stronger. The line ends in a red ring at the tornado, with a pulse while it
    is on the ground, and is labelled with its EF rating and path length. Past tracks are
    dimmer, with a ring where the tornado lifted.
  * Damage:
    * Paths that cross the highway are as wide as the tornado was.
    * In drawn mode, buildings in the swath lose shingles (EF0) or roofs (EF1–2), lose
      walls (EF3) or are levelled to the slab (EF4–5), with rubble around them.
    * Trees are stripped, snapped or debarked; poles lean or snap; fences and signs are
      flattened.
    * The road is littered with debris matched to the rating: branches, shingles, boards,
      roofing tin, insulation, roof sections, tree trunks and bricks. Each kind does its
      own damage when hit.
    * Inside the debris cloud, missiles strike the vehicle more often and harder for
      stronger tornadoes, with a screen jolt.
    * Damage surveys describe the damage and the path width.
  * Rain:
    * Four depth layers: fine distant streaks that vanish into the haze, and long near ones.
    * Rain comes in gusting sheets, with drifting curtains that follow the slant of the
      rain.
    * Crown splashes and ripples on the road, and spray over the asphalt in heavy rain.
  * Hail:
    * Stones of mixed size that scale with the storm's hail, with motion blur as they fall.
    * They bounce and glint on impact, then lie on the road, scrolling with it, until they
      melt.
  * Lightning:
    * The channel is fractal, with tapering forked branches.
    * Each flash is 1–4 return strokes down the same channel, with a dim continuing
      current and a fading afterimage between them.
    * The cloud glows from inside around each discharge. Some in-cloud flashes show as
      horizontal anvil crawlers.

* v0.9.5 — painted backdrops from the player's reference pictures (on by default; Settings
  → Graphics → Scene art switches back to the drawn scenes):
  * Lobby: the supplied menu picture fills the screen. The real buttons sit exactly over the
    painted ones, and the painted version label is removed. Lightning flashes now and then.
  * Garage: the supplied hangar picture is shown whole, over a blurred fill.
    * The real Vehicles / Upgrades / Equipment / Research / Exit menu sits over the painted
      one.
    * A bar underneath holds Contracts, Radar, World map, Forecast desk, Archive and Office.
    * Walking is off in this mode; the drawn, walkable garage is still in Drawn mode.
  * Driving: the supplied gameplay picture is the sky and town behind the road, tiled
    seamlessly. The painted HUD and the painted car were removed by
    `tools/build_scene_art.py`.
    * The road is dark and wet, the game's own car and traffic drive on it, and the
      backdrop darkens at night.
    * Tornadoes from the simulation hang from the painted cloud base; rain, hail, fog and
      lightning flashes still follow the simulated weather.
    * The backdrop itself always shows the same dusk storm, whatever the weather.
  * Source pictures are in `assets/src/ref-*.jpg`; the built backdrops are in
    `assets/scenes/`.

* v0.9.4 — second pass against the new menu, gameplay, garage and radar reference shots:
  * Menu: a dusk storm sky with a warm glow under the cloud base and lightning off to the
    right. The road is replaced by a pasture with a close ranch fence. New funnel-shaped
    logo icon.
  * Gameplay:
    * Storm decks are blue-violet, with a sunset glow under them at golden hour.
    * Wet roads mirror the horizon glow with a slight ripple, and vehicles reflect in
      puddles.
    * Tree belts line the horizon in the flatter regions.
  * Garage:
    * Dark slate walls, blue steel at levels 2–4, and a dark polished floor that mirrors
      the walls and the parked vehicles.
    * Soft pendant lamp light with bright pools on the floor.
    * A light sign board for STORMFRONT RESEARCH & DEVELOPMENT.
  * Radar:
    * Opens zoomed on the chase area, with the nearest significant storm selected and its
      card showing.
    * Slim vertical dBZ and snow colour scales on the left.
    * Tornado icon beside tornado threats.
    * Phone layout no longer overlaps the Close button.

* v0.9.3 — restyle to match the reference mockup:
  * Menu: a still sunset scene with a windmill, a red barn, a ranch fence and a tornado.
    Charcoal menu buttons; PLAY is highlighted in blue.
  * HUD: money, level, reputation and RP sit in one combined top bar. The clock panel and
    icon buttons match it.
  * Garage: redrawn as an industrial R&D hangar.
    * Every level has steel trusses, pendant lamps, panel walls and a polished floor with
      reflections from level 2. Bays have yellow lines.
    * Higher levels add blue lifts, red tool chests, the STORMFRONT RESEARCH &
      DEVELOPMENT sign, a flag, wall monitors and glass offices.
    * A right-side menu offers Vehicles, Upgrades, Equipment, Research, Contracts and Exit.
  * Contracts: a "New contract" pop-up offers the day's job on arrival at the garage, with a
    picture, reward, reputation, Decline and Accept.
  * National radar: restyled to the reference map.
    * Black land, slate water and faint borders. Canada and Mexico are shown.
    * Country, sea and city labels.
    * Echoes are cellular and speckled.
    * The selected storm shows a projected track with 30-minute markers.
  * World map: satellite-style terrain colouring, tropical systems drawn as cyclone swirls,
    and a region card with a rendered picture and a TRAVEL button.

* v0.9.2 — vehicle art from the provided sprite sheets:
  * All eight vehicles now use the supplied pixel art. Source sheets are in `assets/src`.
  * `tools/build_vehicle_sprites.py` removes the baked-in checkerboard and keeps the
    STORMFRONT lettering readable in both driving directions. It also cuts sprites to game
    scale, finds wheel positions and writes `js/data/vehicle-art.js`.
  * Side-view models (Scout, Cirrus, Meridian, Hauler, Bastion) have spinning wheels and
    suspension. The 3/4-view intercept vehicles (VIV-1, VIV-2, Tempest D3) keep their
    wheels painted on.
  * Paint repaints the body panels and keeps the decals. Livery, wheel and roof options are
    hidden for these factory builds.
  * The dealership and customise screens show the large 3/4 views.
  * Renamed to fit the art: Cirrus Chase SUV, Bastion "Pursuit Interceptor" (sedan), and
    Tempest D3 (was Overland Expedition).
* v0.9.1 — test-and-polish pass:
  * Overlay screens now sit above the HUD, so the tutorial hint no longer shows through.
  * Scrolling side panels no longer squash their sections (forecast desk).
  * The garage prompt now sits above the player's head.
  * Touch-specific garage hint.
  * Touch layout for driving.
  * Mountain backdrop uses smooth slope shading, with no vertical stripes.
  * Water-tower town names are hidden when too long, not clipped.
  * Traffic no longer jumps lanes.
  * Saves drop vehicles unknown to the build.
  * Temperature model: base corrected about 4°F warmer, and the low desert is no longer
    treated as alpine. This stops April snowstorms in Arizona.
* v0.9.0 — first complete playable build: all core systems in place.
