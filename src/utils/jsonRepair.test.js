import { repairJson } from './jsonRepair';

const fix = (input) => {
  const r = repairJson(input);
  if (r.error) throw new Error(r.error);
  return { value: JSON.parse(r.text), fixes: r.fixes, text: r.text };
};

test('valid JSON is only reformatted, with no fixes', () => {
  const r = fix('{"a":[1,2],"b":{"c":"x"}}');
  expect(r.value).toEqual({ a: [1, 2], b: { c: 'x' } });
  expect(r.fixes).toEqual([]);
});

test('closes truncated JSON, filling a missing value with null', () => {
  const r = fix('{"users": [{"id": 1, "name": "Jo');
  expect(r.value).toEqual({ users: [{ id: 1, name: 'Jo' }] });
  expect(r.fixes).toEqual(expect.arrayContaining(['Closed unterminated strings', 'Closed unclosed brackets (3)']));
  expect(fix('{"a": 1, "b":').value).toEqual({ a: 1, b: null });
  expect(fix('{"a": , "b": 2}').value).toEqual({ a: null, b: 2 });
});

test('JavaScript and Python style objects', () => {
  const r = fix("{name: 'Joel', active: True, manager: None, tags: ['a', 'b',], n: undefined, // note\n}");
  expect(r.value).toEqual({ name: 'Joel', active: true, manager: null, tags: ['a', 'b'], n: null });
  expect(r.fixes).toEqual(expect.arrayContaining([
    'Put quotes around keys (5)',
    'Changed single quotes to double quotes (3)',
    'Replaced True with true',
    'Replaced None with null',
    'Removed trailing commas (2)',
    'Removed comments',
  ]));
});

test('missing commas, colons, mismatched brackets and extra text', () => {
  expect(fix('{"a": 1 "b": 2}').value).toEqual({ a: 1, b: 2 });
  expect(fix('[1 2 3]').value).toEqual([1, 2, 3]);
  expect(fix('[true false "x"]').value).toEqual([true, false, 'x']);
  expect(fix('{"a" 1}').value).toEqual({ a: 1 });
  expect(fix('{"a": [1, 2}').value).toEqual({ a: [1, 2] });
  expect(fix('{"a": 1}}]').value).toEqual({ a: 1 });
  expect(fix('[1,,2]').value).toEqual([1, null, 2]);
});

test('odd numbers, bare words and big integers', () => {
  expect(fix('[+1, .5, 5., 0x1F, 007, -2]').value).toEqual([1, 0.5, 5, 31, 7, -2]);
  expect(fix('{"status": in progress, "n": NaN}').value).toEqual({ status: 'in progress', n: null });
  // A big integer keeps every digit (JSON.parse would round it).
  expect(fix('{"id": 12345678901234567890,}').text).toContain('12345678901234567890');
});

test('strings: escapes kept, raw line breaks escaped, missing quote closed at line end', () => {
  expect(fix('{"a": "x\\u00e9\\n"}').text).toContain('"x\\u00e9\\n"');
  expect(fix('{"a": "line1\nline2"}').value).toEqual({ a: 'line1\nline2' });
  expect(fix('{"a": "oops,\n "b": 2}').value).toEqual({ a: 'oops,', b: 2 });
  expect(fix("{'it\\'s': 'ok'}").value).toEqual({ "it's": 'ok' });
  expect(fix('{"a": "bad \\x"}').value).toEqual({ a: 'bad x' });
});

test('code fences, JSONP and several values', () => {
  expect(fix('```json\n{"a": 1}\n```').value).toEqual({ a: 1 });
  expect(fix('callback({"a": 1});').value).toEqual({ a: 1 });
  const lines = fix('{"a": 1}\n{"a": 2}\n');
  expect(lines.value).toEqual([{ a: 1 }, { a: 2 }]);
  expect(lines.fixes).toContain('Wrapped 2 separate values in a list');
});

test('__proto__ keys stay plain keys', () => {
  expect(fix('{"__proto__": {"x": 1}}').text).toContain('"__proto__"');
});

test('empty input is an error, not a crash', () => {
  expect(repairJson('   ').error).toBeTruthy();
  expect(repairJson('// just a comment').error).toBeTruthy();
});
