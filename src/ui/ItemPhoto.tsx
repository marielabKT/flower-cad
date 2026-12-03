import { useEffect, useState } from 'react';
import { getImage } from '../data/items';

/** A blob shown as an image needs a temporary address, released again when it is no longer shown. */
export function useBlobUrl(blob: Blob | null | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) {
      setUrl(undefined);
      return;
    }
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

/** A stored image, loaded by id. Undefined while loading or when there is none. */
export function useStoredImage(imageId: string | undefined): Blob | undefined {
  const [blob, setBlob] = useState<Blob>();
  useEffect(() => {
    let current = true;
    setBlob(undefined);
    if (imageId) {
      getImage(imageId).then((found) => {
        if (current) setBlob(found);
      });
    }
    return () => {
      current = false;
    };
  }, [imageId]);
  return blob;
}

export function ItemPhoto({
  imageId,
  alt,
  large = false,
  cutout = false,
}: {
  imageId?: string;
  alt: string;
  large?: boolean;
  /** The image has a see-through background, so show all of it instead of cropping to fill. */
  cutout?: boolean;
}) {
  const className = (large ? 'photo-large' : 'thumb') + (cutout ? ' cutout' : '');
  const url = useBlobUrl(useStoredImage(imageId));

  return url ? (
    <img className={className} src={url} alt={alt} />
  ) : large ? null : (
    <div className="thumb thumb-empty" aria-hidden="true" />
  );
}
