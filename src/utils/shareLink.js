// Packs a JSON-able value into a URL-safe string and back, with the browser's built-in
// deflate. Nothing leaves the browser: the data lives in the link's #hash.

const toBase64Url = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

const fromBase64Url = (str) =>
  Uint8Array.from(atob(str.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

const pipe = async (bytes, transform) =>
  new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(transform)).arrayBuffer());

export const encodeShare = async (value) =>
  toBase64Url(await pipe(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('deflate-raw')));

export const decodeShare = async (str) =>
  JSON.parse(new TextDecoder().decode(await pipe(fromBase64Url(str), new DecompressionStream('deflate-raw'))));

// A compare link stores the left side once, plus only the stretch of the right side that
// differs from it (the shared start and end are counted, not repeated). Compression alone
// can't do this for JSON over ~32KB, because it only looks back that far.
// Settings still at their defaults, and an empty note, are left out.
export const NOTE_MAX = 500;

export const packCompare = ({ left, right, matchKey, ignore, note = '' }) => {
  const max = Math.min(left.length, right.length);
  let p = 0;
  while (p < max && left[p] === right[p]) p++;
  let s = 0;
  while (s < max - p && left[left.length - 1 - s] === right[right.length - 1 - s]) s++;
  const packed = { l: left, m: right.slice(p, right.length - s), p, s };
  if (matchKey !== 'id') packed.k = matchKey;
  if (ignore) packed.i = ignore;
  if (note.trim()) packed.n = note.trim().slice(0, NOTE_MAX);
  return packed;
};

export const unpackCompare = (packed) => {
  if ('left' in packed) return packed; // links made before packing
  const { l, m, p, s } = packed;
  return { left: l, right: l.slice(0, p) + m + l.slice(l.length - s), matchKey: packed.k ?? 'id', ignore: packed.i ?? '', note: packed.n ?? '' };
};
