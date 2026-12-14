"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { ProductImage } from "../ui/primitives";

export type HomeCategory = {
  id: string;
  name: string;
  slug: string;
  icon: string | null;
  imageUrl: string | null;
  videoUrl: string | null;
};

/**
 * One category card. The image (optimised, tiny) shows instantly as the base; a
 * short looping video, when the admin set one, fades in ON TOP only once the card
 * scrolls near the viewport. This is what keeps the homepage fast: the videos are
 * large (a few MB each) so loading them all up front made the page take ~10s —
 * now an off-screen card never downloads its video at all, and reduced-motion
 * visitors never load it. The lively look is kept for cards the visitor sees.
 */
function CategoryCard({ cat }: { cat: HomeCategory }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [loadVideo, setLoadVideo] = useState(false);
  const [videoReady, setVideoReady] = useState(false);

  useEffect(() => {
    if (!cat.videoUrl) return;
    const el = ref.current;
    if (!el) return;

    // Honour reduced-motion: keep the still image, skip the video.
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches) return;

    // Without observer support (very old browser) the still image simply stays.
    if (typeof IntersectionObserver === "undefined") return;

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setLoadVideo(true);
          io.disconnect();
        }
      },
      // Start loading a little before the card is actually on screen.
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [cat.videoUrl]);

  return (
    <Link
      ref={ref}
      href={`/category/${cat.slug}`}
      className="group relative block aspect-square overflow-hidden rounded-card border border-line bg-brand-50 transition hover:border-brand-300 hover:shadow-card"
    >
      {/* Base layer: the optimised still image — always, so the card is never
          blank and the page paints immediately. */}
      <ProductImage
        src={cat.imageUrl}
        alt=""
        sizes="(min-width: 1024px) 320px, (min-width: 640px) 33vw, 50vw"
        className="transition duration-300 group-hover:scale-105"
      />

      {/* Video layer: lazily loaded, fades in over the image once it can play. */}
      {cat.videoUrl && loadVideo ? (
        <video
          src={cat.videoUrl}
          poster={cat.imageUrl ?? undefined}
          autoPlay
          muted
          loop
          playsInline
          preload="none"
          onCanPlay={() => setVideoReady(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 group-hover:scale-105 ${
            videoReady ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : null}

      {/* Frosted name band over the bottom of the image — the picture shows
          through behind the category name (50% so the image reads clearly). */}
      <div className="absolute inset-x-0 bottom-0 bg-paper/30 px-3 py-2.5 text-center backdrop-blur-sm">
        <p className="line-clamp-1 text-sm font-semibold text-ink">
          {cat.icon ? <span aria-hidden="true">{cat.icon} </span> : null}
          {cat.name}
        </p>
      </div>
    </Link>
  );
}

/**
 * The homepage "Shop by category" as a clean, responsive card grid: 2 per row on
 * phones, 3 on tablets, 4 on desktop, every card the same square aspect so rows
 * never break.
 */
export function CategoryGrid({ categories }: { categories: HomeCategory[] }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
      {categories.map((cat) => (
        <CategoryCard key={cat.id} cat={cat} />
      ))}
    </div>
  );
}
