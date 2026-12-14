import { useCallback, useEffect, useRef, useState } from "react";
import {
  applyLandingPreset,
  applySectionOperation,
  applyVariantOperation,
  type ElementChange,
  getEditableRoot,
  inspectEditableElement,
  LANDING_DEFAULTS,
  type Landing,
  type LandingPatch,
  type LandingPreset,
  patchLanding,
  randomLanding,
  type SectionOperation,
  tokensFromPalette,
  type VariantOperation,
} from "../core/landing/index.ts";
import type { Design } from "../core/params.ts";
import { applyPreset, PRESETS } from "../core/presets.ts";
import type { StatePushMessage } from "../core/protocol.ts";
import { exportLanding, type StudioState } from "../core/studio-state.ts";
import { pushHistory } from "../core/studio-types.ts";
import { type SelectedElement, useLandingEditorMessages } from "./stage/landing-editor.ts";
import { getItem, setItem } from "./store.ts";
import { LANDING_KEY } from "./studio-persistence.ts";

export function useLandingActions(options: {
  state: StudioState;
  getState: () => StudioState;
  updateState: (next: StudioState) => void;
  commitDesign: (next: Design, continuous?: boolean) => void;
  queueServerPush: (patch: Omit<StatePushMessage, "type">, immediate?: boolean) => void;
  isSyncedFromServer: () => boolean;
  watching: boolean;
  notify: (message: string) => void;
}) {
  const {
    state,
    getState,
    updateState,
    commitDesign,
    queueServerPush,
    isSyncedFromServer,
    watching,
    notify,
  } = options;

  const [landingOn, setLandingOn] = useState(false);
  const [landingHtml, setLandingHtml] = useState("");
  const [landingLoaded, setLandingLoaded] = useState(false);
  const [selectedSection, setSelectedSection] = useState<string | null>(null);
  const [selectedElement, setSelectedElement] = useState<SelectedElement | null>(null);
  const [landingFuture, setLandingFuture] = useState<Landing[]>([]);

  const landingFutureRef = useRef(landingFuture);
  landingFutureRef.current = landingFuture;
  const lastLandingEditRef = useRef(0);
  const landingTouchedRef = useRef(false);

  const markLandingTouched = useCallback(() => {
    landingTouchedRef.current = true;
  }, []);

  const clearLandingRedo = useCallback(() => {
    landingFutureRef.current = [];
    setLandingFuture([]);
  }, []);

  const getLanding = useCallback(() => getState().landing, [getState]);

  const commitLanding = useCallback(
    (nextLanding: Landing, continuous = false) => {
      const prev = getState();
      if (nextLanding === prev.landing) {
        return;
      }

      const now = performance.now();
      const pushSnap =
        !continuous || !lastLandingEditRef.current || now - lastLandingEditRef.current > 700;
      lastLandingEditRef.current = continuous ? now : 0;
      landingTouchedRef.current = true;
      clearLandingRedo();

      updateState({
        ...prev,
        landing: nextLanding,
        history: pushSnap
          ? { ...prev.history, landing: pushHistory(prev.history.landing, prev.landing) }
          : prev.history,
        revision: prev.revision + 1,
      });
      queueServerPush({ landing: nextLanding }, !continuous);
    },
    [getState, updateState, queueServerPush, clearLandingRedo],
  );

  const changeLanding = useCallback(
    (patch: LandingPatch) => {
      try {
        commitLanding(patchLanding(getState().landing, patch), true);
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [getState, commitLanding, notify],
  );

  const selectLandingSection = useCallback((id: string | null) => {
    setSelectedSection(id === "page:hero" ? null : id);
    setSelectedElement(null);
  }, []);

  const selectLandingElement = useCallback(
    (node: string) => {
      const id = selectedElement?.id ?? selectedSection ?? "page:hero";
      try {
        const current = getState().landing;
        const root = getEditableRoot(current, id);
        const info = inspectEditableElement(current, id, node);
        if (info) {
          setSelectedElement({ id, node, revision: root.revision, info });
        }
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [getState, selectedElement?.id, selectedSection, notify],
  );

  const sectionOperation = useCallback(
    (operation: SectionOperation) => {
      try {
        const before = getState().landing;
        const next = applySectionOperation(before, operation);
        const continuous =
          operation.op === "edit" ||
          (operation.op === "element" &&
            ["text", "attributes", "style"].includes(operation.change.kind));
        commitLanding(next, continuous);

        if (operation.op === "compose" || operation.op === "apply-variant") {
          setSelectedElement(null);
        }

        if (operation.op === "add" || operation.op === "duplicate") {
          const added = next.sections.find(
            (section) => !before.sections.some((old) => old.id === section.id),
          );
          setSelectedSection(added?.id ?? null);
          setSelectedElement(null);
        } else if (operation.op !== "remove") {
          setSelectedSection(operation.id === "page:hero" ? null : operation.id);
        }
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [getState, commitLanding, notify],
  );

  const changeLandingElement = useCallback(
    (change: ElementChange) => {
      if (!selectedElement) {
        return;
      }

      try {
        const root = getEditableRoot(getState().landing, selectedElement.id);
        if (root.revision !== selectedElement.revision) {
          throw new Error("That selection changed. Select the element again before editing.");
        }

        sectionOperation({
          op: "element",
          id: selectedElement.id,
          node: selectedElement.node,
          change,
        });
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [getState, selectedElement, sectionOperation, notify],
  );

  const variantOperation = useCallback(
    (operation: VariantOperation) => {
      try {
        commitLanding(applyVariantOperation(getState().landing, operation));
      } catch (cause) {
        notify(cause instanceof Error ? cause.message : String(cause));
      }
    },
    [getState, commitLanding, notify],
  );

  const undoLanding = useCallback(() => {
    const prev = getState();
    const restored = prev.history.landing.at(-1);
    if (!restored) {
      return;
    }

    const nextFuture = [...landingFutureRef.current.slice(-49), prev.landing];
    landingFutureRef.current = nextFuture;
    setLandingFuture(nextFuture);
    lastLandingEditRef.current = 0;
    landingTouchedRef.current = true;

    updateState({
      ...prev,
      landing: restored,
      history: { ...prev.history, landing: prev.history.landing.slice(0, -1) },
      revision: prev.revision + 1,
    });
    queueServerPush({ landing: restored }, true);
  }, [getState, updateState, queueServerPush]);

  const redoLanding = useCallback(() => {
    const restored = landingFutureRef.current.at(-1);
    if (!restored) {
      return;
    }

    const prev = getState();
    const nextFuture = landingFutureRef.current.slice(0, -1);
    landingFutureRef.current = nextFuture;
    setLandingFuture(nextFuture);
    lastLandingEditRef.current = 0;
    landingTouchedRef.current = true;

    updateState({
      ...prev,
      landing: restored,
      history: { ...prev.history, landing: pushHistory(prev.history.landing, prev.landing) },
      revision: prev.revision + 1,
    });
    queueServerPush({ landing: restored }, true);
  }, [getState, updateState, queueServerPush]);

  const shuffleLanding = useCallback(
    (seed = Math.floor(Math.random() * 2 ** 31)) => {
      const current = getState();
      const backgrounds = PRESETS.map((preset) => ({
        id: preset.id,
        palette: applyPreset(preset).palette,
      }));
      const { landing: nextLanding, background } = randomLanding(
        current.landing,
        seed,
        backgrounds,
      );
      const bgPreset = PRESETS.find((preset) => preset.id === background);
      const nextDesign: Design = {
        ...current.design,
        mode: "background",
        background: bgPreset ? applyPreset(bgPreset) : current.design.background,
      };
      commitDesign(nextDesign);
      commitLanding(nextLanding);
    },
    [getState, commitDesign, commitLanding],
  );

  const applyLandingPresetItem = useCallback(
    (preset: LandingPreset) => {
      const current = getState();
      const bgPreset = PRESETS.find((entry) => entry.id === preset.background);
      const background = bgPreset ? applyPreset(bgPreset) : current.design.background;
      const nextDesign: Design = { ...current.design, mode: "background", background };
      commitDesign(nextDesign);
      commitLanding(applyLandingPreset(current.landing, preset, background.palette));
    },
    [getState, commitDesign, commitLanding],
  );

  const landingTokensFromPalette = useCallback(() => {
    const current = getState();
    commitLanding(
      patchLanding(current.landing, {
        tokens: tokensFromPalette(current.design.background.palette),
      }),
    );
  }, [getState, commitLanding]);

  useLandingEditorMessages({
    enabled: landingOn,
    getLanding,
    onCommitLanding: commitLanding,
    onSelectSection: setSelectedSection,
    onSelectElement: setSelectedElement,
    onError: notify,
  });

  useEffect(() => {
    let live = true;
    void getItem<unknown>(LANDING_KEY)
      .then((raw) => {
        if (
          live &&
          !landingTouchedRef.current &&
          !isSyncedFromServer() &&
          raw &&
          typeof raw === "object"
        ) {
          const restored = patchLanding(LANDING_DEFAULTS, raw as LandingPatch);
          updateState({ ...getState(), landing: restored });
        }
      })
      .catch((error) => {
        console.debug("landing storage: restore failed", error);
      })
      .finally(() => {
        if (live) {
          setLandingLoaded(true);
        }
      });

    return () => {
      live = false;
    };
  }, [getState, updateState, isSyncedFromServer]);

  useEffect(() => {
    if (!landingLoaded) {
      return;
    }

    const id = window.setTimeout(() => {
      void setItem(LANDING_KEY, state.landing)
        .then(() => localStorage.removeItem(LANDING_KEY))
        .catch(() => notify("Could not save the page. Export its HTML before closing."));
    }, 300);

    return () => window.clearTimeout(id);
  }, [state.landing, landingLoaded, notify]);

  useEffect(() => {
    if (
      selectedSection &&
      !selectedSection.startsWith("page:") &&
      !state.landing.sections.some((section) => section.id === selectedSection)
    ) {
      setSelectedSection(null);
      setSelectedElement(null);
    }
  }, [state.landing.sections, selectedSection]);

  useEffect(() => {
    if (!selectedElement) {
      return;
    }

    try {
      const root = getEditableRoot(state.landing, selectedElement.id);
      if (root.revision === selectedElement.revision) {
        return;
      }

      const info = inspectEditableElement(state.landing, root.id, selectedElement.node);
      setSelectedElement(
        info ? { id: root.id, node: selectedElement.node, revision: root.revision, info } : null,
      );
    } catch {
      setSelectedElement(null);
    }
  }, [state.landing, selectedElement]);

  useEffect(() => {
    if (!landingOn && !watching) {
      return;
    }

    let live = true;
    const id = window.setTimeout(() => {
      const html = exportLanding(state, { editor: !watching }).html;
      if (live) {
        setLandingHtml(html);
      }
    }, 150);

    return () => {
      live = false;
      window.clearTimeout(id);
    };
  }, [landingOn, watching, state]);

  return {
    landingOn,
    setLandingOn,
    landingHtml,
    selectedSection,
    setSelectedSection,
    selectedElement,
    clearSelectedElement: () => setSelectedElement(null),
    landingFutureCount: landingFuture.length,
    markLandingTouched,
    clearLandingRedo,
    getLanding,
    commitLanding,
    changeLanding,
    selectLandingSection,
    selectLandingElement,
    sectionOperation,
    changeLandingElement,
    variantOperation,
    undoLanding,
    redoLanding,
    shuffleLanding,
    applyLandingPresetItem,
    landingTokensFromPalette,
  };
}
