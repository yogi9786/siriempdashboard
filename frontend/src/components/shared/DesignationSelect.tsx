import React, { useState, useMemo, useEffect } from 'react';
import { Plus, X } from 'lucide-react';
import api from '../../api/client';
import {
  COMPANY_DESIGNATIONS,
  getCustomDesignations,
  saveCustomDesignation,
} from '../../constants/designations';

interface DesignationSelectProps {
  label?: string;
  value: string;
  onChange: (value: string) => void;
  baseOptions?: string[];
  selectClassName?: string;
  labelClassName?: string;
}

export const DesignationSelect: React.FC<DesignationSelectProps> = ({
  label = 'Designation',
  value,
  onChange,
  baseOptions = COMPANY_DESIGNATIONS,
  selectClassName = 'w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DCD6CA] text-sm font-medium text-[#1D1D1B] focus:outline-none focus:border-[#21845F] focus:ring-2 focus:ring-[#21845F]/15 transition-all',
  labelClassName = 'text-xs font-semibold text-[#4A463F]',
}) => {
  const [customList, setCustomList] = useState<string[]>(() => getCustomDesignations());
  const [isAdding, setIsAdding] = useState(false);
  const [newDesignation, setNewDesignation] = useState('');

  useEffect(() => {
    let active = true;
    api
      .get<string[]>('/api/v1/designations')
      .then((res) => {
        if (!active || !Array.isArray(res.data)) return;
        const merged = Array.from(new Set([...getCustomDesignations(), ...res.data]));
        setCustomList(merged);
      })
      .catch(() => {
        // Fallback to localStorage if offline
      });
    return () => {
      active = false;
    };
  }, []);

  const options = useMemo(() => {
    const merged = [...baseOptions];
    for (const c of customList) {
      if (!merged.includes(c)) merged.push(c);
    }
    const cleanVal = (value || '').trim();
    if (cleanVal && !merged.includes(cleanVal)) {
      merged.push(cleanVal);
    }
    return merged;
  }, [baseOptions, customList, value]);

  const handleAdd = async () => {
    const clean = newDesignation.trim().toUpperCase();
    if (!clean) return;
    const updated = saveCustomDesignation(clean);
    setCustomList(updated);
    onChange(clean);
    setNewDesignation('');
    setIsAdding(false);
    try {
      await api.post('/api/v1/designations', { name: clean });
    } catch {
      // Already saved locally as fallback
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <label className={labelClassName}>{label}</label>
        {!isAdding && (
          <button
            type="button"
            onClick={() => setIsAdding(true)}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#21845F] hover:text-[#1A6B4C] cursor-pointer transition-colors"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Designation</span>
          </button>
        )}
      </div>

      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={selectClassName}
      >
        {options.map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </select>

      {isAdding && (
        <div className="mt-2 flex flex-wrap sm:flex-nowrap items-center gap-1.5">
          <input
            type="text"
            value={newDesignation}
            onChange={(e) => setNewDesignation(e.target.value.toUpperCase())}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAdd();
              } else if (e.key === 'Escape') {
                setIsAdding(false);
                setNewDesignation('');
              }
            }}
            placeholder="Enter new designation"
            autoFocus
            className="flex-1 min-w-[140px] px-3 py-2 rounded-xl bg-white border border-[#21845F]/50 text-sm font-medium text-[#1D1D1B] focus:outline-none focus:border-[#21845F] focus:ring-2 focus:ring-[#21845F]/15 uppercase"
          />
          <button
            type="button"
            onClick={handleAdd}
            className="px-3 py-2 rounded-xl bg-[#21845F] hover:bg-[#1A6B4C] text-white text-xs font-semibold cursor-pointer inline-flex items-center gap-1 shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setIsAdding(false);
              setNewDesignation('');
            }}
            className="p-2 rounded-xl bg-[#FAF8F3] hover:bg-[#EBE6DC] text-[#6B6559] border border-[#E4DFD4] cursor-pointer shrink-0"
            title="Cancel"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </div>
  );
};
