import React, { useState, useEffect, useRef } from 'react';
import { X, Plus, Trash2, Bot, Wrench, CheckCircle2, Clock, AlertTriangle, Play, ListChecks, History, Archive, Ticket as TicketIcon, Search, Laptop, Monitor, HardDrive, PhoneCall, Eye, Copy, EyeOff } from 'lucide-react';
import { Company, Department, MailingList, TicketDetail, TicketTask, Ticket, TicketAudit, UserEmployee } from '../../../types';
import { api } from '../../../lib/api';
import { toDateTimeLocalValue } from '../../../lib/date-utils';
import { AdminAssigneeSelect } from './AdminAssigneeSelect';
import { useLanguage } from '../../../providers/LanguageProvider';
import { getTicketDeviceTypeLabel, getTicketPresentation, getTicketTaskAction, getTicketTaskTitle } from '../task-labels';
import { translateKnownError } from '../../../lib/localized-errors';
import {
  getOnboardingDeviceSetup,
  isComputerSetupTask,
  isDeskPhoneSetupTask,
  isMonitorSetupTask
} from '../../../lib/ticket-device-setup';
import { filterTicketDevicesByCompany, resolveTicketDeviceCompanyId } from '../device-company';
import { resolveTicketEmployeeInfo, syncEmailWithUsername } from '../../../lib/ticket-employee-info';

const taskStatusStyles: Record<string, string> = {
  PENDING: 'bg-slate-100 text-slate-600', SCHEDULED: 'bg-amber-50 text-amber-700',
  RUNNING: 'bg-blue-50 text-blue-700', DONE: 'bg-emerald-50 text-emerald-700',
  FAILED: 'bg-red-50 text-red-700', SKIPPED: 'bg-slate-100 text-slate-500'
};

// ===== Detail Modal =====
interface DetailProps {
  detail: TicketDetail | null;
  users: UserEmployee[];
  companies?: Company[];
  departments?: Department[];
  onClose: () => void;
  onApprove: (id: string) => void;
  onRun: (id: string) => void;
  onVerifyMailbox: (ticketId: string, taskId: string) => void;
  onArchive: (id: string) => void;
  onUpdate: (id: string, data: Partial<Ticket>) => void;
  onTaskDone: (ticketId: string, taskId: string) => void;
  onAddTask: (ticketId: string, task: Partial<TicketTask>) => void;
  onDeleteTask: (ticketId: string, taskId: string) => void;
  onUpdateTaskParams?: (ticketId: string, taskId: string, params: any) => void;
}

export const TicketDetailModal: React.FC<DetailProps> = ({ detail, users, companies = [], departments = [], onClose, onApprove, onRun, onVerifyMailbox, onArchive, onUpdate, onTaskDone, onAddTask, onDeleteTask, onUpdateTaskParams }) => {
  const { t, language } = useLanguage();
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskType, setNewTaskType] = useState<'MANUAL' | 'AUTO' | 'DEVICE'>('MANUAL');
  const [newTaskMailingLists, setNewTaskMailingLists] = useState<MailingList[]>([]);
  const [newTaskMailingListIds, setNewTaskMailingListIds] = useState<string[]>([]);
  const [newTaskMailingSearch, setNewTaskMailingSearch] = useState('');
  const [newTaskMailingLoading, setNewTaskMailingLoading] = useState(false);
  const [newTaskMailingError, setNewTaskMailingError] = useState('');
  const [newTaskError, setNewTaskError] = useState('');
  const [taskMailingSearches, setTaskMailingSearches] = useState<Record<string, string>>({});
  const [taskMailingSelections, setTaskMailingSelections] = useState<Record<string, string[]>>({});
  const [revealedCredential, setRevealedCredential] = useState<{ id: string; email: string; password: string } | null>(null);
  const [revealingCredentialId, setRevealingCredentialId] = useState<string | null>(null);
  const [verifyingMailboxTaskId, setVerifyingMailboxTaskId] = useState<string | null>(null);
  const [newTaskAction, setNewTaskAction] = useState('check_email_exists');
  const [editing, setEditing] = useState(false);
  const [editCategory, setEditCategory] = useState('');
  const [editPriority, setEditPriority] = useState('');
  const [editAssignedTo, setEditAssignedTo] = useState('');
  const [editCreatedBy, setEditCreatedBy] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editScheduledAt, setEditScheduledAt] = useState('');
  const [editLastWorkingDate, setEditLastWorkingDate] = useState('');
  const [editEmployeeId, setEditEmployeeId] = useState('');
  const [editFullName, setEditFullName] = useState('');
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editDepartment, setEditDepartment] = useState('');
  const [basicInfoError, setBasicInfoError] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [assets, setAssets] = useState<{ laptops: any[]; pcs: any[]; monitors: any[]; deskPhones: any[]; companies: { id: string; code?: string; emailDomain?: string }[] }>({ laptops: [], pcs: [], monitors: [], deskPhones: [], companies: [] });
  const [deviceSearch, setDeviceSearch] = useState<Record<string, string>>({});
  const [showDeviceList, setShowDeviceList] = useState<Record<string, boolean>>({});
  const [deviceLoadError, setDeviceLoadError] = useState('');
  const [credentialError, setCredentialError] = useState('');
  const [credentialCopied, setCredentialCopied] = useState(false);
  const [auditEntries, setAuditEntries] = useState<TicketAudit[]>(detail?.audit || []);
  const [auditHasMore, setAuditHasMore] = useState(Boolean(detail?.auditHasMore));
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditLoadError, setAuditLoadError] = useState('');
  const auditOffsetRef = useRef(detail?.audit.length || 0);
  const auditTicketIdRef = useRef(detail?.id || null);
  const relatedEmployee = detail?.relatedUserId
    ? users.find(user => user.id === detail.relatedUserId || user.employeeId === detail.relatedUserId)
    : undefined;
  const needsAgentAssets = Boolean(detail?.tasks.some(task =>
    task.taskType === 'DEVICE' ||
    isComputerSetupTask(task) ||
    isMonitorSetupTask(task) ||
    isDeskPhoneSetupTask(task)
  ));

  useEffect(() => {
    if (!detail || !needsAgentAssets) return;
    api.getAgentAssets()
      .then(setAssets)
      .catch(error => setDeviceLoadError(error instanceof Error ? error.message : t('ticket.assetLoadError')));
  }, [detail?.id, needsAgentAssets, t]);

  useEffect(() => {
    const addingMailingTask = newTaskType === 'AUTO' && newTaskAction === 'add_email_to_group';
    const editingMailingTask = Boolean(editing && detail?.tasks.some(task => task.action === 'add_email_to_group'));
    if (!addingMailingTask && !editingMailingTask) return;
    let active = true;
    setNewTaskMailingLoading(true);
    setNewTaskMailingError('');
    api.getMailingLists()
      .then(lists => {
        if (active) setNewTaskMailingLists(lists);
      })
      .catch(error => {
        if (active) {
          setNewTaskMailingError(error instanceof Error ? error.message : t('ticket.mailingListsLoadError'));
        }
      })
      .finally(() => {
        if (active) setNewTaskMailingLoading(false);
      });
    return () => {
      active = false;
    };
  }, [newTaskType, newTaskAction, editing, detail?.id, t]);

  useEffect(() => {
    setTaskMailingSearches({});
    setTaskMailingSelections({});
  }, [editing, detail?.id]);

  // Khởi động edit state khi mở modal
  useEffect(() => {
    if (!detail) return;
    const info = resolveTicketEmployeeInfo(detail, detail.tasks, relatedEmployee);
    setEditCategory(detail.category);
    setEditPriority(detail.priority);
    setEditAssignedTo(detail.assignedTo || '');
    setEditCreatedBy(detail.createdBy || '');
    setEditDueDate(toDateTimeLocalValue(detail.dueDate));
    setEditScheduledAt(toDateTimeLocalValue(detail.scheduledAt));
    setEditLastWorkingDate(toDateTimeLocalValue(detail.lastWorkingDate));
    setEditEmployeeId(info.employeeId || '');
    setEditFullName(info.fullName || '');
    setEditUsername(info.username || '');
    setEditEmail(info.email || '');
    setEditDepartment(info.department || '');
    setBasicInfoError('');
    setEditNotes(detail.notes || '');
  }, [detail?.id, relatedEmployee?.employeeId]);

  useEffect(() => {
    if (!detail) return;
    if (auditTicketIdRef.current !== detail.id) {
      auditTicketIdRef.current = detail.id;
      auditOffsetRef.current = detail.audit.length;
      setAuditEntries(detail.audit);
      setAuditHasMore(Boolean(detail.auditHasMore));
      setAuditLoading(false);
      setAuditLoadError('');
      return;
    }
    setAuditEntries(current => {
      const currentIds = new Set(current.map(entry => entry.id));
      const additions = detail.audit.filter(entry => !currentIds.has(entry.id));
      return [...current, ...additions].sort((a, b) =>
        a.timestamp.localeCompare(b.timestamp) || a.id.localeCompare(b.id)
      );
    });
  }, [detail?.id, detail?.audit, detail?.auditHasMore]);

  if (!detail) return null;
  const loadOlderAudit = async () => {
    const ticketId = detail.id;
    const offset = auditOffsetRef.current;
    setAuditLoading(true);
    setAuditLoadError('');
    try {
      const page = await api.getTicketAudit(ticketId, offset);
      if (auditTicketIdRef.current !== ticketId) return;
      setAuditEntries(current => {
        const currentIds = new Set(current.map(entry => entry.id));
        const olderEntries = page.items.filter(entry => !currentIds.has(entry.id));
        return [...olderEntries, ...current].sort((a, b) =>
          a.timestamp.localeCompare(b.timestamp) || a.id.localeCompare(b.id)
        );
      });
      auditOffsetRef.current += page.items.length;
      setAuditHasMore(page.hasMore);
    } catch (error) {
      if (auditTicketIdRef.current === ticketId) {
        setAuditLoadError(error instanceof Error ? error.message : t('common.unknownError'));
      }
    } finally {
      if (auditTicketIdRef.current === ticketId) setAuditLoading(false);
    }
  };
  const formatDate = (value: string) => new Date(value).toLocaleString(language === 'vi' ? 'vi-VN' : 'en-US', { timeZone: 'Asia/Ho_Chi_Minh' });
  const userInfoTask = detail.tasks.find(task => task.action === 'update_user_info');
  const resolvedEmployeeInfo = resolveTicketEmployeeInfo(detail, detail.tasks, relatedEmployee);
  const onboardingCompanyId = detail.companyId
    || relatedEmployee?.companyId
    || userInfoTask?.params?.companyId
    || '';
  const isResignationTicket = detail.title.startsWith('Nghỉ việc:')
    || detail.tasks.some(task => task.action === 'update_user_status' && task.params?.status === 'INACTIVE');
  const isEmployeeTicket = Boolean(
    resolvedEmployeeInfo.employeeId
    || resolvedEmployeeInfo.fullName
    || resolvedEmployeeInfo.username
    || resolvedEmployeeInfo.email
    || resolvedEmployeeInfo.department
    || detail.tasks.some(task => ['create_email', 'create_domain_user', 'update_user_info', 'update_device_info', 'delete_email', 'delete_username', 'update_user_status'].includes(task.action || ''))
  );
  const showBasicInfoSection = isEmployeeTicket || (editing && editCategory === 'USER');
  const hasProvisionedAccountDone = detail.tasks.some(task =>
    ['create_email', 'create_domain_user', 'update_user_info'].includes(task.action || '') &&
    task.status === 'DONE'
  );
  const emailTaskDomain = detail.tasks.find(task => task.action === 'create_email')?.params?.domain;
  const fallbackEmailDomain = String(
    (resolvedEmployeeInfo.email?.includes('@') ? resolvedEmployeeInfo.email.split('@')[1] : '')
    || companies.find(company => company.id === onboardingCompanyId)?.emailDomain
    || assets.companies.find(company => company.id === onboardingCompanyId)?.emailDomain
    || emailTaskDomain
    || ''
  ).replace(/^@/, '');
  const companyDepartmentNames = Array.from(new Set(
    departments
      .filter(dept => !onboardingCompanyId || dept.companyId === onboardingCompanyId)
      .map(dept => dept.name)
      .filter(Boolean)
  ));
  if (editDepartment && !companyDepartmentNames.includes(editDepartment)) {
    companyDepartmentNames.unshift(editDepartment);
  }
  const onboardingEmployeeId = resolvedEmployeeInfo.employeeId
    || userInfoTask?.result?.data?.employeeId
    || relatedEmployee?.employeeId;
  const presentation = getTicketPresentation({ ...detail, ...resolvedEmployeeInfo }, t);
  const currentOnboardingEmail = relatedEmployee?.email
    || detail.tasks.find(task => task.action === 'create_email')?.result?.data?.email
    || resolvedEmployeeInfo.email;
  const visibleNewTaskMailingLists = newTaskMailingLists.filter(list => {
    if (!onboardingCompanyId || list.companyId !== onboardingCompanyId) return false;
    if (newTaskMailingListIds.includes(list.id)) return true;
    const search = newTaskMailingSearch.trim().toLowerCase();
    return Boolean(search)
      && `${list.name} ${list.emailAddress} ${list.companyName || ''} ${list.departmentName || ''}`
      .toLowerCase()
      .includes(search);
  });
  const displayedTasks: Array<{ task: TicketTask; groupedTasks?: TicketTask[] }> = [];
  const displayedMailingActions = new Set<string>();
  for (const task of detail.tasks) {
    if (
      task.params?.employeeOffboarding === true &&
      (task.action === 'sync_mailing_membership' || task.action === 'update_mailing_membership')
    ) {
      if (displayedMailingActions.has(task.action)) continue;
      displayedMailingActions.add(task.action);
      const groupedTasks = detail.tasks.filter(candidate =>
        candidate.params?.employeeOffboarding === true &&
        candidate.action === task.action
      );
      const statuses = groupedTasks.map(item => item.status);
      const status = statuses.includes('FAILED') ? 'FAILED'
        : statuses.includes('RUNNING') ? 'RUNNING'
          : statuses.includes('PENDING') ? 'PENDING'
            : statuses.includes('SCHEDULED') ? 'SCHEDULED'
              : statuses.every(value => value === 'DONE') ? 'DONE'
                : statuses.every(value => value === 'SKIPPED') ? 'SKIPPED'
                  : 'PENDING';
      const mailing = [...new Set(groupedTasks.flatMap(item =>
        Array.isArray(item.params?.mailing) ? item.params.mailing.map(String) : []
      ))];
      displayedTasks.push({
        task: {
          ...task,
          status,
          result: undefined,
          params: { ...task.params, mailing }
        },
        groupedTasks
      });
      continue;
    }
    displayedTasks.push({ task });
  }

  const copyCredential = async (value: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        throw new Error('Clipboard API is unavailable');
      }
      setCredentialError('');
      setCredentialCopied(true);
      window.setTimeout(() => setCredentialCopied(false), 2000);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = value;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);

      let copied = false;
      try {
        textarea.focus();
        textarea.select();
        copied = document.execCommand('copy');
      } catch {
        copied = false;
      } finally {
        document.body.removeChild(textarea);
      }

      if (!copied) {
        setCredentialCopied(false);
        setCredentialError(t('ticket.copyPasswordError'));
        return;
      }

      setCredentialError('');
      setCredentialCopied(true);
      window.setTimeout(() => setCredentialCopied(false), 2000);
    }
  };

  const startEdit = () => {
    setEditCategory(detail.category);
    setEditPriority(detail.priority);
    setEditAssignedTo(detail.assignedTo || '');
    setEditCreatedBy(detail.createdBy || '');
    setEditDueDate(toDateTimeLocalValue(detail.dueDate));
    setEditScheduledAt(toDateTimeLocalValue(detail.scheduledAt));
    setEditLastWorkingDate(toDateTimeLocalValue(detail.lastWorkingDate));
    setEditEmployeeId(resolvedEmployeeInfo.employeeId || '');
    setEditFullName(resolvedEmployeeInfo.fullName || '');
    setEditUsername(resolvedEmployeeInfo.username || '');
    setEditEmail(resolvedEmployeeInfo.email || '');
    setEditDepartment(resolvedEmployeeInfo.department || '');
    setBasicInfoError('');
    setEditNotes(detail.notes || '');
    setEditing(true);
  };

  const handleUsernameEditChange = (nextUsername: string) => {
    const nextEmail = syncEmailWithUsername(nextUsername, editUsername, editEmail, fallbackEmailDomain);
    setEditUsername(nextUsername);
    setEditEmail(nextEmail);
    setBasicInfoError('');
  };

  const saveEdit = () => {
    const trimmedEmail = editEmail.trim();
    if (showBasicInfoSection && trimmedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setBasicInfoError(t('ticket.invalidEmail'));
      return;
    }
    setBasicInfoError('');
    onUpdate(detail.id, {
      category: editCategory,
      priority: editPriority,
      assignedTo: editAssignedTo || undefined,
      createdBy: editCreatedBy || undefined,
      dueDate: editDueDate ? new Date(editDueDate).toISOString() : undefined,
      scheduledAt: editScheduledAt ? new Date(editScheduledAt).toISOString() : undefined,
      lastWorkingDate: isResignationTicket && editLastWorkingDate ? new Date(editLastWorkingDate).toISOString() : undefined,
      ...(showBasicInfoSection
        ? {
            employeeId: editEmployeeId.trim(),
            fullName: editFullName.trim(),
            username: editUsername.trim().toLowerCase(),
            email: trimmedEmail.toLowerCase(),
            department: editDepartment.trim()
          }
        : {}),
      notes: editNotes || undefined
    });
    setEditing(false);
  };

  const autoActions = ['check_email_exists', 'create_email', 'delete_email', 'check_domain_user', 'create_domain_user', 'delete_domain_user', 'check_username_exists', 'delete_username', 'update_user_info', 'update_device_info', 'update_user_status', 'add_email_to_group'];

  const handleAddTask = () => {
    const isMailGroupTask = newTaskType === 'AUTO' && newTaskAction === 'add_email_to_group';
    const title = newTaskTitle.trim();
    if (!title) {
      setNewTaskError(t('ticket.taskNameRequired'));
      return;
    }
    if (isMailGroupTask && !onboardingCompanyId) {
      setNewTaskError(t('ticket.mailingGroupCompanyMissing'));
      return;
    }
    const selectedMailingLists = newTaskMailingLists.filter(list =>
      newTaskMailingListIds.includes(list.id) && list.companyId === onboardingCompanyId
    );
    if (isMailGroupTask && !selectedMailingLists.length) {
      setNewTaskError(t('ticket.mailingGroupRequired'));
      return;
    }
    onAddTask(detail.id, {
      title,
      taskType: newTaskType,
      action: newTaskType === 'AUTO' ? newTaskAction : undefined,
      ...(isMailGroupTask
        ? {
            params: {
              mailingListIds: selectedMailingLists.map(list => list.id),
              mailing: selectedMailingLists.map(list => list.emailAddress),
              mailingListNames: selectedMailingLists.map(list => list.name)
            }
          }
        : {})
    });
    setNewTaskTitle('');
    setNewTaskMailingListIds([]);
    setNewTaskMailingSearch('');
    setNewTaskError('');
  };

  const handleRevealCredential = async (credentialId: string) => {
    setRevealingCredentialId(credentialId);
    try {
      const credential = await api.revealTicketMailCredential(detail.id, credentialId);
      setRevealedCredential({ id: credentialId, ...credential });
    } catch (error: any) {
      setCredentialError(error.message || t('ticket.passwordFetchError'));
    } finally {
      setRevealingCredentialId(null);
    }
  };

  const handleVerifyMailbox = async (taskId: string) => {
    setVerifyingMailboxTaskId(taskId);
    try {
      await onVerifyMailbox(detail.id, taskId);
    } finally {
      setVerifyingMailboxTaskId(null);
    }
  };

  // Chọn thiết bị cụ thể theo loại (laptop/PC/màn hình) — khi IT nhận ticket
  const handleSelectDeviceByType = (task: TicketTask, type: string, assetId: string, code: string) => {
    const devices = task.params?.devices || [];
    const others = devices.filter((d: any) => d.type !== type);
    const next = [...others, { type, id: assetId, code }];
    onUpdateTaskParams?.(detail.id, task.id, {
      ...task.params,
      devices: next
    });
    setShowDeviceList(prev => ({ ...prev, [`${task.id}-${type}`]: false }));
    setDeviceSearch(prev => ({ ...prev, [`${task.id}-${type}`]: '' }));
  };

  // Xóa thiết bị đã cấp theo loại
  const handleRemoveDevice = (task: TicketTask, type: string) => {
    const devices = (task.params?.devices || []).filter((d: any) => d.type !== type);
    onUpdateTaskParams?.(detail.id, task.id, {
      ...task.params,
      devices
    });
  };

  const ticketCompanyId = () => {
    const onboardingUserTask = detail.tasks.find(task => task.action === 'update_user_info');
    const emailTask = detail.tasks.find(task => task.action === 'create_email');
    const onboardingEmployeeId = onboardingUserTask?.result?.data?.employeeId
      || onboardingUserTask?.params?.employeeId
      || onboardingUserTask?.params?.reservedEmployeeId;
    const taskCompanyId = detail.tasks.find(task => task.params?.companyId)?.params?.companyId;
    return resolveTicketDeviceCompanyId({
      relatedEmployeeCompanyId: relatedEmployee?.companyId,
      onboardingCompanyId: onboardingUserTask?.params?.companyId,
      employeeId: onboardingEmployeeId,
      ticketCompanyId: detail.companyId,
      taskCompanyId: taskCompanyId ? String(taskCompanyId) : undefined,
      emailDomain: emailTask?.params?.domain || emailTask?.params?.email?.split('@').pop(),
      companies: assets.companies
    });
  };

  const allDevicesByType = (type: string) =>
    type === 'laptop' ? assets.laptops
      : type === 'pc' ? assets.pcs
        : type === 'monitor' ? assets.monitors
          : type === 'desk_phone' ? assets.deskPhones
            : [];

  // Thiết bị của task onboarding Agent chỉ lấy từ công ty của nhân viên.
  const devicesByType = (type: string) => {
    const devices = allDevicesByType(type);
    return filterTicketDevicesByCompany(devices, ticketCompanyId());
  };
  const deviceTypeLabel = (type: string) => getTicketDeviceTypeLabel(type, t);
  const deviceTypeIcon = (type: string) => type === 'laptop' ? <Laptop className="w-3.5 h-3.5 text-slate-400" /> : type === 'pc' ? <HardDrive className="w-3.5 h-3.5 text-slate-400" /> : type === 'desk_phone' ? <PhoneCall className="w-3.5 h-3.5 text-slate-400" /> : <Monitor className="w-3.5 h-3.5 text-slate-400" />;
  const deviceUpdatePending = detail.tasks.some(task =>
    task.action === 'update_device_info' && ['PENDING', 'SCHEDULED', 'FAILED'].includes(task.status)
  );
  const hasDeviceUpdateTask = detail.tasks.some(task => task.action === 'update_device_info');
  const onboardingDeviceSetup = getOnboardingDeviceSetup(detail.tasks);
  const deviceAssignmentMissing = hasDeviceUpdateTask &&
    (!onboardingDeviceSetup.computer ||
      (onboardingDeviceSetup.monitorRequired && !onboardingDeviceSetup.monitor) ||
      (onboardingDeviceSetup.deskPhoneRequired && !onboardingDeviceSetup.deskPhone));
  const assignedAssetType = (task: TicketTask, field: 'computer' | 'monitor' | 'deskPhone') =>
    field === 'monitor' ? 'monitor' : field === 'deskPhone' ? 'desk_phone' : task.params?.computerType || 'laptop';
  const assignedAssetId = (task: TicketTask, field: 'computer' | 'monitor' | 'deskPhone') =>
    field === 'monitor' ? task.params?.monitorAssetId : field === 'deskPhone' ? task.params?.deskPhoneAssetId : task.params?.computerAssetId;
  const assignedAssetCode = (task: TicketTask, field: 'computer' | 'monitor' | 'deskPhone') =>
    field === 'monitor' ? task.params?.monitorCode : field === 'deskPhone' ? task.params?.deskPhoneCode : task.params?.computerCode;
  const assignedAsset = (task: TicketTask, field: 'computer' | 'monitor' | 'deskPhone') => {
    const type = assignedAssetType(task, field);
    const assetId = assignedAssetId(task, field);
    return allDevicesByType(type).find(asset => String(asset.id) === String(assetId));
  };
  const updateAssignedAsset = (task: TicketTask, field: 'computer' | 'monitor' | 'deskPhone', asset: any) => {
    const prefix = field === 'monitor' ? 'monitor' : field === 'deskPhone' ? 'deskPhone' : 'computer';
    onUpdateTaskParams?.(detail.id, task.id, {
      ...task.params,
      [`${prefix}AssetId`]: asset.id,
      [`${prefix}Code`]: asset.code
    });
    setDeviceSearch(prev => ({ ...prev, [`${task.id}-${field}`]: field === 'deskPhone' && asset.extension ? `${asset.extension} - ${asset.code}` : asset.code }));
    setShowDeviceList(prev => ({ ...prev, [`${task.id}-${field}`]: false }));
  };
  const clearAssignedAsset = (task: TicketTask, field: 'computer' | 'monitor' | 'deskPhone') => {
    const prefix = field === 'monitor' ? 'monitor' : field === 'deskPhone' ? 'deskPhone' : 'computer';
    const params = { ...task.params };
    delete params[`${prefix}AssetId`];
    delete params[`${prefix}Code`];
    onUpdateTaskParams?.(detail.id, task.id, params);
  };

  // Bật/off loại thiết bị cấp (laptop/PC/màn hình) — khi IT nhận ticket
  const toggleDeviceType = (task: TicketTask, type: string) => {
    const current = task.params?.deviceTypes || [];
    const exists = current.includes(type);
    const deviceTypes = exists ? current.filter((t: string) => t !== type) : [...current, type];
    onUpdateTaskParams?.(detail.id, task.id, {
      ...task.params,
      deviceTypes
    });
  };

  const updateMailingTaskGroups = (task: TicketTask, mailingListIds: string[]) => {
    const selectedLists = newTaskMailingLists.filter(list =>
      mailingListIds.includes(list.id) && list.companyId === onboardingCompanyId
    );
    onUpdateTaskParams?.(detail.id, task.id, {
      ...task.params,
      mailingListIds: selectedLists.map(list => list.id),
      mailing: selectedLists.map(list => list.emailAddress),
      mailingListNames: selectedLists.map(list => list.name)
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-[calc(100vh-2rem)] overflow-y-auto"
        onClick={e => e.stopPropagation()}
        onMouseDown={e => {
          if (!(e.target as HTMLElement).closest('[data-device-picker]')) setShowDeviceList({});
        }}
      >
        {/* Header */}
        {credentialError && <div className="mx-5 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{credentialError}</div>}
        <div className="p-5 border-b border-slate-100 flex items-start justify-between sticky top-0 z-20 bg-white rounded-t-2xl">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-blue-600 bg-blue-50 px-2 py-1 rounded-md">{detail.ticketCode}</span>
              <span className={`px-2 py-1 rounded-md border text-xs font-medium ${detail.status === 'DRAFT' ? 'bg-slate-100 text-slate-700' : detail.status === 'IN_PROGRESS' ? 'bg-blue-50 text-blue-700' : detail.status === 'COMPLETED' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{t(`ticket.status.${detail.status}`, detail.status)}</span>
              {onboardingEmployeeId && <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2 py-1 rounded-md">{t('users.employeeIdLabel')}: {onboardingEmployeeId}</span>}
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-2">{presentation.title}</h2>
            {presentation.description && <p className="text-sm text-slate-500 mt-1">{presentation.description}</p>}
          </div>
          <button onClick={onClose} title={t('ticket.close')} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
        </div>

        {/* Meta info */}
        <div className="px-5 py-3 grid grid-cols-2 md:grid-cols-4 gap-3 text-sm border-b border-slate-100">
          <div>
            <div className="text-xs text-slate-400">{t('ticket.type')}</div>
            {editing
              ? <select value={editCategory} onChange={e => setEditCategory(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 text-xs bg-white">
                  {['USER', 'SYSTEM', 'DEVICE', 'NETWORK', 'SOFTWARE', 'OTHER'].map(key => <option key={key} value={key}>{t(`ticket.category.${key}`)}</option>)}
                </select>
              : <div className="font-medium text-slate-700">{t(`ticket.category.${detail.category}`, detail.category)}</div>}
          </div>
          <div>
            <div className="text-xs text-slate-400">{t('ticket.severity')}</div>
            {editing
              ? <select value={editPriority} onChange={e => setEditPriority(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 text-xs bg-white">
                  {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(key => <option key={key} value={key}>{t(`ticket.priority.${key}`)}</option>)}
                </select>
              : <div className="font-medium text-slate-700">{t(`ticket.priority.${detail.priority}`, detail.priority)}</div>}
          </div>
          <div>
            <div className="text-xs text-slate-400">{t('ticket.assigneeAdmin')}</div>
            {editing
              ? <AdminAssigneeSelect value={editAssignedTo} onChange={setEditAssignedTo} compact />
              : <div className="font-medium text-slate-700">{detail.assignedTo || '—'}</div>}
          </div>
          <div>
            <div className="text-xs text-slate-400">{t('ticket.createdBy')}</div>
            {editing
              ? <input value={editCreatedBy} onChange={e => setEditCreatedBy(e.target.value)} placeholder={t('ticket.creatorPlaceholder')} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 text-xs" />
              : <div className="font-medium text-slate-700">{detail.createdBy || '—'}</div>}
          </div>
          <div>
            <div className="text-xs text-slate-400">{t('ticket.dueDateFull')}</div>
            {editing
              ? <input type="datetime-local" value={editDueDate} onChange={e => setEditDueDate(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 text-xs" />
              : <div className="font-medium text-slate-700">{detail.dueDate ? formatDate(detail.dueDate) : '—'}</div>}
          </div>
          <div>
            <div className="text-xs text-slate-400">{t('ticket.scheduledRun')}</div>
            {editing
              ? <input type="datetime-local" value={editScheduledAt} onChange={e => setEditScheduledAt(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 text-xs" />
              : <div className="font-medium text-slate-700">{detail.scheduledAt ? formatDate(detail.scheduledAt) : '—'}</div>}
          </div>
          {isResignationTicket && <div>
            <div className="text-xs text-slate-400">{t('ticket.lastWorkingDate')}</div>
            {editing
              ? <input type="datetime-local" value={editLastWorkingDate} onChange={e => setEditLastWorkingDate(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 text-xs" />
              : <div className="font-medium text-slate-700">{detail.lastWorkingDate ? formatDate(detail.lastWorkingDate) : '—'}</div>}
          </div>}
          <div><div className="text-xs text-slate-400">{t('ticket.createdAtLabel')}</div><div className="font-medium text-slate-700">{formatDate(detail.createdAt)}</div></div>
        </div>

        {/* Basic employee info (single source of truth shared across tasks) */}
        {showBasicInfoSection && (
          <div className="px-5 py-3 border-b border-slate-100 bg-slate-50/60">
            <div className="text-xs font-bold text-slate-700 mb-2">{t('ticket.basicInfo')}</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-sm">
              <div>
                <div className="text-xs text-slate-400">{t('users.employeeIdLabel')}</div>
                {editing
                  ? <input value={editEmployeeId} onChange={e => setEditEmployeeId(e.target.value)} placeholder={t('ticket.employeeIdPlaceholder')} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs" />
                  : <div className="font-medium text-slate-700">{resolvedEmployeeInfo.employeeId || '—'}</div>}
              </div>
              <div>
                <div className="text-xs text-slate-400">{t('ticket.fullName')}</div>
                {editing
                  ? <input value={editFullName} onChange={e => setEditFullName(e.target.value)} placeholder={t('ticket.fullName')} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs" />
                  : <div className="font-medium text-slate-700">{resolvedEmployeeInfo.fullName || '—'}</div>}
              </div>
              <div>
                <div className="text-xs text-slate-400">{t('ticket.department')}</div>
                {editing
                  ? companyDepartmentNames.length > 0
                    ? <select value={editDepartment} onChange={e => setEditDepartment(e.target.value)} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs">
                        <option value="">—</option>
                        {companyDepartmentNames.map(name => <option key={name} value={name}>{name}</option>)}
                      </select>
                    : <input value={editDepartment} onChange={e => setEditDepartment(e.target.value)} placeholder={t('ticket.department')} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs" />
                  : <div className="font-medium text-slate-700">{resolvedEmployeeInfo.department || '—'}</div>}
              </div>
              <div>
                <div className="text-xs text-slate-400">{t('ticket.username')}</div>
                {editing
                  ? <input value={editUsername} onChange={e => handleUsernameEditChange(e.target.value)} placeholder={t('ticket.username')} className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                  : <div className="font-medium text-slate-700 font-mono text-xs mt-0.5">{resolvedEmployeeInfo.username || '—'}</div>}
              </div>
              <div className="sm:col-span-2">
                <div className="text-xs text-slate-400">{t('ticket.email')}</div>
                {editing
                  ? <input value={editEmail} onChange={e => { setEditEmail(e.target.value); setBasicInfoError(''); }} placeholder="name@company.com" className="mt-0.5 w-full px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs font-mono" />
                  : <div className="font-medium text-slate-700 font-mono text-xs mt-0.5 break-all">{resolvedEmployeeInfo.email || '—'}</div>}
              </div>
            </div>
            {editing && (
              <div className="mt-2 space-y-1">
                <p className="text-[11px] text-slate-500">{t('ticket.usernameEmailLinkHint')}</p>
                {hasProvisionedAccountDone && (
                  <p className="flex items-center gap-1 text-[11px] text-amber-700">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {t('ticket.basicInfoProvisionedWarning')}
                  </p>
                )}
                {basicInfoError && <p className="text-xs font-medium text-red-600">{basicInfoError}</p>}
              </div>
            )}
          </div>
        )}

        {/* Action buttons */}
        <div className="px-5 py-3 flex flex-wrap gap-2 border-b border-slate-100">
          {!editing && (
            <button onClick={startEdit} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"><Wrench className="w-4 h-4" /> {t('ticket.edit')}</button>
          )}
          {editing && (
            <button onClick={saveEdit} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"><CheckCircle2 className="w-4 h-4" /> {t('ticket.saveChanges')}</button>
          )}
          {editing && (
            <button onClick={() => setEditing(false)} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200"><X className="w-4 h-4" /> {t('ticket.cancel')}</button>
          )}
          {!editing && (detail.status === 'DRAFT' || detail.status === 'APPROVED') && (
            <button onClick={() => onApprove(detail.id)} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"><CheckCircle2 className="w-4 h-4" /> {t('ticket.approveStart')}</button>
          )}
          {!editing && ['APPROVED', 'IN_PROGRESS'].includes(detail.status) && (
            <button onClick={() => onRun(detail.id)} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"><Play className="w-4 h-4" /> {t('ticket.runAutomation')}</button>
          )}
          {editing && detail.status !== 'ARCHIVED' && (
            <button onClick={() => onArchive(detail.id)} className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-700 text-white text-xs font-bold hover:bg-slate-800"><Archive className="w-4 h-4" /> {t('ticket.archive')}</button>
          )}
        </div>

        {/* Tasks */}
        <div className="px-5 py-4">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3"><ListChecks className="w-4 h-4 text-blue-600" /> {t('ticket.taskList')}</h3>
          <div className="space-y-2">
            {displayedTasks.map(({ task, groupedTasks }) => (
              <div key={task.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-200 bg-slate-50/50">
                <span className={`p-1.5 rounded-lg ${task.taskType === 'AUTO' ? 'bg-blue-100 text-blue-600' : task.taskType === 'DEVICE' ? 'bg-emerald-100 text-emerald-600' : 'bg-amber-100 text-amber-600'}`}>
                  {task.taskType === 'AUTO' ? <Bot className="w-4 h-4" /> : task.taskType === 'DEVICE' ? <Laptop className="w-4 h-4" /> : <Wrench className="w-4 h-4" />}
                </span>
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-slate-800 text-sm">{getTicketTaskTitle(task, t, resolvedEmployeeInfo)}</div>
                  <div className="text-xs text-slate-400">
                    {task.taskType === 'AUTO' && task.action && <span className="mr-2">{t('ticket.actionLabel')}: {getTicketTaskAction(task.action, t)}</span>}
                    {task.scheduledAt && <span className="flex items-center gap-1"><Clock className="w-3 h-3" /> {formatDate(task.scheduledAt)}</span>}
                  </div>
                  {editing && task.action === 'add_email_to_group' && !['DONE', 'RUNNING'].includes(task.status) && (() => {
                    const selectedIds = taskMailingSelections[task.id] ??
                      (Array.isArray(task.params?.mailingListIds) ? task.params.mailingListIds : []);
                    const savedIds = Array.isArray(task.params?.mailingListIds) ? task.params.mailingListIds : [];
                    const hasUnsavedChanges = selectedIds.length !== savedIds.length ||
                      selectedIds.some(id => !savedIds.includes(id));
                    const search = taskMailingSearches[task.id] || '';
                    const matchingLists = newTaskMailingLists.filter(list =>
                      list.companyId === onboardingCompanyId &&
                      (selectedIds.includes(list.id) ||
                        (search.length > 0 && `${list.name} ${list.emailAddress}`.toLowerCase().includes(search.toLowerCase())))
                    );
                    return (
                      <div className="mt-2 space-y-1.5">
                        <div className="text-[11px] font-semibold text-slate-600">{t('ticket.editMailingGroups')}</div>
                        <div className="relative">
                          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
                          <input
                            value={search}
                            onChange={event => setTaskMailingSearches(current => ({ ...current, [task.id]: event.target.value }))}
                            placeholder={t('ticket.mailingGroupSearchPlaceholder')}
                            className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 text-xs"
                          />
                        </div>
                        {!onboardingCompanyId && <p className="text-xs text-red-600">{t('ticket.mailingGroupCompanyMissing')}</p>}
                        {newTaskMailingError && <p className="text-xs text-red-600">{newTaskMailingError}</p>}
                        <div className="max-h-32 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                          {newTaskMailingLoading
                            ? <p className="p-2 text-xs text-slate-500">{t('mailing.loading')}</p>
                            : matchingLists.length
                              ? matchingLists.map(list => {
                                const isSelected = selectedIds.includes(list.id);
                                return (
                                  <label key={list.id} className="flex items-start gap-2 px-2.5 py-1.5 text-xs hover:bg-blue-50 cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      disabled={!onboardingCompanyId || (isSelected && selectedIds.length === 1)}
                                      onChange={event => {
                                        const nextIds = event.target.checked
                                          ? [...selectedIds, list.id]
                                          : selectedIds.filter(id => id !== list.id);
                                        setTaskMailingSelections(current => ({ ...current, [task.id]: nextIds }));
                                      }}
                                      className="mt-0.5"
                                    />
                                    <span className="min-w-0">
                                      <span className="block font-medium text-slate-700">{list.name}</span>
                                      <span className="block text-slate-400">{list.emailAddress}</span>
                                    </span>
                                  </label>
                                );
                              })
                              : <p className="p-2 text-xs text-slate-400">{search ? t('ticket.noMailingGroupsFound') : t('ticket.mailingGroupSearchHint')}</p>}
                        </div>
                        <button
                          onClick={() => updateMailingTaskGroups(task, selectedIds)}
                          disabled={!hasUnsavedChanges || !onUpdateTaskParams}
                          className="px-2.5 py-1 rounded-md bg-blue-600 text-white text-xs font-semibold hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                        >{t('ticket.saveMailingGroups')}</button>
                      </div>
                    );
                  })()}
                  {/* Hiển thị thông tin thiết bị từ params */}
                  {(task.params?.computerAssetId || task.params?.computerCode) && (
                    <div className="text-xs text-blue-600 mt-1">{t('ticket.computer')}: {assignedAssetCode(task, 'computer') || assignedAsset(task, 'computer')?.code || task.params.computerAssetId}</div>
                  )}
                  {(task.params?.monitorAssetId || task.params?.monitorCode) && (
                    <div className="text-xs text-blue-600">{t('ticket.monitor')}: {assignedAssetCode(task, 'monitor') || assignedAsset(task, 'monitor')?.code || task.params.monitorAssetId}</div>
                  )}
                  {(task.params?.deskPhoneAssetId || task.params?.deskPhoneCode) && (
                    <div className="text-xs text-blue-600">{t('ticket.deskPhone')}: {assignedAssetCode(task, 'deskPhone') || assignedAsset(task, 'deskPhone')?.code || task.params.deskPhoneAssetId}</div>
                  )}
                  {!task.params?.computerAssetId && !task.params?.computerCode && isComputerSetupTask(task) && (
                    <div className="text-xs text-amber-600 mt-1">{t('ticket.computer')}: {t('ticket.unselectedDevice')}</div>
                  )}
                  {!task.params?.monitorAssetId && !task.params?.monitorCode && isMonitorSetupTask(task) && (
                    <div className="text-xs text-amber-600">{t('ticket.monitor')}: {t('ticket.unselectedDevice')}</div>
                  )}
                  {!task.params?.deskPhoneAssetId && !task.params?.deskPhoneCode && isDeskPhoneSetupTask(task) && (
                    <div className="text-xs text-amber-600">{t('ticket.deskPhone')}: {t('ticket.unselectedDevice')}</div>
                  )}
                  {deviceLoadError && isDeskPhoneSetupTask(task) && (
                    <div className="text-xs text-red-600 mt-1">{deviceLoadError}</div>
                  )}
                  {(
                    (editing && (
                      task.status !== 'DONE' ||
                      ((deviceUpdatePending || deviceAssignmentMissing) && (isComputerSetupTask(task) || isMonitorSetupTask(task) || isDeskPhoneSetupTask(task)))
                    )) ||
                    (!editing &&
                      detail.status === 'IN_PROGRESS' &&
                      hasDeviceUpdateTask &&
                      (task.status !== 'DONE' || deviceAssignmentMissing) &&
                      (isComputerSetupTask(task) || isMonitorSetupTask(task) || isDeskPhoneSetupTask(task)))
                  ) && (
                    <div className="mt-2 space-y-1.5">
                      {(['computer', 'monitor', 'deskPhone'] as const).filter(field => {
                        const isComputerTask = isComputerSetupTask(task);
                        const isMonitorTask = isMonitorSetupTask(task);
                        const isDeskPhoneTask = isDeskPhoneSetupTask(task);
                        return field === 'computer'
                          ? Boolean(assignedAssetId(task, field)) || isComputerTask
                          : field === 'monitor'
                            ? Boolean(assignedAssetId(task, field)) || isMonitorTask
                            : Boolean(assignedAssetId(task, field)) || isDeskPhoneTask;
                      }).map(field => {
                        const type = assignedAssetType(task, field);
                        const key = `${task.id}-${field}`;
                        const search = deviceSearch[key] || '';
                        const matches = devicesByType(type).filter(asset => !search || `${asset.code} ${asset.extension || ''} ${asset.extension ? `${asset.extension} - ${asset.code}` : ''}`.toLowerCase().includes(search.toLowerCase()));
                        return (
                          <div key={field} className="relative flex items-center gap-1.5">
                            {deviceTypeIcon(type)}
                            <span className="text-[11px] font-semibold text-slate-600">{field === 'monitor' ? t('ticket.changeMonitor') : field === 'deskPhone' ? t('ticket.changeDeskPhone') : t('ticket.changeComputer')}:</span>
                            <div className="relative" data-device-picker>
                              <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
                              <input
                                value={search}
                                onFocus={() => setShowDeviceList(prev => ({ ...prev, [key]: true }))}
                                onChange={e => { setDeviceSearch(prev => ({ ...prev, [key]: e.target.value })); setShowDeviceList(prev => ({ ...prev, [key]: true })); }}
                                placeholder={field === 'deskPhone' && assignedAsset(task, field)?.extension
                                  ? `${assignedAsset(task, field)?.extension} - ${assignedAssetCode(task, field) || assignedAsset(task, field)?.code}`
                                  : assignedAssetCode(task, field) || assignedAsset(task, field)?.code || t('ticket.searchDevice')}
                                className="w-44 pl-7 pr-2 py-1 rounded-lg border border-slate-200 text-[11px] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                              />
                              {showDeviceList[key] && (
                                <div className="absolute z-20 mt-1 w-52 bg-white border border-slate-200 rounded-lg shadow-lg max-h-32 overflow-y-auto">
                                  {matches.length === 0 && <div className="p-1.5 text-[11px] text-slate-400">{t('ticket.noDeviceFound')}</div>}
                                  {matches.map(asset => (
                                    <button key={asset.id} onClick={() => updateAssignedAsset(task, field, asset)} className="w-full text-left px-2.5 py-1.5 hover:bg-blue-50 flex items-center gap-1.5">
                                      {deviceTypeIcon(type)}
                                      <div><div className="text-[11px] font-semibold text-slate-800">{field === 'deskPhone' && asset.extension ? `${asset.extension} - ` : ''}{asset.code}</div><div className="text-[9px] text-slate-400">{asset.brand} {asset.model}</div></div>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                            <button onClick={() => clearAssignedAsset(task, field)} title={t('ticket.removeDevice')} className="p-1 rounded-md bg-red-50 text-red-600 hover:bg-red-100"><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {/* Thu hồi thiết bị (resign) — chỉ untuk task thu hồi, bukan cấp thiết bị */}
                  {task.params?.devices && task.params.devices.length > 0 && task.taskType !== 'DEVICE' && (
                    <div className="text-xs text-red-600 mt-1">
                      {t('ticket.devicesToReturn')}: {task.params.devices.map((d: any) => {
                        const devType = d.type || d.assetType;
                        const phoneNumber = devType === 'desk_phone' ? (d.phoneNumber || d.extension) : '';
                        return `${deviceTypeLabel(devType)} ${d.code}${phoneNumber ? ` (${phoneNumber})` : ''}`;
                      }).join(', ')}
                    </div>
                  )}
                  {/* Thiết bị đã cấp (task "Cấp thiết bị") */}
                  {task.taskType === 'DEVICE' && task.params?.devices && task.params.devices.length > 0 && (
                    <div className="text-xs text-emerald-600 mt-1">
                      {t('ticket.devicesAssigned')}: {task.params.devices.map((d: any) => {
                        const phoneNumber = d.type === 'desk_phone' ? (d.phoneNumber || d.extension) : '';
                        return `${d.type} ${d.code}${phoneNumber ? ` (${phoneNumber})` : ''}`;
                      }).join(', ')}
                    </div>
                  )}
                  {/* Cấp thiết bị: IT chọn loại thiết bị (laptop/PC/màn hình) rồi chọn thiết bị cụ thể — chỉ untuk task "Cấp thiết bị" */}
                  {task.taskType === 'DEVICE' && task.status !== 'DONE' && (
                    <div className="mt-2">
                      <div className="text-[10px] font-semibold text-slate-500">{t('ticket.chooseDeviceTypes')}:</div>
                      <div className="flex flex-wrap gap-1.5 mt-0.5">
                        {(['laptop', 'pc', 'monitor'] as string[]).map(type => {
                          const active = (task.params?.deviceTypes || []).includes(type);
                          return (
                            <button
                              key={type}
                              onClick={() => toggleDeviceType(task, type)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                            >
                              {deviceTypeIcon(type)} {deviceTypeLabel(type)}
                            </button>
                          );
                        })}
                      </div>
                      {/* Chọn thiết bị cụ thể per loại đã chọn */}
                      {(task.params?.deviceTypes || []).length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-1.5">
                          {task.params.deviceTypes.map((type: string) => {
                            const chosen = (task.params?.devices || []).find((d: any) => d.type === type);
                            const availableDevices = devicesByType(type);
                            return (
                              <div key={type} className="relative" data-device-picker>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[11px] font-semibold text-slate-600">{deviceTypeLabel(type)}:</span>
                                  <div className="relative">
                                    <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
                                    <input
                                      value={deviceSearch[`${task.id}-${type}`] || ''}
                                      onFocus={() => setShowDeviceList(prev => ({ ...prev, [`${task.id}-${type}`]: true }))}
                                      onChange={e => setDeviceSearch(prev => ({ ...prev, [`${task.id}-${type}`]: e.target.value }))}
                                      placeholder={chosen ? `${t('ticket.selectedCode')}: ${chosen.code}` : `${t('ticket.selectDevice')} ${deviceTypeLabel(type)}...`}
                                      className="w-40 pl-7 pr-2 py-1 rounded-lg border border-slate-200 text-[11px] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                                    />
                                    {showDeviceList[`${task.id}-${type}`] && (
                                      <div className="absolute z-20 mt-1 w-48 bg-white border border-slate-200 rounded-lg shadow-lg max-h-32 overflow-y-auto">
                                        {availableDevices.length === 0 && <div className="p-1.5 text-[11px] text-slate-400">{t('ticket.noInventory').replace('{device}', deviceTypeLabel(type))}</div>}
                                        {availableDevices.filter(a => !deviceSearch[`${task.id}-${type}`] || a.code.toLowerCase().includes(deviceSearch[`${task.id}-${type}`].toLowerCase())).map(a => (
                                          <button key={a.id} onClick={() => handleSelectDeviceByType(task, type, a.id, a.code)} className="w-full text-left px-2.5 py-1.5 hover:bg-blue-50 flex items-center gap-1.5">
                                            {deviceTypeIcon(type)}
                                            <div><div className="text-[11px] font-semibold text-slate-800">{a.code}</div><div className="text-[9px] text-slate-400">{a.brand} {a.model}</div></div>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  {chosen && (
                                    <button
                                      onClick={() => handleRemoveDevice(task, type)}
                                      title={t('ticket.removeDevice')}
                                      className="p-1 rounded-md bg-red-50 text-red-600 hover:bg-red-100"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                  {/* Hiển thị thông tin bổ sung từ params (department hiển thị ở Thông tin cơ bản của ticket) */}
                  {task.params?.jobTitle && <div className="text-xs text-slate-500">{t('ticket.jobTitle')}: {task.params.jobTitle}</div>}
                  {task.params?.phone && <div className="text-xs text-slate-500">{t('ticket.phone')}: {task.params.phone}</div>}
                  {task.params?.startDate && <div className="text-xs text-slate-500">{t('ticket.startDate')}: {new Date(task.params.startDate).toLocaleDateString(language === 'vi' ? 'vi-VN' : 'en-US', { timeZone: 'Asia/Ho_Chi_Minh' })}</div>}
                  {task.result?.data?.passwordAvailable && task.result.data.credentialId && (
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-semibold text-slate-600">{t('ticket.mailbox')}: {task.result.data.email}</span>
                      {revealedCredential?.id === task.result.data.credentialId ? (
                        <>
                          <code className="rounded bg-amber-50 px-2 py-1 text-amber-800">{revealedCredential.password}</code>
                          <button onClick={() => void copyCredential(revealedCredential.password)} title={credentialCopied ? t('ticket.copiedPassword') : t('ticket.copyPassword')} className="p-1 rounded bg-slate-100 text-slate-600 hover:bg-slate-200">
                            {credentialCopied ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                          </button>
                          <button onClick={() => setRevealedCredential(null)} title={t('ticket.hidePassword')} className="p-1 rounded bg-slate-100 text-slate-600 hover:bg-slate-200"><EyeOff className="w-3.5 h-3.5" /></button>
                        </>
                      ) : (
                        <button onClick={() => handleRevealCredential(task.result.data.credentialId)} disabled={revealingCredentialId === task.result.data.credentialId} className="inline-flex items-center gap-1 rounded bg-amber-100 px-2 py-1 font-semibold text-amber-800 hover:bg-amber-200 disabled:opacity-50">
                          <Eye className="w-3.5 h-3.5" /> {revealingCredentialId === task.result.data.credentialId ? t('ticket.gettingPassword') : t('ticket.showPassword')}
                        </button>
                      )}
                    </div>
                  )}
                  {credentialError && task.result?.data?.passwordAvailable && (
                    <div className="mt-1 text-xs text-red-600">{credentialError}</div>
                  )}
                  {task.result?.data?.alreadyExists === true && (
                    <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <div className="font-semibold">{t('ticket.mailServerExists')}: {task.result.data.email}</div>
                      {task.result.data.nextEmail && <div className="mt-0.5">{t('ticket.nextCandidate')}: {task.result.data.nextEmail}. {t('ticket.createEmailViaWorkflow')}</div>}
                    </div>
                  )}
                  {task.result?.data?.mailingListDetails && (
                    <div className="mt-2 text-xs font-medium text-emerald-700">
                      {task.result.data.mailingListDetails}
                    </div>
                  )}
                  {['update_mailing_membership', 'add_email_to_group'].includes(task.action || '') &&
                    task.status === 'DONE' &&
                    Array.isArray(task.result?.data?.changes) &&
                    task.result.data.changes.map((change: { email: string; mailing: string }, index: number) => (
                      <div key={`${change.mailing}-${change.email}-${index}`} className="mt-1 text-xs font-medium text-emerald-700">
                        {t('ticket.mailingMembershipVerified')
                          .replace('{email}', change.email)
                          .replace('{mailing}', change.mailing)}
                      </div>
                    ))}
                  {task.result?.data?.requiresITAction === true && (
                    <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <div className="font-semibold">{t('ticket.verifyIdentity')}</div>
                      {task.result.data.requestedEmail && (
                        <div className="mt-0.5">
                          {t('ticket.ticketRequestedLabel')}: <span className="font-semibold">{task.result.data.requestedEmail}</span>
                        </div>
                      )}
                      {task.result.data.returnedEmail && (
                        <div className="mt-0.5">
                          {t('ticket.workflowReturnedLabel')}: <span className="font-semibold">{task.result.data.returnedEmail}</span>
                        </div>
                      )}
                      {task.result.data.message && <div className="mt-0.5">{task.result.data.message}</div>}
                      {task.result.data.existingAccount?.sAMAccountName && (
                        <div className="mt-0.5">
                          {t('ticket.accountExistsLabel')}: <span className="font-semibold">{task.result.data.existingAccount.sAMAccountName}</span>
                          {task.result.data.existingAccount.displayName ? ` — ${task.result.data.existingAccount.displayName}` : ''}
                        </div>
                      )}
                    </div>
                  )}
                  {task.result && task.result.error && !(task.action === 'update_mailing_membership' && task.status === 'PENDING') && <div className="text-xs text-red-500 mt-1">{translateKnownError(task.result.error, t) || task.result.error}</div>}
                  {groupedTasks?.flatMap(groupedTask => groupedTask.result?.error ? [{
                    id: groupedTask.id,
                    title: groupedTask.title,
                    error: groupedTask.result.error
                  }] : []).map(failure => (
                    <div key={failure.id} className="text-xs text-red-500 mt-1">
                      {failure.title}: {translateKnownError(failure.error, t) || failure.error}
                    </div>
                  ))}
                </div>
                <span className={`px-2 py-1 rounded-md text-xs font-medium ${taskStatusStyles[task.status] || taskStatusStyles.PENDING}`}>{t(`ticket.taskStatus.${task.status}`, task.status)}</span>
                {task.action === 'create_email' && task.result?.data?.alreadyExists === true && task.status !== 'RUNNING' && (
                  <button
                    onClick={() => handleVerifyMailbox(task.id)}
                    disabled={verifyingMailboxTaskId === task.id}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 disabled:opacity-50"
                    title={t('ticket.runNextEmail')}
                  >
                    <Play className="w-3.5 h-3.5" />
                    {verifyingMailboxTaskId === task.id ? t('ticket.creating') : t('ticket.createNextEmail')}
                  </button>
                )}
                {detail.status === 'IN_PROGRESS' &&
                  ['MANUAL', 'DEVICE'].includes(task.taskType) &&
                  task.status !== 'DONE' &&
                  (!isComputerSetupTask(task) || Boolean(task.params?.computerAssetId)) &&
                  (!isMonitorSetupTask(task) || Boolean(task.params?.monitorAssetId)) &&
                  (!isDeskPhoneSetupTask(task) || Boolean(task.params?.deskPhoneAssetId)) && (
                  <button onClick={() => onTaskDone(detail.id, task.id)} className="px-2 py-1 rounded-md bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">{t('ticket.confirmTaskDone')}</button>
                )}
                {editing && groupedTasks && (
                  <div className="flex flex-col gap-1">
                    {groupedTasks.map(groupedTask => (
                      <button
                        key={groupedTask.id}
                        onClick={() => onDeleteTask(detail.id, groupedTask.id)}
                        className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500"
                        title={groupedTask.title}
                      ><Trash2 className="w-4 h-4" /></button>
                    ))}
                  </div>
                )}
                {editing && !groupedTasks && (
                  <button onClick={() => onDeleteTask(detail.id, task.id)} className="p-1.5 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                )}
              </div>
            ))}
            {detail.tasks.length === 0 && <div className="text-center text-slate-400 text-sm py-4">{t('ticket.noTasks')}</div>}
          </div>

          {/* Add task — chỉ hiển thị khi bấm Edit */}
          {editing && (
            <div className="mt-3 p-3 rounded-lg border border-dashed border-slate-300">
              <div className="flex flex-wrap gap-2 items-center">
                <input value={newTaskTitle} onChange={e => { setNewTaskTitle(e.target.value); setNewTaskError(''); }} placeholder={t('ticket.addTaskTitle')} className="flex-1 min-w-[160px] px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                <select value={newTaskType} onChange={e => setNewTaskType(e.target.value as any)} className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                  <option value="MANUAL">{t('ticket.manualTask')}</option>
                  <option value="AUTO">{t('ticket.automaticTask')}</option>
                  <option value="DEVICE">{t('ticket.deviceTask')}</option>
                </select>
                {newTaskType === 'AUTO' && (
                  <select value={newTaskAction} onChange={e => { setNewTaskAction(e.target.value); setNewTaskError(''); }} className="px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    {autoActions.map(a => <option key={a} value={a}>{getTicketTaskAction(a, t)}</option>)}
                  </select>
                )}
                <button onClick={handleAddTask} className="flex items-center gap-1 px-3 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"><Plus className="w-4 h-4" /> {t('ticket.add')}</button>
              </div>
              {newTaskError && !(newTaskType === 'AUTO' && newTaskAction === 'add_email_to_group') && (
                <p className="mt-2 text-xs text-red-600">{newTaskError}</p>
              )}
              {newTaskType === 'AUTO' && newTaskAction === 'add_email_to_group' && (
                <div className="mt-3 space-y-2">
                  <div className="text-xs text-slate-500">
                    {currentOnboardingEmail
                      ? <>{t('ticket.currentOnboardingEmail')}: <span className="font-semibold text-slate-700">{currentOnboardingEmail}</span></>
                      : t('ticket.mailingGroupSearchHint')}
                  </div>
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                    <input
                      value={newTaskMailingSearch}
                      onChange={event => setNewTaskMailingSearch(event.target.value)}
                      placeholder={t('ticket.mailingGroupSearchPlaceholder')}
                      className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-200 text-sm"
                    />
                  </div>
                  {!onboardingCompanyId && <p className="text-xs text-red-600">{t('ticket.mailingGroupCompanyMissing')}</p>}
                  {newTaskMailingError && <p className="text-xs text-red-600">{newTaskMailingError}</p>}
                  {newTaskError && <p className="text-xs text-red-600">{newTaskError}</p>}
                  <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
                    {newTaskMailingLoading
                      ? <p className="p-3 text-xs text-slate-500">{t('mailing.loading')}</p>
                      : visibleNewTaskMailingLists.length
                        ? visibleNewTaskMailingLists.map(list => (
                          <label key={list.id} className="flex items-start gap-2 px-3 py-2 text-sm hover:bg-blue-50 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={newTaskMailingListIds.includes(list.id)}
                              onChange={event => {
                                setNewTaskMailingListIds(current => event.target.checked
                                  ? [...current, list.id]
                                  : current.filter(id => id !== list.id));
                                setNewTaskError('');
                              }}
                              className="mt-1"
                            />
                            <span className="min-w-0">
                              <span className="block font-medium text-slate-700">{list.name}</span>
                              <span className="block truncate text-xs text-slate-500">
                                {list.emailAddress}{list.departmentName ? ` · ${list.departmentName}` : list.companyName ? ` · ${list.companyName}` : ''}
                              </span>
                            </span>
                          </label>
                        ))
                        : <p className="p-3 text-xs text-slate-500">
                          {newTaskMailingSearch.trim() ? t('ticket.noMailingGroupsFound') : t('ticket.mailingGroupSearchHint')}
                        </p>}
                  </div>
                  <p className="text-[10px] text-slate-500">{t('ticket.mailingGroupSearchHint')}</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Notes — ghi chú công việc (luôn editable) */}
        <div className="px-5 py-4 border-t border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3"><ListChecks className="w-4 h-4 text-slate-500" /> {t('ticket.notes')}</h3>
          <textarea
            value={editNotes}
            onChange={e => setEditNotes(e.target.value)}
            rows={3}
            placeholder={t('ticket.notesPlaceholder')}
            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
          />
          <button
            onClick={() => onUpdate(detail.id, { notes: editNotes || undefined })}
            className="mt-2 flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700"
          >
            <CheckCircle2 className="w-3.5 h-3.5" /> {t('ticket.saveNotes')}
          </button>
        </div>

        {/* Audit */}
        <div className="px-5 py-4 border-t border-slate-100">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2 mb-3"><History className="w-4 h-4 text-slate-500" /> {t('ticket.auditHistory')}</h3>
          {auditHasMore && (
            <button
              type="button"
              onClick={loadOlderAudit}
              disabled={auditLoading}
              className="mb-2 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
            >
              {auditLoading ? t('ticket.loadingOlderHistory') : t('ticket.loadOlderHistory')}
            </button>
          )}
          {auditLoadError && <p className="mb-2 text-xs text-red-600">{auditLoadError}</p>}
          <div className="space-y-1.5 max-h-40 overflow-y-auto">
            {auditEntries.map(a => (
              <div key={a.id} className="flex items-start gap-2 text-xs">
                <span className="text-slate-400 whitespace-nowrap">{formatDate(a.timestamp)}</span>
                <span className="font-semibold text-slate-600 whitespace-nowrap">{a.action}</span>
                <span className="text-slate-500">{a.details}</span>
                {a.performedBy && <span className="text-slate-400">— {a.performedBy}</span>}
              </div>
            ))}
            {auditEntries.length === 0 && <div className="text-slate-400 text-sm">{t('ticket.noHistory')}</div>}
          </div>
        </div>
      </div>
    </div>
  );
};

// ===== Create Modal =====
interface CreateProps {
  onClose: () => void;
  onCreate: (data: Partial<Ticket> & { tasks?: Partial<TicketTask>[] }) => void;
  users: UserEmployee[];
  /** Tên người tạo mặc định (suy ra từ tài khoản đăng nhập / vai trò hiện tại). */
  defaultCreatedBy?: string;
}

export const TicketCreateModal: React.FC<CreateProps> = ({ onClose, onCreate, users, defaultCreatedBy = '' }) => {
  const { t } = useLanguage();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('USER');
  const [priority, setPriority] = useState('MEDIUM');
  const [assignedTo, setAssignedTo] = useState('');
  const [createdBy, setCreatedBy] = useState(defaultCreatedBy);
  const [relatedUserId, setRelatedUserId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [scheduledAt, setScheduledAt] = useState('');
  const [tasks, setTasks] = useState<Partial<TicketTask>[]>([]);
  const [assets, setAssets] = useState<{ laptops: any[]; pcs: any[]; monitors: any[] }>({ laptops: [], pcs: [], monitors: [] });
  const [deviceSearch, setDeviceSearch] = useState<Record<string, string>>({});
  const [showDeviceList, setShowDeviceList] = useState<Record<string, boolean>>({});

  useEffect(() => {
    api.getAgentAssets().then(data => setAssets({ laptops: data.laptops || [], pcs: data.pcs || [], monitors: data.monitors || [] })).catch(() => {});
  }, []);

  const updateTask = (i: number, patch: Partial<TicketTask>) => {
    setTasks(prev => prev.map((t, idx) => idx === i ? { ...t, ...patch } : t));
  };

  // Bật/off loại thiết bị cấp cho task "Cấp thiết bị"
  const toggleDeviceType = (i: number, type: string) => {
    const current = tasks[i]?.params?.deviceTypes || [];
    const exists = current.includes(type);
    const deviceTypes = exists ? current.filter((t: string) => t !== type) : [...current, type];
    const devices = (tasks[i]?.params?.devices || []).filter((device: any) => device.type !== type);
    updateTask(i, { params: { ...tasks[i]?.params, deviceTypes, devices } });
  };

  const relatedEmployee = users.find(user =>
    [user.id, user.employeeId, user.username].some(value =>
      value && value.toLowerCase() === relatedUserId.trim().toLowerCase()
    )
  );
  const ticketCompanyId = relatedEmployee?.companyId || '';
  const devicesByType = (type: string) => filterTicketDevicesByCompany(
    type === 'laptop' ? assets.laptops : type === 'pc' ? assets.pcs : assets.monitors,
    ticketCompanyId
  );

  const selectDevice = (i: number, type: string, asset: any) => {
    const devices = (tasks[i]?.params?.devices || []).filter((device: any) => device.type !== type);
    updateTask(i, { params: { ...tasks[i]?.params, devices: [...devices, { type, id: asset.id, code: asset.code }] } });
    setShowDeviceList(prev => ({ ...prev, [`${i}-${type}`]: false }));
    setDeviceSearch(prev => ({ ...prev, [`${i}-${type}`]: asset.code }));
  };

  const deviceTypeOptions = [
    { value: 'laptop', label: 'Laptop', icon: <Laptop className="w-3.5 h-3.5" /> },
    { value: 'pc', label: 'PC', icon: <HardDrive className="w-3.5 h-3.5" /> },
    { value: 'monitor', label: t('ticket.monitor'), icon: <Monitor className="w-3.5 h-3.5" /> }
  ];

  const handleSubmit = () => {
    if (!title.trim()) return;
    onCreate({
      title: title.trim(),
      description: description || undefined,
      category,
      priority,
      assignedTo: assignedTo || undefined,
      createdBy: createdBy || undefined,
      relatedUserId: relatedUserId || undefined,
      dueDate: dueDate ? new Date(dueDate).toISOString() : undefined,
      scheduledAt: scheduledAt ? new Date(scheduledAt).toISOString() : undefined,
      tasks: tasks.filter(t => t.title?.trim())
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4" onClick={onClose}>
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        <div className="p-5 border-b border-slate-100 flex items-center justify-between sticky top-0 bg-white rounded-t-2xl">
          <h2 className="text-lg font-bold text-slate-900 flex items-center gap-2"><TicketIcon className="w-5 h-5 text-blue-600" /> {t('ticket.createNewTitle')}</h2>
          <button onClick={onClose} className="p-2 rounded-lg hover:bg-slate-100 text-slate-400"><X className="w-5 h-5" /></button>
        </div>

        <div className="p-5 space-y-4">
          <div>
            <label className="text-xs font-semibold text-slate-600">{t('ticket.titleRequired')}</label>
            <input value={title} onChange={e => setTitle(e.target.value)} placeholder={t('ticket.titlePlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
          </div>
          <div>
            <label className="text-xs font-semibold text-slate-600">{t('ticket.descriptionLabel')}</label>
            <textarea value={description} onChange={e => setDescription(e.target.value)} rows={2} placeholder={t('ticket.descriptionPlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <div>
              <label className="text-xs font-semibold text-slate-600">{t('ticket.workCategory')}</label>
              <select value={category} onChange={e => setCategory(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                {['USER', 'SYSTEM', 'DEVICE', 'NETWORK', 'SOFTWARE', 'OTHER'].map(key => <option key={key} value={key}>{t(`ticket.category.${key}`)}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">{t('ticket.priorityLabel')}</label>
              <select value={priority} onChange={e => setPriority(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                {['LOW', 'MEDIUM', 'HIGH', 'URGENT'].map(key => <option key={key} value={key}>{t(`ticket.priority.${key}`)}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">{t('ticket.assigneeJob')}</label>
              <AdminAssigneeSelect value={assignedTo} onChange={setAssignedTo} />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">{t('ticket.createdBy')}</label>
              <input value={createdBy} onChange={e => setCreatedBy(e.target.value)} placeholder={t('ticket.creatorPlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">{t('ticket.relatedEmployee')}</label>
              <input value={relatedUserId} onChange={e => setRelatedUserId(e.target.value)} placeholder={t('ticket.relatedEmployeePlaceholder')} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">{t('ticket.dueDateFull')}</label>
              <input type="datetime-local" value={dueDate} onChange={e => setDueDate(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
            <div>
              <label className="text-xs font-semibold text-slate-600">{t('ticket.scheduledRun')}</label>
              <input type="datetime-local" value={scheduledAt} onChange={e => setScheduledAt(e.target.value)} className="mt-1 w-full px-3 py-2 rounded-lg border border-slate-200 text-sm" />
            </div>
          </div>

          {/* Tasks editor */}
          <div>
            <label className="text-xs font-semibold text-slate-600">{t('ticket.taskListTodo')}</label>
            <div className="mt-1 space-y-2">
              {tasks.map((task, i) => (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <input value={task.title} onChange={e => updateTask(i, { title: e.target.value })} className="flex-1 min-w-[140px] px-3 py-2 rounded-lg border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30" />
                  <select value={task.taskType} onChange={e => updateTask(i, { taskType: e.target.value as any })} className="px-2 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                    <option value="MANUAL">{t('ticket.manualTask')}</option><option value="AUTO">{t('ticket.automaticTask')}</option><option value="DEVICE">{t('ticket.deviceTask')}</option>
                  </select>
                  {task.taskType === 'AUTO' && (
                    <select value={task.action} onChange={e => updateTask(i, { action: e.target.value })} className="px-2 py-2 rounded-lg border border-slate-200 text-sm bg-white">
                      <option value="check_email_exists">{t('ticket.checkEmail')}</option>
                      <option value="create_email">{t('ticket.createEmail')}</option>
                      <option value="delete_email">{t('ticket.deleteEmail')}</option>
                      <option value="create_domain_user">{t('ticket.createDomainUser')}</option>
                      <option value="delete_domain_user">{t('ticket.deleteDomainUser')}</option>
                      <option value="update_user_info">{t('ticket.updateUser')}</option>
                    </select>
                  )}
                  <button onClick={() => setTasks(prev => prev.filter((_, idx) => idx !== i))} className="p-2 rounded-lg hover:bg-red-50 text-slate-400 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>

                  {/* Cấp thiết bị: chọn loại thiết bị (laptop, PC, màn hình) */}
                  {task.taskType === 'DEVICE' && (
                    <div className="w-full mt-1">
                      <div className="text-[10px] font-semibold text-slate-500">{t('ticket.chooseDeviceTypes')}</div>
                      <div className="flex flex-wrap gap-1.5 mt-0.5">
                        {deviceTypeOptions.map(opt => {
                          const active = (task.params?.deviceTypes || []).includes(opt.value);
                          return (
                            <button
                              key={opt.value}
                              onClick={() => toggleDeviceType(i, opt.value)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors ${active ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'}`}
                            >
                              {opt.icon} {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      {(task.params?.deviceTypes || []).length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-1.5">
                          {task.params.deviceTypes.map((type: string) => {
                            const chosen = (task.params?.devices || []).find((device: any) => device.type === type);
                            const key = `${i}-${type}`;
                            const search = deviceSearch[key] || '';
                            const availableDevices = devicesByType(type);
                            const matches = availableDevices.filter(asset => !search || asset.code.toLowerCase().includes(search.toLowerCase()));
                            return (
                              <div key={type} className="relative flex items-center gap-1">
                                <span className="text-[11px] font-semibold text-slate-600">{deviceTypeOptions.find(option => option.value === type)?.label}:</span>
                                <div className="relative">
                                  <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
                                  <input
                                    value={search}
                                    onFocus={() => setShowDeviceList(prev => ({ ...prev, [key]: true }))}
                                    onChange={e => { setDeviceSearch(prev => ({ ...prev, [key]: e.target.value })); setShowDeviceList(prev => ({ ...prev, [key]: true })); }}
                                    placeholder={chosen ? `${t('ticket.selectedCode')}: ${chosen.code}` : t('ticket.searchDevice')}
                                    className="w-40 pl-7 pr-2 py-1 rounded-lg border border-slate-200 text-[11px] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                                  />
                                  {showDeviceList[key] && (
                                    <div className="absolute z-20 mt-1 w-48 bg-white border border-slate-200 rounded-lg shadow-lg max-h-32 overflow-y-auto">
                                      {matches.length === 0 && <div className="p-1.5 text-[11px] text-slate-400">{!ticketCompanyId ? t('ticket.deviceCompanyRequired') : t('ticket.noDeviceFound')}</div>}
                                      {matches.map(asset => (
                                        <button key={asset.id} onClick={() => selectDevice(i, type, asset)} className="w-full text-left px-2.5 py-1.5 hover:bg-blue-50 flex items-center gap-1.5">
                                          {deviceTypeOptions.find(option => option.value === type)?.icon}
                                          <div><div className="text-[11px] font-semibold text-slate-800">{asset.code}</div><div className="text-[9px] text-slate-400">{asset.brand} {asset.model}</div></div>
                                        </button>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}
              <button onClick={() => setTasks(prev => [...prev, { title: '', taskType: 'MANUAL' }])} className="flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-700"><Plus className="w-4 h-4" /> {t('ticket.addTask')}</button>
            </div>
          </div>
        </div>

        <div className="p-5 border-t border-slate-100 flex justify-end gap-2">
          <button onClick={onClose} className="px-4 py-2 rounded-lg border border-slate-200 text-sm text-slate-600 hover:bg-slate-50">{t('ticket.cancel')}</button>
          <button onClick={handleSubmit} className="px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-bold hover:bg-blue-700">{t('ticket.createTicket')}</button>
        </div>
      </div>
    </div>
  );
};
