import { type ReactElement, useEffect, useId, useRef, useState } from "react";
import type { ElementChange, ElementInfo } from "./composition.ts";
import { Ic, Row, Select } from "./controls.tsx";
import { imageSourceFromFile, imageSourceFromUrl } from "./image.ts";
import { UrlImport } from "./mediafield.tsx";

export type SelectedElement = { id: string; node: string; revision: string; info: ElementInfo };

type Props = {
  selected: SelectedElement;
  generated?: boolean;
  onChange: (change: ElementChange) => void;
  onSelect: (node: string) => void;
};

/** Drafts commit explicitly, so a paragraph, source replacement, or URL is one undo step. */
export function DraftField({ label, value, onCommit, area, placeholder, action = "Apply" }: {
  label: string; value: string; onCommit: (value: string) => void; area?: number; placeholder?: string; action?: string;
}): ReactElement {
  const id = useId();
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const dirty = draft !== value;
  return <div className="fld authoring-draft">
    <label htmlFor={id}>{label}</label>
    {area ? <textarea id={id} rows={area} spellCheck={false} value={draft} placeholder={placeholder} onChange={(event) => setDraft(event.target.value)} />
      : <input id={id} type="text" value={draft} placeholder={placeholder} onChange={(event) => setDraft(event.target.value)} onKeyDown={(event) => {
        if (event.key === "Enter" && dirty) { event.preventDefault(); onCommit(draft); }
      }} />}
    <button type="button" className="go ghost sm" disabled={!dirty} onClick={() => onCommit(draft)}>{action}</button>
  </div>;
}

function PropertyRow({ name, value, kind, onApply, onRemove }: {
  name: string; value: string; kind: string; onApply: (name: string, value: string) => void; onRemove?: () => void;
}): ReactElement {
  const [property, setProperty] = useState(name);
  const [draft, setDraft] = useState(value);
  useEffect(() => { setProperty(name); setDraft(value); }, [name, value]);
  return <div className="property-row">
    <input type="text" aria-label={`${kind} name${name ? `: ${name}` : ""}`} placeholder={kind === "Attribute" ? "data-label" : "property"} value={property} onChange={(event) => setProperty(event.target.value)} />
    <input type="text" aria-label={`${kind} value${name ? `: ${name}` : ""}`} placeholder="Value" value={draft} onChange={(event) => setDraft(event.target.value)} />
    <button type="button" className="go ghost sm" disabled={!property.trim() || (property === name && draft === value)} onClick={() => { onApply(property.trim(), draft); if (!name) { setProperty(""); setDraft(""); } }}>Set</button>
    {onRemove ? <button type="button" className="go ghost icon sm" aria-label={`Remove ${kind.toLowerCase()} ${name}`} onClick={onRemove}><Ic name="x" size={12} /></button> : null}
  </div>;
}

const COMMON_STYLES = [
  ["display", "Display", "grid, flex, block…"],
  ["grid-template-columns", "Grid columns", "repeat(2, minmax(0, 1fr))"],
  ["flex-direction", "Flex direction", "row or column"],
  ["flex-wrap", "Flex wrap", "wrap"],
  ["gap", "Gap", "1rem"],
  ["padding", "Padding", "2rem"],
  ["margin", "Margin", "0 auto"],
  ["width", "Width", "100%"],
  ["height", "Height", "auto"],
  ["max-width", "Maximum width", "64rem"],
  ["align-items", "Align items", "center"],
  ["justify-content", "Justify content", "space-between"],
  ["text-align", "Text alignment", "left"],
  ["object-fit", "Image fit", "cover"],
] as const;
const COMMON_PROPERTIES: Record<string, true> = Object.fromEntries(COMMON_STYLES.map(([property]) => [property, true] as const));
const RESERVED_ATTRIBUTES: Record<string, true> = { "data-node-id": true, "data-section-id": true, style: true };
export const VOID_ELEMENTS: Record<string, true> = Object.fromEntries(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr", "image", "path", "circle", "ellipse", "line", "polygon", "polyline", "rect", "use"].map((tag) => [tag, true] as const));
const INSERT_KINDS = [
  { id: "text", label: "Text" }, { id: "image", label: "Image" }, { id: "link", label: "Link" },
  { id: "container", label: "Container" }, { id: "html", label: "HTML fragment" },
] as const;
type InsertKind = (typeof INSERT_KINDS)[number]["id"];
type Placement = "before" | "after" | "start" | "end";

function escapeMarkup(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}


function svgMarkup(source: string): string {
  const comma = source.indexOf(",");
  if (comma < 0 || !source.slice(0, comma).toLowerCase().startsWith("data:image/svg+xml")) throw new Error("Choose an SVG image first.");
  const metadata = source.slice(0, comma).toLowerCase();
  const data = source.slice(comma + 1);
  return metadata.includes(";base64") ? new TextDecoder().decode(Uint8Array.from(atob(data), (char) => char.charCodeAt(0))) : decodeURIComponent(data);
}

export function ElementInspector({ selected, generated = false, onChange, onSelect }: Props): ReactElement {
  const { info } = selected;
  const root = selected.node === "root";
  const input = useRef<HTMLInputElement>(null);
  const insertionInput = useRef<HTMLInputElement>(null);
  const latest = useRef({ selected, onChange, epoch: 0 });
  const previous = latest.current.selected;
  const epoch = latest.current.epoch + (previous.id !== selected.id || previous.node !== selected.node || previous.revision !== selected.revision ? 1 : 0);
  latest.current = { selected, onChange, epoch };
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const [error, setError] = useState("");
  const [kind, setKind] = useState<InsertKind>("text");
  const [where, setWhere] = useState<Placement>("end");
  const [insertText, setInsertText] = useState("");
  const [insertUrl, setInsertUrl] = useState("");
  const [insertAlt, setInsertAlt] = useState("");
  const [insertHtml, setInsertHtml] = useState("");
  const id = useId();
  const image = info.tag === "img" || info.tag === "image";
  const imageAttribute = info.tag === "image" ? "href" : "src";
  const source = info.attributes[imageAttribute] ?? info.attributes["xlink:href"] ?? "";
  const link = info.tag === "a";
  const voidElement = VOID_ELEMENTS[info.tag] === true;
  const placement: Placement = root && (where === "before" || where === "after") ? "end" : voidElement && (where === "start" || where === "end") ? "after" : where;
  const placements: { id: Placement; label: string }[] = [
    ...(!root ? [{ id: "before" as const, label: "Before selection" }, { id: "after" as const, label: "After selection" }] : []),
    ...(!voidElement ? [{ id: "start" as const, label: "Inside, at start" }, { id: "end" as const, label: "Inside, at end" }] : []),
  ];
  const loadSource = async (read: () => Promise<string>, insert: boolean): Promise<void> => {
    if (pending.current) throw new Error("Wait for the current image to finish loading.");
    const target = { id: selected.id, node: selected.node, revision: selected.revision, epoch: latest.current.epoch };
    const capturedPlacement = placement;
    const capturedAlt = insertAlt;
    const capturedAttribute = imageAttribute;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      const src = await read();
      if (!mounted.current) return;
      const current = latest.current.selected;
      if (current.id !== target.id || current.node !== target.node || current.revision !== target.revision || latest.current.epoch !== target.epoch) {
        throw new Error("The selection or section changed while this image loaded. Load the image again for the current element.");
      }
      latest.current.onChange(insert
        ? { kind: "insert", where: capturedPlacement, html: `<img src="${escapeMarkup(src)}" alt="${escapeMarkup(capturedAlt)}">` }
        : { kind: "attributes", values: { [capturedAttribute]: src } });
    } finally {
      pending.current = false;
      if (mounted.current) setBusy(false);
    }
  };
  const reportError = (cause: unknown): void => {
    if (mounted.current) setError(cause instanceof Error ? cause.message : "Could not load this image. Choose another file or image URL.");
  };
  const upload = (file: File, insert: boolean): void => {
    void loadSource(() => imageSourceFromFile(file), insert).catch(reportError);
  };
  const insert = async (): Promise<void> => {
    if (kind === "image") {
      await loadSource(() => imageSourceFromUrl(insertUrl), true);
      return;
    }
    let html: string;
    switch (kind) {
      case "link": html = `<a href="${escapeMarkup(insertUrl.trim() || "#")}">${escapeMarkup(insertText || "Link")}</a>`; break;
      case "container": html = `<div>${insertText ? `<p>${escapeMarkup(insertText)}</p>` : ""}</div>`; break;
      case "html": html = insertHtml; break;
      default: html = `<p>${escapeMarkup(insertText || "New text")}</p>`;
    }
    onChange({ kind: "insert", where: placement, html });
  };
  const attributes = Object.entries(info.attributes).filter(([name]) => !RESERVED_ATTRIBUTES[name]);
  return <div className="element-inspector">
    <nav className="element-breadcrumb" aria-label="Selected element ancestors">
      {!root && !info.ancestors.some((ancestor) => ancestor.node === "root") ? <button type="button" onClick={() => onSelect("root")}>Section</button> : null}
      {info.ancestors.map((ancestor) => <button key={ancestor.node} type="button" title={ancestor.label} onClick={() => onSelect(ancestor.node)}>{ancestor.node === "root" ? "Section" : ancestor.tag}</button>)}
      <span aria-current="location">{root ? "Section" : info.tag}</span>
    </nav>
    <p className="hint">{root ? "Insert into this section, or select an element on the canvas to edit it." : "Double-click text on the canvas to write with paragraphs, lists and links. Select a parent above to edit its container."}</p>
    {!root ? <Row>
      {info.ancestors.length ? <button type="button" className="go ghost sm" onClick={() => onSelect(info.ancestors[info.ancestors.length - 1]?.node ?? "root")}>Select parent</button> : null}
      <button type="button" className="go ghost sm danger" onClick={() => onChange({ kind: "remove" })}><Ic name="x" size={12} /> Delete {info.tag}</button>
    </Row> : null}
    {image ? <div className="inspector-group">
      <UrlImport key={epoch} label="Image URL" onImport={(value) => loadSource(() => imageSourceFromUrl(value), false)} />
      <DraftField label="Image description (alt)" value={info.attributes.alt ?? info.attributes["aria-label"] ?? ""} onCommit={(value) => onChange({ kind: "attributes", values: { [info.tag === "img" ? "alt" : "aria-label"]: value } })} />
      <button type="button" className="go ghost sm" disabled={busy} onClick={() => input.current?.click()}><Ic name="upload" size={12} /> {busy ? "Loading image" : "Replace from file"}</button>
      <input ref={input} type="file" accept="image/*" hidden aria-label="Replace selected image from file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file, false); }} />
      {source.toLowerCase().startsWith("data:image/svg+xml") ? <>
        <button type="button" className="go ghost sm" onClick={() => { try { setError(""); onChange({ kind: "html", html: svgMarkup(source) }); } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not decode SVG."); } }}>Inline SVG to edit diagram</button>
        <p className="hint">Converts this image into editable SVG elements. Select its shapes or text on the canvas.</p>
      </> : null}
    </div> : null}
    {link ? <div className="inspector-group">
      <DraftField label="Link destination" value={info.attributes.href ?? ""} onCommit={(value) => onChange({ kind: "attributes", values: { href: value.trim() } })} />
      <DraftField label="Link label (plain text)" value={info.text} onCommit={(value) => onChange({ kind: "text", value })} />
      <DraftField label="Link title" value={info.attributes.title ?? ""} onCommit={(value) => onChange({ kind: "attributes", values: { title: value || null } })} />
    </div> : null}
    {!voidElement && !root && !link ? <DraftField label="Text (replaces child content)" value={info.text} area={3} onCommit={(value) => onChange({ kind: "text", value })} action="Replace text" /> : null}
    {!root || !generated ? <details className="authoring-details">
      <summary>{root ? "Section HTML" : "Element HTML"}</summary>
      <p className="hint">{root ? "Replaces this section’s contents only." : "Replaces this element and its subtree. Keep data-content-key attributes when making reusable layouts."}</p>
      <DraftField label={root ? "Section content HTML" : "Selected element HTML"} value={info.html} area={8} onCommit={(html) => onChange({ kind: "html", html })} action="Replace HTML" />
    </details> : null}
    {!root ? <details className="authoring-details">
      <summary>Attributes</summary>
      {attributes.map(([name, value]) => <PropertyRow key={name} kind="Attribute" name={name} value={value} onApply={(next, content) => onChange({ kind: "attributes", values: { ...(next !== name ? { [name]: null } : {}), [next]: content } })} onRemove={() => onChange({ kind: "attributes", values: { [name]: null } })} />)}
      <PropertyRow kind="Attribute" name="" value="" onApply={(name, value) => onChange({ kind: "attributes", values: { [name]: value } })} />
    </details> : null}
    <details className="authoring-details">
      <summary>{root ? "Section layout & style" : "Local layout & style"}</summary>
      <p className="hint">Blank values inherit the page style. These controls affect only {root ? "this section" : "this element"}.</p>
      <div className="style-fields">
        {COMMON_STYLES.map(([property, label, placeholder]) => <DraftField key={property} label={label} value={info.style[property] ?? ""} placeholder={placeholder} onCommit={(value) => onChange({ kind: "style", values: { [property]: value || null } })} />)}
      </div>
      {Object.entries(info.style).filter(([property]) => !COMMON_PROPERTIES[property]).map(([name, value]) => <PropertyRow key={name} kind="Style property" name={name} value={value} onApply={(next, content) => onChange({ kind: "style", values: { ...(next !== name ? { [name]: null } : {}), [next]: content || null } })} onRemove={() => onChange({ kind: "style", values: { [name]: null } })} />)}
      <PropertyRow kind="Style property" name="" value="" onApply={(name, value) => onChange({ kind: "style", values: { [name]: value || null } })} />
    </details>
    <div className="inspector-group">
      <h6>Insert element</h6>
      <Select label="Element type" value={kind} options={INSERT_KINDS} onChange={setKind} />
      <Select label="Insert position" value={placement} options={placements} onChange={setWhere} />
      {kind === "html" ? <div className="fld"><label htmlFor={`${id}-html`}>HTML fragment</label><textarea id={`${id}-html`} rows={6} spellCheck={false} value={insertHtml} placeholder="<figure>…</figure>" onChange={(event) => setInsertHtml(event.target.value)} /></div> : null}
      {kind === "text" || kind === "link" || kind === "container" ? <div className="fld"><label htmlFor={`${id}-text`}>{kind === "link" ? "Link label" : kind === "container" ? "Initial text (optional)" : "Text"}</label><textarea id={`${id}-text`} rows={3} value={insertText} onChange={(event) => setInsertText(event.target.value)} /></div> : null}
      {kind === "image" || kind === "link" ? <div className="fld"><label htmlFor={`${id}-url`}>{kind === "image" ? "New image URL" : "New link destination"}</label><input id={`${id}-url`} type="text" value={insertUrl} placeholder="https://" onChange={(event) => setInsertUrl(event.target.value)} /></div> : null}
      {kind === "image" ? <div className="fld"><label htmlFor={`${id}-alt`}>New image description</label><input id={`${id}-alt`} type="text" value={insertAlt} onChange={(event) => setInsertAlt(event.target.value)} /></div> : null}
      <Row>
        <button type="button" className="go ghost sm" disabled={busy || (kind === "html" && !insertHtml.trim()) || (kind === "image" && !insertUrl.trim())} onClick={() => { void insert().catch(reportError); }}><Ic name="plus" size={12} /> Insert {kind === "html" ? "HTML" : kind}</button>
        {kind === "image" ? <button type="button" className="go ghost sm" disabled={busy} onClick={() => insertionInput.current?.click()}><Ic name="upload" size={12} /> {busy ? "Loading image" : "Insert from file"}</button> : null}
      </Row>
      <input ref={insertionInput} type="file" accept="image/*" hidden aria-label="Insert an image from file" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file, true); }} />
      <p className="hint">Insert again to add more images or content. Each insertion is independent.</p>
    </div>
    {root ? <button type="button" className="go ghost sm danger" onClick={() => onChange({ kind: "remove" })}><Ic name="x" size={12} /> Clear section contents</button> : null}
    {error ? <p className="hint authoring-error" role="alert">{error}</p> : null}
  </div>;
}
