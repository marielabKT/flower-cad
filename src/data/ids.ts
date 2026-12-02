/**
 * A unique id for a new record. crypto.randomUUID only exists on HTTPS and localhost,
 * so fall back to building one when the app is opened over plain http on the home network.
 */
export function newId(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}
