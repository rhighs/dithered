import { useCallback, useRef, useState } from "react";
import type { Landing } from "../core/landing/index.ts";
import type { Design } from "../core/params.ts";
import type { StatePushMessage } from "../core/protocol.ts";
import { pushHistory } from "../core/studio-model.ts";
import type { StudioState } from "../core/studio-state.ts";

export type LandingSnapshot = {
  readonly landing: Landing;
  readonly design: Design;
};

const MAX_LANDING_STACK = 50;

export function useLandingHistory(options: {
  state: StudioState;
  getState: () => StudioState;
  updateState: (next: StudioState) => void;
  clearDesignRedo: () => void;
  queueServerPush: (patch: Omit<StatePushMessage, "type">, immediate?: boolean) => void;
  isLandingOn: () => boolean;
}) {
  const { state, getState, updateState, clearDesignRedo, queueServerPush, isLandingOn } = options;

  const [landingPast, setLandingPast] = useState<LandingSnapshot[]>([]);
  const [landingFuture, setLandingFuture] = useState<LandingSnapshot[]>([]);

  const landingPastRef = useRef(landingPast);
  landingPastRef.current = landingPast;
  const landingFutureRef = useRef(landingFuture);
  landingFutureRef.current = landingFuture;
  const lastLandingEditRef = useRef(0);
  const landingTouchedRef = useRef(false);

  const isLandingTouched = useCallback(() => landingTouchedRef.current, []);

  const markLandingTouched = useCallback(() => {
    landingTouchedRef.current = true;
  }, []);

  const resetLastLandingEdit = useCallback(() => {
    lastLandingEditRef.current = 0;
  }, []);

  const clearLandingRedo = useCallback(() => {
    landingFutureRef.current = [];
    setLandingFuture([]);
  }, []);

  const pushLandingPast = useCallback((snapshot: LandingSnapshot) => {
    const next = [...landingPastRef.current.slice(-(MAX_LANDING_STACK - 1)), snapshot];
    landingPastRef.current = next;
    setLandingPast(next);
  }, []);

  const recordLandingDesignEdit = useCallback(
    (prev: StudioState, pushSnap: boolean) => {
      if (!isLandingOn() || !pushSnap) {
        return;
      }

      pushLandingPast({ landing: prev.landing, design: prev.design });
      clearLandingRedo();
    },
    [isLandingOn, pushLandingPast, clearLandingRedo],
  );

  const recordSyncedSnapshot = useCallback(
    (prev: StudioState) => {
      pushLandingPast({ landing: prev.landing, design: prev.design });
      clearLandingRedo();
    },
    [pushLandingPast, clearLandingRedo],
  );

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

      if (pushSnap) {
        pushLandingPast({ landing: prev.landing, design: prev.design });
      }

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
    [getState, updateState, queueServerPush, clearLandingRedo, pushLandingPast],
  );

  const commitLandingWithDesign = useCallback(
    (nextDesign: Design, nextLanding: Landing) => {
      const prev = getState();
      lastLandingEditRef.current = 0;
      landingTouchedRef.current = true;
      clearLandingRedo();
      clearDesignRedo();
      pushLandingPast({ landing: prev.landing, design: prev.design });

      updateState({
        ...prev,
        design: nextDesign,
        landing: nextLanding,
        history: {
          design: pushHistory(prev.history.design, prev.design),
          landing: pushHistory(prev.history.landing, prev.landing),
        },
        revision: prev.revision + 1,
      });
      queueServerPush({ design: nextDesign, landing: nextLanding }, true);
    },
    [getState, updateState, queueServerPush, clearLandingRedo, clearDesignRedo, pushLandingPast],
  );

  const undoLanding = useCallback(() => {
    const prev = getState();
    const stacked = landingPastRef.current.at(-1);
    const fallback = !stacked ? prev.history.landing.at(-1) : undefined;
    const restored: LandingSnapshot | undefined =
      stacked ?? (fallback ? { landing: fallback, design: prev.design } : undefined);

    if (!restored) {
      return;
    }

    if (stacked) {
      const nextPast = landingPastRef.current.slice(0, -1);
      landingPastRef.current = nextPast;
      setLandingPast(nextPast);
    }

    const nextFuture = [
      ...landingFutureRef.current.slice(-(MAX_LANDING_STACK - 1)),
      { landing: prev.landing, design: prev.design },
    ];
    landingFutureRef.current = nextFuture;
    setLandingFuture(nextFuture);
    lastLandingEditRef.current = 0;
    landingTouchedRef.current = true;

    const designChanged = restored.design !== prev.design;
    const landingChanged = restored.landing !== prev.landing;

    updateState({
      ...prev,
      design: restored.design,
      landing: restored.landing,
      history: {
        design: designChanged ? prev.history.design.slice(0, -1) : prev.history.design,
        landing: landingChanged ? prev.history.landing.slice(0, -1) : prev.history.landing,
      },
      revision: prev.revision + 1,
    });
    queueServerPush(
      {
        ...(designChanged ? { design: restored.design } : {}),
        ...(landingChanged ? { landing: restored.landing } : {}),
      },
      true,
    );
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
    pushLandingPast({ landing: prev.landing, design: prev.design });
    lastLandingEditRef.current = 0;
    landingTouchedRef.current = true;

    const designChanged = restored.design !== prev.design;
    const landingChanged = restored.landing !== prev.landing;

    updateState({
      ...prev,
      design: restored.design,
      landing: restored.landing,
      history: {
        design: designChanged ? pushHistory(prev.history.design, prev.design) : prev.history.design,
        landing: landingChanged
          ? pushHistory(prev.history.landing, prev.landing)
          : prev.history.landing,
      },
      revision: prev.revision + 1,
    });
    queueServerPush(
      {
        ...(designChanged ? { design: restored.design } : {}),
        ...(landingChanged ? { landing: restored.landing } : {}),
      },
      true,
    );
  }, [getState, updateState, queueServerPush, pushLandingPast]);

  return {
    landingHistoryCount: Math.max(landingPast.length, state.history.landing.length),
    landingFutureCount: landingFuture.length,
    isLandingTouched,
    markLandingTouched,
    resetLastLandingEdit,
    clearLandingRedo,
    recordLandingDesignEdit,
    recordSyncedSnapshot,
    commitLanding,
    commitLandingWithDesign,
    undoLanding,
    redoLanding,
  };
}
