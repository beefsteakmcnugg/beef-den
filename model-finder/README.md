# Model Finder

Finds 3D models you can print with the filament you own. Part of the Meat Locker (`/model-finder/`).

## Files
- `index.html`, `app.js`: the app. Data is saved in the browser (localStorage).
- `data/printers.js`: printer list, color slots, and which material mixes each printer supports.
- `data/starter.js`: Jay's starting spools, interests and holiday words.
- `data/filaments.json`: brand colors, built from the Open Filament Database (MIT) with `tools/build-filaments.mjs`.
- `proxy/worker.js`: the search helper. Printables and MakerWorld don't allow requests from other web pages, so the app asks this helper.

## Search helper
Local test: `node proxy/dev-server.mjs` (port 8787). The app uses it automatically on localhost.

Live: https://model-finder.beefsteak.workers.dev (Cloudflare Worker, free plan, Jay's account). Its address is `DEPLOYED_API` in `app.js`. To update it after changing `worker.js`:

```
cd proxy
npx wrangler deploy
```

## Rebuild the color list
```
git clone --depth 1 https://github.com/SimplyPrint/open-filament-database ofd
node tools/build-filaments.mjs ofd
```
