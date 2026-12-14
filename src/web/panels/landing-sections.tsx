import { type ReactElement, useState } from "react";
import {
  type EditableRoot,
  type ElementChange,
  inspectEditableElement,
  type Landing,
  type LandingPatch,
  type LandingSection,
  SECTION_LAYOUTS,
  type SectionLayout,
  type SectionOperation,
  type VariantOperation,
} from "../../core/landing/index.ts";
import { Ic, Row, Section, Select } from "../components/controls.tsx";
import { ElementInspector, type SelectedElement } from "../components/element-inspector.tsx";
import { SectionFields } from "./landing-fields.tsx";
import { RootSourceSection, VariantsSection } from "./landing-source.tsx";

export function LandingSectionsPanel({
  landing,
  custom,
  root,
  selected,
  selectedIndex,
  selectedSection,
  selectedElement,
  decorativeRows,
  onChange,
  onSection,
  onSelectSection,
  onElementChange,
  onSelectElement,
  onVariant,
}: {
  landing: Landing;
  custom: boolean;
  root: EditableRoot;
  selected: LandingSection | undefined;
  selectedIndex: number;
  selectedSection: string | null;
  selectedElement: SelectedElement | null;
  decorativeRows: readonly { id: string; label: string }[];
  onChange: (patch: LandingPatch) => void;
  onSection: (operation: SectionOperation) => void;
  onSelectSection: (id: string | null) => void;
  onElementChange: (change: ElementChange) => void;
  onSelectElement: (node: string) => void;
  onVariant: (operation: VariantOperation) => void;
}): ReactElement {
  const [addLayout, setAddLayout] = useState<SectionLayout>("text");
  const liveSelectedInfo =
    selectedElement?.id === root.id
      ? selectedElement.revision === root.revision
        ? selectedElement.info
        : inspectEditableElement(landing, root.id, selectedElement.node)
      : null;
  const element: SelectedElement | null =
    selectedElement && liveSelectedInfo
      ? {
          id: root.id,
          node: selectedElement.node,
          revision: root.revision,
          info: liveSelectedInfo,
        }
      : null;
  const rootInfo = inspectEditableElement(landing, root.id, "root");
  const inspectorTarget: SelectedElement | null =
    element ??
    (rootInfo ? { id: root.id, node: "root", revision: root.revision, info: rootInfo } : null);

  return (
    <>
      <Section title="Sections" count={String(landing.sections.length + 3 + decorativeRows.length)}>
        {custom ? (
          <>
            <p className="hint">
              Custom HTML replaces the hero and generated sections and disables inline editing.
              Clear it to edit this page&apos;s sections.
            </p>
            <button type="button" className="go ghost sm" onClick={() => onChange({ html: "" })}>
              Back to generated
            </button>
          </>
        ) : (
          <>
            <nav className="landing-sections" aria-label="Page sections">
              <button
                type="button"
                className="landing-section-row"
                aria-pressed={selectedSection === "page:header"}
                onClick={() => onSelectSection("page:header")}
              >
                <span>Header</span>
                <span className="lmeta">Brand & navigation</span>
              </button>
              <button
                type="button"
                className="landing-section-row"
                aria-pressed={selectedSection === null || selectedSection === "page:hero"}
                onClick={() => onSelectSection(null)}
              >
                <span>Hero</span>
                <span className="lmeta">First screen</span>
              </button>
              {landing.sections.map((section, index) => (
                <button
                  type="button"
                  key={section.id}
                  className="landing-section-row"
                  aria-pressed={selectedSection === section.id}
                  onClick={() => onSelectSection(section.id)}
                >
                  <span>{section.headline || `Section ${index + 1}`}</span>
                  <span className="lmeta">
                    {section.composition
                      ? "Custom"
                      : SECTION_LAYOUTS.find((layout) => layout.id === section.layout)?.label}
                  </span>
                </button>
              ))}
              <button
                type="button"
                className="landing-section-row"
                aria-pressed={selectedSection === "page:footer"}
                onClick={() => onSelectSection("page:footer")}
              >
                <span>Footer</span>
                <span className="lmeta">Footer & socials</span>
              </button>
              {decorativeRows.map((row) => (
                <button
                  type="button"
                  key={row.id}
                  className="landing-section-row"
                  aria-pressed={selectedSection === row.id}
                  onClick={() => onSelectSection(row.id)}
                >
                  <span>{row.label}</span>
                  <span className="lmeta">Decoration</span>
                </button>
              ))}
            </nav>
            <Select
              label="New section layout"
              value={addLayout}
              options={SECTION_LAYOUTS}
              onChange={setAddLayout}
            />
            <button
              type="button"
              className="go ghost sm"
              disabled={landing.sections.length >= 64}
              onClick={() =>
                onSection({
                  op: "add",
                  layout: addLayout,
                  ...(selected ? { after: selected.id } : {}),
                })
              }
            >
              <Ic name="plus" size={12} /> Add section
            </button>
            {selected ? (
              <>
                <Row>
                  <button
                    type="button"
                    className="go ghost sm"
                    disabled={selectedIndex === 0}
                    onClick={() =>
                      onSection({ op: "move", id: selected.id, to: selectedIndex - 1 })
                    }
                  >
                    Move up
                  </button>
                  <button
                    type="button"
                    className="go ghost sm"
                    disabled={selectedIndex === landing.sections.length - 1}
                    onClick={() =>
                      onSection({ op: "move", id: selected.id, to: selectedIndex + 1 })
                    }
                  >
                    Move down
                  </button>
                </Row>
                <Row>
                  <button
                    type="button"
                    className="go ghost sm"
                    disabled={landing.sections.length >= 64}
                    onClick={() => onSection({ op: "duplicate", id: selected.id })}
                  >
                    Duplicate section
                  </button>
                  <button
                    type="button"
                    className="go ghost sm"
                    onClick={() => {
                      onSection({ op: "remove", id: selected.id });
                      onSelectSection(null);
                    }}
                  >
                    <Ic name="x" size={12} /> Delete section
                  </button>
                </Row>
                {root.generated ? (
                  <SectionFields
                    key={selected.id}
                    section={selected}
                    revision={root.revision}
                    onChange={(patch) => {
                      if (patch.layout === "custom") {
                        onSection({ op: "compose", id: root.id, html: root.html, css: root.css });
                      } else {
                        onSection({ op: "edit", id: selected.id, patch });
                      }
                    }}
                  />
                ) : (
                  <p className="hint">
                    This section has custom content. Select any element on the canvas, or edit its
                    local source below.
                  </p>
                )}
              </>
            ) : (
              <p className="hint">
                Select any element on the canvas to change, move into its parent, or delete it.
                Header, hero and footer are editable sections too.
              </p>
            )}
          </>
        )}
      </Section>

      {!custom ? (
        <>
          <Section title="Selected element" count={element?.info.tag ?? "Section"}>
            {inspectorTarget ? (
              <ElementInspector
                key={`${inspectorTarget.id}:${inspectorTarget.node}`}
                selected={inspectorTarget}
                generated={root.generated}
                onSelect={onSelectElement}
                onChange={(change) => {
                  if (element) {
                    onElementChange(change);
                  } else {
                    onSection({ op: "element", id: root.id, node: "root", change });
                  }
                }}
              />
            ) : (
              <p className="hint">Select an element on the canvas to inspect it.</p>
            )}
          </Section>
          <RootSourceSection key={`source:${root.id}`} root={root} onSection={onSection} />
          <VariantsSection
            key={`variants:${root.id}`}
            landing={landing}
            root={root}
            selected={element}
            onVariant={onVariant}
            onSection={onSection}
          />
        </>
      ) : null}
    </>
  );
}
