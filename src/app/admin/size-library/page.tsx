import type { Metadata } from "next";

import { SizeLibraryManager } from "@/components/admin/SizeLibraryManager";
import { listSizeLibrary } from "@/server/admin/sizeLibrary";
import { requireAdmin } from "@/server/auth/guards";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Size Library", robots: { index: false, follow: false } };

export default async function AdminSizeLibraryPage() {
  await requireAdmin();
  const categories = await listSizeLibrary();

  return (
    <div>
      <h1 className="font-display text-2xl font-semibold text-sr-ink">Size Library</h1>
      <p className="mt-1 mb-5 max-w-2xl text-sm text-sr-muted">
        Save the sizes and default prices you use again and again (frames, name plates, LED boards…).
        When you add a product, pull a whole set in with one click instead of retyping them. Changing a
        size here never changes products you already made — they keep their own copy.
      </p>
      <SizeLibraryManager categories={categories} />
    </div>
  );
}
