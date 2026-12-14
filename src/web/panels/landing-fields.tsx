import { type ReactElement, useEffect, useId, useState } from "react";
import {
  FONTS,
  type LandingSection,
  type Link,
  SECTION_LAYOUTS,
  type SectionPatch,
  SYSTEM_FONT,
} from "../../core/landing/index.ts";
import { Ic, Select } from "../components/controls.tsx";
import { ImageSourceField } from "../components/media-field.tsx";
import { useStableKeys } from "../components/stable-keys.ts";

const FONT_OPTIONS = [
  { id: SYSTEM_FONT, label: "System" },
  ...Object.keys(FONTS).map((family) => ({ id: family, label: family })),
];

export function TextField({
  label,
  value,
  onChange,
  area,
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  area?: number | undefined;
  placeholder?: string;
}): ReactElement {
  const id = useId();

  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      {area ? (
        <textarea
          id={id}
          rows={area}
          value={value}
          placeholder={placeholder}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
        />
      ) : (
        <input
          id={id}
          type="text"
          value={value}
          placeholder={placeholder}
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
}

export function FontField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (name: string) => void;
}): ReactElement {
  const id = useId();
  const [draft, setDraft] = useState(value);

  useEffect(() => setDraft(value), [value]);

  const commit = (): void => {
    const name = draft.trim().slice(0, 60);
    setDraft(name || value);
    if (name && name !== value) {
      onChange(name);
    }
  };

  return (
    <div className="fld">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="text"
        list={`${id}-families`}
        value={draft}
        placeholder="Google Fonts family"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            setDraft(value);
          }
        }}
      />
      <datalist id={`${id}-families`}>
        {FONT_OPTIONS.map((font) => (
          <option key={font.id} value={font.id} label={font.label} />
        ))}
      </datalist>
    </div>
  );
}

export function ColourField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}): ReactElement {
  const id = useId();

  return (
    <div className="fld inline">
      <label htmlFor={id}>{label}</label>
      <span className="colour">
        <span className="mono">{value}</span>
        <input
          id={id}
          type="color"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
      </span>
    </div>
  );
}

export function LinksField<T extends Link>({
  items,
  max,
  make,
  onChange,
  extra,
}: {
  items: T[];
  max: number;
  make: () => T;
  onChange: (next: T[]) => void;
  extra?: (item: T, set: (next: T) => void) => ReactElement;
}): ReactElement {
  const keys = useStableKeys(items.length, "link");
  const put = (index: number, next: T): void => {
    onChange(items.map((item, idx) => (idx === index ? next : item)));
  };

  return (
    <div className="links">
      {items.map((item, index) => (
        <div key={keys[index]} className="link">
          <input
            type="text"
            aria-label="Label"
            value={item.label}
            placeholder="Label"
            onChange={(event) => put(index, { ...item, label: event.target.value })}
          />
          <input
            type="text"
            aria-label="Link"
            className="mono"
            value={item.href}
            placeholder="https://"
            onChange={(event) => put(index, { ...item, href: event.target.value })}
          />
          {extra?.(item, (next) => put(index, next))}
          <button
            type="button"
            className="go ghost sm"
            aria-label="Remove"
            onClick={() => onChange(items.filter((_, idx) => idx !== index))}
          >
            <Ic name="x" size={12} />
          </button>
        </div>
      ))}
      {items.length < max ? (
        <button type="button" className="go ghost sm" onClick={() => onChange([...items, make()])}>
          <Ic name="plus" size={12} /> Add
        </button>
      ) : null}
    </div>
  );
}

export function SectionFields({
  section,
  revision,
  onChange,
}: {
  section: LandingSection;
  revision: string;
  onChange: (patch: SectionPatch) => void;
}): ReactElement {
  const itemKeys = useStableKeys(section.items.length, `${section.id}-item`);
  const visual = ["split", "split-reverse", "visual", "gallery"].includes(section.layout);
  const repeated = ["columns", "steps", "faq"].includes(section.layout);
  const itemLabel =
    section.layout === "steps" ? "step" : section.layout === "faq" ? "question" : "column";

  return (
    <>
      <Select
        label="Section layout"
        value={section.layout}
        options={SECTION_LAYOUTS}
        onChange={(layout) => onChange({ layout })}
      />
      <TextField
        label={section.layout === "quote" ? "Quotation" : "Section headline"}
        value={section.headline}
        area={section.layout === "quote" ? 3 : undefined}
        onChange={(headline) => onChange({ headline })}
      />
      <TextField
        label={section.layout === "quote" ? "Attribution" : "Section body"}
        value={section.body}
        area={3}
        onChange={(body) => onChange({ body })}
      />
      {visual ? (
        <>
          <ImageSourceField
            label={section.layout === "gallery" ? "First gallery image" : "Section image"}
            value={section.image}
            revision={`${section.id}:${revision}`}
            onChange={(image) => onChange({ image })}
          />
          <TextField
            label="Image description"
            value={section.alt}
            onChange={(alt) => onChange({ alt })}
          />
        </>
      ) : null}
      {section.layout === "gallery" ? (
        <p className="hint">
          Select any gallery slot on the canvas and use Insert image in Selected element to add a
          URL or upload. Select the gallery grid to add more images. Each image becomes
          independently editable.
        </p>
      ) : null}
      {repeated ? (
        <div className="links">
          {section.items.map((item, index) => (
            <div className="fld" key={itemKeys[index]}>
              <TextField
                label={
                  section.layout === "faq"
                    ? `Question ${index + 1}`
                    : `${section.layout === "steps" ? "Step" : "Column"} ${index + 1} headline`
                }
                value={item.headline}
                onChange={(headline) =>
                  onChange({
                    items: section.items.map((entry, idx) =>
                      idx === index ? { ...entry, headline } : entry,
                    ),
                  })
                }
              />
              <TextField
                label={
                  section.layout === "faq"
                    ? `Answer ${index + 1}`
                    : `${section.layout === "steps" ? "Step" : "Column"} ${index + 1} body`
                }
                value={item.body}
                area={3}
                onChange={(body) =>
                  onChange({
                    items: section.items.map((entry, idx) =>
                      idx === index ? { ...entry, body } : entry,
                    ),
                  })
                }
              />
              <button
                type="button"
                className="go ghost sm"
                onClick={() => onChange({ items: section.items.filter((_, idx) => idx !== index) })}
              >
                <Ic name="x" size={12} /> Remove {itemLabel} {index + 1}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="go ghost sm"
            disabled={section.items.length >= 12}
            onClick={() =>
              onChange({
                items: [
                  ...section.items,
                  {
                    headline: section.layout === "faq" ? "Your question?" : `New ${itemLabel}`,
                    body: "",
                  },
                ],
              })
            }
          >
            <Ic name="plus" size={12} /> Add {itemLabel}
          </button>
        </div>
      ) : null}
    </>
  );
}
