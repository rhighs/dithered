import { useCallback, useEffect, useRef, useState } from "react";
import type { MediaAsset, StudioMedia } from "../core/studio-model.ts";
import {
  base64ToBlob,
  type LoadedImage,
  loadImage,
  logoFromImage,
  mediaAssetFromBitmap,
  paletteFromImage,
} from "./image.ts";
import { createMediaSlot, type MediaSlot } from "./media-slot.ts";
import { setLogoImage, setSourceImage } from "./renderer.ts";
import { clearStoredLogo, readStoredLogo, saveStoredLogo } from "./studio-persistence.ts";

export type StudioMediaHandles = {
  image: LoadedImage | null;
  logo: LoadedImage | null;
  imageVersion: number;
  imageSlot: MediaSlot;
  logoSlot: MediaSlot;
  syncFromMediaSnapshot: (media: StudioMedia) => void;
  whenMediaReady: () => Promise<void>;
};

async function decodeAsset(asset: MediaAsset): Promise<LoadedImage> {
  return await loadImage(base64ToBlob(asset.data, asset.mime), asset.name);
}

async function decodeLogoAsset(asset: MediaAsset): Promise<LoadedImage> {
  return await logoFromImage(await decodeAsset(asset));
}

export async function decodeImageUpload(
  blob: Blob,
  name: string,
  extractPaletteCount?: number,
): Promise<{ loaded: LoadedImage; asset: MediaAsset; palette: string[] }> {
  const loaded = await loadImage(blob, name);
  try {
    const asset = await mediaAssetFromBitmap(loaded.bitmap, name, 1024);
    const palette = extractPaletteCount ? paletteFromImage(loaded.bitmap, extractPaletteCount) : [];
    return { loaded, asset, palette };
  } catch (error) {
    loaded.bitmap.close();
    throw error;
  }
}

export async function decodeLogoUpload(
  blob: Blob,
  name: string,
): Promise<{ loaded: LoadedImage; asset: MediaAsset }> {
  const loaded = await logoFromImage(await loadImage(blob, name));
  try {
    const asset = await mediaAssetFromBitmap(loaded.bitmap, name, 512);
    return { loaded, asset };
  } catch (error) {
    loaded.bitmap.close();
    throw error;
  }
}

export function useStudioMedia(options: {
  onRestoredLogo: (asset: MediaAsset) => void;
  isSyncedFromServer: () => boolean;
}): StudioMediaHandles {
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [logo, setLogo] = useState<LoadedImage | null>(null);
  const [imageVersion, setImageVersion] = useState(0);

  const [imageSlot] = useState(() =>
    createMediaSlot({
      decode: decodeAsset,
      setBitmap: setSourceImage,
      onShow: (loaded) => {
        setImage(loaded);
        setImageVersion((version) => version + 1);
      },
    }),
  );
  const [logoSlot] = useState(() =>
    createMediaSlot({
      decode: decodeLogoAsset,
      setBitmap: setLogoImage,
      onShow: (loaded, dataUrl) => {
        setLogo(loaded);
        setImageVersion((version) => version + 1);
        if (loaded && dataUrl) {
          saveStoredLogo(loaded.name, dataUrl);
        } else {
          clearStoredLogo();
        }
      },
    }),
  );

  const restoringRef = useRef<Promise<void>>(Promise.resolve());
  const onRestoredLogoRef = useRef(options.onRestoredLogo);
  onRestoredLogoRef.current = options.onRestoredLogo;
  const isSyncedFromServerRef = useRef(options.isSyncedFromServer);
  isSyncedFromServerRef.current = options.isSyncedFromServer;

  useEffect(() => {
    const restoreLogo = async (asset: MediaAsset): Promise<void> => {
      const request = logoSlot.begin();
      const loaded = await decodeAsset(asset).catch(() => null);

      if (!logoSlot.isCurrent(request) || isSyncedFromServerRef.current()) {
        loaded?.bitmap.close();
      } else if (loaded) {
        logoSlot.show(loaded, asset.dataUrl);
        onRestoredLogoRef.current(asset);
      } else {
        clearStoredLogo();
      }
    };

    const stored = isSyncedFromServerRef.current() ? null : readStoredLogo();
    if (stored) {
      restoringRef.current = restoreLogo(stored);
    }

    return () => {
      imageSlot.dispose();
      logoSlot.dispose();
    };
  }, [imageSlot, logoSlot]);

  const syncFromMediaSnapshot = useCallback(
    (media: StudioMedia) => {
      imageSlot.sync(media.image);
      logoSlot.sync(media.logo);
    },
    [imageSlot, logoSlot],
  );

  const whenMediaReady = useCallback(async () => {
    await Promise.all([imageSlot.ready(), logoSlot.ready(), restoringRef.current]);
  }, [imageSlot, logoSlot]);

  return {
    image,
    logo,
    imageVersion,
    imageSlot,
    logoSlot,
    syncFromMediaSnapshot,
    whenMediaReady,
  };
}
