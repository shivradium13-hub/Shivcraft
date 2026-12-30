import { head } from "@vercel/blob";
import { z } from "zod";

import { ApiError, created, readJson, route } from "@/server/api/http";
import { requireAdmin } from "@/server/auth/guards";
import { db } from "@/server/db";
import { uploads } from "@/server/db/schema";
import { MAX_IMAGE_BYTES } from "@/server/uploads/image";

export const runtime = "nodejs";

const Body = z.object({
  pathname: z.string().min(1).max(500),
  originalName: z.string().max(300).optional(),
});

/**
 * POST /api/admin/media — finalize an admin catalogue upload (product and
 * category artwork, banners, customizer art: images and short clips).
 *
 * The bytes went straight to Vercel Blob from the browser (see ./token/route.ts
 * and src/lib/admin/upload-media.ts — that is what lets files above Vercel's
 * 4.5 MB function-body cap through). Here we read the authoritative size and
 * content type back from Blob — never trusting the client's claim — confirm it
 * is an image or short clip, and record it in `uploads`.
 *
 * Both images and clips are stored PRIVATE and served through /api/media/[id]
 * (which serves only PUBLIC-flagged rows and never checks ownership; customer
 * photos stay on /api/uploads/[id], which always does).
 */
export const POST = route(async (request: Request) => {
  const admin = await requireAdmin();
  const { pathname, originalName } = await readJson(request, Body);

  const meta = await head(pathname).catch(() => null);
  if (!meta) throw new ApiError("BAD_REQUEST", "That upload could not be found. Please try again.");

  const contentType = meta.contentType || "";
  const kind = contentType.startsWith("image/")
    ? "image"
    : contentType.startsWith("video/")
      ? "video"
      : null;
  if (!kind) throw new ApiError("BAD_REQUEST", "That file is not an image or video.");
  if (kind === "image" && meta.size > MAX_IMAGE_BYTES) {
    throw new ApiError("BAD_REQUEST", "That image is over the 20 MB limit. Try a smaller version.");
  }

  const [row] = await db
    .insert(uploads)
    .values({
      pathname: meta.pathname,
      contentType,
      bytes: meta.size,
      originalName: (originalName ?? meta.pathname).slice(0, 200),
      userId: admin.id,
      visibility: "PUBLIC",
      // Catalogue art is in use from the moment it is uploaded.
      attachedAt: new Date(),
    })
    .returning({ id: uploads.id });

  return created({ id: row.id, url: `/api/media/${row.id}`, kind, contentType, bytes: meta.size });
});
