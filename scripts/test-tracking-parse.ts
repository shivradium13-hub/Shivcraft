/**
 * Unit test for parseTrackResponse — the Delhivery tracking parser that feeds the
 * customer's "Courier Updates" timeline. Pure function, so no live API call or DB.
 *
 *   pnpm test:tracking
 */
import { parseTrackResponse } from "../src/server/delivery/delhivery";

let failures = 0;
function check(label: string, cond: boolean) {
  console.log(`${cond ? "✓" : "✗"} ${label}`);
  if (!cond) failures += 1;
}

// A realistic body mirroring the reference order (manifest → delivered).
const sample = {
  ShipmentData: [
    {
      Shipment: {
        Status: {
          Status: "Delivered",
          StatusDateTime: "2026-12-14T10:45:00",
          StatusLocation: "Raigarh Kharsia (Chhattisgarh)",
          Instructions: "Delivered to consignee",
        },
        Scans: [
          { ScanDetail: { Scan: "Manifested", ScanType: "UD", ScanDateTime: "2026-12-12T21:12:00", ScannedLocation: "Raigarh", Instructions: "Shipment created" } },
          { ScanDetail: { Scan: "In Transit", ScanType: "UD", ScanDateTime: "2026-12-13T13:46:00", ScannedLocation: "Raigarh Kharsia (Chhattisgarh)", Instructions: "Shipment picked up" } },
          { ScanDetail: { Scan: "Pending", ScanType: "UD", ScanDateTime: "2026-12-13T13:46:30", ScannedLocation: "Raigarh Kharsia (Chhattisgarh)", Instructions: "Shipment Received at Origin Center" } },
          { ScanDetail: { Scan: "Out for delivery", ScanType: "UD", ScanDateTime: "2026-12-14T07:59:00", ScannedLocation: "Raigarh Kharsia (Chhattisgarh)", Instructions: "Out for delivery" } },
          { ScanDetail: { Scan: "Delivered", ScanType: "DL", ScanDateTime: "2026-12-14T10:45:00", ScannedLocation: "Raigarh Kharsia (Chhattisgarh)", Instructions: "Delivered to consignee" } },
        ],
      },
    },
  ],
};

const r = parseTrackResponse(sample);
check("parses a result", r !== null);
check("latest status is Delivered", r?.status === "Delivered");
check("keeps all 5 scans", r?.scans.length === 5);
check("newest scan first (Delivered)", r?.scans[0]?.status === "Delivered");
check("oldest scan last (Manifested)", r?.scans[4]?.status === "Manifested");
check("scan carries its detail", r?.scans.find((s) => s.status === "In Transit")?.detail === "Shipment picked up");
check("scan carries its location", r?.scans[0]?.location === "Raigarh Kharsia (Chhattisgarh)");
check("scan carries a time", Boolean(r?.scans[0]?.at));

// Status present but no scans yet (just picked up / manifested) — still usable.
const statusOnly = parseTrackResponse({ ShipmentData: [{ Shipment: { Status: { Status: "In Transit", StatusDateTime: "2026-12-13T13:46:00" }, Scans: [] } }] });
check("status-only body still parses", statusOnly?.status === "In Transit" && statusOnly?.scans.length === 0);

// Empty / malformed bodies degrade to null, never throw.
check("empty object -> null", parseTrackResponse({}) === null);
check("null -> null", parseTrackResponse(null) === null);
check("garbage -> null", parseTrackResponse({ ShipmentData: "nope" }) === null);
check("no status, no scans -> null", parseTrackResponse({ ShipmentData: [{ Shipment: {} }] }) === null);

// Scans only (no top-level Status) — latest falls back to newest scan.
const scansOnly = parseTrackResponse({ ShipmentData: [{ Shipment: { Scans: [{ ScanDetail: { Scan: "In Transit", ScanDateTime: "2026-12-13T13:46:00", Instructions: "Picked up" } }] } }] });
check("scans-only falls back to newest scan for status", scansOnly?.status === "In Transit");

console.log(failures === 0 ? "\nALL PASSED" : `\n${failures} FAILED`);
process.exit(failures === 0 ? 0 : 1);
