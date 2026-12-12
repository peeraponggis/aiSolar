/**
 * kb.ts — @bridge reads the ASC Studio knowledge base before answering (v0.0.16 · ลุงพี 9 Dec 2026: "ต้องอ่านคลังความรู้ด้วย ไม่ใช่เดา").
 *   Same file and the same lexical search as the program's own assistant (design-auto src/ai/kb.ts + kbSynonyms.ts):
 *   synonym normalisation → Intl.Segmenter word split (Thai/Lao/English) → BM25 with title ×3 · "ถาม:" ×2 · tags ×2 · body ×1.
 *   No vscode import here so it stays unit-testable.
 */

export interface KbChunk { id: string; src: 'kb' | 'manual'; file: string; topic: string; title: string; text: string; tags: string[]; actions?: string[]; version?: string }
export interface KbData { version: string; built?: string; chunks: KbChunk[] }
export interface KbHit { chunk: KbChunk; score: number; coverage: number }

/* ---- copied from design-auto src/ai/kbSynonyms.ts (keep in step) ---- */
const RULES: [RegExp, string][] = [
	[/แดชบอร์ด|แดชบอร์ท|แดชบอด/g, 'dashboard'], [/อินเวอร์เตอร์|อินเวอเตอร์|อินเวิร์ทเตอร์|ອິນເວີເຕີ/g, 'inverter'], [/สกายไลต์|สกายไลท์/g, 'skylight'],
	[/แบตเตอรี่|แบตเตอรี|แบต(?!เตอ)|ແບັດເຕີຣີ|ແບັດ/g, 'battery'], [/ออปติไมเซอร์|ออพติไมเซอร์/g, 'optimizer'], [/ดาต้าชีท|ดาต้าชีต/g, 'datasheet'],
	[/ไฮบริด|ไฮบริจ/g, 'hybrid'], [/ออนกริด/g, 'ongrid'], [/ออฟกริด/g, 'offgrid'], [/\bon-?grid\b|\bgrid[ -]?tie\b/gi, 'ongrid'], [/\boff-?grid\b/gi, 'offgrid'],
	[/โหลดดาต้า|\bload ?data\b/gi, 'loaddata'], [/คอมพลีท|\bcompleted\b/gi, 'completed'], [/โนดเจเอส|\bnode\.?js\b/gi, 'nodejs'],
	[/เบรกเกอร์|เบรคเกอร์|\bbreakers?\b/gi, 'breaker'], [/ไมโครอินเวอร์เตอร์/g, 'microinverter'],
	[/สามมิติ|3 ?มิติ|\b3-?d\b|ສາມມິຕິ/gi, '3d'], [/สองมิติ|2 ?มิติ|\b2-?d\b/gi, '2d'],
	[/ก๊อปปี้|ก็อปปี้|ก๊อป|\bcopy\b|ສຳເນົາ/gi, ' คัดลอก '], [/เพสต์|\bpaste\b/gi, ' วาง '],
	[/หม้อแปลงไฟฟ้า|\btransformers?\b|ໝໍ້ແປງ/gi, ' หม้อแปลง '], [/\bparallel\b|ຂະໜານ/gi, ' ขนาน '],
	[/\broofs?\b|ຫຼັງຄາ/gi, ' หลังคา '], [/ความชัน|\bpitch\b|\bslope\b|\btilt\b|ຄວາມຊັນ/gi, ' ความลาด '],
	[/\bexport\b|ສົ່ງອອກ/gi, ' ส่งออก '], [/\bimport\b|ນຳເຂົ້າ/gi, ' นำเข้า '], [/แผงโซลาร์เซลล์|แผงโซลาร์|แผงเซลล์|\bpanels?\b|ແຜງ/gi, ' แผง '],
	[/\breports?\b|ລາຍງານ/gi, ' รายงาน '], [/สายไฟฟ้า|สายไฟ|\bcables?\b|\bwires?\b|ສາຍໄຟ/gi, ' สาย '], [/\bstrings?\b/gi, ' สตริง '],
	[/\bpayback\b/gi, ' คืนทุน '], [/\bpassword\b|ລະຫັດຜ່ານ/gi, ' รหัสผ่าน '], [/\blabels?\b|ປ້າຍ/gi, ' ป้าย '],
	[/เขตที่ดิน|\bboundary\b|\bproperty line\b/gi, ' แนวเขต '], [/\bassistant\b|ຜູ້ຊ່ວຍ/gi, ' ผู้ช่วย '], [/\bsettings?\b|ຕັ້ງຄ່າ/gi, ' ตั้งค่า '],
	[/\bopen\b|ເປີດ/gi, ' เปิด '], [/\bsav(e|ed|ing)\b|ບັນທຶກ/gi, ' บันทึก '], [/\bprojects?\b|ໂຄງການ/gi, ' งาน '],
	[/สถานีชาร์จ(รถ(ยนต์)?ไฟฟ้า)?|\bcharging stations?\b|\bev ?chargers?\b/gi, ' evstation '], [/\bfiles?\b|ໄຟລ໌/gi, ' ไฟล์ '], [/\bbuildings?\b|ອາຄານ/gi, ' อาคาร '],
	[/\bwalkways?\b/gi, ' ทางเดิน '], [/\bshad(e|ow|ing)\b/gi, ' เงา '], [/\bgrounding\b|\bearthing\b/gi, ' กราวด์ '], [/\bmeters?\b(?! ?\d)/gi, ' มิเตอร์ '],
];
export function normalizeKb(s: string): string {
	let t = s.toLowerCase();
	for (const [re, to] of RULES) {t = t.replace(re, ` ${to.trim()} `);}
	return t;
}

/* ---- copied from design-auto src/ai/kb.ts (lexical part) ---- */
const STOP = new Set(['ทำ', 'ยังไง', 'ไง', 'อย่างไร', 'ได้', 'ไหม', 'มั้ย', 'หรือ', 'ไม่', 'ที่', 'ให้', 'การ', 'และ', 'ของ', 'ใน', 'จะ', 'ต้อง', 'มี', 'เป็น', 'แล้ว', 'อะไร', 'ครับ', 'ค่ะ', 'คะ', 'นะ', 'จ้า', 'บ้าง', 'ด้วย', 'กับ', 'ก็', 'นี้', 'นั้น', 'ไป', 'มา', 'ว่า', 'แบบ', 'ตรง', 'ไหน', 'ยัง', 'อยู่',
	'ເຮັດ', 'ແນວໃດ', 'ໄດ້', 'ບໍ', 'ແລະ', 'ຂອງ', 'ໃນ', 'ຈະ', 'ຕ້ອງ', 'ມີ', 'ເປັນ', 'ແລ້ວ', 'ຫຍັງ', 'ຢູ່', 'ໃສ',
	'how', 'do', 'i', 'the', 'a', 'an', 'to', 'is', 'can', 'what', 'where', 'my', 'in', 'of', 'and', 'or', 'for', 'it', 'this', 'with', 'on', 'does', 'should', 'change', 'set',
	// @bridge-only: the program name itself says nothing about which topic is asked
	'asc', 'ascs', 'studio', 'โปรแกรม', 'bridge']);

let seg: Intl.Segmenter | undefined;
export function kbTokens(s: string): string[] {
	seg ??= new Intl.Segmenter('th', { granularity: 'word' });
	const out: string[] = [];
	for (const p of seg.segment(normalizeKb(s).replace(/[_./\\-]+/g, ' '))) {
		if (!p.isWordLike) {continue;}
		const w = p.segment.trim();
		if (w && !STOP.has(w)) {out.push(w);}
	}
	return out;
}
const askLine = (c: KbChunk): string => c.text.match(/^\s*(ถาม|ຖາມ|Q)\s*:(.*)$/m)?.[2] ?? '';
const K1 = 1.2, B = 0.75;

export class KbIndex {
	readonly version: string;
	private docs: { chunk: KbChunk; tf: Map<string, number>; len: number }[];
	private df = new Map<string, number>();
	private avg: number;

	constructor(kb: KbData) {
		this.version = kb.version;
		const rep = (a: string[], n: number) => Array.from({ length: n }, () => a).flat();
		this.docs = kb.chunks.map((chunk) => {
			const toks = [...rep(kbTokens(chunk.title), 3), ...rep(kbTokens(askLine(chunk)), 2), ...rep(kbTokens([chunk.topic, ...(chunk.tags ?? [])].join(' ')), 2), ...kbTokens(chunk.text)];
			const tf = new Map<string, number>();
			for (const w of toks) {tf.set(w, (tf.get(w) ?? 0) + 1);}
			for (const w of tf.keys()) {this.df.set(w, (this.df.get(w) ?? 0) + 1);}
			return { chunk, tf, len: toks.length };
		});
		this.avg = this.docs.reduce((a, d) => a + d.len, 0) / Math.max(1, this.docs.length);
	}

	get size(): number { return this.docs.length; }
	private idf(w: string): number { const n = this.df.get(w) ?? 0; return Math.log(1 + (this.docs.length - n + 0.5) / (n + 0.5)); }

	search(q: string, k = 4): KbHit[] {
		const qt = [...new Set(kbTokens(q))];
		if (!qt.length) {return [];}
		const total = qt.reduce((a, w) => a + this.idf(w), 0) || 1;
		return this.docs.map((d) => {
			let score = 0, wh = 0;
			for (const w of qt) {
				const f = d.tf.get(w);
				if (!f) {continue;}
				const idf = this.idf(w);
				wh += idf;
				score += idf * ((f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.len) / this.avg)));
			}
			return { chunk: d.chunk, score, coverage: wh / total };
		}).filter((h) => h.score > 0).sort((a, b) => b.score - a.score).slice(0, k);
	}
}

/** Same bar as the program: weighted query words ≥ 60 % found and BM25 ≥ 4. */
export const confident = (hits: KbHit[]): boolean => !!hits[0] && hits[0].coverage >= 0.6 && hits[0].score >= 4;
/** Hits worth handing to the model next to the top one. */
export const usableHits = (hits: KbHit[]): KbHit[] => hits.filter((h, i) => i === 0 || (h.coverage >= 0.4 && h.score >= 0.5 * hits[0].score));

/** Answer text of a chunk without its "ถาม:" line (what the program shows in no-AI mode). */
export function chunkAnswer(c: KbChunk): string {
	if (c.src !== 'kb') {return c.text.slice(0, 700);}
	return c.text.split(/\r?\n/).filter((l) => !/^\s*(ถาม|ຖາມ|Q)\s*:/i.test(l)).join('\n').trim();
}

/** The question is about ASC Studio itself (buttons, menus, fields, rules, warnings) → must come from the KB, never a guess. */
const PROGRAM_Q = /(asc\s*studio|ascs|\basc\b|design\s*auto|โปรแกรม|ปุ่ม|เมนู|หน้าต่าง|แท็บ|ช่อง(?:กรอก)?|แผงด้านขวา|ผลตรวจ|คำเตือน|แบบก่อสร้าง|รายงาน|ส่งออก|นำเข้า|ผู้ช่วย\s*(?:ai|piBot)|piBot|EIT\d|วสท\.?)/i;
/** Coding work in VS Code ("แก้ปุ่มใน app.ts") is not a how-to-use question even when it names a button. */
const CODE_Q = /(\.(?:ts|js|py|json|css|html|md|ps1|bat)\b|โค้ด|\bcode\b|function|ฟังก์ชัน|บั๊ก|\bbug\b|commit|git\b|npm\b|typescript|python)/i;
export function isProgramQuestion(prompt: string, hits: KbHit[]): boolean {
	if (CODE_Q.test(prompt)) {return false;}
	return PROGRAM_Q.test(prompt) || (!!hits[0] && hits[0].coverage >= 0.5 && hits[0].score >= 3);
}

/** Model message: the KB chunks + the answer rules (ASC Studio CLAUDE.md §7). */
export function kbContextMessage(hits: KbHit[], kbVersion: string): string {
	const parts = hits.map((h, i) => `[${i + 1}] หัวข้อ: ${h.chunk.topic} › ${h.chunk.title}\n${h.chunk.text}`);
	return [
		`คลังความรู้ของโปรแกรม ASC Studio (รุ่นคลัง ${kbVersion}) — ท่อนที่ค้นได้ตรงคำถามที่สุด:`,
		'',
		...parts,
		'',
		'กติกาการตอบ:',
		'1. เรื่องโปรแกรม (ปุ่ม เมนู ช่องกรอก ขั้นตอน กติกาตรวจแบบ) ตอบจากท่อนข้างบนเท่านั้น ใช้ชื่อปุ่ม/เมนูตามตัวอักษรในท่อน ห้ามแต่งขั้นตอนหรือชื่อเมนูที่ไม่มีในท่อน',
		'2. ท่อนข้างบนไม่ตอบคำถามนั้นตรง ๆ → ขึ้นต้นว่า "ไม่มีในคลังความรู้ของ ASC Studio" แล้วตอบจากความรู้ทั่วไปได้ โดยบอกชัดว่าไม่ได้มาจากคู่มือ ห้ามยืนยันชื่อปุ่ม/เมนูที่ไม่มีในท่อนราวกับแน่ใจ (ใช้คำว่า "อาจ" และแนะนำให้ตรวจในโปรแกรม)',
		'3. ตัวเลขในงานจริง (kWp จำนวนแผง ผลตรวจ) ห้ามแต่ง — บอกให้สั่ง @bridge "ตรวจแบบ" เพื่อดึงค่าจริงจากโปรแกรม',
		'4. ความรู้ทั่วไป (ไฟฟ้า โซลาร์เซลล์ มาตรฐาน) อธิบายเพิ่มได้ แต่ต้องแยกให้เห็นว่าเป็นความรู้ทั่วไป',
		'5. ตอบเป็นภาษาไทย กระชับ ใส่เลขอ้างอิงท่อน เช่น [1] ท้ายประโยคที่มาจากท่อนนั้น',
	].join('\n');
}

/** Footer label from what was really used (CLAUDE.md §7.5) — never from the model. */
/** Chunk numbers [n] the answer really cites (only numbers that were handed to the model). */
export function citedHits(answer: string, hits: KbHit[]): KbHit[] {
	const nums = new Set([...answer.matchAll(/\[(\d{1,2})\]/g)].map((m) => Number(m[1])));
	return hits.filter((_, i) => nums.has(i + 1));
}

/**
 * Footer label from what was really used (CLAUDE.md §7.5) — never the model's own claim:
 *   📚 only for KB chunks the answer cites · 🌐 when the answer cites none (general knowledge, or the model ignored the KB).
 */
export function sourceLabel(answer: string, hits: KbHit[], kbVersion?: string): string {
	const cited = citedHits(answer, hits);
	if (cited.length) {
		const titles = cited.map((h) => `[${hits.indexOf(h) + 1}] ${h.chunk.title} (${h.chunk.file})`).join(' · ');
		return `📚 คลังความรู้ ASC Studio${kbVersion ? ` ${kbVersion}` : ''} — ${titles}`;
	}
	return hits.length
		? '🌐 ความรู้ทั่วไปของ AI (ตรวจสอบก่อนใช้) — คำตอบไม่ได้อ้างท่อนในคลังความรู้'
		: '🌐 ความรู้ทั่วไปของ AI (ตรวจสอบก่อนใช้) — ไม่พบท่อนที่ตรงในคลังความรู้';
}

/** No model (or every model failed): show the KB answer itself. */
export function kbDirectAnswer(hits: KbHit[]): string {
	const top = hits[0].chunk;
	const out = [`**${top.title}**`, '', chunkAnswer(top)];
	const more = hits.slice(1).map((h) => `- ${h.chunk.title}`);
	if (more.length) {out.push('', 'หัวข้อใกล้เคียง:', ...more);}
	return out.join('\n');
}

/**
 * Program question the KB does not cover (v0.0.17 · ลุงพี 10 Dec 2026 "รวมข้อยกเว้น"):
 *   say so first, then the model answers from general knowledge — clearly not from the manual (🌐).
 */
export function kbNotFound(hits: KbHit[]): string {
	const near = hits.slice(0, 3).map((h) => `- ${h.chunk.topic} › ${h.chunk.title}`);
	return ['ไม่มีเรื่องนี้ในคลังความรู้ของ ASC Studio — คำตอบด้านล่างมาจากความรู้ทั่วไปของ AI **ไม่ได้มาจากคู่มือ** ตรวจสอบกับโปรแกรมก่อนใช้',
		...(near.length ? ['', 'หัวข้อในคลังที่ใกล้เคียงที่สุด:', ...near] : []), '', '---', ''].join('\n');
}

/** Model message for a program question the KB does not cover: answer, but never as if from the manual. */
export function kbMissMessage(hits: KbHit[]): string {
	const near = hits.slice(0, 3).map((h) => `- ${h.chunk.topic} › ${h.chunk.title}`);
	return [
		'คำถามนี้เกี่ยวกับโปรแกรม ASC Studio แต่ค้นคลังความรู้ของโปรแกรมแล้วไม่พบเรื่องนี้ (ผู้ใช้เห็นข้อความแจ้งแล้ว ไม่ต้องบอกซ้ำ)',
		...(near.length ? ['หัวข้อในคลังที่ใกล้เคียง (ไม่ได้ตอบคำถามนี้ตรง ๆ):', ...near] : []),
		'',
		'กติกาการตอบ:',
		'1. ตอบจากความรู้ทั่วไปได้ (ไฟฟ้า โซลาร์เซลล์ มาตรฐาน วิธีทำงานทั่วไปของโปรแกรมออกแบบ)',
		'2. ห้ามยืนยันชื่อปุ่ม เมนู ช่องกรอก หรือขั้นตอนใน ASC Studio ราวกับแน่ใจ — ถ้าจำเป็นให้ใช้คำว่า "อาจ" และบอกให้ตรวจในโปรแกรมหรือถาม piBot',
		'3. ตัวเลขในงานจริงห้ามแต่ง — บอกให้สั่ง @bridge "ตรวจแบบ" เพื่อดึงค่าจริง',
		'4. ห้ามใส่เลขอ้างอิง [n] เพราะไม่มีท่อนคลังที่ตอบเรื่องนี้ · ตอบภาษาไทย กระชับ',
	].join('\n');
}

/** Footer for a KB miss: always 🌐, and says it is not from the manual. */
export function kbMissLabel(kbVersion?: string): string {
	return `🌐 ความรู้ทั่วไปของ AI (ตรวจสอบก่อนใช้) — ไม่ได้มาจากคู่มือ: ค้นคลังความรู้ ASC Studio${kbVersion ? ` ${kbVersion}` : ''} แล้วไม่พบเรื่องนี้`;
}