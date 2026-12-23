// เรียก Python extractor (ast stdlib) แบบ batch ครั้งเดียวต่อรอบ sync
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const SCRIPT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'py', 'extract_py.py');

/** @param {{rel:string, abs:string}[]} files  @returns {Record<string, object>} */
export function extractPyBatch(files) {
  if (!files.length) return {};
  const input = JSON.stringify(files.map((f) => ({ path: f.rel, abs: f.abs })));
  // LUNGGRAPH_PY = บังคับคำสั่ง Python (ใช้ใน test จำลอง "ไม่มี Python"; ถ้าคำสั่งนั้นไม่มีจริงจะไม่ลองตัวอื่น)
  const candidates = process.env.LUNGGRAPH_PY ? [process.env.LUNGGRAPH_PY]
    : process.platform === 'win32' ? ['py', 'python', 'python3'] : ['python3', 'python'];
  let lastErr = null;
  for (const cmd of candidates) {
    const r = spawnSync(cmd, ['-I', SCRIPT], { input, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, windowsHide: true });
    if (r.error) { lastErr = r.error; continue; }
    if (r.status !== 0) { lastErr = new Error(r.stderr || `exit ${r.status}`); continue; }
    return JSON.parse(r.stdout);
  }
  const e = new Error(`เรียก Python extractor ไม่สำเร็จ (${lastErr?.message ?? 'ไม่พบ py/python'}) — ข้ามไฟล์ .py`);
  e.pyUnavailable = true;
  throw e;
}
