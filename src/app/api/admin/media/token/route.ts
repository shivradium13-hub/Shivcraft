import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";

import { route } from "@/server/api/http";
import { requireAdmin } from "@/server/auth/guards";
import { MAX_VIDEO_BYTES } from "@/server/uploads/video";

export const runtime = "nodejs";

/**
 * POST /api/admin/media/token — brokers a scoped, short-lived client-upload
 * token so admin catalogue art uploads straight to Vercel Blob (see
 * src/lib/admin/upload-media.ts for why direct uploads are needed).
 *
 * The browser never receives the store's read-write token — only a token
 * limited to one pathname, image/video content types and the size ceiling.
 * The `uploads` row is written by the finalize step in ../route.ts, not by an
 * onUploadCompleted webhook (which Vercel cannot deliver to localhost, and
 * which cannot hand the new row id back to the browser anyway).
 */
export const POST = route(async (request: Request) => {
  const body = (await request.json()) as HandleUploadBody;
  const result = await handleUpload({
    body,
    request,
    onBeforeGenerateToken: async () => {
      await requireAdmin();
      return {
        allowedContentTypes: ["image/*", "video/*"],
        maximumSizeInBytes: MAX_VIDEO_BYTES,
        addRandomSuffix: true,
      };
    },
  });
  return Response.json(result);
});
