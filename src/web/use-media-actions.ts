import { useCallback } from "react";
import { fetchImageSource } from "../core/media.ts";
import { type Design, IMAGE_NEUTRAL, type Mode, type Params, sanitize } from "../core/params.ts";
import type { StatePushMessage } from "../core/protocol.ts";
import { clearMedia, type StudioState, setMedia } from "../core/studio-state.ts";
import { paletteFromImage } from "./image.ts";
import type { StudioMediaHandles } from "./use-studio-media.ts";

export function useMediaActions(options: {
  media: StudioMediaHandles;
  getState: () => StudioState;
  getContextKey: () => string;
  updateState: (next: StudioState) => void;
  clearDesignRedo: () => void;
  queueServerPush: (patch: Omit<StatePushMessage, "type">, immediate?: boolean) => void;
  setParam: <K extends keyof Params>(key: K, value: Params[K]) => void;
  notify: (message: string) => void;
}) {
  const {
    media,
    getState,
    getContextKey,
    updateState,
    clearDesignRedo,
    queueServerPush,
    setParam,
    notify,
  } = options;

  const acceptImageBlob = useCallback(
    async (
      blob: Blob,
      name: string,
      opts: {
        mode?: Mode;
        extract?: number;
        patch?: Partial<Params>;
        request?: number;
        isCurrent?: () => boolean;
      } = {},
    ): Promise<Design> => {
      const initial = getState().design;
      const targetMode = opts.mode ?? initial.mode;
      const targetParams = initial[targetMode];
      const request = opts.request ?? media.invalidateImageRequest();
      const decoded = await media.decodeImageUpload(blob, name, opts.extract);

      if (
        !media.isMounted() ||
        !media.isCurrentImageRequest(request) ||
        getState().design[targetMode] !== targetParams ||
        opts.isCurrent?.() === false
      ) {
        decoded.loaded.bitmap.close();
        throw new Error(
          "The image target changed while loading. Load it again for the current selection.",
        );
      }

      media.applyImageBitmap(decoded.loaded, decoded.asset.dataUrl);
      const output = setMedia(getState(), {
        kind: "image",
        mode: targetMode,
        data: decoded.asset.data,
        mime: decoded.asset.mime,
        name: decoded.asset.name,
        ...(decoded.palette.length >= 2 ? { palette: decoded.palette } : {}),
        ...(opts.patch?.fit !== undefined ? { fit: opts.patch.fit } : {}),
        ...(opts.patch?.colorMap !== undefined ? { colorMap: opts.patch.colorMap } : {}),
      });

      const mergedDesign: Design = opts.patch
        ? {
            ...output.state.design,
            [targetMode]: sanitize(
              { ...IMAGE_NEUTRAL, ...opts.patch },
              output.state.design[targetMode],
            ),
          }
        : output.state.design;

      clearDesignRedo();
      updateState({ ...output.state, design: mergedDesign });
      queueServerPush({ design: mergedDesign, media: { image: decoded.asset } }, true);
      return mergedDesign;
    },
    [media, getState, updateState, clearDesignRedo, queueServerPush],
  );

  const acceptLogoBlob = useCallback(
    async (
      blob: Blob,
      name: string,
      opts: {
        mode?: Mode;
        patch?: Partial<Params>;
        request?: number;
        isCurrent?: () => boolean;
      } = {},
    ): Promise<Design> => {
      const initial = getState().design;
      const targetMode = opts.mode ?? initial.mode;
      const targetParams = initial[targetMode];
      const request = opts.request ?? media.invalidateLogoRequest();
      const decoded = await media.decodeLogoUpload(blob, name);

      if (
        !media.isMounted() ||
        !media.isCurrentLogoRequest(request) ||
        getState().design[targetMode] !== targetParams ||
        opts.isCurrent?.() === false
      ) {
        decoded.loaded.bitmap.close();
        throw new Error(
          "The logo target changed while loading. Load it again for the current selection.",
        );
      }

      media.applyLogoBitmap(decoded.loaded, decoded.asset.dataUrl);
      const output = setMedia(getState(), {
        kind: "logo",
        mode: targetMode,
        data: decoded.asset.data,
        mime: decoded.asset.mime,
        name: decoded.asset.name,
        ...(opts.patch !== undefined ? { patch: opts.patch } : {}),
      });

      clearDesignRedo();
      updateState(output.state);
      queueServerPush({ design: output.state.design, media: { logo: decoded.asset } }, true);
      return output.state.design;
    },
    [media, getState, updateState, clearDesignRedo, queueServerPush],
  );

  const clearImage = useCallback(() => {
    media.invalidateImageRequest();
    media.applyImageBitmap(null, null);
    const output = clearMedia(getState(), "image");
    updateState(output.state);
    queueServerPush({ media: { image: null } }, true);
  }, [media, getState, updateState, queueServerPush]);

  const clearLogo = useCallback(() => {
    media.invalidateLogoRequest();
    media.applyLogoBitmap(null, null);
    const output = clearMedia(getState(), "logo");
    updateState(output.state);
    queueServerPush({ media: { logo: null } }, true);
  }, [media, getState, updateState, queueServerPush]);

  const importImage = useCallback(
    async (source: string) => {
      const current = getState().design;
      const targetMode = current.mode;
      const targetParams = current[targetMode];
      const context = getContextKey();
      const request = media.invalidateImageRequest();
      const isCurrent = (): boolean =>
        getState().design.mode === targetMode &&
        getState().design[targetMode] === targetParams &&
        getContextKey() === context;

      const { blob, name } = await fetchImageSource(source);
      if (!media.isMounted() || !media.isCurrentImageRequest(request) || !isCurrent()) {
        throw new Error(
          "The image target changed while loading. Load it again for the current selection.",
        );
      }

      await acceptImageBlob(blob, name, { request, isCurrent });
    },
    [media, getState, getContextKey, acceptImageBlob],
  );

  const importLogo = useCallback(
    async (source: string) => {
      const current = getState().design;
      const targetMode = current.mode;
      const targetParams = current[targetMode];
      const context = getContextKey();
      const request = media.invalidateLogoRequest();
      const isCurrent = (): boolean =>
        getState().design.mode === targetMode &&
        getState().design[targetMode] === targetParams &&
        getContextKey() === context;

      const { blob, name } = await fetchImageSource(source, 20 * 1024 * 1024);
      if (!media.isMounted() || !media.isCurrentLogoRequest(request) || !isCurrent()) {
        throw new Error(
          "The logo target changed while loading. Load it again for the current selection.",
        );
      }

      await acceptLogoBlob(blob, name, { request, isCurrent });
    },
    [media, getState, getContextKey, acceptLogoBlob],
  );

  const onImageFile = useCallback(
    (file: File | null) => {
      if (!file) {
        return;
      }

      acceptImageBlob(file, file.name).then(
        () => notify(`Dithering ${file.name}`),
        (error: unknown) =>
          notify(error instanceof Error ? error.message : "That image could not be read"),
      );
    },
    [acceptImageBlob, notify],
  );

  const onLogoFile = useCallback(
    (file: File | null) => {
      if (!file) {
        return;
      }

      acceptLogoBlob(file, file.name).then(
        () => notify(`Logo: ${file.name}`),
        (error: unknown) =>
          notify(error instanceof Error ? error.message : "That logo could not be read"),
      );
    },
    [acceptLogoBlob, notify],
  );

  const extractPaletteFromImage = useCallback(() => {
    if (!media.image) {
      return;
    }

    const active = getState().design[getState().design.mode];
    setParam("palette", paletteFromImage(media.image.bitmap, active.palette.length));
  }, [media.image, getState, setParam]);

  return {
    acceptImageBlob,
    acceptLogoBlob,
    clearImage,
    clearLogo,
    importImage,
    importLogo,
    onImageFile,
    onLogoFile,
    extractPaletteFromImage,
  };
}
