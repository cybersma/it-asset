import React, { useState, useEffect } from 'react';
import { X, Sparkles, UserPlus, UserMinus, Search, Laptop, Monitor, HardDrive, PhoneCall, Mail, User, CheckCircle2, Calendar, Clock, Loader2, Bot, Building2, AlertTriangle } from 'lucide-react';
import { api } from '../../../lib/api';
import { Company, Department, MailingList } from '../../../types';
import { AdminAssigneeSelect } from './AdminAssigneeSelect';
import { useLanguage } from '../../../providers/LanguageProvider';
import { getOnboardingScheduledAt, toDateInputValue } from '../../../lib/date-utils';
import { filterTicketDevicesByCompany } from '../device-company';

interface Props {
  onClose: () => void;
  onCreate: (data: any) => void;
  companies: Company[];
  departments: Department[];
  /** Tên người tạo mặc định (suy ra từ tài khoản đăng nhập / vai trò hiện tại). */
  defaultCreatedBy?: string;
}

// Sinh username/email phía client để preview (khớp logic backend)
function removeDiacritics(str: string): string {
  return str.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
}
// Tách tên "Họ, Tên" (comma) → { lastName, givenNames[] }
function splitCommaName(fullName: string): { lastName: string; givenNames: string[] } | null {
  if (!fullName.includes(',')) return null;
  const [last, ...rest] = fullName.split(',').map(s => s.trim()).filter(Boolean);
  if (!last) return null;
  const givenNames = rest.join(' ').split(/[\s-]+/).filter(Boolean);
  return { lastName: last, givenNames };
}
// Sinh username theo quy tắc công ty (khớp backend name-utils.ts)
function genUsername(fullName: string): string {
  const clean = removeDiacritics(fullName.trim()).toLowerCase();
  // Format "Họ, Tên" (comma) — tiếng Anh / nước ngoài
  const comma = splitCommaName(clean);
  if (comma) {
    const initials = comma.givenNames.map(g => g[0] || '').join('');
    return (initials + comma.lastName).toLowerCase();
  }
  const parts = clean.split(/[\s-]+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || '';
  // Không comma — tiếng Việt: tên cuối + chữ cái đầu mọi tên trước (theo thứứ)
  const lastName = parts[parts.length - 1];
  const initials = parts.slice(0, -1).map(p => p[0] || '').join('');
  return (lastName + initials).toLowerCase();
}

function normalizeDepartment(value: string, departments: string[]): string {
  const normalized = value.trim().toLowerCase().replace(/\s+/g, ' ');
  if (!normalized) return '';
  return departments.find(department => {
    const option = department.toLowerCase().replace(/\s+/g, ' ');
    return option === normalized || option.startsWith(`${normalized} (`) || option.includes(normalized);
  }) || '';
}

export const AgentTicketModal: React.FC<Props> = ({ onClose, onCreate, defaultCreatedBy = '', companies, departments }) => {
  const { t, language } = useLanguage();
  const [template, setTemplate] = useState<'ONBOARDING' | 'RESIGN' | 'MAILING' | 'GENERAL' | 'AUTO'>('AUTO');
  const [rawText, setRawText] = useState('');
  const [fullName, setFullName] = useState('');
  const [ticketTitle, setTicketTitle] = useState('');
  const [ticketDescription, setTicketDescription] = useState('');
  const [ticketCategory, setTicketCategory] = useState('OTHER');
  const [companyCode, setCompanyCode] = useState(companies[0]?.code || '');
  const [emailDomain, setEmailDomain] = useState(companies[0]?.emailDomain || '');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [mailingOperation, setMailingOperation] = useState<'ADD' | 'REMOVE'>('ADD');
  const [mailingLists, setMailingLists] = useState<MailingList[]>([]);
  const [selectedMailingAddresses, setSelectedMailingAddresses] = useState<string[]>([]);
  const [mailingListSearch, setMailingListSearch] = useState('');
  const [mailingEmailsText, setMailingEmailsText] = useState('');
  const [mailingLoadError, setMailingLoadError] = useState('');
  const [startDate, setStartDate] = useState('');
  const [lastWorkingDate, setLastWorkingDate] = useState('');
  const [automationScheduledAt, setAutomationScheduledAt] = useState('');
  const [automationDelayDays, setAutomationDelayDays] = useState('7');
  const [dueDate, setDueDate] = useState('');
  const [assignedTo, setAssignedTo] = useState('');
  const [createdBy, setCreatedBy] = useState(defaultCreatedBy);
  const [priority, setPriority] = useState('MEDIUM');
  const [department, setDepartment] = useState('');
  const [nationality, setNationality] = useState<'' | 'VN' | 'KR' | 'IN'>('');
  const [jobTitle, setJobTitle] = useState('');
  const [phone, setPhone] = useState('');

  // Onboarding: thiết bị
  const [computerType, setComputerType] = useState<'laptop' | 'pc'>('pc');
  const [assets, setAssets] = useState<{ laptops: any[]; pcs: any[]; monitors: any[]; deskPhones: any[] }>({ laptops: [], pcs: [], monitors: [], deskPhones: [] });
  const [computerAssetId, setComputerAssetId] = useState('');
  const [monitorAssetId, setMonitorAssetId] = useState('');
  const [deskPhoneAssetId, setDeskPhoneAssetId] = useState('');
  const [computerSearch, setComputerSearch] = useState('');
  const [monitorSearch, setMonitorSearch] = useState('');
  const [deskPhoneSearch, setDeskPhoneSearch] = useState('');
  const [showComputerList, setShowComputerList] = useState(false);
  const [showMonitorList, setShowMonitorList] = useState(false);
  const [showDeskPhoneList, setShowDeskPhoneList] = useState(false);
  const [assetLoadError, setAssetLoadError] = useState('');

  // Resign: tìm nhân viên
  const [employeeSearch, setEmployeeSearch] = useState('');
  const [employeeResults, setEmployeeResults] = useState<any[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null);
  const [showEmployeeList, setShowEmployeeList] = useState(false);

  const [loading, setLoading] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Natural language input (Agent tự phân tích)
  const [nlText, setNlText] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeError, setAnalyzeError] = useState('');
  const [analysisStatus, setAnalysisStatus] = useState<'READY' | 'NOT_TICKET' | 'INSUFFICIENT' | null>(null);
  const [domainCheck, setDomainCheck] = useState<any>(null);
  const [emailCheck, setEmailCheck] = useState<any>(null);
  const [identityNotice, setIdentityNotice] = useState('');
  const [identityWarning, setIdentityWarning] = useState('');

  // Preview email/username
  const previewUsername = genUsername(fullName);
  const previewEmail = fullName ? `${previewUsername}@${emailDomain.replace(/^@/, '')}` : '';
  const formatDate = (date: Date) => date.toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US', { timeZone: 'Asia/Ho_Chi_Minh' });

  const toDateTimeLocal = (value: string) => {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toISOString().slice(0, 16);
  };

  // Công ty hiện chọn → danh sách bộ phận + domain email
  const currentCompany = companies.find(company => company.code === companyCode);
  const companyDepartments = departments
    .filter(department => department.companyId === currentCompany?.id)
    .map(department => department.name);

  // Đổi công ty → tự động đổi domain email
  const handleCompanyChange = (code: string) => {
    setCompanyCode(code);
    const company = companies.find(item => item.code === code);
    if (company) setEmailDomain(company.emailDomain);
    if (!company || ![...assets.laptops, ...assets.pcs].some(asset =>
      asset.id === computerAssetId && asset.companyId === company.id
    )) {
      setComputerAssetId('');
      setComputerSearch('');
    }
    if (!company || !assets.monitors.some(asset =>
      asset.id === monitorAssetId && asset.companyId === company.id
    )) {
      setMonitorAssetId('');
      setMonitorSearch('');
    }
    if (!company || assets.deskPhones.find(asset => asset.id === deskPhoneAssetId)?.companyId !== company.id) {
      setDeskPhoneAssetId('');
      setDeskPhoneSearch('');
      setPhone('');
    }
  };

  // Agent phân tích yêu cầu tự nhiên → điền vào các ô thông tin
  const handleAnalyze = async () => {
    if (!nlText.trim()) return;
    if (template === 'RESIGN' && !selectedEmployee) {
      setAnalyzeError(t('agent.selectEmployeeFirst'));
      return;
    }
    setAnalyzing(true);
    setAnalyzeError('');
    setDomainCheck(null);
    setEmailCheck(null);
    setIdentityNotice('');
    setIdentityWarning('');
    setNationality('');
    try {
      const analysisText = template === 'RESIGN' && selectedEmployee
        ? `${nlText}\nNhân viên đã chọn trong hệ thống: ${selectedEmployee.fullName} (mã ${selectedEmployee.employeeId}). Không được đổi sang nhân viên khác.`
        : nlText;
      const result = await api.analyzeTicketRequest(analysisText, language);
      setAnalysisStatus(result.status || 'INSUFFICIENT');
      if (result.status === 'NOT_TICKET' || result.status === 'INSUFFICIENT') {
        setAnalyzeError(result.message || (result.status === 'NOT_TICKET' ? t('agent.ticketsOnly') : t('agent.insufficientInfo')));
        return;
      }
      if (result.error) {
        if (template === 'MAILING') setAnalysisStatus(null);
        setAnalyzeError(result.error);
        return;
      }
      setDomainCheck(result.domainCheck || null);
      setEmailCheck(result.emailCheck || null);
      setIdentityNotice(result.identityNotice || '');
      setIdentityWarning(result.identityWarning || '');
      // Kiểm tra email/username trùng — báo lỗi ngay khi Agent phân tích
      if (result.duplicateError) {
        setAnalyzeError(result.duplicateError);
        return;
      }
      if (result.employeeNotFoundError) {
        setAnalyzeError(result.employeeNotFoundError);
        setSelectedEmployee(null);
        return;
      }
      // Điền template — Agent tự chọn (Nhân viên mới / nghỉ) theo ngữ cảng
      if (result.template === 'ONBOARDING' || result.template === 'RESIGN' || result.template === 'MAILING') {
        setTemplate(result.template);
      } else if (result.status === 'READY') {
        setTemplate('GENERAL');
      }
      if (result.title) setTicketTitle(result.title);
      if (result.description) setTicketDescription(result.description);
      if (result.category) setTicketCategory(result.category);
      if (result.dueDate) setDueDate(toDateTimeLocal(result.dueDate));
      // Điền công ty (nếu Agent phát hiện)
      const detectedCompany = result.companyCode
        ? companies.find(company => company.code === result.companyCode)
        : currentCompany;
      if (result.companyCode) {
        if (detectedCompany) {
          setCompanyCode(detectedCompany.code);
          setEmailDomain(detectedCompany.emailDomain);
        }
      }
      // Điền các trường
      if (result.fullName) setFullName(result.fullName);
      if (result.emailDomain) setEmailDomain(result.emailDomain.replace(/^@/, ''));
      if (result.startDate) setStartDate(toDateInputValue(result.startDate));
      if (result.lastWorkingDate) setLastWorkingDate(toDateTimeLocal(result.lastWorkingDate));
      if (result.department) {
        const detectedDepartments = departments
          .filter(department => department.companyId === detectedCompany?.id)
          .map(department => department.name);
        const matchedDepartment = normalizeDepartment(result.department, detectedDepartments);
        setDepartment(matchedDepartment || result.department);
      }
      if (result.nationality === 'VN' || result.nationality === 'KR' || result.nationality === 'IN') setNationality(result.nationality);
      if (result.jobTitle) setJobTitle(result.jobTitle);
      if (result.phone) setPhone(result.phone);
      if (result.username) setUsername(result.username);
      if (result.email) setEmail(result.email);
      if (result.mailingOperation === 'ADD' || result.mailingOperation === 'REMOVE') setMailingOperation(result.mailingOperation);
      if (Array.isArray(result.mailing)) {
        const detectedMailing = result.mailing
          .map((address: string) => mailingLists.find(list => list.emailAddress.toLowerCase() === String(address).toLowerCase())?.emailAddress)
          .filter((address: string | undefined): address is string => Boolean(address));
        setSelectedMailingAddresses(detectedMailing);
      }
      if (Array.isArray(result.mailingEmails)) setMailingEmailsText(result.mailingEmails.join('\n'));
      if (result.computerType === 'laptop' || result.computerType === 'pc') setComputerType(result.computerType);
      if (result.priority) setPriority(result.priority);
      if (result.createdBy) setCreatedBy(result.createdBy);
      if (result.employeeId) {
        // Tìm nhân viên theo mã để điền relatedUserId + thông tin thật từ bảng
        const emps = await api.searchAgentEmployees(result.employeeId);
        if (emps.length > 0) {
          const emp = emps[0];
          setSelectedEmployee(emp);
          setEmployeeSearch(`${emp.fullName} (${emp.employeeId})`);
          // Điền thông tin thật từ bảng dữ li
          if (emp.department) setDepartment(normalizeDepartment(emp.department, companyDepartments) || emp.department);
          if (emp.jobTitle) setJobTitle(emp.jobTitle);
          if (emp.phone) setPhone(emp.phone);
          if (emp.email) setEmailDomain(emp.email.split('@')[1] || emailDomain);
        } else {
          setSelectedEmployee(null);
          setAnalyzeError(t('agent.employeeIdNotFound').replace('{id}', result.employeeId));
        }
      } else if (result.template === 'RESIGN' && result.fullName) {
        // RESIGN không có mã nhân viên → tra cứu theo tên
        const emps = await api.searchAgentEmployees(result.fullName);
        if (emps.length > 0) {
          const emp = emps[0];
          setSelectedEmployee(emp);
          setEmployeeSearch(`${emp.fullName} (${emp.employeeId})`);
          if (emp.department) setDepartment(normalizeDepartment(emp.department, companyDepartments) || emp.department);
          if (emp.jobTitle) setJobTitle(emp.jobTitle);
          if (emp.phone) setPhone(emp.phone);
          if (emp.email) setEmailDomain(emp.email.split('@')[1] || emailDomain);
        } else {
          setSelectedEmployee(null);
          setAnalyzeError(t('agent.employeeNotFound').replace('{name}', result.fullName));
        }
      }
    } catch (e: any) {
      if (template === 'MAILING') setAnalysisStatus(null);
      setAnalyzeError(e.message || t('agent.analysisError'));
    } finally {
      setAnalyzing(false);
    }
  };

  useEffect(() => {
    if (template === 'ONBOARDING') {
      setAssetLoadError('');
      api.getAgentAssets()
        .then(setAssets)
        .catch(error => setAssetLoadError(error instanceof Error ? error.message : t('agent.assetLoadError')));
    }
  }, [template, t]);

  useEffect(() => {
    api.getMailingLists()
      .then(setMailingLists)
      .catch(error => setMailingLoadError(error instanceof Error ? error.message : t('agent.mailingListsLoadError')));
  }, [t]);

  useEffect(() => {
    const companyId = currentCompany?.id;
    if (!companyId || ![...assets.laptops, ...assets.pcs].some(asset =>
      asset.id === computerAssetId && asset.companyId === companyId
    )) {
      if (computerAssetId) {
        setComputerAssetId('');
        setComputerSearch('');
      }
    }
    if (!companyId || !assets.monitors.some(asset =>
      asset.id === monitorAssetId && asset.companyId === companyId
    )) {
      if (monitorAssetId) {
        setMonitorAssetId('');
        setMonitorSearch('');
      }
    }
    if (!companyId || !assets.deskPhones.some(asset =>
      asset.id === deskPhoneAssetId && asset.companyId === companyId
    )) {
      if (deskPhoneAssetId) {
        setDeskPhoneAssetId('');
        setDeskPhoneSearch('');
        setPhone('');
      }
    }
  }, [currentCompany?.id, assets, computerAssetId, monitorAssetId, deskPhoneAssetId]);

  const computerList = computerType === 'laptop' ? assets.laptops : assets.pcs;
  const companyComputers = filterTicketDevicesByCompany(computerList, currentCompany?.id || '');
  const companyMonitors = filterTicketDevicesByCompany(assets.monitors, currentCompany?.id || '');
  const companyDeskPhones = filterTicketDevicesByCompany(assets.deskPhones, currentCompany?.id || '');
  const filteredComputers = companyComputers
    .filter(a => !computerSearch || a.code.toLowerCase().includes(computerSearch.toLowerCase()));
  const filteredMonitors = companyMonitors
    .filter(a => !monitorSearch || a.code.toLowerCase().includes(monitorSearch.toLowerCase()));
  const filteredDeskPhones = companyDeskPhones
    .filter(asset => !deskPhoneSearch || `${asset.code} ${asset.extension || ''} ${asset.extension ? `${asset.extension} - ${asset.code}` : ''}`.toLowerCase().includes(deskPhoneSearch.toLowerCase()));
  const selectedDeskPhone = companyDeskPhones.find(asset => asset.id === deskPhoneAssetId);
  const visibleMailingLists = mailingLists.filter(list => {
    if (selectedMailingAddresses.includes(list.emailAddress)) return true;
    const search = mailingListSearch.trim().toLowerCase();
    if (!search) return false;
    return [list.name, list.emailAddress, list.departmentName || '']
      .some(value => value.toLowerCase().includes(search));
  });

  const handleEmployeeSearch = async (kw: string) => {
    setEmployeeSearch(kw);
    if (kw.trim().length >= 2) {
      const results = await api.searchAgentEmployees(kw);
      setEmployeeResults(results);
      setShowEmployeeList(true);
    } else {
      setEmployeeResults([]);
      setShowEmployeeList(false);
    }
  };

  const handleEmployeeSelect = (employee: any) => {
    setSelectedEmployee(employee);
    setFullName(employee.fullName || '');
    setEmployeeSearch(`${employee.fullName} (${employee.employeeId})`);
    const employeeCompany = companies.find(company => company.id === employee.companyId);
    if (employeeCompany) {
      handleCompanyChange(employeeCompany.code);
    }
    const employeeDepartments = employeeCompany
      ? departments.filter(item => item.companyId === employeeCompany.id).map(item => item.name)
      : companyDepartments;
    setDepartment(normalizeDepartment(employee.department || '', employeeDepartments) || employee.department || '');
    setJobTitle(employee.jobTitle || '');
    setPhone(employee.phone || '');
    if (employee.email) setEmailDomain(employee.email.split('@')[1] || emailDomain);
    setShowEmployeeList(false);
    setAnalyzeError('');
    setSubmitError('');
  };

  const handleSubmit = async () => {
    if (template === 'GENERAL' && !ticketDescription.trim()) {
      setSubmitError(t('agent.enterIssueDescription'));
      return;
    }
    if ((template === 'ONBOARDING' || template === 'RESIGN' || template === 'AUTO') && !fullName.trim()) return;
    if (template !== 'GENERAL' && analysisStatus && analysisStatus !== 'READY') {
      setSubmitError(analyzeError || t('agent.reanalyzeRequired'));
      return;
    }
    const resolvedTemplate = template === 'AUTO' ? 'ONBOARDING' : template;
    if (resolvedTemplate === 'ONBOARDING' && !nationality) {
      setSubmitError(t('agent.selectNationalityFirst'));
      return;
    }
    setLoading(true);
    setSubmitError('');
    if (template === 'GENERAL') {
      try {
        await onCreate({
          template: 'GENERAL',
          title: ticketTitle.trim() || ticketDescription.trim().slice(0, 100),
          description: ticketDescription.trim(),
          category: ticketCategory,
          priority,
          assignedTo: assignedTo || undefined,
          createdBy: createdBy || undefined,
          dueDate: dueDate ? new Date(dueDate).toISOString() : undefined
        });
      } catch (e: any) {
        setSubmitError(e.message || t('agent.createError'));
      }
      return;
    }
    if (template === 'MAILING') {
      const mailingEmails: string[] = Array.from(new Set<string>(
        mailingEmailsText.split(/[\s,;]+/).map(item => item.trim().toLowerCase()).filter(Boolean)
      ));
      if (!selectedMailingAddresses.length) {
        setSubmitError(t('agent.mailingListRequired'));
        setLoading(false);
        return;
      }
      if (!mailingEmails.length || mailingEmails.some(address => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address))) {
        setSubmitError(t('agent.mailingEmailRequired'));
        setLoading(false);
        return;
      }
      try {
        await onCreate({
          template: 'MAILING',
          fullName: '',
          mailing: selectedMailingAddresses,
          mailingEmails,
          mailingOperation,
          priority,
          assignedTo: assignedTo || undefined,
          createdBy: createdBy || undefined,
          dueDate: dueDate ? new Date(dueDate).toISOString() : undefined
        });
      } catch (e: any) {
        setSubmitError(e.message || t('agent.createError'));
      } finally {
        setLoading(false);
      }
      return;
    }
    // AUTO: Agent đã phân tích khi bấm "Agent phân tích" → template đã tự điền.
    // Nếu user không bấm phân tích và chưa chọn mẫu → mặc định ONBOARDING.
    const base = {
      template: resolvedTemplate,
      fullName: fullName.trim(),
      companyCode,
      emailDomain,
      assignedTo: assignedTo || undefined,
      createdBy: createdBy || undefined,
      priority,
      username: username || undefined,
      email: email || undefined,
      department: department || undefined,
      nationality: nationality || undefined,
      jobTitle: jobTitle || undefined,
      phone: phone || undefined
    };
    try {
      if (resolvedTemplate === 'ONBOARDING') {
        await onCreate({
          ...base,
          startDate: startDate || undefined,
          computerType,
          computerAssetId: companyComputers.some(asset => asset.id === computerAssetId) ? computerAssetId : undefined,
          monitorAssetId: companyMonitors.some(asset => asset.id === monitorAssetId) ? monitorAssetId : undefined,
          deskPhoneAssetId: selectedDeskPhone?.id,
          phone: selectedDeskPhone?.extension || undefined
        });
      } else {
        // RESIGN: bắt buộc chọn nhân viên có trong dữ liệu
        if (!selectedEmployee) {
          setSubmitError(t('agent.employeeLookupRequired'));
          setLoading(false);
          return;
        }
        if (!lastWorkingDate) {
          setSubmitError(t('agent.lastWorkingDateRequired'));
          setLoading(false);
          return;
        }
        if (automationDelayDays === 'CUSTOM' && !automationScheduledAt) {
          setSubmitError(t('agent.automationScheduleRequired'));
          setLoading(false);
          return;
        }
        await onCreate({
          ...base,
          lastWorkingDate: lastWorkingDate ? new Date(lastWorkingDate).toISOString() : undefined,
          scheduledAt: automationDelayDays === 'CUSTOM'
            ? (automationScheduledAt ? new Date(automationScheduledAt).toISOString() : undefined)
            : lastWorkingDate
              ? new Date(new Date(lastWorkingDate).getTime() + Number(automationDelayDays) * 24 * 60 * 60 * 1000).toISOString()
              : undefined,
          employeeId: selectedEmployee?.employeeId,
          relatedUserId: selectedEmployee?.id
        });
      }
    } catch (e: any) {
      setSubmitError(e.message || t('agent.createError'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto"
        onClick={e => e.stopPropagation()}
        onMouseDown={e => {
          if (!(e.target as HTMLElement).closest('[data-device-picker], [data-employee-picker]')) {
            setShowComputerList(false);
            setShowMonitorList(false);
            setShowDeskPhoneList(false);
            setShowEmployeeList(false);
          }
        }}
      >
        {/* Header */}
        <div className="p-5 border-b border-slate-100 flex items-center justify-between sticky top-0 z-20 bg-white rounded-t-2xl">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-white"><Sparkles className="w-5 h-5" /></div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">{t('agent.createTitle')}</h2>
              <p className="text-xs text-slate-500">{t('agent.description')}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-5">
          {/* Template selection — 3 mẫu ngâng hàng */}
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
            <button onClick={() => setTemplate('AUTO')} className={`p-4 rounded-xl border-2 text-left transition-all ${template === 'AUTO' ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 hover:border-slate-300'}`}>
              <div className="flex items-center gap-2 text-indigo-600"><Bot className="w-5 h-5" /><span className="font-bold text-sm">Auto</span></div>
              <p className="text-xs text-slate-500 mt-1">{t('agent.autoTemplate')}</p>
            </button>
            <button onClick={() => setTemplate('ONBOARDING')} className={`p-4 rounded-xl border-2 text-left transition-all ${template === 'ONBOARDING' ? 'border-blue-600 bg-blue-50' : 'border-slate-200 hover:border-slate-300'}`}>
              <div className="flex items-center gap-2 text-blue-600"><UserPlus className="w-5 h-5" /><span className="font-bold text-sm">{t('agent.newEmployee')}</span></div>
              <p className="text-xs text-slate-500 mt-1">{t('agent.newEmployeeDescription')}</p>
            </button>
            <button onClick={() => setTemplate('RESIGN')} className={`p-4 rounded-xl border-2 text-left transition-all ${template === 'RESIGN' ? 'border-red-500 bg-red-50' : 'border-slate-200 hover:border-slate-300'}`}>
              <div className="flex items-center gap-2 text-red-500"><UserMinus className="w-5 h-5" /><span className="font-bold text-sm">{t('agent.resigningEmployee')}</span></div>
              <p className="text-xs text-slate-500 mt-1">{t('agent.resigningDescription')}</p>
            </button>
            <button onClick={() => { setTemplate('MAILING'); setAnalysisStatus(null); setAnalyzeError(''); }} className={`p-4 rounded-xl border-2 text-left transition-all ${template === 'MAILING' ? 'border-violet-600 bg-violet-50' : 'border-slate-200 hover:border-slate-300'}`}>
              <div className="flex items-center gap-2 text-violet-600"><Mail className="w-5 h-5" /><span className="font-bold text-sm">{t('agent.mailingTemplate')}</span></div>
              <p className="text-xs text-slate-500 mt-1">{t('agent.mailingTemplateDescription')}</p>
            </button>
            <button onClick={() => { setTemplate('GENERAL'); setAnalysisStatus(null); setAnalyzeError(''); }} className={`p-4 rounded-xl border-2 text-left transition-all ${template === 'GENERAL' ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200 hover:border-slate-300'}`}>
              <div className="flex items-center gap-2 text-emerald-600"><HardDrive className="w-5 h-5" /><span className="font-bold text-sm">{t('agent.generalTicket')}</span></div>
              <p className="text-xs text-slate-500 mt-1">{t('agent.generalDescription')}</p>
            </button>
          </div>

          {template === 'RESIGN' && (
            <div className="bg-red-50 border border-red-100 rounded-xl p-4">
              <label className="text-xs font-bold text-red-700 flex items-center gap-1 mb-2"><User className="w-3.5 h-3.5" /> {t('agent.findEmployee')}</label>
              <div className="relative" data-employee-picker>
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                <input value={employeeSearch} onChange={e => handleEmployeeSearch(e.target.value)} placeholder={t('agent.employeeSearch')} className="w-full pl-9 pr-3 py-2 rounded-lg border border-red-200 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30" />
                {showEmployeeList && (
                  <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                    {employeeResults.length === 0 && <div className="p-3 text-xs text-slate-400">{t('agent.noEmployeeFound')}</div>}
                    {employeeResults.map(u => (
                      <button key={u.id} onClick={() => handleEmployeeSelect(u)} className="w-full text-left px-3 py-2 hover:bg-red-50 flex items-center gap-2">
                        <User className="w-4 h-4 text-slate-400" />
                        <div><div className="text-sm font-semibold text-slate-800">{u.fullName}</div><div className="text-[10px] text-slate-400">{u.employeeId} • {u.department} • {u.email}</div></div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              {selectedEmployee && <p className="text-xs text-red-700 mt-2">{t('agent.selectedEmployeeResign').replace('{name}', selectedEmployee.fullName).replace('{id}', selectedEmployee.employeeId)}</p>}
            </div>
          )}

          {/* Natural language input — Agent tự phân tích */}
          {template !== 'GENERAL' && <div className="bg-gradient-to-br from-indigo-50 to-purple-50 border border-indigo-100 rounded-xl p-4">
            <label className="text-xs font-bold text-indigo-700 flex items-center gap-1 mb-2">
              <Bot className="w-3.5 h-3.5" /> {t('agent.requestDescription')}
              <span className="text-[10px] font-normal text-indigo-400 ml-1">{t('agent.analyzeHint')}</span>
            </label>
            <textarea
              value={nlText}
              onChange={e => { setNlText(e.target.value); setNationality(''); setAnalysisStatus(null); setAnalyzeError(''); setDomainCheck(null); setEmailCheck(null); }}
              rows={3}
              placeholder={t('agent.requestPlaceholder')}
              className="w-full px-3 py-2 rounded-lg border border-indigo-200 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/30 bg-white resize-none"
            />
            <div className="flex items-center justify-between mt-2">
              <button
                onClick={handleAnalyze}
                disabled={analyzing || !nlText.trim()}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-indigo-600 to-purple-600 text-white text-xs font-bold hover:opacity-90 disabled:opacity-50 shadow-sm shadow-indigo-600/20"
              >
                {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} {t('agent.analyze')}
              </button>
            </div>
            {analyzeError && <p className="text-xs text-red-600 mt-2">{analyzeError}</p>}
            {identityNotice && (
              <div className="mt-2 rounded-lg border border-blue-200 bg-blue-50 p-3 text-xs text-blue-800">
                <div className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> {t('agent.identityReason')}
                </div>
                <div className="mt-1">{identityNotice}</div>
              </div>
            )}
            {identityWarning && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <div className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> {t('agent.identityWarning')}
                </div>
                <div className="mt-1">{identityWarning}</div>
              </div>
            )}
            {!identityNotice &&
              domainCheck?.status === 'READY_FOR_PROVISIONING' &&
              emailCheck?.status === 'READY_FOR_PROVISIONING' && (
                <div className="mt-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                  {t('agent.noDuplicateAccounts')}
                </div>
              )}
            {domainCheck?.status === 'REVIEW_REQUIRED' && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <div className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> {domainCheck.message}
                </div>
                {domainCheck.existingAccount?.sAMAccountName && (
                  <div className="mt-1">
                    {t('ticket.accountExistsLabel')}: <span className="font-semibold">{domainCheck.existingAccount.sAMAccountName}</span>
                    {domainCheck.existingAccount.displayName ? ` — ${domainCheck.existingAccount.displayName}` : ''}
                  </div>
                )}
              </div>
            )}
            {emailCheck?.status === 'REVIEW_REQUIRED' && (
              <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
                <div className="font-semibold flex items-center gap-1">
                  <AlertTriangle className="w-3.5 h-3.5" /> {t('agent.mailServerReview')}
                </div>
                <div className="mt-1">{emailCheck.message}</div>
              </div>
            )}
          </div>}

          {/* Full name */}
          {(template === 'ONBOARDING' || template === 'RESIGN' || template === 'AUTO') && <div>
            <label className="text-xs font-semibold text-slate-600">{t('agent.fullName')}</label>
            <input value={fullName} onChange={e => { setFullName(e.target.value); setAnalyzeError(''); }} placeholder={t('agent.fullNamePlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
          </div>}

          {/* Công ty selector — luôn hiển thị */}
          {template !== 'MAILING' && <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center gap-1"><Building2 className="w-3.5 h-3.5" /> {t('agent.company')}</label>
            <select value={companyCode} onChange={e => handleCompanyChange(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
              {companies.map(company => <option key={company.id} value={company.code}>{company.name}</option>)}
            </select>
          </div>}

          {/* Email preview — chỉ hiển thị cho ONBOARDING (Nhân viên mới) */}
          {template === 'ONBOARDING' && fullName && (
            <div className="bg-gradient-to-r from-blue-50 to-purple-50 border border-blue-100 rounded-xl p-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-slate-500">Username</label>
                  <div className="flex items-center gap-2 mt-1"><User className="w-4 h-4 text-blue-500" /><input value={username || previewUsername} onChange={e => { setUsername(e.target.value); setAnalyzeError(''); }} className="w-full px-2 py-1 rounded-lg border border-slate-200 text-sm font-mono" /></div>
                </div>
                <div>
                  <label className="text-xs text-slate-500">Email</label>
                  <div className="flex items-center gap-2 mt-1"><Mail className="w-4 h-4 text-blue-500" /><input value={email || previewEmail} onChange={e => { setEmail(e.target.value); setAnalyzeError(''); }} className="w-full px-2 py-1 rounded-lg border border-slate-200 text-sm font-mono" /></div>
                </div>
              </div>
            </div>
          )}

          {/* Template-specific fields */}
          {template === 'GENERAL' ? (
            <>
              <div>
                <label className="text-xs font-semibold text-slate-600">{t('agent.ticketTitle')}</label>
                <input value={ticketTitle} onChange={e => setTicketTitle(e.target.value)} placeholder={t('agent.generalTitlePlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">{t('agent.issueDescription')}</label>
                <textarea value={ticketDescription} onChange={e => setTicketDescription(e.target.value)} rows={4} placeholder={t('agent.issueDescriptionPlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-none" />
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">{t('agent.ticketCategory')}</label>
                  <select value={ticketCategory} onChange={e => setTicketCategory(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    {['NETWORK', 'SYSTEM', 'DEVICE', 'SOFTWARE', 'USER', 'OTHER'].map(key => <option key={key} value={key}>{key === 'USER' ? t('agent.accountUser') : t(`ticket.category.${key}`)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">{t('agent.resolutionDue')}</label>
                  <input type="datetime-local" value={dueDate} onChange={e => setDueDate(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600">{t('ticket.priorityLabel')}</label>
                  <select value={priority} onChange={e => setPriority(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(key => <option key={key} value={key}>{t(`ticket.priority.${key}`)}</option>)}
                  </select>
                </div>
              </div>
            </>
          ) : template === 'MAILING' ? (
            <div className="space-y-4">
              <div>
                <label className="text-xs font-semibold text-slate-600">{t('agent.mailingListField')}</label>
                <div className="relative mt-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input
                    value={mailingListSearch}
                    onChange={event => setMailingListSearch(event.target.value)}
                    placeholder={t('agent.mailingListSearchPlaceholder')}
                    className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm"
                  />
                </div>
                <p className="mt-1 text-[10px] text-slate-500">{t('agent.mailingListSearchHint')}</p>
                <div className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                  {visibleMailingLists.map(list => (
                    <label key={list.id} className="flex items-start gap-2 px-3 py-2 text-sm hover:bg-violet-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedMailingAddresses.includes(list.emailAddress)}
                        onChange={event => {
                          setSelectedMailingAddresses(current => event.target.checked
                            ? [...current, list.emailAddress]
                            : current.filter(address => address !== list.emailAddress));
                          setAnalysisStatus(null);
                          setAnalyzeError('');
                        }}
                        className="mt-0.5"
                      />
                      <span><span className="font-medium text-slate-700">{list.name}</span><span className="block text-xs text-slate-500">{list.emailAddress}{list.departmentName ? ` · ${list.departmentName}` : ''}</span></span>
                    </label>
                  ))}
                  {!mailingLists.length && !mailingLoadError && <p className="p-3 text-xs text-slate-500">{t('agent.noMailingLists')}</p>}
                  {mailingLists.length > 0 && !visibleMailingLists.length && <p className="p-3 text-xs text-slate-500">{mailingListSearch.trim() ? t('agent.mailingListNoMatches') : t('agent.mailingListSearchHint')}</p>}
                </div>
                {mailingLoadError && <p className="mt-1 text-xs text-red-600">{mailingLoadError}</p>}
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-slate-600">{t('agent.mailingEmail')}</label>
                  <textarea value={mailingEmailsText} onChange={e => { setMailingEmailsText(e.target.value); setAnalysisStatus(null); setAnalyzeError(''); }} rows={3} placeholder={t('agent.mailingEmailPlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm resize-y" />
                </div>
                <div>
                <label className="text-xs font-semibold text-slate-600">{t('agent.mailingOperation')}</label>
                <select value={mailingOperation} onChange={e => { setMailingOperation(e.target.value as 'ADD' | 'REMOVE'); setAnalysisStatus(null); setAnalyzeError(''); }} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                  <option value="ADD">{t('agent.mailingAdd')}</option>
                  <option value="REMOVE">{t('agent.mailingRemove')}</option>
                </select>
                <p className="text-[10px] text-slate-500 mt-1">{t('agent.mailingMultipleEmailHint')}</p>
                </div>
              </div>
            </div>
          ) : template === 'RESIGN' ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="flex h-4 items-center gap-1 text-xs font-semibold text-slate-600"><Calendar className="w-3.5 h-3.5" /> {t('agent.lastWorkingDay')}</label>
                  <input type="datetime-local" required value={lastWorkingDate} onChange={e => setLastWorkingDate(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  {lastWorkingDate && <p className="text-[10px] text-red-600 mt-1 flex items-center gap-1"><Clock className="w-3 h-3" /> {t('agent.scheduledAfter24Hours')} ({formatDate(new Date(new Date(lastWorkingDate).getTime() + 7*24*3600*1000))})</p>}
                </div>
                <div>
                  <label className="flex h-4 items-center text-xs font-semibold text-slate-600">{t('ticket.priorityLabel')}</label>
                  <select value={priority} onChange={e => setPriority(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(key => <option key={key} value={key}>{t(`ticket.priority.${key}`)}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-semibold text-slate-600 flex items-center gap-1"><Clock className="w-3.5 h-3.5" /> {t('agent.automationDelay')}</label>
                  <select value={automationDelayDays} onChange={e => setAutomationDelayDays(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    {[1, 2, 3, 5, 7, 14, 30].map(days => <option key={days} value={days}>{t('agent.automationDays').replace('{days}', String(days))}</option>)}
                    <option value="CUSTOM">{t('agent.automationCustomDate')}</option>
                  </select>
                  {automationDelayDays === 'CUSTOM' && (
                    <input type="datetime-local" value={automationScheduledAt} onChange={e => setAutomationScheduledAt(e.target.value)} className="mt-2 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  )}
                  <p className="text-[10px] text-slate-500 mt-1">
                    {automationDelayDays === 'CUSTOM'
                      ? automationScheduledAt ? t('agent.automationScheduleCustom') : t('agent.automationScheduleRequired')
                      : lastWorkingDate
                        ? `${t('agent.automationDelayPreview').replace('{days}', automationDelayDays)} (${formatDate(new Date(new Date(lastWorkingDate).getTime() + Number(automationDelayDays) * 24 * 3600 * 1000))})`
                        : t('agent.automationDelayNeedsLastDay')}
                  </p>
                </div>
              </div>

            </>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="flex h-4 items-center gap-1 text-xs font-semibold text-slate-600"><Calendar className="w-3.5 h-3.5" /> {t('agent.startWorkingDay')}</label>
                  <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
                  {startDate && <p className="text-[10px] text-blue-600 mt-1 flex items-center gap-1"><Clock className="w-3 h-3" /> {t('agent.scheduledTwoBusinessDaysBefore')} ({formatDate(getOnboardingScheduledAt(startDate))})</p>}
                </div>
                <div>
                  <label className="flex h-4 items-center text-xs font-semibold text-slate-600">{t('agent.nationality')}</label>
                  <select required value={nationality} onChange={e => { setNationality(e.target.value as '' | 'VN' | 'KR' | 'IN'); setSubmitError(''); }} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    <option value="">{t('agent.selectNationality')}</option>
                    <option value="VN">{t('agent.vietnam')}</option>
                    <option value="KR">{t('agent.korea')}</option>
                    <option value="IN">{t('agent.india')}</option>
                  </select>
                  <p className="text-[10px] text-slate-500 mt-1">{t('agent.nationalityRequired')}</p>
                </div>
                <div>
                  <label className="flex h-4 items-center text-xs font-semibold text-slate-600">{t('ticket.priorityLabel')}</label>
                  <select value={priority} onChange={e => setPriority(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(key => <option key={key} value={key}>{t(`ticket.priority.${key}`)}</option>)}
                  </select>
                </div>
              </div>

              {/* Computer selection */}
              <div>
                <label className="text-xs font-semibold text-slate-600 flex items-center gap-1"><HardDrive className="w-3.5 h-3.5" /> {t('agent.setupComputer')}</label>
                <div className="flex gap-2 mt-1">
                  <select value={computerType} onChange={e => { setComputerType(e.target.value as any); setComputerAssetId(''); }} className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    <option value="laptop">Laptop</option><option value="pc">PC</option>
                  </select>
                  <div className="relative flex-1" data-device-picker>
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input value={computerSearch} onFocus={() => setShowComputerList(true)} onChange={e => setComputerSearch(e.target.value)} placeholder={t('agent.searchComputer')} className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                    {showComputerList && (
                      <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                        {filteredComputers.length === 0 && <div className="p-3 text-xs text-slate-400">{t('agent.noComputerInventory').replace('{type}', computerType === 'laptop' ? 'laptop' : 'PC')}</div>}
                        {filteredComputers.map(a => (
                          <button key={a.id} onClick={() => { setComputerAssetId(a.id); setComputerSearch(a.code); setShowComputerList(false); }} className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center gap-2">
                            {computerType === 'laptop' ? <Laptop className="w-4 h-4 text-slate-400" /> : <HardDrive className="w-4 h-4 text-slate-400" />}
                            <div><div className="text-sm font-semibold text-slate-800">{a.code}</div><div className="text-[10px] text-slate-400">{a.brand} {a.model}</div></div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
                {computerAssetId && <p className="text-[10px] text-emerald-600 mt-1">✓ {t('agent.deviceSelected')}</p>}
              </div>

              {/* Monitor selection */}
              <div>
                <label className="text-xs font-semibold text-slate-600 flex items-center gap-1"><Monitor className="w-3.5 h-3.5" /> {t('agent.setupMonitor')}</label>
                <div className="relative mt-1" data-device-picker>
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                  <input value={monitorSearch} onFocus={() => setShowMonitorList(true)} onChange={e => setMonitorSearch(e.target.value)} placeholder={t('agent.searchMonitor')} className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                  {showMonitorList && (
                    <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                      {filteredMonitors.length === 0 && <div className="p-3 text-xs text-slate-400">{t('agent.noMonitorInventory')}</div>}
                      {filteredMonitors.map(a => (
                        <button key={a.id} onClick={() => { setMonitorAssetId(a.id); setMonitorSearch(a.code); setShowMonitorList(false); }} className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center gap-2">
                          <Monitor className="w-4 h-4 text-slate-400" />
                          <div><div className="text-sm font-semibold text-slate-800">{a.code}</div><div className="text-[10px] text-slate-400">{a.brand} {a.model}</div></div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                {monitorAssetId && <p className="text-[10px] text-emerald-600 mt-1">✓ {t('agent.monitorSelected')}</p>}
              </div>
            </>
          )}

          {/* Desk phone selection */}
          {template !== 'RESIGN' && <div>
            <label className="text-xs font-semibold text-slate-600 flex items-center gap-1"><PhoneCall className="w-3.5 h-3.5" /> {t('agent.setupDeskPhone')}</label>
            <div className="relative mt-1" data-device-picker>
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input value={deskPhoneSearch} onFocus={() => setShowDeskPhoneList(true)} onChange={e => setDeskPhoneSearch(e.target.value)} placeholder={t('agent.searchDeskPhone')} className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
              {showDeskPhoneList && (
                <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto">
                  {filteredDeskPhones.length === 0 && <div className="p-3 text-xs text-slate-400">{t('agent.noDeskPhoneInventory')}</div>}
                  {filteredDeskPhones.map(asset => (
                    <button key={asset.id} onClick={() => {
                      setDeskPhoneAssetId(asset.id);
                      setDeskPhoneSearch(`${asset.extension ? `${asset.extension} - ` : ''}${asset.code}`);
                      setPhone(asset.extension || '');
                      setShowDeskPhoneList(false);
                    }} className="w-full text-left px-3 py-2 hover:bg-blue-50 flex items-center gap-2">
                      <PhoneCall className="w-4 h-4 text-slate-400" />
                      <div>
                        <div className="text-sm font-semibold text-slate-800">{asset.extension || t('agent.noDeskPhoneExtension')} · {asset.code}</div>
                        <div className="text-[10px] text-slate-400">{asset.brand} {asset.model}</div>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            {assetLoadError && <p className="text-[10px] text-red-600 mt-1">{assetLoadError}</p>}
            {deskPhoneAssetId && <p className="text-[10px] text-emerald-600 mt-1">✓ {t('agent.deskPhoneSelected')}</p>}
          </div>}

          {/* Thông tin nhân sự chỉ dùng cho onboarding/resign */}
          {(template === 'ONBOARDING' || template === 'RESIGN' || template === 'AUTO') && <div>
            <label className="text-xs font-bold text-slate-700 flex items-center gap-1 mb-2"><User className="w-3.5 h-3.5" /> {t('agent.employeeInformation')}</label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">{t('ticket.department')}</label>
                <select value={department} onChange={e => setDepartment(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                  <option value="">{t('agent.selectDepartment')}</option>
                  {companyDepartments.map(d => <option key={d} value={d}>{d}</option>)}
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">{t('ticket.jobTitle')}</label>
                <input value={jobTitle} onChange={e => setJobTitle(e.target.value)} placeholder={t('agent.jobTitlePlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
              </div>
            </div>
          </div>}

          {/* Assign */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">{t('ticket.assigneeJob')}</label>
              <AdminAssigneeSelect value={assignedTo} onChange={setAssignedTo} />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">{t('ticket.createdBy')}</label>
              <input value={createdBy} onChange={e => setCreatedBy(e.target.value)} placeholder={t('ticket.creatorPlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-slate-100">
          {submitError && (
            <div className="mb-3 bg-red-50 border border-red-200 rounded-lg p-3 text-xs text-red-700 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{submitError}</span>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t('ticket.cancel')}</button>
            <button onClick={handleSubmit} disabled={loading || (template === 'GENERAL' ? !ticketDescription.trim() : template === 'MAILING' ? !mailingEmailsText.trim() || !selectedMailingAddresses.length || Boolean(mailingLoadError) : !fullName.trim()) || (template !== 'GENERAL' && template !== 'MAILING' && Boolean(analyzeError))} className="flex items-center gap-2 px-4 py-2 rounded-lg bg-gradient-to-r from-blue-600 to-purple-600 text-white text-sm font-bold hover:opacity-90 disabled:opacity-50">
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />} {t('agent.createTitle')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};