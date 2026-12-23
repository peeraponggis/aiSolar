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


def extract(src):
    tree = ast.parse(src)
    R = {"symbols": [], "imports": [], "exports": [], "calls": [], "parseErrors": 0}

    def add_symbol(node, name, kind, parent=None, qname=None, exported=False, ext=None):
        R["symbols"].append({
            "name": name, "qname": qname or name, "kind": kind, "line": node.lineno,
            "endLine": getattr(node, "end_lineno", node.lineno), "exported": 1 if exported else 0,
            "parentIdx": parent, "extendsName": ext,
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

    def visit_calls(node, caller, locs=frozenset()):
        # เดินทุก node ใต้ node นี้ เก็บ Call + Import (ที่อยู่ลึกกว่าระดับบนก็นับ)
        for ch in ast.walk(node):
            if isinstance(ch, ast.Call):
                f = ch.func
                if isinstance(f, ast.Name):
                    R["calls"].append({"callerIdx": caller, "name": f.id, "qualifier": None, "line": ch.lineno,
                                       "local": f.id in locs})
                elif isinstance(f, ast.Attribute):
                    q = qual(f.value)
                    R["calls"].append({"callerIdx": caller, "name": f.attr, "qualifier": q, "line": ch.lineno,
                                       "local": (q != "?" and not q.startswith("new ") and q.split(".")[0] in locs)})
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
                         qname=(cls + "." + name) if cls else name, exported=(not cls and not name.startswith("_")))
        if not cls and not name.startswith("_"):
            R["exports"].append({"exported": name, "local": name})
        for d in node.decorator_list:
            visit_calls(d, idx)
        visit_calls_body(node, idx, local_names(node))

    def visit_calls_body(fn, idx, locs):
        for st in fn.body:
            visit_calls(st, idx, locs)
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
            out[it["path"]] = {"symbols": [], "imports": [], "exports": [], "calls": [], "parseErrors": 1, "error": "SyntaxError: %s (line %s)" % (e.msg, e.lineno)}
        except Exception as e:  # noqa
            out[it["path"]] = {"symbols": [], "imports": [], "exports": [], "calls": [], "parseErrors": 1, "error": repr(e)}
    sys.stdout.buffer.write(json.dumps(out, ensure_ascii=False).encode("utf-8"))


if __name__ == "__main__":
    main()
