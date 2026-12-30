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

/** Every category with its sizes nested, ordered for display. */
export async function listSizeLibrary(): Promise<SizeCategoryRow[]> {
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
