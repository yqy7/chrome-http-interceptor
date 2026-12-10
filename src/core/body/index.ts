import type { BodyModification, JsonPathPatch } from '@/types/rule';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function deepMerge(
  target: Record<string, unknown>,
  source: Record<string, unknown>,
): Record<string, unknown> {
  const result: Record<string, unknown> = { ...target };
  for (const key of Object.keys(source)) {
    const sourceVal = source[key];
    const targetVal = result[key];
    if (isPlainObject(sourceVal) && isPlainObject(targetVal)) {
      result[key] = deepMerge(targetVal, sourceVal);
    } else {
      result[key] = sourceVal;
    }
  }
  return result;
}

export function parsePathSegments(path: string): Array<string | number> {
  const segments: Array<string | number> = [];
  const regex = /([^.[\]]+)|\[(\d+)\]/g;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(path)) !== null) {
    if (match[1] !== undefined) {
      segments.push(match[1]);
    } else if (match[2] !== undefined) {
      segments.push(Number(match[2]));
    }
  }
  return segments;
}

function cloneJson<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => cloneJson(item)) as unknown as T;
  }
  if (isPlainObject(value)) {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value)) {
      out[k] = cloneJson(value[k]);
    }
    return out as T;
  }
  return value;
}

export function applyJsonPatches(root: unknown, patches: JsonPathPatch[]): unknown {
  let current: unknown = cloneJson(root);

  for (const patch of patches) {
    const segments = parsePathSegments(patch.path.trim());
    if (segments.length === 0) continue;

    if (current === null || typeof current !== 'object') {
      current = typeof segments[0] === 'number' ? [] : {};
    }

    let cursor: unknown = current;
    for (let i = 0; i < segments.length - 1; i++) {
      const seg = segments[i];
      const nextSeg = segments[i + 1];

      if (typeof seg === 'number' && Array.isArray(cursor)) {
        if (cursor[seg] === undefined || typeof cursor[seg] !== 'object' || cursor[seg] === null) {
          cursor[seg] = typeof nextSeg === 'number' ? [] : {};
        }
        cursor = cursor[seg];
      } else if (typeof seg === 'string' && isPlainObject(cursor)) {
        if (cursor[seg] === undefined || typeof cursor[seg] !== 'object' || cursor[seg] === null) {
          cursor[seg] = typeof nextSeg === 'number' ? [] : {};
        }
        cursor = cursor[seg];
      } else {
        cursor = null;
        break;
      }
    }

    if (cursor === null || typeof cursor !== 'object') continue;
    const last = segments[segments.length - 1];

    if (patch.op === 'remove') {
      if (typeof last === 'number' && Array.isArray(cursor)) {
        cursor.splice(last, 1);
      } else if (typeof last === 'string' && isPlainObject(cursor)) {
        delete cursor[last];
      }
    } else if (patch.op === 'set') {
      if (typeof last === 'number' && Array.isArray(cursor)) {
        cursor[last] = patch.value;
      } else if (typeof last === 'string' && isPlainObject(cursor)) {
        cursor[last] = patch.value;
      }
    }
  }

  return current;
}

export type BodyWarningReason = 'invalid-json-body' | 'unsupported-body-type';

export interface BodyModificationStatusResult {
  text: string;
  modified: boolean;
  warningReason?: 'invalid-json-body';
}

export function applyBodyModificationWithStatus(
  rawText: string,
  mod?: BodyModification,
): BodyModificationStatusResult {
  if (!mod || mod.mode === 'none') {
    return { text: rawText, modified: false };
  }

  if (mod.mode === 'replace') {
    return { text: mod.content ?? '', modified: true };
  }

  if (mod.mode === 'json-merge') {
    if (!mod.jsonMerge || !isPlainObject(mod.jsonMerge)) {
      return { text: rawText, modified: false };
    }
    try {
      const parsed = rawText.trim() ? JSON.parse(rawText) : {};
      if (!isPlainObject(parsed)) {
        return { text: rawText, modified: false, warningReason: 'invalid-json-body' };
      }
      const nextText = JSON.stringify(deepMerge(parsed, mod.jsonMerge));
      return { text: nextText, modified: true };
    } catch {
      return { text: rawText, modified: false, warningReason: 'invalid-json-body' };
    }
  }

  if (mod.mode === 'json-path') {
    if (!mod.jsonPatches || mod.jsonPatches.length === 0) {
      return { text: rawText, modified: false };
    }
    try {
      const parsed = rawText.trim() ? JSON.parse(rawText) : {};
      const updated = applyJsonPatches(parsed, mod.jsonPatches);
      const nextText = JSON.stringify(updated);
      return { text: nextText, modified: true };
    } catch {
      return { text: rawText, modified: false, warningReason: 'invalid-json-body' };
    }
  }

  return { text: rawText, modified: false };
}

export function applyBodyModification(rawText: string, mod?: BodyModification): string {
  return applyBodyModificationWithStatus(rawText, mod).text;
}

export interface RequestBodyModifyResult {
  body: BodyInit | Document | null | undefined;
  modified: boolean;
  warningReason?: BodyWarningReason;
}

export function modifyRequestBodyWithStatus(
  body: BodyInit | Document | null | undefined,
  mod?: BodyModification,
): RequestBodyModifyResult {
  if (!mod || mod.mode === 'none') {
    return { body, modified: false };
  }

  if (mod.mode === 'replace') {
    return { body: mod.content ?? '', modified: true };
  }

  if (typeof body === 'string') {
    const res = applyBodyModificationWithStatus(body, mod);
    return {
      body: res.text,
      modified: res.modified,
      warningReason: res.warningReason,
    };
  }

  if (body instanceof URLSearchParams) {
    if (mod.mode === 'json-merge' && mod.jsonMerge) {
      const nextParams = new URLSearchParams(body.toString());
      for (const [k, v] of Object.entries(mod.jsonMerge)) {
        if (v === undefined || v === null) {
          nextParams.delete(k);
        } else {
          nextParams.set(k, typeof v === 'string' ? v : JSON.stringify(v));
        }
      }
      return { body: nextParams, modified: true };
    }
    return { body, modified: false, warningReason: 'unsupported-body-type' };
  }

  if (typeof FormData !== 'undefined' && body instanceof FormData) {
    if (mod.mode === 'json-merge' && mod.jsonMerge) {
      const nextForm = new FormData();
      body.forEach((value, key) => {
        nextForm.append(key, value);
      });
      for (const [k, v] of Object.entries(mod.jsonMerge)) {
        if (v === undefined || v === null) {
          nextForm.delete(k);
        } else {
          nextForm.set(k, typeof v === 'string' ? v : JSON.stringify(v));
        }
      }
      return { body: nextForm, modified: true };
    }
    return { body, modified: false, warningReason: 'unsupported-body-type' };
  }

  if (body === undefined || body === null) {
    const res = applyBodyModificationWithStatus('', mod);
    return {
      body: res.text,
      modified: res.modified,
      warningReason: res.warningReason,
    };
  }

  // Binary bodies (Blob, ArrayBuffer, ReadableStream, etc.) pass through safely
  return { body, modified: false, warningReason: 'unsupported-body-type' };
}

export function modifyRequestBody(
  body: BodyInit | Document | null | undefined,
  mod?: BodyModification,
): { body: BodyInit | Document | null | undefined; modified: boolean } {
  const { body: nextBody, modified } = modifyRequestBodyWithStatus(body, mod);
  return { body: nextBody, modified };
}
