import React, { useState } from 'react';
import { Building2, Check, Pencil, Star, Trash2 } from 'lucide-react';
import { Company } from '../../../types';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { useLanguage } from '../../../providers/LanguageProvider';

interface Props {
  companies: Company[];
  canManage: boolean;
  defaultCompanyId: string;
  onSaveDefaultCompany: (companyId: string) => Promise<void>;
  onSave: (data: Partial<Company>, id?: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const CompanySettings: React.FC<Props> = ({ companies, canManage, defaultCompanyId, onSaveDefaultCompany, onSave, onDelete }) => {
  const { t } = useLanguage();
  const [form, setForm] = useState<Partial<Company>>({ status: 'ACTIVE' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Company | null>(null);
  const [error, setError] = useState('');
  const [savingDefaultId, setSavingDefaultId] = useState('');

  const reset = () => {
    setEditingId(null);
    setForm({ status: 'ACTIVE' });
  };

  const submit = async () => {
    try {
      setError('');
      await onSave(form, editingId || undefined);
      reset();
    } catch (e: any) {
      setError(e.message || t('organization.error.save'));
    }
  };

  const confirmRemove = async () => {
    if (!deleteTarget) return;
    try {
      setError('');
      await onDelete(deleteTarget.id);
      setDeleteTarget(null);
      if (editingId === deleteTarget.id) reset();
    } catch (e: any) {
      setError(e.message || t('organization.error.delete'));
    }
  };

  const setDefaultCompany = async (companyId: string) => {
    try {
      setError('');
      setSavingDefaultId(companyId);
      await onSaveDefaultCompany(companyId);
    } catch (e: any) {
      setError(e.message || t('organization.error.save'));
    } finally {
      setSavingDefaultId('');
    }
  };

  return <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
    {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>}
    <div className="flex items-center justify-between"><h3 className="text-sm font-bold flex items-center gap-2"><Building2 className="w-4 h-4 text-blue-600" /> {t('organization.company')}</h3></div>
    {canManage && <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
      <input placeholder={t('organization.companyCode')} value={form.code || ''} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} className="p-2 border rounded-lg text-xs" />
      <input placeholder={t('organization.fullName')} value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })} className="p-2 border rounded-lg text-xs" />
      <input placeholder={t('organization.displayName')} value={form.shortName || ''} onChange={e => setForm({ ...form, shortName: e.target.value })} className="p-2 border rounded-lg text-xs" />
      <input placeholder="Email domain" value={form.emailDomain || ''} onChange={e => setForm({ ...form, emailDomain: e.target.value })} className="p-2 border rounded-lg text-xs" />
      <select aria-label={t('organization.status')} value={form.status || 'ACTIVE'} onChange={e => setForm({ ...form, status: e.target.value as Company['status'] })} className="p-2 border rounded-lg text-xs">
        <option value="ACTIVE">{t('organization.statusActive')}</option>
        <option value="INACTIVE">{t('organization.statusInactive')}</option>
      </select>
      <div className="flex gap-2">
        <button onClick={submit} className="flex-1 bg-emerald-600 text-white rounded-lg text-xs font-bold">{editingId ? t('organization.update') : t('organization.save')}</button>
        {editingId && <button type="button" title={t('organization.delete')} onClick={() => setDeleteTarget(companies.find(item => item.id === editingId) || null)} className="px-3 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"><Trash2 className="w-3.5 h-3.5" /></button>}
        {editingId && <button type="button" onClick={reset} className="px-3 rounded-lg border text-slate-600 hover:bg-slate-50">{t('common.cancel')}</button>}
      </div>
    </div>}
    <div className="divide-y border rounded-lg">{companies.map(item => <div key={item.id} className="p-3 flex items-center justify-between gap-3 text-xs"><div><strong>{item.code}</strong> <span className="ml-2">{item.name}</span><span className="ml-2 text-slate-400">@{item.emailDomain}</span>{item.status === 'INACTIVE' && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-slate-500">{t('organization.statusInactive')}</span>}</div><div className="flex items-center gap-1">{canManage && <button type="button" disabled={!!savingDefaultId || defaultCompanyId === item.id} onClick={() => setDefaultCompany(item.id)} title={defaultCompanyId === item.id ? t('organization.defaultCompany') : t('organization.setDefaultCompany')} className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 ${defaultCompanyId === item.id ? 'bg-blue-50 text-blue-700' : 'text-slate-400 hover:bg-slate-50 hover:text-blue-600'} disabled:cursor-default`}>{defaultCompanyId === item.id ? <Check className="w-3.5 h-3.5" /> : <Star className="w-3.5 h-3.5" />}{defaultCompanyId === item.id ? t('organization.defaultCompany') : t('organization.setDefaultCompany')}</button>}{canManage && <button title={t('organization.edit')} onClick={() => { setEditingId(item.id); setForm({ ...item }); }} className="p-1.5 text-slate-400 hover:text-blue-600"><Pencil className="w-3.5 h-3.5" /></button>}</div></div>)}</div>
    <ConfirmModal
      isOpen={!!deleteTarget}
      title={t('organization.confirmDeleteCompany')}
      message={deleteTarget ? t('organization.confirmDeleteCompanyMessage').replace('{name}', deleteTarget.name).replace('{code}', deleteTarget.code) : undefined}
      onClose={() => setDeleteTarget(null)}
      onConfirm={confirmRemove}
    />
  </section>;
};