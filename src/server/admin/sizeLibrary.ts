import { and, asc, eq, ne, sql } from "drizzle-orm";

import type { SizeCategoryInput, SizePresetInput } from "@/lib/adminValidation";
import { slugify } from "@/server/admin/catalog";
import { ApiError } from "@/server/api/http";
import { db } from "@/server/db";
import { sizeCategories, sizePresets } from "@/server/db/schema";

/**
 * The size-presets library — a reusable source of sizes + default prices the
 * admin pulls into products. Purely a template: nothing here is referenced by
 * products or read at checkout (see schema.ts for the full rationale).
 */

export type SizePresetRow = {
  id: string;
  categoryId: string;
  label: string;
  width: number | null;
  height: number | null;
  diameter: number | null;
  unit: string;
  defaultPriceP: number | null;
  isActive: boolean;
  sortOrder: number;
};

export type SizeCategoryRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  isActive: boolean;
  sortOrder: number;
  presets: SizePresetRow[];
};

async function uniqueSizeCategorySlug(base: string, exceptId?: string): Promise<string> {
  const root = slugify(base) || "size-category";
  for (let n = 0; n < 50; n++) {
    const candidate = n === 0 ? root : `${root}-${n + 1}`;
    const clash = await db
      .select({ id: sizeCategories.id })
      .from(sizeCategories)
      .where(
        exceptId
          ? and(eq(sizeCategories.slug, candidate), ne(sizeCategories.id, exceptId))
          : eq(sizeCategories.slug, candidate),
      )
      .limit(1);
    if (clash.length === 0) return candidate;
  }
  return `${root}-${Date.now()}`;
}

/** Rupees → paise, preserving "no price set" (null). */
function toPaise(rupees: number | null | undefined): number | null {
  if (rupees === null || rupees === undefined) return null;
  return Math.round(rupees * 100);
}

/* ------------------------------------------------- self-provisioning schema
 * Migration 0021 adds these two tables, but this store is run by a non-technical
 * owner who cannot run `pnpm db:migrate`. So the feature creates its own tables
 * (idempotently) on first use and seeds the starter sets once. This is additive
 * and safe to re-run: `IF NOT EXISTS` + `ON CONFLICT` + an emptiness check mean
 * repeat calls are no-ops, and nothing here touches any other table. The 0021
 * migration (also idempotent) stays in the repo as the canonical record.
 */
let schemaReady = false;
const DUPLICATE_OBJECT = new Set(["42P07", "42P06", "42710", "23505"]);

export async function ensureSizeLibrarySchema(): Promise<void> {
  if (schemaReady) return;
  try {
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS size_categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        name varchar(120) NOT NULL,
        slug varchar(140) NOT NULL,
        description varchar(300),
        is_active boolean DEFAULT true NOT NULL,
        sort_order integer DEFAULT 0 NOT NULL,
        created_at timestamptz DEFAULT now() NOT NULL,
        updated_at timestamptz DEFAULT now() NOT NULL
      )`);
    await db.execute(
      sql`CREATE UNIQUE INDEX IF NOT EXISTS size_categories_slug_unique ON size_categories (slug)`,
    );
    await db.execute(sql`
      CREATE TABLE IF NOT EXISTS size_presets (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
        category_id uuid NOT NULL REFERENCES size_categories(id) ON DELETE CASCADE,
        label varchar(80) NOT NULL,
        width integer,
        height integer,
        diameter integer,
        unit varchar(12) DEFAULT 'in' NOT NULL,
        default_price_p integer,
        is_active boolean DEFAULT true NOT NULL,
        sort_order integer DEFAULT 0 NOT NULL,
        created_at timestamptz DEFAULT now() NOT NULL,
        updated_at timestamptz DEFAULT now() NOT NULL
      )`);
    await db.execute(
      sql`CREATE INDEX IF NOT EXISTS size_presets_category_idx ON size_presets (category_id, sort_order)`,
    );

    const existing = await db.select({ id: sizeCategories.id }).from(sizeCategories).limit(1);
    if (existing.length === 0) await seedStarterSizeLibrary();

    schemaReady = true;
  } catch (err) {
    // Tolerate the benign races of two cold requests provisioning at once; any
    // other failure is real and should surface.
    const code = (err as { code?: string } | null)?.code;
    if (code && DUPLICATE_OBJECT.has(code)) {
      schemaReady = true;
      return;
    }
    throw err;
  }
}

/** One-time starter content (prices left blank for the owner). Idempotent. */
async function seedStarterSizeLibrary(): Promise<void> {
  await db.execute(sql`
    INSERT INTO size_categories (name, slug, sort_order) VALUES
      ('Photo Frame','photo-frame',0),
      ('Name Plate','name-plate',1),
      ('LED Board','led-board',2),
      ('Wall Clock','wall-clock',3),
      ('Cake Topper','cake-topper',4),
      ('Wall Art','wall-art',5)
    ON CONFLICT (slug) DO NOTHING`);

  const rect = async (slug: string, rows: Array<[string, number, number, number]>) => {
    const values = sql.join(
      rows.map((r) => sql`(${r[0]}, ${r[1]}, ${r[2]}, ${r[3]})`),
      sql`, `,
    );
    await db.execute(sql`
      INSERT INTO size_presets (category_id, label, width, height, unit, sort_order)
      SELECT c.id, v.label, v.w::int, v.h::int, 'in', v.ord::int
      FROM size_categories c
      CROSS JOIN (VALUES ${values}) AS v(label, w, h, ord)
      WHERE c.slug = ${slug}
        AND NOT EXISTS (SELECT 1 FROM size_presets sp WHERE sp.category_id = c.id)`);
  };

  const round = async (slug: string, rows: Array<[string, number, number]>) => {
    const values = sql.join(rows.map((r) => sql`(${r[0]}, ${r[1]}, ${r[2]})`), sql`, `);
    await db.execute(sql`
      INSERT INTO size_presets (category_id, label, diameter, unit, sort_order)
      SELECT c.id, v.label, v.d::int, 'in', v.ord::int
      FROM size_categories c
      CROSS JOIN (VALUES ${values}) AS v(label, d, ord)
      WHERE c.slug = ${slug}
        AND NOT EXISTS (SELECT 1 FROM size_presets sp WHERE sp.category_id = c.id)`);
  };

  await rect("photo-frame", [
    ["4 x 6 in", 4, 6, 0], ["5 x 7 in", 5, 7, 1], ["6 x 8 in", 6, 8, 2], ["8 x 10 in", 8, 10, 3],
    ["8 x 12 in", 8, 12, 4], ["10 x 12 in", 10, 12, 5], ["12 x 18 in", 12, 18, 6],
    ["16 x 20 in", 16, 20, 7], ["18 x 24 in", 18, 24, 8], ["20 x 30 in", 20, 30, 9],
    ["24 x 36 in", 24, 36, 10],
  ]);
  await rect("name-plate", [
    ["12 x 6 in", 12, 6, 0], ["15 x 8 in", 15, 8, 1], ["18 x 9 in", 18, 9, 2], ["18 x 12 in", 18, 12, 3],
    ["20 x 10 in", 20, 10, 4], ["24 x 12 in", 24, 12, 5], ["24 x 18 in", 24, 18, 6],
    ["30 x 15 in", 30, 15, 7], ["36 x 18 in", 36, 18, 8],
  ]);
  await rect("led-board", [
    ["12 x 6 in", 12, 6, 0], ["18 x 12 in", 18, 12, 1], ["24 x 12 in", 24, 12, 2], ["24 x 18 in", 24, 18, 3],
    ["36 x 18 in", 36, 18, 4], ["48 x 24 in", 48, 24, 5], ["60 x 24 in", 60, 24, 6], ["72 x 36 in", 72, 36, 7],
  ]);
  await round("wall-clock", [
    ["8 in", 8, 0], ["10 in", 10, 1], ["12 in", 12, 2], ["15 in", 15, 3], ["18 in", 18, 4],
    ["20 in", 20, 5], ["24 in", 24, 6],
  ]);
  await round("cake-topper", [
    ["4 in", 4, 0], ["5 in", 5, 1], ["6 in", 6, 2], ["7 in", 7, 3], ["8 in", 8, 4], ["9 in", 9, 5], ["10 in", 10, 6],
  ]);
  await rect("wall-art", [
    ["12 x 18 in", 12, 18, 0], ["16 x 20 in", 16, 20, 1], ["18 x 24 in", 18, 24, 2],
    ["20 x 30 in", 20, 30, 3], ["24 x 36 in", 24, 36, 4],
  ]);
}

/** Every category with its sizes nested, ordered for display. */
export async function listSizeLibrary(): Promise<SizeCategoryRow[]> {
  await ensureSizeLibrarySchema();
  const cats = await db
    .select()
    .from(sizeCategories)
    .orderBy(asc(sizeCategories.sortOrder), asc(sizeCategories.name));
  const presets = await db
    .select()
    .from(sizePresets)
    .orderBy(asc(sizePresets.sortOrder), asc(sizePresets.label));

  const byCat = new Map<string, SizePresetRow[]>();
  for (const p of presets) {
    const arr = byCat.get(p.categoryId) ?? [];
    arr.push({
      id: p.id,
      categoryId: p.categoryId,
      label: p.label,
      width: p.width,
      height: p.height,
      diameter: p.diameter,
      unit: p.unit,
      defaultPriceP: p.defaultPriceP,
      isActive: p.isActive,
      sortOrder: p.sortOrder,
    });
    byCat.set(p.categoryId, arr);
  }

  return cats.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    description: c.description,
    isActive: c.isActive,
    sortOrder: c.sortOrder,
    presets: byCat.get(c.id) ?? [],
  }));
}

/* ---------------------------------------------------------- categories */

export async function createSizeCategory(input: SizeCategoryInput) {
  await ensureSizeLibrarySchema();
  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${sizeCategories.sortOrder}), -1)` })
    .from(sizeCategories);
  const [row] = await db
    .insert(sizeCategories)
    .values({
      name: input.name,
      slug: await uniqueSizeCategorySlug(input.name),
      description: input.description || null,
      isActive: input.isActive,
      sortOrder: input.sortOrder ?? Number(max) + 1,
    })
    .returning();
  return row;
}

export async function updateSizeCategory(id: string, input: Partial<SizeCategoryInput>) {
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (input.name !== undefined) {
    patch.name = input.name;
    patch.slug = await uniqueSizeCategorySlug(input.name, id);
  }
  if (input.description !== undefined) patch.description = input.description || null;
  if (input.isActive !== undefined) patch.isActive = input.isActive;
  if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;

  const [row] = await db.update(sizeCategories).set(patch).where(eq(sizeCategories.id, id)).returning();
  if (!row) throw new ApiError("NOT_FOUND", "That size category no longer exists.");
  return row;
}

/** Deleting a category cascades to its sizes. Products keep their own copies. */
export async function deleteSizeCategory(id: string) {
  const [row] = await db
    .delete(sizeCategories)
    .where(eq(sizeCategories.id, id))
    .returning({ id: sizeCategories.id });
  if (!row) throw new ApiError("NOT_FOUND", "That size category no longer exists.");
}

/* ------------------------------------------------------------- presets */

export async function createSizePreset(input: SizePresetInput) {
  await ensureSizeLibrarySchema();
  const [cat] = await db
    .select({ id: sizeCategories.id })
    .from(sizeCategories)
    .where(eq(sizeCategories.id, input.categoryId))
    .limit(1);
  if (!cat) throw new ApiError("BAD_REQUEST", "Pick a valid size category.");

  const [{ max }] = await db
    .select({ max: sql<number>`coalesce(max(${sizePresets.sortOrder}), -1)` })
    .from(sizePresets)
    .where(eq(sizePresets.categoryId, input.categoryId));

  const [row] = await db
    .insert(sizePresets)
    .values({
      categoryId: input.categoryId,
      label: input.label,
      width: input.width ?? null,
      height: input.height ?? null,
      diameter: input.diameter ?? null,
      unit: input.unit,
      defaultPriceP: toPaise(input.defaultPrice),
      isActive: input.isActive,
      sortOrder: input.sortOrder ?? Number(max) + 1,
    })
    .returning();
  return row;
}

export async function updateSizePreset(id: string, input: Partial<SizePresetInput>) {
  const patch: Record<string, unknown> = { updatedAt: new Date() };
  if (input.categoryId !== undefined) patch.categoryId = input.categoryId;
  if (input.label !== undefined) patch.label = input.label;
  if (input.width !== undefined) patch.width = input.width ?? null;
  if (input.height !== undefined) patch.height = input.height ?? null;
  if (input.diameter !== undefined) patch.diameter = input.diameter ?? null;
  if (input.unit !== undefined) patch.unit = input.unit;
  if (input.defaultPrice !== undefined) patch.defaultPriceP = toPaise(input.defaultPrice);
  if (input.isActive !== undefined) patch.isActive = input.isActive;
  if (input.sortOrder !== undefined) patch.sortOrder = input.sortOrder;

  const [row] = await db.update(sizePresets).set(patch).where(eq(sizePresets.id, id)).returning();
  if (!row) throw new ApiError("NOT_FOUND", "That size no longer exists.");
  return row;
}

export async function deleteSizePreset(id: string) {
  const [row] = await db
    .delete(sizePresets)
    .where(eq(sizePresets.id, id))
    .returning({ id: sizePresets.id });
  if (!row) throw new ApiError("NOT_FOUND", "That size no longer exists.");
}
