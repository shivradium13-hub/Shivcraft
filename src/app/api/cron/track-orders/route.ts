import { syncActiveShipments } from "@/server/delivery/tracking";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/cron/track-orders — pulls the latest Delhivery status for every
 * in-flight order and advances it (Shipped → Out for delivery → Delivered),
 * notifying the customer on each forward move. This is what makes order status
 * update automatically, without anyone clicking or Delhivery pushing a webhook.
 *
 * Invoked by Vercel Cron (see vercel.json), guarded by CRON_SECRET sent as a
 * Bearer token. Safe to run often: `applyCourierStatus` skips orders whose
 * status has not changed, so repeat runs never re-notify. A no-op when Delhivery
 * is not configured.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }

  try {
    const report = await syncActiveShipments();
    console.info(
      `[cron] track-orders: scanned ${report.scanned}, advanced ${report.advanced}, errors ${report.errors}`,
    );
    return Response.json({ ok: true, ...report });
  } catch (error) {
    console.error("[cron] track-orders failed:", error);
    return new Response("error", { status: 500 });
  }
}
