import React, { useState, useRef, useEffect } from 'react';
import { Calendar, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface SchemeReminderDatePickerProps {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  placeholder?: string;
  disabled?: boolean;
}

const MONTH_NAMES = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const WEEKDAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

function clampTo28(dateStr: string): string {
  if (!dateStr) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateStr.trim());
  if (!match) return '';
  const day = Math.min(parseInt(match[3], 10) || 1, 28);
  return `${match[1]}-${match[2]}-${String(day).padStart(2, '0')}`;
}

function getOrdinal(n: number): string {
  if (n >= 11 && n <= 13) return `${n}th`;
  switch (n % 10) {
    case 1: return `${n}st`;
    case 2: return `${n}nd`;
    case 3: return `${n}rd`;
    default: return `${n}th`;
  }
}

export const SchemeReminderDatePicker: React.FC<SchemeReminderDatePickerProps> = ({
  value,
  onChange,
  className = '',
  placeholder = 'Select reminder date (1–28)',
  disabled = false,
}) => {
  const normalizedValue = clampTo28(value);
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const initialDate = (() => {
    if (normalizedValue) {
      const [y, m] = normalizedValue.split('-').map(Number);
      if (y && m) return { year: y, month: m - 1 };
    }
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  })();

  const [viewYear, setViewYear] = useState<number>(initialDate.year);
  const [viewMonth, setViewMonth] = useState<number>(initialDate.month);

  useEffect(() => {
    if (normalizedValue) {
      const [y, m] = normalizedValue.split('-').map(Number);
      if (y && m) {
        setViewYear(y);
        setViewMonth(m - 1);
      }
    }
  }, [normalizedValue]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handlePrevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay();
  // Only days 1..28 are ever selectable (never 29, 30, or 31 for Feb/leap-year safety)
  const days = Array.from({ length: 28 }, (_, i) => i + 1);

  const selectedParts = normalizedValue
    ? normalizedValue.split('-').map(Number)
    : null;

  const displayLabel = (() => {
    if (!selectedParts || selectedParts.length !== 3) return '';
    const [y, m, d] = selectedParts;
    const shortMonth = MONTH_NAMES[m - 1]?.slice(0, 3) || '';
    return `${String(d).padStart(2, '0')} ${shortMonth} ${y} (Every ${getOrdinal(d)})`;
  })();

  return (
    <div ref={containerRef} className="relative">
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={() => !disabled && setIsOpen((o) => !o)}
        onKeyDown={(e) => {
          if (!disabled && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            setIsOpen((o) => !o);
          }
        }}
        className={`w-full flex items-center justify-between gap-2 text-xs rounded-xl px-2.5 py-2 font-medium border border-[#CBD5E1] bg-white text-[#1D1D1B] hover:border-[#7E22CE] transition-colors cursor-pointer select-none ${
          disabled ? 'opacity-60 cursor-not-allowed' : ''
        } ${className}`}
      >
        <div className="flex items-center gap-1.5 min-w-0 truncate">
          <Calendar className="w-3.5 h-3.5 text-[#7E22CE] shrink-0" />
          {displayLabel ? (
            <span className="truncate font-semibold text-[#1D1D1B]">{displayLabel}</span>
          ) : (
            <span className="truncate text-[#94A3B8]">{placeholder}</span>
          )}
        </div>
        {normalizedValue && !disabled && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onChange('');
            }}
            className="p-0.5 rounded-md text-[#94A3B8] hover:text-[#DC2626] hover:bg-red-50 shrink-0 cursor-pointer"
            title="Clear date"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {isOpen && !disabled && (
        <div className="absolute left-0 sm:right-0 sm:left-auto z-50 mt-1.5 w-72 bg-white rounded-2xl border border-[#E4DFD4] shadow-xl p-3 animate-in fade-in duration-150">
          {/* Month / Year Navigation */}
          <div className="flex items-center justify-between mb-2.5">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1.5 rounded-lg hover:bg-[#FAF8F5] text-[#5E5A52] hover:text-[#1D1D1B] cursor-pointer"
              title="Previous Month"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="text-xs font-black text-[#1D1D1B]">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1.5 rounded-lg hover:bg-[#FAF8F5] text-[#5E5A52] hover:text-[#1D1D1B] cursor-pointer"
              title="Next Month"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 gap-1 mb-1">
            {WEEKDAYS.map((wd) => (
              <div
                key={wd}
                className="text-center text-[10px] font-bold text-[#8A8479] py-1"
              >
                {wd}
              </div>
            ))}
          </div>

          {/* Days Grid (Strictly 1 to 28 only) */}
          <div className="grid grid-cols-7 gap-1">
            {Array.from({ length: firstDayOfWeek }).map((_, idx) => (
              <div key={`empty-${idx}`} />
            ))}
            {days.map((day) => {
              const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              const isSelected = normalizedValue === iso;
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => {
                    onChange(iso);
                    setIsOpen(false);
                  }}
                  className={`h-8 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    isSelected
                      ? 'bg-[#7E22CE] text-white shadow-xs'
                      : 'text-[#1D1D1B] hover:bg-[#F3E8FF] hover:text-[#7E22CE]'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>

          {/* Leap-Year / 28-Day Safety Note */}
          <div className="mt-2.5 pt-2 border-t border-[#F0ECE1] text-[10px] text-[#7E22CE] font-semibold leading-snug">
            Days 1–28 only (excludes 29, 30 &amp; 31 for Feb / leap-year safety). Employee is notified every month on this date.
          </div>
        </div>
      )}
    </div>
  );
};
