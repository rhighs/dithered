import { type MutableRefObject, type ReactElement, useEffect, useRef, useState } from "react";
import { Ic } from "./controls.tsx";
import { DECK_H, DECK_W, type Deck, KIND_IDS, type SlideKind, kindOf, slideLabel } from "./deck.ts";
import { fit } from "./thumb.tsx";

/* The deck at its real 1920×1080, scaled down to fit its box, so type sizes
   behave as they will on a projector and in the PDF. The page holds every
   slide and is told which to show, so moving between slides never reloads
   it. A rebuilt page loads behind the one on screen and takes its place
   once it has painted, so edits don't blank the slide either. */

type Page = { id: number; html: string; ready: boolean };
let pageIds = 0;

export function DeckFrame({
  html,
  slide,
  picked,
  boxWidth,
  boxHeight,
}: {
  html: string;
  slide: number;
  /** The free element selected on the slide, picked again after a rebuild; `edit` opens it for typing. */
  picked: MutableRefObject<{ id: string; edit: boolean } | null>;
  boxWidth: number;
  boxHeight: number;
}): ReactElement {
  const shown = fit(DECK_W, DECK_H, Math.max(64, boxWidth), Math.max(64, boxHeight));
  // The page's tools are drawn at screen size, whatever the slide is scaled to.
  const scale = shown.width / DECK_W;
  const scaleRef = useRef(scale);
  scaleRef.current = scale;
  const [pages, setPages] = useState<Page[]>([]);
  const frames = useRef(new Map<number, HTMLIFrameElement>());
  const at = useRef(slide);
  at.current = slide;
  useEffect(() => {
    if (!html) return;
    // Keep the page on screen; a page still loading is already out of date.
    setPages((ps) => [...ps.filter((p) => p.ready).slice(-1), { id: ++pageIds, html, ready: false }]);
  }, [html]);
  useEffect(() => {
    for (const f of frames.current.values()) f.contentWindow?.postMessage({ dither: "deck-show", slide, scale }, "*");
  }, [slide, scale]);
  const done = useRef(new Set<number>());
  // Hands on the page: a rebuilt one waits. The drawing tool carries over to it.
  const busy = useRef(false);
  const tool = useRef<unknown>(null);
  const loaded = (id: number): void => {
    if (done.current.has(id)) return;
    done.current.add(id);
    const swap = (): void => {
      if (busy.current) {
        window.setTimeout(swap, 200);
        return;
      }
      const frame = frames.current.get(id);
      const p = picked.current;
      // The keys follow: the page that had them is the one being replaced.
      if (p?.edit || (document.activeElement instanceof HTMLIFrameElement && [...frames.current.values()].includes(document.activeElement))) frame?.focus();
      frame?.contentWindow?.postMessage({ dither: "deck-show", slide: at.current, now: true, scale: scaleRef.current, select: p?.id, edit: p?.edit, tool: tool.current }, "*");
      if (p) picked.current = { ...p, edit: false };
      // A beat for the art's first frame and the fonts, then swap.
      window.setTimeout(() => setPages((ps) => (ps.some((x) => x.id === id) ? ps.filter((x) => x.id >= id).map((x) => (x.id === id ? { ...x, ready: true } : x)) : ps)), 90);
    };
    swap();
  };
  // The page says when it has painted; the load event is the fallback, and can wait on a slow embed.
  useEffect(() => {
    const ready = (e: MessageEvent): void => {
      const m = e.data as { dither?: string; on?: boolean };
      if (m?.dither === "deck-busy") busy.current = Boolean(m.on);
      if (m?.dither === "deck-tool") tool.current = m;
      if (m?.dither !== "deck-ready") return;
      for (const [id, f] of frames.current) if (f.contentWindow === e.source) loaded(id);
    };
    addEventListener("message", ready);
    return () => removeEventListener("message", ready);
  });
  return (
    <div className="lframe deck" style={{ width: shown.width, height: shown.height }}>
      {pages.map((p) => (
        <iframe
          key={p.id}
          ref={(el) => {
            if (el) frames.current.set(p.id, el);
            else frames.current.delete(p.id);
          }}
          title="Slide preview"
          // Scripts for the art and the in-place editor; no same-origin, so the slide can't reach the app.
          sandbox="allow-scripts"
          srcDoc={p.html}
          onLoad={() => loaded(p.id)}
          style={{ width: DECK_W, height: DECK_H, transform: `scale(${shown.width / DECK_W})`, opacity: p.ready ? 1 : 0, zIndex: p.ready ? 1 : 0 }}
        />
      ))}
    </div>
  );
}

const THUMB_W = 144;

/** Every slide as a small still, in order: pick one, and add slides at the end. */
export function Filmstrip({
  deck,
  thumbs,
  at,
  onPick,
  onAdd,
}: {
  deck: Deck;
  /** Single-slide pages with still art and no scripts, one per slide. */
  thumbs: string[];
  at: number;
  onPick: (index: number) => void;
  onAdd: (kind: SlideKind) => void;
}): ReactElement {
  const row = useRef<HTMLDivElement>(null);
  // Keep the picked slide in view as the arrows move through the deck.
  useEffect(() => {
    row.current?.querySelector<HTMLElement>(`[data-at="${at}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [at]);
  const k = THUMB_W / DECK_W;
  return (
    <div className="variations film">
      <div className="vh">
        <span className="cap">
          Slides · {deck.slides.filter((s) => !s.skip).length}
          {deck.slides.some((s) => s.skip) ? ` of ${deck.slides.length}` : ""}
        </span>
        <label className="go ghost sm addslide">
          <Ic name="plus" size={12} /> Add slide
          <select
            aria-label="Add a slide"
            value=""
            onChange={(e) => {
              if (e.target.value) onAdd(e.target.value as SlideKind);
            }}
          >
            <option value="">Add a slide…</option>
            {KIND_IDS.map((id) => (
              <option key={id} value={id}>
                {kindOf(id).label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="vrow" ref={row}>
        {deck.slides.map((s, i) => (
          <button
            key={s.id}
            type="button"
            data-at={i}
            className={`vtile slidetile${i === at ? " on" : ""}${s.skip ? " skip" : ""}`}
            aria-pressed={i === at}
            aria-label={`Slide ${i + 1}: ${slideLabel(s)}`}
            data-tip={slideLabel(s)}
            onClick={() => onPick(i)}
          >
            <span className="sthumb" style={{ width: THUMB_W, height: Math.round(DECK_H * k) }}>
              {thumbs[i] ? <iframe title={`Slide ${i + 1}`} sandbox="" tabIndex={-1} srcDoc={thumbs[i]} style={{ width: DECK_W, height: DECK_H, transform: `scale(${k})` }} /> : null}
            </span>
            <span className="snum mono">{String(i + 1).padStart(2, "0")}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
