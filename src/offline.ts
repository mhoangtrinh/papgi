// Some parts of papgi download the first time they're used, then stay on the device: the fonts
// for editing text and the text recognition program and languages. Offline before that, papgi
// says so up front instead of failing halfway.

/** Are all of these files already on this device (in papgi's offline storage)? Can't tell → true. */
export async function stored(urls: string[]): Promise<boolean> {
  if (typeof caches === "undefined") return true;
  try {
    for (const u of urls) if (!(await caches.match(u))) return false;
    return true;
  } catch {
    return true;
  }
}

/** Is at least one of these files on this device? Can't tell → true. */
export async function storedAny(urls: string[]): Promise<boolean> {
  if (typeof caches === "undefined") return true;
  try {
    for (const u of urls) if (await caches.match(u)) return true;
    return false;
  } catch {
    return true;
  }
}

/** Offline, with no way to get files that were never downloaded? (Online they just download.) */
export function offline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** The message for a download that failed (or would fail) because there's no internet. */
export const NEEDS_INTERNET = {
  edit: "Editing text needs the internet once: papgi downloads the fonts for it the first time, then they work offline too. Connect and try again.",
  ocr: "Text recognition needs the internet the first time: the program and each language download once, then they work offline too. Connect and try again.",
};
