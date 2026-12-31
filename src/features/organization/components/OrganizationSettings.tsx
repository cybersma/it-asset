import React, { useState } from 'react';
import { BriefcaseBusiness, Building2, MapPin } from 'lucide-react';
import { Company, Department, Site } from '../../../types';
import { CompanySettings } from './CompanySettings';
import { SiteSettings } from './SiteSettings';
import { DepartmentSettings } from './DepartmentSettings';
import { useLanguage } from '../../../providers/LanguageProvider';

interface Props {
  companies: Company[];
  sites: Site[];
  departments: Department[];
  canManage: boolean;
  defaultCompanyId: string;
  onSaveDefaultCompany: (companyId: string) => Promise<void>;
  onSaveCompany: (data: Partial<Company>, id?: string) => Promise<void>;
  onDeleteCompany: (id: string) => Promise<void>;
  onSaveSite: (data: Partial<Site>, id?: string) => Promise<void>;
  onDeleteSite: (id: string) => Promise<void>;
  onSaveDepartment: (data: Partial<Department>, id?: string) => Promise<void>;
  onDeleteDepartment: (id: string) => Promise<void>;
}

export const OrganizationSettings: React.FC<Props> = ({
  companies, sites, departments, canManage, defaultCompanyId, onSaveDefaultCompany, onSaveCompany, onDeleteCompany, onSaveSite, onDeleteSite, onSaveDepartment, onDeleteDepartment
}) => {
  const { t } = useLanguage();
  const [section, setSection] = useState<'company' | 'site' | 'department'>('company');
  const sections = [
    { id: 'company' as const, label: t('organization.company'), count: companies.length, icon: Building2 },
    { id: 'site' as const, label: t('organization.site'), count: sites.length, icon: MapPin },
    { id: 'department' as const, label: t('organization.department'), count: departments.length, icon: BriefcaseBusiness }
  ];

  return <div className="space-y-3">
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 p-1 bg-slate-100 rounded-xl">
      {sections.map(item => {
        const Icon = item.icon;
        const active = section === item.id;
        return <button
          key={item.id}
          onClick={() => setSection(item.id)}
          className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg text-xs font-bold transition-colors ${active ? 'bg-white text-blue-700 shadow-sm' : 'text-slate-500 hover:bg-white/70 hover:text-slate-700'}`}
        >
          <span className="inline-flex items-center gap-2"><Icon className="w-4 h-4" />{item.label}</span>
          <span className="text-[10px] font-mono opacity-70">{item.count}</span>
        </button>;
      })}
    </div>
    {section === 'company' && <CompanySettings companies={companies} canManage={canManage} defaultCompanyId={defaultCompanyId} onSaveDefaultCompany={onSaveDefaultCompany} onSave={onSaveCompany} onDelete={onDeleteCompany} />}
    {section === 'site' && <SiteSettings companies={companies} sites={sites} canManage={canManage} onSave={onSaveSite} onDelete={onDeleteSite} />}
    {section === 'department' && <DepartmentSettings companies={companies} sites={sites} departments={departments} canManage={canManage} onSave={onSaveDepartment} onDelete={onDeleteDepartment} />}
  </div>;
};
