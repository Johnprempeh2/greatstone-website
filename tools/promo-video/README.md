# GS Agentic Manager film

The film on `/gs-agentic-manager` (the "Watch the film" section) is rendered from code, not edited by hand.

- `gsam-promo.html` is the whole film as one page. Every frame is a pure function of time: `window.render(t)`.
  Open it in a browser with `?play` to watch it live while you edit.
- `render.mjs` steps through it at 30 fps with Playwright and encodes the frames with ffmpeg into
  `public/assets/gsam/film/`: a 1080p MP4, a 720p MP4 for phones and a WebP poster. No sound.

```sh
node tools/promo-video/render.mjs --version v2            # full render, about 15 minutes
node tools/promo-video/render.mjs --stills 12,30 --out /tmp  # a few frames to check a change
```

`/assets/*` is served as immutable, so every new cut needs a new `--version`, and then `FILM` in
`app/gs-agentic-manager/page.jsx` must point at it. Delete the old files in the same change.

All names, messages and figures in the film are example data. The style takes its cue from short product films
(kinetic text between close-ups of the product), in Greatstone's own look: charcoal, lime, Montserrat, the stone mark.
