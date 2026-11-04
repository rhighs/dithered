/* The desktop app's native side, as the studio sees it. In a browser `desktop`
   is false and none of this loads: the page keeps using anchors, window.open
   and the Clipboard API. */

export const desktop = "__TAURI_INTERNALS__" in window;

async function invoke<T>(command: string, args?: Record<string, unknown> | Uint8Array, headers?: Record<string, string>): Promise<T> {
  const { invoke: call } = await import("@tauri-apps/api/core");
  return call<T>(command, args as never, headers ? { headers } : undefined);
}

// Headers are ASCII; the names here are for a dialog to start from.
const ascii = (s: string): string => s.replace(/[^\x20-\x7e]/g, "-");
const bytes = async (b: Blob): Promise<Uint8Array> => new Uint8Array(await b.arrayBuffer());
const encoded = (text: string): Uint8Array => new TextEncoder().encode(text);

/** Save through the native dialog. False if the person cancelled. */
export async function saveFile(blob: Blob, name: string): Promise<boolean> {
  return (await invoke<string | null>("save_file", await bytes(blob), { "x-name": ascii(name) })) !== null;
}

/** A deck file from the native dialog; null if the person cancelled. */
export async function pickDeckFile(): Promise<string | null> {
  const data = await invoke<ArrayBuffer>("open_deck_file");
  return data.byteLength ? new TextDecoder().decode(data) : null;
}

/** A page in the default browser: it prints and previews as a browser should. */
export function openInBrowser(html: string, name: string, fragment = ""): Promise<void> {
  // A file URL can lose its fragment on the way to the browser, so the page sets its own.
  const page = fragment ? html.replace("</head>", `<script>location.hash=${JSON.stringify(fragment)}</script></head>`) : html;
  return invoke("open_in_browser", encoded(page), { "x-name": ascii(name) });
}

export function present(html: string, slide: number): Promise<void> {
  return invoke("present", encoded(html), { "x-slide": String(slide) });
}

export function copyText(text: string): Promise<void> {
  return desktop ? invoke("copy_text", { text }) : navigator.clipboard.writeText(text);
}

export async function copyPng(blob: Blob): Promise<void> {
  if (desktop) return invoke("copy_png", await bytes(blob));
  return navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
}

/** Items picked in the menu bar. Returns the way to stop listening. */
export function onMenu(f: (id: string) => void): () => void {
  if (!desktop) return () => {};
  let stop: (() => void) | undefined;
  let gone = false;
  void import("@tauri-apps/api/event").then(({ listen }) =>
    listen<string>("menu", (e) => f(e.payload)).then((off) => {
      if (gone) off();
      else stop = off;
    }),
  );
  return () => {
    gone = true;
    stop?.();
  };
}
