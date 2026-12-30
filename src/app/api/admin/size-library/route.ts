import { ok, route } from "@/server/api/http";
import { listSizeLibrary } from "@/server/admin/sizeLibrary";
import { requireAdmin } from "@/server/auth/guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/admin/size-library — every category with its sizes nested.
 *  Used by the product editor to offer saved sizes. */
export const GET = route(async () => {
  await requireAdmin();
  return ok({ categories: await listSizeLibrary() });
});
