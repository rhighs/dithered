import type { Design, Mode, Params } from "../core/params.ts";
import type { DesignResult, FileResult, Request, Result } from "../core/protocol.ts";
import {
  exportHtml,
  getDesign,
  randomizeDesign,
  type StudioState,
  setDesign,
  undo as undoStudioState,
} from "../core/studio-state.ts";
import type { Job } from "./bridge.ts";
import { describeDesignChanges } from "./bridge-describe.ts";
import {
  exclusive,
  exportRenderer,
  type RenderedFile,
  renderPng,
  renderVideo,
  videoSize,
} from "./export.ts";
import { base64ToBlob, blobToBase64 } from "./image.ts";

export type BridgeRequestContext = {
  getState: () => StudioState;
  applyNextState: (next: StudioState) => void;
  outputSize: (design: Design) => { width: number; height: number };
  baseUrl: () => string;
  acceptImageBlob: (
    blob: Blob,
    name: string,
    opts?: { mode?: Mode; extract?: number; patch?: Partial<Params> },
  ) => Promise<Design>;
  acceptLogoBlob: (
    blob: Blob,
    name: string,
    opts?: { mode?: Mode; patch?: Partial<Params> },
  ) => Promise<Design>;
  clearImage: () => void;
  clearLogo: () => void;
  whenMediaReady?: () => Promise<void>;
};

async function fileResult({ blob, width, height }: RenderedFile): Promise<FileResult> {
  return { mime: blob.type, data: await blobToBase64(blob), width, height, bytes: blob.size };
}

export async function handleBridgeRequest(
  req: Request,
  job: Job,
  ctx: BridgeRequestContext,
): Promise<Result> {
  const state = ctx.getState();
  const baseUrl = ctx.baseUrl();
  const mode = ("mode" in req && req.mode) || state.design.mode;

  const finishDesign = (before: Design, after: Design): DesignResult => {
    job.detail(describeDesignChanges(before, after));
    return getDesign({ ...ctx.getState(), design: after }, { baseUrl });
  };

  switch (req.type) {
    case "get_design":
      return getDesign(state, { baseUrl });

    case "set_design": {
      const output = setDesign(
        state,
        {
          mode,
          ...(req.params !== undefined ? { params: req.params } : {}),
          ...(req.reset !== undefined ? { reset: req.reset } : {}),
          ...(req.preset !== undefined ? { preset: req.preset } : {}),
          ...(req.format !== undefined ? { format: req.format } : {}),
        },
        { baseUrl },
      );
      ctx.applyNextState(output.state);
      job.detail(describeDesignChanges(state.design, output.state.design));
      return output.result;
    }

    case "randomize": {
      const output = randomizeDesign(
        state,
        {
          mode,
          ...(req.seed !== undefined ? { seed: req.seed } : {}),
          ...(req.keep !== undefined ? { keep: req.keep } : {}),
        },
        { baseUrl },
      );
      ctx.applyNextState(output.state);
      job.detail(describeDesignChanges(state.design, output.state.design));
      return output.result;
    }

    case "set_image": {
      const patch: Partial<Params> = {};
      if (req.fit) {
        patch.fit = req.fit;
      }
      if (req.colorMap) {
        patch.colorMap = req.colorMap;
      }
      const next = await ctx.acceptImageBlob(base64ToBlob(req.data, req.mime), req.name, {
        mode,
        ...(req.extractPalette !== undefined ? { extract: req.extractPalette } : {}),
        patch,
      });
      const result = finishDesign(state.design, next);
      job.detail(
        [`${req.name} in`, describeDesignChanges(state.design, next)].filter(Boolean).join(" · "),
      );
      return result;
    }

    case "set_logo": {
      const next = await ctx.acceptLogoBlob(base64ToBlob(req.data, req.mime), req.name, {
        mode,
        ...(req.patch !== undefined ? { patch: req.patch } : {}),
      });
      const result = finishDesign(state.design, next);
      job.detail(
        [`${req.name} as logo`, describeDesignChanges(state.design, next)]
          .filter(Boolean)
          .join(" · "),
      );
      return result;
    }

    case "clear_media": {
      if (req.what === "logo") {
        ctx.clearLogo();
      } else {
        ctx.clearImage();
      }

      job.detail(`${req.what} removed`);
      return getDesign(ctx.getState(), { baseUrl });
    }

    case "undo": {
      const output = undoStudioState(
        state,
        {
          ...(req.steps !== undefined ? { steps: req.steps } : {}),
        },
        { baseUrl },
      );
      ctx.applyNextState(output.state);
      job.detail(describeDesignChanges(state.design, output.state.design));
      return output.result;
    }

    case "export_html": {
      const where = req.placement ?? (mode === "avatar" ? "inline" : "page");
      const { width, height } = ctx.outputSize({ ...state.design, mode });
      const result = exportHtml(state, {
        mode,
        placement: where,
        width,
        height,
        ...(req.page !== undefined ? { page: req.page } : {}),
      });
      job.detail(`${where} placement, ${result.width}×${result.height}`);
      return result;
    }

    case "render_image":
    case "render_video": {
      const size = ctx.outputSize({ ...state.design, mode });
      const width = Math.round(req.width ?? size.width);
      const height = Math.round(
        req.height ?? (mode === "avatar" && req.width ? req.width : size.height),
      );

      if (width < 8 || height < 8 || width > 4096 || height > 4096) {
        throw new Error("width and height must be between 8 and 4096");
      }

      await ctx.whenMediaReady?.();
      const latestState = ctx.getState();
      const params = latestState.design[mode];

      if (req.type === "render_image") {
        job.detail(`${width}×${height}`);
        const blob = await exclusive(() =>
          renderPng(exportRenderer(), params, width, height, params.phase),
        );
        return await fileResult({ blob, width, height });
      }

      const { format, seconds, fps, cycles } = req;
      const encoded = videoSize(width, height);
      job.detail(
        `${encoded.width}×${encoded.height}, ${seconds}s at ${fps}fps${cycles > 1 ? `, ${cycles} loops` : ""}`,
      );
      return await fileResult(
        await exclusive(() =>
          renderVideo(
            exportRenderer(),
            params,
            width,
            height,
            { format, seconds, fps, cycles },
            job.progress,
          ),
        ),
      );
    }
  }
}
