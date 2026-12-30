"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

import { EmptyState } from "@/components/ui/primitives";
import { formatPaise } from "@/lib/money";
import type { SizeCategoryRow, SizePresetRow } from "@/server/admin/sizeLibrary";

const input =
  "w-full rounded-lg border border-field bg-field-bg px-3 py-2 text-sm text-sr-ink outline-none focus:border-sr-400";
const primaryBtn = "rounded-lg bg-sr-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50";
const ghostBtn =
  "rounded-lg border border-sr-line-strong px-3 py-1.5 text-xs font-semibold text-sr-body transition hover:border-sr-400 disabled:opacity-60";
const reorderBtn =
  "h-7 w-7 rounded-lg border border-sr-line-strong text-xs text-sr-body transition hover:border-sr-400 disabled:opacity-30";

type SizeForm = {
  label: string;
  width: string;
  height: string;
  diameter: string;
  unit: string;
  price: string;
  isActive: boolean;
};

const emptySize = (): SizeForm => ({ label: "", width: "", height: "", diameter: "", unit: "in", price: "", isActive: true });

function sizeToForm(p: SizePresetRow): SizeForm {
  return {
    label: p.label,
    width: p.width?.toString() ?? "",
    height: p.height?.toString() ?? "",
    diameter: p.diameter?.toString() ?? "",
    unit: p.unit || "in",
    price: p.defaultPriceP == null ? "" : (p.defaultPriceP / 100).toString(),
    isActive: p.isActive,
  };
}

/** Form → API body. Blank dimensions/price become null (not set). */
function sizeBody(form: SizeForm, categoryId: string) {
  const num = (s: string) => (s.trim() === "" ? null : Number(s));
  return {
    categoryId,
    label: form.label.trim(),
    width: num(form.width),
    height: num(form.height),
    diameter: num(form.diameter),
    unit: form.unit.trim() || "in",
    defaultPrice: form.price.trim() === "" ? null : Number(form.price),
    isActive: form.isActive,
  };
}

export function SizeLibraryManager({ categories }: { categories: SizeCategoryRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const [addingCat, setAddingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [editingCat, setEditingCat] = useState<string | null>(null);
  const [catDraft, setCatDraft] = useState<{ name: string; description: string }>({ name: "", description: "" });

  const [addingSizeIn, setAddingSizeIn] = useState<string | null>(null);
  const [newSize, setNewSize] = useState<SizeForm>(emptySize());
  const [editingSize, setEditingSize] = useState<string | null>(null);
  const [sizeDraft, setSizeDraft] = useState<SizeForm>(emptySize());

  /** One request; throws a friendly Error on failure. */
  async function send(url: string, init?: RequestInit) {
    const res = await fetch(url, init);
    const json = await res.json().catch(() => null);
    if (!res.ok) throw new Error(json?.error?.message ?? "That did not work.");
    return json?.data;
  }

  /** Run one or more requests under a busy key, then refresh once. */
  async function run<T>(key: string, fn: () => Promise<T>): Promise<T | null> {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const result = await fn();
      router.refresh();
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network problem — try again.");
      return null;
    } finally {
      setBusy(null);
    }
  }

  const json = (body: unknown): RequestInit => ({
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const patchInit = (body: unknown): RequestInit => ({ ...json(body), method: "PATCH" });

  /* --------------------------------------------------------- categories */

  async function addCategory() {
    if (!newCatName.trim()) return;
    const done = await run("new-cat", () => send("/api/admin/size-library/categories", json({ name: newCatName.trim() })));
    if (done) {
      setNewCatName("");
      setAddingCat(false);
      setNotice("Category added.");
    }
  }

  async function saveCategory(id: string) {
    const done = await run(id, () =>
      send(`/api/admin/size-library/categories/${id}`, patchInit({ name: catDraft.name.trim(), description: catDraft.description.trim() })),
    );
    if (done) setEditingCat(null);
  }

  const toggleCategory = (c: SizeCategoryRow) =>
    run(c.id, () => send(`/api/admin/size-library/categories/${c.id}`, patchInit({ isActive: !c.isActive })));

  async function removeCategory(c: SizeCategoryRow) {
    const count = c.presets.length;
    const extra = count ? ` and its ${count} size${count === 1 ? "" : "s"}` : "";
    if (!window.confirm(`Delete the "${c.name}" category${extra}? Existing products keep their sizes. This cannot be undone.`)) return;
    const done = await run(c.id, () => send(`/api/admin/size-library/categories/${c.id}`, { method: "DELETE" }));
    if (done) setNotice(`Deleted "${c.name}".`);
  }

  async function moveCategory(index: number, dir: -1 | 1) {
    const a = categories[index];
    const b = categories[index + dir];
    if (!a || !b) return;
    await run(a.id, async () => {
      await send(`/api/admin/size-library/categories/${a.id}`, patchInit({ sortOrder: b.sortOrder }));
      await send(`/api/admin/size-library/categories/${b.id}`, patchInit({ sortOrder: a.sortOrder }));
    });
  }

  /* ------------------------------------------------------------ presets */

  async function addSize(categoryId: string) {
    if (!newSize.label.trim()) return;
    const done = await run(`new-size-${categoryId}`, () => send("/api/admin/size-library/presets", json(sizeBody(newSize, categoryId))));
    if (done) {
      setNewSize(emptySize());
      setAddingSizeIn(null);
    }
  }

  async function saveSize(p: SizePresetRow) {
    const done = await run(p.id, () => send(`/api/admin/size-library/presets/${p.id}`, patchInit(sizeBody(sizeDraft, p.categoryId))));
    if (done) setEditingSize(null);
  }

  const toggleSize = (p: SizePresetRow) =>
    run(p.id, () => send(`/api/admin/size-library/presets/${p.id}`, patchInit({ isActive: !p.isActive })));

  async function removeSize(p: SizePresetRow) {
    if (!window.confirm(`Delete the "${p.label}" size? Existing products keep it. This cannot be undone.`)) return;
    await run(p.id, () => send(`/api/admin/size-library/presets/${p.id}`, { method: "DELETE" }));
  }

  async function moveSize(cat: SizeCategoryRow, index: number, dir: -1 | 1) {
    const a = cat.presets[index];
    const b = cat.presets[index + dir];
    if (!a || !b) return;
    await run(a.id, async () => {
      await send(`/api/admin/size-library/presets/${a.id}`, patchInit({ sortOrder: b.sortOrder }));
      await send(`/api/admin/size-library/presets/${b.id}`, patchInit({ sortOrder: a.sortOrder }));
    });
  }

  /* -------------------------------------------------------- derived view */

  const q = search.trim().toLowerCase();
  const view = useMemo(() => {
    if (!q) return categories;
    return categories
      .map((c) => ({ ...c, presets: c.presets.filter((p) => p.label.toLowerCase().includes(q)) }))
      .filter((c) => c.name.toLowerCase().includes(q) || c.presets.length > 0);
  }, [categories, q]);

  const totalSizes = categories.reduce((n, c) => n + c.presets.length, 0);

  return (
    <div className="grid gap-4">
      {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      {notice && <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">{notice}</p>}

      <div className="flex flex-wrap items-center gap-3">
        <input
          className={`${input} max-w-xs`}
          placeholder="Search sizes or categories…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <span className="text-xs text-sr-muted">{categories.length} categories · {totalSizes} sizes</span>
        <button type="button" className={`${primaryBtn} ml-auto`} onClick={() => setAddingCat((v) => !v)}>
          {addingCat ? "Cancel" : "+ Add category"}
        </button>
      </div>

      {addingCat && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sr-line bg-sr-surface p-3">
          <input
            className={`${input} max-w-xs`}
            placeholder="Category name (e.g. Photo Frame)"
            value={newCatName}
            autoFocus
            onChange={(e) => setNewCatName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && addCategory()}
          />
          <button type="button" className={primaryBtn} disabled={busy === "new-cat" || !newCatName.trim()} onClick={addCategory}>
            {busy === "new-cat" ? "Adding…" : "Add"}
          </button>
        </div>
      )}

      {view.length === 0 ? (
        <EmptyState title={q ? "No matches" : "No size categories yet"} message={q ? "Try another search." : 'Add a category like "Photo Frame", then list its sizes.'} />
      ) : (
        view.map((cat) => {
          const realIndex = categories.findIndex((c) => c.id === cat.id);
          return (
            <section key={cat.id} className={`rounded-2xl border border-sr-line bg-sr-surface ${cat.isActive ? "" : "opacity-60"}`}>
              <header className="flex flex-wrap items-center gap-2 border-b border-sr-line p-3">
                {editingCat === cat.id ? (
                  <>
                    <input className={`${input} max-w-[14rem]`} value={catDraft.name} onChange={(e) => setCatDraft((d) => ({ ...d, name: e.target.value }))} />
                    <input className={`${input} max-w-xs`} placeholder="Description (optional)" value={catDraft.description} onChange={(e) => setCatDraft((d) => ({ ...d, description: e.target.value }))} />
                    <button type="button" className={primaryBtn} disabled={busy === cat.id} onClick={() => saveCategory(cat.id)}>Save</button>
                    <button type="button" className={ghostBtn} onClick={() => setEditingCat(null)}>Cancel</button>
                  </>
                ) : (
                  <>
                    <h2 className="font-display text-base font-semibold text-sr-ink">{cat.name}</h2>
                    {!cat.isActive && <span className="rounded-full bg-sr-100 px-2 py-0.5 text-[11px] font-semibold text-sr-muted">Hidden</span>}
                    {cat.description && <span className="text-xs text-sr-muted">— {cat.description}</span>}
                    <span className="text-xs text-sr-muted">({cat.presets.length})</span>

                    {!q && (
                      <span className="ml-1 flex items-center gap-1">
                        <button type="button" className={reorderBtn} disabled={realIndex <= 0 || busy === cat.id} onClick={() => moveCategory(realIndex, -1)} aria-label="Move up">↑</button>
                        <button type="button" className={reorderBtn} disabled={realIndex >= categories.length - 1 || busy === cat.id} onClick={() => moveCategory(realIndex, 1)} aria-label="Move down">↓</button>
                      </span>
                    )}

                    <div className="ml-auto flex items-center gap-2">
                      <label className="flex items-center gap-1.5 text-xs text-sr-body">
                        <input type="checkbox" checked={cat.isActive} onChange={() => toggleCategory(cat)} />
                        Active
                      </label>
                      <button type="button" className={ghostBtn} onClick={() => { setEditingCat(cat.id); setCatDraft({ name: cat.name, description: cat.description ?? "" }); }}>Edit</button>
                      <button type="button" className={ghostBtn} onClick={() => removeCategory(cat)}>Delete</button>
                    </div>
                  </>
                )}
              </header>

              <div className="grid gap-1.5 p-3">
                {cat.presets.length === 0 && addingSizeIn !== cat.id && (
                  <p className="px-1 py-2 text-sm text-sr-muted">No sizes yet. Add one below.</p>
                )}

                {cat.presets.map((p, i) =>
                  editingSize === p.id ? (
                    <SizeEditor key={p.id} value={sizeDraft} setValue={setSizeDraft} busy={busy === p.id} onSave={() => saveSize(p)} onCancel={() => setEditingSize(null)} />
                  ) : (
                    <div key={p.id} className={`flex flex-wrap items-center gap-2 rounded-lg border border-sr-line px-3 py-2 ${p.isActive ? "" : "opacity-50"}`}>
                      <span className="min-w-[6rem] text-sm font-medium text-sr-ink">{p.label}</span>
                      <span className="text-xs text-sr-muted">
                        {p.diameter != null ? `⌀ ${p.diameter} ${p.unit}` : p.width != null || p.height != null ? `${p.width ?? "?"} × ${p.height ?? "?"} ${p.unit}` : ""}
                      </span>
                      <span className="ml-auto text-sm font-semibold text-sr-ink">
                        {p.defaultPriceP == null ? <span className="text-sr-muted">No price</span> : formatPaise(p.defaultPriceP)}
                      </span>
                      {!q && (
                        <span className="flex items-center gap-1">
                          <button type="button" className={reorderBtn} disabled={i === 0 || busy === p.id} onClick={() => moveSize(cat, i, -1)} aria-label="Move up">↑</button>
                          <button type="button" className={reorderBtn} disabled={i === cat.presets.length - 1 || busy === p.id} onClick={() => moveSize(cat, i, 1)} aria-label="Move down">↓</button>
                        </span>
                      )}
                      <label className="flex items-center gap-1.5 text-xs text-sr-body">
                        <input type="checkbox" checked={p.isActive} onChange={() => toggleSize(p)} />
                        On
                      </label>
                      <button type="button" className={ghostBtn} onClick={() => { setEditingSize(p.id); setSizeDraft(sizeToForm(p)); }}>Edit</button>
                      <button type="button" className={ghostBtn} onClick={() => removeSize(p)}>Delete</button>
                    </div>
                  ),
                )}

                {addingSizeIn === cat.id ? (
                  <SizeEditor value={newSize} setValue={setNewSize} busy={busy === `new-size-${cat.id}`} addMode onSave={() => addSize(cat.id)} onCancel={() => { setAddingSizeIn(null); setNewSize(emptySize()); }} />
                ) : (
                  <button type="button" className={`${ghostBtn} mt-1 w-fit`} onClick={() => { setAddingSizeIn(cat.id); setNewSize(emptySize()); }}>
                    + Add size
                  </button>
                )}
              </div>
            </section>
          );
        })
      )}
    </div>
  );
}

/** Shared add/edit row for a single size. */
function SizeEditor({
  value,
  setValue,
  busy,
  addMode = false,
  onSave,
  onCancel,
}: {
  value: SizeForm;
  setValue: (v: SizeForm) => void;
  busy: boolean;
  addMode?: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  const set = <K extends keyof SizeForm>(key: K, v: SizeForm[K]) => setValue({ ...value, [key]: v });
  const field = "rounded-lg border border-field bg-field-bg px-2.5 py-1.5 text-sm text-sr-ink outline-none focus:border-sr-400";
  return (
    <div className="flex flex-wrap items-end gap-2 rounded-lg border border-sr-400 bg-sr-50/40 px-3 py-2.5">
      <label className="grid gap-0.5 text-[11px] text-sr-muted">
        Label
        <input className={`${field} w-32`} placeholder="12 x 18 in" value={value.label} onChange={(e) => set("label", e.target.value)} autoFocus />
      </label>
      <label className="grid gap-0.5 text-[11px] text-sr-muted">
        W
        <input className={`${field} w-16`} inputMode="numeric" value={value.width} onChange={(e) => set("width", e.target.value)} />
      </label>
      <label className="grid gap-0.5 text-[11px] text-sr-muted">
        H
        <input className={`${field} w-16`} inputMode="numeric" value={value.height} onChange={(e) => set("height", e.target.value)} />
      </label>
      <label className="grid gap-0.5 text-[11px] text-sr-muted">
        ⌀ (round)
        <input className={`${field} w-16`} inputMode="numeric" value={value.diameter} onChange={(e) => set("diameter", e.target.value)} />
      </label>
      <label className="grid gap-0.5 text-[11px] text-sr-muted">
        Unit
        <input className={`${field} w-16`} value={value.unit} onChange={(e) => set("unit", e.target.value)} />
      </label>
      <label className="grid gap-0.5 text-[11px] text-sr-muted">
        Price ₹
        <input className={`${field} w-24`} inputMode="decimal" placeholder="blank = none" value={value.price} onChange={(e) => set("price", e.target.value)} />
      </label>
      <label className="mb-1.5 flex items-center gap-1.5 text-xs text-sr-body">
        <input type="checkbox" checked={value.isActive} onChange={(e) => set("isActive", e.target.checked)} />
        On
      </label>
      <div className="mb-0.5 flex items-center gap-2">
        <button type="button" className="rounded-lg bg-sr-600 px-3.5 py-1.5 text-sm font-semibold text-white disabled:opacity-50" disabled={busy || !value.label.trim()} onClick={onSave}>
          {busy ? "Saving…" : addMode ? "Add" : "Save"}
        </button>
        <button type="button" className="rounded-lg border border-sr-line-strong px-3 py-1.5 text-xs font-semibold text-sr-body hover:border-sr-400" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}
