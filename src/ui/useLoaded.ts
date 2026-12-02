import { useEffect, useState } from 'react';

/**
 * Loads something once for a form to start from. Unlike a live query it does not refresh
 * when the database changes, so a form is never reset or emptied while it is being saved.
 * Undefined while loading.
 */
export function useLoaded<T>(load: () => Promise<T>, key: string): T | undefined {
  const [state, setState] = useState<{ key: string; value: T }>();
  useEffect(() => {
    let current = true;
    load().then((value) => {
      if (current) setState({ key, value });
    });
    return () => {
      current = false;
    };
    // The key says when to load again; the loader itself is a new function on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return state?.key === key ? state.value : undefined;
}
