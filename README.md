<p align="center">
  <img
    alt="The word dithered in large pixels over a purple and blue dithered pattern"
    src="assets/banner.png"
    width="100%"
  >
</p>

<p align="center">
  <b>Dithered avatars and backgrounds, from your browser, your terminal, or your agent.</b><br>
  Change a design in one place and the open studio follows.<br>
  Open source, and it runs on your own machine.
</p>

<p align="center">
  <img
    alt="Four dithered commands run in a terminal, and the open studio changes with each one"
    src="assets/demo.gif"
    width="100%"
  >
</p>

<p align="center">
  <a href="https://github.com/rhighs/dithered/releases/latest"><img
    alt="Latest release"
    src="https://img.shields.io/github/v/release/rhighs/dithered?label=release"
  ></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-blue"></a>
</p>

<p align="center">
  <a href="#install">Install</a> |
  <a href="#agent-setup-prompt">Agent setup</a> |
  <a href="#studio">Studio</a> |
  <a href="#cli">CLI</a> |
  <a href="#mcp">MCP</a> |
  <a href="#rest-api">REST API</a> |
  <a href="#static-hosting">Static hosting</a> |
  <a href="CHANGELOG.md">Changelog</a>
</p>

The demo is a real recording. The banner was made with the same commands, which also work without
the studio open:

```console
$ dithered design set --mode background --params '{"pattern":"folds","cells":96}'
background 1920x1080 (desktop-hd) | folds | seed 42 | 96 cells | bayer8 | #000000 #ffffff

$ dithered render image --width 1200 --height 630 --out art.png
Saved 1200x630 PNG (8.9 KB) to /home/you/art.png
```

- **One design, four ways in.** The studio, CLI, MCP tools, and REST API read and change the same
  design.
- **Repeatable.** The same recipe and seed give the same picture.
- **Yours to export.** PNG, looping MP4 or WebM, or a single HTML file that keeps moving.

If this is useful to you, a star helps other people find it.

## Install

You need Node.js 22.12 or later, Git, and [pnpm](https://pnpm.io).

macOS and Linux:

```sh
curl -fsSL https://raw.githubusercontent.com/rhighs/dithered/main/install.sh | sh
```

Windows (PowerShell):

```powershell
irm https://raw.githubusercontent.com/rhighs/dithered/main/install.ps1 | iex
```

This downloads the source to `~/.local/share/dithered`, builds it, and puts the `dithered` command
in `~/.local/bin`. On Windows the folders are `%LOCALAPPDATA%\dithered\app` and
`%LOCALAPPDATA%\Programs\dithered`, and the second one is added to your user `PATH`.

Then open the studio:

```sh
dithered serve
```

Run the install command again to update.

### Install options

Set these before running the installer:

| Variable | Effect |
| --- | --- |
| `DITHERED_REF` | Git branch or tag to install, for example `v0.2.0` (default `main`) |
| `DITHERED_HOME` | Folder for the built source |
| `DITHERED_INSTALL_DIR` | Folder for the `dithered` command |
| `DITHERED_NO_MODIFY_PATH=1` | Windows only: leave the user `PATH` unchanged |

### From source

```sh
git clone https://github.com/rhighs/dithered
cd dithered
pnpm install --frozen-lockfile
pnpm run build
pnpm link --global
```

## Agent setup prompt

Paste this into any agent with a shell:

```text
Install Dithered and connect it as an MCP server:

1. Check that Node.js 22.12 or later, Git, and pnpm are installed. Ask me before installing any of them.
2. Run `curl -fsSL https://raw.githubusercontent.com/rhighs/dithered/main/install.sh | sh` and make sure `~/.local/bin` is on `PATH`. On Windows run `irm https://raw.githubusercontent.com/rhighs/dithered/main/install.ps1 | iex` in PowerShell.
3. Add a stdio MCP server named `dithered` that runs `dithered mcp` to your own configuration.
4. Run `dithered status` and `dithered options`, then tell me what was set up and whether you need a restart.
5. Tell me to run `dithered serve` if I want to watch the designs change in the browser.
```

## Studio

<p align="center">
  <img
    alt="The studio: patterns on the left, a dithered background, and its controls on the right"
    src="assets/studio.png"
    width="100%"
  >
</p>

The studio has two modes, Avatar and Background. Both offer:

- **Patterns:** 23 procedural patterns, or your own image. A loaded image can also be blended into
  any pattern.
- **Dither and cells:** ordered, noise, halftone, line, and crosshatch dithers over square, round,
  diamond, or ASCII cells.
- **Colour:** named palettes, up to eight colours of your own, or a palette taken from an image.
- **Logo:** a PNG, JPEG, WebP, or SVG placed in the art, with its own size, tone, and halo.
- **Motion:** a looping animation, and a reaction to the pointer in the studio and in HTML exports.

## CLI

| Command | Purpose |
| --- | --- |
| `dithered serve`, `open`, `status` | Start the studio, open it, or check on it |
| `dithered options` | List patterns, dithers, palettes, formats, and every design parameter |
| `dithered design get`, `set`, `randomize`, `undo` | Read and change the design |
| `dithered media load-image`, `load-logo`, `clear` | Load an image or logo from a file or URL |
| `dithered render image`, `video` | Save a PNG or a looping MP4 or WebM |
| `dithered export html` | Save the art as a self-contained HTML file |
| `dithered mcp` | Run the MCP server over stdio |

Run `dithered --help` for every flag. Commands talk to a running `dithered serve` when there is one,
and otherwise work on the saved design directly. Output is plain text in a terminal and JSON when it
is piped or when you pass `--json`.

| Variable | Effect |
| --- | --- |
| `DITHERED_URL` | Server address (default `http://127.0.0.1:5199`) |
| `DITHERED_STATE_FILE` | Saved design (default `~/.local/state/dithered/state.json`) |
| `DITHERED_CHROME` | Chrome or Chromium to use for PNGs without an open studio |

| Exit code | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Local or internal error |
| `2` | Wrong flags or an invalid value |
| `3` | Server not reachable, or no studio tab open for a video |

## MCP

Over stdio, for Claude Code and Codex:

```sh
claude mcp add --scope user dithered -- dithered mcp
codex mcp add dithered -- dithered mcp
```

Or over Streamable HTTP while `dithered serve` is running, for any client that supports it:

```sh
claude mcp add --transport http dithered http://127.0.0.1:5199/mcp
```

There are 11 tools: `describe_options`, `get_design`, `set_design`, `randomize`, `undo`,
`load_image`, `load_logo`, `clear_media`, `render_image`, `render_video`, and `export_html`.

## REST API

`dithered serve` answers at `http://127.0.0.1:5199/api/v1`:

```sh
curl -s http://127.0.0.1:5199/api/v1/design
```

## Static hosting

`pnpm run build` writes the studio to `dist/` as a static site. Put that folder on any static host
and it works on its own, with the design kept in the browser. The CLI, MCP server, and REST API need
`dithered serve` or `dithered mcp` on your machine.

## FAQ

**Do I need an account or an API key?**
No. There is no account, and the server listens on `127.0.0.1` only. It has no login, so do not bind
it to a public address unless you want the studio open to anyone.

**Why does a PNG need Chrome?**
The art is drawn with WebGL2. With a studio tab open the CLI still renders PNGs through a local
Chrome or Chromium, so one has to be installed or named in `DITHERED_CHROME`.

**Why does a video need an open studio?**
Videos are encoded by the browser with WebCodecs. Run `dithered serve` and keep the tab open while
`dithered render video` runs.

**Why does an image URL fail in the studio but work in the CLI?**
A browser can only read images from sites that allow it with CORS. The CLI and MCP server download
the file themselves.

**What happened to the desktop app?**
Version 0.1.0 was a desktop app with slides. Since 0.2.0 Dithered is a local web studio with a CLI
and an MCP server. The old release stays on the
[releases page](https://github.com/rhighs/dithered/releases/tag/v0.1.0).

**How do I uninstall it?**
Remove `~/.local/bin/dithered`, `~/.local/share/dithered`, and `~/.local/state/dithered`. On Windows
remove `%LOCALAPPDATA%\Programs\dithered`, `%LOCALAPPDATA%\dithered`, and
`%USERPROFILE%\.local\state\dithered`, then take the first one out of your user `PATH`.

## Development

```sh
pnpm install --frozen-lockfile
pnpm check
```

The browser tests need Chrome or Chromium and are skipped when none is found. Set `DITHERED_CHROME`
to its path if it is not in a standard location.

I also work on [Superaligned](https://github.com/superaligned-to/superaligned), one memory for the
coding agents you use. It's open source and runs on your own machine.

Contributions are welcome; [AGENTS.md](AGENTS.md) has the conventions. Report problems on
[GitHub Issues](https://github.com/rhighs/dithered/issues). MIT licensed; see [LICENSE](LICENSE).
