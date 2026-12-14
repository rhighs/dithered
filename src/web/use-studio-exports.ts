import { useCallback, useRef, useState } from "react";
import { buildPage, type Placement } from "../core/embed.ts";
import type { Mode } from "../core/params.ts";
import type { HtmlResult, VideoOptions } from "../core/protocol.ts";
import { exportHtml, exportLanding, type StudioState } from "../core/studio-state.ts";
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
  downloadLanding: () => Promise<void>;
  copyLanding: () => Promise<void>;
  openLanding: () => Promise<void>;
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

  const savePng = useCallback(async () => {
    const { design } = getState();
    const { width, height } = outputSizeFor(design, avatarSize);
    const params = design[design.mode];
    const blob = await exclusive(() =>
      renderPng(exportRenderer(), params, width, height, params.phase),
    );
    if (await download(blob, fileName(params, width, height, "png"))) {
      notify(`Saved ${width}×${height} PNG`);
    }
  }, [getState, avatarSize, notify]);

  const copyPng = useCallback(async () => {
    const { design } = getState();
    const { width, height } = outputSizeFor(design, avatarSize);
    const params = design[design.mode];
    try {
      const blob = await exclusive(() =>
        renderPng(exportRenderer(), params, width, height, params.phase),
      );
      await clipboardPng(blob);
      notify(`Copied ${width}×${height} PNG`);
    } catch {
      notify("Clipboard unavailable");
    }
  }, [getState, avatarSize, notify]);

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

  const downloadLanding = useCallback(async () => {
    const state = getState();
    const { html } = exportLanding(state);
    const slug =
      state.landing.brand
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "landing";
    if (await download(new Blob([html], { type: "text/html" }), `${slug}.html`)) {
      notify(`Saved ${slug}.html`);
    }
  }, [getState, notify]);

  const copyLanding = useCallback(async () => {
    const { html } = exportLanding(getState());
    copyText(html).then(
      () => notify("HTML copied"),
      () => notify("Clipboard unavailable"),
    );
  }, [getState, notify]);

  const openLanding = useCallback(async () => {
    const tab = window.open("", "_blank");
    const { html } = exportLanding(getState());
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    if (tab) {
      tab.location.href = url;
    } else {
      notify("Allow pop-ups for this app to open the page");
    }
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
    downloadLanding,
    copyLanding,
    openLanding,
    buildEmbedResult,
  };
}
