// ============================================================================
// MÔ TẢ QUY TẮC SINH USERNAME / EMAIL — dùng trong prompt AI
// ============================================================================
// Logic sinh username thực tế nằm ở server/name-utils.ts.
// ============================================================================

export interface UsernameRule {
  name: string;          // Tên quy tắc (VD: 'Tiếng Việt', 'Tiếng Anh / Nước ngoài')
  description: string;   // Mô tả quy tắc đầy đủ (hiển thị user + AI Agent)
  example: string;       // Ví dụ: "PHAM QUANG TRUONG → truongpq"
}

export const SERVICE_TYPE_OPTIONS = ['DIGITAL_SOFTWARE', 'INFRASTRUCTURE', 'SUPPORT', 'OTHER'] as const;

export const SERVICE_TYPE_LABELS: Record<string, string> = {
  DIGITAL_SOFTWARE: 'Phần mềm & Dịch vụ số',
  INFRASTRUCTURE: 'Hạ tầng & Đường truyền',
  SUPPORT: 'Thiết bị & Bảo trì',
  OTHER: 'Khác'
};

export const SERVICE_LICENSE_LABELS: Record<string, string> = {
  SUBSCRIPTION: 'Thuê bao',
  PERPETUAL: 'Vĩnh viễn',
  OEM: 'OEM',
  VOLUME: 'Theo số lượng lớn'
};

export const SERVICE_BILLING_LABELS: Record<string, string> = {
  MONTHLY: 'Hàng tháng',
  ANNUAL: 'Hàng năm',
  ONE_TIME: 'Một lần'
};

export const VENDOR_TYPE_OPTIONS = [
  'ISP_NETWORK',
  'HARDWARE_SUPPLIER',
  'SOFTWARE_SAAS',
  'MAINTENANCE_SERVICE',
  'CLOUD_HOSTING',
  'OTHER'
] as const;

export const VENDOR_TYPE_LABELS: Record<string, string> = {
  ISP_NETWORK: 'Nhà mạng / Internet',
  HARDWARE_SUPPLIER: 'Nhà cung cấp phần cứng',
  SOFTWARE_SAAS: 'Phần mềm / SaaS',
  MAINTENANCE_SERVICE: 'Bảo trì / Dịch vụ kỹ thuật',
  CLOUD_HOSTING: 'Cloud / Lưu trữ',
  OTHER: 'Khác'
};

export const VENDOR_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Đang hợp tác',
  INACTIVE: 'Ngưng hợp tác'
};

export const ASSET_STATUS_LABELS: Record<string, string> = {
  IN_USE: 'Đang sử dụng',
  IN_STOCK: 'Trong kho',
  MAINTENANCE: 'Đang sửa chữa',
  DISPOSED: 'Đã thanh lý'
};

export const USERNAME_RULES: UsernameRule[] = [
  {
    name: 'Tiếng Việt (không dấu comma)',
    description: '[Tên cuối (họ)] + [chữ cái đầu của mọi tên trước, theo thứứ]',
    example: 'PHAM QUANG TRUONG → truongpq • Nguyen Thi Anh Thu → thunta'
  },
  {
    name: 'Tiếng Anh / Nước ngoài (có dấu comma "Họ, Tên")',
    description: '[chữ cái đầu của mọi tên (given names)] + [Họ (last name)]',
    example: 'Yun, Hyun-Sub → hsyun • Kim, Na Ra → nrkim'
  }
];

// Chuỗi mô tả quy tắc — dùng trong AI Agent prompt (ngữ cảng)
export function getUsernameRulesContext(): string {
  return USERNAME_RULES.map(r => `- ${r.name}: ${r.description} (VD: ${r.example})`).join('\n');
}

