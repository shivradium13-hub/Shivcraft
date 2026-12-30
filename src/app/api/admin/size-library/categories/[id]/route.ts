import { sizeCategoryUpdateSchema } from "@/lib/adminValidation";
import { ok, readJson, route } from "@/server/api/http";
import { deleteSizeCategory, updateSizeCategory } from "@/server/admin/sizeLibrary";
import { requireAdmin } from "@/server/auth/guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = route(
  async (request: Request, context: RouteContext<"/api/admin/size-library/categories/[id]">) => {
    await requireAdmin();
    const { id } = await context.params;
    const input = await readJson(request, sizeCategoryUpdateSchema);
    const row = await updateSizeCategory(id, input);
    return ok({ category: row });
  },
);

export const DELETE = route(
  async (_request: Request, context: RouteContext<"/api/admin/size-library/categories/[id]">) => {
    await requireAdmin();
    const { id } = await context.params;
    await deleteSizeCategory(id);
    return ok({ deleted: true });
  },
);
