import Link from "next/link";

import { AdminLogin } from "@/components/admin/AdminLogin";
import { LogoutButton } from "@/components/auth/LogoutButton";
import { getCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

/**
 * The admin boundary.
 *
 * Checked on the SERVER for every request under /admin, so no admin markup is
 * ever sent to a non-admin. Anyone who is not a signed-in admin — a logged-out
 * visitor or a customer — gets the admin's OWN sign-in screen here, separate
 * from the storefront's customer sign-in at /login.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const user = await getCurrentUser();

  if (!user || user.role !== "ADMIN") {
    return <AdminLogin alreadyLoggedIn={Boolean(user)} />;
  }

  return (
    <div className="min-h-dvh bg-sr-canvas">
      <header className="bg-night">
        <div className="mx-auto flex w-full max-w-[1280px] flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2.5 sm:py-3">
          <Link href="/admin" className="flex items-center gap-2.5" aria-label="Shiv Radium admin">
            {/* Light logo variant, legible on the dark admin header. Smaller on a
                phone to keep the header compact. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-footer.png"
              alt="Shiv Radium"
              className="h-8 w-auto object-contain sm:h-10"
            />
            <span className="rounded-md border border-white/15 px-2 py-0.5 text-[11px] font-semibold tracking-wider text-sr-200 uppercase">
              Admin
            </span>
          </Link>

          {/* Scrolls sideways on a phone rather than disappearing. It used to
              be hidden below 640px, which left the admin with no way to reach
              another section from a handset at all. */}
          <nav
            aria-label="Admin"
            className="gc-hide-scrollbar order-3 -mx-4 flex w-[calc(100%+2rem)] shrink-0 gap-4 overflow-x-auto px-4 text-sm sm:order-none sm:mx-0 sm:ml-4 sm:w-auto sm:overflow-visible sm:px-0"
          >
            <Link href="/admin" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Dashboard
            </Link>
            <Link href="/admin/orders" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Orders
            </Link>
            <Link href="/admin/payments" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Payments
            </Link>
            <Link href="/admin/products" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Products
            </Link>
            <Link href="/admin/size-library" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Size Library
            </Link>
            <Link href="/admin/categories" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Categories
            </Link>
            <Link href="/admin/reviews" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Reviews
            </Link>
            <Link href="/admin/coupons" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Coupons
            </Link>
            <Link href="/admin/banners" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Banners
            </Link>
            <Link href="/admin/storefront" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Storefront
            </Link>
            <Link href="/admin/users" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Customers
            </Link>
            <Link href="/admin/subscribers" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Subscribers
            </Link>
            <Link href="/admin/settings" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Settings
            </Link>
            <Link href="/admin/whatsapp" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              WhatsApp
            </Link>
            <Link href="/admin/email" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              Email
            </Link>
            <Link href="/" className="shrink-0 whitespace-nowrap text-sr-100 transition hover:text-white">
              View store
            </Link>
          </nav>

          <div className="ml-auto flex min-w-0 items-center gap-3">
            {/* The email is useful but bulky on a phone, so it is shown from sm
                up; on mobile the header stays a tidy two rows (logo + sign out,
                then the nav strip). */}
            <span className="hidden min-w-0 truncate text-xs text-sr-200 sm:inline">{user.email}</span>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1280px] px-4 py-6">{children}</main>
    </div>
  );
}
