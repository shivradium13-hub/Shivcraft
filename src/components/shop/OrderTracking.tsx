"use client";

import { useCallback, useEffect, useState } from "react";

import {
  CourierTimeline,
  formatCourierTime as fmt,
  type CourierScanView,
} from "./CourierTimeline";

type Live = {
  status: string | null;
  detail: string | null;
  location: string | null;
  updatedAt: string | null;
  scans: CourierScanView[];
};

/**
 * The customer's courier tracking block. On open it loads the latest status AND
 * the full scan history from Delhivery, and shows a "Courier Updates" timeline —
 * every scan from pickup to delivery, newest first. It never invents a status:
 * until the courier has scanned the parcel the copy says so honestly.
 */
export function OrderTracking({
  orderNumber,
  awb,
  trackingUrl,
  initialStatus,
}: {
  orderNumber: string;
  awb: string;
  trackingUrl: string;
  initialStatus: string | null;
}) {
  const [live, setLive] = useState<Live>({
    status: initialStatus,
    detail: null,
    location: null,
    updatedAt: null,
    scans: [],
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  const refresh = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/order/${orderNumber}/track`, { method: "POST" });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error?.message ?? "Could not refresh tracking.");
        return;
      }
      setLive(json.data as Live);
    } catch {
      setError("Network problem — try again.");
    } finally {
      setBusy(false);
      setLoaded(true);
    }
  }, [orderNumber]);

  // Load the live status + scan history as soon as the customer opens the order,
  // so the courier timeline is there without them having to tap anything. Deferred
  // a tick so the first paint shows instantly before the fetch state kicks in.
  useEffect(() => {
    const id = setTimeout(() => void refresh(), 0);
    return () => clearTimeout(id);
  }, [refresh]);

  const scans = live.scans ?? [];

  return (
    <section className="mt-4 rounded-card border border-brand-200 bg-brand-50/60 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold text-brand-800">On its way with Delhivery</h2>
        {live.status ? (
          <span className="rounded-full bg-brand-600 px-3 py-1 text-xs font-semibold text-white">
            {live.status}
          </span>
        ) : null}
      </div>

      {/* Latest status banner */}
      {live.status ? (
        <p className="mt-2 rounded-lg bg-brand-100/70 px-3 py-2 text-sm text-brand-900">
          <span className="font-semibold">Status: {live.status}</span>
          {live.updatedAt ? <span className="text-brand-700"> — {fmt(live.updatedAt)}</span> : null}
          {live.location ? <span className="text-brand-700"> · {live.location}</span> : null}
        </p>
      ) : busy && !loaded ? (
        <p className="mt-2 text-sm text-muted">Loading the latest courier updates…</p>
      ) : (
        <p className="mt-2 text-sm text-muted">
          No scan yet — the courier updates this once your parcel is picked up.
        </p>
      )}

      <p className="mt-2 text-sm">
        <span className="text-muted">Tracking number </span>
        <span className="font-mono font-semibold break-all text-ink">{awb}</span>
      </p>

      {/* Courier Updates — the full scan history, newest first. */}
      <CourierTimeline scans={scans} />

      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={refresh}
          disabled={busy}
          className="rounded-full border border-brand-300 px-4 py-2.5 text-sm font-semibold text-brand-700 transition hover:bg-brand-50 disabled:opacity-50"
        >
          {busy ? "Refreshing…" : "Refresh status"}
        </button>
        <a
          href={trackingUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="rounded-full bg-brand-600 px-5 py-2.5 text-center text-sm font-semibold text-white transition hover:bg-brand-700"
        >
          Track on Delhivery
        </a>
      </div>

      {error ? <p className="mt-2.5 text-sm font-medium text-danger">{error}</p> : null}
    </section>
  );
}
