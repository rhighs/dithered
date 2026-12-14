import { type ReactElement, useEffect, useId, useState } from "react";
import { Ic } from "./controls.tsx";

export type { SelectedElement } from "../stage/landing-editor.ts";

export const COMMON_STYLES = [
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

export const COMMON_PROPERTIES: Record<string, true> = Object.fromEntries(
  COMMON_STYLES.map(([property]) => [property, true] as const),
);

export const RESERVED_ATTRIBUTES: Record<string, true> = {
  "data-node-id": true,
  "data-section-id": true,
  style: true,
};

export const VOID_ELEMENTS: Record<string, true> = Object.fromEntries(
  [
    "area",
    "base",
    "br",
    "col",
    "embed",
    "hr",
    "img",
    "input",
    "link",
    "meta",
    "param",
    "source",
    "track",
    "wbr",
    "image",
    "path",
    "circle",
    "ellipse",
    "line",
    "polygon",
    "polyline",
    "rect",
    "use",
  ].map((tag) => [tag, true] as const),
);

export const INSERT_KINDS = [
  { id: "text", label: "Text" },
  { id: "image", label: "Image" },
  { id: "link", label: "Link" },
  { id: "container", label: "Container" },
  { id: "html", label: "HTML fragment" },
] as const;

export type InsertKind = (typeof INSERT_KINDS)[number]["id"];

export type InsertPlacement = "before" | "after" | "start" | "end";

export function escapeMarkup(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function decodeSvgDataUrl(source: string): string {
  const comma = source.indexOf(",");
  if (comma < 0 || !source.slice(0, comma).toLowerCase().startsWith("data:image/svg+xml")) {
    throw new Error("Choose an SVG image first.");
  }

  const metadata = source.slice(0, comma).toLowerCase();
  const data = source.slice(comma + 1);
  return metadata.includes(";base64")
    ? new TextDecoder().decode(Uint8Array.from(atob(data), (char) => char.charCodeAt(0)))
    : decodeURIComponent(data);
}

export function DraftField({
  label,
  value,
  onCommit,
  area,
  placeholder,
  action = "Apply",
}: {
  label: string;
  value: string;
  onCommit: (value: string) => void;
  area?: number;
  placeholder?: string;
  action?: string;
}): ReactElement {
  const id = useId();
  const [draft, setDraft] = useState(value);

  useEffect(() => setDraft(value), [value]);

  const dirty = draft !== value;

  return (
    <div className="fld authoring-draft">
      <label htmlFor={id}>{label}</label>
      {area ? (
        <textarea
          id={id}
          rows={area}
          spellCheck={false}
          value={draft}
          placeholder={placeholder}
          onChange={(event) => setDraft(event.target.value)}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={draft}
          placeholder={placeholder}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && dirty) {
              event.preventDefault();
              onCommit(draft);
            }
          }}
        />
      )}
      <button
        type="button"
        className="go ghost sm"
        disabled={!dirty}
        onClick={() => onCommit(draft)}
      >
        {action}
      </button>
    </div>
  );
}

export function PropertyRow({
  name,
  value,
  kind,
  onApply,
  onRemove,
}: {
  name: string;
  value: string;
  kind: string;
  onApply: (name: string, value: string) => void;
  onRemove?: () => void;
}): ReactElement {
  const [property, setProperty] = useState(name);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    setProperty(name);
    setDraft(value);
  }, [name, value]);

  return (
    <div className="property-row">
      <input
        type="text"
        aria-label={`${kind} name${name ? `: ${name}` : ""}`}
        placeholder={kind === "Attribute" ? "data-label" : "property"}
        value={property}
        onChange={(event) => setProperty(event.target.value)}
      />
      <input
        type="text"
        aria-label={`${kind} value${name ? `: ${name}` : ""}`}
        placeholder="Value"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
      <button
        type="button"
        className="go ghost sm"
        disabled={!property.trim() || (property === name && draft === value)}
        onClick={() => {
          onApply(property.trim(), draft);
          if (!name) {
            setProperty("");
            setDraft("");
          }
        }}
      >
        Set
      </button>
      {onRemove ? (
        <button
          type="button"
          className="go ghost icon sm"
          aria-label={`Remove ${kind.toLowerCase()} ${name}`}
          onClick={onRemove}
        >
          <Ic name="x" size={12} />
        </button>
      ) : null}
    </div>
  );
}
