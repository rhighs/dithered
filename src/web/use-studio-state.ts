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
import type { RenderVideoRequest, StateSyncMessage } from "../core/protocol.ts";
import { advancePhase } from "../core/shader-uniforms.ts";
import { createStudioState, type MediaAsset, type StudioState } from "../core/studio-state.ts";
import { type Job, useBridge } from "./bridge.ts";
import { handleBridgeRequest } from "./bridge-request.ts";
import {
  commitEdit,
  type DesignHistory,
  redoEdit,
  syncDesign,
  undoEdit,
} from "./design-history.ts";
import { VIDEO_DEFAULTS, type VideoOptions } from "./export.ts";
import {
  type AvatarSize,
  hasInitialDesignHash,
  initialDesign,
  outputSizeFor,
  persistDesign,
} from "./studio-persistence.ts";
import { useMediaActions } from "./use-media-actions.ts";
import { useServerPush } from "./use-server-push.ts";
import { useStudioExports } from "./use-studio-exports.ts";
import { useStudioMedia } from "./use-studio-media.ts";

const NOTICE_MS = 2200;

const UNDO_NOTICE_MS = 10_000;

export type Toast = { message: string; undoable: boolean };

export function useStudioState() {
  const [state, setState] = useState<StudioState>(() =>
    createStudioState({ design: initialDesign() }),
  );
  const stateRef = useRef(state);

  const editsRef = useRef<Pick<DesignHistory, "future" | "group">>({ future: [], group: null });
  const [designFutureCount, setDesignFutureCount] = useState(0);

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

  const updateEdits = useCallback(({ future, group }: Pick<DesignHistory, "future" | "group">) => {
    editsRef.current = { future, group };
    setDesignFutureCount(future.length);
  }, []);

  const clearDesignRedo = useCallback(
    () => updateEdits({ future: [], group: null }),
    [updateEdits],
  );

  const designHistory = useCallback((): DesignHistory => {
    const { design, history } = stateRef.current;
    return { past: history.design, design, ...editsRef.current };
  }, []);

  const changeDesign = useCallback(
    (change: (history: DesignHistory) => DesignHistory, immediate: boolean): boolean => {
      const history = designHistory();
      const next = change(history);
      if (next === history) {
        return false;
      }

      const prev = stateRef.current;
      updateEdits(next);
      updateState({
        ...prev,
        design: next.design,
        history: { design: next.past },
        revision: prev.revision + 1,
      });
      queueServerPush({ design: next.design }, immediate);
      return true;
    },
    [designHistory, updateEdits, updateState, queueServerPush],
  );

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
      const group = editKey === undefined ? null : { key: editKey, at: performance.now() };
      return changeDesign((history) => commitEdit(history, nextDesign, group), group === null);
    },
    [changeDesign],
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

  const undoDesign = useCallback(() => changeDesign(undoEdit, true), [changeDesign]);

  const redoDesign = useCallback(() => changeDesign(redoEdit, true), [changeDesign]);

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

      const next = syncDesign(designHistory(), message.design, message.revision > 0);
      updateEdits(next);
      updateState({
        design: next.design,
        media: message.media,
        history: { design: next.past },
        revision: message.revision,
      });
      media.syncFromMediaSnapshot(message.media);
    },
    [cancelPendingPush, designHistory, pushDirect, updateEdits, updateState, media],
  );

  const outputSize = useCallback(
    (design: Design) => outputSizeFor(design, avatarSize),
    [avatarSize],
  );

  const handleRequest = useCallback(
    (req: RenderVideoRequest, job: Job) =>
      handleBridgeRequest(req, job, { getState, whenMediaReady: media.whenMediaReady }),
    [getState, media],
  );

  const bridge = useBridge(handleRequest, { onStateSync });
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
    designFutureCount,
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
