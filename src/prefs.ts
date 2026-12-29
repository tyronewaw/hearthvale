/** Small choices kept in this browser, apart from any world. */

/** Something remembered in this browser, or what it is when nothing is. */
export function recall(key: string, otherwise: string): string {
  try {
    return localStorage.getItem(key) ?? otherwise;
  } catch {
    return otherwise;
  }
}
export function remember(key: string, v: string): void {
  try {
    localStorage.setItem(key, v);
  } catch {
    /* storage blocked: it lasts for this visit */
  }
}
