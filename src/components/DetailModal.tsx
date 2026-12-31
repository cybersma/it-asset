import React, { useEffect, useState } from 'react';
import { X, History, RotateCcw, LockKeyhole } from 'lucide-react';
import { api } from '../lib/api';
import { formatDateForLocale, formatDateTimeForLocale } from '../lib/date-utils';
import { useLanguage } from '../providers/LanguageProvider';
import { useSystemSettings } from '../providers/SystemSettingsProvider';
import { TicketDeviceLock } from '../types';

interface DetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  icon?: React.ReactNode;
  fields: Array<{ label: string; value: React.ReactNode; span?: boolean }>;
  onEdit?: () => void;
  lifecycleAsset?: { type: 'laptop' | 'pc' | 'monitor' | 'desk_phone'; id: string };
  ticketLock?: TicketDeviceLock;
  canEdit?: boolean;
}

/**
 * Modal chi tiết dùng chung cho tất cả danh mục.
 * Chỉ hiển thị nút "Chỉnh sửa" (và các nút phụ như Lưu trữ/Offboard/Thu hồi nếu được truyền).
 */
export const DetailModal: React.FC<DetailModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  icon,
  fields,
  onEdit,
  returnLabel,
  lifecycleAsset,
  ticketLock,
  canEdit = true
}) => {
  const { language, t } = useLanguage();
  const { assetRestoreEnabled } = useSystemSettings();
  const locale = language === 'vi' ? 'vi-VN' : 'en-US';
  const [lifecycle, setLifecycle] = useState<any[]>([]);
  const [changes, setChanges] = useState<any[]>([]);
  const [lifecycleLoading, setLifecycleLoading] = useState(false);
  const [restoreChangeId, setRestoreChangeId] = useState<string | null>(null);
  const [restoreReason, setRestoreReason] = useState('');
  const [restoreError, setRestoreError] = useState('');
  const [restoring, setRestoring] = useState(false);

  useEffect(() => {
    if (!isOpen || !lifecycleAsset) {
      setLifecycle([]);
      setChanges([]);
      setRestoreChangeId(null);
      setRestoreReason('');
      setRestoreError('');
      return;
    }
    setLifecycleLoading(true);
    Promise.all([
      api.getAssetLifecycle(lifecycleAsset.type, lifecycleAsset.id).catch(() => []),
      api.getAssetChangeHistory(lifecycleAsset.type, lifecycleAsset.id).catch(() => [])
    ])
      .then(([events, assetChanges]) => {
        setLifecycle([...events].sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || ''))));
        setChanges([...assetChanges].sort((a, b) => String(b.effectiveDate || '').localeCompare(String(a.effectiveDate || ''))));
      })
      .finally(() => setLifecycleLoading(false));
  }, [isOpen, lifecycleAsset?.type, lifecycleAsset?.id]);

  const restoreChange = async () => {
    if (!lifecycleAsset || !restoreChangeId || !restoreReason.trim()) {
      setRestoreError(t('detail.restore.reasonRequired'));
      return;
    }
    setRestoring(true);
    setRestoreError('');
    try {
      await api.restoreAssetState(lifecycleAsset.type, lifecycleAsset.id, restoreChangeId, restoreReason.trim());
      window.location.reload();
    } catch (error: any) {
      setRestoreError(error.message || t('detail.restore.failed'));
    } finally {
      setRestoring(false);
    }
  };

  if (!isOpen) return null;
  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg max-h-[calc(100vh-2rem)] overflow-hidden flex flex-col">
        <div className="flex items-center justify-between p-5 pb-4 shrink-0">
          <div className="flex items-center gap-3">
            {icon && <div className="w-10 h-10 rounded-xl bg-blue-50 flex items-center justify-center border border-blue-100">{icon}</div>}
            <div>
              <h3 className="font-bold text-sm text-slate-900">{title}</h3>
              {subtitle && <p className="text-xs text-slate-500 font-mono">{subtitle}</p>}
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-1">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto px-5 space-y-4">
        <div className="grid grid-cols-2 gap-3 text-xs">
          {fields.map((field, idx) => (
            <div key={idx} className={`bg-slate-50 p-3 rounded-lg border border-slate-100 ${field.span ? 'col-span-2' : ''}`}>
              <div className="text-slate-400 font-semibold mb-0.5">{field.label}</div>
              <div className="font-semibold text-slate-800">{field.value}</div>
            </div>
          ))}
        </div>

        {ticketLock && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
            <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
            <div>
              <div className="font-bold">{t('ticket.deviceLockedShort').replace('{code}', ticketLock.ticketCode)}</div>
              <div className="mt-0.5">{ticketLock.ticketTitle}</div>
              <div className="mt-0.5 text-amber-800">{ticketLock.taskTitle}</div>
            </div>
          </div>
        )}

        {lifecycleAsset && (
          <div className="border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <History className="h-4 w-4 text-slate-500" /> {t('detail.lifecycle.title')}
              </div>
              {!lifecycleLoading && lifecycle.length > 0 && <span className="text-[10px] font-medium text-slate-400">{t('detail.lifecycle.latestFirst')} · {lifecycle.length} {t('detail.lifecycle.entries')}</span>}
            </div>
            {lifecycleLoading ? (
              <p className="text-xs text-slate-400">{t('detail.lifecycle.loading')}</p>
            ) : lifecycle.length === 0 ? (
              <p className="text-xs text-slate-400">{t('detail.lifecycle.empty')}</p>
            ) : (
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1 overscroll-contain">
                {lifecycle.map(event => (
                  <div key={event.id} className="flex items-start justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                    <div>
                      <div className="font-semibold text-slate-700">{t(`detail.lifecycle.event.${event.eventType}`, event.eventType)}</div>
                      <div className="text-slate-500">{event.details?.employeeName || t('detail.itStock')}{event.details?.department ? ` · ${event.details.department}` : ''}</div>
                    </div>
                    <div className="shrink-0 text-right text-slate-400">
                      <div>{event.createdAt ? formatDateTimeForLocale(event.createdAt, locale) : event.details?.date}</div>
                      <div>{event.performedBy}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
        </div>
        )}
        {lifecycleAsset && (
          <div className="border-t border-slate-100 pt-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-700">
                <History className="h-4 w-4 text-blue-500" /> {t('detail.changes.title')}
              </div>
              {!lifecycleLoading && changes.length > 0 && <span className="text-[10px] font-medium text-slate-400">{changes.length} {t('detail.changes.entries')}</span>}
            </div>
            {lifecycleLoading ? (
              <p className="text-xs text-slate-400">{t('detail.changes.loading')}</p>
            ) : changes.length === 0 ? (
              <p className="text-xs text-slate-400">{t('detail.changes.empty')}</p>
            ) : (
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1 overscroll-contain">
                {changes.map(change => {
                  const fieldKeys: Record<string, string> = {
                    ram: 'ram', storage: 'storage', model: 'model', monthlyRentalCost: 'monthlyRentalCost',
                    assignedUserId: 'assignedUser', employeeName: 'employeeName', department: 'department',
                    departmentId: 'departmentId', status: 'status', returnDate: 'returnDate',
                    hoDate: 'handoverDate', notes: 'notes'
                  };
                  const changedKeys = Object.keys(change.changedFields || {});
                  const fieldsChanged = changedKeys.filter(field =>
                    !(field === 'departmentId' && changedKeys.includes('department')) &&
                    !(field === 'assignedUserId' && changedKeys.includes('employeeName'))
                  );
                  const formatHistoryValue = (field: string, value: unknown) => {
                    if (value === null || value === undefined || value === '') return t('detail.value.empty');
                    if (['returnDate', 'hoDate', 'purchaseDate', 'warrantyUntil', 'rentalEndDate'].includes(field)) {
                      return formatDateForLocale(String(value), locale);
                    }
                    if (field === 'status') {
                      return t(`status.${String(value)}`, String(value));
                    }
                    if (field === 'assignedUserId' || field === 'departmentId') return t('detail.value.assigned');
                    return String(value);
                  };
                  const details = fieldsChanged.map(field => {
                    const oldValue = formatHistoryValue(field, change.previousValues?.[field]);
                    const newValue = formatHistoryValue(field, change.newValues?.[field]);
                    return `${fieldKeys[field] ? t(`detail.field.${fieldKeys[field]}`) : field}: ${oldValue} -> ${newValue}`;
                  }).join(' · ');
                  return (
                    <div key={change.id} className="rounded-lg bg-blue-50 px-3 py-2 text-xs">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-semibold text-slate-700">{t(change.source === 'baseline' ? 'detail.source.baseline' : 'detail.source.change')}</span>
                        <span className="shrink-0 text-slate-400">{formatDateForLocale(change.effectiveDate, locale)}</span>
                      </div>
                      <div className="mt-1 break-words text-slate-600">{details || t('detail.changes.noFields')}</div>
                      <div className="mt-1 text-[10px] text-slate-400">{change.performedBy} · {change.source}</div>
                      {canEdit && assetRestoreEnabled && change.source !== 'baseline' && (
                        <div className="mt-2">
                          {restoreChangeId === change.id ? (
                            <div className="space-y-2 rounded-md border border-amber-200 bg-amber-50 p-2">
                              <textarea
                                value={restoreReason}
                                onChange={event => setRestoreReason(event.target.value)}
                                placeholder={t('detail.restore.reasonPlaceholder')}
                                className="w-full rounded border border-amber-200 bg-white px-2 py-1.5 text-[11px] outline-none focus:ring-1 focus:ring-amber-400"
                                rows={2}
                              />
                              {restoreError && <div className="text-[11px] text-red-600">{restoreError}</div>}
                              <div className="flex justify-end gap-1.5">
                                <button
                                  onClick={() => {
                                    setRestoreChangeId(null);
                                    setRestoreReason('');
                                    setRestoreError('');
                                  }}
                                  className="rounded px-2 py-1 text-[11px] font-semibold text-slate-600 hover:bg-white"
                                >
                                  {t('common.cancel')}
                                </button>
                                <button
                                  onClick={restoreChange}
                                  disabled={restoring}
                                  className="rounded bg-amber-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-500 disabled:opacity-50"
                                >
                                  {t('detail.restore.confirm')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <button
                              onClick={() => {
                                setRestoreChangeId(change.id);
                                setRestoreReason('');
                                setRestoreError('');
                              }}
                              className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-1 text-[11px] font-semibold text-amber-700 hover:bg-amber-200"
                            >
                              <RotateCcw className="h-3 w-3" /> {t('detail.restore.action')}
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
        </div>

        <div className="shrink-0 px-5 pt-3 pb-5 border-t border-slate-100 bg-white flex flex-wrap justify-end gap-2">
          {ticketLock && (
            <button
              type="button"
              disabled
              title={t('ticket.deviceLockedNotice').replace('{code}', ticketLock.ticketCode).replace('{task}', ticketLock.taskTitle)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-amber-100 px-4 py-2 text-xs font-bold text-amber-800"
            >
              <LockKeyhole className="h-3.5 w-3.5" /> {t('ticket.deviceLockedAction')}
            </button>
          )}
          {!ticketLock && onEdit && canEdit && (
            <button onClick={onEdit} className="px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-xs font-bold">
              {t('common.edit')}
            </button>
          )}
          {!ticketLock && !canEdit && (
            <span className="text-[11px] text-slate-400 italic self-center">{t('common.viewOnly')}</span>
          )}
        </div>
      </div>
    </div>
  );
};