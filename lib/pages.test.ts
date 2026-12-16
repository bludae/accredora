import test from 'node:test';
import assert from 'node:assert/strict';
import { canOpen, homePage, pagesForRole } from './pages';

test('staff see Create and Upload only', () => {
  assert.deepEqual(pagesForRole('staff').map((p) => p.id), ['create', 'upload']);
  assert.equal(canOpen('staff', 'review'), false);
  assert.equal(homePage('staff'), 'create');
});

test('reviewers only review; admins review and edit templates', () => {
  assert.deepEqual(pagesForRole('reviewer').map((p) => p.id), ['review']);
  assert.deepEqual(pagesForRole('admin').map((p) => p.id), ['review', 'settings']);
  assert.equal(canOpen('reviewer', 'settings'), false);
  assert.equal(homePage('admin'), 'review');
});
