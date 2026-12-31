import type { Dispatch, SetStateAction } from 'react';
import { api } from '../../lib/api';
import { DesktopPC, DeskPhone, Laptop, Monitor, SoftwareLicense, UserEmployee } from '../../types';
import { useLanguage } from '../../providers/LanguageProvider';

type ToastType = 'success' | 'error';
type ConfirmModal = {
  title: string;
  message?: string;
  onConfirm: () => void;
};
type UserAssignment = { assetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone'; assetId: string };
type UserAssetSelection = { assetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone' | 'license'; assetId: string };
type ReturnedDevices = { laptops: number; pcs: number; monitors: number; deskPhones: number };

type UseUserActionsOptions = {
  loadAllData: () => void | Promise<void>;
  showToast: (message: string, type?: ToastType) => void;
  getCreatedBy: () => string;
  setConfirmModal: Dispatch<SetStateAction<ConfirmModal | null>>;
  editingUser: UserEmployee | null;
  setIsUserModalOpen: Dispatch<SetStateAction<boolean>>;
  setEditingUser: Dispatch<SetStateAction<UserEmployee | null>>;
  users: UserEmployee[];
  laptops: Laptop[];
  pcs: DesktopPC[];
  monitors: Monitor[];
  deskPhones: DeskPhone[];
  licenses: SoftwareLicense[];
};

export function useUserActions({
  loadAllData,
  showToast,
  getCreatedBy,
  setConfirmModal,
  editingUser,
  setIsUserModalOpen,
  setEditingUser,
  users,
  laptops,
  pcs,
  monitors,
  deskPhones,
  licenses
}: UseUserActionsOptions) {
  const { t } = useLanguage();
  const handleSaveUser = async (data: Partial<UserEmployee>, assignments: UserAssignment[] = []) => {
    try {
      if (editingUser) {
        const selectedAssetIds = new Set(assignments.map(assignment => `${assignment.assetType}:${assignment.assetId}`));
        const lockedAsset = [
          ...laptops.filter(asset => asset.assignedUserId === editingUser.id).map(asset => ({ ...asset, assetType: 'laptop' as const })),
          ...pcs.filter(asset => asset.assignedUserId === editingUser.id).map(asset => ({ ...asset, assetType: 'pc' as const })),
          ...monitors.filter(asset => asset.assignedUserId === editingUser.id).map(asset => ({ ...asset, assetType: 'monitor' as const })),
          ...deskPhones.filter(asset => asset.assignedUserId === editingUser.id).map(asset => ({ ...asset, assetType: 'desk_phone' as const }))
        ].find(asset =>
          asset.ticketLock && !selectedAssetIds.has(`${asset.assetType}:${asset.id}`)
        );
        if (lockedAsset?.ticketLock) {
          throw new Error(t('ticket.deviceLockedNotice')
            .replace('{code}', lockedAsset.ticketLock.ticketCode)
            .replace('{task}', lockedAsset.ticketLock.taskTitle));
        }
      }

      const savedUser = editingUser
        ? await api.updateUser(editingUser.id, data)
        : await api.createUser(data);

      let returnedCount = 0;
      let assignedCount = 0;
      const currentAssignmentDates = new Map<string, string | undefined>();
      if (editingUser) {
        const selectedAssetIds = new Set(assignments.map(assignment => `${assignment.assetType}:${assignment.assetId}`));
        const returnDate = new Date().toISOString().split('T')[0];
        const currentAssignments: UserAssignment[] = [
          ...laptops
            .filter(asset => asset.status === 'IN_USE' && asset.assignedUserId === editingUser.id)
            .map(asset => ({ assetType: 'laptop' as const, assetId: asset.id })),
          ...pcs
            .filter(asset => asset.status === 'IN_USE' && asset.assignedUserId === editingUser.id)
            .map(asset => ({ assetType: 'pc' as const, assetId: asset.id })),
          ...monitors
            .filter(asset => asset.status === 'IN_USE' && asset.assignedUserId === editingUser.id)
            .map(asset => ({ assetType: 'monitor' as const, assetId: asset.id })),
          ...deskPhones
            .filter(asset => asset.status === 'IN_USE' && asset.assignedUserId === editingUser.id)
            .map(asset => ({ assetType: 'desk_phone' as const, assetId: asset.id }))
        ];
        for (const asset of laptops.filter(asset => asset.status === 'IN_USE' && asset.assignedUserId === editingUser.id)) {
          currentAssignmentDates.set(`laptop:${asset.id}`, asset.hoDate);
        }
        for (const asset of pcs.filter(asset => asset.status === 'IN_USE' && asset.assignedUserId === editingUser.id)) {
          currentAssignmentDates.set(`pc:${asset.id}`, asset.hoDate);
        }
        for (const assignment of currentAssignments) {
          if (!selectedAssetIds.has(`${assignment.assetType}:${assignment.assetId}`)) {
            await api.returnAsset({
              assetType: assignment.assetType,
              assetId: assignment.assetId,
              returnDate,
              notes: `Thu hồi khi cập nhật tài sản của nhân viên ${savedUser.fullName}`
            });
            returnedCount += 1;
          }
        }
      }

      for (const assignment of assignments) {
        const currentAsset = {
          laptop: laptops,
          pc: pcs,
          monitor: monitors,
          desk_phone: deskPhones
        }[assignment.assetType].find(asset => asset.id === assignment.assetId);
        if (currentAsset?.ticketLock && currentAsset.assignedUserId === savedUser.id) continue;
        if (
          currentAsset?.assignedUserId === savedUser.id
          && currentAsset.status === 'IN_USE'
          && currentAsset.employeeName === savedUser.fullName
          && currentAsset.department === savedUser.department
        ) {
          continue;
        }
        const existingHandoverDate = currentAssignmentDates.get(`${assignment.assetType}:${assignment.assetId}`);
        await api.assignAsset({
          ...assignment,
          assignedUserId: savedUser.id,
          employeeName: savedUser.fullName,
          department: savedUser.department,
          hoDate: existingHandoverDate || new Date().toISOString().split('T')[0],
          notes: currentAsset?.assignedUserId === savedUser.id
            ? currentAsset.notes
            : 'Cấp phát từ hồ sơ nhân viên'
        });
        if (currentAsset?.assignedUserId !== savedUser.id) assignedCount += 1;
      }

      const assignmentMessage = [
        assignedCount > 0 ? t('action.user.assignedAssets').replace('{count}', String(assignedCount)) : '',
        returnedCount > 0 ? t('action.user.returnedAssets').replace('{count}', String(returnedCount)) : ''
      ].filter(Boolean).join(', ');
      showToast(
        editingUser
          ? t('action.user.updated').replace('{name}', data.fullName || '').replace('{assignments}', assignmentMessage ? `, ${assignmentMessage}` : '')
          : t('action.user.created').replace('{name}', data.fullName || '').replace('{assignments}', assignmentMessage ? `, ${assignmentMessage}` : '')
      );
      setIsUserModalOpen(false);
      setEditingUser(null);
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.user.saveFailed')}: ${err.message}`, 'error');
    }
  };

  const returnUserDevices = async (user: UserEmployee, reason: string): Promise<ReturnedDevices> => {
    const userLaptops = laptops.filter(laptop => laptop.assignedUserId === user.id);
    const userPcs = pcs.filter(pc => pc.assignedUserId === user.id);
    const userMonitors = monitors.filter(monitor => monitor.assignedUserId === user.id);
    const userDeskPhones = deskPhones.filter(phone => phone.assignedUserId === user.id);
    const lockedAsset = [...userLaptops, ...userPcs, ...userMonitors, ...userDeskPhones].find(asset => asset.ticketLock);
    if (lockedAsset?.ticketLock) {
      throw new Error(t('ticket.deviceLockedNotice')
        .replace('{code}', lockedAsset.ticketLock.ticketCode)
        .replace('{task}', lockedAsset.ticketLock.taskTitle));
    }
    const returnDate = new Date().toISOString().split('T')[0];

    for (const asset of userLaptops) {
      await api.returnAsset({ assetType: 'laptop', assetId: asset.id, returnDate, notes: reason });
    }
    for (const asset of userPcs) {
      await api.returnAsset({ assetType: 'pc', assetId: asset.id, returnDate, notes: reason });
    }
    for (const asset of userMonitors) {
      await api.returnAsset({ assetType: 'monitor', assetId: asset.id, returnDate, notes: reason });
    }
    for (const asset of userDeskPhones) {
      await api.returnAsset({ assetType: 'desk_phone', assetId: asset.id, returnDate, notes: reason });
    }

    return { laptops: userLaptops.length, pcs: userPcs.length, monitors: userMonitors.length, deskPhones: userDeskPhones.length };
  };

  const formatReturnedDevices = (returned: ReturnedDevices) => {
    const total = returned.laptops + returned.pcs + returned.monitors + returned.deskPhones;
    return total > 0
      ? t('action.user.returnedDeviceSummary')
        .replace('{total}', String(total))
        .replace('{laptops}', String(returned.laptops))
        .replace('{pcs}', String(returned.pcs))
        .replace('{monitors}', String(returned.monitors))
        .replace('{deskPhones}', String(returned.deskPhones))
      : t('action.user.noAssignedDevices');
  };

  const handleDeleteUser = async (id: string, reason: string = '') => {
    try {
      const user = users.find(item => item.id === id);
      if (!user) return;
      const returned = await returnUserDevices(user, `Thu hồi khi lưu trữ nhân viên ${user.fullName}. ${reason}`);
      const todayStr = new Date().toLocaleDateString('vi-VN');
      const updatedNotes = user.notes
        ? `${user.notes} • [Lưu trữ ${todayStr}: ${reason || 'không ghi lý do'}]`
        : `Lưu trữ ngày ${todayStr}: ${reason || 'không ghi lý do'}`;
      await api.updateUser(id, { status: 'INACTIVE', notes: updatedNotes });
      showToast(t('action.user.archived')
        .replace('{name}', user.fullName)
        .replace('{devices}', formatReturnedDevices(returned)));
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.user.archiveFailed')}: ${err.message}`, 'error');
    }
  };

  const handleRestoreUser = async (user: UserEmployee) => {
    try {
      await api.updateUser(user.id, { status: 'ACTIVE' });
      showToast(t('action.user.restored').replace('{name}', user.fullName));
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.user.restoreFailed')}: ${err.message}`, 'error');
    }
  };

  const handlePermanentDeleteUser = async (user: UserEmployee) => {
    setConfirmModal({
      title: t('action.user.permanentDeleteConfirm').replace('{name}', user.fullName).replace('{id}', user.employeeId),
      message: t('action.user.permanentDeleteWarning'),
      onConfirm: async () => {
        try {
          const returned = await returnUserDevices(user, `Thu hồi trước khi xóa vĩnh viễn nhân viên ${user.fullName}`);
          await api.deleteUser(user.id);
          showToast(t('action.user.permanentlyDeleted')
            .replace('{name}', user.fullName)
            .replace('{devices}', formatReturnedDevices(returned)));
          loadAllData();
        } catch (err: any) {
          showToast(`${t('action.user.permanentDeleteFailed')}: ${err.message}`, 'error');
        }
      }
    });
  };

  const handleToggleUserStatus = async (
    user: UserEmployee,
    targetStatus: 'ACTIVE' | 'INACTIVE',
    _autoReturnAssets: boolean = true,
    offboardReason: string = '',
    lastWorkingDate?: string
  ) => {
    try {
      if (targetStatus === 'INACTIVE') {
        const normalizedLastWorkingDate = lastWorkingDate
          ? (Number.isFinite(Date.parse(lastWorkingDate)) ? new Date(lastWorkingDate).toISOString() : lastWorkingDate)
          : undefined;
        const ticket = await api.createAgentTicket({
          template: 'RESIGN',
          fullName: user.fullName,
          employeeId: user.employeeId,
          relatedUserId: user.id,
          lastWorkingDate: normalizedLastWorkingDate,
          createdBy: getCreatedBy(),
          description: offboardReason.trim()
            ? `Lý do nghỉ việc: ${offboardReason.trim()}`
            : undefined
        });
        showToast(t('action.user.offboardTicketCreated').replace('{code}', ticket.ticketCode));
        loadAllData();
        return;
      }

      const updatedNotes = user.notes ? user.notes.replace(/ • \[Đã nghỉ việc [^\]]+\]/, '') : '';
      await api.updateUser(user.id, { status: targetStatus, notes: updatedNotes });
      showToast(t('action.user.reactivated').replace('{name}', user.fullName));
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.user.statusFailed')}: ${err.message}`, 'error');
    }
  };

  const handleReturnUserAssets = async (
    user: UserEmployee,
    selections: UserAssetSelection[],
    returnDate: string,
    notes?: string
  ) => {
    try {
      const selectedDevice = selections
        .filter(selection => selection.assetType !== 'license')
        .map(selection => ({
          asset: {
            laptop: laptops,
            pc: pcs,
            monitor: monitors,
            desk_phone: deskPhones
          }[selection.assetType].find(item => item.id === selection.assetId),
          selection
        }))
        .find(item => item.asset?.ticketLock);
      if (selectedDevice?.asset?.ticketLock) {
        throw new Error(t('ticket.deviceLockedNotice')
          .replace('{code}', selectedDevice.asset.ticketLock.ticketCode)
          .replace('{task}', selectedDevice.asset.ticketLock.taskTitle));
      }

      let count = 0;
      for (const selection of selections) {
        if (selection.assetType === 'license') {
          const license = licenses.find(item => item.id === selection.assetId);
          if (!license) continue;
          const ids = (license.assignedTo || '').split(',').map(id => id.trim()).filter(Boolean);
          const nextIds = ids.filter(id => id !== user.employeeId);
          await api.updateSoftwareLicense(license.id, {
            assignedTo: nextIds.join(', '),
            seatsUsed: Math.max(0, Number(license.seatsUsed || 0) - 1)
          });
        } else {
          await api.returnAsset({
            assetType: selection.assetType,
            assetId: selection.assetId,
            returnDate,
            notes: notes || `Hoàn trả tài sản từ nhân viên ${user.fullName}`
          });
        }
        count++;
      }
      showToast(t('action.user.returnedAssetsToStock').replace('{count}', String(count)).replace('{name}', user.fullName));
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.user.returnAssetsFailed')}: ${err.message}`, 'error');
    }
  };

  return {
    handleSaveUser,
    handleDeleteUser,
    handleRestoreUser,
    handlePermanentDeleteUser,
    handleToggleUserStatus,
    handleReturnUserAssets
  };
}
