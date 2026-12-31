const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class CredentialEncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CredentialEncryptionError';
  }
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

function fromHex(value: string): Uint8Array {
  if (!/^(?:[0-9a-f]{2})+$/i.test(value)) {
    throw new CredentialEncryptionError('Thông tin mã hóa credential không hợp lệ');
  }
  return Uint8Array.from(value.match(/.{2}/g) || [], byte => Number.parseInt(byte, 16));
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array {
  try {
    return Uint8Array.from(atob(value), character => character.charCodeAt(0));
  } catch {
    throw new CredentialEncryptionError('Thông tin mã hóa credential không hợp lệ');
  }
}

const importedKeyCache = new Map<string, Promise<CryptoKey>>();

async function getKey(configuredKey: string | undefined): Promise<CryptoKey> {
  if (!configuredKey) {
    throw new CredentialEncryptionError('CREDENTIALS_ENCRYPTION_KEY chưa được cấu hình');
  }
  let cached = importedKeyCache.get(configuredKey);
  if (!cached) {
    cached = (async () => {
      const rawKey = /^[0-9a-f]{64}$/i.test(configuredKey)
        ? fromHex(configuredKey)
        : new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(configuredKey)));
      return crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
    })();
    importedKeyCache.set(configuredKey, cached);
    if (importedKeyCache.size > 16) {
      const oldest = importedKeyCache.keys().next().value;
      if (oldest) importedKeyCache.delete(oldest);
    }
  }
  return cached;
}

export async function encryptCredentialPassword(
  password: string,
  configuredKey: string | undefined
): Promise<string> {
  const key = await getKey(configuredKey);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: nonce, tagLength: 128 },
    key,
    encoder.encode(password)
  ));
  const tag = encrypted.slice(-16);
  const ciphertext = encrypted.slice(0, -16);
  return `v1:${toHex(nonce)}:${toHex(tag)}:${toBase64(ciphertext)}`;
}

export async function decryptCredentialPassword(
  value: string,
  configuredKey: string | undefined
): Promise<string> {
  if (!value.startsWith('v1:')) return value;
  const [, nonceHex, tagHex, ciphertextBase64] = value.split(':');
  if (!nonceHex || !tagHex || !ciphertextBase64) {
    throw new CredentialEncryptionError('Thông tin mã hóa credential không hợp lệ');
  }
  const nonce = fromHex(nonceHex);
  const tag = fromHex(tagHex);
  const ciphertext = fromBase64(ciphertextBase64);
  const encrypted = new Uint8Array(ciphertext.length + tag.length);
  encrypted.set(ciphertext);
  encrypted.set(tag, ciphertext.length);
  try {
    const key = await getKey(configuredKey);
    const decrypted = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: nonce, tagLength: 128 },
      key,
      encrypted
    );
    return decoder.decode(decrypted);
  } catch (error) {
    if (error instanceof CredentialEncryptionError) throw error;
    throw new CredentialEncryptionError('Không thể giải mã credential bằng khóa đã cấu hình');
  }
}
