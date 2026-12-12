import { describe, expect, it } from 'vitest';
import {
  buildCurlCommand,
  buildImageDataUrl,
  buildZipBytes,
  classifyAssetCategory,
  crc32,
  decodeCapturedContentToBytes,
  deriveFilenameFromEntry,
  isPreviewableImage,
} from '@/core/devtools/export';

describe('deriveFilenameFromEntry', () => {
  it('extracts filename with extension from URL pathname', () => {
    expect(
      deriveFilenameFromEntry({
        url: 'https://cdn.example.com/assets/logo.png?v=2',
        mimeType: 'image/png',
      }),
    ).toBe('logo.png');
  });

  it('infers extension from mimeType when URL has no extension', () => {
    expect(
      deriveFilenameFromEntry({
        url: 'https://api.example.com/v1/orders',
        mimeType: 'application/json; charset=utf-8',
      }),
    ).toBe('orders.json');

    expect(
      deriveFilenameFromEntry({
        url: 'https://example.com/',
        mimeType: 'text/html',
      }),
    ).toBe('response.html');
  });

  it('sanitizes illegal filesystem characters', () => {
    expect(
      deriveFilenameFromEntry({
        url: 'https://example.com/a:b*c?x=1',
        mimeType: 'text/plain',
      }),
    ).toBe('a_b_c.txt');
  });
});

describe('decodeCapturedContentToBytes', () => {
  it('decodes UTF-8 text and base64 binary payloads', () => {
    const utf8 = decodeCapturedContentToBytes('{"ok":true}');
    expect(new TextDecoder().decode(utf8)).toBe('{"ok":true}');

    const b64 = btoa(String.fromCharCode(0x89, 0x50, 0x4e, 0x47));
    const decoded = decodeCapturedContentToBytes(b64, 'base64');
    expect(Array.from(decoded)).toEqual([0x89, 0x50, 0x4e, 0x47]);
  });
});

describe('buildCurlCommand', () => {
  it('escapes single quotes, filters HTTP/2 pseudo-headers, and includes method/body', () => {
    const cmd = buildCurlCommand({
      url: "https://api.example.com/v1/items?q='test'",
      method: 'POST',
      requestHeaders: [
        { name: ':authority', value: 'api.example.com' },
        { name: ':method', value: 'POST' },
        { name: 'Content-Type', value: 'application/json' },
        { name: 'X-Custom', value: "a'b" },
      ],
      requestBody: '{"name":"O\'Reilly"}',
    });

    expect(cmd).toContain('curl -X POST ');
    expect(cmd).not.toContain(':authority');
    expect(cmd).not.toContain(':method');
    expect(cmd).toContain("-H 'Content-Type: application/json'");
    expect(cmd).toContain("-H 'X-Custom: a'\\''b'");
    expect(cmd).toContain('--data-raw \'{"name":"O\'\\\'\'Reilly"}\'');
  });

  it('omits -X GET for simple GET requests without body', () => {
    const cmd = buildCurlCommand({
      url: 'https://api.example.com/ping',
      method: 'GET',
      requestHeaders: [],
    });
    expect(cmd).toBe("curl 'https://api.example.com/ping'");
  });
});

describe('classifyAssetCategory & isPreviewableImage', () => {
  it('classifies images, JSON, scripts, stylesheets, fonts, media, and other', () => {
    expect(
      classifyAssetCategory({
        url: 'https://cdn.example.com/a.webp',
        mimeType: 'image/webp',
        resourceType: 'image',
      }),
    ).toBe('image');
    expect(
      classifyAssetCategory({
        url: 'https://api.example.com/users',
        mimeType: 'application/json',
        resourceType: 'xmlhttprequest',
      }),
    ).toBe('json');
    expect(
      classifyAssetCategory({
        url: 'https://cdn.example.com/app.js',
        mimeType: 'application/javascript',
        resourceType: 'script',
      }),
    ).toBe('script');
    expect(
      classifyAssetCategory({
        url: 'https://cdn.example.com/app.css',
        mimeType: 'text/css',
        resourceType: 'stylesheet',
      }),
    ).toBe('stylesheet');
    expect(
      classifyAssetCategory({
        url: 'https://cdn.example.com/inter.woff2',
        mimeType: 'font/woff2',
        resourceType: 'font',
      }),
    ).toBe('font');
  });

  it('identifies previewable images and builds data URLs for base64 & SVG', () => {
    expect(
      isPreviewableImage({
        url: 'https://cdn.example.com/icon.svg',
        mimeType: 'image/svg+xml',
        resourceType: 'image',
      }),
    ).toBe(true);
    expect(
      isPreviewableImage({
        url: 'https://api.example.com/v1/users',
        mimeType: 'application/json',
        resourceType: 'xmlhttprequest',
      }),
    ).toBe(false);

    expect(
      buildImageDataUrl({
        url: 'https://cdn.example.com/icon.png',
        mimeType: 'image/png',
        responseBody: 'iVBORw0KGgo=',
        responseBodyEncoding: 'base64',
      }),
    ).toBe('data:image/png;base64,iVBORw0KGgo=');

    const svgUrl = buildImageDataUrl({
      url: 'https://cdn.example.com/icon.svg',
      mimeType: 'image/svg+xml',
      responseBody: '<svg xmlns="http://www.w3.org/2000/svg"></svg>',
    });
    expect(svgUrl?.startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
  });
});

describe('buildZipBytes (PKZIP Store + CRC32 + UTF-8)', () => {
  it('computes standard IEEE CRC32', () => {
    const bytes = new TextEncoder().encode('123456789');
    expect(crc32(bytes)).toBe(0xcbf43926);
  });

  it('builds a valid PKZIP archive with UTF-8 names, deduplication, CRC32, and EOCD', () => {
    const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const jsonBytes = new TextEncoder().encode('{"hello":"世界"}');
    const dupBytes = new Uint8Array([1, 2, 3, 4]);

    const zip = buildZipBytes([
      { name: '图标.png', data: pngBytes },
      { name: 'data.json', data: jsonBytes },
      { name: '图标.png', data: dupBytes },
    ]);

    const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    const decoder = new TextDecoder();
    const parsedEntries: Array<{ name: string; data: Uint8Array; crc: number; flags: number }> = [];

    let offset = 0;
    while (offset + 4 <= zip.length && view.getUint32(offset, true) === 0x04034b50) {
      const flags = view.getUint16(offset + 6, true);
      const method = view.getUint16(offset + 8, true);
      const fileCrc = view.getUint32(offset + 14, true);
      const compSize = view.getUint32(offset + 18, true);
      const uncompSize = view.getUint32(offset + 22, true);
      const nameLen = view.getUint16(offset + 26, true);
      const extraLen = view.getUint16(offset + 28, true);
      expect(method).toBe(0);
      expect(compSize).toBe(uncompSize);

      const nameStart = offset + 30;
      const dataStart = nameStart + nameLen + extraLen;
      const name = decoder.decode(zip.subarray(nameStart, nameStart + nameLen));
      const data = zip.subarray(dataStart, dataStart + compSize);
      expect(crc32(data)).toBe(fileCrc);

      parsedEntries.push({ name, data, crc: fileCrc, flags });
      offset = dataStart + compSize;
    }

    expect(parsedEntries.map((e) => e.name)).toEqual(['图标.png', 'data.json', '图标 (2).png']);
    expect(parsedEntries.every((e) => (e.flags & 0x0800) !== 0)).toBe(true);
    expect(Array.from(parsedEntries[0]!.data)).toEqual(Array.from(pngBytes));
    expect(decoder.decode(parsedEntries[1]!.data)).toBe('{"hello":"世界"}');
    expect(Array.from(parsedEntries[2]!.data)).toEqual(Array.from(dupBytes));

    // Verify EOCD at end of archive
    const eocdOffset = zip.length - 22;
    expect(view.getUint32(eocdOffset, true)).toBe(0x06054b50);
    expect(view.getUint16(eocdOffset + 8, true)).toBe(3);
    expect(view.getUint16(eocdOffset + 10, true)).toBe(3);
  });
});
