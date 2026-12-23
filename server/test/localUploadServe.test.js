// A photo stored by the local-disk fallback must load from the URL put()
// returns. The writer (lib/storage.js) and the static mount (index.js)
// disagreed about the layout, so every locally uploaded photo - story, post,
// avatar - came back 404 while the API reported success.
//
// This mounts the directories the same way index.js does and fetches the URL
// over real HTTP: the check is that the file is reachable, not that it exists.

const { test, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const express = require('express');

const UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'di-serve-'));
const prev = process.env.UPLOAD_DIR;
process.env.UPLOAD_DIR = UPLOAD_DIR; // storage reads it at call time

const storage = require('../lib/storage');

let server;
let origin;

before(async () => {
  const app = express();
  for (const dir of storage.localStaticDirs()) app.use('/uploads', express.static(dir));
  await new Promise((resolve) => { server = app.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(() => {
  server?.close();
  if (prev === undefined) delete process.env.UPLOAD_DIR; else process.env.UPLOAD_DIR = prev;
  fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
});

const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5]);

async function fetchSaved(saved) {
  assert.equal(saved.backend, 'local', 'this test is about the local fallback');
  const res = await fetch(`${origin}${saved.url}`);
  return { status: res.status, body: Buffer.from(await res.arrayBuffer()) };
}

test('an upload under the route\'s uploads/u/<id> prefix is served at its URL', async () => {
  // The prefix routes/upload.js passes.
  const saved = await storage.put(bytes, { prefix: 'uploads/u/7', ext: '.jpg', contentType: 'image/jpeg' });
  const { status, body } = await fetchSaved(saved);
  assert.equal(status, 200, `${saved.url} was not served`);
  assert.deepEqual(body, bytes);
});

test('a key stored without the uploads/ prefix is still served', async () => {
  const saved = await storage.put(bytes, { prefix: 'misc', ext: '.jpg', contentType: 'image/jpeg' });
  const { status, body } = await fetchSaved(saved);
  assert.equal(status, 200, `${saved.url} was not served`);
  assert.deepEqual(body, bytes);
});
