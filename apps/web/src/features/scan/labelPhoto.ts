/**
 * Keeps the label photo taken for the AI read in memory until the new-device form decides whether to attach it.
 * A Blob is not put in router state on purpose: history state size limits differ between browsers.
 */
let pending: { id: string; blob: Blob } | null = null;

export function stashLabelPhoto(blob: Blob): string {
  const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  pending = { id, blob };
  return id;
}

/** Returns the photo for this id, or null if another photo replaced it (only the latest is kept). */
export function getLabelPhoto(id: string | undefined): Blob | null {
  return id && pending?.id === id ? pending.blob : null;
}
