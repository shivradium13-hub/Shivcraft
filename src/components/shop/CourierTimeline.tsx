export type CourierScanView = {
  status: string;
  detail: string;
  location: string;
  at: string | null;
};

/** "14 Dec, 10:45 AM" from a courier datetime string; falls back to the raw text. */
export function formatCourierTime(at: string | null): string {
  if (!at) return "";
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return at;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * The "Courier Updates" timeline — every Delhivery scan from pickup to delivery,
 * newest first, each with its time, status, detail and location. Pure/presentational
 * so it renders the same whether the scans came from a live refresh or a test.
 * Renders nothing when there are no scans yet.
 */
export function CourierTimeline({ scans }: { scans: CourierScanView[] }) {
  if (scans.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-ink">Courier Updates</h3>
      <ol className="mt-2 space-y-0">
        {scans.map((scan, i) => (
          <li key={`${scan.at ?? ""}-${i}`} className="flex gap-3">
            <div className="flex flex-col items-center">
              <span
                className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                  i === 0 ? "bg-brand-600" : "bg-brand-300"
                }`}
              />
              {i < scans.length - 1 ? (
                <span className="w-0.5 flex-1 bg-line" style={{ minHeight: 20 }} />
              ) : null}
            </div>
            <div className="pb-3">
              <p className="text-xs text-muted">{formatCourierTime(scan.at)}</p>
              <p className="text-sm text-ink">
                {scan.status ? <span className="font-semibold">{scan.status}</span> : null}
                {scan.status && scan.detail ? ": " : ""}
                {scan.detail}
              </p>
              {scan.location ? <p className="text-xs text-muted">{scan.location}</p> : null}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
