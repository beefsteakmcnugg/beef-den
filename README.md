# The Beef Den

A 2005 bedroom game launcher. Pick a disc from the wallet, it drops into the console, and the CRT boots into that program.

Live at https://beefsteakmcnugg.github.io/beef-den/

To add or change a disc, edit the `DISCS` list near the bottom of `index.html`. A disc with an empty `url` shows as "coming soon".

Molt lives in `molt/` and plays on the arcade cabinet: its disc (or a click on the cabinet or its poster) walks you over, and Press start opens it in the room. `https://beefsteakmcnugg.github.io/beef-den/#molt` goes straight to the cabinet. The poster, marquee and screen footage are in `arcade/`; `arcade/make.html` draws the first two.

To add a file to the desk's file drawer, put it in `files/` and add a line to the `FILES` list in `index.html`. Everything in the drawer is public.

The printed art on each disc is `discs/<id>.webp`. `discs/make.html` draws them all: open it in a browser, change a disc, and save its picture over the old one. The wallet and the 3D disc both use these files.
