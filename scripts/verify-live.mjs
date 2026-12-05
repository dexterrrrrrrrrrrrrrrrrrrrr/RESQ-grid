import assert from 'node:assert/strict';
const json = async (url, status = 200) => {
  const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
  assert.equal(response.status, status, url);
  return response.json();
};
assert.deepEqual(await json('http://127.0.0.1:4000/health'), {
  service: 'api',
  status: 'ok',
  phase: 0,
});
assert.deepEqual(await json('http://127.0.0.1:8000/health'), {
  service: 'intelligence',
  status: 'ok',
  phase: 0,
});
assert.deepEqual(await json('http://127.0.0.1:4000/ready'), {
  status: 'ready',
  checks: { database: true, intelligence: true },
});
assert.deepEqual(await json('http://127.0.0.1:5173/api/ready'), {
  status: 'ready',
  checks: { database: true, intelligence: true },
});
const web = await fetch('http://127.0.0.1:5173');
assert.equal(web.status, 200);
assert.match(await web.text(), /RESQ Grid/);
console.log(
  'PASS: frontend HTTP, Vite proxy, API health, database readiness and FastAPI health.',
);
