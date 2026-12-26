import type { MediaAsset } from "../core/studio-model.ts";
import type { LoadedImage } from "./image.ts";

export type MediaSlot = {
  current: () => LoadedImage | null;
  begin: () => number;
  isCurrent: (request: number) => boolean;
  show: (loaded: LoadedImage | null, dataUrl: string | null) => void;
  sync: (asset: MediaAsset | null) => void;
  ready: () => Promise<void>;
  dispose: () => void;
};

export function createMediaSlot(options: {
  decode: (asset: MediaAsset) => Promise<LoadedImage>;
  setBitmap: (bitmap: ImageBitmap | null) => void;
  onShow: (loaded: LoadedImage | null, dataUrl: string | null) => void;
}): MediaSlot {
  let latest = 0;
  let shown: LoadedImage | null = null;
  let shownUrl: string | null = null;
  let wantedUrl: string | null = null;
  let pending: Promise<void> = Promise.resolve();

  const isCurrent = (request: number): boolean => request === latest;

  const begin = (): number => {
    wantedUrl = shownUrl;
    return ++latest;
  };

  const replace = (loaded: LoadedImage | null, dataUrl: string | null): void => {
    const previous = shown;
    shown = loaded;
    shownUrl = dataUrl;
    begin();
    options.setBitmap(loaded?.bitmap ?? null);
    previous?.bitmap.close();
  };

  const show = (loaded: LoadedImage | null, dataUrl: string | null): void => {
    replace(loaded, dataUrl);
    options.onShow(loaded, dataUrl);
  };

  const sync = (asset: MediaAsset | null): void => {
    const dataUrl = asset?.dataUrl ?? null;
    if (dataUrl === wantedUrl) {
      return;
    }

    const request = begin();
    if (dataUrl === shownUrl) {
      return;
    }

    if (!asset) {
      show(null, null);
      return;
    }

    wantedUrl = dataUrl;
    pending = options.decode(asset).then(
      (loaded) => {
        if (isCurrent(request)) {
          show(loaded, dataUrl);
        } else {
          loaded.bitmap.close();
        }
      },
      (error: unknown) => {
        if (isCurrent(request)) {
          wantedUrl = shownUrl;
        }

        console.debug(`media sync: ${asset.name} skipped`, error);
      },
    );
  };

  const ready = async (): Promise<void> => {
    const awaited = pending;
    await awaited;
    if (awaited !== pending) {
      await ready();
    }
  };

  return {
    current: () => shown,
    begin,
    isCurrent,
    show,
    sync,
    ready,
    dispose: () => replace(null, null),
  };
}
