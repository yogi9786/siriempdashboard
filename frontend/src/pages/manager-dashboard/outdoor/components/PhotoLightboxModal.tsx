import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, Download, X } from 'lucide-react';
import { LightboxState } from '../types';

export interface PhotoLightboxModalProps {
  lightbox: LightboxState | null;
  onClose: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSelect: (index: number) => void;
}

export const PhotoLightboxModal: React.FC<PhotoLightboxModalProps> = ({
  lightbox,
  onClose,
  onPrev,
  onNext,
  onSelect,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!lightbox) return;
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') onPrev();
      if (e.key === 'ArrowRight') onNext();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [lightbox, onClose, onPrev, onNext]);

  if (!lightbox) return null;

  const currentPhoto = lightbox.photos[lightbox.currentIndex];
  const hasMultiple = lightbox.photos.length > 1;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-200">
      <div className="relative bg-white rounded-3xl overflow-hidden max-w-4xl w-full shadow-2xl border border-[#C5E3D5] flex flex-col max-h-[92vh]">
        {/* Lightbox Header */}
        <div className="p-4 sm:p-5 border-b border-[#E8E6E1] flex items-center justify-between bg-[#FAF8F3]">
          <div>
            <div className="flex items-center gap-2">
              <h4 className="text-sm sm:text-base font-extrabold text-[#1D1D1B]">
                {lightbox.title}
              </h4>
              {hasMultiple && (
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#E8F4EE] text-[#23815F] border border-[#C5E3D5]">
                  {lightbox.currentIndex + 1} / {lightbox.photos.length}
                </span>
              )}
            </div>
            <p className="text-xs text-[#5E5A52] mt-0.5 font-medium">
              {lightbox.subtitle}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <a
              href={currentPhoto}
              target="_blank"
              rel="noreferrer"
              download
              className="p-2 rounded-xl bg-white hover:bg-[#F0F7F4] text-[#23815F] border border-[#C5E3D5] text-xs font-bold flex items-center gap-1 shadow-2xs transition-colors"
              title="Open full size / Download"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Save</span>
            </a>
            <button
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-[#E8E6E1] text-[#1D1D1B] transition-colors cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Lightbox Center Image & Navigation */}
        <div className="relative flex-1 bg-[#121212] flex items-center justify-center p-3 sm:p-6 overflow-hidden min-h-88 sm:min-h-120">
          <img
            src={currentPhoto}
            alt="Field Proof Full View"
            className="max-h-[68vh] max-w-full object-contain rounded-xl shadow-2xl transition-all select-none"
          />

          {hasMultiple && (
            <>
              <button
                onClick={onPrev}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2.5 sm:p-3 rounded-full bg-black/60 hover:bg-black/80 text-white transition-all cursor-pointer shadow-lg hover:scale-105"
                title="Previous Photo (←)"
              >
                <ChevronLeft className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>

              <button
                onClick={onNext}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2.5 sm:p-3 rounded-full bg-black/60 hover:bg-black/80 text-white transition-all cursor-pointer shadow-lg hover:scale-105"
                title="Next Photo (→)"
              >
                <ChevronRight className="w-5 h-5 sm:w-6 sm:h-6" />
              </button>
            </>
          )}
        </div>

        {/* Lightbox Footer Thumbnails Strip */}
        {hasMultiple && (
          <div className="p-3 bg-[#FAF8F3] border-t border-[#E8E6E1] flex items-center justify-center gap-2 overflow-x-auto">
            {lightbox.photos.map((url, idx) => (
              <button
                key={idx}
                onClick={() => onSelect(idx)}
                className={`relative w-12 h-12 rounded-lg overflow-hidden border-2 transition-all cursor-pointer shrink-0 ${
                  lightbox.currentIndex === idx
                    ? 'border-[#23815F] scale-105 shadow-xs'
                    : 'border-transparent opacity-60 hover:opacity-100'
                }`}
              >
                <img src={url} alt={`Thumb ${idx + 1}`} className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
