# PIXEL MOTORS

A pixel-art car dealership and drag racing game that runs in the browser.
The whole game is one file: `index.html`. There is no build step.

## Run it locally
Open `index.html` in a browser (sound works best when served, e.g. `npx serve .`).

## Deploy on Vercel
1. Push this folder to a GitHub repository.
2. In Vercel: **Add New → Project → Import** the repository.
3. Framework preset: **Other**. Leave build command and output directory empty.
4. Click **Deploy**. Every push to the main branch redeploys automatically.

## Install as an app
On the GitHub Pages site the game can be installed (Settings > INSTALL APP, or the browser's install button) and works offline.

## Also in this repo: BAR DOWN!

`bardown/` holds a separate game: a pixel-art multiplayer hockey guessing game.
See [bardown/README.md](bardown/README.md) to run it (`cd bardown && npm install && npm start`).
On a static deploy like Vercel only its offline practice mode works, at `/bardown/public/`.
Online multiplayer needs its Node server.
