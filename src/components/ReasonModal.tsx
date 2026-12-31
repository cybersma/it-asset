import React, { useState } from 'react';
import { AlertTriangle, Archive, X } from 'lucide-react';
import { useLanguage } from '../providers/LanguageProvider';

interface ReasonModalProps {
  isOpen: boolean;
  title: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}

/**
 * Modal yêu cầu nhập lý do khi lưu trữ một bản ghi.
 * Lý do sẽ được lưu vào cột archive_reason để phục vụ tra cứu như audit.
 */
export const ReasonModal: React.FC<ReasonModalProps> = ({ isOpen, title, onClose, onConfirm }) => {
  const { t } = useLanguage();
  const [reason, setReason] = useState('');
  const [validationError, setValidationError] = useState('');
  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-md p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 flex items-center justify-center border border-amber-100 text-amber-600">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-slate-900">{t('archive.reasonTitle')}</h3>
              <p className="text-xs text-slate-500">{title}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-500">
          {t('archive.reasonDescription')}
        </p>

        <textarea
          autoFocus
          value={reason}
          onChange={e => setReason(e.target.value)}
          rows={3}
          aria-label={t('archive.reasonPlaceholder')}
          placeholder={t('archive.reasonPlaceholder')}
          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
        />
        {validationError && <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{validationError}</span></div>}

        <div className="flex justify-end gap-2 pt-1">
          <button onClick={onClose} className="px-3 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold">
            {t('common.cancel')}
          </button>
          <button
            onClick={() => {
              const trimmedReason = reason.trim();
              if (!trimmedReason) {
                setValidationError(t('archive.reasonRequired'));
                return;
              }
              setValidationError('');
              onConfirm(trimmedReason);
              setReason('');
            }}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-bold"
          >
            {t('common.archive')}
          </button>
        </div>
      </div>
    </div>
  );
};
