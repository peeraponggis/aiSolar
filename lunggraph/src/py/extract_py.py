# -*- coding: utf-8 -*-
# Extractor ภาษา Python สำหรับ LungGraph — ใช้ ast ใน stdlib เท่านั้น (ไม่ import/execute โค้ดเป้าหมาย)
# stdin: JSON [{"path": rel, "abs": abs}, ...]   stdout: JSON {rel: {symbols, imports, exports, calls, parseErrors, error?}}
import ast
import json
import sys


def chain(node):
    if isinstance(node, ast.Name):
        return node.id
    if isinstance(node, ast.Attribute):
        b = chain(node.value)
        return b + "." + node.attr if b else None
    return None


def qual(v):
    c = chain(v)
    if c:
        return c
    if isinstance(v, ast.Call) and isinstance(v.func, ast.Name):
        return 'new ' + v.func.id
    return '?'


def ann_text(a):
    if a is None:
        return None
    try:
        return ast.unparse(a)
    except Exception:
        return None


def callee_name(f):
    # Foo() / mod.Foo() -> "Foo" (ชื่อสุดท้าย)
    if isinstance(f, ast.Name):
        return f.id
    if isinstance(f, ast.Attribute):
        return f.attr
    return None


def all_params(args):
    out = list(getattr(args, "posonlyargs", [])) + list(args.args) + list(args.kwonlyargs)
    if args.vararg:
        out.append(args.vararg)
    if args.kwarg:
        out.append(args.kwarg)
    return out


def infer_types(body_nodes, params, whole):
    # ชนิดของตัวแปร: พารามิเตอร์/ตัวแปรที่มี annotation + x = Foo() ที่ถูก assign "ครั้งเดียว" (นับ Name Store ทั้งหมดใน whole)
    # คืน {ชื่อ: (ข้อความชนิด, ที่มา)} ; ที่มา: pyann = annotation, pycall = x = Name(...) (เป็น class หรือฟังก์ชันที่มี -> ชนิด)
    stores = {}
    for n in ast.walk(whole):
        if isinstance(n, ast.Name) and isinstance(n.ctx, (ast.Store, ast.Del)):
            stores[n.id] = stores.get(n.id, 0) + 1
    out = {}
    for p in params:
        t = ann_text(p.annotation)
        if t and stores.get(p.arg, 0) == 0:
            out[p.arg] = (t, "pyann")
    stack = list(body_nodes)
    while stack:
        n = stack.pop()
        if isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef, ast.Lambda)):
            continue
        if isinstance(n, ast.AnnAssign) and isinstance(n.target, ast.Name):
            t = ann_text(n.annotation)
            if t and stores.get(n.target.id, 0) == 1:
                out[n.target.id] = (t, "pyann")
        elif isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name):
            nm = n.targets[0].id
            v = n.value
            if isinstance(v, ast.Await):
                v = v.value
            if isinstance(v, ast.Call) and stores.get(nm, 0) == 1:
                cn = callee_name(v.func)
                if cn:
                    out[nm] = (cn, "pycall")
        stack.extend(ast.iter_child_nodes(n))
    return out


def extract(src):
    tree = ast.parse(src)
    R = {"symbols": [], "imports": [], "exports": [], "calls": [], "typeAliases": [], "parseErrors": 0}

    def add_symbol(node, name, kind, parent=None, qname=None, exported=False, ext=None, ret=None):
        R["symbols"].append({
            "name": name, "qname": qname or name, "kind": kind, "line": node.lineno,
            "endLine": getattr(node, "end_lineno", node.lineno), "exported": 1 if exported else 0,
            "parentIdx": parent, "extendsName": ext, "retType": ret,
        })
        return len(R["symbols"]) - 1

    def local_names(fn):
        # พารามิเตอร์ + ชื่อที่ถูก assign/def/class/except ภายในฟังก์ชัน (ไม่นับ import — ถือเป็น binding ระดับไฟล์)
        s = set()
        a = fn.args
        for x in list(getattr(a, "posonlyargs", [])) + list(a.args) + list(a.kwonlyargs):
            s.add(x.arg)
        if a.vararg:
            s.add(a.vararg.arg)
        if a.kwarg:
            s.add(a.kwarg.arg)
        for n in ast.walk(fn):
            if isinstance(n, ast.Name) and isinstance(n.ctx, (ast.Store, ast.Del)):
                s.add(n.id)
            elif isinstance(n, (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)) and n is not fn:
                s.add(n.name)
            elif isinstance(n, ast.ExceptHandler) and n.name:
                s.add(n.name)
            elif isinstance(n, ast.arg):
                s.add(n.arg)
        return frozenset(s)

    # ตัวแปรระดับ module ที่ถูก assign ครั้งเดียวและรู้ชนิด (เช่น engine = Engine()) — ฟังก์ชันที่ไม่ได้ shadow ชื่อนั้นใช้ร่วมได้
    gtypes = infer_types(tree.body, [], tree)

    def visit_calls(node, caller, locs=frozenset(), types=None):
        # เดินทุก node ใต้ node นี้ เก็บ Call + Import (ที่อยู่ลึกกว่าระดับบนก็นับ)
        types = types if types is not None else {k: v for k, v in gtypes.items() if k not in locs}
        for ch in ast.walk(node):
            if isinstance(ch, ast.Call):
                f = ch.func
                if isinstance(f, ast.Name):
                    R["calls"].append({"callerIdx": caller, "name": f.id, "qualifier": None, "line": ch.lineno,
                                       "local": f.id in locs})
                elif isinstance(f, ast.Attribute):
                    q = qual(f.value)
                    rec = {"callerIdx": caller, "name": f.attr, "qualifier": q, "line": ch.lineno,
                           "local": (q != "?" and not q.startswith("new ") and q.split(".")[0] in locs)}
                    if q != "?" and "." not in q and not q.startswith("new ") and q not in ("self", "cls", "super"):
                        t = types.get(q)
                        if t:
                            rec["recvType"], rec["recvSrc"] = t
                            rec["local"] = True  # ตัวแปรที่รู้ชนิด: ไม่ผ่านการจับคู่ import binding
                    R["calls"].append(rec)
            elif isinstance(ch, ast.Import):
                for a in ch.names:
                    R["imports"].append({"spec": a.name, "local": a.asname or a.name, "imported": "*",
                                         "kind": "namespace", "line": ch.lineno})
            elif isinstance(ch, ast.ImportFrom):
                spec = "." * (ch.level or 0) + (ch.module or "")
                for a in ch.names:
                    if a.name == "*":
                        R["imports"].append({"spec": spec, "local": None, "imported": "*", "kind": "reexport-all", "line": ch.lineno})
                    else:
                        R["imports"].append({"spec": spec, "local": a.asname or a.name, "imported": a.name,
                                             "kind": "named", "line": ch.lineno})

    def handle_func(node, parent=None, cls=None):
        name = node.name
        idx = add_symbol(node, name, "method" if cls else "function", parent=parent,
                         qname=(cls + "." + name) if cls else name, exported=(not cls and not name.startswith("_")),
                         ret=ann_text(node.returns))
        if not cls and not name.startswith("_"):
            R["exports"].append({"exported": name, "local": name})
        for d in node.decorator_list:
            visit_calls(d, idx)
        locs = local_names(node)
        ft = {k: v for k, v in gtypes.items() if k not in locs}
        ft.update(infer_types(node.body, all_params(node.args), node))
        visit_calls_body(node, idx, locs, ft)

    def visit_calls_body(fn, idx, locs, types):
        for st in fn.body:
            visit_calls(st, idx, locs, types)
        a = fn.args
        for d in list(a.defaults) + [x for x in a.kw_defaults if x is not None]:
            visit_calls(d, idx)

    for st in tree.body:
        if isinstance(st, (ast.FunctionDef, ast.AsyncFunctionDef)):
            handle_func(st)
        elif isinstance(st, ast.ClassDef):
            ext = None
            if st.bases:
                c = chain(st.bases[0])
                ext = c.split(".")[-1] if c else None
            idx = add_symbol(st, st.name, "class", exported=not st.name.startswith("_"), ext=ext)
            if not st.name.startswith("_"):
                R["exports"].append({"exported": st.name, "local": st.name})
            for d in st.decorator_list:
                visit_calls(d, idx)
            for b in st.body:
                if isinstance(b, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    handle_func(b, parent=idx, cls=st.name)
                else:
                    visit_calls(b, idx)
        else:
            visit_calls(st, None)
    return R


def main():
    items = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    out = {}
    for it in items:
        try:
            with open(it["abs"], "rb") as f:
                data = f.read()
            out[it["path"]] = extract(data)
        except SyntaxError as e:
            out[it["path"]] = {"symbols": [], "imports": [], "exports": [], "calls": [], "typeAliases": [], "parseErrors": 1, "error": "SyntaxError: %s (line %s)" % (e.msg, e.lineno)}
        except Exception as e:  # noqa
            out[it["path"]] = {"symbols": [], "imports": [], "exports": [], "calls": [], "typeAliases": [], "parseErrors": 1, "error": repr(e)}
    sys.stdout.buffer.write(json.dumps(out, ensure_ascii=False).encode("utf-8"))


if __name__ == "__main__":
    main()
