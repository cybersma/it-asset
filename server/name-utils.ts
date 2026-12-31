/**
 * Tiện ích sinh email & username từ tên nhân viên.
 *
 * QUY TẮC SINH USERNAME/EMAIL:
 * - Tiếng Việt: [Tên cuối (họ)] + [chữ cái đầu của mọi tên trước, theo thứứ]
 *   "PHAM QUANG TRUONG" → "truongpq" (TRUONG + P + Q)
 *   "Nguyen Thi Anh Thu" → "thunta" (Thu + N + T + A)
 * - Tiếng Anh / Nước ngoài: [chữ cái đầu của mọi tên (given names)] + [Họ (last name)]
 *   "Yun, Hyun-Sub" → "hsyun" (H + S + yun)
 *   "Kim, Na Ra" → "nrkim" (N + R + kim)
 *   "Jin Woo Jeon" → "jwjeon" (J + W + jeon)
 */

// Chuẩn hóa tiếng Việt không dấu
export function removeVietnameseDiacritics(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

// Tách tên theo format "Họ, Tên" (comma) → { lastName, givenNames[] }
function splitCommaName(fullName: string): { lastName: string; givenNames: string[] } | null {
  if (!fullName.includes(',')) return null;
  const [last, ...rest] = fullName.split(',').map(s => s.trim()).filter(Boolean);
  if (!last) return null;
  const givenNames = rest.join(' ').split(/[\s-]+/).filter(Boolean);
  return { lastName: last, givenNames };
}

/**
 * Sinh username từ full name theo quy tắc công ty.
 * - Format "Họ, Tên" (comma) — tiếng Anh / nước ngoài: [chữ cái đầu given names] + [họ]
 *   "Yun, Hyun-Sub" → "hsyun", "Kim, Na Ra" → "nrkim"
 * - Không comma — tiếng Việt: [tên cuối] + [chữ cái đầu mọi tên trước theo thứứ]
 *   "PHAM QUANG TRUONG" → "truongpq", "Nguyen Thi Anh Thu" → "thunta"
 */
export function generateUsername(fullName: string): string {
  const clean = removeVietnameseDiacritics(fullName.trim()).toLowerCase();

  // Format "Họ, Tên" (comma) — tiếng Anh / nước ngoài
  const comma = splitCommaName(clean);
  if (comma) {
    const initials = comma.givenNames.map(g => g[0] || '').join('');
    return (initials + comma.lastName).toLowerCase();
  }

  const parts = clean.split(/[\s-]+/).filter(Boolean);
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0];

  // Không comma — tiếng Việt: tên cuối + chữ cái đầu mọi tên trước (theo thứứ)
  const lastName = parts[parts.length - 1]; // tên cuối (họ)
  const preceding = parts.slice(0, -1); // mọi tên trước
  const initials = preceding.map(p => p[0] || '').join('');
  return (lastName + initials).toLowerCase();
}

/**
 * Sinh email từ full name + domain.
 * - Tiếng Anh: "Yun, Hyun-Sub" → "hsyun@example.com"
 * - Tiếng Việt: "Nguyen Thi Anh Thu" → "thunta@example.com"
 */
export function generateEmail(fullName: string, domain: string): string {
  const username = generateUsername(fullName);
  const cleanDomain = domain.replace(/^@/, '').trim();
  return `${username}@${cleanDomain}`;
}

/**
 * Kiểm tra username/email đã tồn tại trong bảng users.
 */
export async function checkUsernameExists(username: string, users: any[]): Promise<boolean> {
  return users.some(u => u.username && u.username.toLowerCase() === username.toLowerCase());
}

export async function checkEmailExistsInUsers(email: string, users: any[]): Promise<boolean> {
  return users.some(u => u.email && u.email.toLowerCase() === email.toLowerCase());
}