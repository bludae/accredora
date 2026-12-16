import test from 'node:test';
import assert from 'node:assert/strict';
import { PAGES, canOpen, menuForRole, pageForPath, pagesForRole } from './pages';

test('staff create, upload and track their own reports', () => {
  assert.deepEqual(pagesForRole('staff').map((p) => p.id), ['dashboard', 'create', 'upload', 'my-reports', 'library', 'help']);
  assert.equal(canOpen('staff', 'review'), false);
  assert.equal(canOpen('staff', 'templates'), false);
});

test('reviewers review; only admins edit templates and criteria', () => {
  assert.deepEqual(pagesForRole('reviewer').map((p) => p.id), ['dashboard', 'review', 'library', 'help']);
  assert.deepEqual(pagesForRole('admin').map((p) => p.id), ['dashboard', 'review', 'library', 'templates', 'criteria', 'help']);
  assert.equal(canOpen('reviewer', 'criteria'), false);
  assert.equal(canOpen('admin', 'create'), false);
});

test('menu groups skip empty headings', () => {
  assert.deepEqual(menuForRole('staff').map((g) => g.group), ['Overview', 'Reports', 'Support']);
  assert.deepEqual(menuForRole('admin').map((g) => g.group), ['Overview', 'Reports', 'Admin', 'Support']);
});

test('URL paths map to menu pages', () => {
  assert.equal(pageForPath('/review')?.id, 'review');
  assert.equal(pageForPath('/review/')?.id, 'review');
  assert.equal(pageForPath('/my-reports')?.id, 'my-reports');
  assert.equal(pageForPath('/'), undefined);
  assert.equal(pageForPath('/reviewer'), undefined);
  assert.equal(new Set(PAGES.map((p) => p.href)).size, PAGES.length);
});
