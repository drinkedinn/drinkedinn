// server/test/contentFilterFields.test.js
//
// The pre-publish filter now runs on groups, events, messages, ratings, places,
// profiles, poll options and story captions, not only posts. Two additions
// make that read right and screen right:
//   - a `noun` option, so a refused DM says "That message…", not "That post…";
//   - screenFields(), which screens each field of a submission on its own.

const { test, describe } = require('node:test');
const assert = require('node:assert');

const { screenContent, screenFields, MAX_LEN } = require('../lib/contentFilter');

describe('screenContent noun option', () => {
  test('the default wording is exactly what posts have always returned', () => {
    assert.equal(screenContent('kys').reason, 'That post breaks our community guidelines. Please rephrase it.');
    assert.equal(screenContent('x'.repeat(MAX_LEN + 1)).reason, 'That post is too long.');
    assert.equal(
      screenContent('beer bong').reason,
      "We don't allow posts that encourage dangerous or unsafe behaviour. Read our community guidelines for what that covers."
    );
  });

  test('a noun changes the wording and nothing else', () => {
    const r = screenContent('kys', { noun: 'message' });
    assert.equal(r.allowed, false);
    assert.equal(r.reason, 'That message breaks our community guidelines. Please rephrase it.');
    assert.deepEqual(r.flags, ['hate-or-abuse']);
    assert.match(screenContent('beer bong', { noun: 'event' }).reason, /^We don't allow events that/);
  });

  test('an unknown noun falls back to the post wording rather than printing it', () => {
    assert.equal(screenContent('kys', { noun: '<b>x</b>' }).reason, 'That post breaks our community guidelines. Please rephrase it.');
  });
});

describe('screenFields', () => {
  test('skips missing and blank fields and allows clean ones', () => {
    assert.deepEqual(screenFields([undefined, null, '', '   ', 'Gin night']), { allowed: true, reason: null, flags: [] });
    assert.deepEqual(screenFields([]), { allowed: true, reason: null, flags: [] });
  });

  test('returns the first refusal', () => {
    const r = screenFields(['fine', 'kys', 'beer bong'], { noun: 'group' });
    assert.equal(r.allowed, false);
    assert.equal(r.reason, 'That group breaks our community guidelines. Please rephrase it.');
  });

  test('collects soft flags from every field without repeats', () => {
    const r = screenFields(['see https://a.example', 'and www.b.example']);
    assert.equal(r.allowed, true);
    assert.deepEqual(r.flags, ['contains a link']);
  });

  test('does not match a pattern across two fields', () => {
    assert.equal(screenContent('Quiz and a drink Ocean Drive').allowed, false, 'premise: joined, it is refused');
    assert.equal(screenFields(['Quiz and a drink', 'Ocean Drive']).allowed, true);
  });

  test('still refuses a single field that is too long', () => {
    const r = screenFields(['ok', 'x'.repeat(MAX_LEN + 1)], { noun: 'profile' });
    assert.equal(r.allowed, false);
    assert.equal(r.reason, 'That profile is too long.');
  });
});
