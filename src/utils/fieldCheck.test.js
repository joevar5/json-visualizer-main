import { analyzeFields } from './fieldCheck';

const field = (list, name) => list.fields.find((f) => f.name === name);

test('flags mixed types, missing fields and nulls', () => {
  const data = {
    users: [
      { id: 1, price: 10, email: 'a@x', note: null },
      { id: 2, price: '12', email: 'b@x', note: 'hi' },
      { id: 3, price: 7, note: null },
    ],
  };
  const [list] = analyzeFields(data);
  expect(list.path).toBe('$.users[*]');
  expect(list.count).toBe(3);
  expect(field(list, 'price').issues.map((i) => i.text)).toEqual(['Mixed types: number in 2, string in 1']);
  expect(field(list, 'email').issues.map((i) => i.text)).toEqual(['Missing in 1 of 3']);
  expect(field(list, 'note').issues.map((i) => i.text)).toEqual(['null in 2']);
  expect(field(list, 'note').types).toEqual(['string', 'null']);
  expect(field(list, 'id').issues).toEqual([]);
  expect(list.issueCount).toBe(3);
  expect(list.fields[list.fields.length - 1].name).toBe('id'); // clean fields last
});

test('pools nested lists by their place in the structure', () => {
  const data = {
    orders: [
      { items: [{ sku: 'a' }] },
      { items: [{ sku: 'b' }, { sku: 3 }] },
    ],
  };
  const lists = analyzeFields(data);
  const items = lists.find((l) => l.path === '$.orders[*].items[*]');
  expect(items.count).toBe(3);
  expect(field(items, 'sku').issues[0].kind).toBe('mixed');
  expect(lists[0]).toBe(items); // most issues first
});

test('lists few distinct string values once there are enough records', () => {
  const rows = Array.from({ length: 12 }, (_, i) => ({ status: ['open', 'closed'][i % 2], name: `n${i}` }));
  const [list] = analyzeFields(rows);
  expect(list.path).toBe('$[*]');
  expect(field(list, 'status').values).toEqual(['open', 'closed']);
  expect(field(list, 'name').values).toBe(null);
  expect(analyzeFields(rows.slice(0, 3))[0].fields[0].values).toBe(null);
});

test('ignores single records and lists of primitives', () => {
  expect(analyzeFields({ one: [{ a: 1 }], nums: [1, 2, 3], s: 'x' })).toEqual([]);
  expect(analyzeFields(null)).toEqual([]);
});
