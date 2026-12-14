import type { ReactElement } from "react";
import {
  COMPONENTS,
  type Cta,
  type EditableRoot,
  LAYOUTS,
  type Landing,
  type LandingPatch,
  type Link,
  SOCIALS,
  type SocialId,
} from "../../core/landing/index.ts";
import { Row, Section, Segmented, Switch } from "../components/controls.tsx";
import { ImageSourceField } from "../components/media-field.tsx";
import { LinksField, TextField } from "./landing-fields.tsx";

const COMPONENT_REGION: Record<string, string> = {
  brand: "page:header",
  nav: "page:header",
  wordmark: "page:wordmark",
  corner1: "page:corner1",
  footer: "page:footer",
  socials: "page:footer",
  corner2: "page:corner2",
};

export function LandingRegionPanel({
  landing,
  root,
  onChange,
}: {
  landing: Landing;
  root: EditableRoot;
  onChange: (patch: LandingPatch) => void;
}): ReactElement {
  const regionComponents = COMPONENTS.filter(
    (component) => (COMPONENT_REGION[component.id] ?? "page:hero") === root.id,
  );
  const socialHref = (kind: SocialId): string | undefined =>
    landing.socials.find((entry) => entry.kind === kind)?.href;

  return (
    <>
      <Section
        title="Components"
        count={`${regionComponents.filter((component) => !landing.hidden.includes(component.id)).length} shown`}
      >
        <div className="comps">
          {regionComponents.map((component) => {
            const shown = !landing.hidden.includes(component.id);
            const placed = landing.place[component.id] !== undefined;
            return (
              <div key={component.id} className="comp">
                <Switch
                  label={component.label}
                  checked={shown}
                  onChange={(on) =>
                    onChange({
                      hidden: on
                        ? landing.hidden.filter((item) => item !== component.id)
                        : [...landing.hidden, component.id],
                    })
                  }
                />
                {placed ? (
                  <button
                    type="button"
                    className="go ghost sm"
                    data-tip="Put it back in the layout"
                    onClick={() =>
                      onChange({
                        place: Object.fromEntries(
                          Object.entries(landing.place).filter(([key]) => key !== component.id),
                        ),
                      })
                    }
                  >
                    Unpin
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
        {regionComponents.some((component) => landing.place[component.id] !== undefined) ? (
          <button
            type="button"
            className="go ghost sm"
            onClick={() =>
              onChange({
                place: Object.fromEntries(
                  Object.entries(landing.place).filter(
                    ([id]) => (COMPONENT_REGION[id] ?? "page:hero") !== root.id,
                  ),
                ),
              })
            }
          >
            Reset section positions
          </button>
        ) : null}
      </Section>

      {root.id === "page:header" && landing.regions?.corner1 === undefined ? (
        <TextField
          label="Corner, top"
          value={landing.corners[0]}
          onChange={(value) => onChange({ corners: [value, landing.corners[1]] })}
        />
      ) : null}
      {root.id === "page:footer" && landing.regions?.corner2 === undefined ? (
        <TextField
          label="Corner, bottom"
          value={landing.corners[1]}
          onChange={(value) => onChange({ corners: [landing.corners[0], value] })}
        />
      ) : null}

      {root.generated ? (
        <>
          {root.id === "page:header" ? (
            <Section title="Header">
              <TextField
                label="Brand"
                value={landing.brand}
                onChange={(brand) =>
                  onChange({
                    brand,
                    title: landing.title === landing.brand ? brand : landing.title,
                  })
                }
              />
              <ImageSourceField
                label="Header logo"
                value={
                  landing.mark === "none" || landing.mark.trim().startsWith("<svg")
                    ? ""
                    : landing.mark
                }
                revision={`${root.id}:${root.revision}`}
                onChange={(mark) => onChange({ mark: mark || "none" })}
              />
              <Row>
                <button
                  type="button"
                  className="go ghost sm"
                  aria-pressed={landing.mark === ""}
                  onClick={() => onChange({ mark: "" })}
                >
                  Default mark
                </button>
                <button
                  type="button"
                  className="go ghost sm"
                  aria-pressed={landing.mark === "none"}
                  onClick={() => onChange({ mark: "none" })}
                >
                  No mark
                </button>
              </Row>
              <LinksField<Link>
                items={landing.nav}
                max={4}
                make={() => ({ label: "Docs", href: "#" })}
                onChange={(nav) => onChange({ nav })}
              />
            </Section>
          ) : null}

          {root.id === "page:hero" ? (
            <>
              <Section
                title="Hero"
                count={LAYOUTS.find((layout) => layout.id === landing.layout)?.label}
              >
                <Segmented
                  label="Layout"
                  value={landing.layout}
                  onChange={(layout) => onChange({ layout })}
                  options={LAYOUTS.map((layout) => ({
                    value: layout.id,
                    label: layout.label,
                    tip: layout.hint,
                  }))}
                />
                <TextField
                  label="Eyebrow"
                  value={landing.eyebrow}
                  onChange={(eyebrow) => onChange({ eyebrow })}
                />
                <TextField
                  label="Headline, *stars* for accent"
                  value={landing.headline}
                  area={3}
                  onChange={(headline) => onChange({ headline })}
                />
                <TextField
                  label="Copy"
                  value={landing.sub}
                  area={3}
                  onChange={(sub) => onChange({ sub })}
                />
                <TextField
                  label="Status note"
                  value={landing.note}
                  onChange={(note) => onChange({ note })}
                />
              </Section>

              <Section title="Buttons" count={String(landing.ctas.length)}>
                <LinksField<Cta>
                  items={landing.ctas}
                  max={3}
                  make={() => ({
                    label: "Get started",
                    href: "#",
                    kind: landing.ctas.some((cta) => cta.kind === "primary")
                      ? "secondary"
                      : "primary",
                  })}
                  onChange={(ctas) => onChange({ ctas })}
                  extra={(cta, put) => (
                    <button
                      type="button"
                      className={`go sm${cta.kind === "primary" ? "" : " ghost"}`}
                      data-tip="Primary or secondary"
                      onClick={() =>
                        put({ ...cta, kind: cta.kind === "primary" ? "secondary" : "primary" })
                      }
                    >
                      {cta.kind === "primary" ? "1st" : "2nd"}
                    </button>
                  )}
                />
              </Section>
            </>
          ) : null}

          {root.id === "page:footer" ? (
            <>
              <Section title="Footer">
                <TextField
                  label="Footer"
                  value={landing.footer}
                  onChange={(footer) => onChange({ footer })}
                />
              </Section>

              <Section title="Socials" count={String(landing.socials.length)} defaultOpen={false}>
                {SOCIALS.map((social) => {
                  const href = socialHref(social.id);
                  return (
                    <div key={social.id} className="social">
                      <Switch
                        label={social.label}
                        checked={href !== undefined}
                        onChange={(on) =>
                          onChange({
                            socials: on
                              ? [...landing.socials, { kind: social.id, href: "#" }]
                              : landing.socials.filter((entry) => entry.kind !== social.id),
                          })
                        }
                      />
                      {href !== undefined ? (
                        <input
                          type="text"
                          className="mono"
                          aria-label={`${social.label} link`}
                          value={href}
                          placeholder={social.id === "email" ? "hello@…" : "https://"}
                          onChange={(event) =>
                            onChange({
                              socials: landing.socials.map((entry) =>
                                entry.kind === social.id
                                  ? { ...entry, href: event.target.value }
                                  : entry,
                              ),
                            })
                          }
                        />
                      ) : null}
                    </div>
                  );
                })}
              </Section>
            </>
          ) : null}

          {root.id === "page:wordmark" ? (
            <Section title="Wordmark">
              <TextField
                label="Wordmark text (shared brand)"
                value={landing.brand}
                onChange={(brand) =>
                  onChange({
                    brand,
                    title: landing.title === landing.brand ? brand : landing.title,
                  })
                }
              />
            </Section>
          ) : null}

          {root.id === "page:corner1" || root.id === "page:corner2" ? (
            <Section title={root.id === "page:corner1" ? "Corner, top" : "Corner, bottom"}>
              <TextField
                label="Corner text"
                value={landing.corners[root.id === "page:corner1" ? 0 : 1]}
                onChange={(value) =>
                  onChange({
                    corners:
                      root.id === "page:corner1"
                        ? [value, landing.corners[1]]
                        : [landing.corners[0], value],
                  })
                }
              />
            </Section>
          ) : null}
        </>
      ) : null}
    </>
  );
}
