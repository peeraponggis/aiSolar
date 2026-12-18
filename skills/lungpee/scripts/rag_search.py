"""
ค้นคลังความรู้ของลุงพี (RAG) — ใช้ vector cosine similarity ถ้า Ollama ใช้ได้ตอนนี้
ไม่งั้น fallback เป็น keyword scoring อัตโนมัติ (ไม่เงียบ บอกโหมดที่ใช้จริงเสมอ)

Usage: py -I rag_search.py "<คำค้น>" [จำนวนผลลัพธ์=3]
"""
import json
import math
import os
import re
import sys
import urllib.request

sys.stdout.reconfigure(encoding="utf-8")

EMBED_MODEL = "bge-m3"
OLLAMA_BASE = "http://127.0.0.1:11434"


def find_index_path():
    for drive in ("F:", "C:"):
        p = os.path.join(drive + "\\", "LocalAI", "skills", "lungpee", "rag-index.json")
        if os.path.exists(p):
            return p
    raise FileNotFoundError("ไม่พบ rag-index.json — รัน rag_build.py ก่อน")


def embed_query(text):
    body = json.dumps({"model": EMBED_MODEL, "input": [text], "truncate": True, "keep_alive": "1m"}).encode("utf-8")
    req = urllib.request.Request(
        f"{OLLAMA_BASE}/api/embed", data=body, headers={"Content-Type": "application/json"}, method="POST"
    )
    with urllib.request.urlopen(req, timeout=10) as r:
        data = json.loads(r.read().decode("utf-8"))
    return data["embeddings"][0]


def cosine(a, b):
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(x * x for x in b)) or 1.0
    return dot / (na * nb)


def char_ngrams(s, n=3):
    s = re.sub(r"\s+", "", s)
    if len(s) < n:
        return {s} if s else set()
    return {s[i : i + n] for i in range(len(s) - n + 1)}


def keyword_score(query, chunk):
    q = query.lower()
    text = (chunk["topic"] + "\n" + chunk["text"]).lower()
    # คำอังกฤษ/ตัวเลขที่มีช่องว่างคั่น ให้คะแนนตรงจากการนับคำย่อย (substring) ด้วย
    terms = [t for t in re.split(r"[\s/,，、]+", q) if len(t) >= 2]
    score = 0.0
    for t in terms:
        score += text.count(t) * 2.0
    # ภาษาไทยไม่มีช่องว่างระหว่างคำ — ใช้ character trigram overlap แทนการตัดคำ
    q_grams = char_ngrams(q)
    if q_grams:
        text_grams = char_ngrams(text)
        overlap = len(q_grams & text_grams)
        score += overlap / len(q_grams)
    if q.replace(" ", "") in text.replace(" ", "").replace("\n", ""):
        score += 5
    return score


def main():
    args = sys.argv[1:]
    if not args:
        print("ใส่คำค้นเป็น argument เช่น rag_search.py \"เลือกโมเดล\"")
        return
    query = args[0]
    top_n = int(args[1]) if len(args) > 1 else 3

    index_path = find_index_path()
    with open(index_path, "r", encoding="utf-8") as f:
        index = json.load(f)
    chunks = index["chunks"]

    qvec = None
    try:
        qvec = embed_query(query)
    except Exception:
        qvec = None

    use_vector = qvec is not None and any(c.get("vec") for c in chunks)
    scored = []
    if use_vector:
        for c in chunks:
            if c.get("vec"):
                scored.append((cosine(qvec, c["vec"]), c))
        mode = "vector (bge-m3 cosine similarity)"
    else:
        for c in chunks:
            s = keyword_score(query, c)
            if s > 0:
                scored.append((s, c))
        mode = "keyword fallback (Ollama ใช้ไม่ได้ตอนนี้ หรือ index ไม่มีเวกเตอร์)"

    scored.sort(key=lambda x: x[0], reverse=True)
    top = scored[:top_n]

    print(f"โหมดค้นหา: {mode}")
    if not top:
        print("ไม่พบท่อนที่เกี่ยวข้อง — ลองเปิดอ่าน docs\\index.md เพื่อเลือกไฟล์เอง")
        return
    for score, c in top:
        print(f"\n--- {c['file']} > {c['topic']} (score={score:.3f}) ---")
        print(c["text"][:800])


if __name__ == "__main__":
    main()
