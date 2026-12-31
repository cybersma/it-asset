import React from 'react';
import { Eye } from 'lucide-react';
import { useLanguage } from '../providers/LanguageProvider';

interface RowActionsProps {
  onView: () => void;
}

/**
 * Component dùng chung cho cột "Thao tác".
 * Quy tắc thống nhất: chỉ hiển thị 1 nút "Xem".
 * Các thao tác Edit / Delete / Offboard nằm trong modal chi tiết.
 */
export const RowActions: React.FC<RowActionsProps> = ({ onView }) => {
  const { t } = useLanguage();
  return (
    <div className="flex items-center justify-end gap-1">
      <button
        onClick={onView}
        title={t('common.viewDetails')}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg border border-slate-200 hover:border-blue-200 transition-colors text-[11px] font-semibold"
      >
        <Eye className="w-3.5 h-3.5" /> {t('common.view')}
      </button>
    </div>
  );
};