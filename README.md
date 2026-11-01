# Dither Studio

Pixel-art dithered avatars and backgrounds from one WebGL2 shader: 20 patterns,
10 dither modes, palettes, and exports as PNG or seamlessly looping MP4/WebM.
Styled on the canvas-agent design tokens (`src/tokens.css`).

```sh
bun install
bun run dev        # http://127.0.0.1:5199
```

- **Avatar** tab: square, with a shape mask; export 1:1 (one pixel per cell) up to 2048px.
- **Background** tab: desktop, mobile, reel/story, social and web formats, or a custom size up to 4096px.
- **Video**: frames are encoded one by one with WebCodecs, so length and resolution never drop frames.
  Animation time is a phase angle and every pattern is periodic in it, so each clip loops exactly.
- **Image** pattern: drop, paste or pick an image and it is dithered onto the palette.
  *Nearest colour* snaps each pixel to the closest palette entry (try "From image" to use its own
  colours); *Luminance ramp* maps brightness along the palette like a gradient map.
- **Copy HTML**: any design as a live, dependency-free `<canvas>` + `<script>` snippet (~18 KB) for a
  web page: fixed page background, fill-a-container, or inline. It animates (by time or page scroll),
  follows the pointer, caps DPR at 2, pauses offscreen, and respects `prefers-reduced-motion`.
  Snippets must be inserted as real HTML; frameworks that inject markup as a string won't run the script.
- **Backgrounds** add presets, pointer interaction (lens, push, swirl, spotlight, ripple) and an
  Advanced section: centre, stretch, mirror, grain, dot/diamond pixels with gaps.
- The whole design lives in the URL hash: copy the link to share it (a dropped image is not included).

## MCP

`mcp/server.ts` lets agents drive the app. `.mcp.json` registers it for Claude Code
in this folder; elsewhere, add:

```json
{ "mcpServers": { "dither-studio": { "command": "bun", "args": ["run", "/path/to/dither-studio/mcp/server.ts"] } } }
```

Rendering needs a browser, so the server opens a WebSocket bridge on `127.0.0.1:5200`
and the open app tab connects to it (an **Agent** badge appears in the toolbar).
Keep a tab open while an agent works.

Tools: `describe_options`, `get_design`, `set_design` (with `preset`), `randomize`, `load_image`, `export_html`,
`render_image` (returns a preview and/or saves a PNG), `render_video` (saves MP4/WebM).
Relative `save_to` paths land in `~/Downloads`, or `DITHER_OUT_DIR`.
