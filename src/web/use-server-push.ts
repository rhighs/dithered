import { useCallback, useEffect, useRef } from "react";
import type { StatePushMessage } from "../core/protocol.ts";

export type ServerPushQueue = {
  queueServerPush: (patch: Omit<StatePushMessage, "type">, immediate?: boolean) => void;
  cancelPendingPush: () => void;
  pushDirect: (payload: Omit<StatePushMessage, "type">) => void;
  bindPushFn: (fn: (payload: Omit<StatePushMessage, "type">) => void) => void;
};

export function useServerPush(): ServerPushQueue {
  const pushTimerRef = useRef(0);
  const pendingPushRef = useRef<Omit<StatePushMessage, "type"> | null>(null);
  const pushStateFnRef = useRef<(payload: Omit<StatePushMessage, "type">) => void>(() => {});

  const cancelPendingPush = useCallback(() => {
    window.clearTimeout(pushTimerRef.current);
    pushTimerRef.current = 0;
    pendingPushRef.current = null;
  }, []);

  const pushDirect = useCallback((payload: Omit<StatePushMessage, "type">) => {
    pushStateFnRef.current(payload);
  }, []);

  const bindPushFn = useCallback((fn: (payload: Omit<StatePushMessage, "type">) => void) => {
    pushStateFnRef.current = fn;
  }, []);

  const queueServerPush = useCallback(
    (patch: Omit<StatePushMessage, "type">, immediate = false) => {
      const merged: Omit<StatePushMessage, "type"> = {
        ...pendingPushRef.current,
        ...patch,
        ...(pendingPushRef.current?.media || patch.media
          ? { media: { ...pendingPushRef.current?.media, ...patch.media } }
          : {}),
      };

      if (immediate) {
        cancelPendingPush();
        pushStateFnRef.current(merged);
        return;
      }

      pendingPushRef.current = merged;
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = window.setTimeout(() => {
        pushTimerRef.current = 0;
        const payload = pendingPushRef.current;
        pendingPushRef.current = null;
        if (payload) {
          pushStateFnRef.current(payload);
        }
      }, 150);
    },
    [cancelPendingPush],
  );

  useEffect(() => {
    return () => {
      window.clearTimeout(pushTimerRef.current);
    };
  }, []);

  return {
    queueServerPush,
    cancelPendingPush,
    pushDirect,
    bindPushFn,
  };
}
