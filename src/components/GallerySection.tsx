import { useState } from 'react';
import { ChevronLeft, ChevronRight, Expand, X } from 'lucide-react';
import { ImageWithFallback } from './ImageWithFallback.tsx';

interface GalleryPhoto {
  id: string;
  title: string;
  category: 'Courtyard & Grounds' | 'Signature Plates' | 'Cafe & Patisserie';
  caption: string;
  src: string;
}

const GALLERY_PHOTOS: GalleryPhoto[] = [
  {
    id: 'courtyard-twilight',
    title: 'Twilight Garden Courtyard',
    category: 'Courtyard & Grounds',
    caption: 'Candlelit timber tables beneath tropical palms and warm evening lights.',
    src: '/src/assets/images/hero_garden_dining_1796657982263.jpg',
  },
  {
    id: 'beef-tenderloin',
    title: 'Laikipia Prime Tenderloin',
    category: 'Signature Plates',
    caption: 'Herb-crusted highland beef with parsnip veloute and charred broccolini.',
    src: '/src/assets/images/dish_signature_steak_1796657982392.jpg',
  },
  {
    id: 'saffron-prawns',
    title: 'Coastal Tiger Prawn Tagliatelle',
    category: 'Signature Plates',
    caption: 'Hand-rolled saffron pasta finished with grilled Lamu prawns and charred lemon.',
    src: '/src/assets/images/dish_seafood_pasta_1796657982653.jpg',
  },
  {
    id: 'patisserie-counter',
    title: 'Morning Patisserie & Espresso',
    category: 'Cafe & Patisserie',
    caption: 'Cultured butter croissants, pistachio tarts, and single-origin Kenyan espresso.',
    src: '/src/assets/images/gallery_pastry_espresso_1796657983304.jpg',
  },
  {
    id: 'sourdough-brunch',
    title: 'Sourdough Club & Latte Service',
    category: 'Cafe & Patisserie',
    caption: 'All-day toasted sourdough club served with rosemary sea-salt fries.',
    src: '/src/assets/images/dish_artisan_brunch_1796657982624.jpg',
  },
  {
    id: 'boutique-poolside',
    title: 'Karen Poolside Veranda',
    category: 'Courtyard & Grounds',
    caption: 'Private stone arches, acacia shade, and serene poolside terrace seating.',
    src: '/src/assets/images/gallery_boutique_terrace_1796657983222.jpg',
  },
];

interface GallerySectionProps {
  venueName: string;
  onTrackGalleryOpen: (photoId: string) => void;
}

export function GallerySection({ venueName, onTrackGalleryOpen }: GallerySectionProps) {
  const [filter, setFilter] = useState<string>('All');
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const visiblePhotos =
    filter === 'All'
      ? GALLERY_PHOTOS
      : GALLERY_PHOTOS.filter((p) => p.category === filter);

  const activePhoto = lightboxIdx !== null ? visiblePhotos[lightboxIdx] : null;

  return (
    <section id="gallery" className="py-16 sm:py-24 border-t border-neutral-200 bg-[#FAFAFA]">
      <div className="max-w-[1240px] mx-auto px-4 sm:px-8">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10">
          <div className="space-y-2 max-w-xl">
            <p className="text-xs font-medium text-neutral-500">
              Visual Atmosphere · {venueName}
            </p>
            <h2 className="text-3xl sm:text-4xl font-semibold tracking-tight text-neutral-950">
              Inside the kitchen, courtyard, and guest terrace
            </h2>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {['All', 'Courtyard & Grounds', 'Signature Plates', 'Cafe & Patisserie'].map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setFilter(cat);
                  setLightboxIdx(null);
                }}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                  filter === cat
                    ? 'bg-neutral-900 text-white'
                    : 'bg-white border border-neutral-200 text-neutral-700 hover:border-neutral-400'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
          {visiblePhotos.map((photo, idx) => (
            <button
              key={photo.id}
              type="button"
              onClick={() => {
                setLightboxIdx(idx);
                onTrackGalleryOpen(photo.id);
              }}
              className="group text-left border border-neutral-200 rounded-xl overflow-hidden bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                <ImageWithFallback
                  src={photo.src}
                  alt={photo.title}
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute bottom-3 right-3 p-2 rounded-lg bg-black/65 text-white opacity-0 group-hover:opacity-100 transition-opacity">
                  <Expand className="w-4 h-4" />
                </span>
              </div>
              <div className="p-4 space-y-1">
                <p className="text-xs text-neutral-500">{photo.category}</p>
                <h3 className="text-sm font-semibold text-neutral-950">{photo.title}</h3>
                <p className="text-xs text-neutral-600 line-clamp-1">{photo.caption}</p>
              </div>
            </button>
          ))}
        </div>
      </div>

      {/* Lightbox */}
      {activePhoto && lightboxIdx !== null && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={activePhoto.title}
        >
          <button
            type="button"
            onClick={() => setLightboxIdx(null)}
            aria-label="Close gallery preview"
            className="absolute top-4 right-4 p-2.5 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() =>
              setLightboxIdx((lightboxIdx - 1 + visiblePhotos.length) % visiblePhotos.length)
            }
            aria-label="Previous photo"
            className="p-3 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors mr-2 hidden sm:inline-flex"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <div className="max-w-4xl w-full bg-neutral-950 rounded-xl overflow-hidden border border-white/10">
            <div className="aspect-[16/10] w-full bg-black">
              <ImageWithFallback
                src={activePhoto.src}
                alt={activePhoto.title}
                className="w-full h-full object-cover"
              />
            </div>
            <div className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-white">
              <div>
                <p className="text-xs text-neutral-400">{activePhoto.category}</p>
                <h4 className="text-base font-semibold">{activePhoto.title}</h4>
                <p className="text-xs text-neutral-300 mt-0.5">{activePhoto.caption}</p>
              </div>
              <span className="text-xs font-mono text-neutral-400 tabular-nums shrink-0">
                {lightboxIdx + 1} / {visiblePhotos.length}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setLightboxIdx((lightboxIdx + 1) % visiblePhotos.length)}
            aria-label="Next photo"
            className="p-3 rounded-lg bg-white/10 text-white hover:bg-white/20 transition-colors ml-2 hidden sm:inline-flex"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      )}
    </section>
  );
}
