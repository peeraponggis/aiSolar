// Extractor เบื้องต้นสำหรับ SQL (PostgreSQL เป็นหลัก) — ไม่ execute อะไร ใช้ regex หลังตัด comment/string
// symbol: table · view · index · function/procedure · trigger · policy · type
// refs  : FK (REFERENCES / ALTER TABLE ... REFERENCES) · view FROM/JOIN · index/policy/trigger ON · trigger EXECUTE FUNCTION ·
//         ALTER/INSERT/UPDATE/DELETE ระดับไฟล์ · ตารางที่ function body อ้างถึง (weak = เก็บเฉพาะที่ resolve เจอ)
// ข้อจำกัด: ไม่ได้ parse SQL จริง (ไม่มี grammar) — dynamic SQL ใน EXECUTE '...' / CTE ซับซ้อน / ชื่อคอลัมน์ที่ซ้ำกับชื่อตารางอาจให้ weak ref ผิด

const ID = '(?:"[^"]+"|[\\p{L}\\p{N}_$]+)';
const NAME = `${ID}(?:\\s*\\.\\s*${ID})*`;

/** แทน comment และ string literal ด้วยช่องว่าง (คง \n และความยาว) ; คืน {text, dollar:[{start,end,innerStart,innerEnd}]} */
export function maskSql(src) {
  let out = ''; const dollar = [];
  let i = 0; const n = src.length;
  const blank = (s) => s.replace(/[^\n]/g, ' ');
  while (i < n) {
    const c = src[i]; const c2 = src[i + 1];
    if (c === '-' && c2 === '-') { let j = src.indexOf('\n', i); if (j < 0) j = n; out += blank(src.slice(i, j)); i = j; continue; }
    if (c === '/' && c2 === '*') {
      let depth = 1; let j = i + 2;
      while (j < n && depth > 0) { if (src[j] === '/' && src[j + 1] === '*') { depth++; j += 2; } else if (src[j] === '*' && src[j + 1] === '/') { depth--; j += 2; } else j++; }
      out += blank(src.slice(i, j)); i = j; continue;
    }
    if (c === "'") {
      let j = i + 1;
      while (j < n) { if (src[j] === "'") { if (src[j + 1] === "'") { j += 2; continue; } break; } if (src[j] === '\\' && /^[eE]$/.test(src[i - 1] ?? '')) j++; j++; }
      out += blank(src.slice(i, Math.min(n, j + 1))); i = Math.min(n, j + 1); continue;
    }
    if (c === '"') { // identifier — เก็บไว้ตามเดิม
      let j = src.indexOf('"', i + 1); if (j < 0) j = n - 1;
      out += src.slice(i, j + 1); i = j + 1; continue;
    }
    if (c === '$') {
      const m = /^\$([\p{L}_][\p{L}\p{N}_]*)?\$/u.exec(src.slice(i, i + 80));
      if (m) {
        const tag = m[0]; const innerStart = i + tag.length;
        const close = src.indexOf(tag, innerStart);
        if (close >= 0) {
          const inner = maskSql(src.slice(innerStart, close)).text;
          out += tag + inner + tag;
          dollar.push({ start: i, end: close + tag.length, innerStart, innerEnd: close });
          i = close + tag.length; continue;
        }
      }
    }
    out += c; i++;
  }
  return { text: out, dollar };
}

function normName(raw) {
  const parts = [...raw.matchAll(new RegExp(ID, 'gu'))].map((m) => m[0].replace(/^"|"$/g, ''));
  if (!parts.length) return null;
  const last2 = parts.slice(-2);
  return { name: last2[last2.length - 1], qname: last2.join('.') };
}

export function extractSql(source) {
  const R = { symbols: [], imports: [], exports: [], calls: [], typeAliases: [], refs: [], parseErrors: 0 };
  const { text: m1, dollar } = maskSql(source);
  const starts = [0]; for (let k = 0; k < m1.length; k++) if (m1[k] === '\n') starts.push(k + 1);
  const lineAt = (off) => { let lo = 0; let hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= off) lo = mid; else hi = mid - 1; } return lo + 1; };

  // แบ่ง statement ด้วย ; ที่อยู่นอก dollar-quote
  const stmts = []; let from = 0; let di = 0;
  for (let k = 0; k < m1.length; k++) {
    while (di < dollar.length && dollar[di].end <= k) di++;
    if (di < dollar.length && k >= dollar[di].start && k < dollar[di].end) { k = dollar[di].end - 1; continue; }
    if (m1[k] === ';') { stmts.push([from, k]); from = k + 1; }
  }
  if (m1.slice(from).trim()) stmts.push([from, m1.length]);

  const symByQ = new Map(); // lower(qname) -> idx (ล่าสุดในไฟล์) สำหรับ ALTER TABLE
  const seenRef = new Set();
  const addRef = (srcIdx, rawName, off, rkind, strong = 1) => {
    const nn = normName(rawName); if (!nn) return;
    const key = `${srcIdx ?? 'f'}|${nn.qname.toLowerCase()}|${rkind}`;
    if (seenRef.has(key)) return; seenRef.add(key);
    R.refs.push({ srcIdx, name: nn.qname, line: lineAt(off), rkind, strong });
  };
  const CREATE = new RegExp(`^\\s*create\\s+(?:or\\s+replace\\s+)?(?:(?:global\\s+|local\\s+)?(?:temp(?:orary)?|unlogged)\\s+)?(?:(materialized)\\s+)?(?:constraint\\s+)?(table|view|(?:unique\\s+)?index(?:\\s+concurrently)?|function|procedure|trigger|policy|type|domain)\\s+(?:if\\s+not\\s+exists\\s+)?(${NAME})`, 'iu');
  const ALTER = new RegExp(`^\\s*alter\\s+table\\s+(?:if\\s+exists\\s+)?(?:only\\s+)?(${NAME})`, 'iu');
  const DML = new RegExp(`^\\s*(?:insert\\s+into|update|delete\\s+from|truncate(?:\\s+table)?)\\s+(?:only\\s+)?(${NAME})`, 'iu');
  const REFERENCES = new RegExp(`\\breferences\\s+(${NAME})`, 'giu');
  const FROMJOIN = new RegExp(`\\b(?:from|join)\\s+(?!\\()(?:only\\s+)?(${NAME})(?!\\s*\\()`, 'giu');
  const BODYREF = new RegExp(`\\b(?:from|join|into|update)\\s+(?!\\()(?:only\\s+|table\\s+)?(${NAME})(?!\\s*\\()`, 'giu');
  const ON = new RegExp(`\\bon\\s+(?:only\\s+)?(${NAME})`, 'iu');
  const EXEC = new RegExp(`\\bexecute\\s+(?:function|procedure)\\s+(${NAME})`, 'iu');
  const INHERITS = new RegExp(`\\binherits\\s*\\(\\s*(${NAME})`, 'iu');
  const CTE = new RegExp(`(?:\\bwith\\s+(?:recursive\\s+)?|,\\s*)(${ID})\\s*(?:\\([^)]*\\)\\s*)?as\\s*(?:not\\s+)?(?:materialized\\s*)?\\(`, 'giu');

  for (const [a, b] of stmts) {
    const raw = m1.slice(a, b);
    if (!raw.trim()) continue;
    // head = ตัดเนื้อใน dollar-quote ออก; bodies = เนื้อ dollar-quote (สำหรับ function)
    let head = raw; const bodies = [];
    for (const d of dollar) {
      if (d.innerStart >= a && d.innerEnd <= b) bodies.push({ text: m1.slice(d.innerStart, d.innerEnd), start: d.innerStart });
    }
    if (bodies.length) {
      let h = ''; let pos = a;
      for (const d of dollar) if (d.innerStart >= a && d.innerEnd <= b) { h += m1.slice(pos, d.innerStart) + m1.slice(d.innerStart, d.innerEnd).replace(/[^\n]/g, ' '); pos = d.innerEnd; }
      head = h + m1.slice(pos, b);
    }
    const lead = raw.length - raw.trimStart().length;
    const startOff = a + lead; const endOff = Math.max(startOff, b);
    const cm = CREATE.exec(head);
    const regAll = (re, text, cb) => { re.lastIndex = 0; let mm; while ((mm = re.exec(text))) cb(mm); };
    if (cm) {
      let kind = cm[2].toLowerCase().replace(/\s+/g, ' ');
      if (kind.includes('index')) kind = 'index';
      else if (kind === 'procedure') kind = 'function';
      else if (cm[1] && kind === 'view') kind = 'view';
      const nn = normName(cm[3]);
      if (!nn || (kind === 'index' && nn.name.toLowerCase() === 'on')) {
        // index ไม่มีชื่อ: เก็บเฉพาะ ref ไปยังตาราง
        const onm = ON.exec(head); if (onm) addRef(null, onm[1], startOff, 'index-on');
        continue;
      }
      let qname = nn.qname; let name = nn.name;
      let onTable = null;
      if (kind === 'policy' || kind === 'trigger' || kind === 'index') {
        const after = head.slice(cm.index + cm[0].length);
        const om = ON.exec(after); if (om) onTable = normName(om[1]);
        if (kind !== 'index' && onTable) qname = `${onTable.name}.${nn.name}`;
      }
      const idx = R.symbols.length;
      R.symbols.push({ name, qname, kind, line: lineAt(startOff), endLine: lineAt(endOff), exported: 1, parentIdx: null, extendsName: null, retType: null });
      symByQ.set(qname.toLowerCase(), idx);
      if (kind === 'table') {
        regAll(REFERENCES, head, (mm) => addRef(idx, mm[1], a + mm.index, 'fk'));
        const inh = INHERITS.exec(head); if (inh) addRef(idx, inh[1], a + inh.index, 'inherits');
      } else if (kind === 'view') {
        const ctes = new Set(); regAll(CTE, head, (mm) => ctes.add(mm[1].replace(/"/g, '').toLowerCase()));
        regAll(FROMJOIN, head, (mm) => { const nn2 = normName(mm[1]); if (nn2 && !ctes.has(nn2.name.toLowerCase())) addRef(idx, mm[1], a + mm.index, 'view-from', 0); });
      } else if (kind === 'index' || kind === 'policy' || kind === 'trigger') {
        if (onTable) addRef(idx, onTable.qname, startOff, kind === 'index' ? 'index-on' : kind === 'policy' ? 'policy-on' : 'trigger-on');
        if (kind === 'trigger') { const ex = EXEC.exec(head); if (ex) addRef(idx, ex[1], a + ex.index, 'trigger-exec'); }
      } else if (kind === 'function') {
        const names = new Set([name.toLowerCase()]);
        for (const body of [{ text: head, start: a }, ...bodies]) { // offset ของ match ต้องบวกตำแหน่งเริ่มต้นของ body (เดิมใช้ a ของ statement ทำให้เลขบรรทัดคลาด)
          const ctes = new Set(); regAll(CTE, body.text, (mm) => ctes.add(mm[1].replace(/"/g, '').toLowerCase()));
          regAll(BODYREF, body.text, (mm) => { const nn2 = normName(mm[1]); if (nn2 && !ctes.has(nn2.name.toLowerCase()) && !names.has(nn2.name.toLowerCase())) addRef(idx, mm[1], body.start + mm.index, 'body', 0); });
        }
      }
      continue;
    }
    const am = ALTER.exec(head);
    if (am) {
      const nn = normName(am[1]);
      const sidx = nn ? (symByQ.get(nn.qname.toLowerCase()) ?? null) : null;
      if (sidx == null) addRef(null, am[1], startOff, 'alter');
      regAll(REFERENCES, head, (mm) => addRef(sidx, mm[1], a + mm.index, 'fk'));
      continue;
    }
    const dm = DML.exec(head);
    if (dm) addRef(null, dm[1], startOff, 'dml');
  }
  return R;
}
