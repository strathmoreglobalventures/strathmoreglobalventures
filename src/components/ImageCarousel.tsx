import { useState, useEffect, useCallback, useRef } from 'react';

// Lazy-resolve asset URLs to avoid bundling all images in the initial chunk.
// First image served from public/ for preload/LCP discoverability.
const imageImports = [
  () => Promise.resolve('/waste-1.webp'),
  () => import('@/assets/waste-2.webp').then(m => m.default),
  () => import('@/assets/waste-3.webp').then(m => m.default),
  () => import('@/assets/waste-4.webp').then(m => m.default),
  () => import('@/assets/waste-5.webp').then(m => m.default),
  () => import('@/assets/waste-6.webp').then(m => m.default),
  () => import('@/assets/waste-7.webp').then(m => m.default),
  () => import('@/assets/waste-8.webp').then(m => m.default),
  () => import('@/assets/waste-9.webp').then(m => m.default),
];

const TOTAL = imageImports.length;

const ImageCarousel = () => {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFirstRender, setIsFirstRender] = useState(true);
  // First frame is preloaded in index.html — paint it immediately (no opacity gate),
  // otherwise LCP waits on the JS chunk + onLoad round-trip.
  const [imageLoaded, setImageLoaded] = useState(true);
  const resolvedUrls = useRef<(string | null)[]>(Array(TOTAL).fill(null));
  const [currentSrc, setCurrentSrc] = useState<string>('/waste-1.webp');

  const resolveImage = useCallback(async (index: number): Promise<string> => {
    if (resolvedUrls.current[index]) return resolvedUrls.current[index]!;
    const url = await imageImports[index]();
    resolvedUrls.current[index] = url;
    return url;
  }, []);

  const preloadAhead = useCallback(async (index: number) => {
    for (let i = 1; i <= 2; i++) {
      const nextIdx = (index + i) % TOTAL;
      const url = await resolveImage(nextIdx);
      const img = new Image();
      img.src = url;
    }
  }, [resolveImage]);

  useEffect(() => {
    resolvedUrls.current[0] = '/waste-1.webp';
    // Defer look-ahead prefetching to idle time so it never competes with the
    // LCP image or the first interaction on slow mobile connections.
    const ric: typeof requestIdleCallback | undefined =
      typeof requestIdleCallback !== 'undefined' ? requestIdleCallback : undefined;
    const start = () => preloadAhead(0);
    const id = ric ? ric(start, { timeout: 3000 }) : window.setTimeout(start, 2500);
    return () => {
      if (ric && typeof cancelIdleCallback !== 'undefined') cancelIdleCallback(id as number);
      else clearTimeout(id as number);
    };
  }, [preloadAhead]);


  useEffect(() => {
    requestAnimationFrame(() => setIsFirstRender(false));
  }, []);

  useEffect(() => {
    const interval = setInterval(async () => {
      const nextIdx = (currentIndex + 1) % TOTAL;
      const url = await resolveImage(nextIdx);
      setCurrentIndex(nextIdx);
      setCurrentSrc(url);
      setImageLoaded(false);
      preloadAhead(nextIdx);
    }, 4000);
    return () => clearInterval(interval);
  }, [currentIndex, resolveImage, preloadAhead]);

  const handleDotClick = async (i: number) => {
    const url = await resolveImage(i);
    setCurrentIndex(i);
    setCurrentSrc(url);
    setImageLoaded(false);
  };

  return (
    <div className="relative w-full h-[280px] sm:h-[340px] md:h-[400px] rounded-2xl overflow-hidden shadow-lg bg-muted/30">
      {!imageLoaded && (
        <div className="absolute inset-0 bg-muted/40 animate-pulse flex items-center justify-center">
          <div className="w-12 h-12 rounded-full border-2 border-primary/30 border-t-primary animate-spin" />
        </div>
      )}
      <picture key={currentIndex}>
        {currentIndex === 0 && (
          <>
            <source srcSet="/waste-1-sm.avif" media="(max-width:640px)" type="image/avif" />
            <source srcSet="/waste-1.avif" type="image/avif" />
            <source srcSet="/waste-1-sm.webp" media="(max-width:640px)" type="image/webp" />
          </>
        )}
        <img
          src={currentSrc}
          alt={`Waste management service ${currentIndex + 1}`}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${imageLoaded ? 'opacity-100' : 'opacity-0'}`}
          loading={currentIndex === 0 ? 'eager' : 'lazy'}
          decoding={currentIndex === 0 ? 'sync' : 'async'}
          fetchPriority={currentIndex === 0 ? 'high' : undefined}
          onLoad={() => setImageLoaded(true)}
          style={isFirstRender ? undefined : { animation: 'carousel-fade 0.5s ease-in-out' }}
        />
      </picture>

      <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent pointer-events-none" />
      <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex gap-2">
        {Array.from({ length: TOTAL }).map((_, i) => (
          <button
            key={i}
            onClick={() => handleDotClick(i)}
            className="flex items-center justify-center"
            style={{ minWidth: 24, minHeight: 24 }}
            aria-label={`Go to image ${i + 1}`}
          >
            <span
              className={`block rounded-full h-2.5 w-2.5 transition-opacity transition-transform duration-300 ${
                i === currentIndex
                  ? 'bg-white opacity-100 scale-x-[2]'
                  : 'bg-white/60 opacity-70 scale-x-100 hover:opacity-100'
              }`}
            />
          </button>
        ))}
      </div>
    </div>
  );
};

export default ImageCarousel;
