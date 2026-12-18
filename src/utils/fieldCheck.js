const kind = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : typeof v);
const isPlainObject = (v) => kind(v) === 'object';

const ENUM_MAX = 6; // a string field with at most this many distinct values is shown as a value list
const ENUM_MIN_RECORDS = 10; // ...but only once there are enough records for that to mean something

// Finds every list of records (arrays of objects) in a parsed JSON value and checks each field
// across the records: mixed types, missing in some records, null in some, few distinct values.
// Lists at the same place in the structure are pooled: orders[*].items gathers the items
// of every order. Returns lists sorted with the most issues first.
// shortcut: only the records' top-level fields are checked; recurse into nested objects if asked.
export const analyzeFields = (root) => {
  const groups = new Map(); // "$.orders[*].items[*]" -> [record, ...]

  const walk = (value, path) => {
    if (Array.isArray(value)) {
      const itemPath = `${path}[*]`;
      value.forEach((item) => {
        if (isPlainObject(item)) {
          if (!groups.has(itemPath)) groups.set(itemPath, []);
          groups.get(itemPath).push(item);
        }
        walk(item, itemPath);
      });
    } else if (isPlainObject(value)) {
      Object.keys(value).forEach((k) => walk(value[k], `${path}.${k}`));
    }
  };
  walk(root, '$');

  const lists = [];
  groups.forEach((records, path) => {
    if (records.length < 2) return;
    const total = records.length;
    const stats = new Map();
    records.forEach((record) => {
      Object.keys(record).forEach((name) => {
        let f = stats.get(name);
        if (!f) {
          f = { name, present: 0, types: {}, values: new Set() };
          stats.set(name, f);
        }
        const v = record[name];
        const t = kind(v);
        f.present += 1;
        f.types[t] = (f.types[t] || 0) + 1;
        if (t === 'string' && f.values.size <= ENUM_MAX) f.values.add(v);
      });
    });

    const fields = [...stats.values()].map((f) => {
      const nonNull = Object.entries(f.types)
        .filter(([t]) => t !== 'null')
        .sort((x, y) => y[1] - x[1]);
      const issues = [];
      if (nonNull.length > 1) {
        issues.push({ kind: 'mixed', text: `Mixed types: ${nonNull.map(([t, n]) => `${t} in ${n}`).join(', ')}` });
      }
      if (f.present < total) {
        issues.push({ kind: 'missing', text: `Missing in ${total - f.present} of ${total}` });
      }
      if (f.types.null && nonNull.length > 0) {
        issues.push({ kind: 'null', text: `null in ${f.types.null}` });
      }
      const isEnum =
        total >= ENUM_MIN_RECORDS &&
        nonNull.length === 1 &&
        nonNull[0][0] === 'string' &&
        f.values.size <= ENUM_MAX;
      return {
        name: f.name,
        present: f.present,
        types: nonNull.map(([t]) => t).concat(f.types.null ? ['null'] : []),
        issues,
        values: isEnum ? [...f.values] : null,
      };
    });
    fields.sort((x, y) => y.issues.length - x.issues.length);
    lists.push({
      path,
      count: total,
      fields,
      issueCount: fields.reduce((n, f) => n + f.issues.length, 0),
    });
  });

  return lists.sort((x, y) => y.issueCount - x.issueCount || y.count - x.count);
};
