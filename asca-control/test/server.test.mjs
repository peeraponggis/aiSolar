import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handle, kbList, kbRead, TOOLS, rest, restCall } from '../src/server.mjs';

test('tools/list มีครบ 10 เครื่องมือ', async () => {
	const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
	assert.equal(r.result.tools.length, 10);
	assert.deepEqual(r.result.tools.map((t) => t.name), TOOLS.map((t) => t.name));
});

test('initialize ส่งกติกาและชื่อเซิร์ฟเวอร์', async () => {
	const r = await handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
	assert.equal(r.result.serverInfo.name, 'asca-control');
	assert.match(r.result.instructions, /ห้ามแต่งตัวเลข/);
});

test('ping ตอบ {}', async () => {
	const r = await handle({ jsonrpc: '2.0', id: 3, method: 'ping' });
	assert.deepEqual(r.result, {});
});

test('notification ไม่ตอบ', async () => {
	assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), undefined);
});

test('method ไม่รู้จัก → error -32601', async () => {
	const r = await handle({ jsonrpc: '2.0', id: 4, method: 'nope' });
	assert.equal(r.error.code, -32601);
});

test('asca_help ตอบข้อความ', async () => {
	const r = await handle({ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'asca_help', arguments: {} } });
	assert.ok(r.result.content[0].text.includes('asca-control'));
});

test('asca_health ตอบสถานะที่อ่านได้ (เปิดหรือปิดก็ได้)', async () => {
	const r = await handle({ jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'asca_health', arguments: {} } });
	const data = JSON.parse(r.result.content[0].text);
	if (data.ok) {
		assert.ok(data.port);
	} else {
		assert.ok(typeof data.error === 'string' && data.error.length > 0);
	}
});

test('tool ไม่รู้จัก → error', async () => {
	const r = await handle({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'nope', arguments: {} } });
	const data = JSON.parse(r.result.content[0].text);
	assert.equal(data.ok, false);
});

test('knowledge: รายการหัวข้อ (ถ้ามีไฟล์)', () => {
	const list = kbList();
	if (list.length === 0) return;
	assert.ok(list[0].id);
	assert.ok(list[0].title);
});

test('knowledge: อ่านหัวข้อ (ถ้ามีไฟล์)', () => {
	const list = kbList();
	if (list.length === 0) return;
	const r = kbRead(list[0].id);
	assert.equal(r.ok, true);
	assert.ok(r.content.length > 0);
});

test('knowledge: หัวข้อไม่มี → error', () => {
	const r = kbRead('xxxxxxxx');
	assert.equal(r.ok, false);
});

test('tool annotations ถูกต้อง', () => {
	const readOnly = TOOLS.filter((t) => t.annotations?.readOnlyHint);
	assert.ok(readOnly.length >= 7);
	const sld = TOOLS.find((t) => t.name === 'asca_sld');
	assert.equal(sld.annotations?.readOnlyHint, undefined);
});

test('rest ค้นพอร์ตและส่ง HTTP จริง (ไม่พังไม่ว่า ASCA เปิดหรือปิด)', async () => {
	const r = await rest('GET', '/api/health');
	assert.ok(typeof r.ok === 'boolean');
	if (!r.ok) assert.ok(typeof r.error === 'string');
});
