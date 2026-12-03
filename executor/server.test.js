'use strict';

const assert = require('node:assert/strict');
const { once } = require('node:events');
const { test } = require('node:test');
const { gzipSync } = require('node:zlib');
const { createApp } = require('./server');

const token = 'test-executor-token'.repeat(3);
const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };
const payload = { language: 'python', code: 'print(1)' };

async function serve(t, options) {
  const service = createApp({ token, ...options }).listen(0, '127.0.0.1');
  await once(service, 'listening');
  t.after(() => service.close());
  return `http://127.0.0.1:${service.address().port}`;
}

test('parse authorization comes first and compressed requests are rejected', async t => {
  const origin = await serve(t, {});
  const body = gzipSync(JSON.stringify(payload));
  const compressed = { 'Content-Type': 'application/json', 'Content-Encoding': 'gzip' };
  assert.equal((await fetch(origin + '/execute', { method: 'POST', headers: compressed, body })).status, 401);
  assert.equal((await fetch(origin + '/execute', {
    method: 'POST', headers: { ...compressed, Authorization: headers.Authorization }, body,
  })).status, 415);
});

test('execution fails closed without isolation', async t => {
  const origin = await serve(t, {
    checkSandbox: async () => false,
    runCase: async () => assert.fail('runner was called without isolation'),
  });
  const response = await fetch(origin + '/execute', { method: 'POST', headers, body: JSON.stringify(payload) });
  assert.equal(response.status, 503);
});

test('parallel Run and Submit share the same two execution slots', async t => {
  let admitted = 0;
  let signalAdmitted;
  let release;
  const bothAdmitted = new Promise(resolve => { signalAdmitted = resolve; });
  const complete = new Promise(resolve => { release = resolve; });
  const origin = await serve(t, {
    checkSandbox: async () => true,
    runCase: async () => {
      if (++admitted === 2) signalAdmitted();
      await complete;
      return { success: true, output: '1' };
    },
  });
  const send = (path, data) => fetch(origin + path, { method: 'POST', headers, body: JSON.stringify(data) });
  const first = send('/execute', payload);
  const second = send('/validate', { ...payload, testCases: [{ input: '', expectedOutput: '1' }] });
  await bothAdmitted;
  try {
    const rejected = await send('/execute', payload);
    assert.equal(rejected.status, 429);
    assert.equal(admitted, 2);
  } finally {
    release();
  }
  assert.equal((await first).status, 200);
  assert.equal((await (await second).json()).allPassed, true);
});
