import { useState } from 'react';
import { ArchivedAsset, DesktopPC, DeskPhone, Laptop, Monitor, UserEmployee } from '../types';

type ResourceType = 'network' | 'license' | 'vendor' | 'credential';
type ReturnAsset = Laptop | DesktopPC | Monitor | DeskPhone;

type ArchiveModal = { title: string; onConfirm: (reason: string) => void };
type ConfirmModal = { title: string; message?: string; onConfirm: () => void };

type Toast = { message: string; type: 'success' | 'error' };

export function useModalState() {
  const [isLaptopModalOpen, setIsLaptopModalOpen] = useState(false);
  const [editingLaptop, setEditingLaptop] = useState<Laptop | null>(null);
  const [isPcModalOpen, setIsPcModalOpen] = useState(false);
  const [editingPc, setEditingPc] = useState<DesktopPC | null>(null);
  const [isMonitorModalOpen, setIsMonitorModalOpen] = useState(false);
  const [editingMonitor, setEditingMonitor] = useState<Monitor | null>(null);
  const [isDeskPhoneModalOpen, setIsDeskPhoneModalOpen] = useState(false);
  const [editingDeskPhone, setEditingDeskPhone] = useState<DeskPhone | null>(null);
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<UserEmployee | null>(null);
  const [resourceModal, setResourceModal] = useState<ResourceType | null>(null);
  const [editingResource, setEditingResource] = useState<any>(null);
  const [handoverAsset, setHandoverAsset] = useState<Laptop | DesktopPC | null>(null);
  const [handoverAssetType, setHandoverAssetType] = useState<'laptop' | 'pc'>('laptop');
  const [returnAsset, setReturnAsset] = useState<ReturnAsset | null>(null);
  const [returnAssetType, setReturnAssetType] = useState<'laptop' | 'pc' | 'monitor' | 'desk_phone'>('laptop');
  const [docAsset, setDocAsset] = useState<Laptop | DesktopPC | null>(null);
  const [archiveModal, setArchiveModal] = useState<ArchiveModal | null>(null);
  const [confirmModal, setConfirmModal] = useState<ConfirmModal | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  return {
    isLaptopModalOpen, setIsLaptopModalOpen, editingLaptop, setEditingLaptop,
    isPcModalOpen, setIsPcModalOpen, editingPc, setEditingPc,
    isMonitorModalOpen, setIsMonitorModalOpen, editingMonitor, setEditingMonitor,
    isDeskPhoneModalOpen, setIsDeskPhoneModalOpen, editingDeskPhone, setEditingDeskPhone,
    isUserModalOpen, setIsUserModalOpen, editingUser, setEditingUser,
    resourceModal, setResourceModal, editingResource, setEditingResource,
    handoverAsset, setHandoverAsset, handoverAssetType, setHandoverAssetType,
    returnAsset, setReturnAsset, returnAssetType, setReturnAssetType,
    docAsset, setDocAsset, archiveModal, setArchiveModal,
    confirmModal, setConfirmModal, toast, setToast
  };
}
