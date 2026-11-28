/** Where the mirror tools read and write inside a client folder (template-contract §11). */
import path from "node:path";

/** clients/<id>/mirror/: the capture (Git-ignored) and the media plan (tracked). */
export function mirrorDir(clientDir: string): string {
  return path.join(clientDir, "mirror");
}

/** clients/<id>/mirror/capture/: one JSON per old page plus reference screenshots. Git-ignored. */
export function captureDir(clientDir: string): string {
  return path.join(mirrorDir(clientDir), "capture");
}

/** clients/<id>/mirror/media-plan.json: every placeholder photo and where its original lives. */
export function mediaPlanFile(clientDir: string): string {
  return path.join(mirrorDir(clientDir), "media-plan.json");
}

/** A file-system-safe name for an old URL path ("/" → "index", "/a/b/" → "a__b"). */
export function pageFileStem(urlPath: string): string {
  const segments = urlPath.split("/").filter((segment) => segment !== "");
  if (segments.length === 0) {
    return "index";
  }
  return segments.join("__").replace(/[^A-Za-z0-9_.-]/g, "-");
}
