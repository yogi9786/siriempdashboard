import React, { useState } from 'react';
import { UserPlus } from 'lucide-react';

export interface LeaveAssigneeOption {
  role: 'ADMIN' | 'HR' | 'MANAGER';
  user_id: number | null;
  name: string;
  label: string;
}

interface LeaveAssignDropdownProps {
  assignees: LeaveAssigneeOption[];
  disabled?: boolean;
  onAssign: (target: LeaveAssigneeOption) => Promise<void> | void;
}

export const LeaveAssignDropdown: React.FC<LeaveAssignDropdownProps> = ({
  assignees,
  disabled = false,
  onAssign,
}) => {
  const [selectedVal, setSelectedVal] = useState<string>('');

  const handleChange = async (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    if (!val) return;
    const match = assignees.find(
      (a) => `${a.role}:${a.user_id ?? 'none'}` === val
    );
    setSelectedVal('');
    if (match) {
      await onAssign(match);
    }
  };

  return (
    <div className="inline-flex items-center gap-1">
      <div className="relative inline-flex items-center">
        <UserPlus className="w-3 h-3 text-[#7E22CE] absolute left-2 pointer-events-none" />
        <select
          value={selectedVal}
          disabled={disabled}
          onChange={handleChange}
          aria-label="Assign leave request"
          className="pl-6 pr-2 py-1 rounded-lg bg-[#FAF5FF] border border-[#D8B4FE] hover:border-[#7E22CE] text-[#7E22CE] text-[11px] font-bold cursor-pointer focus:outline-none disabled:opacity-50 max-w-[165px]"
        >
          <option value="">Assign...</option>
          {assignees.map((a) => (
            <option
              key={`${a.role}:${a.user_id ?? 'none'}`}
              value={`${a.role}:${a.user_id ?? 'none'}`}
            >
              {a.label}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
};
