import { type ReactElement, useId, useRef, useState } from "react";
import type { ElementChange } from "../../core/landing/index.ts";
import { Ic, Row, Select } from "./controls.tsx";
import {
  escapeMarkup,
  INSERT_KINDS,
  type InsertKind,
  type InsertPlacement,
} from "./element-inspector-fields.tsx";

export function ElementInsertGroup({
  root,
  isVoidElement,
  busy,
  onInsertChange,
  onInsertImageUrl,
  onInsertImageFile,
  onReportError,
}: {
  root: boolean;
  isVoidElement: boolean;
  busy: boolean;
  onInsertChange: (change: ElementChange) => void;
  onInsertImageUrl: (url: string, placement: InsertPlacement, alt: string) => Promise<void>;
  onInsertImageFile: (file: File, placement: InsertPlacement, alt: string) => void;
  onReportError: (cause: unknown) => void;
}): ReactElement {
  const id = useId();
  const fileInput = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<InsertKind>("text");
  const [where, setWhere] = useState<InsertPlacement>("end");
  const [insertText, setInsertText] = useState("");
  const [insertUrl, setInsertUrl] = useState("");
  const [insertAlt, setInsertAlt] = useState("");
  const [insertHtml, setInsertHtml] = useState("");

  const placement: InsertPlacement =
    root && (where === "before" || where === "after")
      ? "end"
      : isVoidElement && (where === "start" || where === "end")
        ? "after"
        : where;

  const placements: { id: InsertPlacement; label: string }[] = [
    ...(!root
      ? [
          { id: "before" as const, label: "Before selection" },
          { id: "after" as const, label: "After selection" },
        ]
      : []),
    ...(!isVoidElement
      ? [
          { id: "start" as const, label: "Inside, at start" },
          { id: "end" as const, label: "Inside, at end" },
        ]
      : []),
  ];

  const insertElement = async (): Promise<void> => {
    if (kind === "image") {
      await onInsertImageUrl(insertUrl, placement, insertAlt);
      return;
    }

    let html: string;
    switch (kind) {
      case "link":
        html = `<a href="${escapeMarkup(insertUrl.trim() || "#")}">${escapeMarkup(insertText || "Link")}</a>`;
        break;
      case "container":
        html = `<div>${insertText ? `<p>${escapeMarkup(insertText)}</p>` : ""}</div>`;
        break;
      case "html":
        html = insertHtml;
        break;
      default:
        html = `<p>${escapeMarkup(insertText || "New text")}</p>`;
    }

    onInsertChange({ kind: "insert", where: placement, html });
  };

  return (
    <div className="inspector-group">
      <h6>Insert element</h6>
      <Select label="Element type" value={kind} options={INSERT_KINDS} onChange={setKind} />
      <Select label="Insert position" value={placement} options={placements} onChange={setWhere} />
      {kind === "html" ? (
        <div className="fld">
          <label htmlFor={`${id}-html`}>HTML fragment</label>
          <textarea
            id={`${id}-html`}
            rows={6}
            spellCheck={false}
            value={insertHtml}
            placeholder="<figure>…</figure>"
            onChange={(event) => setInsertHtml(event.target.value)}
          />
        </div>
      ) : null}
      {kind === "text" || kind === "link" || kind === "container" ? (
        <div className="fld">
          <label htmlFor={`${id}-text`}>
            {kind === "link"
              ? "Link label"
              : kind === "container"
                ? "Initial text (optional)"
                : "Text"}
          </label>
          <textarea
            id={`${id}-text`}
            rows={3}
            value={insertText}
            onChange={(event) => setInsertText(event.target.value)}
          />
        </div>
      ) : null}
      {kind === "image" || kind === "link" ? (
        <div className="fld">
          <label htmlFor={`${id}-url`}>
            {kind === "image" ? "New image URL" : "New link destination"}
          </label>
          <input
            id={`${id}-url`}
            type="text"
            value={insertUrl}
            placeholder="https://"
            onChange={(event) => setInsertUrl(event.target.value)}
          />
        </div>
      ) : null}
      {kind === "image" ? (
        <div className="fld">
          <label htmlFor={`${id}-alt`}>New image description</label>
          <input
            id={`${id}-alt`}
            type="text"
            value={insertAlt}
            onChange={(event) => setInsertAlt(event.target.value)}
          />
        </div>
      ) : null}
      <Row>
        <button
          type="button"
          className="go ghost sm"
          disabled={
            busy ||
            (kind === "html" && !insertHtml.trim()) ||
            (kind === "image" && !insertUrl.trim())
          }
          onClick={() => {
            void insertElement().catch(onReportError);
          }}
        >
          <Ic name="plus" size={12} /> Insert {kind === "html" ? "HTML" : kind}
        </button>
        {kind === "image" ? (
          <button
            type="button"
            className="go ghost sm"
            disabled={busy}
            onClick={() => fileInput.current?.click()}
          >
            <Ic name="upload" size={12} /> {busy ? "Loading image" : "Insert from file"}
          </button>
        ) : null}
      </Row>
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        hidden
        aria-label="Insert an image from file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) {
            onInsertImageFile(file, placement, insertAlt);
          }
        }}
      />
      <p className="hint">
        Insert again to add more images or content. Each insertion is independent.
      </p>
    </div>
  );
}
