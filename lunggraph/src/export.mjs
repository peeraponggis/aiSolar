// export กราฟเป็น Mermaid / GraphML / JSON  +  diff ระหว่าง index สองชุด
import { fileByPath, resolveTargets } from './query.mjs';

const MAX_NODES_DEFAULT = 200;

/**
 * สร้างกราฟย่อยจาก index
 *  target ว่าง = ทั้งโปรเจกต์ (level file เป็นค่าเริ่มต้น) · target เป็นไฟล์ = เพื่อนบ้านรอบไฟล์ · target เป็น symbol = เพื่อนบ้านรอบ symbol (level symbol)
 *  level: 'file' | 'symbol' (symbol-level ใช้ call/ref edge ที่ resolved)
 */
export function buildGraph(db, root, { target = null, level = null, depth = 2, limit = MAX_NODES_DEFAULT, minConf = 0 } = {}) {
  let tgt = null;
  if (target) tgt = resolveTargets(db, target, root);
  if (target && !tgt.file && !tgt.symbols.length) return { error: 'not-found', target };
  const lvl = level ?? (tgt?.symbols?.length ? 'symbol' : 'file');
  const files = new Map(db.prepare('SELECT id,path,lang,is_test FROM files').all().map((f) => [f.id, f]));
  let nodes; let adjOut; let adjIn; let edgeList;
  if (lvl === 'file') {
    const rows = db.prepare(`SELECT src_file_id s, dst_file_id d, kind, MAX(confidence) c, GROUP_CONCAT(DISTINCT reason) r FROM edges
      WHERE resolved=1 AND dst_file_id IS NOT NULL AND src_file_id!=dst_file_id AND (kind='import' OR confidence>=?) GROUP BY src_file_id, dst_file_id, kind`).all(minConf);
    edgeList = rows.map((r) => ({ from: `f${r.s}`, to: `f${r.d}`, kind: r.kind, confidence: r.c, reason: String(r.r ?? '').split(',')[0] }));
    nodes = new Map([...files.values()].map((f) => [`f${f.id}`, { id: `f${f.id}`, label: f.path, kind: 'file', path: f.path, line: null, lang: f.lang, isTest: !!f.is_test }]));
  } else {
    const syms = db.prepare('SELECT s.id,s.qname,s.kind,s.line,s.file_id FROM symbols s').all();
    nodes = new Map(syms.map((s) => [`s${s.id}`, { id: `s${s.id}`, label: s.qname, kind: s.kind, path: files.get(s.file_id)?.path, line: s.line, lang: files.get(s.file_id)?.lang, isTest: !!files.get(s.file_id)?.is_test }]));
    const rows = db.prepare(`SELECT src_symbol_id s, dst_symbol_id d, kind, MAX(confidence) c, GROUP_CONCAT(DISTINCT reason) r FROM edges
      WHERE kind IN ('call','ref') AND resolved=1 AND src_symbol_id IS NOT NULL AND dst_symbol_id IS NOT NULL AND src_symbol_id!=dst_symbol_id AND confidence>=? GROUP BY src_symbol_id, dst_symbol_id, kind`).all(minConf);
    edgeList = rows.map((r) => ({ from: `s${r.s}`, to: `s${r.d}`, kind: r.kind, confidence: r.c, reason: String(r.r ?? '').split(',')[0] }));
  }
  adjOut = new Map(); adjIn = new Map();
  for (const e of edgeList) {
    if (!adjOut.has(e.from)) adjOut.set(e.from, []); adjOut.get(e.from).push(e);
    if (!adjIn.has(e.to)) adjIn.set(e.to, []); adjIn.get(e.to).push(e);
  }
  const totalNodes = nodes.size; const totalEdges = edgeList.length;
  const bfs = (seeds, cap) => {
    const keep = new Set(seeds.filter((s) => nodes.has(s)));
    let frontier = [...keep];
    for (let d = 1; d <= depth && frontier.length && keep.size < cap; d++) {
      const next = [];
      for (const id of frontier) {
        for (const e of [...(adjOut.get(id) ?? []), ...(adjIn.get(id) ?? [])]) {
          const other = e.from === id ? e.to : e.from;
          if (keep.has(other) || keep.size >= cap) continue;
          keep.add(other); next.push(other);
        }
      }
      frontier = next;
    }
    return keep;
  };
  let keep; let relevant;
  if (tgt) {
    const seeds = lvl === 'file'
      ? (tgt.file ? [`f${tgt.file.id}`] : [...new Set(tgt.symbols.map((s) => `f${s.file_id}`))])
      : (tgt.symbols.length ? tgt.symbols.map((s) => `s${s.id}`) : [...nodes.values()].filter((n) => n.path === tgt.file.path).map((n) => n.id));
    keep = bfs(seeds, limit);
    relevant = bfs(seeds, Infinity).size;
  } else {
    // ทั้งโปรเจกต์: เลือก node ที่มี edge มากสุดก่อน (ตัดโหนดที่ไม่มี edge ทิ้ง)
    const deg = new Map();
    for (const e of edgeList) { deg.set(e.from, (deg.get(e.from) ?? 0) + 1); deg.set(e.to, (deg.get(e.to) ?? 0) + 1); }
    const ranked = [...nodes.keys()].filter((k) => deg.has(k)).sort((x, y) => (deg.get(y) - deg.get(x)) || (x < y ? -1 : 1));
    keep = new Set(ranked.slice(0, limit)); relevant = ranked.length;
  }
  const outNodes = [...keep].map((id) => nodes.get(id)).sort((x, y) => ((x.path ?? '') < (y.path ?? '') ? -1 : (x.path ?? '') > (y.path ?? '') ? 1 : (x.line ?? 0) - (y.line ?? 0)));
  const outEdges = edgeList.filter((e) => keep.has(e.from) && keep.has(e.to));
  return { level: lvl, target: target ?? null, depth, limit, minConf, nodes: outNodes, edges: outEdges, totalNodes, totalEdges, truncatedNodes: Math.max(0, relevant - outNodes.length) };
}

const mmId = (id) => 'n' + id.replace(/[^A-Za-z0-9]/g, '_');
const mmLabel = (n) => {
  const base = n.kind === 'file' ? n.label : `${n.label}${n.path ? `\n${n.path}:${n.line}` : ''}`;
  return base.replace(/"/g, "'").replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;')).replace(/\n/g, '<br/>');
};
const xml = (s) => String(s ?? '').replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));

export function toMermaid(g) {
  const L = ['graph LR'];
  for (const n of g.nodes) L.push(`  ${mmId(n.id)}["${mmLabel(n)}"]`);
  for (const e of g.edges) {
    const arrow = e.confidence < 0.8 && e.kind !== 'import' ? '-.->' : '-->';
    L.push(`  ${mmId(e.from)} ${arrow}|${e.kind}${e.confidence < 0.8 && e.kind !== 'import' ? ` ~${e.confidence.toFixed(2)}` : ''}| ${mmId(e.to)}`);
  }
  if (g.truncatedNodes > 0) L.push(`  %% ตัดผล: แสดง ${g.nodes.length} โหนดจากที่เกี่ยวข้อง ≥ ${g.nodes.length + g.truncatedNodes} (เพิ่ม --limit)`);
  return L.join('\n');
}

export function toGraphML(g) {
  const L = ['<?xml version="1.0" encoding="UTF-8"?>', '<graphml xmlns="http://graphml.graphdrawing.org/xmlns">',
    '  <key id="label" for="node" attr.name="label" attr.type="string"/>', '  <key id="kind" for="all" attr.name="kind" attr.type="string"/>',
    '  <key id="path" for="node" attr.name="path" attr.type="string"/>', '  <key id="line" for="node" attr.name="line" attr.type="int"/>',
    '  <key id="confidence" for="edge" attr.name="confidence" attr.type="double"/>', '  <key id="reason" for="edge" attr.name="reason" attr.type="string"/>',
    `  <graph id="lunggraph" edgedefault="directed">`];
  for (const n of g.nodes) L.push(`    <node id="${xml(n.id)}"><data key="label">${xml(n.label)}</data><data key="kind">${xml(n.kind)}</data>${n.path ? `<data key="path">${xml(n.path)}</data>` : ''}${n.line ? `<data key="line">${n.line}</data>` : ''}</node>`);
  g.edges.forEach((e, i) => L.push(`    <edge id="e${i}" source="${xml(e.from)}" target="${xml(e.to)}"><data key="kind">${xml(e.kind)}</data><data key="confidence">${e.confidence}</data><data key="reason">${xml(e.reason)}</data></edge>`));
  L.push('  </graph>', '</graphml>');
  return L.join('\n');
}

export function toJson(g) { return JSON.stringify(g, null, 2); }

// ---------------------------------------------------------------- diff
function loadSnapshot(db) {
  const files = new Map(db.prepare('SELECT id,path FROM files').all().map((f) => [f.id, f.path]));
  const syms = db.prepare('SELECT id,file_id,qname,kind,line FROM symbols').all();
  const symKey = new Map(syms.map((s) => [s.id, `${files.get(s.file_id)}::${s.kind} ${s.qname}`]));
  const symbols = new Map(syms.map((s) => [symKey.get(s.id), { file: files.get(s.file_id), qname: s.qname, kind: s.kind, line: s.line }]));
  const edges = new Map();
  for (const e of db.prepare('SELECT kind,src_file_id,src_symbol_id,dst_file_id,dst_symbol_id,confidence,reason,resolved FROM edges WHERE resolved=1').all()) {
    const from = e.src_symbol_id != null ? symKey.get(e.src_symbol_id) : `${files.get(e.src_file_id)}::<module>`;
    const to = e.dst_symbol_id != null ? symKey.get(e.dst_symbol_id) : `${files.get(e.dst_file_id)}::<file>`;
    const key = `${e.kind}|${from}|${to}`;
    const prev = edges.get(key);
    if (!prev || e.confidence > prev.confidence) edges.set(key, { kind: e.kind, from, to, confidence: e.confidence, reason: e.reason });
  }
  return { files: new Set(files.values()), symbols, edges };
}

/** เทียบ index สองชุด (old → new): เพิ่ม/ลบ ไฟล์/symbol/edge และ edge ที่ confidence/reason เปลี่ยน */
export function diffGraphs(dbOld, dbNew) {
  const a = loadSnapshot(dbOld); const b = loadSnapshot(dbNew);
  const added = (A, B) => [...B.keys()].filter((k) => !A.has(k));
  const removed = (A, B) => [...A.keys()].filter((k) => !B.has(k));
  const changedEdges = [...b.edges.entries()].filter(([k, v]) => a.edges.has(k) && (a.edges.get(k).confidence !== v.confidence || a.edges.get(k).reason !== v.reason))
    .map(([k, v]) => ({ key: k, old: { confidence: a.edges.get(k).confidence, reason: a.edges.get(k).reason }, new: { confidence: v.confidence, reason: v.reason } }));
  const movedSymbols = [...b.symbols.entries()].filter(([k, v]) => a.symbols.has(k) && a.symbols.get(k).line !== v.line).length;
  return {
    files: { added: [...b.files].filter((f) => !a.files.has(f)), removed: [...a.files].filter((f) => !b.files.has(f)) },
    symbols: { added: added(a.symbols, b.symbols), removed: removed(a.symbols, b.symbols), moved: movedSymbols },
    edges: { added: added(a.edges, b.edges), removed: removed(a.edges, b.edges), changed: changedEdges },
    totals: { old: { files: a.files.size, symbols: a.symbols.size, edges: a.edges.size }, new: { files: b.files.size, symbols: b.symbols.size, edges: b.edges.size } },
  };
}

export { fileByPath };
