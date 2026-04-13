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
  const base64 = stored.slice(COMPRESSED_PREFIX.length);
  const buffer = Buffer.from(base64, 'base64');
  return gunzipSync(buffer).toString('utf-8');
}

export function isCompressed(stored: string): boolean {
  return stored.startsWith(COMPRESSED_PREFIX);
}
