import { useCallback, useRef, useState } from "react";
import { buildPage, type Placement } from "../core/embed.ts";
import type { Mode } from "../core/params.ts";
import type { HtmlResult, VideoOptions } from "../core/protocol.ts";
import { exportHtml, type StudioState } from "../core/studio-state.ts";
import { copyPng as clipboardPng, copyText } from "./clipboard.ts";
import { download, exclusive, exportRenderer, fileName, renderPng, renderVideo } from "./export.ts";
import { type AvatarSize, outputSizeFor, shareUrl } from "./studio-persistence.ts";

export type StudioExportActions = {
  progress: number | null;
  savePng: () => Promise<void>;
  copyPng: () => Promise<void>;
  saveVideo: () => Promise<void>;
  cancelVideo: () => void;
  copyHtml: () => Promise<void>;
  downloadHtml: () => Promise<void>;
  copyLink: () => void;
  buildEmbedResult: (where: Placement, mode?: Mode) => HtmlResult;
};

export function useStudioExports(options: {
  getState: () => StudioState;
  avatarSize: AvatarSize;
  video: VideoOptions;
  placement: Record<Mode, Placement>;
  notify: (message: string) => void;
}): StudioExportActions {
  const { getState, avatarSize, video, placement, notify } = options;
  const [progress, setProgress] = useState<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const buildEmbedResult = useCallback(
    (where: Placement, modeOverride?: Mode): HtmlResult => {
      const state = getState();
      const targetMode = modeOverride ?? state.design.mode;
      const { width, height } = outputSizeFor({ ...state.design, mode: targetMode }, avatarSize);
      return exportHtml(state, { mode: targetMode, placement: where, width, height });
    },
    [getState, avatarSize],
  );

  const renderCurrentPng = useCallback(async () => {
    const { design } = getState();
    const { width, height } = outputSizeFor(design, avatarSize);
    const params = design[design.mode];
    const blob = await exclusive(() =>
      renderPng(exportRenderer(), params, width, height, params.phase),
    );
    return { blob, params, width, height };
  }, [getState, avatarSize]);

  const savePng = useCallback(async () => {
    try {
      const { blob, params, width, height } = await renderCurrentPng();
      if (await download(blob, fileName(params, width, height, "png"))) {
        notify(`Saved ${width}×${height} PNG`);
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  }, [renderCurrentPng, notify]);

  const copyPng = useCallback(async () => {
    try {
      const { blob, width, height } = await renderCurrentPng();
      await clipboardPng(blob).then(
        () => notify(`Copied ${width}×${height} PNG`),
        () => notify("Clipboard unavailable"),
      );
    } catch (error) {
      notify(error instanceof Error ? error.message : String(error));
    }
  }, [renderCurrentPng, notify]);

  const saveVideo = useCallback(async () => {
    const { design } = getState();
    const { width, height } = outputSizeFor(design, avatarSize);
    const params = design[design.mode];
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress(0);

    try {
      const blob = await exclusive(() =>
        renderVideo(exportRenderer(), params, width, height, video, setProgress, controller.signal),
      );
      if (await download(blob, fileName(params, width, height, video.format))) {
        notify(`Saved ${width}×${height} ${video.format.toUpperCase()}`);
      }
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        notify(error instanceof Error ? error.message : String(error));
      }
    } finally {
      setProgress(null);
      abortRef.current = null;
    }
  }, [getState, avatarSize, video, notify]);

  const cancelVideo = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const copyHtml = useCallback(async () => {
    const { design } = getState();
    const { html } = buildEmbedResult(placement[design.mode]);
    copyText(html).then(
      () => notify("HTML copied"),
      () => notify("Clipboard unavailable"),
    );
  }, [getState, buildEmbedResult, placement, notify]);

  const downloadHtml = useCallback(async () => {
    const { design } = getState();
    const where = placement[design.mode];
    const { html } = buildEmbedResult(where);
    const params = design[design.mode];
    await download(
      new Blob([buildPage(html, where)], { type: "text/html" }),
      `dither-${params.pattern}-${params.seed}.html`,
    );
  }, [getState, buildEmbedResult, placement]);

  const copyLink = useCallback(() => {
    copyText(shareUrl(getState().design)).then(
      () => notify("Link copied"),
      () => notify("Clipboard unavailable"),
    );
  }, [getState, notify]);

  return {
    progress,
    savePng,
    copyPng,
    saveVideo,
    cancelVideo,
    copyHtml,
    downloadHtml,
    copyLink,
    buildEmbedResult,
  };
}
