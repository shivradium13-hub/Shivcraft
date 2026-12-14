/**
 * Delhivery (B2C last-mile) over its REST API rather than through an SDK.
 *
 * Like the Razorpay client (src/server/payments/razorpay.ts) this is plain
 * HTTPS + a token header, so a dependency would add supply-chain surface for no
 * benefit. Config is read from the environment and the whole thing is a no-op
 * until the shop owner sets the variables — the storefront falls back to the
 * postal-zone estimate and the admin simply does not show the Delhivery actions.
 *
 * NOTE: written against Delhivery's documented B2C API, but NO live call has
 * been made from this machine. The exact request/response field names
 * (create.json shipment fields, serviceability keys, packing-slip params) MUST
 * be confirmed on the developer portal
 * (https://ucp.delhivery.com/developer-portal/v1/execute) with the real token,
 * and the first real shipment watched end to end.
 */

export type DelhiveryConfig = {
  token: string;
  client: string;
  pickupName: string;
  baseUrl: string;
};

const DEFAULT_BASE_URL = "https://track.delhivery.com";

/** Null when the integration is not set up — callers then degrade gracefully
 *  (postal-zone estimate on the storefront, no Delhivery actions in admin). */
export function getDelhiveryConfig(): DelhiveryConfig | null {
  const token = process.env.DELHIVERY_API_TOKEN;
  const client = process.env.DELHIVERY_CLIENT_NAME;
  const pickupName = process.env.DELHIVERY_PICKUP_NAME;
  if (!token || !client || !pickupName) return null;
  // Base URL is optional: default to the live host. Set it to the staging host
  // (https://staging-express.delhivery.com) while testing.
  const baseUrl = (process.env.DELHIVERY_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  return { token, client, pickupName, baseUrl };
}

export function isDelhiveryConfigured(): boolean {
  return getDelhiveryConfig() !== null;
}

export type DelhiveryStatus = {
  configured: boolean;
  /** Derived from the base URL. Null when nothing is configured. */
  mode: "staging" | "live" | null;
  hasToken: boolean;
  hasClient: boolean;
  hasPickup: boolean;
  /** Safe to show — the registered pickup-location name, never the token. */
  pickupName: string | null;
};

/** Enough for the admin to see whether Delhivery is wired up. Returns no token. */
export function delhiveryStatus(): DelhiveryStatus {
  const token = process.env.DELHIVERY_API_TOKEN ?? "";
  const client = process.env.DELHIVERY_CLIENT_NAME ?? "";
  const pickupName = process.env.DELHIVERY_PICKUP_NAME ?? "";
  const baseUrl = process.env.DELHIVERY_BASE_URL || DEFAULT_BASE_URL;
  const configured = Boolean(token && client && pickupName);
  return {
    configured,
    mode: !configured ? null : /staging/i.test(baseUrl) ? "staging" : "live",
    hasToken: Boolean(token),
    hasClient: Boolean(client),
    hasPickup: Boolean(pickupName),
    pickupName: pickupName || null,
  };
}

function authHeaders(config: DelhiveryConfig, extra: Record<string, string> = {}) {
  return { authorization: `Token ${config.token}`, accept: "application/json", ...extra };
}

/* ------------------------------------------------------------ serviceability */

export type Serviceability = {
  serviceable: boolean;
  /** Cash on delivery available to this pincode. */
  cod: boolean;
  /** Prepaid (online-paid) shipments available to this pincode. */
  prepaid: boolean;
};

/**
 * Whether Delhivery delivers to a pincode, and with which payment modes.
 * GET /c/api/pin-codes/json/?filter_codes=<pin>
 */
export async function checkServiceability(pincode: string): Promise<Serviceability | null> {
  const config = getDelhiveryConfig();
  if (!config) return null;

  const url = `${config.baseUrl}/c/api/pin-codes/json/?filter_codes=${encodeURIComponent(pincode)}`;
  const res = await fetch(url, { headers: authHeaders(config), cache: "no-store" });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) {
    console.error("[delhivery] serviceability failed:", res.status, json);
    return null;
  }

  // Documented shape: { delivery_codes: [ { postal_code: { pin, pre_paid, cod, ... } } ] }
  const entry = json?.delivery_codes?.[0]?.postal_code;
  if (!entry) return { serviceable: false, cod: false, prepaid: false };

  const yes = (v: unknown) => v === "Y" || v === true || v === "true";
  const prepaid = yes(entry.pre_paid);
  const cod = yes(entry.cod ?? entry.cash);
  return { serviceable: prepaid || cod, cod, prepaid };
}

export type ServiceVerdict =
  /** Serviceable — allow the order. */
  | { status: "ok" }
  /** Delhivery definitively does not deliver here — block the order. */
  | { status: "blocked" }
  /** Not enforced: integration unconfigured, or the check couldn't be reached. */
  | { status: "skip" };

/**
 * The checkout gate's single source of truth for "can we deliver here?". Kept
 * deliberately conservative so it never stops legitimate orders:
 *
 *  - Delhivery not configured  -> "skip" (checkout works exactly as before — an
 *    un-set-up courier must never block every order).
 *  - serviceability unreachable -> "skip" (fail OPEN; a courier API outage can't
 *    halt all sales — logged for visibility).
 *  - a definite answer          -> "ok" / "blocked" on PREPAID serviceability.
 *    The shop is prepaid-only, so a PIN must support prepaid delivery — a
 *    COD-only PIN is blocked. The storefront PIN-check widget uses the same
 *    prepaid rule, so the customer is never told a PIN is serviceable and then
 *    blocked at checkout (or vice versa).
 */
export async function serviceVerdict(pincode: string): Promise<ServiceVerdict> {
  if (!isDelhiveryConfigured()) return { status: "skip" };
  let service: Serviceability | null;
  try {
    service = await checkServiceability(pincode);
  } catch (error) {
    console.error("[delhivery] serviceability check errored, allowing order:", error);
    return { status: "skip" };
  }
  if (!service) return { status: "skip" }; // unreachable / unparseable
  // Prepaid-only shop: require prepaid delivery, not merely any serviceability.
  return service.prepaid ? { status: "ok" } : { status: "blocked" };
}

/* --------------------------------------------------------------- create order */

export type ShipmentInput = {
  orderNumber: string;
  name: string;
  phone: string;
  line1: string;
  line2?: string | null;
  city: string;
  state: string;
  pincode: string;
  /** "Prepaid" for online-paid orders, "COD" for cash on delivery. */
  paymentMode: "Prepaid" | "COD";
  /** COD amount in rupees — 0 for prepaid. */
  codAmountRupees: number;
  /** Declared value of the parcel, in rupees. */
  totalRupees: number;
  /** Total weight in grams. */
  weightGrams: number;
  productsDesc: string;
  /** Seller GSTIN — optional; sent only when the shop has set one. */
  sellerGstin?: string | null;
};

export type CreatedShipment = { awb: string; raw: unknown };

/**
 * Manifest one shipment. POST /api/cmu/create.json with a form body that MUST be
 * prefixed `format=json&data=` (Delhivery requirement). The waybill is left
 * blank so Delhivery auto-generates one and returns it.
 */
export async function createShipment(input: ShipmentInput): Promise<CreatedShipment> {
  const config = getDelhiveryConfig();
  if (!config) throw new Error("Delhivery is not configured");

  const shipment = {
    name: input.name,
    add: [input.line1, input.line2].filter(Boolean).join(", "),
    pin: input.pincode,
    city: input.city,
    state: input.state,
    country: "India",
    phone: input.phone,
    order: input.orderNumber,
    payment_mode: input.paymentMode,
    cod_amount: input.paymentMode === "COD" ? Math.round(input.codAmountRupees) : 0,
    total_amount: Math.round(input.totalRupees),
    weight: Math.max(1, Math.round(input.weightGrams)),
    quantity: 1,
    products_desc: input.productsDesc.slice(0, 200),
    seller_name: config.client,
    waybill: "",
    // GST is optional: only sent when the shop has set a GSTIN, so a shipment
    // can be created without one.
    ...(input.sellerGstin ? { seller_gst_tin: input.sellerGstin } : {}),
  };

  const payload = {
    client: config.client,
    shipments: [shipment],
    pickup_location: { name: config.pickupName },
  };

  const body = `format=json&data=${encodeURIComponent(JSON.stringify(payload))}`;

  const res = await fetch(`${config.baseUrl}/api/cmu/create.json`, {
    method: "POST",
    headers: authHeaders(config, { "content-type": "application/x-www-form-urlencoded" }),
    body,
  });
  const json = await res.json().catch(() => null);

  // Delhivery returns 200 with a `success` flag and per-package results even for
  // business errors, so the flag is checked, not only the HTTP status.
  const pkg = json?.packages?.[0];
  const awb: string | undefined = pkg?.waybill;
  if (!res.ok || json?.success === false || !awb) {
    console.error("[delhivery] create shipment failed:", res.status, json);
    const reason = pkg?.remarks?.join?.(", ") || json?.rmk || "Delhivery rejected the shipment";
    throw new Error(reason);
  }

  return { awb, raw: json };
}

/* ---------------------------------------------------------------- cancel */

export type CancelResult = { ok: boolean; remark: string };

/**
 * Cancel a shipment by its AWB. POST /api/p/edit with the same
 * `format=json&data=` form body the create call uses, carrying
 * `{waybill, cancellation:"true"}`.
 *
 * Only works while the parcel has not left — Delhivery itself rejects a cancel
 * once the shipment is out for delivery or delivered, and that rejection is
 * surfaced to the admin. A freshly manifested ("Pending"/"Ready to ship")
 * shipment cancels cleanly with a full freight refund.
 */
export async function cancelShipment(awb: string): Promise<CancelResult> {
  const config = getDelhiveryConfig();
  if (!config) throw new Error("Delhivery is not configured");

  const body = `format=json&data=${encodeURIComponent(
    JSON.stringify({ waybill: awb, cancellation: "true" }),
  )}`;

  const res = await fetch(`${config.baseUrl}/api/p/edit`, {
    method: "POST",
    headers: authHeaders(config, { "content-type": "application/x-www-form-urlencoded" }),
    body,
  });
  const json = await res.json().catch(() => null);

  // The edit endpoint answers with a `status` flag (boolean or "true") plus a
  // `remark`. Treat anything that is not a clear success as a failure and pass
  // Delhivery's own wording back to the admin.
  const okFlag = json?.status === true || json?.status === "true" || json?.status === "Success";
  if (!res.ok || !okFlag) {
    console.error("[delhivery] cancel failed:", res.status, json);
    const remark = json?.remark ?? json?.rmk ?? "Delhivery did not accept the cancellation";
    throw new Error(typeof remark === "string" && remark ? remark : "Delhivery did not accept the cancellation");
  }
  return { ok: true, remark: typeof json?.remark === "string" ? json.remark : "Cancelled" };
}

/* ------------------------------------------------------------------ tracking */

/** One courier scan in the parcel's journey (picked up, in transit, out for
 *  delivery, delivered, …) — what the customer's "Courier Updates" list shows. */
export type CourierScan = {
  /** Short status, e.g. "In Transit", "Out for delivery", "Delivered". */
  status: string;
  /** The scan's detail line, e.g. "Shipment picked up". */
  detail: string;
  /** Where it was scanned, e.g. "Raigarh (Chhattisgarh)". */
  location: string;
  /** ISO-ish datetime string Delhivery reports, or null. */
  at: string | null;
};

export type TrackResult = {
  status: string;
  statusDetail: string;
  location: string;
  updatedAt: string | null;
  /** Full scan history, newest first. Empty when the courier has no scans yet. */
  scans: CourierScan[];
};

/**
 * Pure parser for Delhivery's tracking JSON (GET /api/v1/packages/json). Kept
 * separate from the fetch so it can be unit-tested with a sample body and no live
 * call. Reads every field defensively with fallbacks — if the account's shape
 * differs, the worst case is an empty scan list, never a crash. Returns null when
 * there is no usable status or scan at all.
 */
export function parseTrackResponse(json: unknown): TrackResult | null {
  const shipment = (json as Record<string, unknown> | null)
    ?.ShipmentData as Array<Record<string, unknown>> | undefined;
  const ship = (shipment?.[0]?.Shipment ?? undefined) as Record<string, unknown> | undefined;
  const status = (ship?.Status ?? undefined) as Record<string, unknown> | undefined;

  const rawScans = Array.isArray(ship?.Scans) ? (ship!.Scans as unknown[]) : [];
  const scans: CourierScan[] = rawScans
    .map((s) => {
      const d = ((s as Record<string, unknown>)?.ScanDetail ?? s ?? {}) as Record<string, unknown>;
      const at = (d.ScanDateTime ?? d.StatusDateTime ?? null) as string | null;
      return {
        status: String(d.Scan ?? d.ScanType ?? "").trim(),
        detail: String(d.Instructions ?? d.StatusCode ?? "").trim(),
        location: String(d.ScannedLocation ?? "").trim(),
        at: at ? String(at) : null,
      };
    })
    .filter((x) => x.status || x.detail)
    .sort((a, b) => (b.at ? Date.parse(b.at) : 0) - (a.at ? Date.parse(a.at) : 0));

  const latest = (status?.Status as string) ?? scans[0]?.status ?? "";
  if (!latest && scans.length === 0) return null;

  return {
    status: latest,
    statusDetail: (status?.Instructions as string) ?? (status?.StatusType as string) ?? scans[0]?.detail ?? "",
    location: (status?.StatusLocation as string) ?? scans[0]?.location ?? "",
    updatedAt: (status?.StatusDateTime as string) ?? scans[0]?.at ?? null,
    scans,
  };
}

/** Latest tracking status + full scan history for an AWB. */
export async function trackShipment(awb: string): Promise<TrackResult | null> {
  const config = getDelhiveryConfig();
  if (!config) return null;

  const url = `${config.baseUrl}/api/v1/packages/json/?waybill=${encodeURIComponent(awb)}`;
  const res = await fetch(url, { headers: authHeaders(config), cache: "no-store" });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) {
    console.error("[delhivery] track failed:", res.status, json);
    return null;
  }

  return parseTrackResponse(json);
}

/** The customer-facing public tracking page for an AWB. */
export function publicTrackingUrl(awb: string): string {
  return `https://www.delhivery.com/track/package/${encodeURIComponent(awb)}`;
}

/**
 * The packing-slip / label. GET /api/p/packing_slip?wbns=<awb>&pdf=true
 * Returns the download link Delhivery provides (the PDF is hosted by them).
 */
export async function fetchLabel(awb: string): Promise<{ url: string } | null> {
  const config = getDelhiveryConfig();
  if (!config) return null;

  const url = `${config.baseUrl}/api/p/packing_slip?wbns=${encodeURIComponent(awb)}&pdf=true`;
  const res = await fetch(url, { headers: authHeaders(config), cache: "no-store" });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) {
    console.error("[delhivery] label failed:", res.status, json);
    return null;
  }
  const link = json?.packages?.[0]?.pdf_download_link ?? json?.packages?.[0]?.label;
  return link ? { url: link } : null;
}
