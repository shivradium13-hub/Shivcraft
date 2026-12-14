import { eq } from "drizzle-orm";

import { ok, route } from "@/server/api/http";
import { db } from "@/server/db";
import { orders, users } from "@/server/db/schema";
import { applyCourierStatus } from "@/server/delivery/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Delhivery status push (webhook). Delhivery POSTs a status whenever a parcel
 * is scanned, so the order updates itself the instant it happens — on top of the
 * hourly /api/cron/track-orders sweep that works even without this. Guarded by a
 * shared secret in the URL (?token=…) matching DELHIVERY_WEBHOOK_SECRET; register
 * the URL with that token in Delhivery One. Disabled until the secret is set.
 *
 * The actual status→order logic lives in applyCourierStatus so push, poll and the
 * manual "Refresh tracking" buttons all behave identically (and never double-
 * notify — applyCourierStatus skips a status it has already recorded).
 *
 * NOTE: Delhivery's exact webhook body differs per account. This reads the
 * waybill and a status string from the common locations; confirm the shape
 * against a real push and adjust `extract` if needed.
 */

/** Pull the waybill + status from Delhivery's (variable) webhook body. */
function extract(body: unknown): { waybill: string | null; status: string | null } {
  const b = body as Record<string, unknown>;
  const shipment = (b?.Shipment ?? b?.shipment ?? b) as Record<string, unknown> | undefined;
  const statusObj = (shipment?.Status ?? shipment?.status) as Record<string, unknown> | undefined;
  const waybill =
    (shipment?.AWB as string) ?? (shipment?.Waybill as string) ?? (b?.waybill as string) ?? (b?.AWB as string) ?? null;
  const status =
    (statusObj?.Status as string) ?? (statusObj?.status as string) ?? (b?.status as string) ?? null;
  return { waybill: waybill ? String(waybill) : null, status: status ? String(status) : null };
}

export const POST = route(async (request: Request) => {
  const secret = process.env.DELHIVERY_WEBHOOK_SECRET;
  const token = new URL(request.url).searchParams.get("token");
  // Disabled until a secret is set; and only the matching token is accepted.
  if (!secret || token !== secret) return ok({ ignored: true });

  const body = await request.json().catch(() => null);
  const { waybill, status } = extract(body);
  if (!waybill || !status) return ok({ ignored: true });

  const [order] = await db
    .select({
      id: orders.id,
      orderNumber: orders.orderNumber,
      status: orders.status,
      userId: orders.userId,
      email: users.email,
      phone: users.phone,
      awb: orders.delhiveryAwb,
      shipmentStatus: orders.shipmentStatus,
    })
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(eq(orders.delhiveryAwb, waybill))
    .limit(1);

  if (!order) return ok({ ignored: true });

  const result = await applyCourierStatus(order, status);
  return ok({ orderNumber: order.orderNumber, status, advanced: result.advanced });
});
