# BAR DOWN! — the pixel-art hockey guessing game

Everyone gets the same prompt (*"Name a breakfast food."*) and types one answer. The rarer your
**correct** answer, the better your shot:

| Rarity | Points | Shot |
| --- | --- | --- |
| Common | 1–20 | **BLOCKED!** — easy pad save |
| Uncommon | 21–40 | **GLOVE SAVE!** |
| Rare | 41–60 | **POST!** — sparks, puck rings out |
| Epic | 61–80 | **TOP SHELF!** — goal light, net ripple |
| Legendary | 81–100 | **BAR DOWN!** — slow-mo, crossbar, horn, fireworks, screen shake |
| Invalid / no answer | 0 | **WIDE!** |

## Run it

```bash
cd bardown
npm install
npm start            # http://localhost:8080
npm test             # scoring, answer matching and a full simulated match
```

Node 18 or newer. No build step: the browser loads ES modules from `public/`.

Open the page in two browsers (or send a friend the room code) to play online.

## What's in the box

- **Lobby:** pixel arena with snow, flickering floodlights, a moving crowd and an animated logo.
  PLAY (public matchmaking), CREATE PRIVATE ROOM, JOIN ROOM, PRACTICE VS CPU, plus leaderboards,
  daily rewards, the pro shop, career stats and settings.
- **Matches:** 5, 10 or 15 questions (10 by default), with 15, 20, 30 or 45 seconds per answer.
  A live count shows who has locked in. Nobody sees other answers until the reveal. Every
  answer then gets its own shot animation (weakest first, so the best shot comes last) while a
  live standings table updates beside it. There is no break between rounds: the next question
  starts as soon as the last shot ends, and if every human in the room presses SKIP the rest of
  the reveal is skipped. The match ends on a final podium with a "play of the game" replay and
  a highlight reel of the best five shots.
- **Full-screen reveal:** the shots fill the whole screen (on a phone held upright they run edge to
  edge across the top). The standings slide in with TABLE or `T` and open by themselves after the
  last shot. `Space` votes to skip, `F` toggles browser full screen. A coloured wipe runs
  between shots, and two TOP SHELF/BAR DOWN shots in a row put a player ON FIRE.
- **Shot cinematics:** a moving broadcast camera, skate-in with a hockey stop, hit-stop on
  impact, puck shadow and streaks, cracked glass, a "PING!" off the post, a glove snag, net
  ripple, a goal-light beacon, letter-by-letter titles, a points counter and announcer
  captions. BAR DOWN! adds slow motion, a zoom into the crossbar, a white flash, a shockwave,
  gold rays, confetti and fireworks.
- **Answer book:** 300 questions and about 25,000 accepted answers (`public/shared/data/`). Each
  answer list runs from most to least common. Matching handles case, accents, plurals and
  articles ("the"), small typos ("Pancaks" counts as Pancakes) and synonyms ("USA" = "United
  States" = "America"). Answers from the wrong category ("Hamburger" for breakfast) and
  gibberish score 0. If several players give the same answer, each of them loses points.
  Typo forgiveness is strict: a correctly spelled real word that isn't on the list is simply
  wrong. It is never "corrected" into a nearby answer ("prone" is not Phone, "sacred" is not
  Scared). The check uses a bundled list of about 29,000 common English words (SCOWL, see
  `public/shared/data/LICENSE-scowl.txt`) plus every answer in the game. Words like "tree" or
  "cheese" are only dropped from the end of an answer when the question is about that kind of
  thing, so "oak tree" counts for a tree but "cream cheese" doesn't count as the colour cream.
- **Rarity tuning:** `RARITY_CONFIG` in `public/shared/scoring.js` (duplicate penalty, typo
  penalty, and how much real answer history counts). Once a question has enough answers from
  real players, how often people actually give each answer is blended into its rarity.
- **Progression:** coins, XP, levels, a 7-day daily-reward streak, 3 daily challenges, win
  streaks, career stats and personal bests. These live in the browser's localStorage.
- **Pro shop:** jerseys (with your number), helmets, gloves, pants, sticks, goalie masks, pads
  and goalie jerseys, puck trails (ice, fire, blue lightning, rainbow, golden) and celebrations
  (stick raise, arms up, team pile-on, bow and arrow, legendary). Items come in five rarities
  and are bought with earned coins only. They are purely cosmetic. Your goalie gear shows when
  other players shoot on you.
- **Leaderboards (server):** all-time points, this week, most BAR DOWNs, best match, most wins
  and longest win streak. Wins and streaks only count in matches with at least 2 real players.
- **Sound:** every sound is synthesised with WebAudio (no audio files). Master, effects, organ
  and crowd volumes are set in Settings, along with mute and reduce motion.

## Multiplayer

`server/server.js` is a small WebSocket server (the `ws` package). It runs one authoritative
`GameRoom` per match (`public/shared/game-room.js`), so questions, timers, scoring and standings
are decided on the server. Clients sync their clocks with it.

- **Public matchmaking:** you join the fullest open lobby. The match starts when everyone is
  ready, or 20 seconds after a second player joins. You can also start solo.
- **Private rooms:** a 5-character code and up to 8 players. The host picks the settings and
  starts once everyone is ready.
- **CPU players** can only be added to private rooms and practice. They are always named and
  badged "CPU", and they never count toward leaderboards or answer statistics.
- **Identity:** each browser keeps a random id and secret. The server registers the pair on
  first use and rejects anyone else using that id.
- **Data:** leaderboards, answer statistics, learned answers and the AI cache are saved as
  JSON in `bardown/data/` (set `BARDOWN_DATA_DIR` to change it).

**Without the server** (for example, `public/` served as static files): the game detects that
it's offline and offers **Practice vs CPU**. Practice runs the same match engine in the browser,
pays half coins and XP, and leaves the online leaderboards alone. Online play, private rooms and
leaderboards need the Node server running somewhere that supports WebSockets (any Node host,
such as Fly.io, Render, Railway or a VPS). Plain static hosting can't run it.
To use a server on another domain, enter its URL in Settings → Game server.

No credentials are needed for multiplayer.

## Optional AI answer judge

Some correct answers aren't in the answer book. The server can ask Claude to rule on them: is
the answer real, does it fit the question, and how obscure is it? Answers it accepts are added
to that question's answer list, so later players get the same score without another API call.
The API key stays on the server. The browser never receives it, and the browser never scores
answers itself in online play.

```bash
ant auth login   # or set ANTHROPIC_API_KEY
BARDOWN_AI=on npm start   # BARDOWN_AI=on is only needed when you signed in with `ant auth login`
```

If you set `ANTHROPIC_API_KEY`, the judge turns on automatically. Optional settings:
`BARDOWN_AI_MODEL` (default `claude-opus-5-5`), `BARDOWN_AI_TIMEOUT_MS`, and `BARDOWN_AI=off`
to disable it. Without the judge, or if a call fails, answers that aren't in the answer book
score 0 with "Not on the answer list".

## Layout

```
server/      server.js (HTTP + WebSocket), storage.js (JSON stores), ai.js (optional judge)
public/
  shared/    used by both browser and server: answer DB, normalisation, scoring, GameRoom
  js/        pixel.js (drawing), arena.js (backdrop), sprites.js (skater/goalie/net),
             shot.js (shot cinematics), logo.js, icons.js, audio.js, store.js (profile),
             net.js (online + practice), cosmetics.js (shop catalog), main.js (screens)
  css/       style.css (pixel UI kit)
  assets/    Pixelify Sans + Silkscreen fonts (SIL Open Font License)
tests/       node --test
```

All the art is procedural pixel art drawn onto small canvases, then scaled up with
nearest-neighbour filtering so the pixels stay crisp.

To add questions, add a line to `public/shared/data/questions-more.js`. Use
`L('Name a …', 'most common|next|alias=other spelling|…')`, or `P(text, pool, tag)` to reuse a
shared pool.
