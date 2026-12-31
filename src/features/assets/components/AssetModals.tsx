import React, { useState, useEffect } from "react";
import {
  X,
  Check,
  UserCheck,
  RotateCcw,
  AlertTriangle,
} from "lucide-react";
import {
  Company,
  Laptop,
  DesktopPC,
  Monitor,
  DeskPhone,
  UserEmployee,
  AssetStatus,
  UserStatus,
  NetworkDevice,
  SoftwareLicense,
  Vendor,
  Credential,
  Department,
  Site,
} from "../../../types";
import { getEffectiveCompanyId, useSystemSettings } from "../../../providers/SystemSettingsProvider";
import { useLanguage } from "../../../providers/LanguageProvider";
import { SERVICE_TYPE_LABELS, SERVICE_TYPE_OPTIONS, VENDOR_STATUS_LABELS, VENDOR_TYPE_LABELS, VENDOR_TYPE_OPTIONS } from "../../../constants";
import { getCompanyDisplayName } from "../../../lib/company-display";
import { SearchableSelect } from "./SearchableSelect";

type ResourceType = "network" | "license" | "vendor" | "credential";
type ResourceData = Partial<
  NetworkDevice & SoftwareLicense & Vendor & Credential
>;

const optionLabels: Record<string, string> = {
  ...SERVICE_TYPE_LABELS,
  ...VENDOR_TYPE_LABELS,
  ...VENDOR_STATUS_LABELS,
  TOTAL_PACKAGE: "Theo gói",
  PER_USER: "Theo người dùng",
  PER_UNIT: "Theo số lượng",
  MONTHLY: "Hàng tháng",
  ANNUAL: "Hàng năm",
  ONE_TIME: "Một lần",
  SUBSCRIPTION: "Thuê bao",
  PERPETUAL: "Vĩnh viễn",
  OEM: "OEM",
  VOLUME: "Theo số lượng lớn",
  AI_TOOL: "Công cụ AI",
  SECURITY_ANTIVIRUS: "Bảo mật & Antivirus",
  CREATIVE_DESIGN: "Thiết kế & Sáng tạo",
  OFFICE_PRODUCTIVITY: "Văn phòng & Năng suất",
  DEVELOPER_TOOL: "Công cụ lập trình",
  INFRASTRUCTURE_CLOUD: "Hạ tầng & Cloud",
  OTHER: "Khác",
  ROUTER: "Bộ định tuyến",
  FIREWALL: "Tường lửa",
  SWITCH: "Thiết bị chuyển mạch",
  PRINTER: "Máy in",
  ACCESS_POINT: "Điểm truy cập",
  SERVER: "Máy chủ",
  IN_USE: "Đang sử dụng",
  IN_STOCK: "Trong kho",
  MAINTENANCE: "Đang sửa chữa",
  DISPOSED: "Đã thanh lý"
};

interface ResourceModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (data: ResourceData) => void;
  onArchive?: () => void;
  onReturn?: () => void;
  initialData?: ResourceData | null;
  initialCompanyId?: string;
  resource: ResourceType;
  users?: UserEmployee[];
  companies?: Company[];
  sites?: Site[];
  vendors?: Vendor[];
}

const resourceConfig: Record<
  ResourceType,
  {
    title: string;
    required: string;
    fields: Array<{
      key: string;
      label: string;
      type?: string;
      options?: string[];
    }>;
  }
> = {
  network: {
    title: "Thiết bị mạng & Ngoại vi",
    required: "deviceCode",
    fields: [
      { key: "deviceCode", label: "Mã thiết bị *" },
      { key: "deviceName", label: "Tên thiết bị *" },
      {
        key: "deviceType",
        label: "Loại thiết bị",
        options: [
          "ROUTER",
          "FIREWALL",
          "SWITCH",
          "PRINTER",
          "ACCESS_POINT",
          "SERVER",
          "OTHER",
        ],
      },
      { key: "brandName", label: "Hãng sản xuất" },
      { key: "model", label: "Model" },
      { key: "serialNumber", label: "Serial" },
      { key: "ipAddress", label: "Địa chỉ IP" },
      { key: "macAddress", label: "Địa chỉ MAC" },
      { key: "location", label: "Vị trí" },
      { key: "purchaseDate", label: "Ngày mua", type: "date" },
      { key: "warrantyUntil", label: "Bảo hành đến", type: "date" },
      { key: "price", label: "Giá mua", type: "number" },
      { key: "vendorName", label: "Nhà cung cấp" },
      {
        key: "status",
        label: "Trạng thái",
        options: ["IN_USE", "IN_STOCK", "MAINTENANCE", "DISPOSED"],
      },
      { key: "managementUrl", label: "URL quản trị" },
      { key: "notes", label: "Ghi chú" },
    ],
  },
  license: {
    title: "Dịch vụ",
    required: "softwareName",
    fields: [
      { key: "softwareName", label: "Tên phần mềm *" },
      { key: "serviceType", label: "Loại dịch vụ", options: [...SERVICE_TYPE_OPTIONS] },
      { key: "pricingModel", label: "Cách tính chi phí", options: ["TOTAL_PACKAGE", "PER_USER", "PER_UNIT"] },
      { key: "serviceDescription", label: "Mô tả / Gói cước" },
      { key: "unitPrice", label: "Đơn giá", type: "number" },
      { key: "quantity", label: "Số lượng", type: "number" },
      {
        key: "licenseType",
        label: "Loại bản quyền",
        options: ["SUBSCRIPTION", "PERPETUAL", "OEM", "VOLUME"],
      },
      {
        key: "billingCycle",
        label: "Chu kỳ",
        options: ["MONTHLY", "ANNUAL", "ONE_TIME"],
      },
      { key: "seatsTotal", label: "Tổng seat", type: "number" },
      { key: "seatsUsed", label: "Đã dùng", type: "number" },
      { key: "purchaseDate", label: "Ngày mua", type: "date" },
      { key: "expirationDate", label: "Ngày hết hạn", type: "date" },
      { key: "price", label: "Chi phí", type: "number" },
      { key: "contractNumber", label: "Số hợp đồng / Mã khách hàng" },
      { key: "vendorName", label: "Nhà cung cấp" },
      { key: "assignedTo", label: "Cấp cho (EmployeeID)" },
      { key: "licenseKey", label: "License key" },
      { key: "notes", label: "Ghi chú" },
    ],
  },
  vendor: {
    title: "Đối tác & Nhà cung cấp",
    required: "vendorCode",
    fields: [
      { key: "vendorCode", label: "Mã đối tác *" },
      { key: "name", label: "Tên đơn vị *" },
      {
        key: "vendorType",
        label: "Loại hình",
        options: [
          ...VENDOR_TYPE_OPTIONS,
        ],
      },
      { key: "contactPerson", label: "Đầu mối liên hệ" },
      { key: "phone", label: "Điện thoại" },
      { key: "email", label: "Email", type: "email" },
      { key: "address", label: "Địa chỉ" },
      { key: "taxId", label: "Mã số thuế" },
      { key: "contractNumber", label: "Số hợp đồng" },
      { key: "servicesProvided", label: "Dịch vụ cung cấp" },
      { key: "supportHotline", label: "Hotline hỗ trợ" },
      { key: "sla", label: "SLA" },
      { key: "status", label: "Trạng thái", options: Object.keys(VENDOR_STATUS_LABELS) },
      { key: "notes", label: "Ghi chú" },
    ],
  },
  credential: {
    title: "Két thông tin truy cập",
    required: "title",
    fields: [
      { key: "title", label: "Tên credential *" },
      {
        key: "category",
        label: "Phân loại",
        options: [
          "NETWORK_EQUIPMENT",
          "SERVER_INFRA",
          "WIFI_NETWORK",
          "SAAS_WEB_PORTAL",
          "DATABASE",
          "EMAIL_SYSTEM",
          "OTHER",
        ],
      },
      { key: "targetUrl", label: "URL / IP" },
      { key: "username", label: "Username *" },
      { key: "password", label: "Password *", type: "password" },
      { key: "port", label: "Port" },
      { key: "associatedDevice", label: "Thiết bị liên kết" },
      {
        key: "securityLevel",
        label: "Mức độ bảo mật",
        options: ["CONFIDENTIAL", "RESTRICTED", "INTERNAL"],
      },
      { key: "expiresAt", label: "Hết hạn vào", type: "date" },
      { key: "notes", label: "Ghi chú" },
    ],
  },
};

export const ResourceModal: React.FC<ResourceModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onArchive,
  onReturn,
  initialData,
  initialCompanyId,
  resource,
  users = [],
  companies = [],
  sites = [],
  vendors = [],
}) => {
  const config = resourceConfig[resource];
  const { t, language } = useLanguage();
  const { companySelectorEnabled, branchSelectorEnabled, defaultCompanyId } = useSystemSettings();
  const [formData, setFormData] = useState<ResourceData>({});
  const [userSearch, setUserSearch] = useState("");
  const [licenseValidationError, setLicenseValidationError] = useState("");
  const [trackLicenseSeats, setTrackLicenseSeats] = useState(true);
  const toDateInputValue = (value: unknown) => {
    if (!value) return '';
    const text = String(value);
    return text.length >= 10 ? text.slice(0, 10) : text;
  };
  useEffect(
    () => {
      const next = { ...(initialData || {}) } as ResourceData;
      next.companyId = getEffectiveCompanyId(
        String(next.companyId || (initialData ? '' : initialCompanyId) || ''),
        defaultCompanyId,
        companySelectorEnabled
      );
      config.fields.filter(field => field.type === 'date').forEach(field => {
        next[field.key] = toDateInputValue(next[field.key]);
      });
      setFormData(next);
      setTrackLicenseSeats(
        !initialData ||
          String(initialData.seatsTotal ?? "").trim() !== "" ||
          Boolean(initialData.assignedTo),
      );
      setUserSearch("");
      setLicenseValidationError("");
    },
    [initialData, initialCompanyId, isOpen, resource, defaultCompanyId, companySelectorEnabled],
  );
  if (!isOpen) return null;
  const update = (key: string, value: string) =>
    setFormData((current) => ({ ...current, [key]: value }));
  const selectedIds = String(formData.assignedTo || "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean);
  const toggleUser = (employeeId: string) => {
    const next = selectedIds.includes(employeeId)
      ? selectedIds.filter((id) => id !== employeeId)
      : [...selectedIds, employeeId];
    update("assignedTo", next.join(", "));
  };
  const filteredUsers = users.filter(
    (user) =>
      !userSearch ||
      user.fullName.toLowerCase().includes(userSearch.toLowerCase()) ||
      user.employeeId.toLowerCase().includes(userSearch.toLowerCase()) ||
      user.department.toLowerCase().includes(userSearch.toLowerCase()),
  );
  const searchedUsers = userSearch.trim() ? filteredUsers : [];
  const licenseExpiration = String(formData.expirationDate || '').slice(0, 10);
  const activeSelectedUserCount = licenseExpiration && licenseExpiration < new Date().toISOString().slice(0, 10) ? 0 : selectedIds.length;
  const serviceType = String(formData.serviceType || "DIGITAL_SOFTWARE");
  const isDigitalService = serviceType === "DIGITAL_SOFTWARE";
  const pricingModel = String(formData.pricingModel || "TOTAL_PACKAGE");
  const isPackagePricing = pricingModel === "TOTAL_PACKAGE";
  const availableVendors = vendors.filter(vendor =>
    vendor.status === "ACTIVE" &&
    (!vendor.companyId || !formData.companyId || vendor.companyId === formData.companyId),
  );
  const vendorOptions = [
    ...availableVendors.map(vendor => ({
      value: vendor.name,
      label: `${vendor.name} (${vendor.vendorCode})`,
      searchText: `${vendor.name} ${vendor.vendorCode}`,
    })),
    ...(formData.vendorName && !availableVendors.some(vendor => vendor.name === formData.vendorName)
      ? [{ value: String(formData.vendorName), label: String(formData.vendorName) }]
      : []),
  ];
  const licenseFieldTranslationKeys: Record<string, string> = {
    softwareName: "name",
    serviceType: "serviceType",
    pricingModel: "pricingModel",
    serviceDescription: "description",
    unitPrice: "unitPrice",
    quantity: "quantity",
    licenseType: "licenseType",
    billingCycle: "billingCycle",
    seatsTotal: "seatsTotal",
    seatsUsed: "seatsUsed",
    purchaseDate: "purchaseDate",
    expirationDate: "expirationDate",
    price: "packageCost",
    contractNumber: "contractNumber",
    vendorName: "vendor",
    assignedTo: "assignedTo",
    licenseKey: "licenseKey",
    notes: "notes",
  };
  const credentialFieldTranslationKeys: Record<string, string> = {
    title: "title",
    category: "category",
    username: "username",
    password: "password",
    port: "port",
    targetUrl: "targetUrl",
    associatedDevice: "associatedDevice",
    securityLevel: "securityLevel",
    expiresAt: "expiresAt",
    notes: "notes",
  };
  const networkFieldTranslationKeys: Record<string, string> = {
    deviceCode: "deviceCode",
    deviceName: "deviceName",
    deviceType: "deviceType",
    brandName: "brand",
    model: "model",
    serialNumber: "serial",
    ipAddress: "ipAddress",
    macAddress: "macAddress",
    location: "location",
    purchaseDate: "purchaseDate",
    warrantyUntil: "warrantyUntil",
    price: "purchasePrice",
    vendorName: "vendor",
    status: "status",
    managementUrl: "managementUrl",
    notes: "notes",
  };
  const vendorFieldTranslationKeys: Record<string, string> = {
    vendorCode: "code",
    name: "name",
    vendorType: "type",
    contactPerson: "contact",
    phone: "phone",
    email: "email",
    address: "address",
    taxId: "taxId",
    contractNumber: "contract",
    servicesProvided: "services",
    supportHotline: "hotline",
    sla: "sla",
    status: "status",
    notes: "notes",
  };
  const getFieldLabel = (key: string, fallback: string) =>
    resource === "license" && licenseFieldTranslationKeys[key]
      ? t(`license.form.${licenseFieldTranslationKeys[key]}`, fallback)
      : resource === "credential" && credentialFieldTranslationKeys[key]
        ? t(`credential.form.${credentialFieldTranslationKeys[key]}`, fallback)
        : resource === "network" && networkFieldTranslationKeys[key]
          ? t(`network.form.${networkFieldTranslationKeys[key]}`, fallback)
          : resource === "vendor" && vendorFieldTranslationKeys[key]
            ? t(`vendor.form.${vendorFieldTranslationKeys[key]}`, fallback)
      : fallback;
  const getOptionLabel = (option: string, fieldKey: string) =>
    resource === "license"
      ? t(
          fieldKey === "serviceType" ? `license.serviceType.${option}` : `license.option.${option}`,
          optionLabels[option] || option,
        )
      : resource === "credential"
        ? t(fieldKey === "category" ? `credential.category.${option}` : `credential.security.${option}`, optionLabels[option] || option)
        : resource === "network"
          ? t(fieldKey === "deviceType" ? `network.deviceType.${option}` : `status.${option}`, optionLabels[option] || option)
          : resource === "vendor"
            ? t(fieldKey === "vendorType" ? `vendor.type.${option}` : `vendor.status.${option}`, optionLabels[option] || option)
      : optionLabels[option] || option;
  const visibleFields = config.fields.filter(field => {
    if (resource !== "license") return true;
    if (!isDigitalService && ["licenseType", "seatsTotal", "seatsUsed", "assignedTo", "licenseKey"].includes(field.key)) return false;
    if (field.key === "unitPrice") return !isPackagePricing;
    if (field.key === "quantity") return !isPackagePricing && (!isDigitalService || !trackLicenseSeats);
    if (!trackLicenseSeats && ["seatsUsed", "assignedTo"].includes(field.key)) return false;
    if (field.key === "price") return isPackagePricing;
    return true;
  });
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-3xl max-h-[90vh] flex flex-col">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-xl">
          <h3 className="font-bold text-sm text-slate-900">
            {resource === "network"
              ? t(initialData ? "network.form.editTitle" : "network.form.addTitle")
              : resource === "vendor"
                ? t(initialData ? "vendor.form.editTitle" : "vendor.form.addTitle")
              : resource === "license"
              ? t(initialData ? "license.form.editTitle" : "license.form.addTitle")
              : resource === "credential"
                ? t(initialData ? "credential.form.editTitle" : "credential.form.addTitle")
              : initialData ? `Chỉnh sửa ${config.title}` : `Thêm ${config.title}`}
          </h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!formData[config.required as keyof ResourceData]) return;
            if (resource !== "license") {
              onSave(formData);
              return;
            }
            const payload = { ...formData } as ResourceData;
            const selectedUserCount = selectedIds.length;
            const previousUserCount = String(initialData?.assignedTo || "").split(",").map(id => id.trim()).filter(Boolean).length;
            const expiration = String(formData.expirationDate || "").slice(0, 10);
            const today = new Date().toISOString().slice(0, 10);
            if (isDigitalService && trackLicenseSeats && selectedUserCount > Number(formData.seatsTotal || 0)) {
              setLicenseValidationError(t("license.form.seatLimit"));
              return;
            }
            if (isDigitalService && trackLicenseSeats && expiration && expiration < today && selectedUserCount > previousUserCount) {
              setLicenseValidationError(t("license.form.expiredCannotAssign"));
              return;
            }
            setLicenseValidationError("");
            if (isPackagePricing) {
              payload.unitPrice = null;
              payload.quantity = null;
            } else {
              const unitPrice = Number(payload.unitPrice || 0);
              const quantity = Number(isDigitalService && trackLicenseSeats ? payload.seatsTotal || 0 : payload.quantity || 0);
              payload.price = unitPrice * quantity;
            }
            if (isDigitalService) {
              if (trackLicenseSeats) {
                payload.quantity = null;
                payload.seatsUsed = selectedUserCount;
              } else {
                payload.seatsTotal = null;
                payload.seatsUsed = null;
                payload.assignedTo = null;
              }
            } else {
              payload.seatsTotal = null;
              payload.seatsUsed = null;
              payload.licenseType = null;
              payload.assignedTo = null;
              payload.licenseKey = null;
            }
            onSave(payload);
          }}
          className="p-5 overflow-y-auto flex-1"
        >
          {(resource === "network" || resource === "license" || resource === "vendor" || resource === "credential") && companySelectorEnabled && (
            <label className="block text-xs font-semibold text-slate-700 mb-3">
              {resource === "license"
                ? t("license.form.company")
                : resource === "credential" || resource === "network" || resource === "vendor"
                  ? t("organization.company")
                  : "Công ty"}
              <select
                value={String(formData.companyId || defaultCompanyId)}
                onChange={(event) => update("companyId", event.target.value)}
                className="mt-1 w-full p-2 border border-slate-300 rounded-lg font-normal"
              >
                <option value="">
                  {resource === "license"
                    ? t("license.form.selectCompany")
                    : resource === "credential" || resource === "network" || resource === "vendor"
                      ? t("organization.selectCompany")
                      : "-- Chọn Công ty --"}
                </option>
                {companies.map((company) => (
                  <option key={company.id} value={company.id}>
                    {getCompanyDisplayName(company, language)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {licenseValidationError && <div className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">{licenseValidationError}</div>}
          {branchSelectorEnabled && (
            <label className="block text-xs font-semibold text-slate-700 mb-3">
              {resource === "license" ? t("license.form.branch") : resource === "network" || resource === "credential" || resource === "vendor" ? t("organization.site") : "Chi nhánh"}
              <select
                value={String(formData.siteId || "")}
                onChange={(event) => update("siteId", event.target.value)}
                className="mt-1 w-full p-2 border border-slate-300 rounded-lg font-normal"
              >
                <option value="">{resource === "license" ? t("license.form.selectBranch") : resource === "network" || resource === "credential" || resource === "vendor" ? t("organization.selectSite") : "-- Chọn Chi nhánh --"}</option>
                {sites.filter(site => !formData.companyId || site.companyId === formData.companyId).map(site => (
                  <option key={site.id} value={site.id}>{site.name}</option>
                ))}
              </select>
            </label>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {visibleFields.map((field) => (
              <React.Fragment key={field.key}>
              {field.key === "seatsTotal" && resource === "license" && isDigitalService && (
                <label className="sm:col-span-2 flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={trackLicenseSeats}
                    onChange={(event) => {
                      const shouldTrackSeats = event.target.checked;
                      setTrackLicenseSeats(shouldTrackSeats);
                      if (shouldTrackSeats && !formData.seatsTotal) {
                        update("seatsTotal", "1");
                      } else if (!shouldTrackSeats && !isPackagePricing && !formData.quantity && formData.seatsTotal) {
                        update("quantity", String(formData.seatsTotal));
                      }
                    }}
                    className="mt-0.5 accent-indigo-600"
                  />
                  <span>
                    <span className="block">{t("license.form.trackSeats")}</span>
                    <span className="mt-0.5 block font-normal text-slate-500">{t("license.form.trackSeatsHint")}</span>
                  </span>
                </label>
              )}
              {field.key !== "seatsTotal" || trackLicenseSeats ? <label
                className="text-xs font-semibold text-slate-700"
              >
                {getFieldLabel(field.key, field.label)}
                {field.key === "assignedTo" && resource === "license" ? (
                  <div className="mt-1">
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder={t("license.form.searchEmployee")}
                      className="w-full p-2 border border-slate-300 rounded-lg font-normal mb-2"
                    />
                    <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-lg divide-y divide-slate-100">
                      {searchedUsers.map((user) => (
                        <label
                          key={user.id}
                          className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 cursor-pointer text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(user.employeeId)}
                            onChange={() => toggleUser(user.employeeId)}
                            className="accent-indigo-600"
                          />
                          <span className="font-medium text-slate-700">
                            {user.fullName}
                          </span>
                          <span className="text-slate-400 font-mono text-[10px]">
                            ({user.employeeId})
                          </span>
                          {user.department && (
                            <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                              {user.department}
                            </span>
                          )}
                        </label>
                      ))}
                      {userSearch.trim() && searchedUsers.length === 0 && (
                        <div className="p-3 text-center text-slate-400 text-xs">
                          {t("license.form.noEmployee")}
                        </div>
                      )}
                      {!userSearch.trim() && <div className="p-3 text-center text-slate-400 text-xs">{t("license.form.searchPrompt")}</div>}
                    </div>
                    <div className="mt-1.5 text-[10px] text-slate-400">
                      {t("license.form.selectedEmployees").replace(
                        "{count}",
                        selectedIds.length.toLocaleString(language === "vi" ? "vi-VN" : "en-US"),
                      )}
                    </div>
                  </div>
                ) : field.key === "vendorName" && (resource === "license" || resource === "network") ? (
                  <SearchableSelect
                    value={String(formData.vendorName || "")}
                    options={vendorOptions}
                    onChange={(value) => update("vendorName", value)}
                    placeholder={t("vendor.form.selectVendor")}
                    noResultsLabel={t("vendor.form.noVendor")}
                    customValueLabel={(value) => t("vendor.form.useCustomVendor", "Dùng tên này: {value}").replace("{value}", value)}
                    className="mt-1 w-full p-2 border border-slate-300 rounded-lg font-normal"
                  />
                ) : field.key === "seatsUsed" && resource === "license" ? (
                  <input
                    type="number"
                    value={activeSelectedUserCount}
                    readOnly
                    className="mt-1 w-full bg-slate-100 p-2 border border-slate-300 rounded-lg font-normal text-slate-600"
                    aria-label={t("license.form.seatsAuto")}
                  />
                ) : field.options ? (
                  <select
                    required={field.key === config.required}
                    value={String(
                      formData[field.key as keyof ResourceData] ||
                        field.options[0],
                    )}
                    onChange={(event) => update(field.key, event.target.value)}
                    className="mt-1 w-full p-2 border border-slate-300 rounded-lg font-normal"
                  >
                    {field.options.map((option) => (
                      <option key={option} value={option}>{getOptionLabel(option, field.key)}</option>
                    ))}
                  </select>
                ) : (
                  <input
                    required={field.key === config.required}
                    type={field.type || "text"}
                    value={String(
                      formData[field.key as keyof ResourceData] || "",
                    )}
                    onChange={(event) => update(field.key, event.target.value)}
                    className="mt-1 w-full p-2 border border-slate-300 rounded-lg font-normal"
                  />
                )}
              </label> : null}
              </React.Fragment>
            ))}
          </div>
          <div className="sticky bottom-0 -mx-5 -mb-5 mt-4 border-t border-slate-200 bg-white/95 px-5 py-3 backdrop-blur flex justify-end gap-2">
            {initialData && onArchive && (
              <button type="button" onClick={onArchive} className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold">
                {t("common.archive")}
              </button>
            )}
            {initialData?.assignedTo && resource === "license" && onReturn && (
              <button type="button" onClick={onReturn} className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-xs font-semibold">
                {t("license.return")}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 rounded-lg text-xs font-semibold"
            >
              {resource === "network" ? t("network.form.cancel") : resource === "vendor" ? t("vendor.form.cancel") : resource === "license" ? t("license.form.cancel") : resource === "credential" ? t("settings.cancel") : "Hủy"}
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold"
            >
              {resource === "network"
                ? t(initialData ? "network.form.update" : "network.form.save")
                : resource === "vendor"
                  ? t(initialData ? "vendor.form.update" : "vendor.form.save")
                : resource === "license"
                ? t(initialData ? "license.form.update" : "license.form.save")
                : resource === "credential"
                  ? t(initialData ? "settings.accounts.update" : "settings.accounts.create")
                : initialData ? "Cập nhật" : "Lưu"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 5. HANDOVER MODAL
interface HandoverModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: Laptop | DesktopPC | null;
  assetType: "laptop" | "pc";
  users: UserEmployee[];
  departments: Department[];
  onConfirm: (
    employeeId: string,
    employeeName: string,
    department: string,
    hoDate: string,
    notes?: string,
  ) => void;
}

export const HandoverModal: React.FC<HandoverModalProps> = ({
  isOpen,
  onClose,
  asset,
  assetType,
  users,
  departments,
  onConfirm,
}) => {
  const { t } = useLanguage();
  const [selectedUser, setSelectedUser] = useState("");
  const [department, setDepartment] = useState("");
  const [hoDate, setHoDate] = useState(new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [validationError, setValidationError] = useState("");

  useEffect(() => {
    setSelectedUser("");
    setDepartment("");
    setValidationError("");
  }, [isOpen, asset?.id]);

  if (!isOpen || !asset) return null;

  const companyUsers = users.filter(user => !asset.companyId || user.companyId === asset.companyId);

  const handleSelectUser = (id: string) => {
    setSelectedUser(id);
    const emp = users.find((u) => u.id === id);
    if (emp) {
      setDepartment(emp.department);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUser || !department) {
      setValidationError(t("asset.handover.validation.required"));
      return;
    }
    setValidationError("");
    const selectedEmployee = users.find((user) => user.id === selectedUser);
    if (!selectedEmployee) {
      setValidationError(t("asset.handover.validation.employeeMissing"));
      return;
    }
    onConfirm(selectedEmployee.id, selectedEmployee.fullName, department, hoDate, notes);
  };

  const assetIdentifier =
    (asset as any).serialNumber || (asset as any).pcNumber;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-emerald-50">
          <div className="flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-emerald-600" />
            <h3 className="font-bold text-sm text-slate-900">
              {t("asset.handover.title")}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        {validationError && <div className="mx-4 mt-4 flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>{validationError}</span></div>}

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
            <p className="font-semibold text-slate-800">
              {t("asset.handover.device")}:{" "}
              <span className="font-bold text-blue-600 font-mono">
                {assetIdentifier}
              </span>{" "}
              ({asset.model || asset.type})
            </p>
            <p className="text-slate-500 mt-0.5">
              {t("asset.handover.configuration")}: {asset.cpu} • RAM {asset.ram} • SSD {asset.storage}
            </p>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t("asset.handover.employee")} *
            </label>
            <SearchableSelect
              value={selectedUser}
              onChange={handleSelectUser}
              placeholder={t("users.search")}
              noResultsLabel={t("asset.searchNoResults")}
              required
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 font-semibold"
              options={companyUsers.map(user => ({
                value: user.id,
                label: `${user.fullName} (${user.employeeId}) - ${user.department}`,
                searchText: `${user.fullName} ${user.employeeId}`
              }))}
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t("asset.handover.department")} *
            </label>
            <input
              type="text"
              list="departmentListHandover"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
            />
            <datalist id="departmentListHandover">
              {departments.filter(item => !asset.companyId || item.companyId === asset.companyId).map((department) => (
                <option key={department.id} value={department.name} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t("asset.handover.date")} *
            </label>
            <input
              type="date"
              required
              value={hoDate}
              onChange={(e) => setHoDate(e.target.value)}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500 font-bold"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t("asset.handover.notes")}
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-emerald-500"
              placeholder={t("asset.handover.notesPlaceholder")}
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold"
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg font-bold shadow-md shadow-emerald-500/20"
            >
              {t("asset.handover.confirm")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

// 6. RETURN MODAL
interface ReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: Laptop | DesktopPC | Monitor | DeskPhone | null;
  assetType: "laptop" | "pc" | "monitor" | "desk_phone";
  onConfirm: (returnDate: string, notes?: string) => void;
}

export const ReturnModal: React.FC<ReturnModalProps> = ({
  isOpen,
  onClose,
  asset,
  assetType,
  onConfirm,
}) => {
  const { t } = useLanguage();
  const [returnDate, setReturnDate] = useState(
    new Date().toISOString().split("T")[0],
  );
  const [notes, setNotes] = useState("");

  if (!isOpen || !asset) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConfirm(returnDate, notes);
  };

  const assetIdentifier =
    (asset as any).serialNumber ||
    (asset as any).pcNumber ||
    (asset as any).monitorNumber ||
    (asset as any).deviceCode;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden">
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-amber-50">
          <div className="flex items-center gap-2">
            <RotateCcw className="w-5 h-5 text-amber-600" />
            <h3 className="font-bold text-sm text-slate-900">
              {t("asset.return.title")}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs">
          <div className="bg-slate-50 p-3 rounded-lg border border-slate-200">
            <p className="font-semibold text-slate-800">
              {t("asset.handover.device")}:{" "}
              <span className="font-bold text-amber-700 font-mono">
                {assetIdentifier}
              </span>
            </p>
            <p className="text-slate-600 mt-0.5">
              {t("asset.return.currentHolder")}:{" "}
              <strong>{("sharedName" in asset && asset.sharedName) || asset.employeeName || t("asset.itStock")}</strong>
              {asset.department ? ` (${asset.department})` : ""}
            </p>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t("asset.return.date")} *
            </label>
            <input
              type="date"
              required
              value={returnDate}
              onChange={(e) => setReturnDate(e.target.value)}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500 font-bold"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              {t("asset.return.notes")}
            </label>
            <textarea
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              className="w-full p-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-amber-500"
              placeholder={t("asset.return.notesPlaceholder")}
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold"
            >
              {t("common.cancel")}
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg font-bold shadow-md shadow-amber-500/20"
            >
              {t("asset.return.confirm")}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
