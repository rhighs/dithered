import { type ReactElement, useEffect, useId, useState } from "react";
import type {
  EditableRoot,
  Landing,
  SectionOperation,
  VariantOperation,
} from "../../core/landing/index.ts";
import { Ic, Row, Section, Select } from "../components/controls.tsx";
import { type SelectedElement, VOID_ELEMENTS } from "../components/element-inspector.tsx";

export function RootSourceSection({
  root,
  onSection,
}: {
  root: EditableRoot;
  onSection: (operation: SectionOperation) => void;
}): ReactElement {
  const [html, setHtml] = useState(root.html);
  const [css, setCss] = useState(root.css);
  const id = useId();

  useEffect(() => {
    setHtml(root.html);
    setCss(root.css);
  }, [root.html, root.css]);

  return (
    <Section
      title="Section layout & source"
      count={root.generated ? "Generated" : "Custom"}
      defaultOpen={!root.generated}
    >
      <p className="hint">
        Local HTML and CSS belong only to this section. Page fonts and colours still inherit unless
        you override them here.
      </p>
      {root.generated ? (
        <button
          type="button"
          className="go ghost sm"
          onClick={() => onSection({ op: "compose", id: root.id, html: root.html, css: root.css })}
        >
          Customize this section
        </button>
      ) : (
        <div className="fld">
          <label htmlFor={`${id}-html`}>Section HTML</label>
          <textarea
            id={`${id}-html`}
            rows={8}
            spellCheck={false}
            value={html}
            onChange={(event) => setHtml(event.target.value)}
          />
        </div>
      )}
      <div className="fld">
        <label htmlFor={`${id}-css`}>Local CSS</label>
        <textarea
          id={`${id}-css`}
          rows={6}
          spellCheck={false}
          value={css}
          placeholder=":scope { display: grid; gap: 2rem; }"
          onChange={(event) => setCss(event.target.value)}
        />
      </div>
      <button
        type="button"
        className="go ghost sm"
        disabled={html === root.html && css === root.css}
        onClick={() =>
          onSection({
            op: "compose",
            id: root.id,
            html: root.generated ? root.html : html,
            css,
          })
        }
      >
        Apply section source
      </button>
      <p className="hint">
        Applying source switches this section to custom editing. Empty HTML intentionally clears its
        content. Other sections stay unchanged.
      </p>
    </Section>
  );
}

export function VariantsSection({
  landing,
  root,
  selected,
  onVariant,
  onSection,
}: {
  landing: Landing;
  root: EditableRoot;
  selected: SelectedElement | null;
  onVariant: (operation: VariantOperation) => void;
  onSection: (operation: SectionOperation) => void;
}): ReactElement {
  const [name, setName] = useState("");
  const [saveKind, setSaveKind] = useState<"layout" | "component" | "section">("layout");
  const [where, setWhere] = useState<"before" | "after" | "start" | "end">("end");
  const id = useId();
  const variants = landing.sectionVariants ?? [];
  const node = selected?.node ?? "root";
  const isRoot = node === "root";
  const isLeaf = selected ? VOID_ELEMENTS[selected.info.tag] === true : false;
  const position =
    isRoot && (where === "before" || where === "after")
      ? "end"
      : isLeaf && (where === "start" || where === "end")
        ? "after"
        : where;

  return (
    <Section title="Saved layouts & components" count={String(variants.length)} defaultOpen={false}>
      <p className="hint">
        Save a CSS-only layout to preserve content by default. Components are independent copies,
        not linked instances.
      </p>
      <div className="fld">
        <label htmlFor={id}>Variant name</label>
        <input
          id={id}
          type="text"
          value={name}
          placeholder="Editorial two-column"
          onChange={(event) => setName(event.target.value)}
        />
      </div>
      <Select
        label="Save as"
        value={saveKind}
        options={[
          { id: "layout", label: "Layout (CSS only)" },
          { id: "component", label: "Component (selected element)" },
          { id: "section", label: "Component (whole section)" },
        ]}
        onChange={setSaveKind}
      />
      <button
        type="button"
        className="go ghost sm"
        disabled={!name.trim() || (saveKind === "component" && !selected)}
        onClick={() => {
          onVariant({
            op: "save",
            variant: {
              id: crypto.randomUUID(),
              name: name.trim(),
              css: root.css,
              ...(saveKind !== "layout"
                ? {
                    html: saveKind === "component" && selected ? selected.info.html : root.html,
                  }
                : {}),
            },
          });
        }}
      >
        Save {saveKind === "layout" ? "layout" : "component"}
      </button>
      {saveKind === "component" && !selected ? (
        <p className="hint">Select an element on the canvas first, or save the whole section.</p>
      ) : null}
      {variants.some((variant) => variant.html !== undefined) ? (
        <Select
          label="Component insert position"
          value={position}
          options={[
            ...(!isRoot
              ? [
                  { id: "before" as const, label: "Before selection" },
                  { id: "after" as const, label: "After selection" },
                ]
              : []),
            ...(!isLeaf
              ? [
                  { id: "start" as const, label: "Inside, at start" },
                  { id: "end" as const, label: "Inside, at end" },
                ]
              : []),
          ]}
          onChange={setWhere}
        />
      ) : null}
      <div className="variant-list">
        {variants.map((variant) => (
          <div className="variant-row" key={variant.id}>
            <div>
              <strong>{variant.name}</strong>
              <span className="hint">
                {variant.html === undefined ? "CSS-only layout" : "Component template"}
              </span>
            </div>
            <Row>
              <button
                type="button"
                className="go ghost sm"
                onClick={() => onSection({ op: "apply-variant", id: root.id, variant: variant.id })}
              >
                {variant.html === undefined ? "Apply layout" : "Apply preserving content"}
              </button>
              {variant.html !== undefined ? (
                <button
                  type="button"
                  className="go ghost sm"
                  onClick={() =>
                    onSection({
                      op: "insert-variant",
                      id: root.id,
                      node,
                      variant: variant.id,
                      where: position,
                    })
                  }
                >
                  Insert component
                </button>
              ) : null}
              <button
                type="button"
                className="go ghost icon sm"
                aria-label={`Delete saved variant ${variant.name}`}
                onClick={() => onVariant({ op: "remove", id: variant.id })}
              >
                <Ic name="x" size={12} />
              </button>
            </Row>
          </div>
        ))}
      </div>
      {variants.length > 0 ? (
        <p className="hint">
          Apply changes this section’s layout without dropping accepted content. Templates need
          matching data-content-key slots; if they cannot preserve content, insert a copy instead.
        </p>
      ) : (
        <p className="hint">
          Saved variants appear here. Applying one never changes your other sections.
        </p>
      )}
    </Section>
  );
}
