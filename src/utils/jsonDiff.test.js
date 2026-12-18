import { diffJson, formatPath, normalizeJsonText, compileIgnore, lineOfPath, locatePaths } from './jsonDiff';

const simple = (changes) => changes.map(({ type, path, before, after }) => ({ type, path, before, after }));

test('identical values, any key order, have no changes', () => {
  expect(diffJson({ a: 1, b: [1, { c: null }] }, { b: [1, { c: null }], a: 1 })).toEqual([]);
});

test('reports added, removed and changed by path', () => {
  const changes = diffJson(
    { name: 'x', age: 3, tags: ['a', 'b'], meta: { on: true } },
    { name: 'y', tags: ['a'], meta: { on: true, extra: 1 } }
  );
  expect(simple(changes)).toEqual([
    { type: 'changed', path: ['name'], before: 'x', after: 'y' },
    { type: 'removed', path: ['age'], before: 3, after: undefined },
    { type: 'removed', path: ['tags', 1], before: 'b', after: undefined },
    { type: 'added', path: ['meta', 'extra'], before: undefined, after: 1 },
  ]);
});

test('a type change is one change, not a subtree of changes', () => {
  expect(simple(diffJson({ a: { b: 1 } }, { a: [1] }))).toEqual([
    { type: 'changed', path: ['a'], before: { b: 1 }, after: [1] },
  ]);
});

test('arrayKey matches items by id, so an insert at the front is one change', () => {
  const a = { users: [{ id: 1, n: 'a' }, { id: 2, n: 'b' }] };
  const b = { users: [{ id: 0, n: 'z' }, { id: 1, n: 'a' }, { id: 2, n: 'B' }] };
  const changes = diffJson(a, b, { arrayKey: 'id' });
  expect(changes).toEqual([
    { type: 'changed', path: ['users', 2, 'n'], leftPath: ['users', 1, 'n'], rightPath: ['users', 2, 'n'], before: 'b', after: 'B' },
    { type: 'added', path: ['users', 0], rightPath: ['users', 0], after: { id: 0, n: 'z' } },
  ]);
  // Without a key, identical items anchor the match, so the result is the same.
  const unkeyed = simple(diffJson(a, b));
  expect(unkeyed).toHaveLength(2);
  expect(unkeyed).toEqual(expect.arrayContaining([
    { type: 'changed', path: ['users', 2, 'n'], before: 'b', after: 'B' },
    { type: 'added', path: ['users', 0], before: undefined, after: { id: 0, n: 'z' } },
  ]));
});

test('reordered items are reported as moved, not removed and added', () => {
  expect(simple(diffJson(['a', 'b', 'c'], ['c', 'a', 'b']))).toEqual([
    { type: 'moved', path: [0], before: 'c', after: 'c' },
  ]);
  const moved = diffJson({ l: [{ id: 1, v: 1 }, { id: 2 }] }, { l: [{ id: 2 }, { id: 1, v: 9 }] }, { arrayKey: 'id' });
  // Two items swapped: either one can be called the mover.
  expect(moved.map((c) => c.type).sort()).toEqual(['changed', 'moved']);
  expect(simple(moved)).toContainEqual({ type: 'changed', path: ['l', 1, 'v'], before: 1, after: 9 });
});

test('duplicates and inserts in plain lists', () => {
  expect(simple(diffJson([1, 1, 2], [1, 2]))).toEqual([{ type: 'removed', path: [1], before: 1, after: undefined }]);
  expect(simple(diffJson([1, 2, 3], [0, 1, 2, 3]))).toEqual([{ type: 'added', path: [0], before: undefined, after: 0 }]);
});

test('arrayKey falls back to position when keys are missing or repeat', () => {
  expect(simple(diffJson([{ id: 1 }, { id: 1 }], [{ id: 1 }, { id: 2 }], { arrayKey: 'id' }))).toEqual([
    { type: 'changed', path: [1, 'id'], before: 1, after: 2 },
  ]);
});

test('compileIgnore: bare names anywhere, * one segment, ** any depth', () => {
  const ig = compileIgnore('timestamp, meta.*.secret, $.items[*].tmp, a.**.z');
  expect(ig(['x', 'y', 'timestamp'])).toBe(true);
  expect(ig(['meta', 'k', 'secret'])).toBe(true);
  expect(ig(['meta', 'secret'])).toBe(false);
  expect(ig(['items', 3, 'tmp'])).toBe(true);
  expect(ig(['a', 'z'])).toBe(true);
  expect(ig(['a', 'b', 'c', 'z'])).toBe(true);
  expect(ig(['name'])).toBe(false);
  expect(compileIgnore('  ,  ')).toBe(null);
});

test('ignore skips matching changes, including added and removed keys', () => {
  const ignore = compileIgnore('updatedAt, requestId');
  const a = { updatedAt: 1, requestId: 'x', v: 1, nested: { updatedAt: 5 } };
  const b = { updatedAt: 2, v: 2, nested: { updatedAt: 6 } };
  expect(simple(diffJson(a, b, { ignore }))).toEqual([
    { type: 'changed', path: ['v'], before: 1, after: 2 },
  ]);
});

test('formatPath quotes keys that are not identifiers', () => {
  expect(formatPath([])).toBe('$');
  expect(formatPath(['user', 'tags', 0, 'first name', 'a.b'])).toBe('user.tags[0]["first name"]["a.b"]');
});

test('normalizeJsonText sorts keys deeply, and lists by arrayKey', () => {
  expect(normalizeJsonText('{"b":{"d":1,"c":2},"a":[{"z":1,"y":2}]}')).toBe(
    JSON.stringify({ a: [{ y: 2, z: 1 }], b: { c: 2, d: 1 } }, null, 2)
  );
  expect(normalizeJsonText('[{"id":10},{"id":2},{"id":"b"}]', 'id')).toBe(
    JSON.stringify([{ id: 2 }, { id: 10 }, { id: 'b' }], null, 2)
  );
  expect(normalizeJsonText('[{"id":2},{"x":1}]', 'id')).toBe(JSON.stringify([{ id: 2 }, { x: 1 }], null, 2));
});

test('lineOfPath finds where a value starts', () => {
  const text = JSON.stringify({ a: 1, "we\"ird": { list: [10, { deep: true }] }, z: [] }, null, 2);
  const lines = text.split('\n');
  const at = (p) => lines[lineOfPath(text, p) - 1].trim();
  expect(lineOfPath(text, [])).toBe(1);
  expect(at(['a'])).toBe('"a": 1,');
  expect(at(['we"ird', 'list', 1, 'deep'])).toBe('"deep": true');
  expect(at(['we"ird', 'list', 0])).toBe('10,');
  expect(at(['z'])).toBe('"z": []');
  expect(lineOfPath(text, ['missing'])).toBe(null);
  expect(lineOfPath('{"a":1,"b":2}', ['b'])).toBe(1);
});

test('locatePaths gives key and value offsets', () => {
  const text = '{ "a": [1, {"b" : "x,]"}], "c": null }';
  const hits = locatePaths(text, [['a', 1, 'b'], ['a', 0], ['c'], [], ['nope']]);
  const slice = (p, from) => { const h = hits.get(JSON.stringify(p)); return text.slice(h[from], h.end); };
  expect(slice(['a', 1, 'b'], 'keyStart')).toBe('"b" : "x,]"');
  expect(slice(['a', 1, 'b'], 'start')).toBe('"x,]"');
  expect(slice(['a', 0], 'keyStart')).toBe('1');
  expect(slice(['c'], 'keyStart')).toBe('"c": null');
  expect(slice([], 'start')).toBe(text.trim());
  expect(hits.has('["nope"]')).toBe(false);
});
