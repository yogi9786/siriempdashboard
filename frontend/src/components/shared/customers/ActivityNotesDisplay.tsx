import React from 'react';
import { formatActivityNotes } from '../../../utils/customerUtils';

interface ActivityNotesDisplayProps {
  notes?: string | null;
  emptyFallback?: React.ReactNode;
  truncate?: boolean;
  prefix?: string;
}

export const ActivityNotesDisplay: React.FC<ActivityNotesDisplayProps> = ({
  notes,
  emptyFallback = null,
  truncate = false,
  prefix,
}) => {
  const { text, whatsappQueued, whatsappStatus, outdoorArea, reminderDate } =
    formatActivityNotes(notes);

  const hasBadges = Boolean(outdoorArea || reminderDate || whatsappQueued || whatsappStatus);
  if (!text && !hasBadges) {
    return <>{emptyFallback}</>;
  }

  return (
    <div className="space-y-1">
      {text && (
        <p
          className={`text-xs text-[#525252] ${truncate ? 'truncate' : 'whitespace-pre-wrap leading-relaxed'}`}
          title={text}
        >
          {prefix ? <strong className="text-[#171717]">{prefix} </strong> : null}
          {text}
        </p>
      )}
      {hasBadges && (
        <div className="flex flex-wrap items-center gap-1">
          {outdoorArea && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#F3E8FF] border border-[#D8B4FE] text-[#7E22CE] text-[10px] font-bold">
              Outdoor: {outdoorArea}
            </span>
          )}
          {reminderDate && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#FEF3C7] border border-[#FDE68A] text-[#92400E] text-[10px] font-bold">
              Reminder: {reminderDate}
            </span>
          )}
          {whatsappQueued && !whatsappStatus && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D] text-[10px] font-bold">
              WhatsApp: Sends after approval
            </span>
          )}
          {whatsappStatus && (
            <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#DCFCE7] border border-[#BBF7D0] text-[#15803D] text-[10px] font-bold">
              {whatsappStatus}
            </span>
          )}
        </div>
      )}
    </div>
  );
};
