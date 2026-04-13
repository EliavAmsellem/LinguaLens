import { gzipSync, gunzipSync } from 'zlib';

const COMPRESSED_PREFIX = 'gz:';

export function compressContent(text: string): string {
  const compressed = gzipSync(Buffer.from(text, 'utf-8'));
  return COMPRESSED_PREFIX + compressed.toString('base64');
}

export function decompressContent(stored: string): string {
  if (!stored.startsWith(COMPRESSED_PREFIX)) {
    return stored;
  }
  try {
    const base64 = stored.slice(COMPRESSED_PREFIX.length);
    const buffer = Buffer.from(base64, 'base64');
    if (buffer.length < 2 || buffer[0] !== 0x1f || buffer[1] !== 0x8b) {
      return stored;
    }
    return gunzipSync(buffer).toString('utf-8');
  } catch {
    return stored;
  }
}

export function isCompressed(stored: string): boolean {
  if (!stored.startsWith(COMPRESSED_PREFIX)) {
    return false;
  }
  try {
    const base64 = stored.slice(COMPRESSED_PREFIX.length);
    const buffer = Buffer.from(base64, 'base64');
    return buffer.length >= 2 && buffer[0] === 0x1f && buffer[1] === 0x8b;
  } catch {
    return false;
  }
}
