import { test } from 'node:test';
import assert from 'node:assert/strict';
import { domainFromUrl, LOCAL_FILES } from '../lib/domain.js';

test('strips www. and m. but keeps meaningful subdomains', () => {
  assert.equal(domainFromUrl('https://www.youtube.com/watch?v=1'), 'youtube.com');
  assert.equal(domainFromUrl('https://m.facebook.com/'), 'facebook.com');
  assert.equal(domainFromUrl('https://www2.example.org/x'), 'example.org');
  assert.equal(domainFromUrl('https://mail.google.com/mail/u/0'), 'mail.google.com');
  assert.equal(domainFromUrl('https://WWW.GitHub.com'), 'github.com');
});

test('does not strip when only a TLD would be left', () => {
  assert.equal(domainFromUrl('https://m.co/'), 'm.co');
});

test('ignores browser-internal pages', () => {
  for (const url of ['chrome://settings', 'chrome://newtab/', 'about:blank', 'chrome-extension://abc/page.html',
    'devtools://devtools/x', 'data:text/html,hi', 'javascript:void(0)', '', null, undefined, 'not a url']) {
    assert.equal(domainFromUrl(url), null, String(url));
  }
});

test('local files, localhost and IPs', () => {
  assert.equal(domainFromUrl('file:///C:/Users/me/notes.html'), LOCAL_FILES);
  assert.equal(domainFromUrl('http://localhost:5173/'), 'localhost');
  assert.equal(domainFromUrl('http://192.168.1.1/admin'), '192.168.1.1');
});
