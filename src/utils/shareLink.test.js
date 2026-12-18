import { packCompare, unpackCompare } from './shareLink';

const roundTrip = (c) => unpackCompare(JSON.parse(JSON.stringify(packCompare(c))));

test('pack keeps only the differing middle and round-trips exactly', () => {
  const left = '{"a": 1, "big": "' + 'x'.repeat(1000) + '", "z": 2}';
  const right = left.replace('"a": 1', '"a": 10');
  const packed = packCompare({ left, right, matchKey: 'id', ignore: '' });
  expect(packed.m).toBe('0');
  expect(packed).not.toHaveProperty('k');
  expect(packed).not.toHaveProperty('i');
  expect(roundTrip({ left, right, matchKey: 'id', ignore: '' })).toEqual({ left, right, matchKey: 'id', ignore: '', note: '' });
});

test('round-trips edge cases: identical, empty, one side a prefix, emoji, custom settings', () => {
  const cases = [
    ['{"a":1}', '{"a":1}'],
    ['', '{"a":1}'],
    ['{"a":1}', ''],
    ['abc', 'abcabc'],
    ['aaaa', 'aa'],
    ['{"e":"😀"}', '{"e":"😁"}'],
  ];
  cases.forEach(([left, right]) => {
    expect(roundTrip({ left, right, matchKey: 'uuid', ignore: 'ts' })).toEqual({ left, right, matchKey: 'uuid', ignore: 'ts', note: '' });
  });
});

test('old links (full left/right) still open', () => {
  const old = { left: '1', right: '2', matchKey: 'id', ignore: '' };
  expect(unpackCompare(old)).toBe(old);
});

test('a note travels with the link, trimmed and capped', () => {
  expect(roundTrip({ left: '1', right: '2', matchKey: 'id', ignore: '', note: '  why did age change?  ' }).note).toBe('why did age change?');
  expect(roundTrip({ left: '1', right: '2', matchKey: 'id', ignore: '', note: 'x'.repeat(900) }).note).toHaveLength(500);
  expect(packCompare({ left: '1', right: '2', matchKey: 'id', ignore: '', note: '   ' })).not.toHaveProperty('n');
});
