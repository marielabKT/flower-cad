/*
 * Getting a new release onto a phone that already has the app.
 *
 * The app is kept on the phone by a service worker so it opens with no internet. The cost is
 * that a new release is fetched in the background while the old one is still on screen, and
 * without help it only shows after the page has been loaded twice more. This file closes that
 * gap: it looks for a new release whenever the app is opened or brought back to the front, and
 * switches to it as soon as that is safe.
 */

/** When this copy of the app was built, set by the build. */
export const BUILD_TIME: string = __BUILD_TIME__;

/** How long after opening a reload is taken to be harmless: nothing has been typed yet. */
const JUST_OPENED_MS = 15_000;

let registration: ServiceWorkerRegistration | undefined;
let waitingToReload = false;
const listeners = new Set<() => void>();

/** Calls `listener` when a new release is ready but switching now might interrupt typing. */
export function onUpdateWaiting(listener: () => void): () => void {
  listeners.add(listener);
  if (waitingToReload) listener();
  return () => listeners.delete(listener);
}

export function applyUpdate(): void {
  window.location.reload();
}

/**
 * Asks the server whether there is a newer release. Resolves true if one was found, in which
 * case the app switches to it by itself shortly after.
 */
export async function checkForUpdate(): Promise<boolean> {
  if (!registration) return false;
  try {
    await registration.update();
  } catch {
    return false; // no internet
  }
  return Boolean(registration.installing || registration.waiting) || waitingToReload;
}

export function startUpdates(): void {
  // The development server has no service worker; only a built release does.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  const openedAt = Date.now();

  // "controllerchange" fires when a newly fetched release takes over. The very first time the
  // app is installed it fires too, with nothing to switch from, so that one is ignored.
  let controlled = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const isUpdate = controlled;
    controlled = true;
    if (!isUpdate) return;
    if (document.visibilityState === 'hidden' || Date.now() - openedAt < JUST_OPENED_MS) {
      applyUpdate();
    } else {
      // The app is in use. Reloading could throw away a half-typed form, so offer it instead,
      // and take it silently the next time the app is put in the background.
      waitingToReload = true;
      listeners.forEach((listener) => listener());
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && waitingToReload) applyUpdate();
    if (document.visibilityState === 'visible') void checkForUpdate();
  });

  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register('./sw.js', { scope: './' })
      .then((registered) => {
        registration = registered;
        // A tab left open for days still finds out.
        setInterval(() => void checkForUpdate(), 60 * 60 * 1000);
      })
      .catch(() => {
        // Without a service worker the app still works online; it just cannot open offline.
      });
  });
}
