// Account deletion must erase the member's photo FILES, not just the rows that
// pointed at them: the privacy policy promises photos are erased, and a file
// left in storage is still reachable by its URL. Uploads live under
// uploads/u/<id>/ (routes/upload.js); the cover of a place the member created
// stays, because the place itself stays on the map for everyone.
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { setup, makeUser, db } = require('./helpers');
const { deleteUserCompletely } = require('../lib/deleteUser');

const UPLOAD_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'di-uploads-'));
const prevUploadDir = process.env.UPLOAD_DIR;

function put(key) {
  const full = path.join(UPLOAD_DIR, key);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, 'x');
  return full;
}
const exists = (full) => fs.existsSync(full);

before(async () => {
  process.env.UPLOAD_DIR = UPLOAD_DIR; // storage reads it at call time
  await setup();
});
after(() => {
  if (prevUploadDir === undefined) delete process.env.UPLOAD_DIR; else process.env.UPLOAD_DIR = prevUploadDir;
  fs.rmSync(UPLOAD_DIR, { recursive: true, force: true });
});

describe('photo files on account deletion', () => {
  test('erases the member\'s uploads, keeps shared place covers and everyone else\'s files', async () => {
    const victim = await makeUser();
    const bystander = await makeUser();

    const own1 = put(`uploads/u/${victim.id}/2026-12-01/post.jpg`);
    const own2 = put(`uploads/u/${victim.id}/2026-12-02/avatar.png`);
    const cover = put(`uploads/u/${victim.id}/2026-12-03/cover.jpg`);
    const theirs = put(`uploads/u/${bystander.id}/2026-12-01/post.jpg`);
    // Same leading digits, different member (e.g. user 1 vs user 10).
    const lookalike = put(`uploads/u/${victim.id}0/2026-12-01/post.jpg`);

    await db.run(
      'INSERT INTO places (name, city, country, cover_url, created_by) VALUES (?, ?, ?, ?, ?)',
      ['Shared Place', 'Lisbon', 'PT', `https://www.drinkedinn.com/uploads/u/${victim.id}/2026-12-03/cover.jpg`, victim.id]
    );

    const res = await deleteUserCompletely(victim.id);

    assert.equal(res.ok, true);
    assert.equal(res.filesDeleted, 2, 'exactly the two files that only this member owned');
    assert.equal(exists(own1), false, 'post photo erased');
    assert.equal(exists(own2), false, 'avatar erased');
    assert.equal(exists(cover), true, 'cover of a place that stays on the map is kept');
    assert.equal(exists(theirs), true, "another member's upload is untouched");
    assert.equal(exists(lookalike), true, 'a folder that merely starts with the same digits is untouched');

    const place = await db.get("SELECT created_by FROM places WHERE name = 'Shared Place'");
    assert.equal(place.created_by, null, 'the place itself survives, orphaned');
  });

  test('a member with no uploads deletes cleanly', async () => {
    const quiet = await makeUser();
    const res = await deleteUserCompletely(quiet.id);
    assert.deepEqual(res, { ok: true, filesDeleted: 0 });
  });
});
