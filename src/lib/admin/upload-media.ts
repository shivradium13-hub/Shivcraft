import { upload } from "@vercel/blob/client";

/**
 * Admin catalogue uploads (product, category, banner and customizer artwork —
 * images and short clips), sent straight to Vercel Blob from the browser.
 *
 * Going direct to Blob is what lets large files through. A POST that streams
 * through a Vercel Function has a hard 4.5 MB request-body cap on the platform,
 * below the app's own 20 MB limit — so the old form-upload was silently
 * rejected by Vercel (a non-JSON 413) on any image above ~4.5 MB and never even
 * reached our handler. A client upload has no such cap: the file goes to Blob
 * directly, and a tiny JSON "finalize" call records it in `uploads`.
 */

const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const MAX_VIDEO_BYTES = 50 * 1024 * 1024;

export type UploadedMedia = {
  id: string;
  url: string;
  kind: "image" | "video";
  contentType: string;
  bytes: number;
};

/** A calm, filesystem-safe object name; Blob adds a random suffix for uniqueness. */
function safePathname(name: string): string {
  const cleaned = (name || "upload")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/^-+/, "")
    .slice(-80);
  return `catalogue/${cleaned || "upload"}`;
}

export async function uploadMedia(file: File): Promise<UploadedMedia> {
  if (file.size === 0) throw new Error("That file is empty.");

  const isImage = file.type.startsWith("image/");
  const isVideo = file.type.startsWith("video/");
  if (!isImage && !isVideo) {
    throw new Error("That file is not an image or video. Use a JPG, PNG, WebP, MP4 or WebM.");
  }

  const limit = isVideo ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > limit) {
    const mb = (file.size / 1024 / 1024).toFixed(1);
    throw new Error(
      isVideo
        ? `That video is ${mb} MB. The limit is 50 MB — trim it or export a smaller version.`
        : `That image is ${mb} MB. The limit is 20 MB — try a smaller version.`,
    );
  }

  let blob;
  try {
    blob = await upload(safePathname(file.name), file, {
      access: "private",
      handleUploadUrl: "/api/admin/media/token",
      contentType: file.type || undefined,
      // Split big files into parts that upload in parallel and retry on their own.
      multipart: file.size > 10 * 1024 * 1024,
    });
  } catch (err) {
    // The Blob SDK's raw errors aren't customer-friendly; keep the wording calm.
    const msg = err instanceof Error ? err.message : "";
    throw new Error(
      /too large|not allowed|content type|size/i.test(msg)
        ? "That file was rejected — check it is a JPG, PNG, WebP, MP4 or WebM within the size limit."
        : "The upload did not finish. Please check your connection and try again.",
    );
  }

  // Finalize: record the blob in our `uploads` table and get the media id back.
  const res = await fetch("/api/admin/media", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ pathname: blob.pathname, originalName: file.name }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.data?.url) {
    throw new Error(json?.error?.message ?? "That file could not be saved. Please try again.");
  }
  return json.data as UploadedMedia;
}
