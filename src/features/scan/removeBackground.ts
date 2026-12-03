export interface RemovalProgress {
  /** "download" while the cut-out tool is fetched (first time only), then "work". */
  stage: 'download' | 'work';
  /** 0 to 100 while downloading. */
  percent?: number;
}

/**
 * Removes the background from a photo, on this device. The photo is never uploaded.
 * The tool itself (about 80 MB) is downloaded the first time and kept for later use, and is
 * only loaded when this is called, so the rest of the app stays small and fast to open.
 * Returns a PNG with a see-through background.
 */
export async function removeBackground(
  photo: Blob,
  onProgress: (progress: RemovalProgress) => void,
): Promise<Blob> {
  const library = await import('@imgly/background-removal');
  const downloads = new Map<string, { current: number; total: number }>();

  return library.removeBackground(photo, {
    model: 'isnet_fp16',
    output: { format: 'image/png' },
    progress: (key, current, total) => {
      if (!key.startsWith('fetch:')) {
        onProgress({ stage: 'work' });
        return;
      }
      downloads.set(key, { current, total });
      let done = 0;
      let all = 0;
      for (const part of downloads.values()) {
        done += part.current;
        all += part.total;
      }
      onProgress({ stage: 'download', percent: all > 0 ? Math.round((done / all) * 100) : 0 });
    },
  });
}
