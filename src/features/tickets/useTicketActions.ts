import { useRef, useState } from 'react';
import { api } from '../../lib/api';
import { Ticket, TicketDetail, TicketTask } from '../../types';
import { useLanguage } from '../../providers/LanguageProvider';
import { getOnboardingDeviceSetup } from '../../lib/ticket-device-setup';

type ToastType = 'success' | 'error';
type ConfirmModal = {
  title: string;
  message?: string;
  onConfirm: () => void;
};

type UseTicketActionsOptions = {
  loadAllData: () => void | Promise<void>;
  showToast: (message: string, type?: ToastType) => void;
  getCreatedBy: () => string;
  setConfirmModal: (modal: ConfirmModal | null) => void;
  onTicketArchived: () => void;
};

export function useTicketActions({
  loadAllData,
  showToast,
  getCreatedBy,
  setConfirmModal,
  onTicketArchived
}: UseTicketActionsOptions) {
  const { t } = useLanguage();
  const [ticketDetail, setTicketDetail] = useState<TicketDetail | null>(null);
  const activeTicketDetailId = useRef<string | null>(null);
  const [isTicketCreateOpen, setIsTicketCreateOpen] = useState(false);
  const [isAgentTicketOpen, setIsAgentTicketOpen] = useState(false);

  const loadTicketDetail = async (id: string, activate = true) => {
    if (activate) activeTicketDetailId.current = id;
    try {
      const detail = await api.getTicketDetail(id);
      if (activeTicketDetailId.current === id) setTicketDetail(detail);
      return detail;
    } catch (err: any) {
      showToast(`${t('action.ticket.loadFailed')}: ${err.message}`, 'error');
      return null;
    }
  };

  const closeTicketDetail = () => {
    activeTicketDetailId.current = null;
    setTicketDetail(null);
  };

  const handleCreateTicket = async (data: Partial<Ticket> & { tasks?: Partial<TicketTask>[] }) => {
    try {
      await api.createTicket({ ...data, createdBy: data.createdBy || getCreatedBy() });
      setIsTicketCreateOpen(false);
      showToast(t('action.ticket.createdDraft'));
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.ticket.createFailed')}: ${err.message}`, 'error');
    }
  };

  const handleCreateAgentTicket = async (data: any) => {
    try {
      const payload = { ...data, createdBy: data.createdBy || getCreatedBy() };
      const created = data.template === 'GENERAL'
        ? await api.createTicket(payload)
        : await api.createAgentTicket(payload);
      setIsAgentTicketOpen(false);
      showToast(t('action.ticket.agentCreatedDraft').replace('{code}', created.ticketCode));
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.ticket.agentCreateFailed')}: ${err.message}`, 'error');
      throw err;
    }
  };

  const handleApproveTicket = async (id: string) => {
    try {
      await api.approveTicket(id, getCreatedBy());
      showToast(t('action.ticket.approved'));
      loadAllData();
      loadTicketDetail(id);
    } catch (err: any) { showToast(`${t('action.ticket.approveFailed')}: ${err.message}`, 'error'); }
  };

  const handleRunTicket = async (id: string) => {
    try {
      const res = await api.runTicket(id, getCreatedBy());
      showToast(res.started
        ? t('action.ticket.runStarted').replace('{count}', String(res.taskCount || 0))
        : t('action.ticket.runComplete'));
      loadAllData();
      loadTicketDetail(id, false);

      // Endpoint chạy nền trả về ngay; tải lại chi tiết đến khi các task đã có trạng thái cuối.
      const reportedFailedTaskIds = new Set<string>();
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        const detail = await loadTicketDetail(id, false);
        const failedTasks = detail?.tasks.filter(task =>
          task.taskType === 'AUTO' && task.status === 'FAILED'
        ) || [];
        for (const task of failedTasks) {
          if (reportedFailedTaskIds.has(task.id)) continue;
          reportedFailedTaskIds.add(task.id);
          showToast(`${t('action.ticket.runFailed')}: ${task.result?.error || task.title}`, 'error');
          loadAllData();
        }
        const hasActiveAutoTask = detail?.tasks.some(task =>
          task.taskType === 'AUTO' &&
          (
            task.action !== 'update_device_info' ||
            task.status === 'RUNNING'
          ) &&
            (task.status === 'RUNNING' || task.result?.blocked !== true) &&
          ['PENDING', 'SCHEDULED', 'RUNNING'].includes(task.status)
        );
        if (!hasActiveAutoTask) break;
      }
      await loadAllData();
    } catch (err: any) { showToast(`${t('action.ticket.runFailed')}: ${err.message}`, 'error'); }
  };

  const handleVerifyMailbox = async (ticketId: string, taskId: string) => {
    try {
      const result = await api.verifyMailbox(ticketId, taskId, getCreatedBy());
      const message = result.status === 'DONE'
        ? t('action.ticket.mailboxCreated')
        : result.status === 'PENDING'
          ? t('action.ticket.mailboxExists').replace('{email}', result.result?.data?.nextEmail || t('action.ticket.nextCandidate'))
          : t('action.ticket.mailboxCreateFailed');
      showToast(message, result.status === 'FAILED' ? 'error' : 'success');
      loadAllData();
      loadTicketDetail(ticketId);
    } catch (err: any) { showToast(`${t('action.ticket.mailboxVerifyFailed')}: ${err.message}`, 'error'); }
  };

  const handleArchiveTicket = async (id: string) => {
    try {
      await api.archiveTicket(id, 'Lưu trữ thủ công');
      showToast(t('action.ticket.archived'));
      setTicketDetail(null);
      onTicketArchived();
      loadAllData();
    } catch (err: any) { showToast(`${t('action.ticket.archiveFailed')}: ${err.message}`, 'error'); }
  };

  const handleUpdateTicket = async (id: string, data: Partial<Ticket>) => {
    try {
      await api.updateTicket(id, data);
      showToast(t('action.ticket.updated'));
      loadAllData();
      loadTicketDetail(id);
    } catch (err: any) { showToast(`${t('action.ticket.updateFailed')}: ${err.message}`, 'error'); }
  };

  const handleTaskDone = async (ticketId: string, taskId: string) => {
    try {
      await api.updateTicketTask(ticketId, taskId, { status: 'DONE', executedBy: getCreatedBy() });
      const initialDetail = await loadTicketDetail(ticketId);
      const triggersDeviceUpdate = getOnboardingDeviceSetup(initialDetail?.tasks || []).ready && initialDetail?.tasks.some(task =>
        task.action === 'update_device_info' && ['PENDING', 'SCHEDULED', 'RUNNING'].includes(task.status)
      );
      if (!triggersDeviceUpdate) {
        showToast(t('action.ticket.taskCompleted'));
        await loadAllData();
        return;
      }

      showToast(t('action.ticket.deviceSyncStarting'));
      for (let attempt = 0; attempt < 20; attempt += 1) {
        await new Promise(resolve => setTimeout(resolve, 1000));
        const detail = await loadTicketDetail(ticketId);
        const deviceUpdate = detail?.tasks.find(task => task.action === 'update_device_info');
        if (deviceUpdate?.status === 'DONE') {
          showToast(t('action.ticket.deviceSyncComplete'));
          loadAllData();
          return;
        }
        if (deviceUpdate?.status === 'FAILED') {
          showToast(`${t('action.ticket.deviceSyncFailedAfterInstall')}: ${deviceUpdate.result?.error || t('common.unknownError')}`, 'error');
          loadAllData();
          return;
        }
      }
      showToast(t('action.ticket.deviceSyncPending'));
      loadAllData();
    } catch (err: any) { showToast(`${t('common.error')}: ${err.message}`, 'error'); }
  };

  const handleUpdateTaskParams = async (ticketId: string, taskId: string, params: any) => {
    const mailingGroupsChanged = Array.isArray(params?.mailingListIds);
    try {
      await api.updateTicketTask(ticketId, taskId, { params });
      showToast(t(mailingGroupsChanged ? 'action.ticket.mailingGroupsUpdated' : 'action.ticket.deviceSelected'));
      loadTicketDetail(ticketId);
    } catch (err: any) {
      showToast(`${t(mailingGroupsChanged ? 'action.ticket.mailingGroupsUpdateFailed' : 'action.ticket.deviceSelectFailed')}: ${err.message}`, 'error');
    }
  };

  const handleAddTask = async (ticketId: string, task: Partial<TicketTask>) => {
    try {
      await api.addTicketTask(ticketId, task);
      showToast(t('action.ticket.taskAdded'));
      loadTicketDetail(ticketId);
    } catch (err: any) { showToast(`${t('action.ticket.addTaskFailed')}: ${err.message}`, 'error'); }
  };

  const handleDeleteTask = async (ticketId: string, taskId: string) => {
    setConfirmModal({
      title: t('action.ticket.deleteTaskTitle'),
      message: t('action.ticket.deleteTaskConfirm'),
      onConfirm: async () => {
        try {
          await api.deleteTicketTask(ticketId, taskId);
          showToast(t('action.ticket.taskDeleted'));
          loadTicketDetail(ticketId);
        } catch (err: any) { showToast(`${t('action.deleteFailed')}: ${err.message}`, 'error'); }
      }
    });
  };

  const handleRestoreArchivedTicket = async (id: string) => {
    try {
      await api.restoreArchivedTicket(id);
      showToast(t('action.ticket.restored'));
      loadAllData();
    } catch (err: any) { showToast(`${t('action.restoreFailed')}: ${err.message}`, 'error'); }
  };

  const handlePermanentDeleteArchivedTicket = async (id: string) => {
    setConfirmModal({
      title: t('action.ticket.permanentDeleteTitle'),
      message: t('common.irreversible'),
      onConfirm: async () => {
        try {
          await api.permanentlyDeleteArchivedTicket(id);
          showToast(t('action.ticket.permanentlyDeleted'));
          loadAllData();
        } catch (err: any) { showToast(`${t('action.permanentDeleteFailed')}: ${err.message}`, 'error'); }
      }
    });
  };

  return {
    ticketDetail,
    closeTicketDetail,
    isTicketCreateOpen,
    isAgentTicketOpen,
    setTicketDetail,
    setIsTicketCreateOpen,
    setIsAgentTicketOpen,
    loadTicketDetail,
    handleCreateTicket,
    handleCreateAgentTicket,
    handleApproveTicket,
    handleRunTicket,
    handleVerifyMailbox,
    handleArchiveTicket,
    handleUpdateTicket,
    handleTaskDone,
    handleUpdateTaskParams,
    handleAddTask,
    handleDeleteTask,
    handleRestoreArchivedTicket,
    handlePermanentDeleteArchivedTicket
  };
}
