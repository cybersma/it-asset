import type { Dispatch, SetStateAction } from 'react';
import { api } from '../../lib/api';
import { ArchivedAsset, DesktopPC, DeskPhone, Laptop, Monitor, SoftwareLicense } from '../../types';
import { useLanguage } from '../../providers/LanguageProvider';

type ToastType = 'success' | 'error';
type ResourceType = 'network' | 'license' | 'vendor' | 'credential';
type AssetForAction = Laptop | DesktopPC | Monitor;
type HandoverAsset = Laptop | DesktopPC;
type ReturnAsset = Laptop | DesktopPC | Monitor | DeskPhone;
type ConfirmModal = {
  title: string;
  message?: string;
  onConfirm: () => void;
};

type UseAssetActionsOptions = {
  loadAllData: () => void | Promise<void>;
  showToast: (message: string, type?: ToastType) => void;
  setConfirmModal: Dispatch<SetStateAction<ConfirmModal | null>>;
  editingLaptop: Laptop | null;
  setIsLaptopModalOpen: Dispatch<SetStateAction<boolean>>;
  setEditingLaptop: Dispatch<SetStateAction<Laptop | null>>;
  editingPc: DesktopPC | null;
  setIsPcModalOpen: Dispatch<SetStateAction<boolean>>;
  setEditingPc: Dispatch<SetStateAction<DesktopPC | null>>;
  editingMonitor: Monitor | null;
  setIsMonitorModalOpen: Dispatch<SetStateAction<boolean>>;
  setEditingMonitor: Dispatch<SetStateAction<Monitor | null>>;
  editingDeskPhone: DeskPhone | null;
  setIsDeskPhoneModalOpen: Dispatch<SetStateAction<boolean>>;
  setEditingDeskPhone: Dispatch<SetStateAction<DeskPhone | null>>;
  resourceModal: ResourceType | null;
  editingResource: any;
  setResourceModal: Dispatch<SetStateAction<ResourceType | null>>;
  setEditingResource: Dispatch<SetStateAction<any>>;
  handoverAsset: HandoverAsset | null;
  handoverAssetType: 'laptop' | 'pc';
  setHandoverAsset: Dispatch<SetStateAction<HandoverAsset | null>>;
  returnAsset: ReturnAsset | null;
  returnAssetType: 'laptop' | 'pc' | 'monitor' | 'desk_phone';
  setReturnAsset: Dispatch<SetStateAction<ReturnAsset | null>>;
  licenses: SoftwareLicense[];
};

export function useAssetActions({
  loadAllData,
  showToast,
  setConfirmModal,
  editingLaptop,
  setIsLaptopModalOpen,
  setEditingLaptop,
  editingPc,
  setIsPcModalOpen,
  setEditingPc,
  editingMonitor,
  setIsMonitorModalOpen,
  setEditingMonitor,
  editingDeskPhone,
  setIsDeskPhoneModalOpen,
  setEditingDeskPhone,
  resourceModal,
  editingResource,
  setResourceModal,
  setEditingResource,
  handoverAsset,
  handoverAssetType,
  setHandoverAsset,
  returnAsset,
  returnAssetType,
  setReturnAsset,
  licenses
}: UseAssetActionsOptions) {
  const { t } = useLanguage();
  const handleSaveLaptop = async (data: Partial<Laptop>) => {
    try {
      if (editingLaptop) {
        await api.updateLaptop(editingLaptop.id, data);
      } else {
        await api.createLaptop(data);
      }
      await loadAllData();
      showToast(t(editingLaptop ? 'action.asset.updated' : 'action.asset.created')
        .replace('{asset}', t('asset.type.laptop'))
        .replace('{identifier}', data.serialNumber || ''));
      setIsLaptopModalOpen(false);
      setEditingLaptop(null);
    } catch (err: any) {
      showToast(`${t('action.asset.saveFailed').replace('{asset}', t('asset.type.laptop'))}: ${err.message}`, 'error');
    }
  };

  const handleDeleteLaptop = async (id: string, reason: string = '') => {
    try {
      await api.archiveAsset('laptops', id, reason);
      showToast(t('action.asset.archived').replace('{asset}', t('asset.type.laptop')));
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.archiveFailed')}: ${err.message}`, 'error');
    }
  };

  const handleSavePc = async (data: Partial<DesktopPC>) => {
    try {
      if (editingPc) {
        await api.updatePc(editingPc.id, data);
      } else {
        await api.createPc(data);
      }
      await loadAllData();
      showToast(t(editingPc ? 'action.asset.updated' : 'action.asset.created')
        .replace('{asset}', t('asset.type.pc'))
        .replace('{identifier}', data.pcNumber || ''));
      setIsPcModalOpen(false);
      setEditingPc(null);
    } catch (err: any) {
      showToast(`${t('action.asset.saveFailed').replace('{asset}', t('asset.type.pc'))}: ${err.message}`, 'error');
    }
  };

  const handleDeletePc = async (id: string, reason: string = '') => {
    try {
      await api.archiveAsset('desktop_pcs', id, reason);
      showToast(t('action.asset.archived').replace('{asset}', t('asset.type.pc')));
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.archiveFailed')}: ${err.message}`, 'error');
    }
  };

  const handleSaveMonitor = async (data: Partial<Monitor>) => {
    try {
      let savedMonitor: Monitor;
      if (editingMonitor) {
        savedMonitor = await api.updateMonitor(editingMonitor.id, data);
      } else {
        savedMonitor = await api.createMonitor(data);
      }
      await loadAllData();
      showToast(t(editingMonitor ? 'action.asset.updated' : 'action.asset.created')
        .replace('{asset}', t('asset.type.monitor'))
        .replace('{identifier}', savedMonitor.monitorNumber || data.monitorNumber || ''));
      setIsMonitorModalOpen(false);
      setEditingMonitor(null);
    } catch (err: any) {
      showToast(`${t('action.asset.saveFailed').replace('{asset}', t('network.type.monitor'))}: ${err.message}`, 'error');
    }
  };

  const handleDeleteMonitor = async (id: string, reason: string = '') => {
    try {
      await api.archiveAsset('monitors', id, reason);
      showToast(t('action.asset.archived').replace('{asset}', t('asset.type.monitor')));
      loadAllData();
    } catch (err: any) {
      showToast(`${t('action.archiveFailed')}: ${err.message}`, 'error');
    }
  };

  const handleSaveDeskPhone = async (data: Partial<DeskPhone>) => {
    try {
      let savedDeskPhone: DeskPhone;
      if (editingDeskPhone) {
        savedDeskPhone = await api.updateDeskPhone(editingDeskPhone.id, data);
      } else {
        savedDeskPhone = await api.createDeskPhone(data);
      }
      await loadAllData();
      showToast(t(editingDeskPhone ? 'action.asset.updated' : 'action.asset.created')
        .replace('{asset}', t('asset.type.deskPhone'))
        .replace('{identifier}', savedDeskPhone.deviceCode || data.deviceCode || ''));
      setIsDeskPhoneModalOpen(false);
      setEditingDeskPhone(null);
    } catch (error: any) {
      showToast(`${t('action.asset.saveFailed').replace('{asset}', t('asset.type.deskPhone'))}: ${error.message}`, 'error');
    }
  };

  const handleDeleteDeskPhone = async (id: string, reason: string = '') => {
    try {
      await api.archiveAsset('desk_phones', id, reason);
      showToast(t('action.asset.archived').replace('{asset}', t('asset.type.deskPhone')));
      await loadAllData();
    } catch (error: any) {
      showToast(`${t('action.archiveFailed')}: ${error.message}`, 'error');
    }
  };

  const saveResource = async (data: any) => {
    try {
      if (resourceModal === 'network') editingResource ? await api.updateNetworkDevice(editingResource.id, data) : await api.createNetworkDevice(data);
      if (resourceModal === 'license') editingResource ? await api.updateSoftwareLicense(editingResource.id, data) : await api.createSoftwareLicense(data);
      if (resourceModal === 'vendor') editingResource ? await api.updateVendor(editingResource.id, data) : await api.createVendor(data);
      if (resourceModal === 'credential') editingResource ? await api.updateCredential(editingResource.id, data) : await api.createCredential(data);
      await loadAllData();
      setResourceModal(null);
      setEditingResource(null);
      showToast(t('action.module.saved'));
    } catch (err: any) {
      showToast(`${t('action.module.saveFailed')}: ${err.details || err.message}`, 'error');
    }
  };

  const deleteResource = async (resource: ResourceType, id: string, reason: string = '') => {
    try {
      const table = resource === 'network' ? 'network_devices' : resource === 'license' ? 'software_licenses' : resource === 'vendor' ? 'third_party_vendors' : 'password_credentials';
      await api.archiveAsset(table, id, reason);
      showToast(t('action.record.archived'));
      loadAllData();
    } catch (err: any) { showToast(`${t('action.archiveFailed')}: ${err.message}`, 'error'); }
  };

  const handleRestoreArchived = async (item: ArchivedAsset) => {
    try {
      await api.restoreArchivedAsset(item.id);
      showToast(t('action.record.restored'));
      loadAllData();
    } catch (err: any) { showToast(`${t('action.restoreFailed')}: ${err.message}`, 'error'); }
  };

  const handlePermanentDeleteArchived = async (item: ArchivedAsset, onSuccess?: () => void) => {
    setConfirmModal({
      title: t('action.record.permanentDeleteConfirm').replace('{code}', item.assetCode),
      message: t('common.irreversible'),
      onConfirm: async () => {
        try {
          const deleted = await api.permanentlyDeleteArchivedAsset(item.id);
          if (!deleted) throw new Error('Không thể xóa bản ghi khỏi kho lưu trữ');
          showToast(t('action.record.permanentlyDeleted'));
          loadAllData();
          onSuccess?.();
        } catch (err: any) { showToast(`${t('action.permanentDeleteFailed')}: ${err.message}`, 'error'); }
      }
    });
  };

  const handleConfirmHandover = async (employeeId: string, employeeName: string, department: string, hoDate: string, notes?: string) => {
    if (!handoverAsset) return;
    try {
      await api.assignAsset({ assignedUserId: employeeId, assetType: handoverAssetType, assetId: handoverAsset.id, employeeName, department, hoDate, notes });
      showToast(t('action.asset.handedOver').replace('{employee}', employeeName));
      setHandoverAsset(null);
      loadAllData();
    } catch (err: any) { showToast(`${t('action.asset.handoverFailed')}: ${err.message}`, 'error'); }
  };

  const handleConfirmReturn = async (returnDate: string, notes?: string) => {
    if (!returnAsset) return;
    try {
      await api.returnAsset({ assetType: returnAssetType, assetId: returnAsset.id, returnDate, notes });
      showToast(t('action.asset.returned'));
      setReturnAsset(null);
      await loadAllData();
    } catch (err: any) { showToast(`${t('action.asset.returnFailed')}: ${err.message}`, 'error'); }
  };

  const handleReturnLicense = async (lic: SoftwareLicense) => {
    try {
      const ids = (lic.assignedTo || '').split(',').map(id => id.trim()).filter(Boolean);
      await api.updateSoftwareLicense(lic.id, { assignedTo: '', seatsUsed: Math.max(0, Number(lic.seatsUsed || 0) - ids.length) });
      showToast(t('action.license.returned').replace('{name}', lic.softwareName));
      loadAllData();
    } catch (err: any) { showToast(`${t('action.license.returnFailed')}: ${err.message}`, 'error'); }
  };

  return {
    handleSaveLaptop,
    handleDeleteLaptop,
    handleSavePc,
    handleDeletePc,
    handleSaveMonitor,
    handleDeleteMonitor,
    handleSaveDeskPhone,
    handleDeleteDeskPhone,
    saveResource,
    deleteResource,
    handleRestoreArchived,
    handlePermanentDeleteArchived,
    handleConfirmHandover,
    handleConfirmReturn,
    handleReturnLicense
  };
}
