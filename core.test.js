'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { normalizeExport, createHandoff, verifySources, sha256 } = require('./core.js');
require('./demo.js');

const demo = globalThis.NEXTPAGE_DEMO;
const archive = normalizeExport(demo);
const conversation = archive.conversations[0];
const ref = { conversationId: conversation.id, messageId: 'garden-user-confirmed' };
const entry = { category: 'decision', note: '首版采用离线导览', refs: [ref] };
const pack = (e = entry) => createHandoff(archive, [e], '植物园');
const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8').replace(/\r\n/g, '\n');

test('standalone file matches the modular app', () => {
  let html = read('index.html').replace('<link rel="stylesheet" href="styles.css">', () => '<style>\n' + read('styles.css') + '</style>');
  for (const file of ['core.js', 'demo.js', 'app.js']) {
    html = html.replace('<script src="' + file + '"></script>', () => '<script>\n' + read(file) + '</script>');
  }
  assert.equal(html, read('nextpage.html'));
});
test('accepts single and wrapped exports', () => {
  assert.deepEqual(normalizeExport(demo[0]), archive);
  assert.deepEqual(normalizeExport({ conversations: demo }), archive);
});
test('preserves alternate branches', () => {
  const byId = id => conversation.messages.find(m => m.id === id);
  assert.equal(byId('garden-assistant-alternative').onCurrentBranch, false);
  assert.equal(byId(ref.messageId).onCurrentBranch, true);
});
test('retains attachment references', () => {
  assert.equal(conversation.messages.find(m => m.id === 'garden-user-map').attachments.length, 1);
});
test('rejects invalid conversations', () => assert.throws(() => normalizeExport([{}])));
test('rejects duplicate conversation IDs', () => assert.throws(() => normalizeExport([...demo, ...demo])));
test('rejects cyclic parents', () => {
  const input = structuredClone(demo);
  input[0].mapping['garden-root'].parent = ref.messageId;
  assert.throws(() => normalizeExport(input));
});
test('requires evidence', async () => assert.rejects(pack({ ...entry, refs: [] })));
test('rejects unknown message IDs', async () => {
  await assert.rejects(pack({ ...entry, refs: [{ ...ref, messageId: 'unknown' }] }));
});
test('deduplicates selected quotes and omits unselected text', async () => {
  const { markdown, sources } = await pack({ ...entry, refs: [ref, ref] });
  assert.equal(sources.entries[0].refs.length, 1);
  assert.ok(markdown.includes('第一版做离线文字导览'));
  assert.ok(!markdown.includes('另一种备选方案'));
});
test('SHA-256 known value', async () => {
  assert.equal(await sha256('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
});
test('matches the source after a JSON round trip', async () => {
  const sources = JSON.parse(JSON.stringify((await pack()).sources));
  assert.deepEqual((await verifySources(sources, archive)).counts, { matched: 1, changed: 0, missing: 0 });
});
test('flags altered source index text', async () => {
  const { sources } = await pack();
  sources.entries[0].refs[0].text += '!';
  assert.equal((await verifySources(sources, archive)).counts.changed, 1);
});
test('flags changed speaker in a new export', async () => {
  const input = structuredClone(demo);
  input[0].mapping[ref.messageId].message.author.role = 'assistant';
  assert.equal((await verifySources((await pack()).sources, normalizeExport(input))).counts.changed, 1);
});
test('distinguishes missing from changed', async () => {
  const result = await verifySources((await pack()).sources, normalizeExport([]));
  assert.deepEqual(result.counts, { matched: 0, changed: 0, missing: 1 });
});
