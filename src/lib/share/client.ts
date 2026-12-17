"use client";

/**
 * Hand a file or link to the device's own share sheet (Web Share API): on a phone that's the
 * same menu as in the Photos or Files app, so it can go to WhatsApp, mail, Files, AirDrop, etc.
 * Where the browser can't share files (most desktop browsers), the file downloads instead and a
 * link is copied.
 */

export type ShareOutcome = "shared" | "cancelled" | "downloaded" | "copied" | "needs-tap";

export const canShareFiles = (file: File) =>
  typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [file] });

const errorName = (err: unknown) => (err instanceof Error || err instanceof DOMException ? err.name : "");

export async function shareFile(file: File, title: string): Promise<ShareOutcome> {
  if (canShareFiles(file)) {
    try {
      // Files only, with a title: adding text or a url makes some apps drop the file.
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (err) {
      const name = errorName(err);
      if (name === "AbortError") return "cancelled";
      // The browser wants a fresh tap (loading the file took too long after the first one).
      if (name === "NotAllowedError") return "needs-tap";
      throw err;
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return "downloaded";
}

export async function shareLink(url: string, title: string): Promise<ShareOutcome> {
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url });
      return "shared";
    } catch (err) {
      const name = errorName(err);
      if (name === "AbortError") return "cancelled";
      if (name !== "NotAllowedError") throw err;
    }
  }
  await navigator.clipboard.writeText(url);
  return "copied";
}
