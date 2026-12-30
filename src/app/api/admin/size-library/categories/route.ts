import { sizeCategorySchema } from "@/lib/adminValidation";
import { created, readJson, route } from "@/server/api/http";
import { createSizeCategory } from "@/server/admin/sizeLibrary";
import { requireAdmin } from "@/server/auth/guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const POST = route(async (request: Request) => {
  await requireAdmin();
  const input = await readJson(request, sizeCategorySchema);
  const row = await createSizeCategory(input);
  return created({ category: row });
});
