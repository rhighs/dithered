<h1 align="center">Dithered pixel art for avatars, backgrounds, landing pages and pitch decks.</h1>

<p align="center"><strong>One WebGL2 shader. Your agent can drive it.</strong></p>

Dither Studio turns patterns, palettes and your own images into pixel-art
avatars, page backgrounds, one-screen landing pages and investor pitch decks.
Everything loops, so
videos are seamless and live backgrounds never jump.

Export a PNG, an MP4 or WebM, a live `<canvas>` snippet for any web page, or a
whole landing page as one HTML file, or a pitch deck that presents in a browser
and prints to PDF. No build step, no dependencies.

An agent can do all of it over MCP while you watch it happen in the app.

[Run it](#run-it) · [What it does](#what-it-does) · [Landing pages](#landing-pages) · [Pitch decks](#pitch-decks) · [Agents](#agents) · [Limits](#limits)

> **Are you an AI agent?** Start the app, keep a tab open, then call
> `describe_options`. Every tool that changes something takes a `note`: say
> what you are going for, and it shows up in the app beside the step.

<p align="center">
  <img src="docs/media/studio.png" alt="Dither Studio with the Planet Rise background" width="100%">
</p>

## Run it

```sh
bun install
bun run dev        # http://127.0.0.1:5199
```

## What it does

**Four tabs.** Avatar (square, with a shape mask), Background (desktop,
mobile, story, social and custom sizes up to 4096px), Landing and Deck.

**24 patterns, 10 dither modes.** Noise, warps, cells, plasma, aurora and more,
plus space scenes (a ringed planet, a spiral galaxy, a planet rising over the
horizon) and your own image, dropped or pasted onto the palette.

**Your logo, in the dither.** Drop a logo on the right of the drop overlay, or
in the Logo section, and it breaks into the same pixels and palette as the
pattern. Set its size, tone, how solid it is (lower lets the pattern dither
through it), a halo so it reads, and where it sits. A logo without
transparency has its flat background keyed out. It stays in the browser
between visits, and goes into PNGs, video and HTML embeds.

**Right-click anything.** The stage, a pattern tile, a slide or a filmstrip
tile each gets its own menu: save and copy, logo, pattern, slide actions,
tabs. Text fields keep the browser's menu.

**Seamless loops.** Time is a phase angle and every pattern is periodic in it,
so each clip ends where it began. Video is encoded frame by frame with
WebCodecs, so nothing drops.

**Live on the web.** Copy HTML gives a ~24 KB snippet that animates, follows
the pointer, pauses offscreen and respects reduced motion.

**Shareable.** The whole design lives in the URL. A dropped image or logo does not.

## Landing pages

<p align="center">
  <img src="docs/media/landing.png" alt="The Landing tab with the Signal Wordmark preset" width="100%">
</p>

One screen, no scroll: a hero over the dithered background, a few buttons,
socials, done.

- **Edit it in place.** In the preview, drag any part to move it,
  double-click text to rewrite it, and use ✕ to delete a part. Hidden parts
  keep their copy, so they can come back from the panel.
- **Randomize** composes a new page: which parts show and where, layout, type
  pairing, buttons, effects and a background. Your copy stays.
- **Eleven presets**, each a whole look and arrangement (background, layout,
  type, colour, effects).
- **Six layouts**: left, center, bottom, split, stack, poster.
- **Type and colour**: Google Fonts, tokens taken from the palette, solid,
  outline, glass or pixel buttons, outlined or gradient accent words.
- **Effects**: a giant brand wordmark (scanlines, live dither or a pixel swarm),
  a pixel glow that follows the pointer along the footer, little ships crossing
  the sky.
- **Escape hatches**: extra CSS, or your own HTML in place of the generated content.
- **Preview** at desktop, laptop and phone sizes. Export as one HTML file.

## Pitch decks

Slides at 1920×1080 over the background design, shaped by how investors read
decks in 2026: mostly on a laptop, in DocSend or a PDF, for two to four
minutes. The headline carries the takeaway, there is one idea per slide, and
the art is loud on the cover and quiet behind the numbers.

- **Four templates**, outlines drawn from YC's design and Demo Day guides,
  Sequoia's business plan sections, CRV's 2026 seed deck guide and Point Nine.
  Each comes with starter copy and, in every slide's speaker notes, what that
  slide has to do.
  - **Pre-seed:** problem, why now, solution, product, early signal, market,
    competition, team, ask.
  - **Seed:** a one-slide summary, then traction and retention curves, unit
    economics after inference, go-to-market.
  - **Demo day:** seven slides with the strongest point first.
  - **EU capital-efficient:** burn multiple, ARR per FTE, runway and a dated
    path to default-alive.
- **Twelve slide kinds:** cover, statement, points, big numbers, traction
  chart (line or bars, actuals with the last point labelled), bottom-up market
  tiers with the math on the slide, product screenshot, competition matrix,
  team, logos, quote, and the ask (use-of-funds bar and milestones).
- **Nine themes**, each a background, a type pairing and where the art shows:
  full on covers, a strip or nothing behind the data. Randomize rolls a new
  look over the same slides.
- **Calm by default.** No section labels over headlines (turn them on under
  Type), and the footer and page number sit in the same place on every slide.
- **Edit it in place.** Double-click text on the slide. Arrows move between
  slides without reloading the preview.
- **Draw on it.** The tool strip on the slide has a pen, rectangle, ellipse,
  line and arrow (P, R, O, L, A; V or Esc to go back to selecting, T for text),
  with colour and line width. Shift keeps squares, circles and 45° lines.
  Everything drawn is an element you can move, resize, recolour and fill.
- **Put anything anywhere.** Double-click empty space (or use the T tool) to
  type a new text box there. Drop or paste images, video, links, text or any file on
  the slide and it lands where you dropped it: video plays muted on a loop,
  YouTube shows its poster and opens the video, Vimeo, Loom and Figma links
  embed, other files become a download. Click to select, drag to move (it
  snaps to the margins and the middle; Alt skips snapping), drag the corner to
  resize, Delete removes, arrows nudge, ⌘D duplicates, ⌘Z undoes and ⇧⌘Z
  redoes, in every tab, for panel edits too. The bar
  over a selection sizes, bolds, aligns and recolours text. Delete on the
  layout's own text clears it, or drops the card or row it belongs to.
- **Live with an agent.** An agent places, moves, draws and removes the same
  elements through `set_deck` (`place`, `unplace`), sees what you placed with
  `get_deck`, and gets every box on a slide, measured, from `layout_deck`, so
  you can take turns on one deck. A rebuild from an agent waits while you're
  mid-drag or mid-typing. Decks are saved in
  IndexedDB, so big media fits. The panel holds
  everything else: numbers, chart values, table scores, photos, notes, order,
  and skipping a slide.
- **Team faces.** Upload photos, dithered onto the palette, or let the Avatar
  tab draw a portrait for each person. Without either, each name gets a pixel
  face.
- **Present** in a new tab: arrows, click or swipe; F for fullscreen, N for
  speaker notes. The art drifts a step with every slide.
- **PDF**, one slide per page with selectable text, from the print dialog, or
  `export_deck` straight to a file. **Deck HTML** is one file that does both.

## Agents

`mcp/server.ts` is an MCP server. `.mcp.json` registers it for Claude Code in
this folder. Elsewhere:

```json
{ "mcpServers": { "dither-studio": { "command": "bun", "args": ["run", "/path/to/dither-studio/mcp/server.ts"] } } }
```

Rendering needs a browser, so the server opens a bridge on `127.0.0.1:5200` and
the open app tab dials in. An **Agent** badge appears in the toolbar. Each step
shows in a feed over the preview with what it changed. Click the badge for a
read-only, full-window view of the agent's canvas.

| Tool | Does |
|---|---|
| `describe_options` | Every pattern, dither, preset, layout and font |
| `set_design`, `randomize`, `get_design` | Shape the avatar or background |
| `load_image` | Dither a photo or logo |
| `load_logo` | Put a logo into the dither, over any pattern |
| `clear_media` | Remove the dropped image or the logo |
| `undo` | Step back through the design's or the deck's history |
| `layout_deck` | Measured positions of everything on each slide |
| `render_image`, `render_video` | PNG preview or file, looping MP4/WebM |
| `export_html` | The live snippet |
| `set_landing`, `get_landing` | Design the landing page: presets, random compositions, hidden and pinned parts |
| `render_landing` | Screenshot it at desktop and phone size (needs Chrome) |
| `export_landing` | One HTML file |
| `set_deck`, `get_deck` | Build a pitch deck: templates, themes, adding, editing, moving and skipping slides |
| `render_deck` | Screenshot slides as they print (needs Chrome) |
| `export_deck` | The deck as a PDF (needs Chrome) or one HTML file |

Relative `save_to` paths land in `~/Downloads` (`DITHER_OUT_DIR` overrides it).

## Limits

- Needs WebGL2. Video export needs WebCodecs.
- Agents need an open app tab; the server cannot render on its own.
- `render_landing`, `render_deck` and PDF `export_deck` need Chrome or Chromium installed (`DITHER_CHROME` points at another binary).
- A deck PDF runs a few hundred KB per slide: the dithered art and its shading print as images. The text stays text.
- Landing pages and decks load fonts from Google Fonts.
- Decks are saved in the browser's local storage. Large photos can outgrow it; the deck then lives only in the open tab until exported.
