// Functional navigation and API tests. No visual rendering or screenshots.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness, tick } = require('./helpers/registration-harness.cjs');

const pathCounts = h => h.calls.reduce((map, call) => {
  const path = call.url.pathname;
  map[path] = (map[path] || 0) + 1;
  return map;
}, {});

const cases = [
  ['school', 'dashboard', ['/api/registrations/dashboard']],
  ['organizer', 'dashboard', ['/api/registrations/dashboard']],
  ['admin', 'dashboard', ['/api/registrations/dashboard']],
  ['admin', 'org-registrations', ['/api/registrations/categories', '/api/registrations/styles', '/api/registrations/choreographies', '/api/schools']],
  ['school', 'school', ['/api/schools/4']],
  ['school', 'participants', ['/api/participants']],
  ['organizer', 'participants', ['/api/participants', '/api/schools']],
  ['school', 'competitions', ['/api/registrations/categories', '/api/registrations/styles', '/api/registrations/choreographies']],
  ['organizer', 'schools', ['/api/schools']],
  ['organizer', 'registration-categories', ['/api/registrations/categories']],
  ['organizer', 'registration-disciplines', ['/api/registrations/styles']],
  ['organizer', 'event-sync', ['/api/registrations/categories', '/api/registrations/styles', '/api/schools', '/api/registrations/choreographies']],
  ['organizer', 'registration-quotas', ['/api/registrations/quotas', '/api/registrations/categories', '/api/registrations/styles']],
  ['organizer', 'payments', ['/api/registrations/payments', '/api/schools']],
  ['school', 'payments', ['/api/registrations/payments']]
];

for (const [role, panel, expected] of cases) {
  test(`view loading: ${role} direct #${panel} loads only its dependencies`, async () => {
    const h = harness(role);
    try {
      h.event.registrationQuota = true;
      await h.boot(panel);
      const paths = Object.keys(pathCounts(h));
      const quotaAvailability = ['competitions', 'org-registrations'].includes(panel)
        ? ['/api/registrations/quotas/availability'] : [];
      assert.deepEqual(paths.sort(), ['/api/events/42/info', ...expected, ...quotaAvailability].sort());
      assert.ok(Object.values(pathCounts(h)).every(count => count === 1), 'one initial GET per resource');
      assert.deepEqual(h.errors, []);
      assert.deepEqual(h.messages, []);
    } finally { h.close(); }
  });
}

test('view loading: organizer registrations display synchronization on desktop and mobile', async () => {
  const h = harness();
  h.overrides.set('GET /api/registrations/choreographies', () => ({
    data: [{ id: 21, name: 'Test choreography', school_id: 4, status: 'VAL', syncro_status: 'SYNCRO_OK' }]
  }));
  try {
    await h.boot('org-registrations');
    assert.deepEqual(h.errors, []);
    assert.deepEqual(h.messages, []);

    const indicator = h.el('orgRegistrationsTable').querySelector('.registration-table-sync-icon');
    assert.equal(indicator.getAttribute('aria-label'), 'Synchronized');
    assert.ok(indicator.querySelector('.bi-check-circle-fill'));
    const mobileCard = h.el('orgRegistrationsMobileCards').querySelector('.registration-mobile-card');
    assert.match(mobileCard.textContent, /Test choreography/);
    assert.match(mobileCard.textContent, /Synchronized/);
  } finally { h.close(); }
});

test('organizer registrations disclose participant names for fixed sizes 1 to 3 and the 2 to 3 range', async () => {
  const h = harness();
  h.overrides.set('GET /api/registrations/categories', () => ({ data: [
    { id: 1, min_par: '1', max_par: '1' },
    { id: 2, min_par: 2, max_par: 2 },
    { id: 3, min_par: 3, max_par: 3 },
    { id: 4, min_par: 2, max_par: 3 },
    { id: 5, min_par: 4, max_par: 4 },
    { id: 7, min_par: 1, max_par: 3 }
  ] }));
  h.overrides.set('GET /api/registrations/choreographies', () => ({ data: [
    { id: 1, reg_category_id: 1, name: 'Solo', members: [{ name: 'Ada' }] },
    { id: 2, reg_category_id: 2, name: 'Duo', participants: [{ participant_name: 'Bea' }, { participant: { name: 'Cora' } }] },
    { id: 3, reg_category_id: 3, name: 'Trio', members: [31, 32, 33] },
    { id: 4, reg_category_id: 4, name: 'Duo or trio', members: [{ name: 'Dani' }, { name: 'Ines' }] },
    { id: 5, reg_category_id: 5, name: 'Quartet', members: [{ name: 'Eva' }] },
    { id: 6, name: 'Uncategorized', members: [] },
    { id: 7, reg_category_id: 7, name: 'Solo to trio', members: [{ name: 'Jo' }] }
  ] }));
  const detailPath = '/api/registrations/3';
  h.overrides.set(`GET ${detailPath}`, () => ({ data: { members: [
    { name: 'Fran' }, { name: 'Gabi' }, { name: 'Hugo' }
  ] } }));

  try {
    await h.boot('org-registrations');
    const disclosures = [...h.el('orgRegistrationsTable').querySelectorAll('details')];
    assert.deepEqual(disclosures.map(details => details.closest('tr').dataset.id), ['1', '2', '3', '4']);
    assert.ok(disclosures.every(details => !details.open));
    const names = details => [...details.querySelectorAll('li')].map(item => item.textContent);
    assert.deepEqual(names(disclosures[0]), ['Ada']);
    assert.deepEqual(names(disclosures[1]), ['Bea', 'Cora']);
    assert.deepEqual(names(disclosures[3]), ['Dani', 'Ines']);
    assert.equal(disclosures[1].closest('td').getAttribute('data-tsv-value'), 'Duo');
    assert.equal(h.el('orgRegistrationsMobileCards').querySelectorAll('details').length, 4);

    assert.equal(pathCounts(h)[detailPath], undefined);
    disclosures[2].querySelector('summary').click();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(disclosures[2].open, true);
    assert.deepEqual(names(disclosures[2]), ['Fran', 'Gabi', 'Hugo']);
    assert.equal(pathCounts(h)[detailPath], 1);
    assert.deepEqual(h.errors, []);
  } finally { h.close(); }
});

test('view loading: lists belong to their own view and refresh on every entry', async () => {
  const h = harness();
  let participantReads = 0;
  h.overrides.set('GET /api/participants', () => ({ data: [{ id: ++participantReads, name: `Person ${participantReads}` }] }));
  try {
    await h.init('participants');
    const participants = h.w.eval("getRegistrationView('participants').state");
    assert.equal(participants.participants[0].id, 1);
    await h.navigate('dashboard');
    assert.equal(h.state.participants.length, 0, 'dashboard no longer loads participants');
    assert.equal(participants.participants[0].id, 1, 'dashboard cannot overwrite Participants');
    await h.navigate('participants');
    assert.equal(participants.participants[0].id, 2);
    assert.equal(h.gets().length, 0, 'no payment lists loaded by other views');
    assert.deepEqual(h.errors, []);
  } finally { h.close(); }
});

test('view loading: delayed registration configuration cannot continue loading after navigation', async () => {
  const h = harness(); let release;
  h.overrides.set('GET /api/registrations/categories', () => new Promise(resolve => { release = resolve; }));
  try {
    await h.init('org-registrations'); await h.navigate('schools');
    release({ data: [{ id: 1, name: 'Stale category' }] }); await tick();
    assert.equal(h.calls.some(call => call.url.pathname === '/api/registrations/styles'), false);
    assert.equal(h.calls.some(call => call.url.pathname === '/api/registrations/choreographies'), false);
    assert.equal(h.state.schools.length, 2);
    assert.deepEqual(h.messages, []);
    assert.deepEqual(h.errors, []);
    h.overrides.delete('GET /api/registrations/categories');
    await h.navigate('org-registrations');
    assert.equal(h.calls.filter(call => call.url.pathname === '/api/registrations/styles').length, 1);
  } finally { if (release) release({ data: [] }); h.close(); }
});

test('view loading: registration modal gets its participants and individual school without visiting their tabs', async () => {
  const h = harness('school');
  try {
    h.event.registrationIndividual = true;
    h.overrides.set('GET /api/participants', () => ({ data: [{ id: 7, school_id: 4, name: 'Ada', date_of_birth: '2000-01-01' }] }));
    await h.init('competitions');
    assert.equal(h.calls.some(call => call.url.pathname === '/api/participants'), false);
    await h.click('#createRegistrationBtn');
    assert.equal(pathCounts(h)['/api/participants'], 1);
    assert.equal(pathCounts(h)['/api/schools/4'], 1);
    assert.equal(h.el('registrationModal').classList.contains('show'), true);
    assert.equal(h.state.school.name, 'Academy');
    assert.deepEqual(h.messages, []);
  } finally { h.close(); }
});

test('view loading: quota availability refreshes once per registration entry and never on hidden-view notifications', async () => {
  const h = harness('school');
  try {
    h.event.registrationQuota = true;
    await h.init('competitions');
    await h.navigate('dashboard');
    h.w.notifySchoolRegistrationsUpdate(); await tick();
    assert.equal(pathCounts(h)['/api/registrations/quotas/availability'], 1);
    await h.navigate('competitions');
    assert.equal(pathCounts(h)['/api/registrations/quotas/availability'], 2);
    assert.deepEqual(h.errors, []);
  } finally { h.close(); }
});

test('view loading: supplements fetch only when their modal opens', async () => {
  const h = harness();
  try {
    await h.init('registration-categories');
    assert.equal(h.calls.length, 1);
    h.el('registrationSupplementsModal').dispatchEvent(new h.w.Event('show.bs.modal'));
    await tick();
    assert.equal(pathCounts(h)['/api/registrations/supplements'], 1);
    assert.equal(pathCounts(h)['/api/registrations/styles'], 1);
    assert.deepEqual(h.errors, []);
  } finally { h.close(); }
});

for (const role of ['school', 'organizer', 'admin']) {
  test(`view loading: ${role} with workshops never requests a legacy finance summary`, async () => {
    const h = harness(role);
    try {
      h.event.hasWorkshopsServices = true;
      await h.init(); await h.navigate('payments');
      assert.equal(h.calls.some(call => /\/extras\/(?:account\/summary|admin\/finance-summary)$/.test(call.url.pathname)), false);
      assert.equal(pathCounts(h)['/api/registrations/dashboard'], 1);
      assert.equal(h.gets().length, 1);
      assert.deepEqual(h.errors, []);
    } finally { h.close(); }
  });
}

test('view loading: a stale participant response cannot replace data after returning to the same view', async () => {
  const h = harness(); let release;
  try {
    h.overrides.set('GET /api/participants', () => new Promise(resolve => { release = resolve; }));
    await h.init('participants'); await h.navigate('schools');
    h.overrides.set('GET /api/participants', () => ({ data: [{ id: 88, name: 'Current person' }] }));
    await h.navigate('participants');
    release({ data: [{ id: 77, name: 'Old person' }] }); await tick();
    assert.equal(h.state.participants[0].id, 88);
    assert.match(h.el('participantsTable').textContent, /Current person/);
    assert.deepEqual(h.messages, []);
  } finally { if (release) release({ data: [] }); h.close(); }
});
