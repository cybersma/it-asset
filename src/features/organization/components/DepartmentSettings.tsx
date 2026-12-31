import React, { useState } from 'react';
import { BriefcaseBusiness, Pencil, Trash2 } from 'lucide-react';
import { Company, Department, Site } from '../../../types';
import { ConfirmModal } from '../../../components/ConfirmModal';
import { useLanguage } from '../../../providers/LanguageProvider';
import { useSystemSettings } from '../../../providers/SystemSettingsProvider';

interface Props {
  companies: Company[];
  sites: Site[];
  departments: Department[];
  canManage: boolean;
  onSave: (data: Partial<Department>, id?: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export const DepartmentSettings: React.FC<Props> = ({ companies, sites, departments, canManage, onSave, onDelete }) => {
  const { t } = useLanguage();
  const { defaultFilterCompanyId } = useSystemSettings();
  const [form, setForm] = useState<Partial<Department>>({ status: 'ACTIVE' });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Department | null>(null);
  const [companyFilter, setCompanyFilter] = useState(() => defaultFilterCompanyId || 'ALL');
  const [error, setError] = useState('');
  const visibleDepartments = companyFilter === 'ALL'
    ? departments
    : departments.filter(department => department.companyId === companyFilter);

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
    <div className="flex items-center justify-between"><h3 className="text-sm font-bold flex items-center gap-2"><BriefcaseBusiness className="w-4 h-4 text-blue-600" /> {t('organization.department')}</h3></div>
    {canManage && <div className="grid grid-cols-1 md:grid-cols-6 gap-2">
      <select value={form.companyId || ''} onChange={e => setForm({ ...form, companyId: e.target.value, siteId: '' })} className="p-2 border rounded-lg text-xs"><option value="">{t('organization.selectCompany')}</option>{companies.map(company => <option key={company.id} value={company.id}>{company.code}</option>)}</select>
      <select value={form.siteId || ''} onChange={e => setForm({ ...form, siteId: e.target.value })} className="p-2 border rounded-lg text-xs"><option value="">{t('organization.noSite')}</option>{sites.filter(site => site.companyId === form.companyId).map(site => <option key={site.id} value={site.id}>{site.code}</option>)}</select>
      <input placeholder={t('organization.departmentCode')} value={form.code || ''} onChange={e => setForm({ ...form, code: e.target.value.toUpperCase() })} className="p-2 border rounded-lg text-xs" />
      <input placeholder={t('organization.departmentName')} value={form.name || ''} onChange={e => setForm({ ...form, name: e.target.value })} className="p-2 border rounded-lg text-xs md:col-span-2" />
      <div className="flex gap-2">
        <button onClick={submit} className="flex-1 bg-emerald-600 text-white rounded-lg text-xs font-bold">{editingId ? t('organization.update') : t('organization.save')}</button>
        {editingId && <button type="button" title={t('organization.delete')} onClick={() => setDeleteTarget(departments.find(item => item.id === editingId) || null)} className="px-3 rounded-lg border border-rose-200 text-rose-600 hover:bg-rose-50"><Trash2 className="w-3.5 h-3.5" /></button>}
        {editingId && <button type="button" onClick={reset} className="px-3 rounded-lg border text-slate-600 hover:bg-slate-50">{t('common.cancel')}</button>}
      </div>
    </div>}
    <div className="flex items-center justify-between gap-2"><h4 className="text-xs font-bold text-slate-600">{t('organization.departmentList').replace('{count}', visibleDepartments.length.toLocaleString())}</h4><select value={companyFilter} onChange={event => setCompanyFilter(event.target.value)} className="p-2 border rounded-lg text-xs"><option value="ALL">{t('organization.allCompanies')}</option>{companies.map(company => <option key={company.id} value={company.id}>{company.code}</option>)}</select></div>
    <div className="divide-y border rounded-lg">{visibleDepartments.map(item => <div key={item.id} className="p-3 flex items-center justify-between text-xs"><div><strong>{item.code}</strong> <span className="ml-2">{item.name}</span><span className="ml-2 text-slate-400">{companies.find(company => company.id === item.companyId)?.code || ''}</span></div>{canManage && <button title={t('organization.edit')} onClick={() => { setEditingId(item.id); setForm({ ...item }); }} className="p-1.5 text-slate-400 hover:text-blue-600"><Pencil className="w-3.5 h-3.5" /></button>}</div>)}{!visibleDepartments.length && <div className="p-6 text-center text-xs text-slate-400">{t('organization.noDepartments')}</div>}</div>
    <ConfirmModal
      isOpen={!!deleteTarget}
      title={t('organization.confirmDelete')}
      message={deleteTarget ? t('organization.confirmDeleteMessage').replace('{name}', deleteTarget.name).replace('{code}', deleteTarget.code) : undefined}
      onClose={() => setDeleteTarget(null)}
      onConfirm={confirmRemove}
    />
  </section>;
};