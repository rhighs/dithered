import { useCallback, useEffect, useRef, useState } from "react";
import { buildPage, type Placement } from "../core/embed.ts";
import type { Mode, Params } from "../core/params.ts";
import type { HtmlResult, VideoOptions } from "../core/protocol.ts";
import { exportHtml, type StudioState } from "../core/studio-state.ts";
import { copyPng as clipboardPng, copyText } from "./clipboard.ts";
import { download, exclusive, exportRenderer, fileName, renderPng, renderVideo } from "./export.ts";
import { type AvatarSize, outputSizeFor, shareUrl } from "./studio-persistence.ts";

export type StudioExportActions = {
  progress: number | null;
  isExportingPng: boolean;
  savePng: () => Promise<void>;
  copyPng: () => Promise<void>;
  saveVideo: () => Promise<void>;
  cancelVideo: () => void;
  copyHtml: () => Promise<void>;
  downloadHtml: () => Promise<void>;
  copyLink: () => void;
  buildEmbedResult: (where: Placement, mode?: Mode) => HtmlResult;
};

const nextPaint = (): Promise<void> =>
  new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve)));

type RenderedPng = { blob: Blob; params: Params; width: number; height: number };

export function useStudioExports(options: {
  getState: () => StudioState;
  avatarSize: AvatarSize;
  video: VideoOptions;
  placement: Record<Mode, Placement>;
  notify: (message: string) => void;
}): StudioExportActions {
  const { getState, avatarSize, video, placement, notify } = options;
  const [progress, setProgress] = useState<number | null>(null);
  const [isExportingPng, setExportingPng] = useState(false);
  const pngPendingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const attempt = useCallback(
    async (run: () => Promise<void> | void) => {
      try {
        await run();
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          notify(error instanceof Error ? error.message : String(error));
        }
      }
    },
    [notify],
  );

  const reportCopy = useCallback(
    (copied: Promise<void>, message: string) =>
      copied.then(
        () => notify(message),
        () => notify("Clipboard unavailable"),
      ),
    [notify],
  );

  const buildEmbedResult = useCallback(
    (where: Placement, modeOverride?: Mode): HtmlResult => {
      const state = getState();
      const targetMode = modeOverride ?? state.design.mode;
      const { width, height } = outputSizeFor({ ...state.design, mode: targetMode }, avatarSize);
      return exportHtml(state, { mode: targetMode, placement: where, width, height });
    },
    [getState, avatarSize],
  );

  const exportPng = useCallback(
    async (deliver: (png: RenderedPng) => Promise<void> | void) => {
      if (pngPendingRef.current) {
        return;
      }

      const { design } = getState();
      const { width, height } = outputSizeFor(design, avatarSize);
      const params = design[design.mode];
      pngPendingRef.current = true;
      setExportingPng(true);

      await attempt(async () => {
        await nextPaint();
        const blob = await exclusive(() =>
          renderPng(exportRenderer(), params, width, height, params.phase),
        );
        await deliver({ blob, params, width, height });
      });

      setExportingPng(false);
      pngPendingRef.current = false;
    },
    [attempt, getState, avatarSize],
  );

  const savePng = useCallback(
    () =>
      exportPng(({ blob, params, width, height }) => {
        download(blob, fileName(params, width, height, "png"));
        notify(`Saved ${width}×${height} PNG`);
      }),
    [exportPng, notify],
  );

  const copyPng = useCallback(
    () =>
      exportPng(({ blob, width, height }) =>
        reportCopy(clipboardPng(blob), `Copied ${width}×${height} PNG`),
      ),
    [exportPng, reportCopy],
  );

  const saveVideo = useCallback(async () => {
    if (abortRef.current) {
      return;
    }

    const { design } = getState();
    const size = outputSizeFor(design, avatarSize);
    const params = design[design.mode];
    const controller = new AbortController();
    abortRef.current = controller;
    setProgress(0);

    await attempt(async () => {
      const { blob, width, height } = await exclusive(() =>
        renderVideo(
          exportRenderer(),
          params,
          size.width,
          size.height,
          video,
          setProgress,
          controller.signal,
        ),
      );
      download(blob, fileName(params, width, height, video.format));
      notify(`Saved ${width}×${height} ${video.format.toUpperCase()}`);
    });

    setProgress(null);
    abortRef.current = null;
  }, [attempt, getState, avatarSize, video, notify]);

  const cancelVideo = useCallback(() => {
    abortRef.current?.abort();
  }, []);

  const copyHtml = useCallback(
    () =>
      attempt(async () => {
        const { html } = buildEmbedResult(placement[getState().design.mode]);
        await reportCopy(copyText(html), "HTML copied");
      }),
    [attempt, getState, buildEmbedResult, placement, reportCopy],
  );

  const downloadHtml = useCallback(
    () =>
      attempt(() => {
        const { design } = getState();
        const where = placement[design.mode];
        const { pattern, seed } = design[design.mode];
        const name = `dither-${pattern}-${seed}.html`;
        const page = buildPage(buildEmbedResult(where).html, where);
        download(new Blob([page], { type: "text/html" }), name);
        notify(`Saved ${name}`);
      }),
    [attempt, getState, buildEmbedResult, placement, notify],
  );

  const copyLink = useCallback(() => {
    void reportCopy(copyText(shareUrl(getState().design)), "Link copied");
  }, [getState, reportCopy]);

  return {
    progress,
    isExportingPng,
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
