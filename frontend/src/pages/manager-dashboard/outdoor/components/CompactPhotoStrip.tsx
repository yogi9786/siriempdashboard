import React from 'react';
import { Camera, Plus, Trash2, ZoomIn } from 'lucide-react';

export interface CompactPhotoStripProps {
  photos: string[];
  employeeName: string;
  area: string;
  date: string;
  isUploading: boolean;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onDelete?: (url: string) => void;
  onExpand: (photos: string[], index: number, title: string, subtitle: string) => void;
  allowUpload?: boolean;
}

export const CompactPhotoStrip: React.FC<CompactPhotoStripProps> = ({
  photos,
  employeeName,
  area,
  date,
  isUploading,
  onUpload,
  onDelete,
  onExpand,
  allowUpload = true,
}) => {
  return (
    <div className="bg-[#FAFDFB] border border-dashed border-[#C5E3D5] rounded-2xl p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 text-[#23815F]" />
          <span className="text-xs font-extrabold text-[#1D1D1B]">
            Field Photos ({photos.length})
          </span>
          <span className="text-[10px] text-[#8A8479] hidden sm:inline">
            (Click to expand)
          </span>
        </div>

        {allowUpload && (
          <label className="inline-flex items-center gap-1 px-2.5 py-1 bg-[#23815F] hover:bg-[#1B694C] text-white text-[11px] font-bold rounded-lg shadow-2xs cursor-pointer transition-all shrink-0">
            <Plus className="w-3 h-3" />
            <span>{isUploading ? 'Uploading...' : '+ Add Photo'}</span>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              onChange={onUpload}
              className="hidden"
              disabled={isUploading}
            />
          </label>
        )}
      </div>

      {photos && photos.length > 0 ? (
        <div className="flex items-center gap-2 overflow-x-auto py-1">
          {photos.map((photoUrl, pIdx) => (
            <div
              key={pIdx}
              onClick={() =>
                onExpand(
                  photos,
                  pIdx,
                  `${employeeName} — Photo #${pIdx + 1}`,
                  `Area: ${area || 'Field Area'} • Date: ${date}`
                )
              }
              className="relative group shrink-0 w-14 h-14 sm:w-16 sm:h-16 rounded-xl overflow-hidden border border-[#C5E3D5] bg-white shadow-2xs hover:shadow-md transition-all cursor-pointer"
            >
              <img
                src={photoUrl}
                alt={`Proof #${pIdx + 1}`}
                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-200"
              />

              {/* Hover overlay with Enlarge & Delete */}
              <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1 p-1">
                <span className="p-1 bg-white/90 hover:bg-white text-[#1D1D1B] rounded-md transition-colors shadow-xs">
                  <ZoomIn className="w-3 h-3" />
                </span>
                {onDelete && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDelete(photoUrl);
                    }}
                    className="p-1 bg-red-600 hover:bg-red-700 text-white rounded-md cursor-pointer transition-colors shadow-xs"
                    title="Delete Photo"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Index Badge */}
              <span className="absolute bottom-0.5 left-0.5 px-1 py-0.2 bg-black/60 text-white text-[8px] font-bold rounded">
                #{pIdx + 1}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-[#8A8479] italic py-0.5">
          No field photos added yet. Click "+ Add Photo" to attach camera or gallery proofs.
        </p>
      )}
    </div>
  );
};
