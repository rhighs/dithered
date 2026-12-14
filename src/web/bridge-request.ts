import type { Design, Mode, Params } from "../core/params.ts";
import type { DesignResult, LandingResult, Request, Result } from "../core/protocol.ts";
import {
  exportHtml,
  exportLanding,
  getDesign,
  getLanding,
  randomizeDesign,
  type StudioState,
  setDesign,
  setLanding,
  undo as undoStudioState,
} from "../core/studio-state.ts";
import { blobToBase64, type Job } from "./bridge.ts";
import { describeDesignChanges, describeLandingChanges } from "./bridge-describe.ts";
import { exclusive, exportRenderer, renderPng, renderVideo } from "./export.ts";
import { base64ToBlob } from "./image.ts";

export type BridgeRequestContext = {
  getState: () => StudioState;
  applyNextState: (next: StudioState, clearRedo?: "design" | "landing" | "both") => void;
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
  setLandingOn: (on: boolean) => void;
  setSelectedSection: (id: string | null) => void;
  clearSelectedElement: () => void;
  whenMediaReady?: () => Promise<void>;
};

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
      ctx.applyNextState(output.state, "design");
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
      ctx.applyNextState(output.state, "design");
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

    case "get_landing":
    case "export_landing": {
      if (req.type === "get_landing" && req.section !== undefined) {
        return getLanding(state, { section: req.section });
      }

      const exported = exportLanding(state);
      job.detail(
        `${exported.landing.layout} layout, ${(exported.html.length / 1024).toFixed(0)} KB`,
      );
      return exported;
    }

    case "set_landing": {
      const before = state.landing;
      const output = setLanding(state, req);
      ctx.applyNextState(output.state, "both");

      if (
        req.reset ||
        req.patch?.sections ||
        req.patch?.regions ||
        req.sections?.some(
          (operation) => operation.op === "compose" || operation.op === "apply-variant",
        )
      ) {
        ctx.clearSelectedElement();
      }

      ctx.setLandingOn(true);
      const next = output.state.landing;
      const added = next.sections.find(
        (section) => !before.sections.some((old) => old.id === section.id),
      );
      const lastOp = req.sections?.at(-1);

      if (added) {
        ctx.setSelectedSection(added.id);
      } else if (
        lastOp &&
        "id" in lastOp &&
        (lastOp.id.startsWith("page:") || next.sections.some((section) => section.id === lastOp.id))
      ) {
        ctx.setSelectedSection(lastOp.id === "page:hero" ? null : lastOp.id);
      }

      job.detail(
        [
          req.preset ? `preset ${req.preset}` : "",
          req.randomize !== undefined ? `random seed ${req.randomize}` : "",
          describeLandingChanges(before, next),
        ]
          .filter(Boolean)
          .join(" · "),
      );

      return output.result satisfies LandingResult;
    }

    case "undo": {
      const output = undoStudioState(
        state,
        {
          target: req.target,
          ...(req.steps !== undefined ? { steps: req.steps } : {}),
        },
        { baseUrl },
      );
      ctx.applyNextState(output.state, req.target);
      if (req.target === "landing") {
        const steps = Math.max(1, Math.min(50, Math.round(req.steps ?? 1)));
        job.detail(`landing, ${steps} step${steps > 1 ? "s" : ""} back`);
      } else {
        job.detail(describeDesignChanges(state.design, output.state.design));
      }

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
      job.detail(
        req.type === "render_image"
          ? `${width}×${height}`
          : `${width}×${height}, ${req.seconds}s at ${req.fps}fps${req.cycles > 1 ? `, ${req.cycles} loops` : ""}`,
      );

      const blob =
        req.type === "render_image"
          ? await exclusive(() => renderPng(exportRenderer(), params, width, height, params.phase))
          : await exclusive(() =>
              renderVideo(
                exportRenderer(),
                params,
                width,
                height,
                { format: req.format, seconds: req.seconds, fps: req.fps, cycles: req.cycles },
                job.progress,
              ),
            );

      return {
        mime: blob.type,
        data: await blobToBase64(blob),
        width,
        height,
        bytes: blob.size,
      };
    }
  }
}
