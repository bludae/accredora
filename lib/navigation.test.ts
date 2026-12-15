import test from 'node:test';
import assert from 'node:assert/strict';
import { NAV_ENTRIES, homeSection, isSectionVisible, visibleNavEntries } from './navigation';

const ids = (role: 'admin' | 'staff' | 'reviewer') => visibleNavEntries(role).map((e) => e.id);

test('each role sees exactly one dashboard and lands on it', () => {
  for (const role of ['admin', 'staff', 'reviewer'] as const) {
    const dashboards = visibleNavEntries(role).filter((e) => e.label === 'Dashboard');
    assert.equal(dashboards.length, 1, role);
    assert.equal(dashboards[0].id, homeSection(role));
  }
});

test('pages a role cannot use are hidden, not shown as locked', () => {
  const staff = ids('staff');
  for (const hidden of ['admin-dashboard', 'review-queue', 'criteria', 'insights', 'model-lab'] as const) {
    assert.ok(!staff.includes(hidden), hidden);
  }
  assert.ok(staff.includes('upload') && staff.includes('generator'));

  const reviewer = ids('reviewer');
  assert.ok(reviewer.includes('review-queue'));
  assert.ok(!reviewer.includes('upload') && !reviewer.includes('generator'));
  assert.equal(isSectionVisible('reviewer', 'model-lab'), false);
});

test('the admin sees every page except the staff dashboard', () => {
  const admin = ids('admin');
  assert.equal(admin.length, NAV_ENTRIES.length - 1);
  assert.ok(!admin.includes('staff-dashboard'));
});
