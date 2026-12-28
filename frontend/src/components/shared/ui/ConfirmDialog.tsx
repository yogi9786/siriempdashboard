import React, { useEffect, useState } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
import { AlertTriangle } from 'lucide-react';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  variant?: 'danger' | 'primary' | 'black' | 'burgundy' | 'gold' | 'premium';
  isLoading?: boolean;
  requiredInput?: string;
  onConfirm: () => void;
  onClose?: () => void;
  onCancel?: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'danger',
  isLoading = false,
  requiredInput,
  onConfirm,
  onClose,
  onCancel,
}) => {
  const [typedText, setTypedText] = useState('');

  useEffect(() => {
    if (!isOpen) {
      setTypedText('');
    }
  }, [isOpen]);

  const handleClose = () => {
    setTypedText('');
    if (onClose) onClose();
    else if (onCancel) onCancel();
  };

  const isInputSatisfied =
    !requiredInput ||
    typedText.trim().toLowerCase() === requiredInput.trim().toLowerCase();

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="outline" size="sm" onClick={handleClose} disabled={isLoading}>
            {cancelText}
          </Button>
          <Button
            variant={variant === 'danger' ? 'danger' : 'primary'}
            size="sm"
            onClick={onConfirm}
            isLoading={isLoading}
            disabled={isLoading || !isInputSatisfied}
          >
            {confirmText}
          </Button>
        </>
      }
    >
      <div className="space-y-3 py-2">
        <div className="flex items-start gap-3">
          <div className="p-2 bg-[#FDECEC] rounded-xl text-[#C24141] border border-[#F9C3C3] shrink-0">
            <AlertTriangle className="w-4 h-4" />
          </div>
          <p className="text-xs font-semibold text-[#525252] leading-relaxed pt-0.5">{message}</p>
        </div>

        {requiredInput && (
          <div className="pt-1 space-y-1.5">
            <label className="block text-[11px] font-bold text-[#7F1D1D]">
              Type <span className="font-mono bg-[#FEE2E2] px-1.5 py-0.5 rounded text-[#B91C1C]">{requiredInput}</span> to confirm:
            </label>
            <input
              type="text"
              value={typedText}
              onChange={(e) => setTypedText(e.target.value)}
              placeholder={`Type "${requiredInput}"`}
              autoFocus
              className="w-full text-xs font-mono px-3 py-2 rounded-xl border border-[#FCA5A5] bg-[#FEF2F2]/40 text-[#1D1D1B] focus:outline-none focus:ring-2 focus:ring-[#DC2626]/30"
            />
          </div>
        )}
      </div>
    </Modal>
  );
};
