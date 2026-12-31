import React from "react";
import { FileText, Printer, X } from "lucide-react";
import { Laptop, DesktopPC } from "../../../types";
import { useLanguage } from "../../../providers/LanguageProvider";
import { formatDateForLocale } from "../../../lib/date-utils";

// 7. PRINTABLE HANDOVER MINUTES (BIÊN BẢN BÀN GIAO THIẾT BỊ)
interface PcHandoverDocModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: Laptop | DesktopPC | null;
}

export const PcHandoverDocModal: React.FC<PcHandoverDocModalProps> = ({
  isOpen,
  onClose,
  asset,
}) => {
  const { language, t } = useLanguage();
  if (!isOpen || !asset) return null;

  const serial = (asset as any).serialNumber || (asset as any).pcNumber || "";
  const brand = (asset as any).brandName || "Dell/ASUS";
  const model = (asset as any).model || (asset as any).mainboard || "";
  const locale = language === "vi" ? "vi-VN" : "en-US";

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="bg-white rounded-xl shadow-2xl border border-slate-300 w-full max-w-4xl max-h-[95vh] flex flex-col">
        {/* Controls Header (Hidden when printing) */}
        <div className="p-4 border-b border-slate-200 flex items-center justify-between bg-slate-50 rounded-t-xl print:hidden">
          <div className="flex items-center gap-2">
            <FileText className="w-5 h-5 text-indigo-600" />
            <h3 className="font-bold text-sm text-slate-900">
              {t("handoverDoc.title")}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-4 h-4" />
              <span>{t("handoverDoc.print")}</span>
            </button>
            <button
              onClick={onClose}
              className="p-2 text-slate-400 hover:text-slate-600 rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="p-8 overflow-y-auto space-y-6 text-slate-900 text-sm font-serif print:p-0 print:m-0 print:shadow-none">
          {/* Header */}
          <div className="text-center space-y-1 border-b-2 border-slate-900 pb-4">
            <p className="font-bold text-xs uppercase tracking-wider text-slate-600">
              {t("handoverDoc.country")}
            </p>
            <p className="font-semibold text-xs underline">
              {t("handoverDoc.motto")}
            </p>
            <h1 className="text-xl font-bold uppercase tracking-tight pt-4 text-slate-950 font-sans">
              {t("handoverDoc.documentTitle")}
            </h1>
            <p className="text-xs italic text-slate-600">
              {t("handoverDoc.reference")}: BB-IT/{new Date().getFullYear()}/{serial}
            </p>
          </div>

          <p className="text-xs italic">
            {t("handoverDoc.opening").replace("{date}", formatDateForLocale(new Date(), locale))}
          </p>

          {/* Parties */}
          <div className="grid grid-cols-2 gap-6 text-xs bg-slate-50 p-4 rounded-lg border border-slate-200">
            <div>
              <p className="font-bold uppercase text-slate-800 border-b border-slate-300 pb-1 mb-2">
                {t("handoverDoc.sender")}
              </p>
              <p>
                • <strong>{t("handoverDoc.fullName")}:</strong> Nguyễn Quản Trị
              </p>
              <p>
                • <strong>{t("handoverDoc.position")}:</strong> IT System Administrator
              </p>
              <p>
                • <strong>{t("handoverDoc.department")}:</strong> {t("handoverDoc.itDepartment")}
              </p>
            </div>
            <div>
              <p className="font-bold uppercase text-slate-800 border-b border-slate-300 pb-1 mb-2">
                {t("handoverDoc.recipient")}
              </p>
              <p>
                • <strong>{t("handoverDoc.fullName")}:</strong>{" "}
                <strong>
                  {asset.employeeName ||
                    "..........................................."}
                </strong>
              </p>
              <p>
                • <strong>{t("handoverDoc.department")}:</strong>{" "}
                {asset.department ||
                  "..........................................."}
              </p>
              <p>
              </p>
            </div>
          </div>

          {/* Specifications Table */}
          <div>
            <p className="font-bold text-xs uppercase mb-2">
              {t("handoverDoc.specifications")}
            </p>
            <table className="w-full text-xs border border-slate-400 border-collapse">
              <thead>
                <tr className="bg-slate-100 border-b border-slate-400 font-bold text-left">
                  <th className="p-2 border-r border-slate-400">STT</th>
                  <th className="p-2 border-r border-slate-400">{t("handoverDoc.item")}</th>
                  <th className="p-2 border-r border-slate-400">
                    {t("handoverDoc.specificationDetails")}
                  </th>
                  <th className="p-2">{t("handoverDoc.condition")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300">
                <tr>
                  <td className="p-2 border-r border-slate-300 text-center">
                    1
                  </td>
                  <td className="p-2 border-r border-slate-300 font-semibold">
                    {t("handoverDoc.deviceModel")}
                  </td>
                  <td className="p-2 border-r border-slate-300 font-bold">
                    {brand} {model} ({t(`asset.type.${asset.type}`, asset.type)})
                  </td>
                  <td className="p-2 text-emerald-700 font-semibold">
                    {t("handoverDoc.operational")}
                  </td>
                </tr>
                <tr>
                  <td className="p-2 border-r border-slate-300 text-center">
                    2
                  </td>
                  <td className="p-2 border-r border-slate-300 font-semibold">
                    {t("handoverDoc.serial")}
                  </td>
                  <td className="p-2 border-r border-slate-300 font-mono font-bold text-blue-700">
                    {serial}
                  </td>
                  <td className="p-2">{t("handoverDoc.intact")}</td>
                </tr>
                <tr>
                  <td className="p-2 border-r border-slate-300 text-center">
                    3
                  </td>
                  <td className="p-2 border-r border-slate-300 font-semibold">
                    {t("handoverDoc.processor")}
                  </td>
                  <td className="p-2 border-r border-slate-300">{asset.cpu}</td>
                  <td className="p-2">100%</td>
                </tr>
                <tr>
                  <td className="p-2 border-r border-slate-300 text-center">
                    4
                  </td>
                  <td className="p-2 border-r border-slate-300 font-semibold">
                    {t("handoverDoc.memory")}
                  </td>
                  <td className="p-2 border-r border-slate-300 font-bold">
                    {asset.ram}
                  </td>
                  <td className="p-2">{t("handoverDoc.factoryStandard")}</td>
                </tr>
                <tr>
                  <td className="p-2 border-r border-slate-300 text-center">
                    5
                  </td>
                  <td className="p-2 border-r border-slate-300 font-semibold">
                    {t("handoverDoc.storage")}
                  </td>
                  <td className="p-2 border-r border-slate-300">
                    {asset.storage}
                  </td>
                  <td className="p-2">{t("handoverDoc.formatted")}</td>
                </tr>
                <tr>
                  <td className="p-2 border-r border-slate-300 text-center">
                    6
                  </td>
                  <td className="p-2 border-r border-slate-300 font-semibold">
                    {t("handoverDoc.macAddress")}
                  </td>
                  <td className="p-2 border-r border-slate-300 font-mono">
                    {asset.macAddress}
                  </td>
                  <td className="p-2">{t("handoverDoc.radiusRegistered")}</td>
                </tr>
                <tr>
                  <td className="p-2 border-r border-slate-300 text-center">
                    7
                  </td>
                  <td className="p-2 border-r border-slate-300 font-semibold">
                    {t("handoverDoc.operatingSystemSoftware")}
                  </td>
                  <td className="p-2 border-r border-slate-300">
                    {asset.currentOs} • {asset.officeVer}
                  </td>
                  <td className="p-2">{t("handoverDoc.companyLicensed")}</td>
                </tr>
                <tr>
                  <td className="p-2 border-r border-slate-300 text-center">
                    8
                  </td>
                  <td className="p-2 border-r border-slate-300 font-semibold">
                    {t("handoverDoc.accessories")}
                  </td>
                  <td className="p-2 border-r border-slate-300">
                    {t("handoverDoc.accessoryList")}
                  </td>
                  <td className="p-2">{t("handoverDoc.complete")}</td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* Commitments */}
          <div className="space-y-1 text-xs leading-relaxed text-slate-700">
            <p className="font-bold text-slate-900 uppercase">
              {t("handoverDoc.userResponsibilities")}
            </p>
            <p>
              {t("handoverDoc.responsibility.use")}
            </p>
            <p>
              {t("handoverDoc.responsibility.software")}
            </p>
            <p>
              {t("handoverDoc.responsibility.return")}
            </p>
          </div>

          {/* Signatures */}
          <div className="grid grid-cols-2 text-center pt-8 text-xs font-sans">
            <div>
              <p className="font-bold uppercase text-slate-900">
                {t("handoverDoc.sender")}
              </p>
              <p className="text-[11px] italic text-slate-500 mb-16">
                {t("handoverDoc.signature")}
              </p>
              <p className="font-bold text-slate-800">Nguyễn Quản Trị</p>
            </div>
            <div>
              <p className="font-bold uppercase text-slate-900">
                {t("handoverDoc.recipient")}
              </p>
              <p className="text-[11px] italic text-slate-500 mb-16">
                {t("handoverDoc.signature")}
              </p>
              <p className="font-bold text-slate-800">
                {asset.employeeName || "..................................."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
