import React, { useEffect, useMemo, useState } from "react";
import { Building2, Copy, Phone, Plus, Search, Handshake } from "lucide-react";
import { Company, Vendor } from "../../../types";
import { RowActions } from "../../../components/RowActions";
import { DetailModal } from "../../../components/DetailModal";
import { useSystemSettings } from "../../../providers/SystemSettingsProvider";
import { matchesSearch } from "../../../lib/search-utils";
import { VENDOR_STATUS_LABELS, VENDOR_TYPE_LABELS, VENDOR_TYPE_OPTIONS } from "../../../constants";
import { useLanguage } from "../../../providers/LanguageProvider";
interface Props {
  items: Vendor[];
  companies: Company[];
  initialSearch?: string;
  detailId?: string | null;
  onOpenDetail?: (id: string) => void;
  onCloseDetail?: () => void;
  onAdd: () => void;
  onEdit: (item: Vendor) => void;
  onCopy: (value: string) => void;
  canEdit?: boolean;
}
export const VendorsView: React.FC<Props> = ({
  items,
  companies,
  initialSearch = "",
  detailId,
  onOpenDetail,
  onCloseDetail,
  onAdd,
  onEdit,
  onCopy,
  canEdit = true,
}) => {
  const { t } = useLanguage();
  const { companySelectorEnabled, defaultFilterCompanyId } = useSystemSettings();
  const [search, setSearch] = useState(initialSearch);
  const [type, setType] = useState("ALL");
  const [company, setCompany] = useState(() => defaultFilterCompanyId || "ALL");
  const [viewTarget, setViewTarget] = useState<Vendor | null>(null);
  const openDetail = (item: Vendor) => {
    setViewTarget(item);
    onOpenDetail?.(item.id);
  };
  const closeDetail = () => {
    setViewTarget(null);
    onCloseDetail?.();
  };

  useEffect(() => {
    if (!detailId) {
      setViewTarget(null);
      return;
    }
    const item = items.find(vendor => vendor.id === detailId);
    if (item) setViewTarget(item);
    else onCloseDetail?.();
  }, [detailId, items]);

  const types = [...new Set([...VENDOR_TYPE_OPTIONS, ...items.map((i) => i.vendorType)])];
  const companyItems = items.filter(i =>
    !companySelectorEnabled || company === "ALL" || i.companyId === company
  );
  const activeItems = companyItems.filter((i) => i.status === "ACTIVE");
  const filtered = useMemo(
    () =>
      activeItems.filter(
        (i) =>
          matchesSearch(Object.values(i).join(" "), search) &&
          (type === "ALL" || i.vendorType === type) &&
              (!companySelectorEnabled || company === "ALL" || i.companyId === company),
      ),
            [activeItems, search, type, company, companySelectorEnabled],
  );
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {t('vendor.title')}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {t('vendor.description')}
          </p>
        </div>
        {canEdit && (
          <button
            onClick={onAdd}
            className="inline-flex w-[124px] items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" /> {t('vendor.add')}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {[
          [t('vendor.total'), companyItems.length],
          [t('vendor.active'), companyItems.filter((i) => i.status === "ACTIVE").length],
          [
            t('vendor.isp'),
            companyItems.filter((i) => i.vendorType === "ISP_NETWORK").length,
          ],
        ].map(([label, value]) => (
          <div
            key={String(label)}
            className="bg-white border border-slate-200 rounded-xl p-4"
          >
            <div className="text-[11px] uppercase font-bold text-slate-400">
              {label}
            </div>
            <div className="text-xl font-bold text-slate-900 mt-1">{value}</div>
          </div>
        ))}
      </div>
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap gap-2 items-center">
          <div className="relative flex-1 min-w-56">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('vendor.search')}
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          <select
            value={type}
            onChange={(e) => setType(e.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg text-xs"
          >
            <option value="ALL">{t('vendor.allTypes')}</option>
            {types.map((vendorType) => (
              <option key={vendorType} value={vendorType}>
                {t(`vendor.type.${vendorType}`, VENDOR_TYPE_LABELS[vendorType] || vendorType)}
              </option>
            ))}
          </select>
          {companySelectorEnabled && <select
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              className="px-3 py-2 border border-slate-200 rounded-lg text-xs"
            >
              <option value="ALL">{t('network.allCompanies')}</option>
              {companies.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>}
        </div>
        <div className="grid md:grid-cols-2 gap-3 p-4">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="border border-slate-200 rounded-xl p-4"
            >
              <div className="flex justify-between gap-3">
                <div className="flex gap-3">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
                    <Building2 className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="font-bold text-sm text-slate-800">
                      {item.name}
                    </h3>
                    <div className="font-mono text-[10px] text-slate-400">
                      {item.vendorCode} · {t(`vendor.type.${item.vendorType}`, VENDOR_TYPE_LABELS[item.vendorType] || item.vendorType)}
                    </div>
                  </div>
                </div>
                <span className="text-[10px] font-bold text-emerald-700">
                  {t(`vendor.status.${item.status}`, VENDOR_STATUS_LABELS[item.status] || item.status)}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-3 line-clamp-2">
                {item.servicesProvided || t('vendor.noDescription')}
              </p>
              <div className="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-500">
                <span>
                  {t('vendor.contact')}:{" "}
                  <b className="text-slate-700">{item.contactPerson || "-"}</b>
                </span>
                <span>
                  SLA: <b className="text-slate-700">{item.sla || "-"}</b>
                </span>
                <span className="flex items-center gap-1">
                  <Phone className="w-3 h-3" />
                  {item.supportHotline || item.phone || "-"}
                </span>
                <span>
                  {t('vendor.contract')}:{" "}
                  <b className="text-slate-700">{item.contractNumber || "-"}</b>
                </span>
              </div>
              <div className="flex justify-end gap-1 mt-3">
                <button
                  onClick={() => onCopy(item.supportHotline || item.phone)}
                  className="p-1.5 text-emerald-600"
                  title={t('vendor.copyHotline')}
                >
                  <Copy className="w-4 h-4" />
                </button>
                <RowActions onView={() => openDetail(item)} />
              </div>
            </article>
          ))}
          {filtered.length === 0 && (
            <div className="p-10 text-center text-sm text-slate-400 col-span-full">
              {t('vendor.noResults')}
            </div>
          )}
        </div>
      </div>
      <DetailModal
        isOpen={!!viewTarget}
        onClose={closeDetail}
        title={viewTarget?.name || ""}
        subtitle={viewTarget?.vendorCode}
        icon={<Handshake className="w-5 h-5 text-emerald-600" />}
        fields={[
          {
            label: t('organization.company'),
            value:
              companies.find((item) => item.id === viewTarget?.companyId)
                ?.name || "--",
          },
          { label: t('vendor.typeLabel'), value: t(`vendor.type.${viewTarget?.vendorType}`, VENDOR_TYPE_LABELS[viewTarget?.vendorType || ""] || viewTarget?.vendorType || "--") },
          { label: t('asset.status'), value: t(`vendor.status.${viewTarget?.status}`, VENDOR_STATUS_LABELS[viewTarget?.status || ""] || viewTarget?.status || "--") },
          { label: t('vendor.contact'), value: viewTarget?.contactPerson || "--" },
          { label: t('vendor.phone'), value: viewTarget?.phone || "--" },
          { label: t('vendor.hotline'), value: viewTarget?.supportHotline || "--" },
          { label: "SLA", value: viewTarget?.sla || "--" },
          { label: "Email", value: viewTarget?.email || "--", span: true },
          { label: t('vendor.address'), value: viewTarget?.address || "--", span: true },
          {
            label: t('vendor.services'),
            value: viewTarget?.servicesProvided || "--",
            span: true,
          },
          { label: t('asset.notes'), value: viewTarget?.notes || "--", span: true },
        ]}
        onEdit={
          viewTarget
            ? () => {
                onEdit(viewTarget);
              }
            : undefined
        }
        canEdit={canEdit}
      />
    </div>
  );
};
