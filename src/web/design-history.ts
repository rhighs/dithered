import type { Design } from "../core/params.ts";
import { pushHistory } from "../core/studio-model.ts";
import { isDeepEqual } from "./studio-persistence.ts";

const GROUP_MS = 700;

type EditGroup = { readonly key: string; readonly at: number };

export type DesignHistory = {
  readonly past: readonly Design[];
  readonly design: Design;
  readonly future: readonly Design[];
  readonly group: EditGroup | null;
};

export function commitEdit(
  history: DesignHistory,
  design: Design,
  group: EditGroup | null,
): DesignHistory {
  if (isDeepEqual(design, history.design)) {
    return history;
  }

  const continues =
    group !== null && history.group?.key === group.key && group.at - history.group.at <= GROUP_MS;

  if (!continues) {
    return { past: pushHistory(history.past, history.design), design, future: [], group };
  }

  if (isDeepEqual(design, history.past.at(-1))) {
    return { ...history, past: history.past.slice(0, -1), design, group: null };
  }

  return { ...history, design, group };
}

export function undoEdit(history: DesignHistory): DesignHistory {
  const design = history.past.at(-1);
  if (!design) {
    return history;
  }

  return {
    past: history.past.slice(0, -1),
    design,
    future: pushHistory(history.future, history.design),
    group: null,
  };
}

export function redoEdit(history: DesignHistory): DesignHistory {
  const design = history.future.at(-1);
  if (!design) {
    return history;
  }

  return {
    past: pushHistory(history.past, history.design),
    design,
    future: history.future.slice(0, -1),
    group: null,
  };
}

export function syncDesign(
  history: DesignHistory,
  design: Design,
  recorded: boolean,
): DesignHistory {
  if (isDeepEqual(design, history.design)) {
    return history;
  }

  return {
    past: recorded ? pushHistory(history.past, history.design) : history.past,
    design,
    future: [],
    group: null,
  };
}
