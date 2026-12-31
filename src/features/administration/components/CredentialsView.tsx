import React, { useEffect, useMemo, useState } from "react";
import {
  Clipboard,
  Eye,
  EyeOff,
  LockKeyhole,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Company, Credential } from "../../../types";
import { RowActions } from "../../../components/RowActions";
import { DetailModal } from "../../../components/DetailModal";
import { matchesSearch } from "../../../lib/search-utils";
import { useLanguage } from "../../../providers/LanguageProvider";
import { useSystemSettings } from "../../../providers/SystemSettingsProvider";
interface Props {
  items: Credential[];
  companies: Company[];
  initialSearch?: string;
  detailId?: string | null;
  onOpenDetail?: (id: string) => void;
  onCloseDetail?: () => void;
  onAdd: () => void;
  onEdit: (item: Credential) => void;
  onCopy: (value: string) => void;
  canEdit?: boolean;
}
export const CredentialsView: React.FC<Props> = ({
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
  const { t, language } = useLanguage();
  const { companySelectorEnabled, defaultFilterCompanyId } = useSystemSettings();
  const securityLabel = (value?: string) =>
    value ? t(`credential.security.${value}`, value) : "--";
  const categoryLabel = (value?: string) =>
    value ? t(`credential.category.${value}`, value) : "--";
  const [search, setSearch] = useState(initialSearch);
  const [company, setCompany] = useState(() => defaultFilterCompanyId || "ALL");
  const [visible, setVisible] = useState<Record<string, boolean>>({});
  const [viewTarget, setViewTarget] = useState<Credential | null>(null);
  const openDetail = (item: Credential) => {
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
    const item = items.find(credential => credential.id === detailId);
    if (item) setViewTarget(item);
    else onCloseDetail?.();
  }, [detailId, items]);

  const companyItems = items.filter(item =>
    !companySelectorEnabled || company === "ALL" || item.companyId === company
  );
  const filtered = useMemo(
    () =>
      companyItems.filter(
        (i) =>
          matchesSearch(Object.values(i).join(" "), search),
      ),
    [companyItems, search],
  );
  const levelClass = (level: string) =>
    level === "CONFIDENTIAL"
      ? "bg-rose-50 text-rose-700"
      : level === "RESTRICTED"
        ? "bg-amber-50 text-amber-700"
        : "bg-blue-50 text-blue-700";
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900">
            {t("credential.title")}
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            {t("credential.description")}
          </p>
        </div>
        {canEdit && (
          <button
            onClick={onAdd}
            className="inline-flex w-[124px] items-center justify-center gap-2 px-3 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold"
          >
            <Plus className="w-4 h-4" /> {t("credential.add")}
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-3">
        {[
          [t("credential.total"), companyItems.length],
          [
            t("credential.confidential"),
            companyItems.filter((i) => i.securityLevel === "CONFIDENTIAL").length,
          ],
          [
            t("credential.networkDevices"),
            companyItems.filter((i) => i.category === "NETWORK_EQUIPMENT").length,
          ],
        ].map(([label, value]) => (
          <div
            key={String(label)}
            className="bg-white border border-slate-200 rounded-xl p-4"
          >
            <div className="text-[11px] uppercase font-bold text-slate-400">
              {label}
            </div>
            <div className="text-xl font-bold text-slate-900 mt-1">
              {Number(value).toLocaleString(language === "vi" ? "vi-VN" : "en-US")}
            </div>
          </div>
        ))}
      </div>
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-2">
          <div className="relative min-w-56 max-w-xl flex-1">
            <Search className="absolute left-3 top-2.5 w-4 h-4 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t("credential.search")}
              className="w-full pl-9 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
            />
          </div>
          {companySelectorEnabled && <select
            value={company}
            onChange={event => setCompany(event.target.value)}
            className="px-3 py-2 border border-slate-200 rounded-lg text-xs"
          >
            <option value="ALL">{t("asset.allCompanies")}</option>
            {companies.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>}
        </div>
        <div className="overflow-x-auto divide-y divide-slate-100">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="p-4 grid grid-cols-[minmax(260px,1.5fr)_minmax(180px,1fr)_minmax(210px,1.2fr)_120px_44px] items-center gap-4 min-w-[980px]"
            >
              <div className="min-w-0 flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-600 flex items-center justify-center">
                  <LockKeyhole className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-slate-800 break-words">
                    {item.title}
                  </div>
                  <div className="text-[10px] text-slate-400">
                    {categoryLabel(item.category)} · {item.associatedDevice}
                  </div>
                </div>
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1 font-mono text-xs text-slate-700">
                  {item.username}
                  <button
                    onClick={() => onCopy(item.username)}
                    className="p-1 text-blue-600"
                    title={t("credential.copyUsername")}
                  >
                    <UserRound className="w-4 h-4" />
                  </button>
                </div>
                <div className="flex items-center gap-1 mt-1">
                  <code className="text-xs bg-slate-50 px-2 py-1 rounded">
                    {visible[item.id] ? item.password : "••••••••"}
                  </code>
                  <button
                    onClick={() =>
                      setVisible((v) => ({ ...v, [item.id]: !v[item.id] }))
                    }
                    className="p-1 text-slate-500"
                    title={t("credential.togglePassword")}
                  >
                    {visible[item.id] ? (
                      <EyeOff className="w-4 h-4" />
                    ) : (
                      <Eye className="w-4 h-4" />
                    )}
                  </button>
                  <button
                    onClick={() => onCopy(item.password)}
                    className="p-1 text-blue-600"
                    title={t("credential.copyPassword")}
                  >
                    <Clipboard className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="min-w-0 text-xs text-slate-500 break-all">
                {item.targetUrl || "-"}
                <br />
                {t("credential.port")} {item.port || "-"}
              </div>
              <span
                className={`justify-self-start px-2 py-1 rounded-full text-[10px] font-bold whitespace-nowrap ${levelClass(item.securityLevel)}`}
              >
                {securityLabel(item.securityLevel)}
              </span>
              <div className="justify-self-end flex gap-1">
                <RowActions onView={() => openDetail(item)} />
              </div>
            </div>
          ))}
          {filtered.length === 0 && (
            <div className="p-10 text-center text-sm text-slate-400">
              {t("credential.noResults")}
            </div>
          )}
        </div>
      </div>
      <DetailModal
        isOpen={!!viewTarget}
        onClose={closeDetail}
        title={viewTarget?.title || ""}
        subtitle={categoryLabel(viewTarget?.category)}
        icon={<ShieldCheck className="w-5 h-5 text-rose-600" />}
        fields={[
          { label: t("credential.username"), value: viewTarget?.username || "--" },
          { label: t("credential.port"), value: viewTarget?.port || "--" },
          {
            label: t("credential.urlIp"),
            value: viewTarget?.targetUrl || "--",
            span: true,
          },
          {
            label: t("credential.linkedDevice"),
            value: viewTarget?.associatedDevice || "--",
          },
          { label: t("credential.securityLevel"), value: securityLabel(viewTarget?.securityLevel) },
          { label: t("credential.notes"), value: viewTarget?.notes || "--", span: true },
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
