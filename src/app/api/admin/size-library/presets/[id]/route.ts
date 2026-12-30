import { sizePresetUpdateSchema } from "@/lib/adminValidation";
import { ok, readJson, route } from "@/server/api/http";
import { deleteSizePreset, updateSizePreset } from "@/server/admin/sizeLibrary";
import { requireAdmin } from "@/server/auth/guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const PATCH = route(
  async (request: Request, context: RouteContext<"/api/admin/size-library/presets/[id]">) => {
    await requireAdmin();
    const { id } = await context.params;
    const input = await readJson(request, sizePresetUpdateSchema);
    const row = await updateSizePreset(id, input);
    return ok({ preset: row });
  },
);

export const DELETE = route(
  async (_request: Request, context: RouteContext<"/api/admin/size-library/presets/[id]">) => {
    await requireAdmin();
    const { id } = await context.params;
    await deleteSizePreset(id);
    return ok({ deleted: true });
  },
);
