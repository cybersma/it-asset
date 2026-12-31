import React, { useState } from 'react';
import { MapPin, Pencil, Trash2 } from 'lucide-react';
import { Company, Site } from '../../../types';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { useLanguage } from '../../../providers/LanguageProvider';

interface Props {
  companies: Company[];
  sites: Site[];
  canManage: boolean;
  onSave: (data: Partial<Site>, id?: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const SiteSettings: React.FC<Props> = ({ companies, sites, canManage, onSave, onDelete }) => {
  const { t } = useLanguage();
  const [form, setForm] = useState<Partial<Site>>({ status: 'ACTIVE' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Site | null>(null);
  const [error, setError] = useState('');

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

  return <section className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 space-y-3">
    {error && <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">{error}</div>}
    <div className="flex items-center justify-between"><h3 className="text-sm font-bold flex items-center gap-2"><MapPin className="w-4 h-4 text-blue-600" /> {t('organization.site')}</h3></div>
    {canManage && <div className="grid grid-cols-1 md:grid-cols-5 gap-2">
      <select value={form.companyId || ''} onChange={e => setForm({ ...form, companyId: e.target.value })} className="p-2 border rounded-lg text-xs"><option value="">{t('organization.selectCompany')}</option>{companies.map(company => <option key={company.id} value={company.id}>{company.code}</option>)}</select>
      <input placeholder={t('organization.siteCode')} value={form.code || ''} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} className="p-2 border rounded-lg text-xs" />
      <input placeholder={t('organization.siteName')} value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })} className="p-2 border rounded-lg text-xs" />
      <input placeholder={t('organization.address')} value={form.address || ''} onChange={e => setForm({ ...form, address: e.target.value })} className="p-2 border rounded-lg text-xs" />
      <div className="flex gap-2">
        <button onClick={submit} className="flex-1 bg-emerald-600 text-white rounded-lg text-xs font-bold">{editingId ? t('organization.update') : t('organization.save')}</button>
        {editingId && <button type="button" title={t('organization.delete')} onClick={() => setDeleteTarget(sites.find(item => item.id === editingId) || null)} className="px-3 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"><Trash2 className="w-3.5 h-3.5" /></button>}
        {editingId && <button type="button" onClick={reset} className="px-3 rounded-lg border text-slate-600 hover:bg-slate-50">{t('common.cancel')}</button>}
      </div>
    </div>}
    <div className="divide-y border rounded-lg">{sites.map(item => <div key={item.id} className="p-3 flex items-center justify-between text-xs"><div><strong>{item.code}</strong> <span className="ml-2">{item.name}</span><span className="ml-2 text-slate-400">{companies.find(company => company.id === item.companyId)?.code || ''}</span></div>{canManage && <button title={t('organization.edit')} onClick={() => { setEditingId(item.id); setForm({ ...item }); }} className="p-1.5 text-slate-400 hover:text-blue-600"><Pencil className="w-3.5 h-3.5" /></button>}</div>)}</div>
    <ConfirmModal
      isOpen={!!deleteTarget}
      title={t('organization.confirmDeleteSite')}
      message={deleteTarget ? t('organization.confirmDeleteSiteMessage').replace('{name}', deleteTarget.name).replace('{code}', deleteTarget.code) : undefined}
      onClose={() => setDeleteTarget(null)}
      onConfirm={confirmRemove}
    />
  </section>;
};