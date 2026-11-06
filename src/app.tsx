import { type ReactElement, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AgentView } from "./agentview.tsx";
import { type Activity, type BridgeStatus, type Job, blobToBase64, useBridge } from "./bridge.ts";
import { Ic, type IconName, Segmented } from "./controls.tsx";
import { VIDEO_DEFAULTS, type VideoOptions, download, fileName, renderPng, renderVideo } from "./export.ts";
import { type LoadedImage, base64ToBlob, firstImage, imageDataUrl, imageSourceFromFile, loadImage, logoFromImage, paletteFromImage } from "./image.ts";
import { fetchImageSource } from "./media.ts";
import {
  AdvancedPanel,
  AspectGlyph,
  EmbedPanel,
  FormatPanel,
  ImagePanel,
  LogoPanel,
  InteractionPanel,
  ParamsPanel,
  PresetsPanel,
  VideoPanel,
} from "./panels.tsx";
import {
  BACKGROUND_DEFAULTS,
  DEFAULTS,
  DEFAULT_DESIGN,
  DITHERS,
  type Design,
  type DitherId,
  FORMATS,
  IMAGE_NEUTRAL,
  type InteractionId,
  LOGO_KEYS,
  type Mode,
  PATTERNS,
  type Params,
  type PatternId,
  decode,
  encode,
  formatOf,
  randomize,
  rng,
  sanitize,
} from "./params.ts";
import type { DeckResult, DesignResult, HtmlResult, LandingResult, LandingRootResult, Request, Result } from "./protocol.ts";
import type { ElementChange, ElementInfo } from "./composition.ts";
import { type Placement, buildEmbed, buildPage } from "./embed.ts";
import {
  LANDING_DEFAULTS,
  LANDING_PRESETS,
  type Landing,
  type LandingPatch,
  type LandingPreset,
  type SectionOperation,
  type VariantOperation,
  applySectionOperation,
  applyVariantOperation,
  getEditableRoot,
  inspectEditableElement,
  applyEdit,
  applyLandingPreset,
  buildLanding,
  isEditorMessage,
  randomLanding,
  patchLanding,
  tokensFromPalette,
} from "./landing.ts";
import { LandingPanel } from "./landingpanel.tsx";
import {
  DECK_DEFAULTS,
  DECK_H,
  DECK_TEMPLATES,
  DECK_THEMES,
  DECK_W,
  type Deck,
  type DeckArt,
  type DeckMode,
  type DeckPatch,
  type DeckTemplate,
  type DeckTheme,
  KIND_IDS,
  type Slide,
  type SlideKind,
  kindOf,
  type SlidePatch,
  applyDeckEdit,
  applyDeckTemplate,
  applyDeckTheme,
  buildDeck,
  cleanSlide,
  addExtras,
  applyDeckOp,
  type DeckOp,
  type Extra,
  isDeckEdit,
  isDeckKey,
  isDeckOp,
  cleanExtra,
  setImageAt,
  mapDeckText,
  embedUrl,
  patchDeck,
  patchSlide,
  randomDeck,
  starterSlide,
  stillCount,
} from "./deck.ts";
import { ContextMenu, type MenuAt, type MenuItem } from "./contextmenu.tsx";
import { DeckPanel } from "./deckpanel.tsx";
import { copyPng as clipboardPng, copyText, desktop, onMenu, openInBrowser, pickDeckFile, present } from "./desktop.ts";
import { getItem, setItem } from "./store.ts";
import { DeckFrame, Filmstrip } from "./deckpreview.tsx";
import { DEVICES, type DeviceId, LandingFrame } from "./landingpreview.tsx";
import { PRESETS, applyPreset } from "./presets.ts";
import { NO_POINTER, Renderer, phaseAt, pointerIn, setLogoImage, setSourceImage } from "./shader.ts";
import { Thumb, fit } from "./thumb.tsx";
import { type ThemePreference, useTheme } from "./theme.ts";

/* Exports get a WebGL context of their own. A video encode awaits between
   frames, and a thumbnail drawn in that gap must not resize the canvas under
   the encoder. */

let exporter: Renderer | null = null;
const exportRenderer = (): Renderer => {
  exporter ??= new Renderer(document.createElement("canvas"));
  return exporter;
};

// One export at a time, whether a click or an agent asked for it.
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

const AVATAR_SIZES = ["native", "256", "512", "1024", "2048"] as const;
type AvatarSize = (typeof AVATAR_SIZES)[number];

const VARIATIONS = 8;

function initial(): Design {
  // A link wins; a plain visit picks up where the last one left off, so a deck comes back over its own art.
  return (location.hash.length > 1 && decode(location.hash)) || decode(localStorage.getItem(DESIGN_KEY) ?? "") || DEFAULT_DESIGN;
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));
}

const LANDING_KEY = "dither.landing";

function savedLanding(): Landing {
  try {
    const raw = localStorage.getItem(LANDING_KEY);
    if (raw) return patchLanding(LANDING_DEFAULTS, JSON.parse(raw));
  } catch {
    // A broken save falls back to the defaults.
  }
  return LANDING_DEFAULTS;
}

const DECK_KEY = "dither.deck";
const DESIGN_KEY = "dither.design";
const LOGO_KEY = "dither.logo";

function savedDeck(): Deck {
  try {
    const raw = localStorage.getItem(DECK_KEY);
    if (raw) return patchDeck(DECK_DEFAULTS, JSON.parse(raw));
  } catch {
    // A broken save falls back to the defaults.
  }
  return DECK_DEFAULTS;
}

/** A slug for file names: "Orbital Labs" → "orbital-labs". */
const slug = (s: string, fallback: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || fallback;

/** Native ASCII keeps bitmap detail rather than collapsing each glyph to one pixel. */
const nativeAvatarSide = (p: Params): number => p.cellStyle === "ascii" ? Math.min(4096, Math.ceil(p.cells * 8 / (1 - p.cellGap))) : p.cells;

const blobUrl = async (blob: Blob): Promise<string> => `data:${blob.type};base64,${await blobToBase64(blob)}`;

function shareUrl(design: Design): string {
  return `${location.origin}${location.pathname}#${encode(design)}`;
}

export function App(): ReactElement {
  const theme = useTheme();
  const [design, setDesign] = useState<Design>(initial);
  const [history, setHistory] = useState<Design[]>([]);
  const [avatarSize, setAvatarSize] = useState<AvatarSize>("1024");
  const [video, setVideo] = useState<VideoOptions>(VIDEO_DEFAULTS);
  const [progress, setProgress] = useState<number | null>(null);
  const [variationSeed, setVariationSeed] = useState(1);
  const [toast, setToast] = useState<string | null>(null);
  const [menu, setMenu] = useState<MenuAt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [box, setBox] = useState({ width: 640, height: 480 });
  const [image, setImage] = useState<LoadedImage | null>(null);
  // Bumped on every image change: the image lives outside React state the renderers read.
  const [imageVersion, setImageVersion] = useState(0);
  const [dragging, setDragging] = useState(false);
  const picker = useRef<HTMLInputElement>(null);
  // A logo dithered into the design, kept across visits.
  const [logo, setLogo] = useState<LoadedImage | null>(null);
  const logoPicker = useRef<HTMLInputElement>(null);
  const logoZone = useRef<HTMLDivElement>(null);
  const [placement, setPlacement] = useState<Record<Mode, Placement>>({ avatar: "inline", background: "page" });
  // Pointer over the preview: target (t*) and eased position, in frame units.
  const pointer = useRef({ x: 0, y: 0, on: 0, tx: 0, ty: 0, ton: 0 });
  // Wheel travel over the preview, standing in for page scroll when motion is scroll-driven.
  const scrub = useRef(0);
  const dirty = useRef(true);
  const wakeStage = useRef<() => void>(() => {});
  const [focus, setFocus] = useState(false);
  // The third tab: a landing page over the background design.
  const [landingOn, setLandingOn] = useState(false);
  const [landing, setLanding] = useState<Landing>(savedLanding);
  const [landingHtml, setLandingHtml] = useState("");
  const [device, setDevice] = useState<DeviceId>("desktop");
  const latestLanding = useRef(landing);
  latestLanding.current = landing;
  const [selectedSection, setSelectedSection] = useState<string | null>(null);
  const [selectedElement, setSelectedElement] = useState<{ id: string; node: string; revision: string; info: ElementInfo } | null>(null);
  const [landingHistory, setLandingHistory] = useState<Landing[]>([]);
  const [landingFuture, setLandingFuture] = useState<Landing[]>([]);
  const landingHistoryRef = useRef(landingHistory);
  const landingFutureRef = useRef(landingFuture);
  const lastLandingEdit = useRef(0);
  const landingTouched = useRef(false);
  const [landingLoaded, setLandingLoaded] = useState(false);
  useEffect(() => {
    let live = true;
    void getItem<unknown>(LANDING_KEY).then((raw) => {
      if (live && !landingTouched.current && raw && typeof raw === "object") {
        const restored = patchLanding(LANDING_DEFAULTS, raw as LandingPatch);
        latestLanding.current = restored;
        setLanding(restored);
      }
    }).catch(() => {}).finally(() => {
      if (live) setLandingLoaded(true);
    });
    return () => { live = false; };
  }, []);
  useEffect(() => {
    if (selectedSection && !selectedSection.startsWith("page:") && !landing.sections.some((s) => s.id === selectedSection)) {
      setSelectedSection(null);
      setSelectedElement(null);
    }
  }, [landing.sections, selectedSection]);
  useEffect(() => {
    if (!selectedElement) return;
    try {
      const root = getEditableRoot(landing, selectedElement.id);
      if (root.revision === selectedElement.revision) return;
      const info = inspectEditableElement(landing, root.id, selectedElement.node);
      setSelectedElement(info ? { id: root.id, node: selectedElement.node, revision: root.revision, info } : null);
    } catch {
      setSelectedElement(null);
    }
  }, [landing, selectedElement]);
  // The fourth tab: a pitch deck over the background design.
  const [deckOn, setDeckOn] = useState(false);
  const [deck, setDeck] = useState<Deck>(savedDeck);
  // The saved deck comes back from IndexedDB a beat after start; nothing is saved over it until then.
  const deckLoaded = useRef(false);
  useEffect(() => {
    getItem<unknown>(DECK_KEY)
      .then((raw) => {
        if (raw && typeof raw === "object") {
          const dk = patchDeck(DECK_DEFAULTS, raw as DeckPatch);
          latestDeck.current = dk;
          setDeck(dk);
        }
      })
      .catch(() => {})
      .finally(() => {
        deckLoaded.current = true;
      });
  }, []);
  const [deckHistory, setDeckHistory] = useState<Deck[]>([]);
  const [slideAt, setSlideAt] = useState(0);
  const [deckHtml, setDeckHtml] = useState("");
  const [thumbs, setThumbs] = useState<string[]>([]);
  const latestDeck = useRef(deck);
  latestDeck.current = deck;
  const latestSlide = useRef(slideAt);
  latestSlide.current = slideAt;
  // Watching the agent: its canvas alone, full window, read-only.
  const [watching, setWatching] = useState(false);
  const stopWatching = useCallback(() => setWatching(false), []);
  // What the quick toggles restore when switched back on.
  const lastInteract = useRef<Record<Mode, InteractionId>>({ avatar: "lens", background: "lens" });
  const lastDither = useRef<Record<Mode, DitherId>>({ avatar: "bayer4", background: "bayer8" });
  const stage = useRef<HTMLCanvasElement>(null);
  const area = useRef<HTMLDivElement>(null);
  const renderer = useRef<Renderer | null>(null);
  const artTime = useRef(0);
  const interactionTime = useRef(0);
  const abort = useRef<AbortController | null>(null);

  const mode = design.mode;
  const params = design[mode];

  // The bridge answers between renders, so it reads and writes through a ref
  // that is always the newest design, not the one from the last render.
  const latest = useRef(design);
  latest.current = design;
  const imageRequest = useRef(0);
  const logoRequest = useRef(0);
  const assetMounted = useRef(true);
  const assetTarget = useRef("");
  assetTarget.current = `${mode}:${landingOn}:${deckOn}`;
  useEffect(() => {
    assetMounted.current = true;
    return () => {
      assetMounted.current = false;
      imageRequest.current++;
      logoRequest.current++;
    };
  }, []);

  /** Replace the whole design, remembering the old one for undo. */
  // Redo: what undo stepped back from. Any new change clears it.
  const [future, setFuture] = useState<Design[]>([]);
  // A slider drag or a burst of typing is one undo step, not one per tick.
  const lastSet = useRef(0);
  const commit = useCallback((next: Design) => {
    const prev = latest.current;
    latest.current = next;
    setHistory((h) => [...h.slice(-49), prev]);
    setFuture([]);
    lastSet.current = 0;
    setDesign(next);
  }, []);

  const set = useCallback(<K extends keyof Params>(key: K, value: Params[K]) => {
    const prev = latest.current;
    const now = performance.now();
    if (now - lastSet.current > 700) {
      setHistory((h) => [...h.slice(-49), prev]);
      setFuture([]);
    }
    lastSet.current = now;
    const next = { ...prev, [prev.mode]: { ...prev[prev.mode], [key]: value } };
    latest.current = next;
    setDesign(next);
  }, []);

  const setMode = useCallback((next: Mode) => setDesign((d) => ({ ...d, mode: next })), []);

  // The bridge reads history when a request lands, not when its handler was made.
  const historyRef = useRef(history);
  historyRef.current = history;
  const undo = useCallback(() => {
    const prev = history.at(-1);
    if (!prev) return;
    setFuture((f) => [...f.slice(-49), latest.current]);
    latest.current = prev;
    lastSet.current = 0;
    setDesign(prev);
    setHistory((h) => h.slice(0, -1));
  }, [history]);
  const redo = useCallback(() => {
    const next = future.at(-1);
    if (!next) return;
    setHistory((h) => [...h.slice(-49), latest.current]);
    latest.current = next;
    lastSet.current = 0;
    setDesign(next);
    setFuture((f) => f.slice(0, -1));
  }, [future]);

  const shuffle = useCallback(() => {
    const d = latest.current;
    const p = d[d.mode];
    // With an image in play, randomize restyles it rather than replacing it.
    const keep: Partial<Params> = {
      ...(p.pattern === "image" ? { pattern: "image", fit: p.fit } : {}),
      // The logo stays where it was put; only the art around it changes.
      ...Object.fromEntries(LOGO_KEYS.map((k) => [k, p[k]])),
    };
    commit({ ...d, [d.mode]: randomize(Math.floor(Math.random() * 2 ** 31), keep, d.mode) });
    setVariationSeed((s) => s + 1);
  }, [commit]);

  /**
   * Make `blob` the source image and switch the tab to it. The palette stays
   * unless `extract` asks for one taken from the image.
   */
  const acceptImage = useCallback(
    async (blob: Blob, name: string, opts: { mode?: Mode; extract?: number; patch?: Partial<Params>; request?: number; isCurrent?: () => boolean } = {}): Promise<Design> => {
      const m = opts.mode ?? latest.current.mode;
      const target = latest.current[m];
      const request = opts.request ?? ++imageRequest.current;
      const loaded = await loadImage(blob, name);
      if (!assetMounted.current || request !== imageRequest.current || latest.current[m] !== target || opts.isCurrent?.() === false) {
        loaded.bitmap.close();
        throw new Error("The image target changed while loading. Load it again for the current selection.");
      }
      setImage(loaded);
      const d = latest.current;
      const palette = opts.extract ? paletteFromImage(loaded.bitmap, opts.extract) : [];
      const next: Design = {
        ...d,
        mode: opts.mode ?? d.mode,
        [m]: { ...d[m], ...IMAGE_NEUTRAL, ...(palette.length >= 2 ? { palette } : {}), ...opts.patch },
      };
      commit(next);
      return next;
    },
    [commit],
  );

  const clearImage = useCallback(() => {
    imageRequest.current++;
    setImage(null);
  }, []);

  const importImage = useCallback(async (source: string): Promise<void> => {
    const d = latest.current;
    const m = d.mode;
    const target = d[m];
    const context = assetTarget.current;
    const request = ++imageRequest.current;
    const isCurrent = (): boolean => latest.current.mode === m && latest.current[m] === target && assetTarget.current === context;
    const { blob, name } = await fetchImageSource(source);
    if (!assetMounted.current || request !== imageRequest.current || !isCurrent()) throw new Error("The image target changed while loading. Load it again for the current selection.");
    await acceptImage(blob, name, { request, isCurrent });
  }, [acceptImage]);

  /** The logo for an embed, when the design shows it. */
  const logoUrl = useCallback(async (p: Params): Promise<string | null> => (p.logo && logo ? imageDataUrl(logo.bitmap, 512) : null), [logo]);

  /** Make `blob` the logo, and show it on the tab in hand. */
  const acceptLogo = useCallback(
    async (blob: Blob, name: string, opts: { mode?: Mode; request?: number; isCurrent?: () => boolean } = {}): Promise<void> => {
      const m = opts.mode ?? latest.current.mode;
      const target = latest.current[m];
      const request = opts.request ?? ++logoRequest.current;
      const loaded = await logoFromImage(await loadImage(blob, name));
      if (!assetMounted.current || request !== logoRequest.current || latest.current[m] !== target || opts.isCurrent?.() === false) {
        loaded.bitmap.close();
        throw new Error("The logo target changed while loading. Load it again for the current selection.");
      }
      // Straight to the renderers too, so a render asked for right after has it.
      setLogoImage(loaded.bitmap);
      setLogo(loaded);
      const d = latest.current;
      commit({ ...d, [m]: { ...d[m], logo: true } });
      try {
        const url = await imageDataUrl(loaded.bitmap, 512);
        if (request === logoRequest.current) localStorage.setItem(LOGO_KEY, JSON.stringify({ name, url }));
      } catch {
        // Too big to keep; it still works for this visit.
      }
    },
    [commit],
  );
  const clearLogo = useCallback(() => {
    logoRequest.current++;
    setLogo(null);
    localStorage.removeItem(LOGO_KEY);
  }, []);
  const importLogo = useCallback(async (source: string): Promise<void> => {
    const d = latest.current;
    const m = d.mode;
    const target = d[m];
    const context = assetTarget.current;
    const request = ++logoRequest.current;
    const isCurrent = (): boolean => latest.current.mode === m && latest.current[m] === target && assetTarget.current === context;
    const { blob, name } = await fetchImageSource(source, 20 * 1024 * 1024);
    if (!assetMounted.current || request !== logoRequest.current || !isCurrent()) throw new Error("The logo target changed while loading. Load it again for the current selection.");
    await acceptLogo(blob, name, { request, isCurrent });
  }, [acceptLogo]);
  // The saved logo, back on load.
  useEffect(() => {
    const request = logoRequest.current;
    let raw: { name?: unknown; url?: unknown } | null = null;
    try {
      raw = JSON.parse(localStorage.getItem(LOGO_KEY) ?? "null");
    } catch {}
    if (!raw || typeof raw.url !== "string") return;
    const name = typeof raw.name === "string" ? raw.name : "logo";
    void fetch(raw.url)
      .then((r) => r.blob())
      .then((b) => loadImage(b, name))
      .then((loaded) => {
        if (assetMounted.current && request === logoRequest.current) setLogo(loaded);
        else loaded.bitmap.close();
      }, () => {
        if (request === logoRequest.current) localStorage.removeItem(LOGO_KEY);
      });
  }, []);
  // Into the renderers from an effect, like the image, so hot reloads refill it.
  const shownLogo = useRef<LoadedImage | null>(null);
  useEffect(() => {
    setLogoImage(logo?.bitmap ?? null);
    setImageVersion((v) => v + 1);
    if (shownLogo.current && shownLogo.current !== logo) shownLogo.current.bitmap.close();
    shownLogo.current = logo;
  }, [logo]);

  // Hand the image to the renderers from an effect, not where it is set: hot
  // reloading shader.ts empties its module state, and this re-runs on every
  // refresh to fill it again. The bump then redraws the stage and thumbnails.
  const shownImage = useRef<LoadedImage | null>(null);
  useEffect(() => {
    setSourceImage(image?.bitmap ?? null);
    setImageVersion((v) => v + 1);
    if (shownImage.current && shownImage.current !== image) shownImage.current.bitmap.close();
    shownImage.current = image;
  }, [image]);

  const pick = useCallback(() => picker.current?.click(), []);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((t) => (t === message ? null : t)), 2200);
  }, []);

  /** The pixel size an export of `d` comes out at. */
  const outputSize = useCallback(
    (d: Design): { width: number; height: number } => {
      if (d.mode === "background") return { width: d.format.width, height: d.format.height };
      const side = avatarSize === "native" ? nativeAvatarSide(d.avatar) : Number(avatarSize);
      return { width: side, height: side };
    },
    [avatarSize],
  );

  // How much room the stage has; the preview is fitted inside it.
  useLayoutEffect(() => {
    const el = area.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => {
      if (!entry) return;
      setBox({ width: entry.contentRect.width, height: entry.contentRect.height });
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const out = outputSize(design);
  const square = Math.max(64, Math.min(480, box.width, box.height));
  const view =
    mode === "avatar" ? { width: square, height: square } : fit(out.width, out.height, Math.max(64, Math.min(box.width, 960)), Math.max(64, Math.min(box.height, 640)));

  // Art and interaction clocks are separate: paused art can still ripple.
  // An idle, hidden, unfocused or offscreen stage does not keep a frame loop alive.
  useEffect(() => {
    const canvas = stage.current;
    if (!canvas || landingOn || deckOn) return;
    try {
      renderer.current ??= new Renderer(canvas);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return;
    }
    const r = renderer.current;
    const w = Math.round(view.width * devicePixelRatio);
    const h = Math.round(view.height * devicePixelRatio);
    const interactive = params.interact !== "none";
    const clocked = params.animate && params.drive === "time";
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let visible = true;
    let frame = 0;
    let last = performance.now();
    dirty.current = true;
    const active = (): boolean => visible && !document.hidden && document.hasFocus();
    const schedule = (): void => {
      if (frame || !active()) return;
      last = performance.now();
      frame = requestAnimationFrame(tick);
    };
    const tick = (now: number): void => {
      frame = 0;
      if (!active()) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const pt = pointer.current;
      const ease = 1 - params.interactEase ** (dt * 60);
      if (interactive && Math.abs(pt.tx - pt.x) + Math.abs(pt.ty - pt.y) + Math.abs(pt.ton - pt.on) > 1e-4) {
        pt.x += (pt.tx - pt.x) * ease;
        pt.y += (pt.ty - pt.y) * ease;
        pt.on += (pt.ton - pt.on) * ease;
        dirty.current = true;
      }
      const movingArt = clocked && !reduced.matches;
      const ripple = params.interact === "ripple" && params.interactStrength > 0 && pt.ton > 0 && !reduced.matches;
      if (movingArt) artTime.current += dt;
      if (ripple) interactionTime.current += dt;
      if (movingArt || ripple || dirty.current) {
        dirty.current = false;
        const scrolled = params.animate && params.drive === "scroll" && !reduced.matches ? scrub.current * params.speed : 0;
        r.render(params, w, h, phaseAt(params, artTime.current) + scrolled, interactive ? pt : NO_POINTER, interactionTime.current);
      }
      const easing = interactive && Math.abs(pt.tx - pt.x) + Math.abs(pt.ty - pt.y) + Math.abs(pt.ton - pt.on) > 1e-4;
      if (movingArt || ripple || easing) frame = requestAnimationFrame(tick);
    };
    const sync = (): void => {
      if (!active()) {
        cancelAnimationFrame(frame);
        frame = 0;
        Object.assign(pointer.current, { on: 0, ton: 0 });
      }
      dirty.current = true;
      schedule();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      sync();
    });
    observer.observe(canvas);
    wakeStage.current = schedule;
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("blur", sync);
    window.addEventListener("focus", sync);
    reduced.addEventListener("change", sync);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
      window.removeEventListener("blur", sync);
      window.removeEventListener("focus", sync);
      reduced.removeEventListener("change", sync);
      wakeStage.current = () => {};
      Object.assign(pointer.current, { on: 0, ton: 0 });
    };
  }, [params, view.width, view.height, imageVersion, landingOn, deckOn]);

  useEffect(() => {
    if (params.interact !== "none") lastInteract.current[mode] = params.interact;
  }, [mode, params.interact]);

  const toggleAnimate = useCallback(() => {
    const p = latest.current[latest.current.mode];
    set("animate", !p.animate);
  }, [set]);

  const togglePointer = useCallback(() => {
    const d = latest.current;
    const p = d[d.mode];
    if (p.interact === "none") set("interact", lastInteract.current[d.mode]);
    else {
      lastInteract.current[d.mode] = p.interact;
      set("interact", "none");
    }
  }, [set]);

  const toggleDither = useCallback(() => {
    const d = latest.current;
    const p = d[d.mode];
    if (p.ditherMode === "none") set("ditherMode", lastDither.current[d.mode]);
    else {
      lastDither.current[d.mode] = p.ditherMode;
      set("ditherMode", "none");
    }
  }, [set]);

  const onStagePointer = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const at = pointerIn(e.currentTarget.getBoundingClientRect(), e.clientX, e.clientY);
    Object.assign(pointer.current, { tx: at.x, ty: at.y, ton: 1 });
    dirty.current = true;
    wakeStage.current();
  }, []);

  // Keep the design in the URL, so a reload or a shared link lands on the same thing.
  useEffect(() => {
    const id = window.setTimeout(() => {
      const hash = encode(design);
      window.history.replaceState(null, "", `#${hash}`);
      localStorage.setItem(DESIGN_KEY, hash);
    }, 200);
    return () => window.clearTimeout(id);
  }, [design]);

  const savePng = useCallback(async () => {
    const d = latest.current;
    const { width, height } = outputSize(d);
    const p = d[d.mode];
    const blob = await exclusive(() => renderPng(exportRenderer(), p, width, height, p.phase));
    if (await download(blob, fileName(p, width, height, "png"))) notify(`Saved ${width}×${height} PNG`);
  }, [outputSize, notify]);

  const saveVideo = useCallback(async () => {
    const d = latest.current;
    const { width, height } = outputSize(d);
    const p = d[d.mode];
    const controller = new AbortController();
    abort.current = controller;
    setProgress(0);
    try {
      const blob = await exclusive(() => renderVideo(exportRenderer(), p, width, height, video, setProgress, controller.signal));
      if (await download(blob, fileName(p, width, height, video.format))) notify(`Saved ${width}×${height} ${video.format.toUpperCase()}`);
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError")) notify(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
      abort.current = null;
    }
  }, [outputSize, video, notify]);

  /** The current design as an embed snippet, with the image inlined when it is the source. */
  const embedFor = useCallback(
    async (d: Design, where: Placement): Promise<HtmlResult> => {
      const p = d[d.mode];
      const { width, height } = outputSize(d);
      const img = p.pattern === "image" && image ? await imageDataUrl(image.bitmap) : null;
      return { html: buildEmbed(p, { placement: where, width, height, image: img, logo: await logoUrl(p) }), placement: where, width, height };
    },
    [outputSize, image, logoUrl],
  );

  /** The landing page as one HTML file, over the background tab's design. `editor` adds in-preview editing. */
  const landingFor = useCallback(
    async (l: Landing, d: Design, editor = false): Promise<string> => {
      const bg = d.background;
      const img = bg.pattern === "image" && image ? await imageDataUrl(image.bitmap) : null;
      return buildLanding(l, buildEmbed(bg, { placement: "page", width: d.format.width, height: d.format.height, image: img, logo: await logoUrl(bg) }), bg.palette, { editor });
    },
    [image, logoUrl],
  );

  /** The panel and agent share page history; continuous typing is one step per pause. */
  const commitLanding = useCallback((next: Landing, continuous = false) => {
    const prev = latestLanding.current;
    if (next === prev) return;
    const now = performance.now();
    if (!continuous || !lastLandingEdit.current || now - lastLandingEdit.current > 700) {
      const past = [...landingHistoryRef.current.slice(-49), prev];
      landingHistoryRef.current = past;
      setLandingHistory(past);
    }
    landingFutureRef.current = [];
    setLandingFuture([]);
    lastLandingEdit.current = continuous ? now : 0;
    landingTouched.current = true;
    latestLanding.current = next;
    setLanding(next);
  }, []);
  const changeLanding = useCallback((patch: LandingPatch) => {
    try { commitLanding(patchLanding(latestLanding.current, patch), true); }
    catch (cause) { notify(cause instanceof Error ? cause.message : String(cause)); }
  }, [commitLanding, notify]);
  const selectLandingSection = useCallback((id: string | null) => {
    setSelectedSection(id === "page:hero" ? null : id);
    setSelectedElement(null);
  }, []);
  const selectLandingElement = useCallback((node: string) => {
    const id = selectedElement?.id ?? selectedSection ?? "page:hero";
    try {
      const root = getEditableRoot(latestLanding.current, id);
      const info = inspectEditableElement(latestLanding.current, id, node);
      if (info) setSelectedElement({ id, node, revision: root.revision, info });
    } catch (cause) { notify(cause instanceof Error ? cause.message : String(cause)); }
  }, [selectedElement?.id, selectedSection, notify]);
  const sectionOperation = useCallback((operation: SectionOperation) => {
    try {
      const before = latestLanding.current;
      const next = applySectionOperation(before, operation);
      const continuous = operation.op === "edit" || operation.op === "element" && ["text", "attributes", "style"].includes(operation.change.kind);
      commitLanding(next, continuous);
      if (operation.op === "compose" || operation.op === "apply-variant") setSelectedElement(null);
      if (operation.op === "add" || operation.op === "duplicate") {
        setSelectedSection(next.sections.find((s) => !before.sections.some((old) => old.id === s.id))?.id ?? null);
        setSelectedElement(null);
      } else if (operation.op !== "remove") setSelectedSection(operation.id === "page:hero" ? null : operation.id);
    } catch (cause) { notify(cause instanceof Error ? cause.message : String(cause)); }
  }, [commitLanding, notify]);
  const changeLandingElement = useCallback((change: ElementChange) => {
    if (!selectedElement) return;
    try {
      const root = getEditableRoot(latestLanding.current, selectedElement.id);
      if (root.revision !== selectedElement.revision) throw new Error("That selection changed. Select the element again before editing.");
      sectionOperation({ op: "element", id: selectedElement.id, node: selectedElement.node, change });
    } catch (cause) { notify(cause instanceof Error ? cause.message : String(cause)); }
  }, [selectedElement, sectionOperation, notify]);
  const variantOperation = useCallback((operation: VariantOperation) => {
    try { commitLanding(applyVariantOperation(latestLanding.current, operation)); }
    catch (cause) { notify(cause instanceof Error ? cause.message : String(cause)); }
  }, [commitLanding, notify]);
  const undoLanding = useCallback(() => {
    const past = landingHistoryRef.current;
    const prev = past.at(-1);
    if (!prev) return;
    landingFutureRef.current = [...landingFutureRef.current.slice(-49), latestLanding.current];
    landingHistoryRef.current = past.slice(0, -1);
    setLandingFuture(landingFutureRef.current);
    setLandingHistory(landingHistoryRef.current);
    lastLandingEdit.current = 0;
    landingTouched.current = true;
    latestLanding.current = prev;
    setLanding(prev);
  }, []);
  const redoLanding = useCallback(() => {
    const future = landingFutureRef.current;
    const next = future.at(-1);
    if (!next) return;
    landingHistoryRef.current = [...landingHistoryRef.current.slice(-49), latestLanding.current];
    landingFutureRef.current = future.slice(0, -1);
    setLandingHistory(landingHistoryRef.current);
    setLandingFuture(landingFutureRef.current);
    lastLandingEdit.current = 0;
    landingTouched.current = true;
    latestLanding.current = next;
    setLanding(next);
  }, []);

  // Edits made in the preview itself: drags, text typed in place, deletions.
  // The sandboxed preview has an opaque origin, so trust is the message's shape.
  useEffect(() => {
    if (!landingOn) return;
    const onMessage = (e: MessageEvent): void => {
      const frame = document.querySelector<HTMLIFrameElement>(".lframe iframe");
      if (e.origin !== "null" || e.source !== frame?.contentWindow || !isEditorMessage(e.data)) return;
      const edit = e.data;
      if (edit.dither === "section-select") {
        const id = edit.id === "page:hero" ? null : edit.id;
        setSelectedSection(id && (id.startsWith("page:") || latestLanding.current.sections.some((s) => s.id === id)) ? id : null);
        return;
      }
      if (edit.dither === "element-select") {
        try {
          const root = getEditableRoot(latestLanding.current, edit.id);
          if (root.revision !== edit.revision) return;
          const info = inspectEditableElement(latestLanding.current, edit.id, edit.node);
          if (!info) return;
          setSelectedSection(edit.id === "page:hero" ? null : edit.id);
          setSelectedElement({ id: edit.id, node: edit.node, revision: root.revision, info });
        } catch { /* A queued selection can outlive its section. */ }
        return;
      }
      try {
        const next = applyEdit(latestLanding.current, edit);
        commitLanding(next, edit.dither === "text" || edit.dither === "section-text" || edit.dither === "section-html");
        if (edit.dither === "section-html" && !edit.selectedNode) setSelectedElement(null);
      } catch (cause) { notify(cause instanceof Error ? cause.message : String(cause)); }
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [landingOn, commitLanding, notify]);

  /** A new landing composition over the same copy, on a random background preset. */
  const shuffleLanding = useCallback(
    (seed = Math.floor(Math.random() * 2 ** 31)): Design => {
      const d = latest.current;
      const backgrounds = PRESETS.map((p) => ({ id: p.id, palette: applyPreset(p).palette }));
      const { landing: l, background } = randomLanding(latestLanding.current, seed, backgrounds);
      const bgPreset = PRESETS.find((p) => p.id === background);
      const next: Design = { ...d, mode: "background", background: bgPreset ? applyPreset(bgPreset) : d.background };
      commit(next);
      commitLanding(l);
      return next;
    },
    [commit, commitLanding],
  );

  /** A landing preset: its background goes to the background tab, its look over the current copy. */
  const landingPreset = useCallback(
    (preset: LandingPreset): Design => {
      const d = latest.current;
      const bgPreset = PRESETS.find((x) => x.id === preset.background);
      const background = bgPreset ? applyPreset(bgPreset) : d.background;
      const next: Design = { ...d, mode: "background", background };
      commit(next);
      const l = applyLandingPreset(latestLanding.current, preset, background.palette);
      commitLanding(l);
      return next;
    },
    [commit, commitLanding],
  );
  const landingTokensFromPalette = useCallback(
    () => commitLanding(patchLanding(latestLanding.current, { tokens: tokensFromPalette(latest.current.background.palette) })),
    [commitLanding],
  );

  // Keep the page saved, and its preview rebuilt, a beat after edits settle.
  useEffect(() => {
    if (!landingLoaded) return;
    const id = window.setTimeout(() => {
      void setItem(LANDING_KEY, landing).then(() => localStorage.removeItem(LANDING_KEY)).catch(() => notify("Could not save the page. Export its HTML before closing."));
    }, 300);
    return () => window.clearTimeout(id);
  }, [landing, landingLoaded, notify]);
  useEffect(() => {
    if (!landingOn && !watching) return;
    let live = true;
    const id = window.setTimeout(() => {
      // The agent view is read-only; the tab's preview can be edited in place.
      void landingFor(landing, design, !watching).then((html) => {
        if (live) setLandingHtml(html);
      });
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [landingOn, watching, landing, design, landingFor]);

  const downloadLanding = useCallback(async () => {
    const html = await landingFor(latestLanding.current, latest.current);
    const name = latestLanding.current.brand.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "landing";
    if (await download(new Blob([html], { type: "text/html" }), `${name}.html`)) notify(`Saved ${name}.html`);
  }, [landingFor, notify]);

  const copyLanding = useCallback(async () => {
    const html = await landingFor(latestLanding.current, latest.current);
    copyText(html).then(
      () => notify("HTML copied"),
      () => notify("Clipboard unavailable"),
    );
  }, [landingFor, notify]);

  const openLanding = useCallback(async () => {
    const html = await landingFor(latestLanding.current, latest.current);
    if (desktop) return openInBrowser(html, "landing.html");
    window.open(URL.createObjectURL(new Blob([html], { type: "text/html" })), "_blank", "noopener");
  }, [landingFor]);

  // ---- deck ----

  /* The art behind a deck: the background design as a live canvas, and as
     stills at one pixel per cell, one per slide when the art drifts. Stills
     are tiny (a few KB) and feed the PDF and the thumbnails. */
  const stillCache = useRef<{ key: string; stills: Map<number, Promise<string>> }>({ key: "", stills: new Map() });
  const deckArtFor = useCallback(
    async (dk: Deck, d: Design): Promise<DeckArt> => {
      // Live art uses the selected effect; still exports omit the pointer.
      const bg = d.background;
      const img = bg.pattern === "image" && image ? await imageDataUrl(image.bitmap) : null;
      const live = buildEmbed(bg, { placement: "fill", width: DECK_W, height: DECK_H, image: img, logo: await logoUrl(bg) });
      // Kept per phase step, so adding a slide renders one still, not all of them;
      // kept as promises, so the preview, the filmstrip and an agent share one render.
      const key = `${encode(bg)}|${dk.tokens.drift}|${imageVersion}`;
      if (stillCache.current.key !== key) stillCache.current = { key, stills: new Map() };
      const cache = stillCache.current.stills;
      // Resolve ASCII glyphs up to the deck's native resolution; ordinary art stays one pixel per cell.
      const h = bg.cellStyle === "ascii" ? Math.min(DECK_H, Math.ceil(bg.cells * 8 / (1 - bg.cellGap))) : Math.max(8, bg.cells);
      const w = Math.round((h * DECK_W) / DECK_H);
      const stills = Array.from({ length: stillCount(dk) }, (_, k) => {
        let src = cache.get(k);
        if (!src) {
          src = exclusive(() => renderPng(exportRenderer(), bg, w, h, bg.phase + k * dk.tokens.drift)).then(blobUrl);
          src.catch(() => cache.delete(k));
          cache.set(k, src);
        }
        return src;
      });
      return { live, stills: await Promise.all(stills), palette: bg.palette };
    },
    [image, imageVersion, logoUrl],
  );

  const deckFor = useCallback(
    async (dk: Deck, d: Design, mode: DeckMode, only?: number): Promise<string> => buildDeck(dk, await deckArtFor(dk, d), { mode, only }),
    [deckArtFor],
  );

  /** Replace the whole deck, remembering the old one for undo. */
  const [deckFuture, setDeckFuture] = useState<Deck[]>([]);
  const lastDeckEdit = useRef(0);
  const commitDeck = useCallback((next: Deck) => {
    const prev = latestDeck.current;
    latestDeck.current = next;
    setDeckHistory((h) => [...h.slice(-49), prev]);
    setDeckFuture([]);
    lastDeckEdit.current = 0;
    setDeck(next);
    setSlideAt((i) => Math.max(0, Math.min(next.slides.length - 1, i)));
  }, []);

  /** Panel edits: typing in a field is one undo step per pause, not per key. */
  const editDeck = useCallback((f: (dk: Deck) => Deck) => {
    const prev = latestDeck.current;
    const now = performance.now();
    if (now - lastDeckEdit.current > 700) {
      setDeckHistory((h) => [...h.slice(-49), prev]);
      setDeckFuture([]);
    }
    lastDeckEdit.current = now;
    const next = f(prev);
    latestDeck.current = next;
    setDeck(next);
  }, []);
  const changeDeck = useCallback((patch: DeckPatch) => editDeck((dk) => patchDeck(dk, patch)), [editDeck]);
  const changeSlide = useCallback(
    (patch: SlidePatch) => editDeck((dk) => patchDeck(dk, { slides: dk.slides.map((s, i) => (i === latestSlide.current ? patchSlide(s, patch) : s)) })),
    [editDeck],
  );

  const addSlide = useCallback(
    (kind: SlideKind, at = latestDeck.current.slides.length) => {
      const dk = latestDeck.current;
      const slides = [...dk.slides];
      slides.splice(at, 0, starterSlide(kind));
      commitDeck(patchDeck(dk, { slides }));
      setSlideAt(at);
    },
    [commitDeck],
  );
  const moveSlide = useCallback(
    (dir: -1 | 1) => {
      const dk = latestDeck.current;
      const i = latestSlide.current;
      const j = i + dir;
      if (j < 0 || j >= dk.slides.length) return;
      const slides = [...dk.slides];
      const [s] = slides.splice(i, 1);
      if (s) slides.splice(j, 0, s);
      commitDeck(patchDeck(dk, { slides }));
      setSlideAt(j);
    },
    [commitDeck],
  );
  const duplicateSlide = useCallback(() => {
    const dk = latestDeck.current;
    const i = latestSlide.current;
    const s = dk.slides[i];
    if (!s) return;
    const slides = [...dk.slides];
    slides.splice(i + 1, 0, cleanSlide({ ...s, id: "" }));
    commitDeck(patchDeck(dk, { slides }));
    setSlideAt(i + 1);
  }, [commitDeck]);
  const removeSlide = useCallback(() => {
    const dk = latestDeck.current;
    if (dk.slides.length <= 1) return;
    commitDeck(patchDeck(dk, { slides: dk.slides.filter((_, j) => j !== latestSlide.current) }));
  }, [commitDeck]);
  /** A new kind for the slide in hand: its copy stays, the starter fills what the new kind needs and the old one lacked. */
  const changeKind = useCallback(
    (kind: SlideKind) => {
      const dk = latestDeck.current;
      const i = latestSlide.current;
      const s = dk.slides[i];
      if (!s || s.kind === kind) return;
      const fresh = starterSlide(kind);
      const next = cleanSlide({
        ...fresh,
        id: s.id,
        art: s.art,
        eyebrow: s.eyebrow,
        headline: s.headline || fresh.headline,
        body: s.body,
        notes: s.notes || fresh.notes,
        skip: s.skip,
        items: s.items.length ? s.items : fresh.items,
        list: s.list.length ? s.list : fresh.list,
        image: s.image,
      });
      commitDeck(patchDeck(dk, { slides: dk.slides.map((x, j) => (j === i ? next : x)) }));
    },
    [commitDeck],
  );

  const deckTemplate = useCallback(
    (t: DeckTemplate) => {
      commitDeck(applyDeckTemplate(latestDeck.current, t));
      setSlideAt(0);
    },
    [commitDeck],
  );

  /** A deck theme: its background goes to the background tab, its look over the current slides. */
  const deckTheme = useCallback(
    (theme: DeckTheme): Design => {
      const d = latest.current;
      const bgPreset = PRESETS.find((x) => x.id === theme.background);
      const background = bgPreset ? applyPreset(bgPreset) : d.background;
      const next: Design = { ...d, mode: "background", background };
      commit(next);
      commitDeck(applyDeckTheme(latestDeck.current, theme, background.palette));
      return next;
    },
    [commit, commitDeck],
  );

  /** A new look for the deck over the same slides, on a random dark background preset. */
  const shuffleDeck = useCallback(
    (seed = Math.floor(Math.random() * 2 ** 31)): Design => {
      const d = latest.current;
      const backgrounds = PRESETS.map((p) => ({ id: p.id, palette: applyPreset(p).palette }));
      const { deck: dk, background } = randomDeck(latestDeck.current, seed, backgrounds);
      const bgPreset = PRESETS.find((p) => p.id === background);
      const next: Design = { ...d, mode: "background", background: bgPreset ? applyPreset(bgPreset) : d.background };
      commit(next);
      commitDeck(dk);
      return next;
    },
    [commit, commitDeck],
  );

  const deckTokensFromPalette = useCallback(() => changeDeck({ tokens: tokensFromPalette(latest.current.background.palette) }), [changeDeck]);

  const deckHistoryRef = useRef(deckHistory);
  deckHistoryRef.current = deckHistory;
  const redoDeck = useCallback(() => {
    const next = deckFuture.at(-1);
    if (!next) return;
    setDeckHistory((h) => [...h.slice(-49), latestDeck.current]);
    latestDeck.current = next;
    lastDeckEdit.current = 0;
    setDeck(next);
    setDeckFuture((f) => f.slice(0, -1));
    setSlideAt((i) => Math.max(0, Math.min(next.slides.length - 1, i)));
  }, [deckFuture]);
  const undoDeck = useCallback(() => {
    const prev = deckHistory.at(-1);
    if (!prev) return;
    setDeckFuture((f) => [...f.slice(-49), latestDeck.current]);
    lastDeckEdit.current = 0;
    latestDeck.current = prev;
    setDeck(prev);
    setDeckHistory((h) => h.slice(0, -1));
    setSlideAt((i) => Math.max(0, Math.min(prev.slides.length - 1, i)));
  }, [deckHistory]);

  /** Portraits for the team slide: the Avatar tab's design, one seed per person without a photo. */
  const facesFromAvatar = useCallback(async () => {
    const dk = latestDeck.current;
    const i = latestSlide.current;
    const s = dk.slides[i];
    if (!s) return;
    const a = latest.current.avatar;
    const items = await Promise.all(
      s.items.map(async (it, j) => {
        if (it.image) return it;
        const blob = await exclusive(() => renderPng(exportRenderer(), { ...a, seed: (a.seed + 101 * (j + 1)) % 1000 }, 256, 256, a.phase));
        return { ...it, image: await blobUrl(blob) };
      }),
    );
    commitDeck(patchDeck(dk, { slides: dk.slides.map((x, j) => (j === i ? patchSlide(x, { items }) : x)) }));
    notify("Faces from the Avatar tab");
  }, [commitDeck, notify]);

  /* Free elements: what's selected on the slide survives the rebuild that
     every change makes, and a new text box opens ready to type into. */
  const picked = useRef<{ id: string; edit: boolean } | null>(null);
  // Set when the slide page already shows a change (a move, typed text, a removal): the
  // recipe takes it without rebuilding the page, so nothing on it flickers or drops a drag.
  const shownInPage = useRef(false);
  const deckRef = useRef(deckOn);
  deckRef.current = deckOn;

  /** Whatever was dropped or pasted, as free elements on slide `at`, centred on (x, y). */
  const dropOnSlide = useCallback(
    async (at: number, d: { x: number; y: number; files: File[]; uri: string; text: string; onto: string }) => {
      const MAX = 60 * 1024 * 1024;
      const made: Partial<Extra>[] = [];
      let off = 0;
      const put = (x: Partial<Extra> & { w: number; h: number }): void => {
        made.push({ ...x, x: Math.round(d.x - x.w / 2 + off), y: Math.round(d.y - (x.h || 60) / 2 + off) });
        off += 40;
      };
      const fit = (w: number, h: number, max = 720): { w: number; h: number } => {
        const k = Math.min(max / w, (max * 0.8) / h, 1.5);
        return { w: Math.round(w * k), h: Math.round(h * k) };
      };
      for (const f of d.files) {
        if (f.size > MAX) {
          notify(`${f.name} is over 60 MB; trim it first`);
          continue;
        }
        const src = await blobUrl(f);
        if (f.type.startsWith("image/")) {
          const im = new Image();
          im.src = src;
          await im.decode().catch(() => {});
          const box = fit(im.naturalWidth || 640, im.naturalHeight || 480);
          if (d.onto && d.files.length === 1) {
            commitDeck(setImageAt(latestDeck.current, at, d.onto, d.onto.startsWith("x:") ? src : await imageSourceFromFile(f, 1600), "image"));
            return;
          }
          put({ type: "image", src, text: f.name, ...box, fit: "contain" });
        } else if (f.type.startsWith("video/")) {
          const v = document.createElement("video");
          v.preload = "metadata";
          v.src = src;
          await new Promise((r) => {
            v.onloadedmetadata = r;
            v.onerror = r;
          });
          const box = fit(v.videoWidth || 1280, v.videoHeight || 720, 960);
          if (d.onto.startsWith("x:") && d.files.length === 1) {
            commitDeck(setImageAt(latestDeck.current, at, d.onto, src, "video"));
            return;
          }
          put({ type: "video", src, text: f.name, ...box, fit: "cover" });
        } else if (f.type.startsWith("text/") || /\.(md|txt|csv)$/i.test(f.name)) {
          put({ type: "text", text: (await f.text()).slice(0, 4000), w: 720, h: 0, size: 32 });
        } else {
          put({ type: "file", src, text: f.name, w: 520, h: 104 });
        }
      }
      if (!d.files.length) {
        const url = d.uri || (/^https?:\/\/\S+$/.test(d.text.trim()) ? d.text.trim() : "");
        if (url) {
          if (/\.(png|jpe?g|gif|webp|avif|svg)(\?|$)/i.test(url)) put({ type: "image", src: url, w: 640, h: 400, fit: "contain" });
          else if (/\.(mp4|webm|mov|m4v)(\?|$)/i.test(url)) put({ type: "video", src: url, w: 960, h: 540 });
          else if (embedUrl(url) !== url) put({ type: "embed", src: url, w: 960, h: 540 });
          else put({ type: "file", src: url, text: url.replace(/^https?:\/\//, "").slice(0, 80), w: 640, h: 104 });
        } else if (d.text.trim()) put({ type: "text", text: d.text.trim().slice(0, 4000), w: 720, h: 0, size: 36 });
      }
      if (!made.length) return;
      const next = addExtras(latestDeck.current, at, made);
      commitDeck(next);
      const added = next.slides[at]?.extras.at(-1);
      if (added) picked.current = { id: added.id, edit: false };
      notify(made.length === 1 ? `Added ${made[0]?.type === "file" ? (made[0]?.text ?? "a file") : `a ${made[0]?.type}`}` : `Added ${made.length} things`);
    },
    [commitDeck, notify],
  );

  const deckOp = useCallback(
    async (m: DeckOp) => {
      if (m.slide !== latestSlide.current) {
        latestSlide.current = m.slide;
        setSlideAt(m.slide);
      }
      if (m.op === "select") {
        picked.current = m.id ? { id: m.id, edit: false } : null;
        return;
      }
      if (m.op === "drop") return dropOnSlide(m.slide, m);
      if (m.op === "replace") {
        const input = document.createElement("input");
        input.type = "file";
        input.accept = m.key.startsWith("x:") ? "image/*,video/*" : "image/*";
        input.onchange = () => {
          const files = [...(input.files ?? [])];
          if (files.length) void dropOnSlide(m.slide, { x: 960, y: 540, files, uri: "", text: "", onto: m.key });
        };
        input.click();
        return;
      }
      const dk = latestDeck.current;
      const next = applyDeckOp(dk, m, { accent: dk.tokens.accent, muted: dk.tokens.muted, fg: dk.tokens.fg, palette: latest.current.background.palette.slice(-4) });
      if (next === dk) return;
      const local = m.op === "add" && m.local;
      if (m.op === "move" || m.op === "remove" || m.op === "crop" || local) shownInPage.current = true;
      commitDeck(next);
      const before = new Set(dk.slides[m.slide]?.extras.map((x) => x.id));
      const added = next.slides[m.slide]?.extras.find((x) => !before.has(x.id));
      if (added && !local) picked.current = { id: added.id, edit: m.op === "add" && Boolean(m.edit) };
      else if (m.op === "remove") picked.current = null;
    },
    [commitDeck, dropOnSlide],
  );

  // Edits made on the slide itself: text typed in place.
  useEffect(() => {
    if (!deckOn) return;
    const onMessage = (e: MessageEvent): void => {
      if (e.origin !== "null") return;
      // Arrows pressed while the slide has focus.
      if (isDeckKey(e.data)) {
        if (e.data.key === "undo") return undoDeck();
        if (e.data.key === "redo") return redoDeck();
        const step = e.data.key === "ArrowRight" ? 1 : -1;
        setSlideAt((i) => Math.max(0, Math.min(latestDeck.current.slides.length - 1, i + step)));
        return;
      }
      if (isDeckOp(e.data)) return void deckOp(e.data);
      if (!isDeckEdit(e.data)) return;
      const next = applyDeckEdit(latestDeck.current, e.data);
      if (next === latestDeck.current) return;
      if (e.data.value) shownInPage.current = true;
      commitDeck(next);
    };
    addEventListener("message", onMessage);
    return () => removeEventListener("message", onMessage);
  }, [deckOn, undoDeck, redoDeck, commitDeck, deckOp]);

  // Keep the deck saved, and the slide in hand and the filmstrip rebuilt, a beat after edits settle.
  useEffect(() => {
    if (!deckLoaded.current) return;
    const id = window.setTimeout(() => {
      // IndexedDB holds decks of any size; localStorage keeps a copy when it fits, for a quick start.
      setItem(DECK_KEY, deck).catch(() => notify("The deck could not be saved in this browser"));
      try {
        localStorage.setItem(DECK_KEY, JSON.stringify(deck));
      } catch {
        localStorage.removeItem(DECK_KEY);
      }
    }, 400);
    return () => window.clearTimeout(id);
  }, [deck]);
  const watchSlide = watching ? slideAt : -1;
  useEffect(() => {
    if (!deckOn && !watching) return;
    if (shownInPage.current && !watching) {
      shownInPage.current = false;
      return;
    }
    let live = true;
    const id = window.setTimeout(() => {
      // The editor page holds every slide and is told which to show; only the agent's read-only view is one slide.
      void deckFor(deck, design, watching ? "thumb" : "editor", watching ? watchSlide : latestSlide.current).then((html) => {
        if (live) setDeckHtml(html);
      });
    }, 150);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [deckOn, watching, deck, design, watchSlide, deckFor]);
  useEffect(() => {
    if (!deckOn) return;
    let live = true;
    const id = window.setTimeout(async () => {
      const art = await deckArtFor(deck, design);
      if (live) setThumbs(deck.slides.map((_, i) => buildDeck(deck, { ...art, live: "" }, { mode: "thumb", only: i })));
    }, 400);
    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [deckOn, deck, design, deckArtFor]);

  const deckName = (): string => `${slug(latestDeck.current.company, "deck")}-deck`;

  const downloadDeck = useCallback(async () => {
    const html = await deckFor(latestDeck.current, latest.current, "present");
    if (await download(new Blob([html], { type: "text/html" }), `${deckName()}.html`)) notify(`Saved ${deckName()}.html`);
  }, [deckFor, notify]);

  const openDeck = useCallback(
    async (print: boolean) => {
      const html = await deckFor(latestDeck.current, latest.current, "present");
      if (print) notify("In the print dialog: Save as PDF, margins None, background graphics on");
      if (desktop) {
        // Presenting stays in the app; printing goes to the browser, which makes the better PDF.
        await (print ? openInBrowser(html, `${deckName()}.html`, "print") : present(html, latestSlide.current + 1));
        return;
      }
      const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
      window.open(print ? `${url}#print` : `${url}#${latestSlide.current + 1}`, "_blank");
    },
    [deckFor, notify],
  );

  /* A deck file: the deck and the design behind it, photos and video included.
     It's how a deck moves between browsers, the desktop app and other people. */
  const saveDeckFile = useCallback(async () => {
    const file = JSON.stringify({ app: "dithered", version: 1, deck: latestDeck.current, design: latest.current });
    if (await download(new Blob([file], { type: "application/json" }), `${slug(latestDeck.current.company, "deck")}.dithered`)) notify("Deck saved");
  }, [notify]);

  const loadDeckFile = useCallback(
    (text: string) => {
      const raw = JSON.parse(text) as { app?: string; deck?: DeckPatch; design?: Partial<Design> };
      if (raw.app !== "dithered" || !raw.deck) throw new Error("That isn't a Dithered deck file");
      commitDeck(patchDeck(DECK_DEFAULTS, raw.deck));
      latestSlide.current = 0;
      setSlideAt(0);
      if (raw.design?.background) {
        const d = latest.current;
        commit({ ...d, mode: "background", background: sanitize(raw.design.background, BACKGROUND_DEFAULTS) });
      }
      setLandingOn(false);
      setDeckOn(true);
      notify(`Opened ${latestDeck.current.company || "the deck"}`);
    },
    [commit, commitDeck, notify],
  );

  const openDeckFile = useCallback(async () => {
    try {
      if (desktop) {
        const text = await pickDeckFile();
        if (text) loadDeckFile(text);
        return;
      }
      const input = document.createElement("input");
      input.type = "file";
      input.accept = ".dithered,.json";
      input.onchange = () => void input.files?.[0]?.text().then(loadDeckFile).catch((e: unknown) => notify(e instanceof Error ? e.message : "That file could not be read"));
      input.click();
    } catch (e) {
      notify(e instanceof Error ? e.message : "That file could not be read");
    }
  }, [loadDeckFile, notify]);

  /** Switch tabs; the landing and deck tabs work on the background design. */
  const showTab = useCallback(
    (tab: Mode | "landing" | "deck") => {
      setLandingOn(tab === "landing");
      setDeckOn(tab === "deck");
      setMode(tab === "landing" || tab === "deck" ? "background" : tab);
    },
    [setMode],
  );

  const copyHtml = useCallback(async () => {
    const d = latest.current;
    const { html } = await embedFor(d, placement[d.mode]);
    copyText(html).then(
      () => notify("HTML copied"),
      () => notify("Clipboard unavailable"),
    );
  }, [embedFor, placement, notify]);

  const downloadHtml = useCallback(async () => {
    const d = latest.current;
    const where = placement[d.mode];
    const { html } = await embedFor(d, where);
    const p = d[d.mode];
    download(new Blob([buildPage(html, where)], { type: "text/html" }), `dither-${p.pattern}-${p.seed}.html`);
  }, [embedFor, placement]);

  const copyLink = useCallback(() => {
    copyText(shareUrl(latest.current)).then(
      () => notify("Link copied"),
      () => notify("Clipboard unavailable"),
    );
  }, [notify]);

  const stepPattern = useCallback(
    (dir: number) => {
      const i = PATTERNS.findIndex((p) => p.id === params.pattern);
      const next = PATTERNS[(i + dir + PATTERNS.length) % PATTERNS.length];
      if (next) set("pattern", next.id);
    },
    [params.pattern, set],
  );

  // ---- agent bridge ----

  const handle = useCallback(
    async (req: Request, job: Job): Promise<Result> => {
      const d = latest.current;
      const m = ("mode" in req && req.mode) || d.mode;
      const result = (next: Design): DesignResult => {
        job.detail(changes(d, next));
        return { design: next, url: shareUrl(next) };
      };

      switch (req.type) {
        case "get_design":
          return { design: d, url: shareUrl(d) };
        case "set_design": {
          const preset = req.preset ? PRESETS.find((x) => x.id === req.preset) : undefined;
          if (req.preset && !preset) throw new Error(`Unknown preset "${req.preset}". Known: ${PRESETS.map((x) => x.id).join(", ")}`);
          const base = preset ? applyPreset(preset) : req.reset ? (m === "avatar" ? DEFAULTS : BACKGROUND_DEFAULTS) : d[m];
          const format = req.format
            ? formatOf(req.format.id, { width: req.format.width ?? d.format.width, height: req.format.height ?? d.format.height })
            : d.format;
          const next: Design = { ...d, mode: m, [m]: sanitize(req.params ?? {}, base), format };
          commit(next);
          return result(next);
        }
        case "set_image": {
          const patch: Partial<Params> = {};
          if (req.fit) patch.fit = req.fit;
          if (req.colorMap) patch.colorMap = req.colorMap;
          const next = await acceptImage(base64ToBlob(req.data, req.mime), req.name, { mode: m, extract: req.extractPalette, patch });
          const r = result(next);
          job.detail([`${req.name} in`, changes(d, next)].filter(Boolean).join(" · "));
          return r;
        }
        case "set_logo": {
          await acceptLogo(base64ToBlob(req.data, req.mime), req.name, { mode: m });
          const cur = latest.current;
          const next: Design = { ...cur, mode: m, [m]: sanitize({ ...cur[m], logo: true, ...req.patch }, cur[m]) };
          commit(next);
          job.detail([`${req.name} as logo`, changes(d, next)].filter(Boolean).join(" · "));
          return result(next);
        }
        case "randomize": {
          const keep = Object.fromEntries((req.keep ?? []).map((k) => [k, d[m][k]])) as Partial<Params>;
          const next: Design = { ...d, mode: m, [m]: randomize(req.seed ?? Math.floor(Math.random() * 2 ** 31), keep, m) };
          commit(next);
          return result(next);
        }
        case "get_landing":
        case "export_landing": {
          const l = latestLanding.current;
          if (req.type === "get_landing" && req.section) return { section: getEditableRoot(l, req.section) } satisfies LandingRootResult;
          const html = await landingFor(l, d);
          job.detail(`${l.layout} layout, ${(html.length / 1024).toFixed(0)} KB`);
          return { landing: l, html, background: { pattern: d.background.pattern, width: d.format.width, height: d.format.height } } satisfies LandingResult;
        }
        case "set_landing": {
          const before = latestLanding.current;
          let next = req.reset ? LANDING_DEFAULTS : before;
          let background = d.background;
          if (req.preset) {
            const preset = LANDING_PRESETS.find((x) => x.id === req.preset);
            if (!preset) throw new Error(`Unknown landing preset "${req.preset}". Known: ${LANDING_PRESETS.map((x) => x.id).join(", ")}`);
            const bg = PRESETS.find((x) => x.id === preset.background);
            if (bg) background = applyPreset(bg);
            next = applyLandingPreset(next, preset, background.palette);
          }
          if (req.randomize !== undefined) {
            const backgrounds = PRESETS.map((p) => ({ id: p.id, palette: applyPreset(p).palette }));
            const randomized = randomLanding(next, req.randomize, backgrounds);
            next = randomized.landing;
            const bg = PRESETS.find((x) => x.id === randomized.background);
            if (bg) background = applyPreset(bg);
          }
          if (req.tokensFromPalette) next = patchLanding(next, { tokens: tokensFromPalette(background.palette) });
          if (req.patch) next = patchLanding(next, req.patch);
          for (const operation of req.variants ?? []) next = applyVariantOperation(next, operation);
          for (const operation of req.sections ?? []) next = applySectionOperation(next, operation);
          // Only commit once every operation succeeds: a bad ID cannot leave a half-edited page.
          const base: Design = { ...d, mode: "background", background };
          if (background !== d.background || d.mode !== "background") commit(base);
          commitLanding(next);
          if (req.reset || req.patch?.sections || req.patch?.regions || req.sections?.some((operation) => operation.op === "compose" || operation.op === "apply-variant")) setSelectedElement(null);
          setLandingOn(true);
          setDeckOn(false);
          const added = next.sections.find((s) => !before.sections.some((old) => old.id === s.id));
          const last = req.sections?.at(-1);
          if (added) setSelectedSection(added.id);
          else if (last && "id" in last && (last.id.startsWith("page:") || next.sections.some((s) => s.id === last.id))) setSelectedSection(last.id === "page:hero" ? null : last.id);
          job.detail([req.preset ? `preset ${req.preset}` : "", req.randomize !== undefined ? `random seed ${req.randomize}` : "", landingChanges(before, next)].filter(Boolean).join(" · "));
          const html = await landingFor(next, base);
          return { landing: next, html, background: { pattern: base.background.pattern, width: base.format.width, height: base.format.height } } satisfies LandingResult;
        }
        case "get_deck":
        case "export_deck": {
          const dk = latestDeck.current;
          const html = await deckFor(dk, d, "present");
          const slides = req.type === "export_deck" && req.slides ? await Promise.all(dk.slides.map((s, i) => (s.skip ? Promise.resolve("") : deckFor(dk, d, "thumb", i)))) : undefined;
          job.detail(`${dk.slides.filter((s) => !s.skip).length} slides, ${(html.length / 1024).toFixed(0)} KB`);
          return { deck: dk, html, slides, background: { pattern: d.background.pattern } } satisfies DeckResult;
        }
        case "set_deck": {
          const before = latestDeck.current;
          let base = d;
          let next = req.reset ? DECK_DEFAULTS : before;
          if (req.template) {
            const t = DECK_TEMPLATES.find((x) => x.id === req.template);
            if (!t) throw new Error(`Unknown deck template "${req.template}". Known: ${DECK_TEMPLATES.map((x) => x.id).join(", ")}`);
            next = applyDeckTemplate(next, t);
          }
          latestDeck.current = next;
          if (req.theme) {
            const t = DECK_THEMES.find((x) => x.id === req.theme);
            if (!t) throw new Error(`Unknown deck theme "${req.theme}". Known: ${DECK_THEMES.map((x) => x.id).join(", ")}`);
            base = deckTheme(t);
          }
          if (req.randomize !== undefined) base = shuffleDeck(req.randomize);
          next = latestDeck.current;
          if (req.tokensFromPalette) next = patchDeck(next, { tokens: tokensFromPalette(base.background.palette) });
          if (req.patch) next = patchDeck(next, req.patch);
          let slides = [...next.slides];
          if (req.remove?.length) slides = slides.filter((_, i) => !req.remove?.includes(i));
          for (const a of req.add ?? []) {
            const s = a.patch ? patchSlide(starterSlide(a.kind), a.patch) : starterSlide(a.kind);
            slides.splice(Math.max(0, Math.min(slides.length, a.at ?? slides.length)), 0, s);
          }
          for (const e of req.edit ?? []) {
            const s = slides[e.index];
            if (!s) throw new Error(`No slide at index ${e.index}; the deck has ${slides.length} (0-based).`);
            slides[e.index] = patchSlide(s, e.patch);
          }
          for (const pl of req.place ?? []) {
            const s = slides[pl.slide];
            if (!s) throw new Error(`No slide at index ${pl.slide}; the deck has ${slides.length} (0-based).`);
            const old = pl.extra.id ? s.extras.find((x) => x.id === pl.extra.id) : undefined;
            slides[pl.slide] = {
              ...s,
              extras: old ? s.extras.map((x) => (x === old ? cleanExtra({ ...old, ...pl.extra }, old) : x)) : [...s.extras, cleanExtra({ ...pl.extra, id: pl.extra.id || undefined })],
            };
          }
          for (const u of req.unplace ?? []) {
            const s = slides[u.slide];
            if (s) slides[u.slide] = { ...s, extras: s.extras.filter((x) => x.id !== u.id) };
          }
          for (const i of [...(req.duplicate ?? [])].sort((a, b) => b - a)) {
            const s = slides[i];
            if (!s) throw new Error(`No slide at index ${i} to duplicate; the deck has ${slides.length} (0-based).`);
            slides.splice(i + 1, 0, cleanSlide({ ...s, id: undefined, extras: s.extras.map((x) => ({ ...x, id: undefined })) }));
          }
          if (req.move) {
            const [s] = slides.splice(req.move.from, 1);
            if (s) slides.splice(Math.max(0, Math.min(slides.length, req.move.to)), 0, s);
          }
          if (req.order) {
            const o = req.order;
            if (o.length !== slides.length || new Set(o).size !== o.length || o.some((i) => !slides[i]))
              throw new Error(`order must list every slide index once (0–${slides.length - 1}); got ${JSON.stringify(o)}`);
            slides.splice(0, slides.length, ...o.map((i) => slides[i] as Slide));
          }
          next = patchDeck(next, { slides: slides.length ? slides : next.slides });
          for (const r of req.replace ?? []) if (r.find) next = mapDeckText(next, (t) => t.split(r.find).join(r.with));
          latestDeck.current = before;
          commitDeck(next);
          const at = Math.max(0, Math.min(next.slides.length - 1, req.select ?? (req.add?.length ? (req.add.at(-1)?.at ?? next.slides.length - 1) : req.edit?.at(-1)?.index ?? latestSlide.current)));
          latestSlide.current = at;
          setSlideAt(at);
          setDeckOn(true);
          setLandingOn(false);
          if (base.mode !== "background") commit({ ...base, mode: "background" });
          job.detail(
            [req.template ? `template ${req.template}` : "", req.theme ? `theme ${req.theme}` : "", req.randomize !== undefined ? `random seed ${req.randomize}` : "", deckChanges(before, next)]
              .filter(Boolean)
              .join(" · "),
          );
          const html = await deckFor(next, base, "present");
          return { deck: next, html, background: { pattern: base.background.pattern } } satisfies DeckResult;
        }
        case "undo": {
          const steps = Math.max(1, Math.min(50, Math.round(req.steps ?? 1)));
          if (req.target === "landing") {
            const past = landingHistoryRef.current;
            if (!past.length) throw new Error("Nothing to undo in the landing page.");
            const count = Math.min(steps, past.length);
            for (let i = 0; i < count; i++) undoLanding();
            const prev = latestLanding.current;
            job.detail(`landing, ${count} step${count > 1 ? "s" : ""} back`);
            return { landing: prev, html: await landingFor(prev, d), background: { pattern: d.background.pattern, width: d.format.width, height: d.format.height } } satisfies LandingResult;
          }
          if (req.target === "deck") {
            const h = deckHistoryRef.current;
            const prev = h[h.length - steps] ?? h[0];
            if (!prev) throw new Error("Nothing to undo in the deck.");
            latestDeck.current = prev;
            setDeck(prev);
            setDeckHistory(h.slice(0, Math.max(0, h.length - steps)));
            setSlideAt((i) => Math.max(0, Math.min(prev.slides.length - 1, i)));
            job.detail(`deck, ${Math.min(steps, h.length)} step${steps > 1 ? "s" : ""} back`);
            const html = await deckFor(prev, d, "present");
            return { deck: prev, html, background: { pattern: d.background.pattern } } satisfies DeckResult;
          }
          const h = historyRef.current;
          const prev = h[h.length - steps] ?? h[0];
          if (!prev) throw new Error("Nothing to undo in the design.");
          latest.current = prev;
          setDesign(prev);
          setHistory(h.slice(0, Math.max(0, h.length - steps)));
          return result(prev);
        }
        case "present": {
          if (req.slide !== undefined) {
            latestSlide.current = req.slide;
            setSlideAt(req.slide);
          }
          fromMenu.current("present");
          job.detail(`from slide ${latestSlide.current + 1}`);
          return result(d);
        }
        case "clear_media": {
          if (req.what === "logo") {
            clearLogo();
            setLogoImage(null);
          } else {
            clearImage();
            setSourceImage(null);
          }
          job.detail(`${req.what} removed`);
          return result(d);
        }
        case "export_html": {
          const where = req.placement ?? (m === "avatar" ? "inline" : "page");
          const r = await embedFor({ ...d, mode: m }, where);
          job.detail(`${where} placement, ${r.width}×${r.height}`);
          return req.page ? { ...r, html: buildPage(r.html, where) } : r;
        }
        case "render_image":
        case "render_video": {
          const size = outputSize({ ...d, mode: m });
          const width = Math.round(req.width ?? size.width);
          const height = Math.round(req.height ?? (m === "avatar" && req.width ? req.width : size.height));
          if (width < 8 || height < 8 || width > 4096 || height > 4096) throw new Error("width and height must be between 8 and 4096");
          const p = d[m];
          job.detail(
            req.type === "render_image" ? `${width}×${height}` : `${width}×${height}, ${req.seconds}s at ${req.fps}fps${req.cycles > 1 ? `, ${req.cycles} loops` : ""}`,
          );
          const blob =
            req.type === "render_image"
              ? await exclusive(() => renderPng(exportRenderer(), p, width, height, p.phase))
              : await exclusive(() =>
                  renderVideo(
                    exportRenderer(),
                    p,
                    width,
                    height,
                    { format: req.format, seconds: req.seconds, fps: req.fps, cycles: req.cycles },
                    job.progress,
                  ),
                );
          return { mime: blob.type, data: await blobToBase64(blob), width, height, bytes: blob.size };
        }
      }
    },
    [commit, commitLanding, undoLanding, outputSize, acceptImage, embedFor, landingFor, deckFor, deckTheme, shuffleDeck, commitDeck],
  );

  const bridge = useBridge(handle, describe);

  const onFile = useCallback(
    (file: File | null) => {
      if (!file) return;
      acceptImage(file, file.name).then(
        () => notify(`Dithering ${file.name}`),
        (e: unknown) => notify(e instanceof Error ? e.message : "That image could not be read"),
      );
    },
    [acceptImage, notify],
  );

  const onLogoFile = useCallback(
    (file: File | null) => {
      if (!file) return;
      acceptLogo(file, file.name).then(
        () => notify(`Logo: ${file.name}`),
        (e: unknown) => notify(e instanceof Error ? e.message : "That logo could not be read"),
      );
    },
    [acceptLogo, notify],
  );
  // Drop an image anywhere, or paste one.
  useEffect(() => {
    const hasFiles = (e: DragEvent): boolean => [...(e.dataTransfer?.types ?? [])].includes("Files");
    const over = (e: DragEvent): void => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(true);
      const zone = logoZone.current;
      if (zone) {
        const r = zone.getBoundingClientRect();
        zone.classList.toggle("hot", e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom);
      }
    };
    const leave = (e: DragEvent): void => {
      if (e.relatedTarget === null) setDragging(false);
    };
    const drop = (e: DragEvent): void => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      setDragging(false);
      // In the deck, anything dropped lands on the slide in hand.
      if (deckRef.current) {
        const dt = e.dataTransfer;
        void dropOnSlide(latestSlide.current, { x: 960, y: 540, files: [...(dt?.files ?? [])], uri: "", text: "", onto: "" });
        return;
      }
      const zone = logoZone.current?.getBoundingClientRect();
      const onLogo = zone && e.clientX >= zone.left && e.clientX <= zone.right && e.clientY >= zone.top && e.clientY <= zone.bottom;
      (onLogo ? onLogoFile : onFile)(firstImage(e.dataTransfer?.files));
    };
    const paste = (e: ClipboardEvent): void => {
      if (deckRef.current && !isTyping(e.target) && e.clipboardData) {
        const d = e.clipboardData;
        e.preventDefault();
        void dropOnSlide(latestSlide.current, { x: 960, y: 540, files: [...d.files], uri: "", text: d.getData("text/plain"), onto: "" });
        return;
      }
      const file = firstImage(e.clipboardData?.files);
      if (!file || isTyping(e.target)) return;
      e.preventDefault();
      onFile(file);
    };
    window.addEventListener("dragover", over);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    window.addEventListener("paste", paste);
    return () => {
      window.removeEventListener("dragover", over);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
      window.removeEventListener("paste", paste);
    };
  }, [onFile, onLogoFile, dropOnSlide]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (isTyping(e.target)) return;
      if ((e.metaKey || e.ctrlKey) && (e.key.toLowerCase() === "z" || e.key === "y")) {
        e.preventDefault();
        const back = e.key.toLowerCase() === "z" && !e.shiftKey;
        if (deckOn) (back ? undoDeck : redoDeck)();
        else if (landingOn) (back ? undoLanding : redoLanding)();
        else (back ? undo : redo)();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "r") {
        if (deckOn) shuffleDeck();
        else if (landingOn) shuffleLanding();
        else shuffle();
      }
      else if (e.key === "s") void savePng();
      else if (e.key === "v" && progress === null) void saveVideo();
      else if (e.key === "1") showTab("avatar");
      else if (e.key === "2") showTab("background");
      else if (e.key === "3") showTab("landing");
      else if (e.key === "4") showTab("deck");
      else if (deckOn && (e.key === "ArrowRight" || e.key === "ArrowLeft")) {
        const n = latestDeck.current.slides.length;
        setSlideAt((i) => Math.max(0, Math.min(n - 1, i + (e.key === "ArrowRight" ? 1 : -1))));
      }
      else if (e.key === "p") togglePointer();
      else if (e.key === "d") toggleDither();
      else if (e.key === "i") set("invert", !params.invert);
      else if (e.key === "f") setFocus((f) => !f);
      else if (e.key === "Escape") setFocus(false);
      else if (e.key === " ") {
        e.preventDefault();
        toggleAnimate();
      } else if (e.key === "ArrowRight") stepPattern(1);
      else if (e.key === "ArrowLeft") stepPattern(-1);
      else if (e.key === "]") set("seed", (params.seed + 1) % 1000);
      else if (e.key === "[") set("seed", (params.seed + 999) % 1000);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shuffle, shuffleLanding, shuffleDeck, landingOn, deckOn, undoDeck, redoDeck, undoLanding, redoLanding, savePng, saveVideo, undo, redo, set, showTab, stepPattern, toggleAnimate, togglePointer, toggleDither, params.invert, params.seed, progress]);

  // Each pattern tile previews with the current look, so picking one is what-you-see.
  /* The right-click menu: what it holds depends on where the click landed
     and on the tab. Rebuilt every render so it always sees current state. */
  const menuFor = useRef<(target: Element | null, from?: "deck" | "landing", hit?: string, act?: (a: string) => void) => MenuItem[]>(() => []);
  menuFor.current = (target, from, hit = "", act = () => {}) => {
    const tab = deckOn ? "deck" : landingOn ? "landing" : mode;
    const go: MenuItem = {
      label: "Go to",
      items: (
        [
          ["avatar", "Avatar", "1"],
          ["background", "Background", "2"],
          ["landing", "Landing", "3"],
          ["deck", "Deck", "4"],
        ] as const
      ).map(([id, label, hint]) => ({ label, hint, checked: tab === id, run: () => showTab(id) })),
    };
    const tile = target?.closest<HTMLElement>(".slidetile[data-at]");
    if (deckOn || from === "deck" || tile) {
      const i = tile ? Number(tile.dataset.at) : latestSlide.current;
      const dk = latestDeck.current;
      const s = dk.slides[i];
      const at = (): void => {
        latestSlide.current = i;
        setSlideAt(i);
      };
      const on = (f: () => void) => () => {
        at();
        f();
      };
      const it = (label: string, a: string, danger = false): MenuItem => ({ label, danger, run: () => act(a) });
      const order: MenuItem[] = [it("Bring to front", "front"), it("Send to back", "back")];
      const element: Record<string, MenuItem[]> = {
        text: [it("Edit text", "edit"), it("Duplicate", "dup"), ...order, "-", it("Delete", "del", true)],
        image: [it("Crop", "crop"), it("Replace…", "replace"), it("Fit or fill", "fit"), it("Duplicate", "dup"), ...order, "-", it("Delete", "del", true)],
        video: [it("Crop", "crop"), it("Replace…", "replace"), it("Fit or fill", "fit"), it("Duplicate", "dup"), ...order, "-", it("Delete", "del", true)],
        draw: [it("Change colour", "color"), it("Fill", "fill"), it("Duplicate", "dup"), ...order, "-", it("Delete", "del", true)],
        embed: [it("Duplicate", "dup"), ...order, "-", it("Delete", "del", true)],
        file: [it("Duplicate", "dup"), ...order, "-", it("Delete", "del", true)],
        photo: [it("Crop", "crop"), it("Replace…", "replace"), "-", it("Remove", "del", true)],
        logo: [it("Replace…", "replace"), "-", it("Remove", "del", true)],
        frame: [it("Add photo…", "replace")],
        field: [it("Edit text", "edit"), "-", it("Delete", "del", true)],
      };
      const slideMenu: MenuItem[] = [
        { label: "Present from this slide", run: on(() => void openDeck(false)) },
        "-",
        { label: "Add slide after", items: KIND_IDS.map((k) => ({ label: kindOf(k).label, run: () => addSlide(k, i + 1) })) },
        { label: "Change kind", items: KIND_IDS.map((k) => ({ label: kindOf(k).label, checked: s?.kind === k, run: on(() => changeKind(k)) })) },
        { label: "Duplicate slide", run: on(duplicateSlide) },
        { label: s?.skip ? "Include slide" : "Skip slide", run: on(() => changeSlide({ skip: !s?.skip })) },
        { label: "Move earlier", disabled: i === 0, run: on(() => moveSlide(-1)) },
        { label: "Move later", disabled: i >= dk.slides.length - 1, run: on(() => moveSlide(1)) },
        { label: "Delete slide", danger: true, disabled: dk.slides.length <= 1, run: on(removeSlide) },
        "-",
        { label: "Randomize look", hint: "R", run: shuffleDeck },
        { label: "Undo", hint: "⌘Z", disabled: !deckHistory.length, run: undoDeck },
        "-",
        { label: "Save as PDF…", run: () => void openDeck(true) },
        { label: "Download deck HTML", run: () => void downloadDeck() },
        { label: "Save deck file…", run: () => void saveDeckFile() },
        { label: "Open deck file…", run: () => void openDeckFile() },
        "-",
        go,
      ];
      return element[hit] ? [...(element[hit] as MenuItem[]), "-", { label: "Slide", items: slideMenu }] : slideMenu;
    }
    if (landingOn || from === "landing") {
      return [
        ...(hit === "element"
          ? ([{ label: "Select parent", run: () => act("parent") }, { label: "Delete element", danger: true, run: () => act("delete") }, "-"] as MenuItem[])
          : hit
            ? ([{ label: "Delete", danger: true, run: () => commitLanding(applyEdit(latestLanding.current, { dither: "remove", id: hit })) }, "-"] as MenuItem[])
            : []),
        { label: "Randomize", hint: "R", run: shuffleLanding },
        "-",
        { label: "Open page", run: () => void openLanding() },
        { label: "Copy page HTML", run: () => void copyLanding() },
        { label: "Download page HTML", run: () => void downloadLanding() },
        "-",
        go,
      ];
    }
    const pattern = target?.closest<HTMLElement>("[data-pattern]")?.dataset.pattern as PatternId | undefined;
    if (pattern) {
      const label = PATTERNS.find((x) => x.id === pattern)?.label ?? pattern;
      return [
        { label: `Use ${label}`, checked: params.pattern === pattern, run: () => set("pattern", pattern) },
        {
          label: `Randomize with ${label}`,
          run: () => {
            const d = latest.current;
            const keep = { pattern, ...Object.fromEntries(LOGO_KEYS.map((k) => [k, d[d.mode][k]])) } as Partial<Params>;
            commit({ ...d, [d.mode]: randomize(Math.floor(Math.random() * 2 ** 31), keep, d.mode) });
          },
        },
        ...(pattern === "image" ? (["-", { label: image ? "Replace image…" : "Choose image…", run: pick }] as MenuItem[]) : []),
      ];
    }
    const variation = target?.closest<HTMLElement>("[data-variation]")?.dataset.variation;
    const v = variation ? variations.find((x) => encode(x) === variation) : undefined;
    return [
      ...(v ? ([{ label: "Use this variation", run: () => commit({ ...design, [mode]: v }) }, "-"] as MenuItem[]) : []),
      { label: "Randomize", hint: "R", run: shuffle },
      { label: "Undo", hint: "⌘Z", disabled: !history.length, run: undo },
      "-",
      { label: "Save PNG", hint: "S", run: () => void savePng() },
      { label: "Copy PNG", run: () => void copyPng() },
      { label: "Save video", hint: "V", disabled: progress !== null, run: () => void saveVideo() },
      { label: "Copy embed HTML", run: () => void copyHtml() },
      ...(desktop ? [] : ([{ label: "Copy link", run: copyLink }] as MenuItem[])),
      "-",
      ...(logo
        ? ([
            { label: "Show logo", checked: params.logo, run: () => set("logo", !params.logo) },
            { label: "Replace logo…", run: () => logoPicker.current?.click() },
            { label: "Remove logo", danger: true, run: clearLogo },
          ] as MenuItem[])
        : ([{ label: "Add a logo…", run: () => logoPicker.current?.click() }] as MenuItem[])),
      { label: "Dither an image…", run: pick },
      "-",
      { label: "Pattern", items: PATTERNS.map((x) => ({ label: x.label, checked: params.pattern === x.id, run: () => set("pattern", x.id) })) },
      { label: params.animate ? "Pause" : "Play", hint: "Space", run: toggleAnimate },
      { label: "Dither", hint: "D", checked: params.ditherMode !== "none", run: toggleDither },
      { label: "Invert", hint: "I", checked: params.invert, run: () => set("invert", !params.invert) },
      { label: "Focus mode", hint: "F", checked: focus, run: () => setFocus((f) => !f) },
      "-",
      go,
    ];
  };

  const copyPng = useCallback(async () => {
    const d = latest.current;
    const { width, height } = outputSize(d);
    const p = d[d.mode];
    try {
      const blob = await exclusive(() => renderPng(exportRenderer(), p, width, height, p.phase));
      await clipboardPng(blob);
      notify(`Copied ${width}×${height} PNG`);
    } catch {
      notify("Clipboard unavailable");
    }
  }, [outputSize, notify]);

  // The desktop app's menu bar.
  const fromMenu = useRef<(id: string) => void>(() => {});
  fromMenu.current = (id) => {
    if (id.startsWith("tab-")) showTab(id.slice(4) as Mode | "landing" | "deck");
    else if (id === "open-deck") void openDeckFile();
    else if (id === "save-deck") void saveDeckFile();
    else if (id === "save-png") void savePng();
    else if (id === "deck-html") void downloadDeck();
    else if (id === "deck-pdf") void openDeck(true);
    else if (id === "present") void openDeck(false);
    else if (id === "randomize") (deckOn ? shuffleDeck : landingOn ? shuffleLanding : shuffle)();
  };
  useEffect(() => onMenu((id) => fromMenu.current(id)), []);

  // Right-click anywhere but a text field opens the studio's menu; previews
  // send theirs up as a message, from inside their frames.
  const closeMenu = useCallback(() => setMenu(null), []);
  useEffect(() => {
    const open = (e: MouseEvent): void => {
      if (isTyping(e.target)) return;
      e.preventDefault();
      setMenu({ x: e.clientX, y: e.clientY, items: menuFor.current(e.target as Element) });
    };
    const fromFrame = (e: MessageEvent): void => {
      const m = e.data as { dither?: unknown; x?: unknown; y?: unknown; from?: unknown; hit?: unknown };
      if (e.origin !== "null" || m?.dither !== "menu" || typeof m.x !== "number" || typeof m.y !== "number") return;
      const frame = [...document.querySelectorAll("iframe")].find((f) => f.contentWindow === e.source);
      if (!frame) return;
      const r = frame.getBoundingClientRect();
      const k = r.width / (frame.offsetWidth || r.width);
      const act = (a: string): void => frame.contentWindow?.postMessage({ dither: m.from === "landing" ? "element-do" : "deck-do", a }, "*");
      setMenu({ x: r.left + m.x * k, y: r.top + m.y * k, items: menuFor.current(frame, m.from === "landing" ? "landing" : "deck", typeof m.hit === "string" ? m.hit : "", act) });
    };
    window.addEventListener("contextmenu", open);
    window.addEventListener("message", fromFrame);
    return () => {
      window.removeEventListener("contextmenu", open);
      window.removeEventListener("message", fromFrame);
    };
  }, []);

  const tiles = useMemo(
    () => [...PATTERNS].sort((a, b) => Number(b.id === "image") - Number(a.id === "image")).map((p) => ({ ...p, params: { ...params, pattern: p.id as PatternId, shape: "square" as const, cells: Math.min(params.cells, 32) } })),
    [params],
  );

  // Variations keep the palette and dither, and roll the shape of the pattern.
  const variations = useMemo(() => {
    const r = rng(variationSeed * 7919 + params.seed);
    return Array.from({ length: VARIATIONS }, () =>
      randomize(
        Math.floor(r() * 2 ** 31),
        {
          palette: params.palette,
          ditherMode: params.ditherMode,
          ditherAmount: params.ditherAmount,
          shape: params.shape,
          background: params.background,
          transparent: params.transparent,
          cells: params.cells,
          ...(r() < 0.5 ? { pattern: params.pattern } : {}),
        },
        mode,
      ),
    );
  }, [variationSeed, params, mode]);

  const vthumb = mode === "avatar" ? { width: 64, height: 64 } : fit(out.width, out.height, 96, 64);
  const formatLabel = FORMATS.find((f) => f.id === design.format.id)?.label ?? "Custom";
  const pixel = Math.min(out.width, out.height) / params.cells;

  return (
    <div className={focus ? "app focus" : "app"}>
      <aside className="pane left">
        <header className="ph">
          <span className="mark" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="t">Dithered</span>
          <span className="p">{PATTERNS.length} patterns</span>
        </header>
        <div className="scroll">
          <div className="tiles" role="listbox" aria-label="Pattern">
            {tiles.map((t) => (
              <button
                key={t.id}
                type="button"
                role="option"
                aria-selected={t.id === params.pattern}
                data-pattern={t.id}
                className="tile"
                onClick={() => {
                  if (t.id === "image") {
                    set("pattern", "image");
                    if (!image) pick();
                  } else set("pattern", t.id);
                }}
              >
                <span className="tthumb">
                  <Thumb params={t.params} width={96} height={96} version={imageVersion} />
                  {t.id === "image" && !image ? (
                    <span className="tile-ic">
                      <Ic name="upload" size={24} />
                    </span>
                  ) : null}
                </span>
                <span>{t.label}</span>
              </button>
            ))}
          </div>
        </div>
      </aside>

      <main className="stage">
        <div className="toolbar">
          <div className="tabs">
            <Segmented<Mode | "landing" | "deck">
              label="Mode"
              value={deckOn ? "deck" : landingOn ? "landing" : mode}
              onChange={showTab}
              options={[
                { value: "avatar", label: "Avatar" },
                { value: "background", label: "Background" },
                { value: "landing", label: "Landing" },
                { value: "deck", label: "Deck" },
              ]}
            />
          </div>
          <button
            type="button"
            className="go"
            onClick={() => (deckOn ? shuffleDeck() : landingOn ? shuffleLanding() : shuffle())}
            data-tip={deckOn ? "New deck look, same slides (R)" : landingOn ? "New page composition (R)" : "Randomize (R)"}
          >
            <Ic name="dice" /> Randomize
          </button>
          <button
            type="button"
            className="go ghost icon"
            onClick={deckOn ? undoDeck : landingOn ? undoLanding : undo}
            disabled={deckOn ? deckHistory.length === 0 : landingOn ? landingHistory.length === 0 : history.length === 0}
            data-tip="Undo (⌘Z)"
            aria-label="Undo"
          >
            <Ic name="undo" />
          </button>
          <button
            type="button"
            className="go ghost icon redo"
            onClick={deckOn ? redoDeck : landingOn ? redoLanding : redo}
            disabled={deckOn ? deckFuture.length === 0 : landingOn ? landingFuture.length === 0 : future.length === 0}
            data-tip="Redo (⇧⌘Z)"
            aria-label="Redo"
          >
            <Ic name="undo" />
          </button>
          <div className="seed">
            <span>Seed</span>
            <input
              type="number"
              min={0}
              max={999}
              value={params.seed}
              onChange={(e) => set("seed", Math.max(0, Math.min(999, Number(e.target.value) || 0)))}
            />
          </div>
          <div className="quick" role="toolbar" aria-label="Quick toggles">
            <QuickToggle on={params.animate} icon={params.animate ? "pause" : "play"} label={params.animate ? "Pause" : "Animate"} keyHint="Space" onClick={toggleAnimate} />
            <QuickToggle
              on={params.interact !== "none"}
              icon={params.interact !== "none" ? "pointer" : "pointerOff"}
              label={params.interact !== "none" ? "Pointer on" : "Pointer off"}
              keyHint="P"
              onClick={togglePointer}
            />
            <QuickToggle on={params.ditherMode !== "none"} icon="dither" label={params.ditherMode !== "none" ? "Dither on" : "Dither off"} keyHint="D" onClick={toggleDither} />
            <QuickToggle on={params.invert} icon="invert" label="Invert" keyHint="I" onClick={() => set("invert", !params.invert)} />
            <QuickToggle on={focus} icon="focus" label={focus ? "Show panels" : "Focus"} keyHint="F" onClick={() => setFocus((f) => !f)} />
          </div>
          <span className="grow" />
          <AgentBadge status={bridge.status} log={bridge.log} onWatch={() => setWatching(true)} />
          <ThemeToggle value={theme.preference} onChange={theme.setPreference} />
        </div>

        <div className={`frame${bridge.status === "busy" ? " working" : ""}`} ref={area}>
          {error ? (
            <div className="error">{error}</div>
          ) : (
            <canvas
              ref={stage}
              className={`avatar ${mode}${params.interact !== "none" ? " live" : ""}`}
              style={{ width: view.width, height: view.height, display: landingOn || deckOn ? "none" : undefined }}
              aria-label={`${params.pattern} ${mode}`}
              onPointerMove={onStagePointer}
              onPointerDown={onStagePointer}
              onPointerLeave={() => {
                pointer.current.ton = 0;
                dirty.current = true;
                wakeStage.current();
              }}
              onWheel={(e) => {
                if (!params.animate || params.drive !== "scroll") return;
                scrub.current += e.deltaY * 0.004;
                dirty.current = true;
                wakeStage.current();
              }}
            />
          )}
          {landingOn && !error ? <LandingFrame html={landingHtml} device={device} selectedSection={selectedSection} selectedElement={selectedElement ? { id: selectedElement.id, node: selectedElement.node } : null} boxWidth={box.width} boxHeight={box.height} /> : null}
          {deckOn && !error ? <DeckFrame html={deckHtml} slide={slideAt} picked={picked} boxWidth={box.width} boxHeight={box.height} /> : null}
          <ActivityFeed log={bridge.log} />
          {params.pattern === "image" && !image && !error && !landingOn && !deckOn ? (
            <button type="button" className="empty" onClick={pick}>
              <Ic name="upload" size={26} />
              <strong>Drop an image</strong>
              <span>or paste it, or click to choose a file</span>
            </button>
          ) : null}
        </div>
        {landingOn ? (
          <div className="meta devices">
            <Segmented label="Device" value={device} onChange={setDevice} options={DEVICES.map((d) => ({ value: d.id, label: d.label, tip: `${d.width}×${d.height}` }))} />
          </div>
        ) : null}
        {deckOn ? (
          <div className="meta mono">
            Slide {slideAt + 1} of {deck.slides.length}
          </div>
        ) : null}
        {landingOn || deckOn ? null : (
          <div className="meta mono">
            {mode === "background" ? `${formatLabel} · ` : ""}
            {out.width}×{out.height} · {pixel >= 1 ? `${Number(pixel.toFixed(1))}px pixels` : `${params.cells} cells`} · {params.palette.length} colours ·{" "}
            {DITHERS.find((x) => x.id === params.ditherMode)?.label}
          </div>
        )}

        {deckOn ? <Filmstrip deck={deck} thumbs={thumbs} at={slideAt} onPick={setSlideAt} onAdd={(kind) => addSlide(kind, slideAt + 1)} /> : null}
        <div className="variations" hidden={deckOn}>
          <div className="vh">
            <span className="cap">Variations</span>
            <button type="button" className="go ghost sm" onClick={() => setVariationSeed((s) => s + 1)}>
              <Ic name="shuffle" size={12} /> Reroll
            </button>
          </div>
          <div className="vrow">
            {variations.map((v) => (
              <button key={encode(v)} type="button" className="vtile" data-variation={encode(v)} onClick={() => commit({ ...design, [mode]: v })} aria-label={`Use ${v.pattern} variation`}>
                <Thumb params={v} width={vthumb.width} height={vthumb.height} version={imageVersion} />
              </button>
            ))}
          </div>
        </div>

        {deckOn ? (
          <div className="exportbar">
            <span className="outsize">
              <span className="mono">{deck.slides.filter((s) => !s.skip).length} slides</span>
            </span>
            <button type="button" className="go" onClick={() => void openDeck(false)} data-tip="Present in a new tab: arrows, F fullscreen, N notes">
              <Ic name="play" /> Present
            </button>
            <button type="button" className="go" onClick={() => void openDeck(true)} data-tip="Opens the print dialog: Save as PDF, one slide per page">
              <Ic name="download" /> PDF
            </button>
            <button type="button" className="go ghost" onClick={() => void downloadDeck()} data-tip="One HTML file that presents and prints on its own">
              <Ic name="code" /> Deck HTML
            </button>
          </div>
        ) : landingOn ? (
          <div className="exportbar">
            <button type="button" className="go" onClick={() => void downloadLanding()} data-tip="Save the page as one HTML file">
              <Ic name="download" /> Page HTML
            </button>
            <button type="button" className="go ghost" onClick={() => void copyLanding()} data-tip="Copy the page's HTML">
              <Ic name="code" /> Copy
            </button>
            <button type="button" className="go ghost icon" onClick={() => void openLanding()} data-tip="Open in a new tab" aria-label="Open in a new tab">
              <Ic name="link" />
            </button>
          </div>
        ) : (
          <div className="exportbar">
            {mode === "avatar" ? (
              <Segmented
                label="Export size"
                value={avatarSize}
                onChange={setAvatarSize}
                options={AVATAR_SIZES.map((s) => ({
                  value: s,
                  label: s === "native" ? params.cellStyle === "ascii" ? "Glyph" : "1:1" : s,
                  tip: s === "native" ? params.cellStyle === "ascii" ? `Character resolution (${nativeAvatarSide(params)}px, up to 4096px)` : `One pixel per cell (${params.cells}px)` : `${s}px`,
                }))}
              />
            ) : (
              <span className="outsize">
                <AspectGlyph width={out.width} height={out.height} />
                <span className="mono">
                  {out.width}×{out.height}
                </span>
              </span>
            )}
            <button type="button" className="go" onClick={() => void savePng()} data-tip="Save PNG (S)">
              <Ic name="download" /> PNG
            </button>
            {progress === null ? (
              <button type="button" className="go" onClick={() => void saveVideo()} data-tip="Save looping video (V)">
                <Ic name="film" /> {video.format.toUpperCase()}
              </button>
            ) : (
              <button type="button" className="go ghost progress" onClick={() => abort.current?.abort()} data-tip="Cancel">
                <i style={{ width: `${Math.round(progress * 100)}%` }} />
                <span className="mono">{Math.round(progress * 100)}%</span>
              </button>
            )}
            <button type="button" className="go ghost" onClick={() => void copyHtml()} data-tip="Live snippet for any web page">
              <Ic name="code" /> HTML
            </button>
            {desktop ? null : (
            <button type="button" className="go ghost icon" onClick={copyLink} data-tip="Copy share link" aria-label="Copy share link">
              <Ic name="link" />
            </button>
            )}
          </div>
        )}
      </main>

      <aside className="pane right">
        <header className="ph">
          <span className="t">{deckOn ? "Deck" : landingOn ? "Landing" : mode === "avatar" ? "Avatar" : "Background"}</span>
          <span className="p mono">{params.pattern}</span>
          <button
            type="button"
            className="go ghost sm"
            onClick={() => commit({ ...design, [mode]: { ...(mode === "avatar" ? DEFAULTS : BACKGROUND_DEFAULTS), pattern: params.pattern } })}
          >
            Reset
          </button>
        </header>
        <div className="scroll">
          {deckOn ? (
            <>
              <DeckPanel
                deck={deck}
                at={slideAt}
                version={imageVersion}
                onTemplate={deckTemplate}
                onTheme={deckTheme}
                onChange={changeDeck}
                onSlide={changeSlide}
                onMove={moveSlide}
                onDuplicate={duplicateSlide}
                onRemove={removeSlide}
                onKind={changeKind}
                onTokensFromPalette={deckTokensFromPalette}
                onFaces={() => void facesFromAvatar()}
                onPlace={({ files, link, text }) => {
                  if (text) return void deckOp({ dither: "deck-op", slide: latestSlide.current, op: "add", edit: true, extra: { type: "text", x: 760, y: 470, text } });
                  void dropOnSlide(latestSlide.current, { x: 960, y: 540, files: files ?? [], uri: link ?? "", text: "", onto: "" });
                }}
                onUnplace={(id) => void deckOp({ dither: "deck-op", slide: latestSlide.current, op: "remove", id })}
              />
            </>
          ) : null}
          {landingOn ? (
            <>
              <LandingPanel
                landing={landing}
                version={imageVersion}
                onPreset={landingPreset}
                onChange={changeLanding}
                onTokensFromPalette={landingTokensFromPalette}
                onSection={sectionOperation}
                selectedSection={selectedSection}
                onSelectSection={selectLandingSection}
                selectedElement={selectedElement}
                onElementChange={changeLandingElement}
                onSelectElement={selectLandingElement}
                onVariant={variantOperation}
              />
            </>
          ) : null}
          {params.pattern === "image" ? (
            <ImagePanel image={image} params={params} set={set} onPick={pick} onClear={clearImage} onImport={importImage} />
          ) : null}
          {!landingOn && !deckOn ? (
            <LogoPanel logo={logo} params={params} set={set} onPick={() => logoPicker.current?.click()} onDropFile={onLogoFile} onClear={clearLogo} onImport={importLogo} />
          ) : null}
          {mode === "background" ? (
            <>
              <PresetsPanel
                format={design.format}
                current={params}
                version={imageVersion}
                onApply={(preset) => commit({ ...design, background: applyPreset(preset) })}
              />
              <FormatPanel format={design.format} onChange={(format) => setDesign((d) => ({ ...d, format }))} />
            </>
          ) : null}
          <ParamsPanel
            mode={mode}
            params={params}
            set={set}
            onExtract={image ? () => set("palette", paletteFromImage(image.bitmap, params.palette.length)) : undefined}
          />
          <InteractionPanel params={params} set={set} />
          <AdvancedPanel params={params} set={set} />
          <EmbedPanel
            placement={placement[mode]}
            onPlacement={(next) => setPlacement((pl) => ({ ...pl, [mode]: next }))}
            onCopy={() => void copyHtml()}
            onDownload={() => void downloadHtml()}
          />
          <VideoPanel options={video} onChange={setVideo} />
          <p className="keys">
            <kbd>1</kbd>
            <kbd>2</kbd>
            <kbd>3</kbd>
            <kbd>4</kbd> tab · <kbd>R</kbd> randomize · <kbd>S</kbd> PNG · <kbd>V</kbd> video · <kbd>Space</kbd> animate · <kbd>←</kbd>
            <kbd>→</kbd> pattern · <kbd>[</kbd>
            <kbd>]</kbd> seed · <kbd>P</kbd> pointer · <kbd>D</kbd> dither · <kbd>I</kbd> invert · <kbd>F</kbd> focus · <kbd>⌘Z</kbd> undo
          </p>
        </div>
      </aside>

      <input
        ref={logoPicker}
        type="file"
        accept="image/*,.svg"
        hidden
        onChange={(e) => {
          onLogoFile(firstImage(e.target.files));
          e.target.value = "";
        }}
      />
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(e) => {
          onFile(firstImage(e.target.files));
          e.target.value = "";
        }}
      />
      {dragging ? (
        <div className={`drop${landingOn || deckOn ? "" : " split"}`}>
          <div>
            <Ic name="upload" size={32} />
            <strong>{deckOn ? "Drop onto the slide" : "Drop to dither"}</strong>
                      </div>
          {landingOn || deckOn ? null : (
            <div ref={logoZone} className="logozone">
              <Ic name="image" size={28} />
              <strong>Drop as logo</strong>
                          </div>
          )}
        </div>
      ) : null}

      {watching ? (
        <AgentView
          params={params}
          width={out.width}
          height={out.height}
          label={mode === "background" ? formatLabel : "avatar"}
          status={bridge.status}
          log={bridge.log}
          version={imageVersion}
          html={deckOn ? deckHtml : landingOn ? landingHtml : undefined}
          onClose={stopWatching}
        />
      ) : null}

      {menu ? <ContextMenu at={menu} onClose={closeMenu} /> : null}

      {toast ? (
        <div className="toast" role="status">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function QuickToggle({
  on,
  icon,
  label,
  keyHint,
  onClick,
}: {
  on: boolean;
  icon: IconName;
  label: string;
  keyHint: string;
  onClick: () => void;
}): ReactElement {
  return (
    <button type="button" className="qt" aria-pressed={on} aria-label={label} data-tip={`${label} (${keyHint})`} onClick={onClick}>
      <Ic name={icon} size={15} />
    </button>
  );
}

// ---- agent activity ----

/** A request in words, for the feed. */
function describe(req: Request): string {
  const tab = "mode" in req && req.mode ? ` (${req.mode})` : "";
  switch (req.type) {
    case "get_design":
      return "Reading the design";
    case "set_design": {
      const preset = req.preset ? PRESETS.find((x) => x.id === req.preset) : undefined;
      if (req.preset) return `Applying preset ${preset?.name ?? req.preset}${tab}`;
      return `${req.reset ? "Starting over" : "Changing the design"}${tab}`;
    }
    case "randomize":
      return `Rolling a random design${tab}`;
    case "set_image":
      return `Loading ${req.name}${tab}`;
    case "set_logo":
      return `Adding the logo ${req.name}${tab}`;
    case "export_html":
      return `Exporting HTML${req.page ? " page" : ""}${tab}`;
    case "undo":
      return `Undoing in the ${req.target}`;
    case "clear_media":
      return `Removing the ${req.what}`;
    case "present":
      return "Presenting the deck";
    case "get_landing":
      return "Reading the landing page";
    case "set_landing":
      return req.reset ? "Starting a new landing page" : "Designing the landing page";
    case "export_landing":
      return "Exporting the landing page";
    case "get_deck":
      return "Reading the deck";
    case "set_deck":
      return req.template ? "Starting a deck from a template" : req.reset ? "Starting a new deck" : "Designing the deck";
    case "export_deck":
      return "Exporting the deck";
    case "render_image":
      return `Rendering PNG${tab}`;
    case "render_video":
      return `Encoding ${req.format.toUpperCase()}${tab}`;
  }
}

const SHOWN_CHANGES = 4;

function show(value: unknown): string {
  if (typeof value === "number") return String(Number(value.toFixed(2)));
  if (Array.isArray(value)) return `${value.length} colours`;
  return String(value);
}

/** What moved between two designs, e.g. "pattern noise → image, cells 64 → 96". */
function changes(before: Design, after: Design): string {
  const out: string[] = [];
  if (before.mode !== after.mode) out.push(`tab ${after.mode}`);
  if (before.format.id !== after.format.id || before.format.width !== after.format.width || before.format.height !== after.format.height) {
    out.push(`format ${after.format.width}×${after.format.height}`);
  }
  const a = before[after.mode];
  const b = after[after.mode];
  for (const key of Object.keys(b) as (keyof Params)[]) {
    if (JSON.stringify(a[key]) === JSON.stringify(b[key])) continue;
    out.push(key === "palette" ? `palette ${b.palette.join(" ")}` : `${key} ${show(a[key])} → ${show(b[key])}`);
  }
  if (out.length > SHOWN_CHANGES) return `${out.slice(0, SHOWN_CHANGES).join(", ")} +${out.length - SHOWN_CHANGES} more`;
  return out.length ? out.join(", ") : "no change";
}

/** What moved between two landing recipes, e.g. "layout left → split, headline, accent #f271de". */
function landingChanges(before: Landing, after: Landing): string {
  const out: string[] = [];
  for (const key of Object.keys(after) as (keyof Landing)[]) {
    if (key === "tokens" || key === "fonts") continue;
    if (JSON.stringify(before[key]) === JSON.stringify(after[key])) continue;
    const v = after[key];
    out.push(typeof v === "string" && v.length <= 24 && key !== "css" && key !== "html" ? `${key} ${v || "(none)"}` : key);
  }
  for (const key of Object.keys(after.fonts) as (keyof Landing["fonts"])[]) {
    if (before.fonts[key] !== after.fonts[key]) out.push(`${key} font ${after.fonts[key]}`);
  }
  for (const key of Object.keys(after.tokens) as (keyof Landing["tokens"])[]) {
    if (before.tokens[key] !== after.tokens[key]) out.push(`${key} ${show(after.tokens[key])}`);
  }
  if (out.length > SHOWN_CHANGES + 2) return `${out.slice(0, SHOWN_CHANGES + 2).join(", ")} +${out.length - SHOWN_CHANGES - 2} more`;
  return out.length ? out.join(", ") : "no change";
}

/** What moved between two decks, e.g. "slides 10 → 12, slide 6 headline, accent #f271de". */
function deckChanges(before: Deck, after: Deck): string {
  const out: string[] = [];
  if (before.slides.length !== after.slides.length) out.push(`slides ${before.slides.length} → ${after.slides.length}`);
  after.slides.forEach((s, i) => {
    const b = before.slides.find((x) => x.id === s.id);
    if (!b) return;
    const keys = (Object.keys(s) as (keyof typeof s)[]).filter((k) => JSON.stringify(s[k]) !== JSON.stringify(b[k]));
    if (keys.length) out.push(`slide ${i + 1} ${keys.join(" ")}`);
  });
  for (const key of ["company", "round", "contact", "footer", "css"] as const) if (before[key] !== after[key]) out.push(key);
  for (const key of Object.keys(after.fonts) as (keyof Deck["fonts"])[]) if (before.fonts[key] !== after.fonts[key]) out.push(`${key} font ${after.fonts[key]}`);
  for (const key of Object.keys(after.tokens) as (keyof Deck["tokens"])[]) if (before.tokens[key] !== after.tokens[key]) out.push(`${key} ${show(after.tokens[key])}`);
  if (out.length > SHOWN_CHANGES + 2) return `${out.slice(0, SHOWN_CHANGES + 2).join(", ")} +${out.length - SHOWN_CHANGES - 2} more`;
  return out.length ? out.join(", ") : "no change";
}

// Finished steps linger this long before the feed folds away.
const LINGER_MS = 6000;
const FEED_ROWS = 6;

/** Whether the feed has something fresh to show: a step running, or one just done. */
function useFresh(log: Activity[]): boolean {
  const [now, setNow] = useState(() => Date.now());
  const last = log.at(-1);
  const running = log.some((a) => a.state === "running");
  const endsAt = last ? last.started + (last.ms ?? 0) + LINGER_MS : 0;
  useEffect(() => {
    const wait = endsAt - Date.now();
    if (running || wait <= 0) return;
    const id = window.setTimeout(() => setNow(Date.now()), wait + 50);
    return () => window.clearTimeout(id);
  }, [endsAt, running]);
  return running || endsAt > now;
}

function AgentBadge({ status, log, onWatch }: { status: BridgeStatus; log: Activity[]; onWatch: () => void }): ReactElement | null {
  if (status === "offline") return null;
  const current = [...log].reverse().find((a) => a.state === "running");
  const failed = log.at(-1)?.state === "error";
  return (
    <button
      type="button"
      className={`agent ${status}${failed ? " failed" : ""}`}
      data-tip="Watch the agent's canvas"
      onClick={onWatch}
    >
      <i />
      <span className="l">{current ? current.title : "Agent"}</span>
      {log.length ? <span className="n mono">{log.length}</span> : null}
    </button>
  );
}

/** The agent's recent steps, over the preview: what it is doing, why, and what came of it. */
function ActivityFeed({ log }: { log: Activity[] }): ReactElement | null {
  const fresh = useFresh(log);
  if (!log.length || !fresh) return null;
  return (
    <ol className="feed" aria-live="polite" aria-label="Agent activity">
      {log.slice(-FEED_ROWS).map((a) => (
        <li key={a.id} className={a.state}>
          <i aria-hidden="true" />
          <div>
            <div className="t">
              <span>{a.title}</span>
              <span className="mono">
                {a.state === "running" ? (a.progress !== undefined ? `${Math.round(a.progress * 100)}%` : "…") : a.ms ? `${(a.ms / 1000).toFixed(1)}s` : ""}
              </span>
            </div>
            {a.note ? <div className="why">{a.note}</div> : null}
            {a.detail ? <div className="d mono">{a.detail}</div> : null}
            {a.state === "running" && a.progress !== undefined ? (
              <div className="bar">
                <b style={{ width: `${a.progress * 100}%` }} />
              </div>
            ) : null}
          </div>
        </li>
      ))}
    </ol>
  );
}

const THEMES: { value: ThemePreference; label: string; icon: "sun" | "system" | "moon" }[] = [
  { value: "light", label: "Light", icon: "sun" },
  { value: "system", label: "Match system", icon: "system" },
  { value: "dark", label: "Dark", icon: "moon" },
];

/** Light, system, dark: a three-way radio group, icon only. */
function ThemeToggle({ value, onChange }: { value: ThemePreference; onChange: (next: ThemePreference) => void }): ReactElement {
  return (
    <div className="ca-theme" role="radiogroup" aria-label="Theme">
      {THEMES.map((choice) => (
        <button
          key={choice.value}
          type="button"
          role="radio"
          aria-checked={value === choice.value}
          aria-label={choice.label}
          data-tip={choice.label}
          onClick={() => onChange(choice.value)}
        >
          <Ic name={choice.icon} size={13} />
        </button>
      ))}
    </div>
  );
}
