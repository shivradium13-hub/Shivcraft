import Image from "next/image";
import Link from "next/link";

const columns = [
  {
    title: "Shop",
    links: [
      { label: "Name Plates", href: "/category/name-plates" },
      { label: "Photo Frames", href: "/category/photo-frames" },
      { label: "Photo Mugs", href: "/category/photo-mugs" },
      { label: "Crafts", href: "/category/crafts" },
      { label: "Gifts", href: "/category/gifts" },
    ],
  },
  {
    title: "Occasions",
    links: [
      { label: "Birthday Gifts", href: "/category/birthday-gifts" },
      { label: "Anniversary Gifts", href: "/category/anniversary-gifts" },
      { label: "Wedding Gifts", href: "/category/wedding-gifts" },
      { label: "Couple Gifts", href: "/category/couple-gifts" },
      { label: "Festival Gifts", href: "/category/festival-gifts" },
    ],
  },
  {
    title: "Your account",
    links: [
      { label: "My Orders", href: "/account/orders" },
      { label: "Track Order", href: "/account/orders" },
      { label: "Wishlist", href: "/account/wishlist" },
      { label: "Saved Addresses", href: "/account/addresses" },
      { label: "Help & Support", href: "/support" },
    ],
  },
  {
    title: "Legal",
    links: [
      { label: "Privacy Policy", href: "/privacy-policy" },
      { label: "Terms & Conditions", href: "/terms-and-conditions" },
      { label: "Data Deletion", href: "/data-deletion" },
    ],
  },
];

export function Footer({
  logoHeight = 44,
  logoHeightMobile = 44,
}: {
  logoHeight?: number;
  logoHeightMobile?: number;
}) {
  return (
    <footer className="mt-12 bg-night text-white">
      <div className="mx-auto w-full max-w-[1400px] px-4 py-10">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[1.4fr_repeat(4,1fr)]">
          <div>
            {/* The white-wordmark logo sits straight on the dark footer. Both
                heights are admin-controlled (Storefront settings): a smaller one
                on phones, the full one from the `sm` breakpoint up. */}
            {/* next/image serves a small, modern copy sized to display — the
                source PNG is large. Below the fold, so it lazy-loads by default. */}
            <Image
              src="/logo-footer.png"
              alt="Shiv Radium — Custom Gifts & Printing"
              width={1238}
              height={549}
              sizes="220px"
              style={
                {
                  "--flogo-h": `${logoHeight}px`,
                  "--flogo-h-m": `${logoHeightMobile}px`,
                } as React.CSSProperties
              }
              className="h-[var(--flogo-h-m)] w-auto max-w-[70vw] object-contain sm:h-[var(--flogo-h)]"
            />
            <p className="mt-3 max-w-xs text-sm text-night-muted">
              Personalised gifts made to order in India. We send you an artwork proof before
              anything is cut, printed or engraved.
            </p>
          </div>

          {columns.map((column) => (
            <div key={column.title}>
              <h3 className="text-[11px] font-semibold tracking-[0.14em] text-night-muted uppercase">
                {column.title}
              </h3>
              <ul className="mt-3 space-y-2">
                {column.links.map((link) => (
                  <li key={link.href + link.label}>
                    <Link href={link.href} className="text-sm text-night-muted transition hover:text-brand-600">
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-8 flex flex-col gap-2 border-t border-night-line pt-5 text-xs text-night-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© {new Date().getFullYear()} Shiv Radium. All rights reserved.</p>
          <p>Made to order in India · GST invoice on every order</p>
        </div>
      </div>
    </footer>
  );
}
