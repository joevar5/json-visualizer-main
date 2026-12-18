const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const hasOwn = (obj, k) => Object.prototype.hasOwnProperty.call(obj, k);
const isPlainObject = (v) => kind(v) === 'object';

const keyOf = (item, key) => {
  if (!isPlainObject(item) || !hasOwn(item, key)) return undefined;
  const k = item[key];
  return typeof k === 'string' || typeof k === 'number' ? k : undefined;
};

// Map(keyValue -> index), or null when any item lacks a usable key or keys repeat.
const indexByKey = (arr, key) => {
  if (!key || arr.length === 0) return null;
  const map = new Map();
  for (let i = 0; i < arr.length; i++) {
    const k = keyOf(arr[i], key);
    if (k === undefined || map.has(k)) return null;
    map.set(k, i);
  }
  return map;
};

// Positions (into js) of one longest increasing subsequence of js, O(n log n).
const lisPositions = (js) => {
  const tails = [];
  const tailPos = [];
  const prev = new Array(js.length);
  js.forEach((x, k) => {
    let lo = 0;
    let hi = tails.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (tails[m] < x) lo = m + 1;
      else hi = m;
    }
    tails[lo] = x;
    tailPos[lo] = k;
    prev[k] = lo > 0 ? tailPos[lo - 1] : -1;
  });
  const keep = new Set();
  for (let k = tailPos[tails.length - 1]; k !== undefined && k >= 0; k = prev[k]) keep.add(k);
  return keep;
};

const canonical = (v) => JSON.stringify(sortKeysDeep(v));

// Structural diff of two parsed JSON values. Key order is ignored.
// opts.arrayKey: match list items by this field (e.g. "id"), used when every item on both
//   sides has a unique string/number value for it. Otherwise identical items are matched
//   wherever they are, and the rest are paired in order between those matches.
// Items whose order changed relative to the others are reported as 'moved'.
// opts.ignore: (path) => bool, from compileIgnore; matching subtrees are skipped.
// Each change has leftPath (original side) and/or rightPath (modified side); indexes can
// differ between them when items were matched by key.
export const diffJson = (a, b, opts = {}, leftPath = [], rightPath = [], out = []) => {
  if (rightPath.length && opts.ignore && opts.ignore(rightPath)) return out;
  if (Object.is(a, b)) return out;
  const ka = kind(a);
  if (ka !== kind(b) || (ka !== 'object' && ka !== 'array')) {
    out.push({ type: 'changed', path: rightPath, leftPath, rightPath, before: a, after: b });
    return out;
  }

  const removed = (p, before) => {
    if (!(opts.ignore && opts.ignore(p))) out.push({ type: 'removed', path: p, leftPath: p, before });
  };
  const added = (p, after) => {
    if (!(opts.ignore && opts.ignore(p))) out.push({ type: 'added', path: p, rightPath: p, after });
  };

  if (ka === 'array') {
    const pairs = []; // [i, j], sorted by i
    const ia = indexByKey(a, opts.arrayKey);
    const ib = ia && indexByKey(b, opts.arrayKey);
    if (ib) {
      a.forEach((item, i) => {
        const j = ib.get(item[opts.arrayKey]);
        if (j !== undefined) pairs.push([i, j]);
      });
    } else {
      const byHash = new Map();
      b.forEach((item, j) => {
        const h = canonical(item);
        if (!byHash.has(h)) byHash.set(h, []);
        byHash.get(h).push(j);
      });
      a.forEach((item, i) => {
        const q = byHash.get(canonical(item));
        if (q && q.length) pairs.push([i, q.shift()]);
      });
    }

    // Matched items in the same relative order are anchors; the others moved.
    const keep = lisPositions(pairs.map(([, j]) => j));
    const anchors = pairs.filter((_, k) => keep.has(k));
    pairs.forEach(([i, j], k) => {
      if (!keep.has(k)) {
        const lp = [...leftPath, i];
        const rp = [...rightPath, j];
        if (!(opts.ignore && opts.ignore(rp))) {
          out.push({ type: 'moved', path: rp, leftPath: lp, rightPath: rp, before: a[i], after: b[j] });
        }
        diffJson(a[i], b[j], opts, lp, rp, out);
      }
    });
    anchors.forEach(([i, j]) => diffJson(a[i], b[j], opts, [...leftPath, i], [...rightPath, j], out));

    // Unmatched items between two anchors are paired in order and compared field by field.
    const matchedA = new Set(pairs.map(([i]) => i));
    const matchedB = new Set(pairs.map(([, j]) => j));
    const bounds = [[-1, -1], ...anchors, [a.length, b.length]];
    for (let g = 0; g + 1 < bounds.length; g++) {
      const ua = [];
      const ub = [];
      for (let i = bounds[g][0] + 1; i < bounds[g + 1][0]; i++) if (!matchedA.has(i)) ua.push(i);
      for (let j = bounds[g][1] + 1; j < bounds[g + 1][1]; j++) if (!matchedB.has(j)) ub.push(j);
      const n = Math.max(ua.length, ub.length);
      for (let k = 0; k < n; k++) {
        if (k >= ua.length) added([...rightPath, ub[k]], b[ub[k]]);
        else if (k >= ub.length) removed([...leftPath, ua[k]], a[ua[k]]);
        else if (ib) {
          // Keyed lists only pair items with the same key, so leftovers are real adds/removes.
          removed([...leftPath, ua[k]], a[ua[k]]);
          added([...rightPath, ub[k]], b[ub[k]]);
        } else diffJson(a[ua[k]], b[ub[k]], opts, [...leftPath, ua[k]], [...rightPath, ub[k]], out);
      }
    }
    return out;
  }

  Object.keys(a).forEach((k) => {
    if (hasOwn(b, k)) diffJson(a[k], b[k], opts, [...leftPath, k], [...rightPath, k], out);
    else removed([...leftPath, k], a[k]);
  });
  Object.keys(b).forEach((k) => {
    if (!hasOwn(a, k)) added([...rightPath, k], b[k]);
  });
  return out;
};

// "timestamp, *.requestId, items[*].meta" -> (path) => bool
// A bare name matches that key at any depth; "*" is one segment, "**" any number.
// shortcut: keys containing "." or "[" can't be written as patterns; add quoting if users need it.
export const compileIgnore = (text) => {
  const patterns = String(text || '')
    .split(/[\n,]/)
    .map((s) => s.trim().replace(/^\$\.?/, ''))
    .filter(Boolean)
    .map((p) => {
      const segs = p.replace(/\[(\d+|\*)\]/g, '.$1').split('.').filter(Boolean);
      return segs.length === 1 && segs[0] !== '**' ? ['**', segs[0]] : segs;
    });
  if (patterns.length === 0) return null;

  const match = (pat, pi, path, xi) => {
    if (pi === pat.length) return xi === path.length;
    if (pat[pi] === '**') {
      for (let k = xi; k <= path.length; k++) if (match(pat, pi + 1, path, k)) return true;
      return false;
    }
    return xi < path.length && (pat[pi] === '*' || pat[pi] === String(path[xi])) && match(pat, pi + 1, path, xi + 1);
  };
  return (path) => patterns.some((p) => match(p, 0, path, 0));
};

// ["user", "tags", 0, "first name"] -> user.tags[0]["first name"]
export const formatPath = (path) => {
  if (path.length === 0) return '$';
  return path
    .map((seg, i) => {
      if (typeof seg === 'number') return `[${seg}]`;
      if (/^[A-Za-z_$][\w$]*$/.test(seg)) return i === 0 ? seg : `.${seg}`;
      return `[${JSON.stringify(seg)}]`;
    })
    .join('');
};

const compareKeys = (x, y) =>
  typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y));

// Recursively sorts object keys, and list items by arrayKey when every item has a unique one,
// so reordering doesn't show up in a text diff.
export const sortKeysDeep = (v, arrayKey) => {
  if (Array.isArray(v)) {
    const items = v.map((x) => sortKeysDeep(x, arrayKey));
    return indexByKey(items, arrayKey) ? items.sort((x, y) => compareKeys(x[arrayKey], y[arrayKey])) : items;
  }
  if (!isPlainObject(v)) return v;
  return Object.keys(v)
    .sort()
    .reduce((acc, k) => {
      acc[k] = sortKeysDeep(v[k], arrayKey);
      return acc;
    }, {});
};

export const normalizeJsonText = (text, arrayKey) =>
  JSON.stringify(sortKeysDeep(JSON.parse(text), arrayKey), null, 2);

// For each wanted path, where it sits in JSON `text`: { keyStart, start, end } offsets,
// keyStart being the property name's opening quote (= start for list items and the root).
// A small scanner instead of JSON.parse, because parse throws away positions.
export const locatePaths = (text, paths) => {
  const wanted = new Set(paths.map((p) => JSON.stringify(p)));
  const found = new Map();
  let i = 0;
  const path = [];
  const ws = () => {
    while (i < text.length && ' \t\r\n'.includes(text[i])) i++;
  };
  const str = () => {
    const start = i++;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i++;
    return JSON.parse(text.slice(start, i));
  };
  const value = (keyStart) => {
    ws();
    const start = i;
    const id = wanted.size ? JSON.stringify(path) : null;
    const c = text[i];
    if (c === '{' || c === '[') {
      const isObj = c === '{';
      i++;
      ws();
      if (text[i] === (isObj ? '}' : ']')) {
        i++;
      } else {
        for (let n = 0; ; n++) {
          ws();
          let childKeyStart;
          if (isObj) {
            childKeyStart = i;
            path.push(str());
            ws();
            i++; // ':'
          } else {
            path.push(n);
          }
          value(childKeyStart);
          path.pop();
          ws();
          if (text[i++] !== ',') break;
        }
      }
    } else if (c === '"') {
      str();
    } else {
      while (i < text.length && !',]} \t\r\n'.includes(text[i])) i++;
    }
    if (wanted.has(id)) found.set(id, { keyStart: keyStart ?? start, start, end: i });
  };
  try {
    value();
  } catch {
    // Invalid JSON: return whatever was found before the error.
  }
  return found;
};

// 1-based line where the value at `target` starts in JSON `text`, or null.
export const lineOfPath = (text, target) => {
  const hit = locatePaths(text, [target]).get(JSON.stringify(target));
  if (!hit) return null;
  let line = 1;
  for (let k = 0; k < hit.start; k++) if (text[k] === '\n') line++;
  return line;
};
