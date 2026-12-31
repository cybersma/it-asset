import React from "react";
import { FileText, Printer, X } from "lucide-react";
import { Credential, Laptop, DesktopPC } from "../../../types";
import { getVietnamDateKey } from "../../../lib/date-utils";
import { useLanguage } from "../../../providers/LanguageProvider";
import { useSystemSettings } from "../../../providers/SystemSettingsProvider";
import { PcHandoverDocModal } from "./PcHandoverDocModal";

interface HandoverDocModalProps {
  isOpen: boolean;
  onClose: () => void;
  asset: Laptop | DesktopPC | null;
  wifiCredentials?: Credential[];
  canViewWifiCredentials?: boolean;
  deliveredBy?: string;
}

interface InstructionSection {
  title: string;
  paragraphs: string[];
}

const vietnameseInstructions: InstructionSection[] = [
  {
    title: "1. Hạn chế va đập.",
    paragraphs: [
      "Trong khi di chuyển hoặc mang vác bên ngoài, nên cất laptop vào bên trong túi chống shock nhằm hạn chế va đập, cần nhẹ tay khi đặt máy xuống bàn hoặc khi thao tác.",
    ],
  },
  {
    title: "2. Sử dụng pin laptop.",
    paragraphs: [
      "Nên cắm sạc khi pin ở mức dưới 20%, việc để pin tụt đến mức 0% quá thường xuyên sẽ ảnh hưởng xấu đến chất lượng pin về lâu dài.",
      "Nên hạn chế việc cắm sạc trong nhiều ngày liên tục mà không sử dụng đến máy. Việc này có thể khiến pin bị quá nhiệt, chập cháy.",
    ],
  },
  {
    title: "3. Tắt máy khi không sử dụng.",
    paragraphs: [
      "Sau khi sử dụng xong, nên shutdown máy. Để laptop chạy liên tục có thể khiến máy quá nhiệt ảnh hưởng đến tuổi thọ thiết bị và cháy nổ.",
    ],
  },
  {
    title: "4. Cẩn trọng đối với bụi và các chất lỏng.",
    paragraphs: [
      "Không để nước uống hoặc các chất lỏng khác xâm nhập vào laptop.",
      "Hạn chế sử dụng laptop tại các môi trường quá bụi bặm, nhiệt độ quá cao như ngoài trời nắng nóng vì dễ bị hư hỏng do bụi bẩn và quá nhiệt.",
    ],
  },
  {
    title: "5. Lưu ý khi sử dụng các cổng kết nối và adapter sạc",
    paragraphs: [
      "Việc cắm các thiết bị ngoại vi không đúng cách (sử dụng nhiều lực, không đúng kích cỡ hoặc không đúng loại...) có thể khiến các cổng kết nối trên laptop bị hư hỏng.",
      "Chỉ sử dụng adapter sạc được cung cấp đi kèm, việc sử dụng adapter sạc bên thứ ba không đúng chủng loại hoặc có chất lượng kém có thể gây hư hỏng và chập cháy linh kiện.",
    ],
  },
  {
    title: "6. Trách nhiệm khi thiết bị hư hỏng do lỗi cá nhân",
    paragraphs: [
      "Nếu laptop/phụ kiện bị hư hỏng do lỗi hoặc bất cẩn của cá nhân, nhân viên sẽ bị cảnh cáo và có thể phải chịu một phần hoặc toàn bộ chi phí sửa chữa theo quy định của Công ty. Ví dụ:",
      "① Làm đổ nước, cà phê, đồ uống lên laptop　　　　　　　　　② Làm rơi máy hoặc va đập mạnh do bất cẩn",
      "③ Đè vật nặng / để vật lạ làm vỡ màn hình　　　　　　　　　  ④ Tự ý tháo máy hoặc sửa bên ngoài",
    ],
  },
];

const koreanInstructions: InstructionSection[] = [
  {
    title: "1. 충격 방지",
    paragraphs: [
      "노트북을 가지고 자주 외근을 다닐 경우 반드시 충격이 완화 될 수 있게가방에 넣어서 다녀야 하며 주변 사물에 부딪히지 않게 하시고,내려 놓을 때도 살며시 내려 놓는 습관을 가져야 합니다.",
    ],
  },
  {
    title: "2. 과충전 & 방전 주의",
    paragraphs: [
      "배터리가 20% 미만으로 떨어지기 전에 충전하시기 바랍니다.배터리가 자주 0%가 되어 전원이 꺼질 경우, 배터리 수명에 영향을 미칩니다.",
      "충전이 완료되었음에도 어댑터를 제거하지 않고 그대로 사용할 경우,발열로 인해 노트북 수명이 단축될 수 있습니다.",
    ],
  },
  {
    title: "3. 사용 후 전원 반드시 종료",
    paragraphs: [
      "업무 종료 후에는 노트북 전원을 반드시 OFF 하시기 바랍니다.",
      "전원을 계속 켜둘 경우, 과열로 인한 노트북 수명 단축은 물론바이러스 노출, 자료 손상 및 화재로까지 이어질 수 있습니다.",
    ],
  },
  {
    title: "4. 액체 및 먼지 주의",
    paragraphs: [
      "노트북에 이물질, 특히 액체류가 절대로 들어가지 않도록 주의하시기 바랍니다.",
      "이불이나 소파 위에서 노트북을 절대 사용하지 마십시오.먼지 유입으로 인한 손상의 원인이 됩니다..",
    ],
  },
  {
    title: "5. 각종 입력 단자 및 어댑터 잭 연결 시 주의",
    paragraphs: [
      "무리한 힘을 가해 장착하거나, USB 포트를 반대로 꽂거나,정방향이 아닌 상태로 비스듬히 꽂을 경우접촉 단자 손상의 치명적인 원인이 될 수 있습니다.",
    ],
  },
  {
    title: "6. 개인 과실로 인한 고장·파손 시 책임",
    paragraphs: [
      "개인 과실·부주의로 고장·파손 시 경고 조치와 함께 수리비 일부 또는 전액을 본인이 부담할 수 있습니다.",
      "① 물·커피 등 음료를 쏟은 경우　　　　　　　　　　　　　　② 부주의로 떨어뜨리거나 강한 충격을 준 경우",
      "③ 무거운 물건·이물질로 화면이 깨진 경우　　　　　　　　　④ 승인 없이 임의 분해하거나 외부 수리한 경우",
    ],
  },
];

function formatTemplateDate(value: string): string {
  const dateValue = value.slice(0, 10);
  const match = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return value;

  const [, year, month, day] = match;
  const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    Number.isNaN(date.getTime()) ||
    date.toISOString().slice(0, 10) !== dateValue
  ) {
    return value;
  }

  return `${month}/${day}/${year}`;
}

const LaptopHandoverDoc: React.FC<{
  asset: Laptop;
  onClose: () => void;
  deliveredBy: string;
  wifiCredentials: Credential[];
  canViewWifiCredentials: boolean;
}> = ({ asset, onClose, deliveredBy, wifiCredentials, canViewWifiCredentials }) => {
  const { t } = useLanguage();
  const { handoverCompanyName, handoverCompanyAddress } = useSystemSettings();
  const date = formatTemplateDate(asset.hoDate || getVietnamDateKey());
  const getWifiCredential = (title: string) =>
    wifiCredentials.find(
      credential =>
        credential.category === "WIFI_NETWORK" &&
        credential.title.trim().toLowerCase() === title.toLowerCase(),
    );

  const handlePrint = () => {
    window.print();
  };

  return (
    <>
      <style>{`
        .handover-doc-page {
          box-sizing: border-box;
          width: 100%;
          min-height: 270mm;
          margin: 0 auto 1rem;
          padding: 1rem;
          color: #111;
          background: #fff;
          font-family: Arial, sans-serif;
          font-size: 9pt;
          line-height: 1.35;
        }
        .handover-doc-page h1,
        .handover-doc-page h2,
        .handover-doc-page h3,
        .handover-doc-page p {
          margin: 0;
        }
        .handover-doc-page table {
          width: 100%;
          border-collapse: collapse;
        }
        .handover-doc-page th,
        .handover-doc-page td {
          border: 1px solid #444;
          padding: 4px 3px;
          vertical-align: middle;
        }
        .handover-doc-page th {
          font-weight: 700;
          text-align: center;
        }
        .handover-doc-company {
          font-size: 12pt;
          font-weight: 700;
          text-align: left;
        }
        .handover-doc-address {
          text-align: left;
        }
        .handover-doc-title {
          margin-top: 2rem !important;
          font-size: 16pt;
          font-weight: 700;
          text-align: center;
        }
        .handover-doc-date-team {
          display: flex;
          justify-content: space-between;
          gap: 1rem;
          margin: 1rem 0 0.75rem;
          font-weight: 700;
        }
        .handover-doc-asset-table {
          table-layout: fixed;
          font-size: 10pt;
          text-align: center;
        }
        .handover-doc-checklist {
          margin-top: 4rem;
        }
        .handover-doc-checklist h2 {
          margin-bottom: 0.4rem;
          font-size: 11pt;
          font-weight: 700;
        }
        .handover-doc-checklist td {
          height: 1.1rem;
          font-size: 11pt;
        }
        .handover-doc-checklist td:nth-child(3) {
          text-align: center;
          font-size: 14pt;
          font-weight: 700;
        }
        .handover-doc-agreement {
          margin-top: 2rem !important;
          text-align: justify;
        }
        .handover-doc-note {
          display: flex;
          gap: 0.5rem;
          margin-top: 1.5rem;
        }
        .handover-doc-note-space {
          flex: 1;
          min-height: 1.25rem;
          border-bottom: 1px dotted #555;
        }
        .handover-doc-signatures {
          display: grid;
          grid-template-columns: 1fr 1fr;
          margin-top: 8rem;
          text-align: center;
        }
        .handover-doc-signature-space {
          height: 6.5rem;
        }
        .handover-doc-wifi {
          margin-top: 1.25rem;
          font-size: 11pt;
        }
        .handover-doc-wifi-title {
          margin-bottom: 0.4rem !important;
          font-weight: 700;
        }
        .handover-doc-instructions {
          display: grid;
          gap: 0.45rem;
          font-size: 9.5pt;
        }
        .handover-doc-instructions h1 {
          margin-bottom: 0.4rem;
          font-size: 14pt;
          font-weight: 700;
          text-align: left;
        }
        .handover-doc-instructions h1.handover-doc-korean-title {
          margin-top: 0.75rem;
        }
        .handover-doc-instructions h1.handover-doc-vietnamese-title {
          margin-top: 1rem;
        }
        .handover-doc-checklist th:first-child,
        .handover-doc-checklist td:first-child {
          text-align: center;
        }
        .handover-doc-instruction h3 {
          margin-bottom: 0.2rem;
          font-weight: 700;
        }
        .handover-doc-instruction p + p {
          margin-top: 0.2rem;
        }
        @media print {
          @page {
            size: A4;
            margin: 12.7mm;
          }
          html,
          body {
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
          }
          #root {
            position: static !important;
            transform: none !important;
          }
          body * {
            visibility: hidden !important;
          }
          .handover-doc-overlay,
          .handover-doc-overlay * {
            visibility: visible !important;
          }
          .handover-doc-overlay {
            position: absolute !important;
            inset: 0 auto auto 0 !important;
            display: block !important;
            width: 100% !important;
            padding: 0 !important;
            overflow: visible !important;
            background: #fff !important;
          }
          .handover-doc-card {
            display: block !important;
            width: 100% !important;
            max-width: none !important;
            max-height: none !important;
            overflow: visible !important;
            border: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
          }
          .handover-doc-controls {
            display: none !important;
          }
          .handover-doc-body {
            display: block !important;
            padding: 0 !important;
            overflow: visible !important;
          }
          .handover-doc-page {
            min-height: 0;
            margin: 0;
            padding: 0;
            break-after: page;
            page-break-after: always;
          }
          .handover-doc-page:last-child {
            break-after: auto;
            page-break-after: auto;
          }
        }
      `}</style>
      <div
        className="handover-doc-overlay fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/70 p-4 backdrop-blur-sm"
        onClick={event => {
          if (event.target === event.currentTarget) onClose();
        }}
      >
        <div className="handover-doc-card flex max-h-[95vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-slate-300 bg-white shadow-2xl">
          <div className="handover-doc-controls flex items-center justify-between border-b border-slate-200 bg-slate-50 p-4">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-indigo-600" />
              <h3 className="text-sm font-bold text-slate-900">
                {t("handoverDoc.title")}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={handlePrint}
                className="flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-indigo-500"
              >
                <Printer className="h-4 w-4" />
                <span>{t("handoverDoc.print")}</span>
              </button>
              <button
                onClick={onClose}
                className="rounded-lg p-2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
          </div>

          <div className="handover-doc-body space-y-4 overflow-y-auto p-4">
            <div className="handover-doc-page">
              <header>
                <p className="handover-doc-company">{handoverCompanyName}</p>
                {handoverCompanyAddress && (
                  <p className="handover-doc-address">
                    {handoverCompanyAddress.split(/\r?\n/).map((line, index, arr) => (
                      <React.Fragment key={index}>
                        {line}
                        {index < arr.length - 1 && <br />}
                      </React.Fragment>
                    ))}
                  </p>
                )}
                <h1 className="handover-doc-title">
                  IT EQUIPMENT DELIVERY NOTE
                </h1>
              </header>

              <div className="handover-doc-date-team">
                <span>Date: {date}</span>
                <span>Team: {asset.department}</span>
              </div>

              <table className="handover-doc-asset-table">
                <colgroup>
                  <col style={{ width: "22%" }} />
                  <col style={{ width: "18%" }} />
                  <col style={{ width: "17%" }} />
                  <col style={{ width: "9%" }} />
                  <col style={{ width: "9%" }} />
                  <col style={{ width: "9%" }} />
                  <col style={{ width: "9%" }} />
                  <col style={{ width: "9%" }} />
                </colgroup>
                <thead>
                  <tr>
                    <th>Employee Name</th>
                    <th>Description</th>
                    <th>Serial Number</th>
                    <th>Adapter Power</th>
                    <th>Mouse</th>
                    <th>Bag</th>
                    <th>Adapter network</th>
                    <th>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{asset.employeeName}</td>
                    <td>{asset.model}</td>
                    <td>{asset.serialNumber}</td>
                    <td>01</td>
                    <td>01</td>
                    <td>01</td>
                    <td>01</td>
                    <td>-</td>
                  </tr>
                </tbody>
              </table>

              <section className="handover-doc-checklist">
                <h2>Checklist:</h2>
                <table>
                  <thead>
                    <tr>
                      <th>ST</th>
                      <th>Item</th>
                      <th>Good</th>
                      <th>Other</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      "Screen is intact",
                      "Appearance",
                      "Battery status",
                    ].map((item, index) => (
                      <tr key={item}>
                        <td>{index + 1}</td>
                        <td>{item}</td>
                        <td aria-label="Good">✓</td>
                        <td />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>

              <p className="handover-doc-agreement">
                I agree to keep the property in working condition and to notify
                IT management if the property malfunction in any way, or be lost
                or stolen. Further, I agree to return this property at the end
                of my employment. While I use all the IT equipment provided by
                the Company, if there is any damage or problem due to personal
                reasons, I will take full responsibility and all the costs of
                repairing the equipment. This note is printed out in two
                copies, each site keeps a copy.
              </p>

              <div className="handover-doc-note">
                <strong>Note:</strong>
                <span className="handover-doc-note-space" />
              </div>

              <div className="handover-doc-signatures">
                <div>
                  <strong>Delivered by</strong>
                  <div className="handover-doc-signature-space" />
                  <p>{deliveredBy}</p>
                </div>
                <div>
                  <strong>Received by</strong>
                  <div className="handover-doc-signature-space" />
                  <p>(Sign &amp; Full name)</p>
                </div>
              </div>

              <section className="handover-doc-wifi">
                <table>
                  <thead>
                    <tr>
                      <th>NAME</th>
                      <th>ACCOUNT</th>
                      <th>PASSWORD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {["Wi-Fi Office", "Wi-Fi Guest"].map(name => {
                      const credential = canViewWifiCredentials
                        ? getWifiCredential(name)
                        : undefined;
                      const unavailable = canViewWifiCredentials
                        ? "Not configured"
                        : "Credential access required";

                      return (
                        <tr key={name}>
                          <td>{name}</td>
                          <td>{credential?.username || unavailable}</td>
                          <td>{credential?.password || unavailable}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </section>
            </div>

            <section className="handover-doc-page">
              <div className="handover-doc-instructions">
                <h1 className="handover-doc-vietnamese-title">
                  Lưu ý khi sử dụng laptop
                </h1>
                {vietnameseInstructions.map(section => (
                  <div className="handover-doc-instruction" key={section.title}>
                    <h3>{section.title}</h3>
                    {section.paragraphs.map(paragraph => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                ))}

                <h1 className="handover-doc-korean-title">노트북 사용 주의사항</h1>
                {koreanInstructions.map(section => (
                  <div className="handover-doc-instruction" key={section.title}>
                    <h3>{section.title}</h3>
                    {section.paragraphs.map(paragraph => (
                      <p key={paragraph}>{paragraph}</p>
                    ))}
                  </div>
                ))}
              </div>
            </section>
          </div>
        </div>
      </div>
    </>
  );
};

export const HandoverDocModal: React.FC<HandoverDocModalProps> = props => {
  const { asset } = props;
  if (!props.isOpen || !asset) return null;

  if ("serialNumber" in asset) {
    return (
      <LaptopHandoverDoc
        asset={asset}
        onClose={props.onClose}
        deliveredBy={props.deliveredBy || "—"}
        wifiCredentials={props.wifiCredentials || []}
        canViewWifiCredentials={props.canViewWifiCredentials === true}
      />
    );
  }

  return (
    <PcHandoverDocModal
      isOpen={props.isOpen}
      onClose={props.onClose}
      asset={asset}
    />
  );
};
