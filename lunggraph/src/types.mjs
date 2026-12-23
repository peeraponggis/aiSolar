// ตัวแยกข้อความชนิด (JSDoc / TypeScript / Python annotation) เป็นชื่อชนิดที่ resolver ใช้จับ method ของ class
// รับข้อความดิบ เช่น "Foo", "?Foo", "Foo|null", "Array<Foo>", "Foo[]", "import('./x.js').Foo", "Optional[Foo]", "Foo | None"
// คืน { names:[{name,spec}], typed:boolean, container:boolean }
//   names     = ชนิดที่เป็น "ชื่อ class/typedef" ที่ตัวแปรนั้นเป็น instance ของมันโดยตรง
//   container = ชนิดเป็น array/Set/Map/Promise ฯลฯ — receiver ไม่ใช่ตัว element จึงห้ามไปจับ method ของ element
//   typed     = มีข้อความชนิดที่ไม่ว่างจริง (แม้จะเป็น primitive/object) — ใช้ตัดสินว่า "ไม่ต้อง heuristic"

const NULLISH = new Set(['null', 'undefined', 'void', 'never', 'None', 'NoneType', 'any', 'unknown', '*', 'Any']);
const PRIMITIVES = new Set(['string', 'number', 'boolean', 'bigint', 'symbol', 'object', 'Object', 'Function', 'function', 'str', 'int', 'float',
  'bool', 'bytes', 'complex', 'dict', 'list', 'set', 'tuple', 'Record', 'Date', 'RegExp', 'Error', 'Buffer', 'Element', 'HTMLElement', 'Event',
  'Node', 'Number', 'String', 'Boolean']);
const CONTAINERS = new Set(['Array', 'ReadonlyArray', 'List', 'Set', 'ReadonlySet', 'Map', 'ReadonlyMap', 'WeakMap', 'WeakSet', 'Dict', 'Tuple', 'Iterable',
  'Iterator', 'Sequence', 'Mapping', 'Generator', 'AsyncGenerator', 'AsyncIterable', 'Promise', 'PromiseLike', 'Awaited', 'Deque', 'FrozenSet', 'Collection']);

/** แยกที่ระดับบนสุดด้วยตัวคั่น (ไม่แยกภายใน <> [] () {}) */
function splitTop(s, sep) {
  const out = []; let depth = 0; let cur = ''; let quote = null;
  for (const ch of s) {
    if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if ('<[({'.includes(ch)) depth++;
    else if ('>])}'.includes(ch)) depth--;
    if (ch === sep && depth === 0) { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

/** ตัดวงเล็บครอบนอกสุดเมื่อวงเล็บเปิดตัวแรกปิดที่ตัวอักษรสุดท้ายจริง ๆ */
function stripOuter(s) {
  s = s.trim();
  while (s.startsWith('(') && s.endsWith(')')) {
    let d = 0; let closeAt = -1;
    for (let i = 0; i < s.length; i++) { if (s[i] === '(') d++; else if (s[i] === ')') { d--; if (d === 0) { closeAt = i; break; } } }
    if (closeAt !== s.length - 1) break;
    s = s.slice(1, -1).trim();
  }
  return s;
}

export function parseTypeText(text, { unwrapPromise = false } = {}) {
  const out = { names: [], typed: false, container: false };
  if (typeof text !== 'string') return out;
  let t = text.trim();
  if (!t) return out;
  // ข้อความ forward reference ของ Python: "Foo" / 'Foo'
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) t = t.slice(1, -1).trim();
  t = t.replace(/^[?!]+/, '').trim();
  t = stripOuter(t);
  if (!t) return out;
  out.typed = true;
  const parts = splitTop(t, '|');
  for (let p of parts) {
    p = stripOuter(p.replace(/^[?!]+/, '').trim());
    if (!p) continue;
    if (NULLISH.has(p)) continue;
    // import('./x.js').Foo  /  import("x").Foo<..>
    let m = /^import\(\s*['"]([^'"]+)['"]\s*\)\s*\.\s*([\p{L}_$][\p{L}\p{N}_$]*)/u.exec(p);
    if (m) { out.names.push({ name: m[2], spec: m[1] }); continue; }
    if (/^typeof\s/.test(p) || p.startsWith('{') || p.includes('=>') || p.startsWith('keyof ')) continue;
    if (p.endsWith('[]')) { out.container = true; continue; }
    // Optional[Foo] / Union[A, B] / Annotated[Foo, ...] (Python typing) และ Promise<Foo> เมื่อ await
    m = /^(Optional|Union|Annotated|Final|ClassVar|Type)\[(.*)\]$/su.exec(p);
    if (m) {
      const inner = m[1] === 'Union' ? splitTop(m[2], ',') : [splitTop(m[2], ',')[0]];
      if (m[1] === 'Type') { out.container = true; continue; } // Type[Foo] = ตัวคลาสเอง ไม่ใช่ instance
      for (const piece of inner) { const r = parseTypeText(piece, { unwrapPromise }); out.names.push(...r.names); out.container ||= r.container; }
      continue;
    }
    m = /^([\p{L}_$][\p{L}\p{N}_$.]*)\s*[<[](.*)[>\]]$/su.exec(p);
    if (m) {
      const base = m[1].split('.').pop();
      if (unwrapPromise && (base === 'Promise' || base === 'Awaited')) { const r = parseTypeText(m[2], { unwrapPromise: false }); out.names.push(...r.names); out.container ||= r.container; continue; }
      if (CONTAINERS.has(base)) { out.container = true; continue; }
      if (PRIMITIVES.has(base)) continue;
      out.names.push({ name: base, spec: null }); // Foo<T> -> Foo
      continue;
    }
    m = /^([\p{L}_$][\p{L}\p{N}_$.]*)$/u.exec(p);
    if (m) {
      const base = m[1].split('.').pop();
      if (CONTAINERS.has(base)) { out.container = true; continue; }
      if (PRIMITIVES.has(base)) continue;
      out.names.push({ name: base, spec: null });
    }
  }
  // กันซ้ำ
  const seen = new Set();
  out.names = out.names.filter((n) => { const k = `${n.spec ?? ''}#${n.name}`; if (seen.has(k)) return false; seen.add(k); return true; });
  return out;
}

/** อ่านข้อความ @typedef แบบสมดุลวงเล็บปีกกา: คืน [{name,target}] เฉพาะที่ target ไม่ใช่ object literal */
export function scanTypedefs(source) {
  const out = [];
  const re = /@typedef\s*\{/g;
  let m;
  while ((m = re.exec(source))) {
    let i = m.index + m[0].length; let depth = 1; const start = i;
    while (i < source.length && depth > 0) { const c = source[i]; if (c === '{') depth++; else if (c === '}') depth--; i++; }
    if (depth !== 0) continue;
    const target = source.slice(start, i - 1).replace(/\s*\n\s*\*?\s*/g, ' ').trim();
    const nm = /^\s*([\p{L}_$][\p{L}\p{N}_$]*)/u.exec(source.slice(i, i + 200));
    if (nm && target && !target.startsWith('{') && !/^(Object|object)$/.test(target)) out.push({ name: nm[1], target });
  }
  return out;
}
