export const CLI_HELP = `dithered - Dithered art studio CLI

Environment:
  DITHERED_URL         Server base URL (default http://127.0.0.1:5199)
  DITHERED_STATE_FILE  State JSON path (default ~/.local/state/dithered/state.json)
  DITHERED_CHROME      Chrome or Chromium executable path for headless rendering

Output and exit codes:
  Auto-JSON when stdout is not a TTY or when --json is passed; plain text on TTY.
  0 ok | 1 error | 2 usage or validation | 3 server or network

Server and status:
  dithered serve [--port 5199] [--host 127.0.0.1] [--no-open] [--state <path>]
  dithered open [--url <url>]
  dithered status [--url <url>] [--state <path>]
  dithered options [--url <url>] [--state <path>]
  dithered mcp [--url <url>] [--state <path>]

Design:
  dithered design get
  dithered design set [--mode avatar|background] [--reset]
                      [--params <json>] [--file <path|->]
                      [--format <id>] [--width N] [--height N] [--note <text>]
  dithered design randomize [--mode avatar|background] [--seed N] [--keep k1,k2] [--note <text>]
  dithered design undo [--steps N] [--note <text>]

Media:
  dithered media load-image <path-or-url> [--mode avatar|background]
                            [--extract-palette N] [--fit cover|contain]
                            [--color-map nearest|ramp] [--image-mix 0..1]
                            [--image-blend mix|overlay|multiply|screen|displace] [--note <text>]
                            Keeps the active pattern and blends the image into it.
                            --image-mix 1 with --image-blend mix shows the image alone.
  dithered media load-logo <path-or-url> [--mode avatar|background]
                           [--size N] [--tone N] [--note <text>]
  dithered media clear <image|logo> [--note <text>]

Render and export:
  dithered render image [--mode avatar|background] [--width N] [--height N] [--scale N] --out <file.png>
  dithered render video [--mode avatar|background] [--width N] [--height N]
                        [--format mp4|webm] [--seconds N] [--fps N] [--cycles N] --out <file>
  dithered export html [--mode avatar|background] [--placement page|fill|inline]
                       [--page] [--width N] [--height N] [--out <file.html>]

Global flags:
  --json               Emit machine-readable JSON
  --url <url>          Target a running dithered server
  --state <path>       Use a specific local state file
  -h, --help           Show this help
  -v, --version        Show package version`;
