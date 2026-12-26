import { useCallback, useEffect, useRef, useState } from "react";
import type { Placement } from "../core/embed.ts";
import {
  BACKGROUND_DEFAULTS,
  DEFAULTS,
  type Design,
  type Format,
  LOGO_KEYS,
  type Mode,
  type Params,
  randomize,
} from "../core/params.ts";
import type { Request, StateSyncMessage } from "../core/protocol.ts";
import { pushHistory } from "../core/studio-model.ts";
import { createStudioState, type MediaAsset, type StudioState } from "../core/studio-state.ts";
import { type Job, useBridge } from "./bridge.ts";
import { describeRequest } from "./bridge-describe.ts";
import { handleBridgeRequest } from "./bridge-request.ts";
import { VIDEO_DEFAULTS, type VideoOptions } from "./export.ts";
import {
  type AvatarSize,
  hasInitialDesignHash,
  initialDesign,
  isDeepEqual,
  outputSizeFor,
  persistDesign,
} from "./studio-persistence.ts";
import { useMediaActions } from "./use-media-actions.ts";
import { useServerPush } from "./use-server-push.ts";
import { useStudioExports } from "./use-studio-exports.ts";
import { useStudioMedia } from "./use-studio-media.ts";

export function useStudioState() {
  const [state, setState] = useState<StudioState>(() =>
    createStudioState({ design: initialDesign() }),
  );
  const stateRef = useRef(state);
  stateRef.current = state;

  const [designFuture, setDesignFuture] = useState<Design[]>([]);
  const designFutureRef = useRef(designFuture);
  designFutureRef.current = designFuture;

  const [avatarSize, setAvatarSize] = useState<AvatarSize>("1024");
  const [video, setVideo] = useState<VideoOptions>(VIDEO_DEFAULTS);
  const [placement, setPlacement] = useState<Record<Mode, Placement>>({
    avatar: "inline",
    background: "page",
  });
  const [variationSeed, setVariationSeed] = useState(1);
  const [focus, setFocus] = useState(false);
  const [watching, setWatching] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const lastDesignEditRef = useRef(0);
  const hasInitialHashRef = useRef(hasInitialDesignHash());
  const syncedFromServerRef = useRef(false);
  const { queueServerPush, cancelPendingPush, pushDirect, bindPushFn } = useServerPush();

  const notify = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => setToast((current) => (current === message ? null : current)), 2200);
  }, []);

  const getState = useCallback(() => stateRef.current, []);
  const isSyncedFromServer = useCallback(() => syncedFromServerRef.current, []);

  const updateState = useCallback((next: StudioState) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const clearDesignRedo = useCallback(() => {
    designFutureRef.current = [];
    setDesignFuture([]);
  }, []);

  const applyRestoredLogo = useCallback((asset: MediaAsset) => {
    if (syncedFromServerRef.current) {
      return;
    }

    setState((current) => {
      const next: StudioState = { ...current, media: { ...current.media, logo: asset } };
      stateRef.current = next;
      return next;
    });
  }, []);

  const media = useStudioMedia({
    onRestoredLogo: applyRestoredLogo,
    isSyncedFromServer,
  });

  const commitDesign = useCallback(
    (nextDesign: Design, continuous = false) => {
      const prev = stateRef.current;
      const now = performance.now();
      const pushSnap = !continuous || now - lastDesignEditRef.current > 700;
      lastDesignEditRef.current = continuous ? now : 0;

      if (pushSnap) {
        clearDesignRedo();
      }

      updateState({
        ...prev,
        design: nextDesign,
        history: pushSnap
          ? { ...prev.history, design: pushHistory(prev.history.design, prev.design) }
          : prev.history,
        revision: prev.revision + 1,
      });
      queueServerPush({ design: nextDesign }, !continuous);
    },
    [updateState, queueServerPush, clearDesignRedo],
  );

  const setParam = useCallback(
    <K extends keyof Params>(key: K, value: Params[K]) => {
      const current = stateRef.current.design;
      commitDesign(
        { ...current, [current.mode]: { ...current[current.mode], [key]: value } },
        true,
      );
    },
    [commitDesign],
  );

  const setMode = useCallback(
    (nextMode: Mode) => {
      const prev = stateRef.current;
      const nextDesign: Design = { ...prev.design, mode: nextMode };
      updateState({ ...prev, design: nextDesign, revision: prev.revision + 1 });
      queueServerPush({ design: nextDesign }, true);
    },
    [updateState, queueServerPush],
  );

  const setFormat = useCallback(
    (format: Format) => {
      const prev = stateRef.current;
      const nextDesign: Design = { ...prev.design, format };
      clearDesignRedo();
      updateState({
        ...prev,
        design: nextDesign,
        history: { ...prev.history, design: pushHistory(prev.history.design, prev.design) },
        revision: prev.revision + 1,
      });
      queueServerPush({ design: nextDesign }, true);
    },
    [updateState, queueServerPush, clearDesignRedo],
  );

  const undoDesign = useCallback(() => {
    const prev = stateRef.current;
    const restored = prev.history.design.at(-1);
    if (!restored) {
      return;
    }

    const nextFuture = [...designFutureRef.current.slice(-49), prev.design];
    designFutureRef.current = nextFuture;
    setDesignFuture(nextFuture);
    lastDesignEditRef.current = 0;

    updateState({
      ...prev,
      design: restored,
      history: { ...prev.history, design: prev.history.design.slice(0, -1) },
      revision: prev.revision + 1,
    });
    queueServerPush({ design: restored }, true);
  }, [updateState, queueServerPush]);

  const redoDesign = useCallback(() => {
    const restored = designFutureRef.current.at(-1);
    if (!restored) {
      return;
    }

    const prev = stateRef.current;
    const nextFuture = designFutureRef.current.slice(0, -1);
    designFutureRef.current = nextFuture;
    setDesignFuture(nextFuture);
    lastDesignEditRef.current = 0;

    updateState({
      ...prev,
      design: restored,
      history: { ...prev.history, design: pushHistory(prev.history.design, prev.design) },
      revision: prev.revision + 1,
    });
    queueServerPush({ design: restored }, true);
  }, [updateState, queueServerPush]);

  const shuffle = useCallback(() => {
    const current = stateRef.current.design;
    const active = current[current.mode];
    const keep: Partial<Params> = {
      ...(active.pattern === "image" ? { pattern: "image", fit: active.fit } : {}),
      ...Object.fromEntries(LOGO_KEYS.map((key) => [key, active[key]])),
    };
    commitDesign({
      ...current,
      [current.mode]: randomize(Math.floor(Math.random() * 2 ** 31), keep, current.mode),
    });
    setVariationSeed((seed) => seed + 1);
  }, [commitDesign]);

  const resetDesign = useCallback(() => {
    const current = stateRef.current.design;
    const base = current.mode === "avatar" ? DEFAULTS : BACKGROUND_DEFAULTS;
    commitDesign({
      ...current,
      [current.mode]: { ...base, pattern: current[current.mode].pattern },
    });
  }, [commitDesign]);

  const mediaActions = useMediaActions({
    media,
    getState,
    updateState,
    clearDesignRedo,
    queueServerPush,
    setParam,
    notify,
  });

  const onStateSync = useCallback(
    (message: StateSyncMessage) => {
      cancelPendingPush();

      if (message.revision === 0 && hasInitialHashRef.current) {
        hasInitialHashRef.current = false;
        syncedFromServerRef.current = true;
        pushDirect({ design: stateRef.current.design });
        return;
      }

      hasInitialHashRef.current = false;
      syncedFromServerRef.current = true;
      lastDesignEditRef.current = 0;
      clearDesignRedo();

      const prev = stateRef.current;
      const designChanged = !isDeepEqual(message.design, prev.design);
      const nextHistory =
        message.revision > 0 && designChanged
          ? { ...prev.history, design: pushHistory(prev.history.design, prev.design) }
          : prev.history;

      updateState({
        ...prev,
        design: message.design,
        media: message.media,
        history: nextHistory,
        revision: message.revision,
      });
      media.syncFromMediaSnapshot(message.media);
    },
    [cancelPendingPush, clearDesignRedo, pushDirect, updateState, media],
  );

  const outputSize = useCallback(
    (design: Design) => outputSizeFor(design, avatarSize),
    [avatarSize],
  );

  const handleRequest = useCallback(
    (req: Request, job: Job) =>
      handleBridgeRequest(req, job, {
        getState,
        applyNextState: (next) => {
          updateState(next);
          clearDesignRedo();
        },
        outputSize,
        baseUrl: () => `${location.origin}${location.pathname}`,
        acceptImageBlob: mediaActions.acceptImageBlob,
        acceptLogoBlob: mediaActions.acceptLogoBlob,
        clearImage: mediaActions.clearImage,
        clearLogo: mediaActions.clearLogo,
        whenMediaReady: media.whenMediaReady,
      }),
    [getState, updateState, clearDesignRedo, outputSize, media, mediaActions],
  );

  const bridge = useBridge(handleRequest, describeRequest, { onStateSync });
  bindPushFn(bridge.pushState);

  const exports = useStudioExports({
    getState,
    avatarSize,
    video,
    placement,
    notify,
  });

  useEffect(() => {
    const id = window.setTimeout(() => persistDesign(state.design), 200);
    return () => window.clearTimeout(id);
  }, [state.design]);

  return {
    state,
    design: state.design,
    mode: state.design.mode,
    params: state.design[state.design.mode],
    designHistoryCount: state.history.design.length,
    designFutureCount: designFuture.length,
    avatarSize,
    setAvatarSize,
    video,
    setVideo,
    placement,
    setPlacement,
    variationSeed,
    rerollVariations: () => setVariationSeed((seed) => seed + 1),
    focus,
    setFocus,
    watching,
    setWatching,
    toast,
    notify,
    bridge,
    media,
    exports,
    getState,
    outputSize,
    commitDesign,
    setParam,
    setMode,
    setFormat,
    shuffle,
    resetDesign,
    undoDesign,
    redoDesign,
    ...mediaActions,
  };
}
