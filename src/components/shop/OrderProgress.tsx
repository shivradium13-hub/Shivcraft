import { STATUS_FLOW, type OrderStatus } from "@/server/admin/orders";

/** The five stages a customer cares about, in order. */
const STEPS: { key: OrderStatus; label: string }[] = [
  { key: "CONFIRMED", label: "Confirmed" },
  { key: "PACKED", label: "Packed" },
  { key: "SHIPPED", label: "Shipped" },
  { key: "OUT_FOR_DELIVERY", label: "Out for delivery" },
  { key: "DELIVERED", label: "Delivered" },
];

/** "12 Dec, 3:04 PM" from an event timestamp; empty when absent/unparseable. */
function fmt(at: string | undefined): string {
  if (!at) return "";
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/**
 * A compact horizontal progress tracker for an order: Confirmed → Packed →
 * Shipped → Out for delivery → Delivered, with the date each stage was reached.
 * Reached stages fill in; the line between them fills as the parcel advances. A
 * cancelled order shows a single clear note instead.
 */
export function OrderProgress({
  status,
  stepDates,
}: {
  status: OrderStatus;
  stepDates: Record<string, string> | null;
}) {
  if (status === "CANCELLED") {
    return (
      <p className="rounded-lg bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
        This order was cancelled.
      </p>
    );
  }

  const reachedIndex = STATUS_FLOW.indexOf(status);

  return (
    <div className="flex items-start">
      {STEPS.map((step, i) => {
        const done = STATUS_FLOW.indexOf(step.key) <= reachedIndex;
        const nextDone = i < STEPS.length - 1 && STATUS_FLOW.indexOf(STEPS[i + 1].key) <= reachedIndex;
        const date = fmt(stepDates?.[step.key]);
        return (
          <div key={step.key} className="flex flex-1 flex-col items-center text-center">
            {/* dot + the connecting line halves on either side */}
            <div className="flex w-full items-center">
              <span className={`h-0.5 flex-1 ${i === 0 ? "bg-transparent" : done ? "bg-success" : "bg-line"}`} />
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 text-[11px] ${
                  done
                    ? "border-success bg-success text-white"
                    : "border-field bg-field-bg text-transparent"
                }`}
              >
                ✓
              </span>
              <span
                className={`h-0.5 flex-1 ${
                  i === STEPS.length - 1 ? "bg-transparent" : nextDone ? "bg-success" : "bg-line"
                }`}
              />
            </div>
            <p className={`mt-1 text-[10px] leading-tight ${done ? "font-semibold text-ink" : "text-muted"}`}>
              {step.label}
            </p>
            {date ? <p className="text-[9px] leading-tight text-muted">{date}</p> : null}
          </div>
        );
      })}
    </div>
  );
}
