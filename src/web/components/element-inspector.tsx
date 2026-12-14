import { type ReactElement, useEffect, useRef, useState } from "react";
import type { ElementChange } from "../../core/landing/index.ts";
import { imageSourceFromFile, imageSourceFromUrl } from "../image.ts";
import { Ic, Row } from "./controls.tsx";
import { ElementInsertGroup } from "./element-insert-group.tsx";
import {
  COMMON_PROPERTIES,
  COMMON_STYLES,
  DraftField,
  decodeSvgDataUrl,
  escapeMarkup,
  type InsertPlacement,
  PropertyRow,
  RESERVED_ATTRIBUTES,
  type SelectedElement,
  VOID_ELEMENTS,
} from "./element-inspector-fields.tsx";
import { UrlImport } from "./media-field.tsx";

export { DraftField, type SelectedElement, VOID_ELEMENTS };

type Props = {
  selected: SelectedElement;
  generated?: boolean;
  onChange: (change: ElementChange) => void;
  onSelect: (node: string) => void;
};

export function ElementInspector({
  selected,
  generated = false,
  onChange,
  onSelect,
}: Props): ReactElement {
  const { info } = selected;
  const root = selected.node === "root";
  const input = useRef<HTMLInputElement>(null);
  const latest = useRef({ selected, onChange, epoch: 0 });
  const previous = latest.current.selected;
  const epoch =
    latest.current.epoch +
    (previous.id !== selected.id ||
    previous.node !== selected.node ||
    previous.revision !== selected.revision
      ? 1
      : 0);
  latest.current = { selected, onChange, epoch };

  const mounted = useRef(true);
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const isImageElement = info.tag === "img" || info.tag === "image";
  const imageAttribute = info.tag === "image" ? "href" : "src";
  const source = info.attributes[imageAttribute] ?? info.attributes["xlink:href"] ?? "";
  const isLinkElement = info.tag === "a";
  const isVoidElement = VOID_ELEMENTS[info.tag] === true;

  const loadSource = async (
    read: () => Promise<string>,
    insertSpec?: { placement: InsertPlacement; alt: string },
  ): Promise<void> => {
    if (pending.current) {
      throw new Error("Wait for the current image to finish loading.");
    }

    const target = {
      id: selected.id,
      node: selected.node,
      revision: selected.revision,
      epoch: latest.current.epoch,
    };
    const capturedAttribute = imageAttribute;
    pending.current = true;
    setBusy(true);
    setError("");

    try {
      const src = await read();
      if (!mounted.current) {
        return;
      }

      const current = latest.current.selected;
      if (
        current.id !== target.id ||
        current.node !== target.node ||
        current.revision !== target.revision ||
        latest.current.epoch !== target.epoch
      ) {
        throw new Error(
          "The selection or section changed while this image loaded. Load the image again for the current element.",
        );
      }

      latest.current.onChange(
        insertSpec
          ? {
              kind: "insert",
              where: insertSpec.placement,
              html: `<img src="${escapeMarkup(src)}" alt="${escapeMarkup(insertSpec.alt)}">`,
            }
          : { kind: "attributes", values: { [capturedAttribute]: src } },
      );
    } finally {
      pending.current = false;
      if (mounted.current) {
        setBusy(false);
      }
    }
  };

  const reportError = (cause: unknown): void => {
    if (mounted.current) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Could not load this image. Choose another file or image URL.",
      );
    }
  };

  const attributes = Object.entries(info.attributes).filter(([name]) => !RESERVED_ATTRIBUTES[name]);
  const customStyles = Object.entries(info.style).filter(
    ([property]) => !COMMON_PROPERTIES[property],
  );

  return (
    <div className="element-inspector">
      <nav className="element-breadcrumb" aria-label="Selected element ancestors">
        {!root && !info.ancestors.some((ancestor) => ancestor.node === "root") ? (
          <button type="button" onClick={() => onSelect("root")}>
            Section
          </button>
        ) : null}
        {info.ancestors.map((ancestor) => (
          <button
            key={ancestor.node}
            type="button"
            title={ancestor.label}
            onClick={() => onSelect(ancestor.node)}
          >
            {ancestor.node === "root" ? "Section" : ancestor.tag}
          </button>
        ))}
        <span aria-current="location">{root ? "Section" : info.tag}</span>
      </nav>
      <p className="hint">
        {root
          ? "Insert into this section, or select an element on the canvas to edit it."
          : "Double-click text on the canvas to write with paragraphs, lists and links. Select a parent above to edit its container."}
      </p>
      {!root ? (
        <Row>
          {info.ancestors.length > 0 ? (
            <button
              type="button"
              className="go ghost sm"
              onClick={() => onSelect(info.ancestors.at(-1)?.node ?? "root")}
            >
              Select parent
            </button>
          ) : null}
          <button
            type="button"
            className="go ghost sm danger"
            onClick={() => onChange({ kind: "remove" })}
          >
            <Ic name="x" size={12} /> Delete {info.tag}
          </button>
        </Row>
      ) : null}
      {isImageElement ? (
        <div className="inspector-group">
          <UrlImport
            key={epoch}
            label="Image URL"
            onImport={(value) => loadSource(() => imageSourceFromUrl(value))}
          />
          <DraftField
            label="Image description (alt)"
            value={info.attributes["alt"] ?? info.attributes["aria-label"] ?? ""}
            onCommit={(value) =>
              onChange({
                kind: "attributes",
                values: { [info.tag === "img" ? "alt" : "aria-label"]: value },
              })
            }
          />
          <button
            type="button"
            className="go ghost sm"
            disabled={busy}
            onClick={() => input.current?.click()}
          >
            <Ic name="upload" size={12} /> {busy ? "Loading image" : "Replace from file"}
          </button>
          <input
            ref={input}
            type="file"
            accept="image/*"
            hidden
            aria-label="Replace selected image from file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) {
                void loadSource(() => imageSourceFromFile(file)).catch(reportError);
              }
            }}
          />
          {source.toLowerCase().startsWith("data:image/svg+xml") ? (
            <>
              <button
                type="button"
                className="go ghost sm"
                onClick={() => {
                  try {
                    setError("");
                    onChange({ kind: "html", html: decodeSvgDataUrl(source) });
                  } catch (cause) {
                    setError(cause instanceof Error ? cause.message : "Could not decode SVG.");
                  }
                }}
              >
                Inline SVG to edit diagram
              </button>
              <p className="hint">
                Converts this image into editable SVG elements. Select its shapes or text on the
                canvas.
              </p>
            </>
          ) : null}
        </div>
      ) : null}
      {isLinkElement ? (
        <div className="inspector-group">
          <DraftField
            label="Link destination"
            value={info.attributes["href"] ?? ""}
            onCommit={(value) => onChange({ kind: "attributes", values: { href: value.trim() } })}
          />
          <DraftField
            label="Link label (plain text)"
            value={info.text}
            onCommit={(value) => onChange({ kind: "text", value })}
          />
          <DraftField
            label="Link title"
            value={info.attributes["title"] ?? ""}
            onCommit={(value) => onChange({ kind: "attributes", values: { title: value || null } })}
          />
        </div>
      ) : null}
      {!isVoidElement && !root && !isLinkElement ? (
        <DraftField
          label="Text (replaces child content)"
          value={info.text}
          area={3}
          onCommit={(value) => onChange({ kind: "text", value })}
          action="Replace text"
        />
      ) : null}
      {!root || !generated ? (
        <details className="authoring-details">
          <summary>{root ? "Section HTML" : "Element HTML"}</summary>
          <p className="hint">
            {root
              ? "Replaces this section’s contents only."
              : "Replaces this element and its subtree. Keep data-content-key attributes when making reusable layouts."}
          </p>
          <DraftField
            label={root ? "Section content HTML" : "Selected element HTML"}
            value={info.html}
            area={8}
            onCommit={(html) => onChange({ kind: "html", html })}
            action="Replace HTML"
          />
        </details>
      ) : null}
      {!root ? (
        <details className="authoring-details">
          <summary>Attributes</summary>
          {attributes.map(([name, value]) => (
            <PropertyRow
              key={name}
              kind="Attribute"
              name={name}
              value={value}
              onApply={(next, content) =>
                onChange({
                  kind: "attributes",
                  values: { ...(next !== name ? { [name]: null } : {}), [next]: content },
                })
              }
              onRemove={() => onChange({ kind: "attributes", values: { [name]: null } })}
            />
          ))}
          <PropertyRow
            kind="Attribute"
            name=""
            value=""
            onApply={(name, value) => onChange({ kind: "attributes", values: { [name]: value } })}
          />
        </details>
      ) : null}
      <details className="authoring-details">
        <summary>{root ? "Section layout & style" : "Local layout & style"}</summary>
        <p className="hint">
          Blank values inherit the page style. These controls affect only{" "}
          {root ? "this section" : "this element"}.
        </p>
        <div className="style-fields">
          {COMMON_STYLES.map(([property, label, placeholder]) => (
            <DraftField
              key={property}
              label={label}
              value={info.style[property] ?? ""}
              placeholder={placeholder}
              onCommit={(value) =>
                onChange({ kind: "style", values: { [property]: value || null } })
              }
            />
          ))}
        </div>
        {customStyles.map(([name, value]) => (
          <PropertyRow
            key={name}
            kind="Style property"
            name={name}
            value={value}
            onApply={(next, content) =>
              onChange({
                kind: "style",
                values: { ...(next !== name ? { [name]: null } : {}), [next]: content || null },
              })
            }
            onRemove={() => onChange({ kind: "style", values: { [name]: null } })}
          />
        ))}
        <PropertyRow
          kind="Style property"
          name=""
          value=""
          onApply={(name, value) => onChange({ kind: "style", values: { [name]: value || null } })}
        />
      </details>
      <ElementInsertGroup
        root={root}
        isVoidElement={isVoidElement}
        busy={busy}
        onInsertChange={onChange}
        onInsertImageUrl={(url, placement, alt) =>
          loadSource(() => imageSourceFromUrl(url), { placement, alt })
        }
        onInsertImageFile={(file, placement, alt) => {
          void loadSource(() => imageSourceFromFile(file), { placement, alt }).catch(reportError);
        }}
        onReportError={reportError}
      />
      {root ? (
        <button
          type="button"
          className="go ghost sm danger"
          onClick={() => onChange({ kind: "remove" })}
        >
          <Ic name="x" size={12} /> Clear section contents
        </button>
      ) : null}
      {error ? (
        <p className="hint authoring-error" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
