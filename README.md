<p align="center">
  <img src="docs/media/studio.png" alt="Dithered" width="100%">
</p>

<h1 align="center">Dithered pixel art, decks and landing pages.</h1>

<p align="center"><strong>A design studio your agent can drive.</strong></p>

Dithered turns patterns, palettes and your own images into pixel-art avatars,
backgrounds, one-screen landing pages and investor pitch decks. It's a small
native app. You work on the canvas and your agent works on the same canvas,
live.

[Install](#install) · [What it does](#what-it-does) · [Pitch decks](#pitch-decks) · [Agents](#agents) · [Develop](#develop)

> **Are you an AI agent?** Follow the [install prompt](#install), then call
> `describe_options`.

## Install

Paste this into Claude Code, Codex, Cursor or any agent with a shell:

```text
Install the Dithered desktop app and connect it to this agent.

1. Download the DMG for this Mac from the latest release of
   superaligned-to/dithered, with the GitHub CLI:
     arch=$([ "$(uname -m)" = arm64 ] && echo aarch64 || echo x64)
     gh release download --repo superaligned-to/dithered --pattern "*_${arch}.dmg" --dir /tmp/dithered --clobber
2. Install it:
     hdiutil attach /tmp/dithered/*.dmg -nobrowse -mountpoint /tmp/dithered/mnt
     rm -rf /Applications/Dithered.app
     cp -R /tmp/dithered/mnt/Dithered.app /Applications/
     hdiutil detach /tmp/dithered/mnt
     xattr -dr com.apple.quarantine /Applications/Dithered.app
3. Connect the MCP server, which ships inside the app, at
   /Applications/Dithered.app/Contents/MacOS/dithered-mcp
     Claude Code:    claude mcp add --scope user dithered -- /Applications/Dithered.app/Contents/MacOS/dithered-mcp
     Codex:          codex mcp add dithered -- /Applications/Dithered.app/Contents/MacOS/dithered-mcp
     Anything else:  add a stdio server named "dithered" with that command to the
                     agent's MCP config (Cursor: ~/.cursor/mcp.json; Claude Desktop:
                     ~/Library/Application Support/Claude/claude_desktop_config.json)
4. Open the app with `open -a Dithered`.
5. Tell me to restart this agent if it needs that to load the new server. Once the
   tools are there, call describe_options and check appConnected is true.
```

Or by hand: download the DMG from
[Releases](https://github.com/superaligned-to/dithered/releases), drag Dithered
to Applications, and right-click › Open the first time. The agent connection is
the `claude mcp add` line above.

The app is not notarized yet, which is why step 2 clears the quarantine flag.
`render_deck`, `render_landing` and PDF export need Chrome installed.

## What it does

**Avatar, Background, Landing and Deck.** Four tabs on one WebGL2 shader: 24
patterns, 10 dither modes, any palette, and exports up to 4096px.

**Your logo, in the dither.** Drop a logo and it breaks into the same pixels and
palette as the pattern.

**Loops that loop.** PNG, MP4 and WebM, with clips that end where they began.

**Live on the web.** Copy a ~24 KB snippet that animates and follows the pointer.

Right-click anything. ⌘Z and ⇧⌘Z undo and redo everywhere.

## Pitch decks

Slides at 1920×1080 over your background art, with four templates built from
YC, Sequoia, CRV and Point Nine guidance, and twelve slide kinds.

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

The MCP server ships in the app, and opens it if it's closed. An agent changes
what you see as it works, and sees what you changed.

| Tool | What it does |
| --- | --- |
| `describe_options` | Everything available, and whether the app is connected |
| `get_design`, `set_design`, `randomize` | Read and change the art |
| `load_image`, `load_logo`, `clear_media` | Bring in an image or a logo |
| `render_image`, `render_video`, `export_html` | Export |
| `get_landing`, `set_landing`, `render_landing`, `export_landing` | Landing pages |
| `get_deck`, `set_deck` | Read and change the deck: slides, text, media, drawings, crops |
| `layout_deck` | Measured position of everything on a slide |
| `render_deck`, `present_deck`, `export_deck` | See, present and export |
| `undo` | Step back through the design or the deck |

Try: *"Rebuild our pitch deck from this PDF, in our brand."*

## Develop

```bash
bun install
bun run dev            # the studio in a browser, at 127.0.0.1:5199
bun run desktop        # the desktop app
bun run desktop:build  # installers in src-tauri/target/release/bundle
```

The desktop app needs [Rust](https://rustup.rs). Pushing a `v*` tag builds every
platform into a GitHub release; `.github/workflows/release.yml` lists the
signing secrets.
