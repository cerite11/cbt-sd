import { useState } from 'react';
import { ImageOff, Maximize2, X } from 'lucide-react';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  zoomable?: boolean;
}

export function SafeImage({ src, alt, className = '', zoomable = false }: SafeImageProps) {
  const [failed, setFailed] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  if (failed || !src) {
    return (
      <div className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-100 px-4 py-3 text-xs text-slate-600">
        <ImageOff className="h-4 w-4 shrink-0 text-slate-400" />
        <span>Gambar tidak dapat dimuat ({alt})</span>
      </div>
    );
  }

  return (
    <>
      <div className="group relative inline-block max-w-full">
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          onClick={() => zoomable && setZoomed(true)}
          className={`${className} ${zoomable ? 'cursor-zoom-in' : ''}`}
        />
        {zoomable && (
          <button
            type="button"
            onClick={() => setZoomed(true)}
            aria-label="Perbesar gambar"
            className="mt-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-sky-700 hover:text-sky-900"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            Perbesar Gambar
          </button>
        )}
      </div>

      {zoomed && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
          onClick={() => setZoomed(false)}
        >
          <div className="relative max-h-[90vh] max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setZoomed(false)}
              className="absolute -top-3 -right-3 flex h-9 w-9 items-center justify-center rounded-full bg-white text-slate-900 shadow-lg hover:bg-slate-100"
              aria-label="Tutup perbesaran gambar"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={src}
              alt={alt}
              referrerPolicy="no-referrer"
              className="max-h-[85vh] w-auto rounded-lg bg-white object-contain p-2 shadow-2xl"
            />
          </div>
        </div>
      )}
    </>
  );
}
