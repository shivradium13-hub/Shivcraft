import { and, eq, inArray, isNotNull } from "drizzle-orm";

import { STATUS_FLOW, type OrderStatus } from "@/server/admin/orders";
import { db } from "@/server/db";
import { orderEvents, orders, payments, users } from "@/server/db/schema";
import { isDelhiveryConfigured, trackShipment, type TrackResult } from "@/server/delivery/delhivery";
import { notifyOrderEvent, type OrderEvent } from "@/server/notify/orderNotify";

/**
 * One place the courier's status becomes the order's status. Used by three
 * callers so they all behave identically:
 *   - the scheduled cron (/api/cron/track-orders) — the real "automatic" path,
 *   - the Delhivery webhook (/api/webhooks/delhivery) — instant push, if set up,
 *   - the manual "Refresh tracking" buttons (admin + customer).
 *
 * The order only ever moves FORWARD (PLACED → … → DELIVERED), matching
 * STATUS_FLOW; a courier scan can never send it backwards.
 */

type Classified = {
  event: OrderEvent | null;
  /** The forward stage to advance the order to, or null to only store the raw status. */
  advanceTo: "OUT_FOR_DELIVERY" | "DELIVERED" | null;
};

/** Map Delhivery's free-text status onto our order stages + customer event. */
export function classifyCourierStatus(status: string): Classified {
  const s = status.toLowerCase();
  if (s.includes("delivered") && !s.includes("undelivered")) {
    return { event: "DELIVERED", advanceTo: "DELIVERED" };
  }
  if (s.includes("out for delivery") || s.includes("out-for-delivery")) {
    return { event: "OUT_FOR_DELIVERY", advanceTo: "OUT_FOR_DELIVERY" };
  }
  if (s.includes("rto") || s.includes("return")) return { event: "NDR", advanceTo: null };
  if (s.includes("undelivered") || s.includes("ndr") || s.includes("not delivered")) {
    return { event: "NDR", advanceTo: null };
  }
  if (s.includes("transit") || s.includes("dispatched") || s.includes("manifest") || s.includes("picked")) {
    return { event: "SHIPPED", advanceTo: null };
  }
  return { event: null, advanceTo: null };
}

/** The order fields the apply step needs. Any caller can build this. */
export type TrackableOrder = {
  id: string;
  orderNumber: string;
  status: OrderStatus;
  userId: string;
  email: string | null;
  phone: string | null;
  awb: string | null;
  /** The last courier status we stored — used to skip repeat work. */
  shipmentStatus: string | null;
};

export type ApplyResult = {
  /** Did anything change (status stored and/or order advanced)? */
  changed: boolean;
  /** Did the order move to a new forward stage? */
  advanced: boolean;
  newStatus: OrderStatus | null;
};

/**
 * Apply one raw courier status to an order. Idempotent and spam-safe: if the raw
 * status has not changed AND the order cannot advance, it does nothing — so
 * running this every hour never re-notifies a customer about the same scan.
 */
export async function applyCourierStatus(order: TrackableOrder, rawStatus: string): Promise<ApplyResult> {
  const raw = rawStatus.trim();
  if (!raw) return { changed: false, advanced: false, newStatus: null };

  const sameRaw = order.shipmentStatus === raw;
  const { event, advanceTo } = classifyCourierStatus(raw);

  const currentIndex = STATUS_FLOW.indexOf(order.status);
  const targetIndex = advanceTo ? STATUS_FLOW.indexOf(advanceTo) : -1;
  const shouldAdvance =
    advanceTo != null && currentIndex >= 0 && targetIndex > currentIndex && order.status !== "CANCELLED";

  // Nothing new to record: the courier repeated a status we already have and the
  // order is already at (or past) the matching stage. Skip — no write, no notify.
  if (sameRaw && !shouldAdvance) return { changed: false, advanced: false, newStatus: null };

  await db.transaction(async (tx) => {
    await tx
      .update(orders)
      .set({ shipmentStatus: raw, ...(shouldAdvance ? { status: advanceTo! } : {}), updatedAt: new Date() })
      .where(eq(orders.id, order.id));

    if (shouldAdvance) {
      await tx.insert(orderEvents).values({
        orderId: order.id,
        status: advanceTo!,
        note: `Delhivery: ${raw}`,
        actorId: null,
      });
      // Cash on delivery settles at the door (harmless on a prepaid-only shop).
      if (advanceTo === "DELIVERED") {
        await tx
          .update(payments)
          .set({ status: "PAID", updatedAt: new Date() })
          .where(and(eq(payments.orderId, order.id), eq(payments.status, "COD_PENDING")));
      }
    }
  });

  // Notify only on a genuine forward move, or on a fresh delivery problem (NDR/RTO
  // whose raw text just changed). A plain in-transit scan never pings the customer.
  const shouldNotify = shouldAdvance || (event === "NDR" && !sameRaw);
  if (event && shouldNotify) {
    await notifyOrderEvent(event, {
      userId: order.userId,
      orderId: order.id,
      orderNumber: order.orderNumber,
      email: order.email,
      phone: order.phone,
      awb: order.awb,
    });
  }

  return { changed: true, advanced: shouldAdvance, newStatus: shouldAdvance ? advanceTo! : null };
}

/** Select the full order row (with customer contact) the apply step needs. */
const trackableColumns = {
  id: orders.id,
  orderNumber: orders.orderNumber,
  status: orders.status,
  userId: orders.userId,
  email: users.email,
  phone: users.phone,
  awb: orders.delhiveryAwb,
  shipmentStatus: orders.shipmentStatus,
} as const;

/**
 * Pull the latest courier status for ONE order and apply it (store + advance +
 * notify). Returns the raw tracking result for the UI, or null when Delhivery is
 * not configured, the order has no AWB, or the courier has no scan yet — callers
 * then show an honest "no update yet" state rather than inventing one.
 */
export async function refreshOrderTracking(order: { id: string }): Promise<TrackResult | null> {
  const [row] = await db
    .select(trackableColumns)
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(eq(orders.id, order.id))
    .limit(1);

  if (!row || !row.awb) return null;

  const result = await trackShipment(row.awb);
  if (!result || !result.status) return null;

  await applyCourierStatus(row, result.status);
  return result;
}

export type SyncReport = { scanned: number; advanced: number; errors: number };

/**
 * The scheduled sweep: for every in-flight shipment (has an AWB and is SHIPPED or
 * OUT_FOR_DELIVERY), pull Delhivery's latest status and apply it. This is what
 * makes order status update automatically — no webhook registration or clicks
 * needed. A no-op when Delhivery isn't configured. Best-effort per order: one
 * failing lookup never stops the rest.
 */
export async function syncActiveShipments(opts: { limit?: number } = {}): Promise<SyncReport> {
  if (!isDelhiveryConfigured()) return { scanned: 0, advanced: 0, errors: 0 };

  const rows = await db
    .select(trackableColumns)
    .from(orders)
    .innerJoin(users, eq(users.id, orders.userId))
    .where(and(isNotNull(orders.delhiveryAwb), inArray(orders.status, ["SHIPPED", "OUT_FOR_DELIVERY"])))
    .limit(opts.limit ?? 300);

  let advanced = 0;
  let errors = 0;
  for (const row of rows) {
    try {
      const result = await trackShipment(row.awb!);
      if (result?.status) {
        const r = await applyCourierStatus(row, result.status);
        if (r.advanced) advanced += 1;
      }
    } catch (error) {
      errors += 1;
      console.error(`[track-orders] failed for ${row.orderNumber}:`, error);
    }
  }

  return { scanned: rows.length, advanced, errors };
}
