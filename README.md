# dithered

A browser-based dithered art and landing page studio driven from the CLI, MCP, or browser. Design
avatars, backgrounds, and landing pages over one WebGL2 shader, then export PNG images, live HTML
embeds, standalone landing pages, or looping MP4 and WebM clips.

## Install

Requires Node.js 22.12 or later, Git, and [pnpm](https://pnpm.io).

```sh
curl -fsSL https://raw.githubusercontent.com/rhighs/dithered/main/install.sh | sh
```

On Windows, in PowerShell:

```powershell
irm https://raw.githubusercontent.com/rhighs/dithered/main/install.ps1 | iex
```

The installer clones the repository into `~/.local/share/dithered` (`%LOCALAPPDATA%\dithered\app` on
Windows), builds the web app and CLI, and installs the `dithered` command into `~/.local/bin`
(`%LOCALAPPDATA%\Programs\dithered` on Windows, added to your user `PATH`). Re-run the same command
to update.

Installer environment overrides:

| Variable | Effect |
| --- | --- |
| `DITHERED_INSTALL_DIR` | Directory for the `dithered` command |
| `DITHERED_HOME` | Directory for the built checkout |
| `DITHERED_REF` | Git branch or tag to install (default `main`) |
| `DITHERED_NO_MODIFY_PATH=1` | Windows only: leave the user `PATH` unchanged |

From a local checkout instead:

```sh
git clone https://github.com/rhighs/dithered
cd dithered
pnpm install --frozen-lockfile
pnpm run build
pnpm link --global
```

## Quickstart

Start the local server and open the browser studio:

```sh
dithered serve
```

`dithered serve` listens on `http://127.0.0.1:5199`, serves the web app with live `/ws` sync, and
exposes the REST API at `/api/v1` and Streamable HTTP MCP at `http://127.0.0.1:5199/mcp`. State is
saved to `~/.local/state/dithered/state.json` unless overridden with `--state` or
`DITHERED_STATE_FILE`.

Drive the studio from a shell (live against a running server, or headlessly against the local state
file when no server is running):

```sh
dithered design set --mode background --preset paper-folds --params '{"cells":96}'
dithered render image --width 512 --height 512 --out ./art.png
dithered export html --mode background --placement inline --out ./embed.html
```

Changes made through the CLI or MCP push live to connected browser tabs, and browser edits sync
back to the server.

## CLI reference

Run `dithered --help` for full flag syntax. Main command groups:

| Command | Purpose |
| --- | --- |
| `dithered serve`, `open`, `status`, `options`, `mcp` | Serve the studio, inspect status/options, or run stdio MCP |
| `dithered design get`, `set`, `randomize`, `undo` | Read, patch, randomize, and undo avatar or background recipes |
| `dithered media load-image`, `load-logo`, `clear` | Load a local file or HTTP(S) image/logo into the studio |
| `dithered landing get`, `set`, `undo` | Inspect, patch, author sections/variants, and undo landing pages |
| `dithered render image`, `video`, `landing` | Render PNG snapshots or looping MP4/WebM clips |
| `dithered export html`, `landing` | Export self-contained HTML art embeds or complete landing pages |

Output switches to machine-readable JSON automatically when stdout is not a TTY or when `--json` is
passed, and prints plain text on an interactive terminal.

Environment variables:

- `DITHERED_URL`: target server base URL (default `http://127.0.0.1:5199`).
- `DITHERED_STATE_FILE`: path to the local JSON state file.
- `DITHERED_CHROME`: path to a Chrome or Chromium executable for headless PNG captures.

Exit codes:

| Exit | Meaning |
| --- | --- |
| `0` | Success |
| `1` | Local or internal error |
| `2` | Invalid flags, bad usage, or validation error |
| `3` | Server unreachable, network failure, or no connected browser tab |

## MCP setup

Dithered exposes 15 MCP tools matching the CLI surface: `describe_options`, `get_design`,
`set_design`, `randomize`, `load_image`, `load_logo`, `clear_media`, `render_image`, `render_video`,
`export_html`, `get_landing`, `set_landing`, `render_landing`, `export_landing`, and `undo`.

Connect over Streamable HTTP while `dithered serve` is running:

```sh
claude mcp add --transport http dithered http://127.0.0.1:5199/mcp
```

Any other MCP client that supports Streamable HTTP can point at `http://127.0.0.1:5199/mcp`.

Or run over stdio. The stdio runner attaches to `dithered serve` automatically when running, and
operates headlessly on the local state file otherwise:

```sh
claude mcp add --scope user dithered -- dithered mcp
codex mcp add dithered -- dithered mcp
```

If `dithered` is not linked globally, replace `dithered mcp` with
`node /path/to/dithered/dist-node/cli/index.js mcp`.

## Static hosting

`dist/` is a standalone static web app with three studio modes: Avatar, Background, and Landing.
After `pnpm run build`, deploy `dist/` to Cloudflare Pages, Netlify, S3, or nginx.

On a static host, designs, landing pages, and uploaded media stay in browser storage
(`localStorage` and IndexedDB). The browser probes `/__health` once on load and remains offline
quietly when no `dithered serve` backend is available. CLI live sync, the REST API, and MCP require
running `dithered serve` or `dithered mcp` locally. `dithered serve` has no authentication and
binds to `127.0.0.1` by default; do not bind it to a public interface unless you intend to expose
the studio without a login.

## Limits

- Headless PNG captures (`render image`, `render landing`, and palette extraction from imported
  images) require Chrome or Chromium installed locally, or `DITHERED_CHROME` set to the binary path.
- Looping video export (`render video` and `render_video`) encodes via WebCodecs and requires a
  connected browser tab open to `dithered serve`.
- Image URL imports inside the browser require the remote server to allow CORS; CLI and MCP imports
  fetch directly from Node.
- Exported landing pages are single HTML files, except selected Google Fonts load over the network
  when opened.
- State is single-user local JSON; there is no authentication or multi-user conflict resolution.

## Uninstall

Remove the installed launcher, checkout, and local state:

```sh
rm -rf ~/.local/bin/dithered ~/.local/share/dithered ~/.local/state/dithered
```

On Windows, delete `%LOCALAPPDATA%\Programs\dithered`, `%LOCALAPPDATA%\dithered`, and
`%USERPROFILE%\.local\state\dithered` (and remove `%LOCALAPPDATA%\Programs\dithered` from your user
`PATH`).

## Development

```sh
pnpm install --frozen-lockfile
pnpm check
```

See [AGENTS.md](AGENTS.md) for contributor conventions.

## License

Licensed under the [MIT License](LICENSE). Report issues on
[GitHub Issues](https://github.com/rhighs/dithered/issues).
