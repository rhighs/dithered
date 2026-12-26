import type { FileResult, RenderVideoRequest } from "../core/protocol.ts";
import type { StudioState } from "../core/studio-state.ts";
import type { Job } from "./bridge.ts";
import { exclusive, exportRenderer, renderVideo, videoSize } from "./export.ts";
import { blobToBase64 } from "./image.ts";

export type BridgeRequestContext = {
  getState: () => StudioState;
  whenMediaReady: () => Promise<void>;
};

export async function handleBridgeRequest(
  { mode, width, height, format, seconds, fps, cycles }: RenderVideoRequest,
  job: Job,
  ctx: BridgeRequestContext,
): Promise<FileResult> {
  await ctx.whenMediaReady();
  const params = ctx.getState().design[mode];
  const size = videoSize(width, height);
  job.detail(
    `${size.width}×${size.height}, ${seconds}s at ${fps}fps${cycles > 1 ? `, ${cycles} loops` : ""}`,
  );

  const file = await exclusive(() =>
    renderVideo(
      exportRenderer(),
      params,
      width,
      height,
      { format, seconds, fps, cycles },
      job.progress,
    ),
  );
  return {
    mime: file.blob.type,
    data: await blobToBase64(file.blob),
    width: file.width,
    height: file.height,
    bytes: file.blob.size,
  };
}
