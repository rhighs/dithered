<p align="center">
  <img src="docs/media/studio.png" alt="Dithered" width="100%">
</p>

<h1 align="center">Dithered pixel art, decks and landing pages.</h1>

<p align="center"><strong>A design studio your agent can drive.</strong></p>

Dithered turns patterns, palettes and your own images into pixel-art avatars,
backgrounds, responsive landing pages and investor pitch decks. It's a small
local web app. You work on the canvas and your agent works on the same canvas,
live.

[Install](#install) · [Host it](#host-it) · [What it does](#what-it-does) · [Landing pages](#landing-pages) · [Pitch decks](#pitch-decks) · [Agents](#agents) · [Develop](#develop)

> **Are you an AI agent?** Follow the [install prompt](#install), then call
> `describe_options`.

## Install

Dithered runs in your browser from a local server. It needs
[Bun](https://bun.sh) and Chrome for the export captures.

```bash
git clone https://github.com/superaligned-to/dithered
cd dithered
bun install
bun run build
bun link                 # puts the `dithered` command on your PATH
dithered                 # serves http://127.0.0.1:5199 and opens it
```

Without `bun link`, `bun run start` does the same from the clone.

Connect the MCP server from the same clone, using its absolute path:

```bash
claude mcp add --scope user dithered -- bun run /path/to/dithered/mcp/server.ts
codex  mcp add dithered -- bun run /path/to/dithered/mcp/server.ts
```

Anything else: add a stdio server named `dithered` with that command to the
agent's MCP config (Cursor: `~/.cursor/mcp.json`; Claude Desktop:
`~/Library/Application Support/Claude/claude_desktop_config.json`).

The MCP server starts the local app and opens a browser tab on the first tool
call if it isn't already running. Once the tools are there, call
`describe_options` and check `appConnected` is true.

`render_deck`, `render_landing` and PDF export need Chrome installed.

## Host it

`dist/` is plain static files. Put it behind any static host (Cloudflare Pages,
Netlify, S3, nginx) after `bun run build`, or serve it from any machine:

```bash
dithered --host 0.0.0.0 --port 8080 --no-open
```

Designs, uploads and saved variants live in the browser's local storage, so a
hosted copy is stateless and per-browser. The agent bridge is a loopback
WebSocket, so MCP works only when the app is served from the machine running the
MCP server. A hosted copy is for designing, not for agents. There is no login:
keep it off the public internet unless that is what you want.


## What it does

**Avatar, Background, Landing and Deck.** Four tabs on one WebGL2 shader: 24
patterns, 10 dither modes, any palette, and exports up to 4096px.

Start with neutral Studio defaults and abstract patterns such as **Folds** and
**Horizon**; **Galaxy** remains an optional choice. Use simple geometry, supplied
images or custom dimensions for badges, components and loading loops.

**One pointer selector across all four modes.** Choose **None**, **Lens**
(magnification), **Push** (outward displacement), **Swirl** (rotation),
**Spotlight** (local colour reveal) or **Ripple** (waves). Landing and Deck reuse
the background's interaction setting; there is no separate page pointer routing.

**Your logo, in the dither.** Drop a logo and it breaks into the same pixels and
palette as the pattern.

Upload images and logos, or paste an HTTP(S) URL and click **Load**. URL imports
fetch and embed the asset for portable exports rather than keeping a remote
image reference. Browser imports require the remote server to allow CORS;
failed imports show an error and leave the current asset unchanged.

**ASCII, on the same canvas.** Choose ASCII under **Pixels & dither → Cell
style** to render patterns, images or logos as characters. The existing palette,
animation and pointer controls still apply. Grid counts characters across the
short side: use fewer characters for clearer glyphs. Allow at least eight output
pixels per character, more with gaps. Avatar **Glyph** export preserves character
detail up to 4096px; fixed-size PNG/video exports still use the size you choose.

**Loops that loop.** PNG, MP4 and WebM, with clips that end where they began.

**Live on the web.** Copy a ~24 KB snippet that animates and follows the pointer.

Right-click anything. ⌘Z and ⇧⌘Z undo and redo everywhere.

## Landing pages

Choose a hero layout, including **Right**, **Inset** and **Compact**, then add
flat sections: **Text**, **Text + visual**, **Full-width visual**, **Columns**,
**Editorial**, **Split reverse**, **Steps**, **FAQ**, **Gallery** or **Quote**.
Each section can also own custom HTML and CSS, including grid/flex layouts and
multiple images. Shared fonts and colour tokens still apply.

Choose from 41 font families or enter a custom Google Fonts family for the
heading, body and mono roles. Optional ambient marks are geometric and off by
default. Header logos support image uploads and URL imports.

1. Select a section, header, hero, footer or decorative label in the panel.
   Click any preview element, including inline SVG children; use the inspector's
   breadcrumbs or **Select parent** to reach its container.
2. Edit text, HTML, attributes or local styles in the inspector, or apply the
   root's HTML/CSS source. Insert text, links, containers, custom HTML and images
   from URLs or files. Images support descriptive alt text; uploaded SVGs remain
   vectors inside an image, not selectable SVG children unless inlined as HTML.
3. Double-click text for native rich editing with paragraphs, emphasis and links.
   Enter adds a paragraph; ⌘/Ctrl+Enter or blur commits, Escape cancels. Pasted
   text is plain for safety. Delete elements with Delete or the context menu;
   deleting a root's contents leaves it empty.

Move, duplicate or delete flat sections in the panel. Undo and redo cover
authoring changes. The device preview scrolls at its real viewport width and
keeps your place while you edit.

Save reusable **layout** variants to keep the current HTML and change only CSS,
or save a **component** template to insert copies. Library changes do not update
existing copies. Advanced full-HTML layout variants preserve matching
`data-content-key` content slots and reject changes that would lose accepted
copy or media. Inserted copies have independent element, HTML/SVG and disclosure
group identities.

Root HTML is inert: scripts and event handlers do not run. Local CSS stays within
its root; imports and selectors that escape it are rejected. Ordinary sections
contain their layout and painting; page chrome retains its existing positioning.
Local styles can override inherited values without changing shared fonts/tokens
or neighbouring roots.

Pages, uploaded images and saved variants persist locally. Existing hero-only
saves still open as before. Export the complete responsive page as one HTML file;
Google Fonts still load online. Advanced **Page-wide code** is the existing global
escape hatch: it replaces the generated page and its inline editor, outside the
root-scoping guardrails above.

### Landing pages through MCP

Call `get_landing` for section IDs and the page recipe. Call it with
`{"section":"page:hero"}` for just that root's canonical
`{section:{id,html,css,revision,generated}}`, including `data-node-id` identities.
The six virtual roots are `page:header`, `page:hero`, `page:footer`,
`page:wordmark`, `page:corner1` and `page:corner2`; the last three are optional
decorative rows.

Use `set_landing.sections` for `add`, `edit`, `move`, `duplicate`, `remove`,
`compose`, `element`, `apply-variant` and `insert-variant`. Composition, element
and variant operations also target virtual roots. For example, after reading the
hero, replace a discovered node's text:

```json
{
  "sections": [
    {
      "op": "element",
      "id": "page:hero",
      "node": "<data-node-id from get_landing>",
      "change": {"kind": "text", "value": "Your new heading"}
    }
  ],
  "note": "Update only the hero heading"
}
```

`node: "root"` targets a root's contents. `compose` sets its HTML/CSS; once owned,
that source, even empty HTML, is canonical rather than the old generated copy
fields. Use `variants` save/remove operations for the reusable library. Page
patches, variant changes and section operations commit atomically in that order;
unknown IDs or invalid edits fail without a partial update. Local asset paths
are embedded by MCP. Use page-level `patch` deliberately for shared fonts/tokens
and generated page settings, not to overwrite an owned root.

`render_landing` captures the full page by default when sections exist, accepts
`section` for a close-up, and `full_page: false` for the opening viewport. Inspect
desktop and mobile before `export_landing`.

## Pitch decks

Slides at 1920×1080 over your background art, with four templates built from
YC, Sequoia, CRV and Point Nine guidance. Slide kinds include **Photo**,
**Process** and **Divider**, alongside the existing pitch layouts. Shared font
choices include custom families; image and header-logo slots accept uploads and
URL imports.

Slides are a canvas:

| | |
| --- | --- |
| Type anywhere | Double-click, or the T tool |
| Add anything | Drop or paste images, video, links, files |
| Draw | Pen, rectangle, ellipse, line, arrow (P, R, O, L, A) |
| Crop | Double-click an image, drag to reframe, scroll to zoom |
| Resize | Drag the corner, portraits too |
| Delete, replace, reorder | Right-click, or Delete |

**Present** fullscreen with notes. **PDF** with selectable text. **Deck HTML**
as one file. A **`.dithered` file** carries a deck, its art and its media to
another machine.

## Agents

The MCP server runs from the clone, starts the local app if it's closed, and
opens a browser tab. An agent changes what you see as it works, and sees what
you changed.

| Tool | What it does |
| --- | --- |
| `describe_options` | Everything available, and whether the app is connected |
| `get_design`, `set_design`, `randomize` | Read and change the art |
| `load_image`, `load_logo`, `clear_media` | Bring in an image or a logo |
| `render_image`, `render_video`, `export_html` | Export |
| `get_landing`, `set_landing`, `render_landing`, `export_landing` | Read/edit page roots, elements and reusable variants; inspect desktop/mobile; export HTML |
| `get_deck`, `set_deck` | Read and change the deck: slides, text, media, drawings, crops |
| `layout_deck` | Measured position of everything on a slide |
| `render_deck`, `present_deck`, `export_deck` | See, present and export |
| `undo` | Step back through the design, landing page or deck |

`load_image` and `load_logo` accept a local file path or an HTTP(S) URL in their
`path` argument. URL fetching is explicit and runs in the MCP server, outside
browser CORS restrictions; the imported bytes are sent to the app.

Try: *"Rebuild our pitch deck from this PDF, in our brand."*

## Develop

```bash
bun install
bun run dev            # Vite dev server at 127.0.0.1:5199
bun test               # section identity, isolation, ordering and migration checks
bun run build          # app, MCP and script type checks, then production build
bun run check          # the gate: build and tests
bun run start          # serve the built app at 127.0.0.1:5199
bun run mcp            # the MCP server, for agents
```

Pushing to `main` runs `bun run check` in `.github/workflows/ci.yml`.
