"""
สร้างดัชนี RAG (keyword + vector) จากไฟล์คลังความรู้ของลุงพีใน skills\\lungpee\\docs\\*.md
แบ่งท่อนตามหัวข้อ "## " ฝังเวกเตอร์ด้วย Ollama (bge-m3) ถ้าเรียกได้ — ไม่มี Ollama ก็ยังสร้าง index แบบคำได้ (ไม่เงียบ บอกเหตุผลชัดเจน)

Usage: py -I rag_build.py
"""
import glob
import hashlib
import json
import os
import sys
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")

EMBED_MODEL = "bge-m3"
OLLAMA_BASE = "http://127.0.0.1:11434"


def find_docs_dir():
    for drive in ("F:", "C:"):
        p = os.path.join(drive + "\\", "LocalAI", "skills", "lungpee", "docs")
        if os.path.isdir(p):
            return p
    raise FileNotFoundError("ไม่พบโฟลเดอร์ skills\\lungpee\\docs บน F: หรือ C:")


def chunk_file(path):
    with open(path, "r", encoding="utf-8") as f:
        text = f.read()
    lines = text.split("\n")
    chunks = []
    cur_topic = os.path.basename(path)
    cur_lines = []

    def flush():
        if cur_lines:
            body = "\n".join(cur_lines).strip()
            if body:
                chunks.append({"topic": cur_topic, "text": body})

    for line in lines:
        if line.startswith("## "):
            flush()
            cur_topic = line[3:].strip()
            cur_lines = []
        else:
            cur_lines.append(line)
    flush()
    return chunks


def ollama_reachable():
    try:
        req = urllib.request.Request(f"{OLLAMA_BASE}/api/tags")
        with urllib.request.urlopen(req, timeout=3) as r:
            data = json.loads(r.read().decode("utf-8"))
        names = [m.get("name", "") for m in data.get("models", [])]
        return any(n == EMBED_MODEL or n.startswith(f"{EMBED_MODEL}:") for n in names)
    except Exception:
        return False


def embed_batch(texts):
    body = json.dumps({"model": EMBED_MODEL, "input": texts, "truncate": True, "keep_alive": "1m"}).encode("utf-8")
    req = urllib.request.Request(
        f"{OLLAMA_BASE}/api/embed", data=body, headers={"Content-Type": "application/json"}, method="POST"
    )
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.loads(r.read().decode("utf-8"))
    return data["embeddings"]


def main():
    docs_dir = find_docs_dir()
    files = sorted(glob.glob(os.path.join(docs_dir, "*.md")))
    all_chunks = []
    for fp in files:
        fname = os.path.basename(fp)
        if fname == "index.md":
            continue
        for c in chunk_file(fp):
            c["file"] = fname
            c["id"] = hashlib.sha1(f"{fname}:{c['topic']}".encode("utf-8")).hexdigest()[:10]
            all_chunks.append(c)

    print(f"พบ {len(all_chunks)} ท่อน จาก {len(files)} ไฟล์")

    has_ollama = ollama_reachable()
    if has_ollama:
        print(f"พบ Ollama + {EMBED_MODEL} — จะฝังเวกเตอร์ให้ทุกท่อน")
        for i in range(0, len(all_chunks), 16):
            part = all_chunks[i : i + 16]
            vecs = embed_batch([f"{c['topic']}\n{c['text']}"[:2000] for c in part])
            for c, v in zip(part, vecs):
                c["vec"] = v
            print(f"\r  ฝังเวกเตอร์ {min(i + 16, len(all_chunks))}/{len(all_chunks)} ท่อน", end="")
        print()
    else:
        print(f"⚠️ ไม่พบ Ollama ที่มีโมเดล {EMBED_MODEL} ที่ {OLLAMA_BASE} — สร้าง index แบบคำ (keyword) อย่างเดียว (ollama pull {EMBED_MODEL} เพื่อเปิดใช้ vector search)")
        for c in all_chunks:
            c["vec"] = None

    out_path = os.path.join(os.path.dirname(docs_dir), "rag-index.json")
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump({"model": EMBED_MODEL, "has_vectors": has_ollama, "chunks": all_chunks}, f, ensure_ascii=False)
    print(f"เขียน index: {out_path}")


if __name__ == "__main__":
    main()
