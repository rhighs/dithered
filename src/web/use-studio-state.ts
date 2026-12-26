import { useCallback, useEffect, useRef, useState } from "react";
import type { Placement } from "../core/embed.ts";
import {
  BACKGROUND_DEFAULTS,
  carriedParams,
  DEFAULTS,
  type Design,
  decode,
  type Format,
  IMAGE_NEUTRAL,
  type Mode,
  type Params,
  randomize,
  sanitize,
} from "../core/params.ts";
import type { Request, StateSyncMessage } from "../core/protocol.ts";
import { advancePhase } from "../core/shader-uniforms.ts";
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

const COALESCE_MS = 700;

const NOTICE_MS = 2200;

const UNDO_NOTICE_MS = 10_000;

export type Toast = { message: string; undoable: boolean };

export function useStudioState() {
  const [state, setState] = useState<StudioState>(() =>
    createStudioState({ design: initialDesign() }),
  );
  const stateRef = useRef(state);

  const [designFuture, setDesignFuture] = useState<readonly Design[]>([]);
  const designFutureRef = useRef(designFuture);

  const [avatarSize, setAvatarSize] = useState<AvatarSize>("1024");
  const [video, setVideo] = useState<VideoOptions>(VIDEO_DEFAULTS);
  const [placement, setPlacement] = useState<Record<Mode, Placement>>({
    avatar: "inline",
    background: "page",
  });
  const [variationSeed, setVariationSeed] = useState(1);
  const [focus, setFocus] = useState(false);
  const [watching, setWatching] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const toastTimerRef = useRef(0);

  const phaseOffsetRef = useRef(0);
  const lastEditRef = useRef<{ key: string; at: number } | null>(null);
  const hasInitialHashRef = useRef(hasInitialDesignHash());
  const syncedFromServerRef = useRef(false);
  const { queueServerPush, cancelPendingPush, pushDirect, bindPushFn } = useServerPush();

  const showToast = useCallback((next: Toast, duration: number) => {
    window.clearTimeout(toastTimerRef.current);
    setToast(next);
    toastTimerRef.current = window.setTimeout(() => setToast(null), duration);
  }, []);

  useEffect(() => () => window.clearTimeout(toastTimerRef.current), []);

  const notify = useCallback(
    (message: string) => showToast({ message, undoable: false }, NOTICE_MS),
    [showToast],
  );

  const getState = useCallback(() => stateRef.current, []);
  const isSyncedFromServer = useCallback(() => syncedFromServerRef.current, []);

  const updateState = useCallback((next: StudioState) => {
    stateRef.current = next;
    setState(next);
    setToast((current) => (current?.undoable ? null : current));
  }, []);

  const updateFuture = useCallback((next: readonly Design[]) => {
    designFutureRef.current = next;
    setDesignFuture(next);
    lastEditRef.current = null;
  }, []);

  const clearDesignRedo = useCallback(() => updateFuture([]), [updateFuture]);

  const applyRestoredLogo = useCallback(
    (asset: MediaAsset) => {
      if (syncedFromServerRef.current) {
        return;
      }

      const prev = stateRef.current;
      updateState({ ...prev, media: { ...prev.media, logo: asset } });
    },
    [updateState],
  );

  const media = useStudioMedia({
    onRestoredLogo: applyRestoredLogo,
    isSyncedFromServer,
  });

  const commitDesign = useCallback(
    (nextDesign: Design, editKey?: string): boolean => {
      const prev = stateRef.current;
      if (isDeepEqual(nextDesign, prev.design)) {
        return false;
      }

      const now = performance.now();
      const last = lastEditRef.current;
      const continues =
        editKey !== undefined && last?.key === editKey && now - last.at <= COALESCE_MS;

      if (!continues) {
        clearDesignRedo();
      }

      lastEditRef.current = editKey === undefined ? null : { key: editKey, at: now };

      updateState({
        ...prev,
        design: nextDesign,
        history: continues
          ? prev.history
          : { ...prev.history, design: pushHistory(prev.history.design, prev.design) },
        revision: prev.revision + 1,
      });
      queueServerPush({ design: nextDesign }, editKey === undefined);
      return true;
    },
    [updateState, queueServerPush, clearDesignRedo],
  );

  const setParam = useCallback(
    <K extends keyof Params>(key: K, value: Params[K]) => {
      const current = stateRef.current.design;
      const active = current[current.mode];
      const paused = key === "animate" && !value;
      const phase = paused ? advancePhase(active.phase, phaseOffsetRef.current) : active.phase;
      commitDesign(
        { ...current, [current.mode]: sanitize({ ...active, phase, [key]: value }, active) },
        `${current.mode}.${key}`,
      );
    },
    [commitDesign],
  );

  const setMode = useCallback(
    (nextMode: Mode) => {
      const prev = stateRef.current;
      if (prev.design.mode === nextMode) {
        return;
      }

      const nextDesign: Design = { ...prev.design, mode: nextMode };
      updateState({ ...prev, design: nextDesign, revision: prev.revision + 1 });
      queueServerPush({ design: nextDesign }, true);
    },
    [updateState, queueServerPush],
  );

  const setFormat = useCallback(
    (format: Format) => {
      commitDesign({ ...stateRef.current.design, format });
    },
    [commitDesign],
  );

  const undoDesign = useCallback(() => {
    const prev = stateRef.current;
    const restored = prev.history.design.at(-1);
    if (!restored) {
      return;
    }

    updateFuture(pushHistory(designFutureRef.current, prev.design));
    updateState({
      ...prev,
      design: restored,
      history: { ...prev.history, design: prev.history.design.slice(0, -1) },
      revision: prev.revision + 1,
    });
    queueServerPush({ design: restored }, true);
  }, [updateState, updateFuture, queueServerPush]);

  const redoDesign = useCallback(() => {
    const restored = designFutureRef.current.at(-1);
    if (!restored) {
      return;
    }

    const prev = stateRef.current;
    updateFuture(designFutureRef.current.slice(0, -1));
    updateState({
      ...prev,
      design: restored,
      history: { ...prev.history, design: pushHistory(prev.history.design, prev.design) },
      revision: prev.revision + 1,
    });
    queueServerPush({ design: restored }, true);
  }, [updateState, updateFuture, queueServerPush]);

  const shuffle = useCallback(() => {
    const current = stateRef.current.design;
    const active = current[current.mode];
    const keep: Partial<Params> = {
      ...(active.pattern === "image" ? { pattern: "image" } : {}),
      ...carriedParams(active),
    };
    commitDesign({
      ...current,
      [current.mode]: randomize(Math.floor(Math.random() * 2 ** 31), keep, current.mode),
    });
    setVariationSeed((seed) => seed + 1);
  }, [commitDesign]);

  const resetDesign = useCallback(() => {
    const current = stateRef.current.design;
    const active = current[current.mode];
    const changed = commitDesign({
      ...current,
      [current.mode]: {
        ...(current.mode === "avatar" ? DEFAULTS : BACKGROUND_DEFAULTS),
        ...(active.pattern === "image" ? IMAGE_NEUTRAL : { pattern: active.pattern }),
        ...carriedParams(active),
      },
    });

    if (changed) {
      showToast({ message: "Design reset", undoable: true }, UNDO_NOTICE_MS);
    }
  }, [commitDesign, showToast]);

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

      const prev = stateRef.current;
      const designChanged = !isDeepEqual(message.design, prev.design);
      if (designChanged) {
        clearDesignRedo();
      }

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

  useEffect(() => {
    const onHashChange = (event: HashChangeEvent): void => {
      const shared = decode(new URL(event.newURL).hash);
      if (shared) {
        commitDesign(shared);
      }
    };

    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, [commitDesign]);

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
    phaseOffsetRef,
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
