// Extractor สำหรับ JS/TS/MJS/CJS/JSX/TSX (+ <script> ใน HTML)
// ใช้ TypeScript Compiler API แบบ parse-only (createSourceFile) — ไม่ execute โค้ดเป้าหมาย ไม่ทำ type-check
import ts from 'typescript';
import path from 'node:path';
import { scanTypedefs } from './types.mjs';

const SK = ts.SyntaxKind;
const GLOBAL_OBJS = new Set(['window', 'globalThis', 'self']);

const isFn = (n) => ts.isArrowFunction(n) || ts.isFunctionExpression(n);

function unwrap(n) {
  while (n && (ts.isParenthesizedExpression(n) || ts.isAsExpression(n) || ts.isNonNullExpression(n)
    || ts.isTypeAssertionExpression(n) || (ts.isSatisfiesExpression && ts.isSatisfiesExpression(n)))) n = n.expression;
  return n;
}

function scriptKind(fileName) {
  const ext = path.extname(fileName).toLowerCase();
  if (ext === '.tsx') return ts.ScriptKind.TSX;
  if (ext === '.jsx') return ts.ScriptKind.JSX;
  if (ext === '.ts' || ext === '.mts' || ext === '.cts') return ts.ScriptKind.TS;
  return ts.ScriptKind.JS;
}

/**
 * @returns {{symbols, imports, exports, calls, parseErrors}}
 * symbols: {name,qname,kind,line,endLine,exported,parentIdx,extendsName}
 * imports: {spec,local,imported,kind,line}   kind = named|default|namespace|side|reexport|reexport-all|script
 * exports: {exported,local}
 * calls:   {callerIdx,name,qualifier,line}
 */
export function extractJs(source, { fileName = 'x.js', lineOffset = 0 } = {}) {
  const sf = ts.createSourceFile(fileName, source, ts.ScriptTarget.Latest, true, scriptKind(fileName));
  const R = { symbols: [], imports: [], exports: [], calls: [], typeAliases: [], parseErrors: sf.parseDiagnostics?.length ?? 0 };
  const handledRequire = new Set();
  try { R.typeAliases.push(...scanTypedefs(source)); } catch { /* ไม่ทำให้ extract ล้ม */ }

  const lineOf = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1 + lineOffset;
  const endOf = (n) => sf.getLineAndCharacterOfPosition(n.getEnd()).line + 1 + lineOffset;
  const hasMod = (n, k) => !!n.modifiers?.some((m) => m.kind === k);
  const memberName = (nm) => {
    if (!nm) return null;
    if (ts.isIdentifier(nm) || ts.isStringLiteral(nm) || ts.isPrivateIdentifier(nm) || ts.isNumericLiteral(nm)) return nm.text;
    return null;
  };

  function addSymbol(node, name, kind, { exported = false, parentIdx = null, qname = name, extendsName = null, retType = null } = {}) {
    R.symbols.push({ name, qname, kind, line: lineOf(node), endLine: endOf(node), exported: exported ? 1 : 0, parentIdx, extendsName, retType });
    return R.symbols.length - 1;
  }
  const addExport = (exported, local) => R.exports.push({ exported, local });
  const addImport = (spec, local, imported, kind, node) => R.imports.push({ spec, local, imported, kind, line: lineOf(node) });

  function chainText(e) {
    e = unwrap(e);
    if (!e) return null;
    if (ts.isIdentifier(e)) return e.text;
    if (e.kind === SK.ThisKeyword) return 'this';
    if (e.kind === SK.SuperKeyword) return 'super';
    if (ts.isNewExpression(e) && ts.isIdentifier(unwrap(e.expression))) return 'new ' + unwrap(e.expression).text;
    if (ts.isPropertyAccessExpression(e)) {
      const b = chainText(e.expression);
      return b ? `${b}.${e.name.text}` : null;
    }
    return null;
  }

  // ---------- ตัวแปร/พารามิเตอร์ภายใน (local binding) เพื่อไม่ให้ call ชื่อ local ไปจับกับฟังก์ชันชื่อเดียวกันที่อื่น ----------
  const localCache = new Map();
  function collectNames(nm, set) {
    if (!nm) return;
    if (ts.isIdentifier(nm)) set.add(nm.text);
    else if (ts.isObjectBindingPattern(nm) || ts.isArrayBindingPattern(nm)) {
      for (const el of nm.elements) if (!ts.isOmittedExpression(el)) collectNames(el.name, set);
    }
  }
  // moduleLevel = ระดับ module / IIFE: function/class declaration เป็น symbol ไม่นับเป็น local, ตัวแปรที่ไม่ใช่ function นับเป็น local
  function walkDecls(node, set, moduleLevel) {
    ts.forEachChild(node, (c) => {
      if (ts.isFunctionLike(c)) { if (!moduleLevel && ts.isFunctionDeclaration(c) && c.name) set.add(c.name.text); return; }
      if (ts.isClassDeclaration(c)) { if (!moduleLevel && c.name) set.add(c.name.text); return; }
      if (ts.isVariableDeclaration(c)) {
        const init = c.initializer ? unwrap(c.initializer) : null;
        const symbolLike = moduleLevel && init && (isFn(init) || ts.isClassExpression(init) || ts.isObjectLiteralExpression(init) || isRequire(init));
        if (!symbolLike) collectNames(c.name, set);
      }
      walkDecls(c, set, moduleLevel);
    });
  }
  function isIife(fn) {
    if (!isFn(fn)) return false;
    let p = fn.parent;
    while (p && ts.isParenthesizedExpression(p)) p = p.parent;
    return !!p && ts.isCallExpression(p) && unwrap(p.expression) === fn;
  }
  function scopeLocals(scope) {
    let s = localCache.get(scope);
    if (s) return s;
    s = new Set();
    if (scope.kind === SK.SourceFile) walkDecls(scope, s, true);
    else if (isIife(scope)) { for (const p of scope.parameters ?? []) collectNames(p.name, s); if (scope.body) walkDecls(scope.body, s, true); }
    else {
      for (const p of scope.parameters ?? []) collectNames(p.name, s);
      if (ts.isFunctionExpression(scope) && scope.name) s.add(scope.name.text);
      if (scope.body) walkDecls(scope.body, s, false);
    }
    localCache.set(scope, s);
    return s;
  }
  function isLocal(node, name) {
    for (let p = node.parent; p; p = p.parent) {
      if (p.kind === SK.SourceFile || (ts.isFunctionLike(p) && p.body !== undefined)) if (scopeLocals(p).has(name)) return true;
    }
    return false;
  }
  const headLocal = (node, q) => {
    if (!q) return false;
    const h = q.split('.')[0];
    return h === 'this' || h === 'super' || h === '?' || h.startsWith('new ') ? false : isLocal(node, h);
  };

  // ---------- ชนิดของตัวแปร/พารามิเตอร์ (JSDoc @param/@type · TS annotation · new X() · ผลลัพธ์ของฟังก์ชันที่มี @returns) ----------
  const typeCache = new Map();
  const typeText = (tn) => (tn ? tn.getText(sf).replace(/\s+/g, ' ') : null);
  function paramType(p) {
    if (!ts.isIdentifier(p.name)) return null;
    if (p.type) return { text: typeText(p.type), src: 'ts' };
    try {
      const tag = ts.getJSDocParameterTags(p).find((t) => t.typeExpression?.type);
      if (tag) return { text: typeText(tag.typeExpression.type), src: 'jsdoc' };
    } catch { /* ข้าม */ }
    return null;
  }
  function retTypeOf(fn) {
    try {
      if (fn.type) return typeText(fn.type);
      const t = ts.getJSDocReturnType(fn);
      return t ? typeText(t) : null;
    } catch { return null; }
  }
  // ไม่มี @returns/annotation: ถ้าทุก `return` ของฟังก์ชัน (ไม่นับฟังก์ชันซ้อน) เป็น `return new X(...)` ชื่อ class เดียวกัน → ถือว่าคืน X
  function inferRetFromBody(fn) {
    if (!fn.body) return null;
    if (!ts.isBlock(fn.body)) { const e = unwrap(fn.body); return ts.isNewExpression(e) && lastName(e.expression) ? lastName(e.expression) : null; }
    const names = new Set(); let other = false; let count = 0;
    // const x = new X(...) ที่ประกาศครั้งเดียวและไม่ถูก assign ใหม่ในฟังก์ชัน (สำหรับ `return x`)
    const newVars = new Map(); const declCount = new Map(); const reassigned = new Set();
    const scan = (n) => ts.forEachChild(n, (c) => {
      if (ts.isBinaryExpression(c) && isAssignOp(c.operatorToken.kind) && ts.isIdentifier(c.left)) reassigned.add(c.left.text);
      if (!ts.isFunctionLike(c) && !ts.isClassLike(c) && ts.isVariableDeclaration(c) && ts.isIdentifier(c.name)) {
        declCount.set(c.name.text, (declCount.get(c.name.text) ?? 0) + 1);
        const init = c.initializer ? unwrap(c.initializer) : null;
        if (init && ts.isNewExpression(init) && lastName(init.expression)) newVars.set(c.name.text, lastName(init.expression));
      }
      scan(c);
    });
    scan(fn.body);
    const walk = (n) => ts.forEachChild(n, (c) => {
      if (ts.isFunctionLike(c) || ts.isClassLike(c)) return;
      if (ts.isReturnStatement(c)) {
        count++;
        const e = c.expression ? unwrap(c.expression) : null;
        const inner = e && ts.isAwaitExpression(e) ? null : e; // return await ... ไม่เดา
        if (inner && ts.isNewExpression(inner) && lastName(inner.expression)) names.add(lastName(inner.expression));
        else if (inner && ts.isIdentifier(inner) && newVars.has(inner.text) && declCount.get(inner.text) === 1 && !reassigned.has(inner.text)) names.add(newVars.get(inner.text));
        else if (e) other = true;
        return;
      }
      walk(c);
    });
    walk(fn.body);
    return !other && count > 0 && names.size === 1 ? [...names][0] : null;
  }
  const lastName = (e) => { e = unwrap(e); if (ts.isIdentifier(e)) return e.text; if (ts.isPropertyAccessExpression(e)) return e.name.text; return null; };
  function declType(decl) {
    if (!ts.isIdentifier(decl.name)) return null;
    if (decl.type) return { text: typeText(decl.type), src: 'ts' };
    try { const jt = ts.getJSDocType(decl); if (jt) return { text: typeText(jt), src: 'jsdoc' }; } catch { /* ข้าม */ }
    if (!decl.initializer) return null;
    let init = unwrap(decl.initializer); let awaited = false;
    if (ts.isAwaitExpression(init)) { awaited = true; init = unwrap(init.expression); }
    if (ts.isNewExpression(init) && !awaited) { const n = lastName(init.expression); return n ? { text: n, src: 'new' } : null; }
    if (ts.isCallExpression(init) && ts.isIdentifier(unwrap(init.expression))) return { text: unwrap(init.expression).text, src: awaited ? 'ret-await' : 'ret' };
    return null;
  }
  const isAssignOp = (k) => k >= SK.FirstAssignment && k <= SK.LastAssignment;
  function scopeTypes(scope) {
    let m = typeCache.get(scope);
    if (m) return m;
    m = new Map(); typeCache.set(scope, m);
    const paramNames = new Set();
    if (scope.kind !== SK.SourceFile) for (const p of scope.parameters ?? []) { if (ts.isIdentifier(p.name)) paramNames.add(p.name.text); const t = paramType(p); if (t) m.set(p.name.text, t); }
    const body = scope.kind === SK.SourceFile ? scope : scope.body;
    if (!body) return m;
    const cand = new Map(); const declCount = new Map(); const reassigned = new Set();
    const scanAssign = (n) => {
      if (ts.isBinaryExpression(n) && isAssignOp(n.operatorToken.kind) && ts.isIdentifier(n.left)) reassigned.add(n.left.text);
      ts.forEachChild(n, scanAssign);
    };
    const walk = (n) => ts.forEachChild(n, (c) => {
      if (ts.isFunctionLike(c) || ts.isClassDeclaration(c)) return;
      if (ts.isVariableDeclaration(c) && ts.isIdentifier(c.name)) {
        declCount.set(c.name.text, (declCount.get(c.name.text) ?? 0) + 1);
        const t = declType(c);
        if (t) cand.set(c.name.text, { ...t, isConst: !!(ts.getCombinedNodeFlags(c) & ts.NodeFlags.Const) });
      }
      walk(c);
    });
    walk(body); scanAssign(body);
    for (const pn of paramNames) { if (declCount.get(pn)) m.delete(pn); } // พารามิเตอร์ถูกประกาศทับ (block-scoped) = ไม่แน่ใจ ไม่ใช้ชนิด
    for (const [name, t] of cand) {
      if (declCount.get(name) !== 1 || paramNames.has(name)) continue; // ประกาศซ้ำ/ทับพารามิเตอร์ = ไม่แน่ใจ
      if ((t.src === 'new' || t.src === 'ret' || t.src === 'ret-await') && !t.isConst && reassigned.has(name)) continue; // ถูก assign ใหม่ = ชนิดอาจเปลี่ยน
      m.set(name, { text: t.text, src: t.src });
    }
    return m;
  }
  /** ชนิดของตัวแปรภายใน (พารามิเตอร์/ตัวแปรที่ประกาศในขอบเขตใกล้สุดที่มีชื่อนี้) หรือ null */
  function typeOfLocal(node, name) {
    for (let p = node.parent; p; p = p.parent) {
      if (p.kind === SK.SourceFile || (ts.isFunctionLike(p) && p.body !== undefined)) if (scopeLocals(p).has(name)) return scopeTypes(p).get(name) ?? null;
    }
    return null;
  }

  function recordCall(calleeExpr, node, ctx) {
    const c = unwrap(calleeExpr);
    if (!c) return;
    if (ts.isIdentifier(c)) R.calls.push({ callerIdx: ctx.sym, name: c.text, qualifier: null, line: lineOf(node), local: isLocal(node, c.text) });
    else if (ts.isPropertyAccessExpression(c)) {
      const q = chainText(c.expression) ?? '?';
      const local = headLocal(node, q);
      const call = { callerIdx: ctx.sym, name: c.name.text, qualifier: q, line: lineOf(node), local };
      if (local && !q.includes('.') && q !== '?' && !q.startsWith('new ')) { const t = typeOfLocal(node, q); if (t) { call.recvType = t.text; call.recvSrc = t.src; } }
      R.calls.push(call);
    }
  }

  const stringArg = (call) => {
    const a = call.arguments?.[0];
    return a && (ts.isStringLiteral(a) || ts.isNoSubstitutionTemplateLiteral(a)) ? a.text : null;
  };
  const isRequire = (n) => n && ts.isCallExpression(n) && ts.isIdentifier(n.expression) && n.expression.text === 'require' && stringArg(n) !== null;

  function visitChildren(node, ctx) { ts.forEachChild(node, (c) => visit(c, ctx)); }

  // ---------- class ----------
  function handleClass(node, name, exported, ctx, isDefault = false) {
    if (ctx.depth > 0 || !name) { visitChildren(node, ctx); return; }
    let extendsName = null;
    for (const h of node.heritageClauses ?? []) {
      if (h.token === SK.ExtendsKeyword && h.types[0]) {
        const t = chainText(h.types[0].expression);
        extendsName = t ? t.split('.').pop() : null;
      }
    }
    const idx = addSymbol(node, name, 'class', { exported, extendsName });
    if (exported) addExport(isDefault ? 'default' : name, name);
    for (const m of node.members) {
      if (ts.isMethodDeclaration(m) || ts.isGetAccessor(m) || ts.isSetAccessor(m) || ts.isConstructorDeclaration(m)) {
        const mn = ts.isConstructorDeclaration(m) ? 'constructor' : memberName(m.name);
        if (!mn) { visitChildren(m, { sym: idx, depth: 1 }); continue; }
        const mi = addSymbol(m, mn, 'method', { parentIdx: idx, qname: `${name}.${mn}`, retType: retTypeOf(m) });
        if (m.body) visit(m.body, { sym: mi, depth: 1 });
      } else if (ts.isPropertyDeclaration(m) && m.initializer && isFn(unwrap(m.initializer)) && memberName(m.name)) {
        const mn = memberName(m.name);
        const mi = addSymbol(m, mn, 'method', { parentIdx: idx, qname: `${name}.${mn}`, retType: retTypeOf(unwrap(m.initializer)) ?? retTypeOf(m) });
        visit(unwrap(m.initializer).body, { sym: mi, depth: 1 });
      } else visit(m, { sym: idx, depth: 1 });
    }
    for (const h of node.heritageClauses ?? []) visit(h, { sym: idx, depth: 1 });
  }

  // ---------- function symbol (helper) ----------
  function handleFnValue(node, fnNode, name, exported, ctx, qname = name, parentIdx = null, kind = 'function') {
    const idx = addSymbol(node, name, kind, { exported, qname, parentIdx, retType: retTypeOf(fnNode) ?? (node !== fnNode ? retTypeOf(node) : null) ?? inferRetFromBody(fnNode) });
    if (fnNode.body) visit(fnNode.body, { sym: idx, depth: 1 });
    for (const p of fnNode.parameters ?? []) visit(p, { sym: idx, depth: 1 });
    return idx;
  }

  // ---------- object literal ที่มี method ----------
  function handleObjectLiteral(objNode, ownerName, ownerIdx, ctx) {
    for (const p of objNode.properties) {
      if (ts.isMethodDeclaration(p)) {
        const n = memberName(p.name);
        if (n) handleFnValue(p, p, n, false, ctx, `${ownerName}.${n}`, ownerIdx, 'method');
        else visitChildren(p, { sym: ownerIdx, depth: 1 });
      } else if (ts.isPropertyAssignment(p) && memberName(p.name) && isFn(unwrap(p.initializer))) {
        const n = memberName(p.name);
        handleFnValue(p, unwrap(p.initializer), n, false, ctx, `${ownerName}.${n}`, ownerIdx, 'method');
      } else visit(p, { sym: ownerIdx, depth: 1 });
    }
  }
  const hasFnMembers = (o) => o.properties.some((p) => ts.isMethodDeclaration(p) || (ts.isPropertyAssignment(p) && isFn(unwrap(p.initializer))));

  // ---------- variable declarations ----------
  function handleDecl(decl, exported, ctx) {
    const init = decl.initializer ? unwrap(decl.initializer) : null;
    // const { a, b: c } = require('x')  /  const x = require('x')  / const f = require('x').f
    if (init) {
      let reqCall = null; let prop = null;
      if (isRequire(init)) reqCall = init;
      else if (ts.isPropertyAccessExpression(init) && isRequire(unwrap(init.expression))) { reqCall = unwrap(init.expression); prop = init.name.text; }
      if (reqCall) {
        handledRequire.add(reqCall);
        const spec = stringArg(reqCall);
        if (ts.isIdentifier(decl.name)) addImport(spec, decl.name.text, prop ?? '*', prop ? 'named' : 'namespace', decl);
        else if (ts.isObjectBindingPattern(decl.name)) {
          for (const el of decl.name.elements) {
            if (!ts.isIdentifier(el.name)) continue;
            addImport(spec, el.name.text, (el.propertyName && memberName(el.propertyName)) || el.name.text, 'named', decl);
          }
        } else addImport(spec, null, null, 'side', decl);
        return;
      }
    }
    if (!ts.isIdentifier(decl.name)) { visitChildren(decl, ctx); return; }
    const name = decl.name.text;
    if (init && isFn(init)) {
      handleFnValue(decl, init, name, exported, ctx);
      if (exported) addExport(name, name);
    } else if (init && ts.isClassExpression(init)) {
      handleClass(init, name, exported, ctx);
    } else if (init && ts.isObjectLiteralExpression(init) && (exported || hasFnMembers(init))) {
      const idx = addSymbol(decl, name, 'object', { exported });
      if (exported) addExport(name, name);
      handleObjectLiteral(init, name, idx, ctx);
    } else if (exported) {
      const idx = addSymbol(decl, name, 'variable', { exported });
      addExport(name, name);
      if (init) visit(init, { sym: idx, depth: 1 });
    } else if (decl.initializer) visit(decl.initializer, ctx);
  }

  // ---------- assignment ที่ระดับบน: module.exports / exports.x / X.prototype.m / window.f ----------
  function handleAssign(stmt, bin, ctx) {
    const left = unwrap(bin.left); const right = unwrap(bin.right);
    const lt = chainText(left);
    const fallthrough = () => visitChildren(stmt, ctx);
    if (!lt) return fallthrough();
    if (lt === 'module.exports') {
      if (ts.isIdentifier(right)) { addExport('default', right.text); return; }
      if (ts.isObjectLiteralExpression(right)) {
        for (const p of right.properties) {
          if (ts.isShorthandPropertyAssignment(p)) addExport(p.name.text, p.name.text);
          else if (ts.isPropertyAssignment(p) && memberName(p.name)) {
            const k = memberName(p.name); const v = unwrap(p.initializer);
            if (ts.isIdentifier(v)) addExport(k, v.text);
            else if (isFn(v)) { handleFnValue(p, v, k, true, ctx); addExport(k, k); }
            else visit(p.initializer, ctx);
          } else if (ts.isMethodDeclaration(p) && memberName(p.name)) {
            const k = memberName(p.name); handleFnValue(p, p, k, true, ctx); addExport(k, k);
          }
        }
        return;
      }
      if (isFn(right)) { const nm = (right.name && right.name.text) || 'default'; handleFnValue(bin, right, nm, true, ctx); addExport('default', nm); return; }
      if (ts.isClassExpression(right)) { const nm = (right.name && right.name.text) || 'default'; handleClass(right, nm, true, ctx, true); return; }
      return fallthrough();
    }
    const m = /^(?:module\.exports|exports)\.([A-Za-z_$][\w$]*)$/.exec(lt);
    if (m) {
      if (isFn(right)) { handleFnValue(bin, right, m[1], true, ctx); addExport(m[1], m[1]); return; }
      if (ts.isIdentifier(right)) { addExport(m[1], right.text); return; }
      return fallthrough();
    }
    const pm = /^([A-Za-z_$][\w$]*)\.prototype\.([A-Za-z_$][\w$]*)$/.exec(lt);
    if (pm && isFn(right)) {
      const parentIdx = R.symbols.findIndex((s) => s.name === pm[1] && s.parentIdx == null && s.kind !== 'method');
      handleFnValue(bin, right, pm[2], false, ctx, `${pm[1]}.${pm[2]}`, parentIdx >= 0 ? parentIdx : null, 'method');
      return;
    }
    const gm = /^(?:window|globalThis|self)\.([A-Za-z_$][\w$]*)$/.exec(lt);
    if (gm && isFn(right)) { handleFnValue(bin, right, gm[1], true, ctx); addExport(gm[1], gm[1]); return; }
    return fallthrough();
  }

  // ---------- main visitor ----------
  function visit(node, ctx) {
    switch (node.kind) {
      case SK.FunctionDeclaration: {
        if (ctx.depth > 0) { visitChildren(node, { sym: ctx.sym, depth: 1 }); return; }
        const isDef = hasMod(node, SK.DefaultKeyword);
        const name = node.name?.text ?? (isDef ? 'default' : null);
        if (!name) { visitChildren(node, { sym: ctx.sym, depth: 1 }); return; }
        const exported = hasMod(node, SK.ExportKeyword);
        handleFnValue(node, node, name, exported, ctx);
        if (exported) addExport(isDef ? 'default' : name, name);
        return;
      }
      case SK.ClassDeclaration: {
        const isDef = hasMod(node, SK.DefaultKeyword);
        handleClass(node, node.name?.text ?? (isDef ? 'default' : null), hasMod(node, SK.ExportKeyword), ctx, isDef);
        return;
      }
      case SK.VariableStatement: {
        if (ctx.depth > 0) { visitChildren(node, ctx); return; }
        const exported = hasMod(node, SK.ExportKeyword);
        for (const d of node.declarationList.declarations) handleDecl(d, exported, ctx);
        return;
      }
      case SK.ExpressionStatement: {
        const e = unwrap(node.expression);
        if (ctx.depth === 0 && e && ts.isBinaryExpression(e) && e.operatorToken.kind === SK.EqualsToken) { handleAssign(node, e, ctx); return; }
        visitChildren(node, ctx);
        return;
      }
      case SK.ImportDeclaration: {
        const spec = node.moduleSpecifier.text; const cl = node.importClause;
        if (!cl) { addImport(spec, null, null, 'side', node); return; }
        if (cl.name) addImport(spec, cl.name.text, 'default', 'default', node);
        const nb = cl.namedBindings;
        if (nb && ts.isNamespaceImport(nb)) addImport(spec, nb.name.text, '*', 'namespace', node);
        else if (nb) for (const el of nb.elements) addImport(spec, el.name.text, (el.propertyName || el.name).text, 'named', node);
        return;
      }
      case SK.ExportDeclaration: {
        const spec = node.moduleSpecifier?.text;
        const cl = node.exportClause;
        if (spec) {
          if (!cl) addImport(spec, null, '*', 'reexport-all', node);
          else if (ts.isNamedExports(cl)) for (const el of cl.elements) addImport(spec, el.name.text, (el.propertyName || el.name).text, 'reexport', node);
          else addImport(spec, null, null, 'side', node);
        } else if (cl && ts.isNamedExports(cl)) {
          for (const el of cl.elements) addExport(el.name.text, (el.propertyName || el.name).text);
        }
        return;
      }
      case SK.ExportAssignment: {
        const e = unwrap(node.expression);
        if (ts.isIdentifier(e)) addExport('default', e.text);
        else if (isFn(e)) { const nm = (e.name && e.name.text) || 'default'; handleFnValue(node, e, nm, true, ctx); addExport('default', nm); }
        else if (ts.isClassExpression(e)) handleClass(e, (e.name && e.name.text) || 'default', true, ctx, true);
        else visitChildren(node, ctx);
        return;
      }
      case SK.CallExpression: {
        const callee = unwrap(node.expression);
        if (ts.isIdentifier(callee) && callee.text === 'require' && stringArg(node) !== null) {
          if (!handledRequire.has(node)) addImport(stringArg(node), null, null, 'side', node);
        } else if (callee.kind === SK.ImportKeyword && stringArg(node) !== null) {
          addImport(stringArg(node), null, null, 'side', node);
        } else if (isFn(callee)) {
          // IIFE: ถือว่า body อยู่ระดับเดียวกับผู้เรียก (สคริปต์ browser แบบ (function(){...})())
          if (callee.body) visit(callee.body, ctx);
          for (const a of node.arguments) visit(a, ctx);
          return;
        } else recordCall(callee, node, ctx);
        visitChildren(node, ctx);
        return;
      }
      case SK.NewExpression: {
        recordCall(node.expression, node, ctx);
        visitChildren(node, ctx);
        return;
      }
      case SK.JsxOpeningElement:
      case SK.JsxSelfClosingElement: {
        const t = node.tagName;
        if (ts.isIdentifier(t) && /^[A-Z]/.test(t.text)) R.calls.push({ callerIdx: ctx.sym, name: t.text, qualifier: null, line: lineOf(node), local: isLocal(node, t.text) });
        else if (ts.isPropertyAccessExpression(t)) {
          const q = chainText(t.expression) ?? '?';
          R.calls.push({ callerIdx: ctx.sym, name: t.name.text, qualifier: q, line: lineOf(node), local: headLocal(node, q) });
        }
        visitChildren(node, ctx);
        return;
      }
      case SK.TypeAliasDeclaration: {
        // type Foo = Bar  → alias ให้ resolver ตามไปยัง class จริง (เฉพาะชนิดที่เป็นชื่ออ้างอิง ไม่ใช่ object literal)
        if (ctx.depth === 0 && node.type && !ts.isTypeLiteralNode(node.type)) R.typeAliases.push({ name: node.name.text, target: typeText(node.type) });
        return;
      }
      case SK.ArrowFunction:
      case SK.FunctionExpression:
        visitChildren(node, { sym: ctx.sym, depth: 1 });
        return;
      default:
        visitChildren(node, ctx);
    }
  }

  visit(sf, { sym: null, depth: 0 });
  return R;
}

/** แยก <script> ใน HTML: inline → parse, src → import ชนิด script */
export function extractHtml(source) {
  const R = { symbols: [], imports: [], exports: [], calls: [], typeAliases: [], parseErrors: 0 };
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
  let m;
  while ((m = re.exec(source))) {
    const attrs = m[1];
    const startOffset = m.index + m[0].indexOf('>') + 1;
    const lineOffset = (source.slice(0, startOffset).match(/\n/g) || []).length;
    const src = /\bsrc\s*=\s*["']([^"']+)["']/i.exec(attrs);
    if (src) { R.imports.push({ spec: src[1], local: null, imported: null, kind: 'script', line: lineOffset + 1 }); continue; }
    const type = (/\btype\s*=\s*["']([^"']+)["']/i.exec(attrs) || [])[1] || '';
    if (type && !/module|javascript|ecmascript/i.test(type)) continue; // json / template ฯลฯ
    if (!m[2].trim()) continue;
    const base = R.symbols.length;
    const sub = extractJs(m[2], { fileName: 'inline.js', lineOffset });
    for (const s of sub.symbols) { s.parentIdx = s.parentIdx == null ? null : s.parentIdx + base; R.symbols.push(s); }
    for (const c of sub.calls) { R.calls.push({ ...c, callerIdx: c.callerIdx == null ? null : c.callerIdx + base }); }
    R.imports.push(...sub.imports); R.exports.push(...sub.exports); R.typeAliases.push(...sub.typeAliases);
    R.parseErrors += sub.parseErrors;
  }
  return R;
}
