import { describe, expect, it } from 'vitest';
import {
  applyBodyModification,
  applyJsonPatches,
  deepMerge,
  modifyRequestBody,
} from '@/core/body';

describe('Body Transformation Engine', () => {
  it('deep merges JSON objects', () => {
    const merged = deepMerge(
      { user: { name: 'Alice', role: 'guest' }, keep: true },
      { user: { role: 'admin' }, extra: 1 },
    );
    expect(merged).toEqual({
      user: { name: 'Alice', role: 'admin' },
      keep: true,
      extra: 1,
    });
  });

  it('applies json-path set and remove including array indices', () => {
    const input = {
      data: { user: { role: 'viewer' }, secret: '123' },
      items: [{ price: 10 }, { price: 20 }],
    };
    const updated = applyJsonPatches(input, [
      { path: 'data.user.role', op: 'set', value: 'editor' },
      { path: 'data.secret', op: 'remove' },
      { path: 'items[0].price', op: 'set', value: 99 },
    ]);
    expect(updated).toEqual({
      data: { user: { role: 'editor' } },
      items: [{ price: 99 }, { price: 20 }],
    });
  });

  it('replaces full body and gracefully falls back on invalid JSON', () => {
    expect(
      applyBodyModification('old', { mode: 'replace', content: '{"ok":true}' }),
    ).toBe('{"ok":true}');

    expect(
      applyBodyModification('not-json', {
        mode: 'json-merge',
        jsonMerge: { a: 1 },
      }),
    ).toBe('not-json');

    expect(
      applyBodyModification('not-json', {
        mode: 'json-path',
        jsonPatches: [{ path: 'a', op: 'set', value: 1 }],
      }),
    ).toBe('not-json');
  });

  it('modifies string, URLSearchParams, and FormData request bodies', () => {
    const strRes = modifyRequestBody('{"a":1}', {
      mode: 'json-merge',
      jsonMerge: { b: 2 },
    });
    expect(strRes.modified).toBe(true);
    expect(JSON.parse(strRes.body as string)).toEqual({ a: 1, b: 2 });

    const params = new URLSearchParams('foo=1&bar=2');
    const paramsRes = modifyRequestBody(params, {
      mode: 'json-merge',
      jsonMerge: { bar: '99', baz: 'new', foo: null },
    });
    expect(paramsRes.modified).toBe(true);
    const outParams = paramsRes.body as URLSearchParams;
    expect(outParams.get('foo')).toBeNull();
    expect(outParams.get('bar')).toBe('99');
    expect(outParams.get('baz')).toBe('new');

    const form = new FormData();
    form.append('name', 'old');
    const formRes = modifyRequestBody(form, {
      mode: 'json-merge',
      jsonMerge: { name: 'new' },
    });
    expect(formRes.modified).toBe(true);
    expect((formRes.body as FormData).get('name')).toBe('new');
  });
});
