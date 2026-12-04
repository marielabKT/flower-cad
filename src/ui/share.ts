/** Starts a download of a file made in the app. */
export function download(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before the address is released.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Whether this browser can hand a file to other apps (the phone's share sheet). */
export function canShareFiles(): boolean {
  return typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
}

/**
 * Opens the share sheet with a file. "cancelled" means the person closed the sheet;
 * "unsupported" means this browser cannot share this file, so offer a download instead.
 */
export async function shareFile(file: File, title: string): Promise<'shared' | 'cancelled' | 'unsupported'> {
  if (!canShareFiles() || !navigator.canShare({ files: [file] })) return 'unsupported';
  try {
    await navigator.share({ files: [file], title });
    return 'shared';
  } catch (problem) {
    if (problem instanceof DOMException && problem.name === 'AbortError') return 'cancelled';
    throw problem;
  }
}
