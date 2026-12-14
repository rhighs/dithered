export const CLI_HELP = `dithered - Dithered art and landing studio CLI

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
  dithered design set [--mode avatar|background] [--preset <id>] [--reset]
                      [--params <json>] [--file <path|->]
                      [--format <id>] [--width N] [--height N] [--note <text>]
  dithered design randomize [--mode avatar|background] [--seed N] [--keep k1,k2] [--note <text>]
  dithered design undo [--steps N] [--note <text>]

Media:
  dithered media load-image <path-or-url> [--mode avatar|background]
                            [--extract-palette N] [--fit cover|contain]
                            [--color-map nearest|ramp] [--note <text>]
  dithered media load-logo <path-or-url> [--mode avatar|background]
                           [--size N] [--tone N] [--note <text>]
  dithered media clear <image|logo> [--note <text>]

Landing:
  dithered landing get [--section <id>] [--include-html]
  dithered landing set [--preset <id>] [--reset] [--randomize N]
                       [--tokens-from-palette] [--file <path|->] [--note <text>]
  dithered landing undo [--steps N] [--note <text>]

Render and export:
  dithered render image [--mode avatar|background] [--width N] [--height N] [--scale N] --out <file.png>
  dithered render video [--mode avatar|background] [--width N] [--height N]
                        [--format mp4|webm] [--seconds N] [--fps N] [--cycles N] --out <file>
  dithered render landing [--device desktop|laptop|mobile] [--width N] [--height N]
                          [--scale N] [--section <id>] [--full-page|--viewport] --out <file.png>
  dithered export html [--mode avatar|background] [--placement page|fill|inline]
                       [--page] [--width N] [--height N] [--out <file.html>]
  dithered export landing [--out <file.html>]

Global flags:
  --json               Emit machine-readable JSON
  --url <url>          Target a running dithered server
  --state <path>       Use a specific local state file
  -h, --help           Show this help
  -v, --version        Show package version`;
