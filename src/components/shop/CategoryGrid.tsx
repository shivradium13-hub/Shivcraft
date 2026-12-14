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
 * One category card. What shows depends on what the admin set:
 *  - a still image  → shown instantly (optimised, tiny); a video, if also set,
 *    fades in over it once the card nears the viewport (keeps the page fast —
 *    off-screen videos never download).
 *  - only a video (no still) → the video is the card's content, so it is shown
 *    straight away (no fade) over a soft brand tile, never a blank "No image".
 *  - nothing at all → a clean branded tile with the category icon, so an empty
 *    category still looks intentional rather than broken.
 */
function CategoryCard({ cat }: { cat: HomeCategory }) {
  const ref = useRef<HTMLAnchorElement>(null);
  const [loadVideo, setLoadVideo] = useState(false);
  const [autoplay, setAutoplay] = useState(true);
  const [videoReady, setVideoReady] = useState(false);

  const hasStill = Boolean(cat.imageUrl);
  const hasVideo = Boolean(cat.videoUrl);

  useEffect(() => {
    if (!cat.videoUrl) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === "undefined") return;

    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches ?? false;
        // Reduced motion + we already have a still image: keep the still, no video.
        // But if the video is the only visual, still load it (paused, no motion) so
        // the card is never blank.
        if (reduced && cat.imageUrl) {
          io.disconnect();
          return;
        }
        setAutoplay(!reduced);
        setLoadVideo(true);
        io.disconnect();
      },
      // Start loading a little before the card is actually on screen.
      { rootMargin: "200px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [cat.videoUrl, cat.imageUrl]);

  return (
    <Link
      ref={ref}
      href={`/category/${cat.slug}`}
      className="group relative block aspect-square overflow-hidden rounded-card border border-line bg-brand-50 transition hover:border-brand-300 hover:shadow-card"
    >
      {/* Base layer — never leaves the card blank. */}
      {hasStill ? (
        <ProductImage
          src={cat.imageUrl}
          alt=""
          sizes="(min-width: 1024px) 320px, (min-width: 640px) 33vw, 50vw"
          className="transition duration-300 group-hover:scale-105"
        />
      ) : hasVideo ? (
        // Soft tile behind the video, so there is no "No image" flash before it loads.
        <div className="absolute inset-0 bg-gradient-to-br from-brand-50 to-marigold-50" />
      ) : (
        // No media at all — a clean branded tile with the icon, not "No image".
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-brand-50 to-marigold-50 text-4xl">
          <span aria-hidden="true">{cat.icon || "🎁"}</span>
        </div>
      )}

      {/* Video layer: lazily loaded. Fades in over a still image; shown at once
          when the video is the card's only visual. */}
      {hasVideo && loadVideo ? (
        <video
          src={cat.videoUrl ?? undefined}
          poster={cat.imageUrl ?? undefined}
          autoPlay={autoplay}
          muted
          loop
          playsInline
          preload="metadata"
          onLoadedData={() => setVideoReady(true)}
          onCanPlay={() => setVideoReady(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-500 group-hover:scale-105 ${
            hasStill && !videoReady ? "opacity-0" : "opacity-100"
          }`}
        />
      ) : null}

      {/* Frosted name band over the bottom — the picture shows through behind it. */}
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
