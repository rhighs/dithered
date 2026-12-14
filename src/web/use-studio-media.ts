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
import { setLogoImage, setSourceImage } from "./renderer.ts";
import { clearStoredLogo, readStoredLogo, saveStoredLogo } from "./studio-persistence.ts";

export type StudioMediaHandles = {
  image: LoadedImage | null;
  logo: LoadedImage | null;
  imageVersion: number;
  decodeImageUpload: (
    blob: Blob,
    name: string,
    extractPaletteCount?: number,
  ) => Promise<{ loaded: LoadedImage; asset: MediaAsset; palette: string[] }>;
  decodeLogoUpload: (
    blob: Blob,
    name: string,
  ) => Promise<{ loaded: LoadedImage; asset: MediaAsset }>;
  applyImageBitmap: (loaded: LoadedImage | null, dataUrl: string | null) => void;
  applyLogoBitmap: (loaded: LoadedImage | null, dataUrl: string | null) => void;
  syncFromMediaSnapshot: (media: StudioMedia) => void;
  whenMediaReady: () => Promise<void>;
  invalidateImageRequest: () => number;
  invalidateLogoRequest: () => number;
  isCurrentImageRequest: (id: number) => boolean;
  isCurrentLogoRequest: (id: number) => boolean;
  isMounted: () => boolean;
};

export function useStudioMedia(options: {
  onRestoredLogo: (asset: MediaAsset) => void;
  isSyncedFromServer: () => boolean;
}): StudioMediaHandles {
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [logo, setLogo] = useState<LoadedImage | null>(null);
  const [imageVersion, setImageVersion] = useState(0);

  const imageRequestRef = useRef(0);
  const logoRequestRef = useRef(0);
  const mountedRef = useRef(true);
  const shownImageRef = useRef<LoadedImage | null>(null);
  const shownLogoRef = useRef<LoadedImage | null>(null);
  const imageDataUrlRef = useRef<string | null>(null);
  const logoDataUrlRef = useRef<string | null>(null);
  const imagePendingRef = useRef<Promise<void>>(Promise.resolve());
  const logoPendingRef = useRef<Promise<void>>(Promise.resolve());
  const onRestoredLogoRef = useRef(options.onRestoredLogo);
  onRestoredLogoRef.current = options.onRestoredLogo;
  const isSyncedFromServerRef = useRef(options.isSyncedFromServer);
  isSyncedFromServerRef.current = options.isSyncedFromServer;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      imageRequestRef.current++;
      logoRequestRef.current++;
    };
  }, []);

  useEffect(() => {
    setSourceImage(image?.bitmap ?? null);
    setImageVersion((version) => version + 1);
    if (shownImageRef.current && shownImageRef.current !== image) {
      shownImageRef.current.bitmap.close();
    }

    shownImageRef.current = image;
  }, [image]);

  useEffect(() => {
    setLogoImage(logo?.bitmap ?? null);
    setImageVersion((version) => version + 1);
    if (shownLogoRef.current && shownLogoRef.current !== logo) {
      shownLogoRef.current.bitmap.close();
    }

    shownLogoRef.current = logo;
  }, [logo]);

  useEffect(() => {
    if (isSyncedFromServerRef.current()) {
      return;
    }

    const request = logoRequestRef.current;
    const stored = readStoredLogo();
    if (!stored) {
      return;
    }

    const pending = fetch(stored.url)
      .then((response) => response.blob())
      .then((blob) => loadImage(blob, stored.name))
      .then(
        async (loaded) => {
          if (
            !mountedRef.current ||
            request !== logoRequestRef.current ||
            isSyncedFromServerRef.current()
          ) {
            loaded.bitmap.close();
            return;
          }

          const asset = await mediaAssetFromBitmap(loaded.bitmap, stored.name, 512);
          if (
            !mountedRef.current ||
            request !== logoRequestRef.current ||
            isSyncedFromServerRef.current()
          ) {
            loaded.bitmap.close();
            return;
          }

          logoDataUrlRef.current = asset.dataUrl;
          setLogoImage(loaded.bitmap);
          setLogo(loaded);
          onRestoredLogoRef.current(asset);
        },
        () => {
          if (request === logoRequestRef.current && !isSyncedFromServerRef.current()) {
            clearStoredLogo();
          }
        },
      );
    logoPendingRef.current = pending;
  }, []);

  const applyImageBitmap = useCallback((loaded: LoadedImage | null, dataUrl: string | null) => {
    imageDataUrlRef.current = dataUrl;
    setSourceImage(loaded?.bitmap ?? null);
    setImage(loaded);
  }, []);

  const applyLogoBitmap = useCallback((loaded: LoadedImage | null, dataUrl: string | null) => {
    logoDataUrlRef.current = dataUrl;
    setLogoImage(loaded?.bitmap ?? null);
    setLogo(loaded);
    if (loaded && dataUrl) {
      saveStoredLogo(loaded.name, dataUrl);
    } else if (!loaded) {
      clearStoredLogo();
    }
  }, []);

  const decodeImageUpload = useCallback(
    async (
      blob: Blob,
      name: string,
      extractPaletteCount?: number,
    ): Promise<{ loaded: LoadedImage; asset: MediaAsset; palette: string[] }> => {
      const loaded = await loadImage(blob, name);
      try {
        const asset = await mediaAssetFromBitmap(loaded.bitmap, name, 1024);
        const palette = extractPaletteCount
          ? paletteFromImage(loaded.bitmap, extractPaletteCount)
          : [];
        return { loaded, asset, palette };
      } catch (error) {
        loaded.bitmap.close();
        throw error;
      }
    },
    [],
  );

  const decodeLogoUpload = useCallback(
    async (blob: Blob, name: string): Promise<{ loaded: LoadedImage; asset: MediaAsset }> => {
      const loaded = await logoFromImage(await loadImage(blob, name));
      try {
        const asset = await mediaAssetFromBitmap(loaded.bitmap, name, 512);
        return { loaded, asset };
      } catch (error) {
        loaded.bitmap.close();
        throw error;
      }
    },
    [],
  );

  const syncFromMediaSnapshot = useCallback(
    (media: StudioMedia) => {
      const nextImage = media.image;
      if (!nextImage) {
        imageRequestRef.current++;
        imagePendingRef.current = Promise.resolve();
        if (imageDataUrlRef.current !== null || shownImageRef.current !== null) {
          applyImageBitmap(null, null);
        }
      } else if (nextImage.dataUrl !== imageDataUrlRef.current) {
        const request = ++imageRequestRef.current;
        const blob = base64ToBlob(nextImage.data, nextImage.mime);
        const pending = loadImage(blob, nextImage.name)
          .then((loaded) => {
            if (mountedRef.current && request === imageRequestRef.current) {
              applyImageBitmap(loaded, nextImage.dataUrl);
            } else {
              loaded.bitmap.close();
            }
          })
          .catch((error) => {
            console.debug("media sync: image decode skipped", error);
          });
        imagePendingRef.current = pending;
      }

      const nextLogo = media.logo;
      if (!nextLogo) {
        logoRequestRef.current++;
        logoPendingRef.current = Promise.resolve();
        if (logoDataUrlRef.current !== null || shownLogoRef.current !== null) {
          applyLogoBitmap(null, null);
        }
      } else if (nextLogo.dataUrl !== logoDataUrlRef.current) {
        const request = ++logoRequestRef.current;
        const blob = base64ToBlob(nextLogo.data, nextLogo.mime);
        const pending = loadImage(blob, nextLogo.name)
          .then((decoded) => logoFromImage(decoded))
          .then((loaded) => {
            if (mountedRef.current && request === logoRequestRef.current) {
              applyLogoBitmap(loaded, nextLogo.dataUrl);
            } else {
              loaded.bitmap.close();
            }
          })
          .catch((error) => {
            console.debug("media sync: logo decode skipped", error);
          });
        logoPendingRef.current = pending;
      }
    },
    [applyImageBitmap, applyLogoBitmap],
  );

  const whenMediaReady = useCallback(async () => {
    await Promise.all([imagePendingRef.current, logoPendingRef.current]);
  }, []);

  const invalidateImageRequest = useCallback(() => ++imageRequestRef.current, []);
  const invalidateLogoRequest = useCallback(() => ++logoRequestRef.current, []);
  const isCurrentImageRequest = useCallback((id: number) => id === imageRequestRef.current, []);
  const isCurrentLogoRequest = useCallback((id: number) => id === logoRequestRef.current, []);
  const isMounted = useCallback(() => mountedRef.current, []);

  return {
    image,
    logo,
    imageVersion,
    decodeImageUpload,
    decodeLogoUpload,
    applyImageBitmap,
    applyLogoBitmap,
    syncFromMediaSnapshot,
    whenMediaReady,
    invalidateImageRequest,
    invalidateLogoRequest,
    isCurrentImageRequest,
    isCurrentLogoRequest,
    isMounted,
  };
}
