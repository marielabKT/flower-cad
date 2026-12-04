import { useEffect, useRef, useState } from 'react';
import { getImage } from '../../data/items';
import { fitWithin } from '../../domain/cutout';
import type { AlphaMask } from '../../domain/design';
import type { Item } from '../../domain/types';

export interface LoadedImage {
  url: string;
  element: HTMLImageElement;
  /** Width divided by height. */
  aspect: number;
  /** Which parts of the picture are solid, for telling a tap on a petal from a tap on empty space. */
  mask: AlphaMask;
}

const MASK_SIDE = 64;

function readMask(element: HTMLImageElement): AlphaMask {
  const { width, height } = fitWithin(element.naturalWidth, element.naturalHeight, MASK_SIDE);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(element, 0, 0, width, height);
  const rgba = context.getImageData(0, 0, width, height).data;
  const alpha = new Uint8Array(width * height);
  for (let i = 0; i < alpha.length; i += 1) alpha[i] = rgba[i * 4 + 3];
  return { width, height, alpha };
}

/**
 * Loads the picture (cut-out if there is one, else the photo) of each item placed in a design.
 * Only items actually used are loaded, to keep memory low on a phone.
 * Returns pictures by item id; an item without a picture is simply absent.
 */
export function useDesignImages(itemIds: string[], items: Map<string, Item>): Map<string, LoadedImage> {
  const [images, setImages] = useState(new Map<string, LoadedImage>());
  const requested = useRef(new Set<string>());
  const alive = useRef(true);
  const urls = useRef<string[]>([]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      urls.current.forEach((url) => URL.revokeObjectURL(url));
      urls.current = [];
      requested.current.clear();
    };
  }, []);

  const wanted = [...new Set(itemIds)].sort().join(' ');
  useEffect(() => {
    for (const itemId of wanted.split(' ')) {
      const item = items.get(itemId);
      const imageId = item?.cutoutId ?? item?.photoId;
      if (!imageId || requested.current.has(itemId)) continue;
      requested.current.add(itemId);
      void (async () => {
        const blob = await getImage(imageId);
        if (!blob || !alive.current) return;
        const url = URL.createObjectURL(blob);
        urls.current.push(url);
        const element = new Image();
        element.src = url;
        try {
          await element.decode();
        } catch {
          return;
        }
        if (!alive.current || element.naturalWidth === 0) return;
        const loaded: LoadedImage = {
          url,
          element,
          aspect: element.naturalWidth / element.naturalHeight,
          mask: readMask(element),
        };
        setImages((current) => new Map(current).set(itemId, loaded));
      })();
    }
  }, [wanted, items]);

  return images;
}
