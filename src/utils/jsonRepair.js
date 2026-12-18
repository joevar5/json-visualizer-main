// Turns broken JSON into valid JSON and says what it changed.
// Handles: comments, ``` fences, JSONP wrappers, single/curly/back quotes, unquoted keys and
// text, Python/JS literals (True, None, undefined, NaN), odd numbers (+1, .5, 0x1F, 007),
// missing or extra commas, missing colons, missing values (filled with null), unterminated
// strings, unclosed or mismatched brackets, and several top-level values (wrapped in a list).
// Valid strings and numbers are kept exactly as written, so big numbers keep their digits.

const STRICT_NUMBER = /^-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?$/;
const LOOSE_NUMBER = /^[+-]?(0x[0-9a-f]+|\d*\.?\d+(e[+-]?\d+)?|\d+\.)$/i;
const LITERALS = {
  true: 'true', false: 'false', null: 'null',
  True: 'true', False: 'false', None: 'null',
  TRUE: 'true', FALSE: 'false', NULL: 'null',
  undefined: 'null', NaN: 'null', Infinity: 'null', '-Infinity': 'null', '+Infinity': 'null',
};
const QUOTES = { '"': '"', "'": "'", '“': '”', '‘': '’', '`': '`' };
// Bare text runs until a delimiter, a quote, a line end or a comment.
const BARE_VALUE = /^(?:(?!\s\/\/|\s#|\/\*)[^,{}[\]\n"])+/;
const BARE_KEY = /^[^\s:=,{}[\]"'“‘`]+/;
// A line break inside a string that is followed by a new key or a closing bracket most likely
// means the closing quote is missing.
const LOOKS_LIKE_NEXT_ENTRY = /^\n\s*("[^"\n]*"\s*:|[}\]])/;

const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

export const repairJson = (input) => {
  const fixes = new Map();
  const note = (msg) => fixes.set(msg, (fixes.get(msg) || 0) + 1);

  let s = String(input).replace(/^﻿/, '');
  const fence = s.match(/^\s*```[\w-]*[ \t]*\n([\s\S]*?)\n?[ \t]*```\s*$/);
  if (fence) {
    s = fence[1];
    note('Removed the ``` code fence');
  }
  const jsonp = s.match(/^\s*[A-Za-z_$][\w$.]*\s*\(([\s\S]*)\)\s*;?\s*$/);
  if (jsonp) {
    s = jsonp[1];
    note('Removed the function-call wrapper around the JSON');
  }

  let i = 0;

  const ws = () => {
    for (;;) {
      while (i < s.length && /\s/.test(s[i])) i++;
      if (s.startsWith('//', i) || s[i] === '#') {
        while (i < s.length && s[i] !== '\n') i++;
        note('Removed comments');
      } else if (s.startsWith('/*', i)) {
        const end = s.indexOf('*/', i + 2);
        i = end < 0 ? s.length : end + 2;
        note('Removed comments');
      } else {
        return;
      }
    }
  };

  // Returns the string as JSON text: the original slice when it was already valid.
  const parseString = () => {
    const start = i;
    const open = s[i++];
    const close = QUOTES[open];
    let clean = open === '"';
    if (open === "'") note('Changed single quotes to double quotes');
    else if (open !== '"') note('Changed curly or back quotes to double quotes');
    let value = '';
    for (;;) {
      if (i >= s.length) {
        note('Closed unterminated strings');
        clean = false;
        break;
      }
      const c = s[i];
      if (c === close) {
        i++;
        break;
      }
      if (c === '\n' && LOOKS_LIKE_NEXT_ENTRY.test(s.slice(i, i + 200))) {
        note('Closed unterminated strings');
        clean = false;
        break;
      }
      if (c === '\\') {
        const n = s[i + 1];
        const hex = s.substr(i + 2, 4);
        if (n !== undefined && '"\\/bfnrt'.includes(n)) {
          value += JSON.parse(`"\\${n}"`);
          i += 2;
        } else if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(hex)) {
          value += String.fromCharCode(parseInt(hex, 16));
          i += 6;
        } else {
          if (!(n === close && open !== '"')) note('Fixed invalid escape sequences');
          if (open === '"' || n !== close) clean = false;
          value += n === undefined ? '' : n;
          i += 2;
        }
        continue;
      }
      if (c < ' ') {
        note('Escaped line breaks and tabs inside strings');
        clean = false;
      }
      value += c;
      i++;
    }
    return clean ? s.slice(start, i) : JSON.stringify(value);
  };

  const parseBare = () => {
    const m = s.slice(i).match(BARE_VALUE);
    let tok = m ? m[0].trimEnd() : '';
    if (!tok) return null;
    // "1 2 3" or "true false" is several values missing their commas, not one text value.
    const first = tok.split(/\s/)[0];
    if (first !== tok && (STRICT_NUMBER.test(first) || LOOSE_NUMBER.test(first) || hasOwn(LITERALS, first))) {
      tok = first;
    }
    i += tok.length;
    if (STRICT_NUMBER.test(tok)) return tok;
    if (hasOwn(LITERALS, tok)) {
      if (LITERALS[tok] !== tok) note(`Replaced ${tok} with ${LITERALS[tok]}`);
      return LITERALS[tok];
    }
    if (LOOSE_NUMBER.test(tok)) {
      const n = Number(tok.replace(/^[+-]/, ''));
      if (Number.isFinite(n)) {
        note('Fixed number formats');
        return String(tok[0] === '-' ? -n : n);
      }
    }
    note('Put quotes around text values');
    return JSON.stringify(tok);
  };

  const missingValue = () => {
    note('Filled missing values with null');
    return { t: 'raw', text: 'null' };
  };

  const parseObject = () => {
    i++; // {
    const entries = [];
    for (;;) {
      ws();
      if (i >= s.length) {
        note('Closed unclosed brackets');
        break;
      }
      const c = s[i];
      if (c === '}') {
        i++;
        break;
      }
      if (c === ']') {
        i++;
        note('Fixed mismatched brackets');
        break;
      }
      if (c === ',') {
        i++;
        note('Removed extra commas');
        continue;
      }

      let key;
      if (hasOwn(QUOTES, c)) {
        key = parseString();
      } else if (c === '{' || c === '[') {
        key = JSON.stringify(`key_${entries.length + 1}`);
        note('Added names for values that had no key');
      } else {
        const m = s.slice(i).match(BARE_KEY);
        if (!m) {
          i++;
          note('Removed unexpected characters');
          continue;
        }
        i += m[0].length;
        key = JSON.stringify(m[0]);
        note('Put quotes around keys');
      }

      ws();
      if (s[i] === ':') i++;
      else if (s[i] === '=') {
        i++;
        note('Replaced = with :');
      } else if (i < s.length && !',}]'.includes(s[i]) && !(c === '{' || c === '[')) {
        note('Added missing colons');
      }
      ws();
      const value = i >= s.length || ',}]'.includes(s[i]) ? missingValue() : parseValue();
      entries.push([key, value]);

      ws();
      if (s[i] === ',') {
        i++;
        ws();
        if (s[i] === '}') note('Removed trailing commas');
      } else if (i < s.length && s[i] !== '}' && s[i] !== ']') {
        note('Added missing commas');
      }
    }
    return { t: 'obj', entries };
  };

  const parseArray = () => {
    i++; // [
    const items = [];
    for (;;) {
      ws();
      if (i >= s.length) {
        note('Closed unclosed brackets');
        break;
      }
      const c = s[i];
      if (c === ']') {
        i++;
        break;
      }
      if (c === '}') {
        i++;
        note('Fixed mismatched brackets');
        break;
      }
      if (c === ',') {
        i++;
        items.push(missingValue()); // [1,,2]
        continue;
      }
      items.push(parseValue());
      ws();
      if (s[i] === ',') {
        i++;
        ws();
        if (s[i] === ']') note('Removed trailing commas');
      } else if (i < s.length && s[i] !== ']' && s[i] !== '}') {
        note('Added missing commas');
      }
    }
    return { t: 'arr', items };
  };

  const parseValue = () => {
    for (;;) {
      ws();
      if (i >= s.length) return missingValue();
      const c = s[i];
      if (c === '{') return parseObject();
      if (c === '[') return parseArray();
      if (hasOwn(QUOTES, c)) return { t: 'raw', text: parseString() };
      const bare = parseBare();
      if (bare !== null) return { t: 'raw', text: bare };
      i++; // a character that can't start a value
      note('Removed unexpected characters');
    }
  };

  const values = [];
  ws();
  while (i < s.length) {
    if (s[i] === '}' || s[i] === ']') {
      i++;
      note('Removed extra closing brackets');
    } else if (s[i] === ',') {
      i++;
    } else {
      values.push(parseValue());
    }
    ws();
  }
  if (values.length === 0) return { error: 'There is no JSON to fix' };
  if (values.length > 1) note(`Wrapped ${values.length} separate values in a list`);
  const root = values.length === 1 ? values[0] : { t: 'arr', items: values };

  const print = (node, depth) => {
    if (node.t === 'raw') return node.text;
    const pad = '  '.repeat(depth + 1);
    const end = '  '.repeat(depth);
    if (node.t === 'obj') {
      if (!node.entries.length) return '{}';
      return `{\n${node.entries.map(([k, v]) => `${pad}${k}: ${print(v, depth + 1)}`).join(',\n')}\n${end}}`;
    }
    if (!node.items.length) return '[]';
    return `[\n${node.items.map((v) => pad + print(v, depth + 1)).join(',\n')}\n${end}]`;
  };
  const text = print(root, 0);

  try {
    JSON.parse(text);
  } catch (e) {
    return { error: `Could not fix this JSON (${e.message})` };
  }
  return {
    text,
    fixes: [...fixes].map(([msg, n]) => (n > 1 && !/^Wrapped/.test(msg) ? `${msg} (${n})` : msg)),
  };
};
