<h1 align="center">Dithered pixel art for avatars, backgrounds and landing pages.</h1>

<p align="center"><strong>One WebGL2 shader. Your agent can drive it.</strong></p>

Dither Studio turns patterns, palettes and your own images into pixel-art
avatars, page backgrounds and one-screen landing pages. Everything loops, so
videos are seamless and live backgrounds never jump.

Export a PNG, an MP4 or WebM, a live `<canvas>` snippet for any web page, or a
whole landing page as one HTML file. No build step, no dependencies.

An agent can do all of it over MCP while you watch it happen in the app.

[Run it](#run-it) · [What it does](#what-it-does) · [Landing pages](#landing-pages) · [Agents](#agents) · [Limits](#limits)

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

**Three tabs.** Avatar (square, with a shape mask), Background (desktop,
mobile, story, social and custom sizes up to 4096px) and Landing.

**24 patterns, 10 dither modes.** Noise, warps, cells, plasma, aurora and more,
plus space scenes (a ringed planet, a spiral galaxy, a planet rising over the
horizon) and your own image, dropped or pasted onto the palette.

**Seamless loops.** Time is a phase angle and every pattern is periodic in it,
so each clip ends where it began. Video is encoded frame by frame with
WebCodecs, so nothing drops.

**Live on the web.** Copy HTML gives a ~24 KB snippet that animates, follows
the pointer, pauses offscreen and respects reduced motion.

**Shareable.** The whole design lives in the URL. A dropped image does not.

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
| `render_image`, `render_video` | PNG preview or file, looping MP4/WebM |
| `export_html` | The live snippet |
| `set_landing`, `get_landing` | Design the landing page: presets, random compositions, hidden and pinned parts |
| `render_landing` | Screenshot it at desktop and phone size (needs Chrome) |
| `export_landing` | One HTML file |

Relative `save_to` paths land in `~/Downloads` (`DITHER_OUT_DIR` overrides it).

## Limits

- Needs WebGL2. Video export needs WebCodecs.
- Agents need an open app tab; the server cannot render on its own.
- `render_landing` needs Chrome or Chromium installed (`DITHER_CHROME` points at another binary).
- Landing pages load fonts from Google Fonts.
