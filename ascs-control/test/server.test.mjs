import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agentArgs, handle, kbSearch, TOOLS } from '../src/server.mjs';

test('tools/list มีครบ 7 เครื่องมือ', async () => {
	const r = await handle({ jsonrpc: '2.0', id: 1, method: 'tools/list' });
	assert.deepEqual(r.result.tools.map((t) => t.name), TOOLS.map((t) => t.name));
	assert.equal(TOOLS.length, 7);
});

test('initialize ส่งกติกาไม่เดาไปด้วย', async () => {
	const r = await handle({ jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '2025-03-26' } });
	assert.equal(r.result.serverInfo.name, 'ascs-control');
	assert.match(r.result.instructions, /ascs_kb_search/);
});

test('notification ไม่ตอบ', async () => {
	assert.equal(await handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), undefined);
});

test('แปลงเครื่องมือเป็นคำสั่ง ascs_agent.py', () => {
	assert.deepEqual(agentArgs('ascs_command', { text: ' ส่งออกทั้งหมด ' }), ['say', '--text', 'ส่งออกทั้งหมด']);
	assert.deepEqual(agentArgs('ascs_card', { action: 'apply' }), ['apply']);
	assert.deepEqual(agentArgs('ascs_card', { action: 'x' }), ['dismiss']);
	assert.deepEqual(agentArgs('ascs_press', { button: 'ตกลง' }), ['press', '--text', 'ตกลง']);
	assert.deepEqual(agentArgs('ascs_job', { project: 'บ้าน', fix: true }), ['run', '--project', 'บ้าน', '--fix']);
	assert.equal(agentArgs('nope', {}), undefined);
});

test('ค้นคลังความรู้จริง (ถ้ามีไฟล์)', () => {
	const r = kbSearch('ส่งออกทั้งหมด');
	if (!r.ok) {return;}
	assert.ok(r.hits.length > 0);
	assert.ok(r.kbVersion);
});
