import type { CapturedNetworkRequest } from './types';

export type AssetCategory =
  | 'image'
  | 'json'
  | 'script'
  | 'stylesheet'
  | 'font'
  | 'media'
  | 'other';

const MIME_TO_EXT: Record<string, string> = {
  'application/json': '.json',
  'application/problem+json': '.json',
  'application/ld+json': '.json',
  'text/json': '.json',
  'image/png': '.png',
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/x-icon': '.ico',
  'image/vnd.microsoft.icon': '.ico',
  'image/avif': '.avif',
  'application/javascript': '.js',
  'text/javascript': '.js',
  'application/x-javascript': '.js',
  'text/css': '.css',
  'text/html': '.html',
  'application/xhtml+xml': '.html',
  'font/woff2': '.woff2',
  'application/font-woff2': '.woff2',
  'font/woff': '.woff',
  'application/font-woff': '.woff',
  'font/ttf': '.ttf',
  'application/x-font-ttf': '.ttf',
  'font/otf': '.otf',
  'application/xml': '.xml',
  'text/xml': '.xml',
  'text/plain': '.txt',
  'application/pdf': '.pdf',
  'application/wasm': '.wasm',
};

const PREVIEWABLE_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/svg+xml',
]);

const PREVIEWABLE_IMAGE_EXTS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.avif',
  '.ico',
  '.svg',
]);

function normalizeMime(mimeType?: string): string {
  return (mimeType ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
}

function getPathnameExt(rawUrl: string): string {
  try {
    const pathname = new URL(rawUrl).pathname;
    const lastSeg = pathname.split('/').pop() ?? '';
    const dotIdx = lastSeg.lastIndexOf('.');
    if (dotIdx > 0 && dotIdx < lastSeg.length - 1) {
      return lastSeg.slice(dotIdx).toLowerCase();
    }
  } catch {
    // ignore invalid URL
  }
  return '';
}

function sanitizeFilenameSegment(name: string): string {
  return name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/^[\s.]+|[\s.]+$/g, '');
}

/**
 * Derives a safe filesystem filename from a captured request's URL and MIME type.
 */
export function deriveFilenameFromEntry(
  entry: Pick<CapturedNetworkRequest, 'url' | 'mimeType'>,
): string {
  const mime = normalizeMime(entry.mimeType);
  let baseName = '';

  try {
    const parsed = new URL(entry.url);
    const segments = parsed.pathname.split('/').filter(Boolean);
    const rawLast = segments.pop() ?? '';
    if (rawLast) {
      try {
        baseName = decodeURIComponent(rawLast);
      } catch {
        baseName = rawLast;
      }
    }
  } catch {
    // fallback below
  }

  baseName = sanitizeFilenameSegment(baseName);
  if (!baseName) {
    baseName = 'response';
  }

  const hasExt = /\.[a-z0-9]{1,10}$/i.test(baseName);
  if (hasExt) {
    return baseName;
  }

  const extFromMime = MIME_TO_EXT[mime];
  if (extFromMime) {
    return `${baseName}${extFromMime}`;
  }
  if (mime.startsWith('text/')) {
    return `${baseName}.txt`;
  }
  if (mime.includes('json')) {
    return `${baseName}.json`;
  }
  return baseName === 'response' ? 'response.bin' : `${baseName}.bin`;
}

/**
 * Decodes HAR `getContent` text/base64 payload into raw bytes.
 */
export function decodeCapturedContentToBytes(
  content: string,
  encoding?: string,
): Uint8Array {
  if (encoding === 'base64') {
    const cleaned = content.replace(/\s+/g, '');
    const binary = atob(cleaned);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }
  return new TextEncoder().encode(content);
}

function shellEscapeSingleQuotes(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

/**
 * Builds a reproducible cURL command from a captured network request.
 * Filters out HTTP/2 pseudo-headers (starting with ':').
 */
export function buildCurlCommand(
  entry: Pick<
    CapturedNetworkRequest,
    'url' | 'method' | 'requestHeaders' | 'requestBody'
  >,
): string {
  const method = (entry.method || 'GET').toUpperCase();
  const hasBody = Boolean(entry.requestBody && entry.requestBody.length > 0);
  const parts: string[] = ['curl'];

  if (method !== 'GET' || hasBody) {
    parts.push('-X', method);
  }
  parts.push(shellEscapeSingleQuotes(entry.url));

  for (const header of entry.requestHeaders) {
    const name = header.name.trim();
    if (!name || name.startsWith(':')) continue;
    parts.push('-H', shellEscapeSingleQuotes(`${name}: ${header.value}`));
  }

  if (hasBody && entry.requestBody !== undefined) {
    parts.push('--data-raw', shellEscapeSingleQuotes(entry.requestBody));
  }

  return parts.join(' ');
}

export function isPreviewableImage(
  entry: Pick<CapturedNetworkRequest, 'url' | 'mimeType' | 'resourceType'>,
): boolean {
  const mime = normalizeMime(entry.mimeType);
  if (PREVIEWABLE_IMAGE_MIMES.has(mime)) return true;
  if (mime.startsWith('image/')) return true;
  const ext = getPathnameExt(entry.url);
  return PREVIEWABLE_IMAGE_EXTS.has(ext);
}

export function classifyAssetCategory(
  entry: Pick<CapturedNetworkRequest, 'url' | 'mimeType' | 'resourceType'>,
): AssetCategory {
  const mime = normalizeMime(entry.mimeType);
  const ext = getPathnameExt(entry.url);

  if (isPreviewableImage(entry) || entry.resourceType === 'image') {
    return 'image';
  }
  if (mime.includes('json') || ext === '.json') {
    return 'json';
  }
  if (
    entry.resourceType === 'script' ||
    mime.includes('javascript') ||
    ext === '.js' ||
    ext === '.mjs'
  ) {
    return 'script';
  }
  if (
    entry.resourceType === 'stylesheet' ||
    mime === 'text/css' ||
    ext === '.css'
  ) {
    return 'stylesheet';
  }
  if (
    entry.resourceType === 'font' ||
    mime.startsWith('font/') ||
    mime.includes('font-woff') ||
    ['.woff2', '.woff', '.ttf', '.otf', '.eot'].includes(ext)
  ) {
    return 'font';
  }
  if (
    entry.resourceType === 'media' ||
    mime.startsWith('video/') ||
    mime.startsWith('audio/')
  ) {
    return 'media';
  }
  return 'other';
}

export function isSvgAsset(
  entry: Pick<CapturedNetworkRequest, 'url' | 'mimeType' | 'responseBody'>,
): boolean {
  const mime = normalizeMime(entry.mimeType);
  if (mime === 'image/svg+xml') return true;
  if (getPathnameExt(entry.url) === '.svg') return true;
  const trimmed = (entry.responseBody ?? '').trimStart().toLowerCase();
  return trimmed.startsWith('<svg') || trimmed.startsWith('<?xml');
}

export function buildImageDataUrl(
  entry: Pick<
    CapturedNetworkRequest,
    'responseBody' | 'responseBodyEncoding' | 'mimeType' | 'url'
  >,
): string | null {
  if (!entry.responseBody) return null;

  let mime = normalizeMime(entry.mimeType);
  if (!mime || !mime.startsWith('image/')) {
    const ext = getPathnameExt(entry.url);
    mime =
      ext === '.svg'
        ? 'image/svg+xml'
        : ext === '.jpg' || ext === '.jpeg'
          ? 'image/jpeg'
          : ext === '.webp'
            ? 'image/webp'
            : ext === '.gif'
              ? 'image/gif'
              : ext === '.ico'
                ? 'image/x-icon'
                : ext === '.avif'
                  ? 'image/avif'
                  : 'image/png';
  }

  if (entry.responseBodyEncoding === 'base64') {
    return `data:${mime};base64,${entry.responseBody}`;
  }

  if (mime === 'image/svg+xml' || isSvgAsset(entry)) {
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(entry.responseBody)}`;
  }

  return null;
}

// --- Standard IEEE CRC32 & Pure TypeScript PKZIP (Store mode 0, UTF-8 bit 11) ---

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

export function crc32(data: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < data.length; i++) {
    crc = CRC32_TABLE[(crc ^ data[i]!) & 0xff]! ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function deduplicateFilename(
  rawName: string,
  usedNames: Set<string>,
): string {
  const cleanName = rawName || 'file.bin';
  if (!usedNames.has(cleanName)) {
    usedNames.add(cleanName);
    return cleanName;
  }

  const dotIdx = cleanName.lastIndexOf('.');
  const stem = dotIdx > 0 ? cleanName.slice(0, dotIdx) : cleanName;
  const ext = dotIdx > 0 ? cleanName.slice(dotIdx) : '';

  let counter = 2;
  while (true) {
    const candidate = `${stem} (${counter})${ext}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
    counter += 1;
  }
}

/**
 * Builds a standard PKZIP archive (Store method 0 + IEEE CRC32 + UTF-8 flag bit 11)
 * with zero external dependencies and automatic duplicate filename deduplication.
 */
export function buildZipBytes(
  files: Array<{ name: string; data: Uint8Array }>,
): Uint8Array {
  const encoder = new TextEncoder();
  const usedNames = new Set<string>();
  const localParts: Uint8Array[] = [];
  const centralParts: Uint8Array[] = [];
  let localOffset = 0;

  const now = new Date();
  const dosTime =
    ((now.getHours() & 0x1f) << 11) |
    ((now.getMinutes() & 0x3f) << 5) |
    ((now.getSeconds() >> 1) & 0x1f);
  const dosDate =
    (((Math.max(1980, now.getFullYear()) - 1980) & 0x7f) << 9) |
    (((now.getMonth() + 1) & 0x0f) << 5) |
    (now.getDate() & 0x1f);

  for (const file of files) {
    const uniqueName = deduplicateFilename(file.name, usedNames);
    const nameBytes = encoder.encode(uniqueName);
    const data = file.data;
    const fileCrc = crc32(data);

    // Local File Header (30 bytes + name)
    const localHeader = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed to extract (2.0)
    lv.setUint16(6, 0x0800, true); // General purpose bit flag: bit 11 (UTF-8)
    lv.setUint16(8, 0, true); // Compression method: 0 (Store)
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, fileCrc, true);
    lv.setUint32(18, data.length, true); // Compressed size
    lv.setUint32(22, data.length, true); // Uncompressed size
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true); // Extra field length
    localHeader.set(nameBytes, 30);

    localParts.push(localHeader, data);

    // Central Directory Header (46 bytes + name)
    const centralHeader = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central file header signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag bit 11
    cv.setUint16(10, 0, true); // Store
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, fileCrc, true);
    cv.setUint32(20, data.length, true);
    cv.setUint32(24, data.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true); // Extra length
    cv.setUint16(32, 0, true); // Comment length
    cv.setUint16(34, 0, true); // Disk number start
    cv.setUint16(36, 0, true); // Internal file attributes
    cv.setUint32(38, 0, true); // External file attributes
    cv.setUint32(42, localOffset, true); // Relative offset of local header
    centralHeader.set(nameBytes, 46);

    centralParts.push(centralHeader);
    localOffset += localHeader.length + data.length;
  }

  let centralSize = 0;
  for (const part of centralParts) {
    centralSize += part.length;
  }

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, files.length, true);
  ev.setUint16(10, files.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, localOffset, true);
  ev.setUint16(20, 0, true);

  const totalSize = localOffset + centralSize + eocd.length;
  const output = new Uint8Array(totalSize);
  let cursor = 0;
  for (const part of localParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  for (const part of centralParts) {
    output.set(part, cursor);
    cursor += part.length;
  }
  output.set(eocd, cursor);

  return output;
}

/** Name reserved for the self-describing ZIP manifest (kept at the archive root). */
export const ASSETS_MANIFEST_FILENAME = 'manifest.json';
export const ASSETS_MANIFEST_SCHEMA_VERSION = 1;

export interface AssetManifestEntry {
  /** Path inside the ZIP archive. */
  path: string;
  url: string;
  method: string;
  status: number;
  mimeType?: string | null;
  size?: number | null;
  ruleId?: string;
  ruleName?: string;
  actions?: string[];
}

export interface AssetsManifestMeta {
  generatedAt: string | number | Date;
  extensionVersion: string;
  sourceUrl: string | null;
}

export interface AssetsManifestFile {
  schemaVersion: number;
  generatedAt: string;
  extensionVersion: string;
  sourceUrl: string | null;
  count: number;
  assets: AssetManifestEntry[];
}

/**
 * Resolves unique ZIP entry names using the same suffixing rule as
 * {@link buildZipBytes} (`name (2).ext`, ...), so a manifest built from these
 * paths always matches the files actually written into the archive.
 * `reservedNames` lets callers keep a name free (e.g. `manifest.json`).
 */
export function resolveUniqueAssetNames(
  names: ReadonlyArray<string>,
  reservedNames: Iterable<string> = [],
): string[] {
  const usedNames = new Set(reservedNames);
  return names.map((name) => deduplicateFilename(name, usedNames));
}

/**
 * Builds the `manifest.json` document embedded at the root of the assets ZIP.
 * Pure function: timestamps and extension version are supplied by the caller.
 */
export function buildAssetsManifest(
  assets: ReadonlyArray<AssetManifestEntry>,
  meta: AssetsManifestMeta,
): AssetsManifestFile {
  const generatedAtDate =
    meta.generatedAt instanceof Date
      ? meta.generatedAt
      : new Date(meta.generatedAt);
  const generatedAt = Number.isNaN(generatedAtDate.getTime())
    ? new Date().toISOString()
    : generatedAtDate.toISOString();

  return {
    schemaVersion: ASSETS_MANIFEST_SCHEMA_VERSION,
    generatedAt,
    extensionVersion: meta.extensionVersion,
    sourceUrl: meta.sourceUrl ?? null,
    count: assets.length,
    assets: assets.map((asset) => {
      const entry: AssetManifestEntry = {
        path: asset.path,
        url: asset.url,
        method: (asset.method || 'GET').toUpperCase(),
        status: asset.status,
        mimeType: asset.mimeType ?? null,
        size: asset.size ?? null,
      };
      if (asset.ruleId) entry.ruleId = asset.ruleId;
      if (asset.ruleName) entry.ruleName = asset.ruleName;
      if (asset.actions && asset.actions.length > 0) {
        entry.actions = [...asset.actions];
      }
      return entry;
    }),
  };
}

export function createZipBlob(
  files: Array<{ name: string; data: Uint8Array }>,
): Blob {
  const bytes = buildZipBytes(files);
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy.buffer], { type: 'application/zip' });
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 1500);
}
