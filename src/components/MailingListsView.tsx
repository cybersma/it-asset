import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Check, Download, Loader2, Mail, Pencil, Plus, RefreshCw, Search, Settings, Trash2, X } from 'lucide-react';
import { Company, Department, MailingEmailSearchResult, MailingExternalEmail, MailingList, MailingListMember } from '../types';
import * as XLSX from 'xlsx';
import { api } from '../lib/api';
import { useLanguage } from '../providers/LanguageProvider';
import { useSystemSettings } from '../providers/SystemSettingsProvider';

interface Props {
  companies: Company[];
  departments: Department[];
  canEdit: boolean;
}

const getMailingEmailDiff = (serverEmails: string[], databaseEmails: string[]) => {
  const serverSet = new Set(serverEmails.map(email => email.trim().toLowerCase()));
  const databaseSet = new Set(databaseEmails.map(email => email.trim().toLowerCase()));
  return {
    toAdd: serverEmails.filter(email => !databaseSet.has(email.trim().toLowerCase())),
    missingFromServer: databaseEmails.filter(email => !serverSet.has(email.trim().toLowerCase()))
  };
};

export const MailingListsView: React.FC<Props> = ({ companies, departments, canEdit }) => {
  const { t } = useLanguage();
  const { defaultFilterCompanyId } = useSystemSettings();
  const [lists, setLists] = useState<MailingList[]>([]);
  const [externalEmails, setExternalEmails] = useState<MailingExternalEmail[]>([]);
  const [members, setMembers] = useState<MailingListMember[]>([]);
  const [selectedListId, setSelectedListId] = useState('');
  const [searchEmail, setSearchEmail] = useState('');
  const [mailingListQuery, setMailingListQuery] = useState('');
  const [searchResult, setSearchResult] = useState<MailingEmailSearchResult[] | null>(null);
  const [listName, setListName] = useState('');
  const [listAddress, setListAddress] = useState('');
  const [listScope, setListScope] = useState<'COMPANY' | 'DEPARTMENT'>('COMPANY');
  const [listCompanyId, setListCompanyId] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [isAddMemberFormOpen, setIsAddMemberFormOpen] = useState(false);
  const [memberEmailsInput, setMemberEmailsInput] = useState('');
  const [memberFormError, setMemberFormError] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberUserQuery, setMemberUserQuery] = useState('');
  const [memberUserResults, setMemberUserResults] = useState<MailingEmailSearchResult[]>([]);
  const [memberUserSearchDone, setMemberUserSearchDone] = useState(false);
  const [memberUserSearchBusy, setMemberUserSearchBusy] = useState(false);
  const [externalEmailInput, setExternalEmailInput] = useState('');
  const [externalNameInput, setExternalNameInput] = useState('');
  const [externalNotesInput, setExternalNotesInput] = useState('');
  const [isExternalFormOpen, setIsExternalFormOpen] = useState(false);
  const [editingListId, setEditingListId] = useState('');
  const [isListFormOpen, setIsListFormOpen] = useState(false);
  const [importingRemoteMailing, setImportingRemoteMailing] = useState(false);
  const [isListEditMode, setIsListEditMode] = useState(false);
  const [filterCompanyId, setFilterCompanyId] = useState(() =>
    defaultFilterCompanyId ||
    companies.find(company => company.status === 'ACTIVE')?.id ||
    'ALL'
  );
  const [filterDepartmentId, setFilterDepartmentId] = useState('ALL');
  const [editingExternalId, setEditingExternalId] = useState('');
  const [editingExternalMailingIds, setEditingExternalMailingIds] = useState<string[]>([]);
  const [editingSearchMember, setEditingSearchMember] = useState<MailingEmailSearchResult | null>(null);
  const [editingSearchMemberMailingIds, setEditingSearchMemberMailingIds] = useState<string[]>([]);
  const listFormRef = useRef<HTMLFormElement>(null);
  const externalFormRef = useRef<HTMLFormElement>(null);
  const [pendingDelete, setPendingDelete] = useState<
    | { type: 'list'; list: MailingList }
    | { type: 'member'; member: MailingListMember; list: MailingList }
    | { type: 'search-member'; email: string; displayName: string; list: MailingList }
    | { type: 'search-external'; email: string; displayName: string; externalEmailId: string }
    | { type: 'external'; email: MailingExternalEmail }
    | { type: 'missing-mailing'; mailing: { id: string; name: string; emailAddress: string; domain: string } }
    | null
  >(null);
  const [activeSection, setActiveSection] = useState<'groups' | 'external'>('groups');
  const [isSettingsMenuOpen, setIsSettingsMenuOpen] = useState(false);
  const settingsMenuRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const searchRequestId = useRef(0);
  const [notice, setNotice] = useState('');
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncPreview, setSyncPreview] = useState<{
    mailingListId: string;
    mailingAddress: string;
    emails: string[];
    databaseEmails: string[];
  } | null>(null);
  const [removeMissingMembers, setRemoveMissingMembers] = useState(false);
  const [syncAllPreview, setSyncAllPreview] = useState<{
    total: number;
    items: Array<{
      mailingListId: string;
      mailingName: string;
      mailingAddress: string;
      emails: string[];
      databaseEmails: string[];
      removeMissing?: boolean;
      error?: string;
      synced?: boolean;
    }>;
  } | null>(null);
  const [syncAllProgress, setSyncAllProgress] = useState<{
    completed: number;
    total: number;
    phase: 'preview' | 'confirm';
  } | null>(null);
  const [mailingSyncPreview, setMailingSyncPreview] = useState<{
    remoteMailings: Array<{ name: string; domain: string }>;
    newMailings: Array<{ name: string; domain: string; emailAddress: string }>;
    missingMailings: Array<{ id: string; name: string; emailAddress: string; domain: string }>;
  } | null>(null);
  const [mailingSyncBusy, setMailingSyncBusy] = useState(false);
  const [importedMailingReminder, setImportedMailingReminder] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isSettingsMenuOpen) return;

    const closeMenuOnOutsideClick = (event: PointerEvent) => {
      if (event.target instanceof Node && !settingsMenuRef.current?.contains(event.target)) {
        setIsSettingsMenuOpen(false);
      }
    };
    const closeMenuOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsSettingsMenuOpen(false);
    };

    document.addEventListener('pointerdown', closeMenuOnOutsideClick);
    document.addEventListener('keydown', closeMenuOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeMenuOnOutsideClick);
      document.removeEventListener('keydown', closeMenuOnEscape);
    };
  }, [isSettingsMenuOpen]);

  useEffect(() => {
    if (!groupCompanies.length) return;
    if (!groupCompanies.some(company => company.id === filterCompanyId)) {
      setFilterCompanyId(groupCompanies[0].id);
    }
  }, [companies, filterCompanyId]);

  const filteredLists = lists.filter(list =>
    (filterCompanyId === 'ALL' || list.companyId === filterCompanyId) &&
    (filterDepartmentId === 'ALL' || (list.scope === 'DEPARTMENT' && list.departmentId === filterDepartmentId)) &&
    (!mailingListQuery.trim() || `${list.name} ${list.emailAddress} ${list.companyName} ${list.departmentName}`.toLowerCase().includes(mailingListQuery.trim().toLowerCase()))
  );
  const companyScopedLists = lists.filter(list =>
    filterCompanyId === 'ALL' || list.companyId === filterCompanyId
  );
  const mailingNameCounts = new Map<string, number>();
  for (const list of lists) {
    const normalizedName = list.name.trim().toLowerCase();
    mailingNameCounts.set(normalizedName, (mailingNameCounts.get(normalizedName) || 0) + 1);
  }
  const displayMailingName = (list: Pick<MailingList, 'name' | 'emailAddress'>) =>
    (mailingNameCounts.get(list.name.trim().toLowerCase()) || 0) > 1
      ? `${list.name} · ${list.emailAddress}`
      : list.name;
  const selectedList = useMemo(
    () => filteredLists.find(list => list.id === selectedListId) || null,
    [filteredLists, selectedListId]
  );
  const companyLists = filteredLists.filter(list => list.scope === 'COMPANY');
  const departmentLists = filteredLists.filter(list => list.scope === 'DEPARTMENT');
  const activeCompanies = companies.filter(company => company.status === 'ACTIVE');
  const groupCompanies = activeCompanies;
  const selectedFilterCompany = activeCompanies.find(company => company.id === filterCompanyId);
  const filterDepartments = departments.filter(department =>
    department.status === 'ACTIVE' && (filterCompanyId === 'ALL' || department.companyId === filterCompanyId)
  );
  const listDepartments = departments.filter(department =>
    department.status === 'ACTIVE' && (!listCompanyId || department.companyId === listCompanyId)
  );
  const selectedCompany = companies.find(company => company.id === listCompanyId);
  const emailDomain = String(selectedCompany?.emailDomain || '').trim().replace(/^@/, '').toLowerCase();
  const mailingAlias = listName.trim().toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9._+-]/g, '')
    .replace(/^\.+|\.+$/g, '');
  const generatedListAddress = mailingAlias && emailDomain ? `${mailingAlias}@${emailDomain}` : '';
  const formListAddress = importingRemoteMailing ? listAddress : generatedListAddress;
  const filteredMembers = members.filter(member =>
    !memberSearch.trim() ||
    `${member.displayName} ${member.email} ${member.department || ''} ${member.status}`.toLowerCase().includes(memberSearch.trim().toLowerCase())
  );
  const filteredExternalEmails = externalEmails.filter(email =>
    (filterCompanyId === 'ALL' && filterDepartmentId === 'ALL') ||
    email.mailingListIds.some(id => filteredLists.some(list => list.id === id))
  );
  const syncDiff = syncPreview
    ? getMailingEmailDiff(syncPreview.emails, syncPreview.databaseEmails)
    : null;
  const editingExternalMailingLists = editingExternalId
    ? externalEmails.find(email => email.id === editingExternalId)?.mailingListIds || []
    : [];

  const loadLists = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [nextLists, nextExternalEmails] = await Promise.all([
        api.getMailingLists(),
        api.getMailingExternalEmails()
      ]);
      setLists(nextLists);
      setExternalEmails(nextExternalEmails);
      setSelectedListId(current => nextLists.some(list => list.id === current) ? current : nextLists[0]?.id || '');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t('mailing.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  const loadMembers = useCallback(async (listId: string) => {
    if (!listId) {
      setMembers([]);
      return;
    }
    try {
      setMembers(await api.getMailingListMembers(listId));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : t('mailing.error'));
    }
  }, [t]);

  useEffect(() => {
    void loadLists();
  }, [loadLists]);

  useEffect(() => {
    void loadMembers(selectedListId);
  }, [selectedListId, loadMembers]);

  useEffect(() => {
    const query = searchEmail.trim();
    const requestId = ++searchRequestId.current;
    if (!query) {
      setSearchResult(null);
      setSearchBusy(false);
      return;
    }

    setSearchResult(null);
    const timeoutId = window.setTimeout(async () => {
      setSearchBusy(true);
      setError('');
      try {
        const result = await api.searchMailingEmail(query, activeSection === 'groups' ? 'ALL' : 'EXTERNAL');
        if (searchRequestId.current === requestId) setSearchResult(result);
      } catch (searchError) {
        if (searchRequestId.current === requestId) {
          setError(searchError instanceof Error ? searchError.message : t('mailing.error'));
          setSearchResult(null);
        }
      } finally {
        if (searchRequestId.current === requestId) setSearchBusy(false);
      }
    }, 300);

    return () => window.clearTimeout(timeoutId);
  }, [searchEmail, activeSection, t]);

  useEffect(() => {
    if (selectedList && selectedList.id !== selectedListId) setSelectedListId(selectedList.id);
    else if (!selectedList && filteredLists.length) setSelectedListId(filteredLists[0].id);
    else if (!filteredLists.length && selectedListId) setSelectedListId('');
  }, [filteredLists, selectedList, selectedListId]);

  const runMutation = async (action: () => Promise<void>, successMessage?: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await action();
      await loadLists();
      if (selectedListId) await loadMembers(selectedListId);
      if (successMessage) setNotice(successMessage);
    } catch (mutationError) {
      setError(mutationError instanceof Error ? mutationError.message : t('mailing.error'));
    } finally {
      setBusy(false);
    }
  };

  const resetListForm = () => {
    setEditingListId('');
    setImportingRemoteMailing(false);
    setListName('');
    setListAddress('');
    setListScope('COMPANY');
    setListCompanyId('');
    setDepartmentId('');
    setIsListFormOpen(false);
  };

  const clearEmailSearch = () => {
    setSearchEmail('');
    setSearchResult(null);
  };

  const closeAddMemberForm = () => {
    setIsAddMemberFormOpen(false);
    setMemberFormError('');
  };

  const switchSection = (section: 'groups' | 'external') => {
    clearEmailSearch();
    closeAddMemberForm();
    setIsSettingsMenuOpen(false);
    setActiveSection(section);
  };

  const selectMailingList = (listId: string) => {
    clearEmailSearch();
    setSyncPreview(null);
    setRemoveMissingMembers(false);
    setMemberSearch('');
    closeAddMemberForm();
    setSelectedListId(listId);
  };

  const previewMemberSync = async () => {
    if (!selectedList || !canEdit) return;
    setSyncBusy(true);
    setError('');
    setSyncPreview(null);
    try {
      const preview = await api.previewMailingListMemberSync(selectedList.id);
      if (
        preview.mailingListId !== selectedList.id ||
        preview.mailingAddress.trim().toLowerCase() !== selectedList.emailAddress.trim().toLowerCase()
      ) {
        throw new Error(t('mailing.syncWrongList'));
      }
      setSyncPreview(preview);
      setRemoveMissingMembers(false);
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : t('mailing.syncError'));
    } finally {
      setSyncBusy(false);
    }
  };

  const confirmMemberSync = async () => {
    if (!syncPreview || !selectedList || syncPreview.mailingListId !== selectedList.id) return;
    setSyncBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await api.confirmMailingListMemberSync(
        syncPreview.mailingListId,
        syncPreview.emails,
        removeMissingMembers
      );
      setSyncPreview(null);
      setRemoveMissingMembers(false);
      await loadLists();
      await loadMembers(selectedList.id);
      setNotice(t('mailing.syncCompleted')
        .replace('{mailing}', displayMailingName(selectedList))
        .replace('{added}', String(result.addedCount))
        .replace('{removed}', String(result.removedCount))
        .replace('{total}', String(result.syncedCount)));
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : t('mailing.syncError'));
    } finally {
      setSyncBusy(false);
    }
  };

  const previewAllMemberSync = async () => {
    if (!canEdit || !companyScopedLists.length) return;
    setSyncBusy(true);
    setError('');
    setSyncPreview(null);
    setRemoveMissingMembers(false);
    setSyncAllPreview({ total: companyScopedLists.length, items: [] });
    setSyncAllProgress({ completed: 0, total: companyScopedLists.length, phase: 'preview' });

    const items: NonNullable<typeof syncAllPreview>['items'] = [];
    try {
      for (const [index, list] of companyScopedLists.entries()) {
        try {
          const preview = await api.previewMailingListMemberSync(list.id);
          if (
            preview.mailingListId !== list.id ||
            preview.mailingAddress.trim().toLowerCase() !== list.emailAddress.trim().toLowerCase()
          ) {
            throw new Error(t('mailing.syncWrongList'));
          }
          items.push({
            mailingListId: list.id,
            mailingName: list.name,
            mailingAddress: list.emailAddress,
            emails: preview.emails,
            databaseEmails: preview.databaseEmails,
            removeMissing: false
          });
        } catch (syncError) {
          items.push({
            mailingListId: list.id,
            mailingName: list.name,
            mailingAddress: list.emailAddress,
            emails: [],
            databaseEmails: [],
            error: syncError instanceof Error ? syncError.message : t('mailing.syncError')
          });
        }
        setSyncAllPreview({ total: companyScopedLists.length, items: [...items] });
        setSyncAllProgress({ completed: index + 1, total: companyScopedLists.length, phase: 'preview' });
      }
    } finally {
      setSyncBusy(false);
      setSyncAllProgress(null);
    }
  };

  const confirmAllMemberSync = async () => {
    if (!syncAllPreview) return;
    const pendingItems = syncAllPreview.items.filter(item => !item.error && !item.synced);
    if (!pendingItems.length) return;

    setSyncBusy(true);
    setError('');
    setSyncAllProgress({ completed: 0, total: pendingItems.length, phase: 'confirm' });
    const items = [...syncAllPreview.items];
    try {
      for (const [index, item] of pendingItems.entries()) {
        try {
          await api.confirmMailingListMemberSync(
            item.mailingListId,
            item.emails,
            Boolean(item.removeMissing)
          );
          item.synced = true;
          delete item.error;
        } catch (syncError) {
          item.error = syncError instanceof Error ? syncError.message : t('mailing.syncError');
        }
        setSyncAllPreview({ total: syncAllPreview.total, items: [...items] });
        setSyncAllProgress({ completed: index + 1, total: pendingItems.length, phase: 'confirm' });
      }

      await loadLists();
      if (selectedListId) await loadMembers(selectedListId);
      if (items.every(item => item.synced)) setSyncAllPreview(null);
    } finally {
      setSyncBusy(false);
      setSyncAllProgress(null);
    }
  };

  const toggleSyncAllRemoval = (mailingListId: string, checked: boolean) => {
    setSyncAllPreview(current => current ? {
      ...current,
      items: current.items.map(item =>
        item.mailingListId === mailingListId ? { ...item, removeMissing: checked } : item
      )
    } : null);
  };

  const previewMailingSync = async () => {
    if (!canEdit || !selectedFilterCompany) return;
    setMailingSyncBusy(true);
    setError('');
    setMailingSyncPreview(null);
    try {
      setMailingSyncPreview(await api.previewMailingListSync(selectedFilterCompany.id));
    } catch (syncError) {
      setError(syncError instanceof Error ? syncError.message : t('mailing.syncError'));
    } finally {
      setMailingSyncBusy(false);
    }
  };

  const startEditList = (list: MailingList) => {
    clearEmailSearch();
    setImportingRemoteMailing(false);
    setEditingListId(list.id);
    setListName(list.name);
    setListAddress(list.emailAddress);
    setListScope(list.scope);
    setListCompanyId(list.companyId);
    setDepartmentId(list.departmentId || '');
    setIsListFormOpen(true);
    setActiveSection('groups');
    setSelectedListId(list.id);
    requestAnimationFrame(() => listFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  const toggleListEditMode = () => {
    if (isListEditMode) {
      resetListForm();
      setIsListEditMode(false);
      return;
    }
    setIsListEditMode(true);
  };

  const submitList = async (event: React.FormEvent) => {
    event.preventDefault();
    const successMessage = editingListId
      ? t('mailing.listUpdated')
      : importingRemoteMailing
        ? t('mailing.listImported')
        : t('mailing.listCreated');
    await runMutation(async () => {
      const data = {
        name: listName,
        emailAddress: formListAddress,
        scope: listScope,
        companyId: listCompanyId,
        departmentId: listScope === 'DEPARTMENT' ? departmentId : editingListId ? '' : undefined
      };
      if (editingListId) {
        await api.updateMailingList(editingListId, data);
      } else if (importingRemoteMailing) {
        const imported = await api.importMailingList({
          name: listName,
          emailAddress: formListAddress,
          scope: listScope,
          companyId: listCompanyId,
          departmentId: listScope === 'DEPARTMENT' ? departmentId : undefined
        });
        setSelectedListId(imported.id);
        setImportedMailingReminder({ id: imported.id, name: imported.name });
        setMailingSyncPreview(current => current ? {
          ...current,
          newMailings: current.newMailings.filter(item =>
            item.name.toLowerCase() !== imported.name.toLowerCase() ||
            item.domain.toLowerCase() !== String(companies.find(company => company.id === imported.companyId)?.emailDomain || '').trim().replace(/^@/, '').toLowerCase()
          )
        } : null);
      } else {
        await api.createMailingList(data);
      }
      resetListForm();
    }, successMessage);
  };

  const submitMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedListId) return;
    const emails: string[] = [...new Set<string>(memberEmailsInput
      .split(/[\n,;]+/)
      .map(email => email.trim().toLowerCase())
      .filter(email => email.length > 0))];
    const invalidEmails = emails.filter(email => !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email));
    if (!emails.length || invalidEmails.length) {
      setMemberFormError(t('mailing.invalidMemberEmails').replace('{emails}', invalidEmails.join(', ') || ''));
      return;
    }

    const existingEmails = new Set(
      members
        .filter(member => member.mailingListId === selectedListId)
        .map(member => String(member.email || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const alreadyMemberEmails = emails.filter(email => existingEmails.has(email));
    const emailsToAdd = emails.filter(email => !existingEmails.has(email));
    if (!emailsToAdd.length) {
      setMemberFormError(
        t('mailing.memberAlreadyInGroup')
          .replace('{mailing}', selectedList ? displayMailingName(selectedList) : selectedListId)
          .replace('{emails}', alreadyMemberEmails.join(', '))
      );
      return;
    }

    setMemberFormError('');
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.addMailingListMember(selectedListId, {
        email: emailsToAdd.join('\n'),
        displayName: memberName
      });
      setMemberEmailsInput('');
      setMemberName('');
      closeAddMemberForm();
      await loadLists();
      await loadMembers(selectedListId);
      const mailingName = selectedList ? displayMailingName(selectedList) : selectedListId;
      setNotice(alreadyMemberEmails.length
        ? t('mailing.memberAddedSkippingDuplicates')
          .replace('{count}', String(emailsToAdd.length))
          .replace('{mailing}', mailingName)
          .replace('{addedEmails}', emailsToAdd.join(', '))
          .replace('{emails}', alreadyMemberEmails.join(', '))
        : t('mailing.memberAdded')
          .replace('{count}', String(emailsToAdd.length))
          .replace('{mailing}', mailingName)
          .replace('{emails}', emailsToAdd.join(', ')));
    } catch (addError) {
      setNotice('');
      setMemberFormError(addError instanceof Error ? addError.message : t('mailing.error'));
    } finally {
      setBusy(false);
    }
  };

  const searchEmployeesForMember = async () => {
    const query = memberUserQuery.trim();
    if (!query) {
      setError(t('mailing.searchMemberRequired'));
      return;
    }
    setMemberUserSearchBusy(true);
    setError('');
    try {
      const results = await api.searchMailingEmail(query, 'ALL');
      setMemberUserResults(results);
      setMemberUserSearchDone(true);
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : t('mailing.error'));
      setMemberUserResults([]);
      setMemberUserSearchDone(false);
    } finally {
      setMemberUserSearchBusy(false);
    }
  };

  const appendEmployeeEmail = (employee: MailingEmailSearchResult) => {
    const existingEmails = memberEmailsInput
      .split(/[\n,;]+/)
      .map(email => email.trim().toLowerCase())
      .filter(Boolean);
    const employeeEmail = String(employee.email || '').trim();
    if (employeeEmail && !existingEmails.includes(employeeEmail.toLowerCase())) {
      setMemberEmailsInput(current => `${current.trim()}${current.trim() ? '\n' : ''}${employeeEmail}`);
    }
    setMemberUserQuery('');
    setMemberUserResults([]);
    setMemberUserSearchDone(false);
  };

  const submitExternalEmail = async (event: React.FormEvent) => {
    event.preventDefault();
    const successMessage = editingExternalId ? t('mailing.externalUpdated') : t('mailing.externalCreated');
    await runMutation(async () => {
      await api.saveMailingExternalEmail({
        id: editingExternalId || undefined,
        email: externalEmailInput,
        displayName: externalNameInput,
        notes: externalNotesInput
      });
      setEditingExternalId('');
      setExternalEmailInput('');
      setExternalNameInput('');
      setExternalNotesInput('');
      setEditingExternalMailingIds([]);
      setIsExternalFormOpen(false);
    }, successMessage);
  };

  const removeSelectedExternalMailings = async () => {
    if (!editingExternalId || !editingExternalMailingIds.length) return;
    const externalEmail = externalEmails.find(item => item.id === editingExternalId);
    if (!externalEmail) return;
    const removedMailingsCount = editingExternalMailingIds.length;
    await runMutation(async () => {
      for (const mailingListId of editingExternalMailingIds) {
        const mailingList = lists.find(item => item.id === mailingListId);
        await api.removeMailingListMemberByEmail(mailingListId, externalEmail.email);
        setExternalEmails(current => current.map(item => item.id === editingExternalId
          ? {
            ...item,
            mailingListIds: item.mailingListIds.filter(id => id !== mailingListId),
            mailingLists: item.mailingLists.filter(name => name !== mailingList?.name)
          }
          : item
        ));
        setEditingExternalMailingIds(current => current.filter(id => id !== mailingListId));
      }
    }, t('mailing.memberRemovedFromGroups').replace('{count}', String(removedMailingsCount)).replace('{email}', externalEmail.email));
  };

  const exportMailingExcel = async (listsToExport = filteredLists) => {
    setError('');
    try {
      const workbook = XLSX.utils.book_new();
      if (activeSection === 'groups') {
        const memberGroups = await Promise.all(
          listsToExport.map(async list => ({ list, members: await api.getMailingListMembers(list.id) }))
        );
        const listRows = memberGroups.map(({ list, members: listMembers }) => ({
          [t('mailing.name')]: list.name,
          [t('mailing.address')]: list.emailAddress,
          [t('mailing.company')]: list.companyName || '',
          [t('mailing.department')]: list.departmentName || '',
          [t('mailing.scope')]: list.scope === 'COMPANY' ? t('mailing.companyLists') : t('mailing.departmentLists'),
          [t('mailing.members')]: listMembers.length
        }));
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(listRows), t('mailing.listsSheet'));

        const usedSheetNames = new Set<string>();
        for (const { list, members: listMembers } of memberGroups) {
          const baseName = list.name.replace(/[\\/?*[\]:]/g, '').replace(/^'+|'+$/g, '').slice(0, 31) || 'Mailing';
          let sheetName = baseName;
          let suffix = 2;
          while (usedSheetNames.has(sheetName.toLowerCase())) {
            const suffixText = ` (${suffix++})`;
            sheetName = `${baseName.slice(0, 31 - suffixText.length)}${suffixText}`;
          }
          usedSheetNames.add(sheetName.toLowerCase());

          const rows = [
            [t('mailing.name'), list.name],
            [t('mailing.address'), list.emailAddress],
            [t('mailing.company'), list.companyName || ''],
            [t('mailing.department'), list.departmentName || ''],
            [t('mailing.scope'), list.scope === 'COMPANY' ? t('mailing.companyLists') : t('mailing.departmentLists')],
            [t('mailing.members'), listMembers.length],
            [],
            [t('mailing.displayName'), t('mailing.email'), t('mailing.department'), t('mailing.status')],
            ...listMembers.map(member => [member.displayName, member.email, member.department || '', member.status])
          ];
          XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), sheetName);
        }
      } else {
        const emailRows = filteredExternalEmails.map(email => ({
          [t('mailing.email')]: email.email,
          [t('mailing.displayName')]: email.displayName,
          [t('mailing.notes')]: email.notes,
          [t('mailing.belongsTo')]: email.mailingLists.join(', ')
        }));
        XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(emailRows), t('mailing.externalSheet'));
      }
      XLSX.writeFile(workbook, `mailing_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (exportError) {
      setError(exportError instanceof Error ? exportError.message : t('mailing.exportError'));
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    if (target.type === 'list') {
      setBusy(true);
      setError('');
      setNotice('');
      try {
        const ticket = await api.createMailingListDeletionTicket(target.list.id);
        setNotice(t('mailing.deleteTicketCreated').replace('{code}', ticket.ticketCode));
      } catch (createError) {
        setError(createError instanceof Error ? createError.message : t('mailing.deleteTicketError'));
      } finally {
        setBusy(false);
      }
    } else if (target.type === 'member') {
      await runMutation(
        () => api.removeMailingListMember(target.list.id, target.member.id).then(() => undefined),
        t('mailing.memberRemoved')
          .replace('{email}', target.member.email || target.member.displayName)
          .replace('{mailing}', displayMailingName(target.list))
      );
    } else if (target.type === 'search-member') {
      await runMutation(async () => {
        await api.removeMailingListMemberByEmail(target.list.id, target.email);
        if (searchEmail.trim()) setSearchResult(await api.searchMailingEmail(searchEmail, 'ALL'));
      }, t('mailing.memberRemoved')
        .replace('{email}', target.email)
        .replace('{mailing}', displayMailingName(target.list)));
    } else if (target.type === 'search-external') {
      await runMutation(async () => {
        await api.deleteMailingExternalEmail(target.externalEmailId);
        if (searchEmail.trim()) setSearchResult(await api.searchMailingEmail(searchEmail, 'EXTERNAL'));
      }, t('mailing.externalDeleted').replace('{email}', target.email));
    } else if (target.type === 'missing-mailing') {
      setBusy(true);
      setError('');
      setNotice('');
      try {
        const deleted = await api.cleanupMissingMailingList(target.mailing.id);
        setMailingSyncPreview(current => current
          ? { ...current, missingMailings: current.missingMailings.filter(item => item.id !== deleted.id) }
          : current);
        setNotice(t('mailing.missingMailingCleaned').replace('{mailing}', deleted.emailAddress));
        await loadLists();
      } catch (cleanupError) {
        setError(cleanupError instanceof Error ? cleanupError.message : t('mailing.cleanupMissingError'));
      } finally {
        setBusy(false);
      }
    } else {
      await runMutation(
        () => api.deleteMailingExternalEmail(target.email.id).then(() => undefined),
        t('mailing.externalDeleted').replace('{email}', target.email.email)
      );
    }
  };

  const startEditExternal = (email: MailingExternalEmail) => {
    setEditingExternalId(email.id);
    setExternalEmailInput(email.email);
    setExternalNameInput(email.displayName);
    setExternalNotesInput(email.notes);
    setEditingExternalMailingIds([]);
    setIsExternalFormOpen(true);
    setActiveSection('external');
    requestAnimationFrame(() => externalFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  };

  const startEditSearchMember = (member: MailingEmailSearchResult) => {
    setEditingSearchMember(member);
    setEditingSearchMemberMailingIds([]);
  };

  const saveSearchMemberMailings = async () => {
    if (!editingSearchMember) return;
    const removedMailingsCount = editingSearchMemberMailingIds.length;
    const email = editingSearchMember.email;
    await runMutation(async () => {
      for (const mailingListId of editingSearchMemberMailingIds) {
        await api.removeMailingListMemberByEmail(mailingListId, editingSearchMember.email);
        setSearchResult(current => current?.map(result =>
          String(result.email || '').toLowerCase() === String(editingSearchMember.email || '').toLowerCase()
            ? { ...result, mailingLists: result.mailingLists.filter(list => list.id !== mailingListId) }
            : result
        ) || null);
        setEditingSearchMemberMailingIds(current => current.filter(id => id !== mailingListId));
      }
      setEditingSearchMember(null);
      setEditingSearchMemberMailingIds([]);
    }, t('mailing.memberRemovedFromGroups').replace('{count}', String(removedMailingsCount)).replace('{email}', email));
  };

  const cancelSearchMemberEdit = () => {
    setEditingSearchMember(null);
    setEditingSearchMemberMailingIds([]);
  };

  const cancelExternalEdit = () => {
    setEditingExternalId('');
    setExternalEmailInput('');
    setExternalNameInput('');
    setExternalNotesInput('');
    setEditingExternalMailingIds([]);
    setIsExternalFormOpen(false);
  };

  if (loading) {
    return <div className="p-8 text-center text-sm text-slate-500">{t('mailing.loading')}</div>;
  }

  return (
    <div className="space-y-5 p-4 md:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-800">
            <Mail className="h-5 w-5 text-blue-600" />{t('mailing.title')}
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded border border-blue-100 bg-blue-50 px-2.5 py-1 text-[10px] font-bold uppercase text-blue-700">
            {t('mailing.companyCount')}: {companyLists.length}
          </span>
          <span className="rounded border border-slate-100 bg-slate-50 px-2.5 py-1 text-[10px] font-bold uppercase text-slate-700">
            {t('mailing.departmentCount')}: {departmentLists.length}
          </span>
          {groupCompanies.map(company => (
            <button
              key={company.id}
              type="button"
              aria-pressed={activeSection === 'groups' && filterCompanyId === company.id}
              onClick={() => {
                switchSection('groups');
                setFilterCompanyId(company.id);
                setFilterDepartmentId('ALL');
                setSyncPreview(null);
                setSyncAllPreview(null);
                setMailingSyncPreview(null);
              }}
              className={`rounded-lg px-3 py-2 text-sm font-medium ${activeSection === 'groups' && filterCompanyId === company.id ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}
            >
              {company.code}
            </button>
          ))}
          <button onClick={() => switchSection('external')} className={`rounded-lg px-3 py-2 text-sm font-medium ${activeSection === 'external' ? 'bg-blue-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200'}`}>
            {t('mailing.externalTab')}
          </button>
          {(canEdit || (activeSection === 'groups' ? filteredLists.length > 0 : filteredExternalEmails.length > 0)) && (
            <div className="relative" ref={settingsMenuRef}>
              <button
                type="button"
                aria-expanded={isSettingsMenuOpen}
                aria-haspopup="menu"
                onClick={() => setIsSettingsMenuOpen(open => !open)}
                className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${isSettingsMenuOpen ? 'bg-slate-100 text-slate-800' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'}`}
              >
                <Settings className="h-4 w-4" />{t('mailing.settings')}
                {selectedFilterCompany?.emailDomain && (
                  <span className="max-w-40 truncate text-[10px] opacity-75">{selectedFilterCompany.emailDomain}</span>
                )}
              </button>
              {isSettingsMenuOpen && (
                <div role="menu" className="absolute right-0 top-full z-40 mt-2 min-w-56 space-y-1 rounded-xl border border-slate-200 bg-white p-2 shadow-xl">
                  {activeSection === 'groups' && canEdit && (
                    <>
                      <button
                        role="menuitem"
                        onClick={() => {
                          resetListForm();
                          setListCompanyId(filterCompanyId === 'ALL' ? '' : filterCompanyId);
                          setIsListFormOpen(true);
                          setIsSettingsMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <Plus className="h-4 w-4" />{t('mailing.createShort')}
                      </button>
                      <button
                        role="menuitem"
                        onClick={() => {
                          toggleListEditMode();
                          setIsSettingsMenuOpen(false);
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                      >
                        <Pencil className="h-4 w-4" />{isListEditMode ? t('mailing.doneShort') : t('mailing.editShort')}
                      </button>
                      <button
                        role="menuitem"
                        disabled={busy || syncBusy || mailingSyncBusy}
                        onClick={() => {
                          setIsSettingsMenuOpen(false);
                          void previewMailingSync();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {mailingSyncBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                        {t('mailing.syncMailing')}
                      </button>
                      <button
                        role="menuitem"
                        disabled={busy || syncBusy || mailingSyncBusy || companyScopedLists.length === 0}
                        onClick={() => {
                          setIsSettingsMenuOpen(false);
                          void previewAllMemberSync();
                        }}
                        className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                      >
                        {syncBusy && syncAllProgress?.phase === 'preview' ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                        {t('mailing.syncAll')} ({companyScopedLists.length})
                      </button>
                    </>
                  )}
                  {activeSection === 'external' && canEdit && (
                    <button
                      role="menuitem"
                      onClick={() => {
                        cancelExternalEdit();
                        setIsExternalFormOpen(true);
                        setIsSettingsMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Plus className="h-4 w-4" />{t('mailing.addExternal')}
                    </button>
                  )}
                  <button
                    role="menuitem"
                    disabled={activeSection === 'groups' ? filteredLists.length === 0 : filteredExternalEmails.length === 0}
                    onClick={() => {
                      setIsSettingsMenuOpen(false);
                      void exportMailingExcel();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    <Download className="h-4 w-4" />{activeSection === 'groups' ? t('mailing.exportAll') : t('mailing.exportExcel')}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </header>

      <div className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:grid-cols-[minmax(0,1fr)_minmax(130px,0.55fr)]">
        <div className="relative min-w-0">
          {searchBusy
            ? <Loader2 className="absolute left-3 top-2.5 h-4 w-4 animate-spin text-slate-400" />
            : <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />}
          <input value={searchEmail} onChange={event => setSearchEmail(event.target.value)} placeholder={t('mailing.searchEmail')} className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-400" />
        </div>
        <select value={filterDepartmentId} onChange={event => setFilterDepartmentId(event.target.value)} className="min-w-0 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
          <option value="ALL">{t('mailing.allDepartments')}</option>
          {filterDepartments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select>
      </div>

      {error && !isAddMemberFormOpen && <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {notice && <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

      {importedMailingReminder && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-100 bg-sky-50 px-3 py-2 text-sm text-sky-800">
          <span>{t('mailing.importedNeedsMembers').replace('{mailing}', importedMailingReminder.name)}</span>
          <button
            type="button"
            onClick={() => {
              selectMailingList(importedMailingReminder.id);
              setImportedMailingReminder(null);
            }}
            className="rounded-md px-2 py-1 text-xs font-semibold text-sky-800 hover:bg-sky-100"
          >
            {t('mailing.selectToSyncMembers')}
          </button>
        </div>
      )}

      {mailingSyncPreview && (
        <section className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/60 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold text-emerald-950">{t('mailing.syncMailingPreviewTitle')}</h2>
              <p className="mt-1 text-xs text-emerald-900">
                {t('mailing.syncMailingPreviewCounts')
                  .replace('{remote}', String(mailingSyncPreview.remoteMailings.length))
                  .replace('{new}', String(mailingSyncPreview.newMailings.length))
                  .replace('{missing}', String(mailingSyncPreview.missingMailings.length))}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMailingSyncPreview(null)}
              aria-label={t('mailing.cancel')}
              className="rounded p-1 text-emerald-900 hover:bg-emerald-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {mailingSyncPreview.missingMailings.length > 0 && (
            <div role="alert" className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="font-semibold">{t('mailing.notOnMailServer')}</p>
              <p className="mt-1 text-xs">{t('mailing.missingMailingDescription')}</p>
              <ul className="mt-2 space-y-1 text-xs">
                {mailingSyncPreview.missingMailings.map(item => (
                  <li key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-white/70 px-2 py-1.5">
                    <span>{item.name} ({item.emailAddress})</span>
                    <button
                      type="button"
                      disabled={busy || mailingSyncBusy}
                      onClick={() => setPendingDelete({ type: 'missing-mailing', mailing: item })}
                      className="rounded border border-amber-300 px-2 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
                    >
                      {t('mailing.cleanupMissingMailing')}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {mailingSyncPreview.newMailings.length > 0 ? (
            <div className="rounded-lg border border-emerald-200 bg-white p-3">
              <p className="text-sm font-semibold text-slate-800">{t('mailing.newMailingsFound')}</p>
              <div className="mt-2 space-y-2">
                {mailingSyncPreview.newMailings.map(({ name, domain, emailAddress }) => (
                  <div key={`${name}:${domain}`} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2">
                    <span className="text-sm text-slate-800">{name} <span className="text-slate-500">· {emailAddress}</span></span>
                    <button
                      type="button"
                      onClick={() => {
                        resetListForm();
                        setListName(name);
                        setListAddress(emailAddress);
                        setListScope('COMPANY');
                        setListCompanyId(activeCompanies.find(company =>
                          company.emailDomain.trim().replace(/^@/, '').toLowerCase() === domain.toLowerCase()
                        )?.id || '');
                        setImportingRemoteMailing(true);
                        setIsListFormOpen(true);
                      }}
                      className="rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                    >
                      {t('mailing.addDiscoveredMailing')}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ) : mailingSyncPreview.missingMailings.length === 0 ? (
            <p className="text-sm text-emerald-900">{t('mailing.mailingListsInSync')}</p>
          ) : null}
        </section>
      )}

      {syncAllPreview && (
        <section className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-amber-950">{t('mailing.syncAllPreviewTitle')}</h2>
              <p className="mt-1 text-sm text-amber-900">
                {t('mailing.syncAllPreviewDescription')
                  .replace('{ready}', String(syncAllPreview.items.filter(item => !item.error).length))
                  .replace('{total}', String(syncAllPreview.total))
                  .replace('{emails}', String(syncAllPreview.items.filter(item => !item.error).reduce((count, item) => count + item.emails.length, 0)))}
              </p>
              <p className="mt-1 text-xs text-amber-800">{t('mailing.syncAllWarning')}</p>
              {syncAllProgress && (
                <p className="mt-2 flex items-center gap-2 text-xs font-semibold text-blue-800" role="status">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  {t(syncAllProgress.phase === 'preview' ? 'mailing.syncAllPreviewProgress' : 'mailing.syncAllConfirmProgress')
                    .replace('{completed}', String(syncAllProgress.completed))
                    .replace('{total}', String(syncAllProgress.total))}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setSyncAllPreview(null)}
              disabled={syncBusy}
              aria-label={t('mailing.cancel')}
              className="rounded p-1 text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
            {syncAllPreview.items.map(item => {
              const diff = getMailingEmailDiff(item.emails, item.databaseEmails);
              return (
              <details key={item.mailingListId} className="rounded-lg border border-amber-200 bg-white">
                <summary className="flex cursor-pointer flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                  <span className="font-medium text-slate-800">{item.mailingName} <span className="font-normal text-slate-500">· {item.mailingAddress}</span></span>
                  <span className={item.error ? 'text-rose-700' : item.synced ? 'text-emerald-700' : 'text-slate-600'}>
                    {item.error
                      ? t('mailing.syncAllFailed')
                      : item.synced
                        ? t('mailing.syncAllSynced')
                        : t('mailing.syncAllDiffCounts')
                          .replace('{add}', String(diff.toAdd.length))
                          .replace('{remove}', String(diff.missingFromServer.length))}
                  </span>
                </summary>
                <div className="border-t border-slate-100 px-3 py-2 text-xs text-slate-700">
                  {item.error
                    ? <p role="alert" className="text-rose-700">{item.error}</p>
                    : (
                      <div className="grid gap-3 md:grid-cols-2">
                              <div>
                                <div className="mb-1 font-semibold text-emerald-800">
                                  {t('mailing.syncAdditionsTitle').replace('{count}', String(diff.toAdd.length))}
                                </div>
                                <div className="max-h-24 space-y-0.5 overflow-y-auto">
                                  {diff.toAdd.length
                                    ? diff.toAdd.map(email => <div key={email}>{email}</div>)
                                    : <p className="text-slate-500">{t('mailing.syncNoAdditions')}</p>}
                                </div>
                              </div>
                              <div>
                                <div className="mb-1 font-semibold text-rose-800">
                                  {t('mailing.syncRemovalsTitle').replace('{count}', String(diff.missingFromServer.length))}
                                </div>
                                <div className="max-h-24 space-y-0.5 overflow-y-auto">
                                  {diff.missingFromServer.length
                                    ? diff.missingFromServer.map(email => <div key={email}>{email}</div>)
                                    : <p className="text-slate-500">{t('mailing.syncNoRemovals')}</p>}
                                </div>
                                {diff.missingFromServer.length > 0 && !item.synced && (
                                  <label className="mt-2 flex cursor-pointer items-start gap-2 text-rose-800">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(item.removeMissing)}
                                      disabled={syncBusy}
                                      onChange={event => toggleSyncAllRemoval(item.mailingListId, event.target.checked)}
                                      className="mt-0.5"
                                    />
                                    <span>{t('mailing.syncDeleteMissingPrompt')}</span>
                                  </label>
                                )}
                              </div>
                              {!item.emails.length && (
                                <p className="text-amber-800 md:col-span-2">{t('mailing.syncEmptyWarning')}</p>
                              )}
                            </div>
                    )}
                </div>
              </details>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setSyncAllPreview(null)}
              disabled={syncBusy}
              className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
            >
              {t('mailing.cancel')}
            </button>
            <button
              type="button"
              onClick={() => void confirmAllMemberSync()}
              disabled={syncBusy || !syncAllPreview.items.some(item => !item.error && !item.synced)}
              className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
            >
              {syncBusy && syncAllProgress?.phase === 'confirm'
                ? <Loader2 className="h-3.5 w-3.5 animate-spin" />
                : <Check className="h-3.5 w-3.5" />}
              {t('mailing.confirmSyncAll')}
            </button>
          </div>
        </section>
      )}

      {searchResult && (
        <section className="rounded-xl border border-blue-100 bg-blue-50/60 p-4">
          <div className="flex items-center justify-between gap-3">
            <div className="font-semibold text-slate-800">{t('mailing.searchMatches').replace('{count}', String(searchResult.length))}</div>
            <button
              type="button"
              onClick={clearEmailSearch}
              aria-label={t('mailing.closeSearchResults')}
              title={t('mailing.closeSearchResults')}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-blue-50"
            >
              <X className="h-4 w-4" />
              {t('mailing.closeSearchResults')}
            </button>
          </div>
          {searchResult.length ? (
            <div className="mt-3 max-h-96 space-y-2 overflow-y-auto">
              {searchResult.map((match, index) => (
                <article key={`${match.type}:${match.email}:${index}`} className="rounded-lg border border-blue-100 bg-white p-3">
                  <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
                    <span className="font-semibold text-slate-800">{match.displayName}</span>
                    <span className="text-sm text-slate-600">{match.email}</span>
                    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600">
                      {match.type === 'EMPLOYEE' ? t('mailing.internal') : t('mailing.external')}
                    </span>
                    {canEdit && match.type === 'EXTERNAL' && (
                      <button
                        type="button"
                        onClick={() => setPendingDelete({
                          type: 'search-external',
                          email: match.email,
                          displayName: match.displayName,
                          externalEmailId: match.id
                        })}
                        aria-label={t('mailing.deleteExternalSearchResult').replace('{email}', match.email)}
                        title={t('mailing.deleteExternalSearchResult').replace('{email}', match.email)}
                        className="ml-auto rounded-full p-1 text-slate-500 hover:bg-rose-100 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {match.type === 'EMPLOYEE'
                    ? <p className="mt-1 text-xs text-slate-500">{[match.employeeId, match.department, match.status].filter(Boolean).join(' · ')}</p>
                    : match.notes && <p className="mt-1 text-xs text-slate-500">{match.notes}</p>}
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-slate-700">{t('mailing.belongsTo')}</div>
                    {canEdit && match.type === 'EMPLOYEE' && match.mailingLists.length > 0 && (
                      <button
                        type="button"
                        onClick={() => startEditSearchMember(match)}
                        className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50"
                      >
                        <Pencil className="h-3.5 w-3.5" />{t('mailing.editMemberGroups')}
                      </button>
                    )}
                  </div>
                  {match.mailingLists.length
                    ? <div className="mt-1 flex flex-wrap gap-2">{match.mailingLists.map(list => {
                      return (
                        <span key={list.id} className="inline-flex items-center gap-2 rounded-lg border border-blue-100 bg-blue-50 py-1 pl-3 pr-1 text-xs text-slate-700">
                          {displayMailingName(list)}{list.departmentName ? ` · ${list.departmentName}` : ''}
                        </span>
                      );
                    })}</div>
                    : <p className="mt-1 text-xs text-slate-500">{t('mailing.noMailingMatches')}</p>}
                </article>
              ))}
            </div>
          ) : (
            <p className="mt-2 text-sm text-slate-500">{t('mailing.noResults')}</p>
          )}
        </section>
      )}

      {activeSection === 'groups' ? (
        <div className="grid gap-5 xl:h-[calc(60vh+150px)] xl:grid-cols-[minmax(250px,0.8fr)_minmax(0,1.6fr)]">
          <aside className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm xl:h-full">
            <div className="flex min-h-[65px] items-center border-b border-slate-100 px-4 py-3">
              <h2 className="font-semibold text-slate-800">{t('mailing.groupsTab')}</h2>
            </div>
            <div className="border-b border-slate-100 p-4">
              <div className="relative">
                <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  value={mailingListQuery}
                  onChange={event => setMailingListQuery(event.target.value)}
                  placeholder={t('mailing.searchList')}
                  className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm outline-none focus:border-blue-400"
                />
              </div>
            </div>
            {canEdit && isListFormOpen && (
              <form ref={listFormRef} onSubmit={submitList} className="m-3 space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-semibold text-slate-800">{editingListId ? t('mailing.editList') : importingRemoteMailing ? t('mailing.importDiscoveredMailing') : t('mailing.addList')}</h2>
                <button
                  type="button"
                  onClick={resetListForm}
                  disabled={busy}
                  aria-label={t('mailing.cancel')}
                  className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
                {importingRemoteMailing && <p className="text-xs text-slate-600">{t('mailing.importDiscoveredDescription')}</p>}
                <input required value={listName} onChange={event => setListName(event.target.value)} placeholder={t('mailing.name')} readOnly={importingRemoteMailing} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm read-only:bg-slate-50" />
                <input required type="email" value={formListAddress} readOnly className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm read-only:text-slate-700" placeholder={t('mailing.address')} />
                {!importingRemoteMailing && <p className="-mt-2 text-xs text-slate-500">{emailDomain ? t('mailing.addressAutoGenerated') : t('mailing.companyDomainRequired')}</p>}
                <select required value={listCompanyId} onChange={event => { setListCompanyId(event.target.value); setDepartmentId(''); }} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                  <option value="">{t('mailing.company')}</option>
                  {activeCompanies.map(company => <option key={company.id} value={company.id}>{company.name}</option>)}
                </select>
                <select value={listScope} onChange={event => setListScope(event.target.value as 'COMPANY' | 'DEPARTMENT')} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                  <option value="COMPANY">{t('mailing.companyLists')}</option>
                  <option value="DEPARTMENT">{t('mailing.departmentLists')}</option>
                </select>
                {listScope === 'DEPARTMENT' && (
                  <select required value={departmentId} onChange={event => setDepartmentId(event.target.value)} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                    <option value="">{t('mailing.department')}</option>
                    {listDepartments.map(department => <option key={department.id} value={department.id}>{department.name}</option>)}
                  </select>
                )}
                <div className="flex gap-2">
                  <button disabled={busy || !formListAddress} className="flex flex-1 items-center justify-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {editingListId ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    {editingListId ? t('mailing.save') : t('mailing.addList')}
                  </button>
                  <button type="button" onClick={resetListForm} disabled={busy} className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">{t('mailing.cancel')}</button>
                </div>
              </form>
            )}
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-3">
              {!filteredLists.length && <div className="rounded-xl border border-dashed border-slate-300 p-5 text-sm text-slate-500">{lists.length ? t('mailing.noFilteredLists') : t('mailing.noLists')}</div>}
              {companyLists.length > 0 && <ListSection title={t('mailing.companyLists')} lists={companyLists} selectedId={selectedListId} canEdit={canEdit} editMode={isListEditMode} displayMailingName={displayMailingName} onSelect={selectMailingList} onEdit={startEditList} onDelete={list => setPendingDelete({ type: 'list', list })} />}
              {departmentLists.length > 0 && <ListSection title={t('mailing.departmentLists')} lists={departmentLists} selectedId={selectedListId} canEdit={canEdit} editMode={isListEditMode} displayMailingName={displayMailingName} onSelect={selectMailingList} onEdit={startEditList} onDelete={list => setPendingDelete({ type: 'list', list })} />}
            </div>
          </aside>

          <section className="min-w-0 rounded-xl border border-slate-200 bg-white shadow-sm xl:h-full">
            {selectedList ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 p-4">
                  <div>
                    <h2 className="font-semibold text-slate-800">{displayMailingName(selectedList)}</h2>
                    <p className="text-sm text-slate-500">{selectedList.emailAddress}{selectedList.departmentName ? ` · ${selectedList.departmentName}` : ''}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="rounded-full bg-slate-100 px-3 py-1 text-xs text-slate-600">{members.length} {t('mailing.members')}</span>
                    {canEdit && (
                      <button
                        onClick={() => {
                          setMemberFormError('');
                          setIsAddMemberFormOpen(true);
                        }}
                        className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
                      >
                        <Plus className="h-3.5 w-3.5" />{t('mailing.addShort')}
                      </button>
                    )}
                    {canEdit && (
                      <button
                        onClick={() => void previewMemberSync()}
                        disabled={busy || syncBusy}
                        className="flex items-center gap-1.5 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {syncBusy && !syncPreview ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                        {t('mailing.syncMembers')}
                      </button>
                    )}
                    <button
                      onClick={() => void exportMailingExcel([selectedList])}
                      disabled={syncBusy || busy}
                      className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Download className="h-3.5 w-3.5" />{t('mailing.exportOne')}
                    </button>
                  </div>
                </div>
                {syncPreview && syncPreview.mailingListId === selectedList.id && (
                  <div className="border-b border-amber-100 bg-amber-50/70 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-semibold text-amber-900">{t('mailing.syncPreviewTitle')}</h3>
                        <p className="mt-1 text-xs text-amber-800">
                          {t('mailing.syncPreviewDescription')
                            .replace('{count}', String(syncPreview.emails.length))
                            .replace('{databaseCount}', String(syncPreview.databaseEmails.length))
                            .replace('{mailing}', syncPreview.mailingAddress)}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setSyncPreview(null)}
                        disabled={syncBusy}
                        aria-label={t('mailing.cancel')}
                        className="rounded p-1 text-amber-800 hover:bg-amber-100 disabled:opacity-50"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                    {syncDiff && (
                      <div className="mt-3 grid gap-3 md:grid-cols-2">
                        <div className="min-w-0">
                          <h4 className="mb-1 text-xs font-semibold text-emerald-800">
                            {t('mailing.syncAdditionsTitle').replace('{count}', String(syncDiff.toAdd.length))}
                          </h4>
                          <div className="max-h-36 overflow-y-auto rounded-lg border border-emerald-200 bg-white p-2 text-xs text-slate-700">
                            {syncDiff.toAdd.length
                              ? syncDiff.toAdd.map(email => <div key={email} className="py-0.5">{email}</div>)
                              : <p className="text-slate-500">{t('mailing.syncNoAdditions')}</p>}
                          </div>
                        </div>
                        <div className="min-w-0">
                          <h4 className="mb-1 text-xs font-semibold text-rose-800">
                            {t('mailing.syncRemovalsTitle').replace('{count}', String(syncDiff.missingFromServer.length))}
                          </h4>
                          <div className="max-h-36 overflow-y-auto rounded-lg border border-rose-200 bg-white p-2 text-xs text-slate-700">
                            {syncDiff.missingFromServer.length
                              ? syncDiff.missingFromServer.map(email => <div key={email} className="py-0.5">{email}</div>)
                              : <p className="text-slate-500">{t('mailing.syncNoRemovals')}</p>}
                          </div>
                        </div>
                      </div>
                    )}
                    {!syncPreview.emails.length && (
                      <p className="mt-2 text-xs text-amber-800">{t('mailing.syncEmptyWarning')}</p>
                    )}
                    {syncDiff?.missingFromServer.length ? (
                      <label className="mt-3 flex cursor-pointer items-start gap-2 text-xs font-medium text-rose-800">
                        <input
                          type="checkbox"
                          checked={removeMissingMembers}
                          onChange={event => setRemoveMissingMembers(event.target.checked)}
                          disabled={syncBusy}
                          className="mt-0.5"
                        />
                        <span>{t('mailing.syncDeleteMissingPrompt')}</span>
                      </label>
                    ) : null}
                    <div className="mt-3 flex flex-wrap justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setSyncPreview(null)}
                        disabled={syncBusy}
                        className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 disabled:opacity-50"
                      >
                        {t('mailing.cancel')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void confirmMemberSync()}
                        disabled={syncBusy}
                        className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                      >
                        {syncBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                        {removeMissingMembers
                          ? t('mailing.confirmSyncWithRemoval')
                          : t('mailing.confirmSync')}
                      </button>
                    </div>
                  </div>
                )}
                <div className="border-b border-slate-100 p-4">
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                    <input
                      value={memberSearch}
                      onChange={event => setMemberSearch(event.target.value)}
                      placeholder={t('mailing.searchMember')}
                      className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm"
                    />
                  </div>
                </div>
                <div className="max-h-[60vh] divide-y divide-slate-100 overflow-y-auto">
                  {filteredMembers.length ? filteredMembers.map(member => (
                    <div key={member.id} className="flex items-center justify-between gap-3 px-4 py-3">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-slate-800">{member.displayName}</div>
                        <div className="truncate text-xs text-slate-500">{member.email}{member.department ? ` · ${member.department}` : ''}</div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <span className={`rounded-full px-2 py-1 text-[11px] ${member.status === 'EXTERNAL' ? 'bg-amber-50 text-amber-700' : member.status === 'ACTIVE' ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{member.status === 'EXTERNAL' ? t('mailing.external') : member.status}</span>
                        {canEdit && <button title={t('mailing.remove')} onClick={() => setPendingDelete({ type: 'member', member, list: selectedList })} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>}
                      </div>
                    </div>
                  )) : <p className="p-6 text-center text-sm text-slate-500">{members.length ? t('mailing.noResults') : t('mailing.noMembers')}</p>}
                </div>
              </>
            ) : <div className="flex min-h-64 items-center justify-center text-sm text-slate-500">{t('mailing.noLists')}</div>}
          </section>
        </div>
      ) : (
        <section className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm xl:h-[calc(60vh+150px)]">
          <div className="border-b border-slate-100 p-4">
            <h2 className="font-semibold text-slate-800">{t('mailing.externalEmails')}</h2>
            <p className="mt-1 text-xs text-slate-500">{t('mailing.description')}</p>
          </div>
          {canEdit && (isExternalFormOpen || editingExternalId) && (
            <form ref={externalFormRef} onSubmit={submitExternalEmail} className="space-y-3 border-b border-slate-100 p-4">
              <div className="grid gap-2 md:grid-cols-[1.1fr_1fr_1.3fr_auto]">
                <input required type="email" value={externalEmailInput} onChange={event => setExternalEmailInput(event.target.value)} placeholder={t('mailing.email')} readOnly={Boolean(editingExternalId)} title={editingExternalId ? t('mailing.emailCannotChange') : undefined} className="min-w-0 rounded-lg border border-slate-200 px-3 py-2 text-sm read-only:bg-slate-50" />
                <input value={externalNameInput} onChange={event => setExternalNameInput(event.target.value)} placeholder={t('mailing.displayName')} className="min-w-0 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <input value={externalNotesInput} onChange={event => setExternalNotesInput(event.target.value)} placeholder={t('mailing.notes')} className="min-w-0 rounded-lg border border-slate-200 px-3 py-2 text-sm" />
                <div className="flex gap-2">
                  <button disabled={busy} className="flex items-center justify-center gap-1 rounded-lg bg-blue-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {editingExternalId ? <Pencil className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    {editingExternalId ? t('mailing.save') : t('mailing.addExternal')}
                  </button>
                  <button type="button" onClick={cancelExternalEdit} disabled={busy} className="rounded-lg bg-slate-100 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">{t('mailing.cancel')}</button>
                </div>
              </div>
              {editingExternalId && (
                <fieldset className="rounded-lg border border-slate-200 p-3">
                  <legend className="px-1 text-sm font-semibold text-slate-700">{t('mailing.removeMemberFromGroups')}</legend>
                  <p className="mb-2 text-xs text-slate-500">{t('mailing.selectGroupsToRemove')}</p>
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {lists.filter(list => editingExternalMailingLists.includes(list.id)).map(list => (
                      <label key={list.id} className="flex min-w-0 items-start gap-2 rounded-md px-2 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
                        <input
                          type="checkbox"
                          checked={editingExternalMailingIds.includes(list.id)}
                          onChange={event => setEditingExternalMailingIds(current =>
                            event.target.checked
                              ? [...current, list.id]
                              : current.filter(id => id !== list.id)
                          )}
                          disabled={busy}
                          className="mt-0.5"
                        />
                        <span className="min-w-0">
                          <span className="block truncate">{displayMailingName(list)}</span>
                          <span className="block truncate text-xs text-slate-500">{list.emailAddress}</span>
                        </span>
                      </label>
                    ))}
                    {!editingExternalMailingLists.length && <p className="text-sm text-slate-500">{t('mailing.noMailingMatches')}</p>}
                  </div>
                  <div className="mt-3 flex justify-end">
                    <button
                      type="button"
                      onClick={() => void removeSelectedExternalMailings()}
                      disabled={busy || editingExternalMailingIds.length === 0}
                      className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
                    >
                      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                      {t('mailing.removeSelectedGroups').replace('{count}', String(editingExternalMailingIds.length))}
                    </button>
                  </div>
                </fieldset>
              )}
            </form>
          )}
          {filteredExternalEmails.length ? <div className="min-h-0 flex-1 divide-y divide-slate-100 overflow-y-auto">
            {filteredExternalEmails.map(email => (
              <div key={email.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-slate-800">{email.displayName || email.email}</div>
                  <div className="truncate text-xs text-slate-500">{email.email}</div>
                  {email.mailingLists.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{email.mailingLists.map((name, index) => {
                    const mailingList = lists.find(list => list.id === email.mailingListIds[index]);
                    return <span key={email.mailingListIds[index] || name} className="rounded-full bg-blue-50 px-2 py-0.5 text-[10px] text-blue-700">{mailingList ? displayMailingName(mailingList) : name}</span>;
                  })}</div>}
                  {email.notes && <p className="mt-1 text-xs text-slate-400">{email.notes}</p>}
                </div>
                {canEdit && <div className="flex shrink-0 gap-1">
                  <button title={t('mailing.editEmail')} onClick={() => startEditExternal(email)} className="rounded-md p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600"><Pencil className="h-4 w-4" /></button>
                  <button title={t('mailing.remove')} onClick={() => setPendingDelete({ type: 'external', email })} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
                </div>}
              </div>
            ))}
          </div> : <p className="p-6 text-center text-sm text-slate-500">{t('mailing.noResults')}</p>}
        </section>
      )}
      {isAddMemberFormOpen && selectedList && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={() => { if (!busy) closeAddMemberForm(); }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="mailing-add-member-title"
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={event => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="mailing-add-member-title" className="font-bold text-slate-900">{t('mailing.addMember')}</h2>
                <p className="mt-1 text-sm text-slate-500">{selectedList.name}</p>
              </div>
              <button
                type="button"
                onClick={closeAddMemberForm}
                disabled={busy}
                aria-label={t('mailing.cancel')}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={submitMember} className="space-y-3">
              <div className="space-y-2">
                <label className="block text-sm font-medium text-slate-700">{t('mailing.searchMemberToAdd')}</label>
                <div className="flex gap-2">
                  <input
                    type="search"
                    value={memberUserQuery}
                    onChange={event => {
                      setMemberUserQuery(event.target.value);
                      setMemberUserResults([]);
                      setMemberUserSearchDone(false);
                    }}
                    onKeyDown={event => {
                      if (event.key === 'Enter') {
                        event.preventDefault();
                        void searchEmployeesForMember();
                      }
                    }}
                    placeholder={t('mailing.searchMemberPlaceholder')}
                    className="min-w-0 flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => void searchEmployeesForMember()}
                    disabled={busy || memberUserSearchBusy}
                    className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
                  >
                    {memberUserSearchBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                    {t('mailing.search')}
                  </button>
                </div>
                {memberUserResults.length > 0 && (
                  <div className="max-h-40 overflow-y-auto rounded-lg border border-slate-200">
                    {memberUserResults.map(employee => (
                      <button
                        key={employee.id}
                        type="button"
                        onClick={() => appendEmployeeEmail(employee)}
                        className="flex w-full items-start justify-between gap-3 border-b border-slate-100 px-3 py-2 text-left last:border-b-0 hover:bg-blue-50"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-800">
                            {employee.displayName}
                            {employee.type === 'EXTERNAL' && <span className="ml-2 rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-700">{t('mailing.external')}</span>}
                          </span>
                          <span className="block truncate text-xs text-slate-500">{employee.email}</span>
                        </span>
                        <Plus className="mt-1 h-4 w-4 shrink-0 text-blue-600" />
                      </button>
                    ))}
                  </div>
                )}
                {memberUserSearchDone && !memberUserSearchBusy && memberUserResults.length === 0 && (
                  <p className="text-xs text-slate-500">{t('mailing.noMemberResults')}</p>
                )}
              </div>
              <div>
                <label htmlFor="mailing-member-emails" className="mb-1 block text-sm font-medium text-slate-700">{t('mailing.memberEmailsLabel')}</label>
                <textarea
                  id="mailing-member-emails"
                  required
                  autoFocus
                  rows={5}
                  value={memberEmailsInput}
                  onChange={event => {
                    setMemberEmailsInput(event.target.value);
                    setMemberFormError('');
                  }}
                  placeholder={t('mailing.memberEmailsPlaceholder')}
                  className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <p className="mt-1 text-xs text-slate-500">{t('mailing.memberEmailsHelp')}</p>
              </div>
              <input value={memberName} onChange={event => setMemberName(event.target.value)} placeholder={t('mailing.displayName')} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm" />
              {memberFormError && <p role="alert" className="text-sm text-rose-700">{memberFormError}</p>}
              <div className="flex justify-end gap-2 pt-1">
                <button type="button" onClick={closeAddMemberForm} disabled={busy} className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">{t('mailing.cancel')}</button>
                <button disabled={busy} className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  <Plus className="h-4 w-4" />{t('mailing.addMember')}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
      {editingSearchMember && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-sm"
          onClick={() => { if (!busy) cancelSearchMemberEdit(); }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="mailing-edit-search-member-title"
            className="w-full max-w-2xl rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={event => event.stopPropagation()}
          >
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 id="mailing-edit-search-member-title" className="font-bold text-slate-900">{t('mailing.removeMemberFromGroups')}</h2>
                <p className="mt-1 text-sm text-slate-500">{editingSearchMember.displayName} · {editingSearchMember.email}</p>
              </div>
              <button
                type="button"
                onClick={cancelSearchMemberEdit}
                disabled={busy}
                aria-label={t('mailing.cancel')}
                className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mb-3 text-sm text-slate-600">{t('mailing.selectGroupsToRemove')}</p>
            <fieldset className="max-h-[55vh] space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-3">
              <legend className="px-1 text-sm font-semibold text-slate-700">{t('mailing.belongsTo')}</legend>
              {editingSearchMember.mailingLists.filter(list => lists.some(item => item.id === list.id)).map(list => (
                <label key={list.id} className="flex min-w-0 items-start gap-3 rounded-md px-2 py-2 text-sm text-slate-700 hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={editingSearchMemberMailingIds.includes(list.id)}
                    onChange={event => setEditingSearchMemberMailingIds(current =>
                      event.target.checked
                        ? [...current, list.id]
                        : current.filter(id => id !== list.id)
                    )}
                    disabled={busy}
                    className="mt-0.5 h-4 w-4"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{t('mailing.removeFromMailing')}: {displayMailingName(list)}</span>
                    <span className="block truncate text-xs text-slate-500">{list.emailAddress}</span>
                  </span>
                </label>
              ))}
              {!editingSearchMember.mailingLists.some(list => lists.some(item => item.id === list.id)) && (
                <p className="px-2 py-3 text-sm text-slate-500">{t('mailing.noMailingMatches')}</p>
              )}
            </fieldset>
            {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={cancelSearchMemberEdit}
                disabled={busy}
                className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
              >
                {t('mailing.cancel')}
              </button>
              <button
                type="button"
                onClick={() => void saveSearchMemberMailings()}
                disabled={busy || editingSearchMemberMailingIds.length === 0}
                className="flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                {busy && <Loader2 className="h-4 w-4 animate-spin" />}
                {t('mailing.removeSelectedGroups').replace('{count}', String(editingSearchMemberMailingIds.length))}
              </button>
            </div>
          </section>
        </div>
      )}
      {pendingDelete && (
        <DeleteConfirmation
          title={pendingDelete.type === 'list'
            ? t('mailing.deleteTicketTitle')
            : pendingDelete.type === 'missing-mailing'
              ? t('mailing.cleanupMissingTitle')
              : pendingDelete.type === 'search-member'
                ? t('mailing.confirmMemberTitle')
              : pendingDelete.type === 'search-external'
                ? t('mailing.confirmExternalTitle')
              : pendingDelete.type === 'member'
                ? t('mailing.confirmMemberTitle')
                : t('mailing.confirmExternalTitle')}
          subject={pendingDelete.type === 'list'
            ? `${pendingDelete.list.name} (${pendingDelete.list.emailAddress})`
            : pendingDelete.type === 'missing-mailing'
              ? `${pendingDelete.mailing.name} (${pendingDelete.mailing.emailAddress})`
              : pendingDelete.type === 'search-member'
                ? `${pendingDelete.displayName} <${pendingDelete.email}> — ${pendingDelete.list.name}`
              : pendingDelete.type === 'search-external'
                ? `${pendingDelete.displayName} <${pendingDelete.email}>`
              : pendingDelete.type === 'member'
                ? `${pendingDelete.member.displayName}${pendingDelete.member.email ? ` <${pendingDelete.member.email}>` : ''} — ${pendingDelete.list.name}`
                : `${pendingDelete.email.displayName || pendingDelete.email.email} <${pendingDelete.email.email}>`}
          impact={pendingDelete.type === 'list'
            ? t('mailing.deleteTicketImpact')
            : pendingDelete.type === 'missing-mailing'
              ? t('mailing.cleanupMissingImpact')
              : pendingDelete.type === 'search-member'
                ? t('mailing.confirmMemberImpact')
              : pendingDelete.type === 'search-external'
                ? t('mailing.confirmExternalImpact')
              : pendingDelete.type === 'member'
                ? t('mailing.confirmMemberImpact')
                : t('mailing.confirmExternalImpact')}
          busy={busy}
          onCancel={() => setPendingDelete(null)}
          onConfirm={() => void confirmDelete()}
          confirmLabel={pendingDelete.type === 'list'
            ? t('mailing.createDeleteTicket')
            : pendingDelete.type === 'missing-mailing'
              ? t('mailing.cleanupMissingConfirm')
              : undefined}
          busyLabel={pendingDelete.type === 'list'
            ? t('mailing.creatingDeleteTicket')
            : pendingDelete.type === 'missing-mailing'
              ? t('mailing.cleanupMissingBusy')
              : undefined}
          t={t}
        />
      )}
    </div>
  );
};

const ListSection: React.FC<{
  title: string;
  lists: MailingList[];
  selectedId: string;
  canEdit: boolean;
  editMode: boolean;
  displayMailingName: (list: Pick<MailingList, 'name' | 'emailAddress'>) => string;
  onSelect: (id: string) => void;
  onEdit: (list: MailingList) => void;
  onDelete: (list: MailingList) => void;
}> = ({ title, lists, selectedId, canEdit, editMode, displayMailingName, onSelect, onEdit, onDelete }) => (
  <section className="space-y-2">
    <h2 className="px-1 text-xs font-bold uppercase tracking-wide text-slate-500">{title}</h2>
    {lists.map(list => (
      <div key={list.id} className={`flex items-center gap-2 rounded-xl border p-2 ${selectedId === list.id ? 'border-blue-200 bg-blue-50' : 'border-slate-200 bg-white'}`}>
        <button onClick={() => onSelect(list.id)} className="min-w-0 flex-1 px-2 py-1 text-left">
          <span className="block truncate text-sm font-semibold text-slate-800">{displayMailingName(list)}</span>
          <span className="block truncate text-xs text-slate-500">
            {[
              displayMailingName(list) === list.name ? list.emailAddress : '',
              list.departmentName,
              `${list.memberCount}`
            ].filter(Boolean).join(' · ')}
          </span>
        </button>
        {canEdit && editMode && <div className="flex shrink-0 gap-0.5">
          <button title="Edit mailing list" onClick={() => onEdit(list)} className="rounded-md p-1.5 text-slate-400 hover:bg-blue-50 hover:text-blue-600"><Pencil className="h-4 w-4" /></button>
          <button title="Delete mailing list" onClick={() => onDelete(list)} className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash2 className="h-4 w-4" /></button>
        </div>}
      </div>
    ))}
  </section>
);

const DeleteConfirmation: React.FC<{
  title: string;
  subject: string;
  impact: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
  confirmLabel?: string;
  busyLabel?: string;
  t: (key: string, fallback?: string) => string;
}> = ({ title, subject, impact, busy, onCancel, onConfirm, confirmLabel, busyLabel, t }) => (
  <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-sm" onClick={busy ? undefined : onCancel}>
    <section
      role="alertdialog"
      aria-modal="true"
      aria-labelledby="mailing-delete-title"
      className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
      onClick={event => event.stopPropagation()}
    >
      <div className="flex items-start gap-3">
        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-rose-100 bg-rose-50 text-rose-600">
          <AlertTriangle className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <h2 id="mailing-delete-title" className="font-bold text-slate-900">{title}</h2>
          <p className="mt-2 break-words rounded-lg bg-slate-50 px-3 py-2 text-sm font-semibold text-slate-800">{subject}</p>
          <p className="mt-2 text-sm leading-6 text-slate-600">{impact}</p>
        </div>
      </div>
      <div className="flex justify-end gap-2">
        <button disabled={busy} onClick={onCancel} className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50">{t('mailing.cancel')}</button>
        <button disabled={busy} onClick={onConfirm} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50">
          {busy ? busyLabel || t('mailing.deleting') : confirmLabel || t('mailing.confirmDelete')}
        </button>
      </div>
    </section>
  </div>
);
