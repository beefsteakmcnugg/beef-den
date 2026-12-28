# The Meat Locker

A 2005 bedroom game launcher. Pick a disc from the wallet, it drops into the console, and the CRT boots into that program.

Live at https://beefsteak.studio/

To add or change a disc, edit the `DISCS` list near the bottom of `index.html`. A disc with an empty `url` shows as "coming soon".

Molt lives in `molt/` and plays on the arcade cabinet: its disc (or a click on the cabinet or its poster) walks you over, and Press start opens it in the room. `https://beefsteak.studio/#molt` goes straight to the cabinet. The poster, marquee and screen footage are in `arcade/`; `arcade/make.html` draws the first two.

Dipshot (its files keep the working title, nugget-shooter) lives in `nugget-shooter/`. Its page asks for a code (from its poster by the desk or its disc), then hands out a small Windows launcher that installs and updates the game. The game files are locked and sit in the `nugget-shooter` release; `build.bin`, `key.json` and `NuggetLauncher.exe` are made by the game's own project, so don't edit them here. `https://beefsteak.studio/dipshot/` or `/#dipshot` goes straight to the code. When no disc is in, the TV plays `nugget-shooter/trailer.mp4`.

To add a file to the desk's file drawer, put it in `files/` and add a line to the `FILES` list in `index.html`. Everything in the drawer is public.

The printed art on each disc is `discs/<id>.webp`. `discs/make.html` draws them all: open it in a browser, change a disc, and save its picture over the old one. The wallet and the 3D disc both use these files.

The toys, the TV channels, the laptop, the virtual pet and the seven secrets are in `lib/` (`extras.js`, `channels.js`, `laptop.js`, `pet.js`, `prints.js`). Which secrets a visitor has found is kept in their own browser.

`lib/smooth.js` keeps the room quick: boxes and things that stand still are drawn in bunches, shadows are only redrawn when something moves, lamps that cannot reach a spot are skipped, and a slow phone or PC gets a slightly less sharp picture by itself (remembered per device). It also finishes every material and picture while the loading text is up. Raise the `?v=` in its import whenever it changes together with `index.html`. The TV plays `nugget-shooter/trailer-tv.mp4`, a small silent copy of the trailer (made with `Scripts/tv-clip.ps1` in the game project); replace both when there is a new trailer.

Guest notes on the wall by the desk are in `lib/guestbook.js`. They are off (nothing shows) while `GUEST_URL` is empty; it holds the web address of the owner's Google Sheet script. A note only comes back from there after its "Show it" box is ticked in the sheet. `https://beefsteak.studio/#wall` opens them.
