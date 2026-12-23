# ตัวอย่างการใช้ MCP จริง (client จำลองผ่าน stdio) บน pi-system

คำสั่งที่ส่ง = JSON-RPC `tools/call` ตามที่ผู้ช่วย AI จะเรียก; ผลคือ text ที่ผู้ช่วยได้รับ (ไม่ได้เปิดไฟล์เต็ม)

## "ถ้าแก้ pickWonQuote จะกระทบอะไร" ขั้น 1: หา symbol

`lunggraph_explore` `{"query":"pickWonQuote","limit":2,"maxLines":40}` — 32 ms · 787 ตัวอักษร · 21 บรรทัด · isError=false

~~~~text
# explore "pickWonQuote" — พบ 1 symbol

## 1. pi_crm_erp/web/js/crm.js:741-746  function pickWonQuote  [match: exact]
```
  741| export function pickWonQuote(quotes = []) {
  742|   const wons = quotes.filter((q) => q.status === 'won');
  743|   if (wons.length === 1) return wons[0].project_id;
  744|   if (wons.length === 0 && quotes.length === 1) return quotes[0].project_id;
  745|   return null;
  746| }
```
callers (11):
  pi-control/src/server.mjs:335  hMoveOpportunity
  pi_crm_erp/test/crm.test.mjs:613  <module>
  pi_crm_erp/test/crm.test.mjs:614  <module>
  pi_crm_erp/test/crm.test.mjs:615  <module>
  pi_crm_erp/test/crm.test.mjs:617  <module>
  … อีก 6 รายการ (เพิ่ม --limit)
callees (0):
  -
impact: ผู้เรียกตรง 11 · ทางอ้อม(≤3) 11 symbol · 7 ไฟล์ · test ที่เกี่ยวข้อง 6
~~~~

## ขั้น 2: ดูผลกระทบ

`lunggraph_impact` `{"target":"pi_crm_erp/web/js/crm.js:pickWonQuote","depth":2,"limit":12}` — 16 ms · 824 ตัวอักษร · 18 บรรทัด · isError=false

~~~~text
impact ของ pi_crm_erp/web/js/crm.js:pickWonQuote (depth ≤ 2): symbol 8 · module-level 1 · 7 ไฟล์ · test ที่เกี่ยวข้อง 6
  d1  pi-control/src/server.mjs:322  hMoveOpportunity
  d1  pi_crm_erp/web/js/app.js:1020  doMove
  d1  pi_crm_erp/web/js/assistant-write.js:79  makeWriteHandlers
  d1  pi_crm_erp/web/js/crm.js:613  moveStage
  d2  pi-control/src/server.mjs:601  callTool
  d2  pi_crm_erp/test/assistant-write.test.mjs:61  setup
  d2  pi_crm_erp/web/js/app.js:993  wireDragDrop
  d2  pi_crm_erp/web/js/assistant-ui.js:44  mountAssistant
เรียกจากระดับ module:
  d1  pi_crm_erp/test/crm.test.mjs
test (ผ่าน import):
  pi_crm_erp/test/assistant.test.mjs
  pi_crm_erp/test/crm.test.mjs
  pi-control/test/server.test.mjs
  pi_crm_erp/test/assistant-write.test.mjs
  pi_crm_erp/test/kb.test.mjs
  pi_crm_erp/test/match.test.mjs
~~~~

## ขั้น 3: test ที่ต้องรันหลังแก้ crm.js

`lunggraph_affected` `{"files":["pi_crm_erp/web/js/crm.js"]}` — 13 ms · 195 ตัวอักษร · 6 บรรทัด · isError=false

~~~~text
pi_crm_erp/test/assistant.test.mjs
pi_crm_erp/test/crm.test.mjs
pi-control/test/server.test.mjs
pi_crm_erp/test/assistant-write.test.mjs
pi_crm_erp/test/kb.test.mjs
pi_crm_erp/test/match.test.mjs
~~~~

## ขั้น 4: ดู source เฉพาะส่วนที่ต้องแก้

`lunggraph_node` `{"target":"pi_crm_erp/web/js/crm.js:pickWonQuote","maxLines":30,"limit":5}` — 14 ms · 648 ตัวอักษร · 18 บรรทัด · isError=false

~~~~text
# pi_crm_erp/web/js/crm.js:741-746  function pickWonQuote
```
  741| export function pickWonQuote(quotes = []) {
  742|   const wons = quotes.filter((q) => q.status === 'won');
  743|   if (wons.length === 1) return wons[0].project_id;
  744|   if (wons.length === 0 && quotes.length === 1) return quotes[0].project_id;
  745|   return null;
  746| }
```
callers (11):
  pi-control/src/server.mjs:335  hMoveOpportunity
  pi_crm_erp/test/crm.test.mjs:613  <module>
  pi_crm_erp/test/crm.test.mjs:614  <module>
  pi_crm_erp/test/crm.test.mjs:615  <module>
  pi_crm_erp/test/crm.test.mjs:617  <module>
  … อีก 6 รายการ (เพิ่ม --limit)
callees (0):
  -
~~~~
