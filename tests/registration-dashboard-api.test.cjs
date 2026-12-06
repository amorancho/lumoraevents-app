// Functional DOM/API checks only; no rendering, previews or screenshots.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const tick = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };
const languages = Object.fromEntries(['es', 'en', 'fr', 'it', 'pt'].map(lang => [lang, JSON.parse(read(`lang/registration.${lang}.json`))]));
const counts = () => ({ schools: 9, registrations: 12, participants: 7, workshops: 14, galas: 6, packs: 4, extras: 9,
  workshops_total: 19, galas_total: 9, packs_total: 5, extras_total: 16,
  workshops_by_status: { VALIDATED: 14, PENDING: 3, REJECTED: 2 },
  galas_by_status: { VALIDATED: 6, PENDING: 2, REJECTED: 1 },
  packs_by_status: { VALIDATED: 4, PENDING: 1, REJECTED: 0 },
  extras_by_status: { VALIDATED: 9, PENDING: 5, REJECTED: 2 },
  registrations_by_status: { CRE: 1, PEN: 2, VAL: 8, REJ: 1 } });
const amounts = () => ({
  registrations: { total_amount: 23000, validated_amount: 8000, unvalidated_amount: 15000 },
  fee: { type: 'NON', unit_cost: 0, units: 0, total_amount: 0, validated_amount: 0, unvalidated_amount: 0 },
  discounts: { applied_amount: 0, effective_amount: 0 },
  ...Object.fromEntries(['workshops', 'galas', 'packs', 'extras'].map(key => [key, { VALIDATED: 0, PENDING: 0, REJECTED: 0 }]))
});
const fields = role => [...(role === 'school' ? [] : ['Schools']), 'Registrations', 'Participants', 'StatusCre', 'StatusPen', 'StatusVal', 'StatusRej'];

function harness(role) {
  const dom = new JSDOM(read('registration.html'), { url: 'http://localhost/registration.html', runScripts: 'outside-only' });
  const w = dom.window;
  const h = { dom, w, role, calls: [], schoolCalls: [], schools: [{ id: 4, name: 'Academy' }, { id: 5, name: 'Other' }],
    warnings: [], event: { id: 42, hasGalas: true, hasPacks: true, hasExtras: true, hasDiscounts: true }, schoolId: 4, counts: counts(), amounts: amounts(),
    summary: { validated_amount: 8000, unvalidated_amount: 15000, validated_extras_amount: 0,
      effective_discount_amount: 0, total_amount: 23000, pending_amount: 10655 },
    payments: { validated_amount: 12345, unvalidated_amount: 678, validated_count: 3, unvalidated_count: 2,
      rejected_amount: 78, rejected_count: 1, invoiced_amount: 45678 } };
  h.payload = () => ({ event_id: h.event.id, school_id: role === 'school' ? h.schoolId : null, counts: h.counts,
    finance: { currency: 'EUR', amount_unit: 'cent', ...h.amounts, payments: h.payments, summary: h.summary } });
  h.response = data => new Response(JSON.stringify(data ?? h.payload()));
  w.fetch = async (url, options) => {
    const call = { url: new URL(url), options, headers: new Headers(options.headers) };
    if (call.url.pathname === '/api/schools') {
      h.schoolCalls.push(call);
      return h.schoolOverride ? await h.schoolOverride(call) : h.response(h.schools);
    }
    h.calls.push(call);
    return h.override ? await h.override(call) : h.response();
  };
  w.Headers = Headers;
  w.localStorage.setItem('token', 'test-token');
  w.jwt_decode = () => ({ role, id: h.schoolId, event_id: h.event.id, exp: Date.now() / 1000 + 3600 });
  const run = file => vm.runInContext(read(file), dom.getInternalVMContext(), { filename: file });
  run('js/utils.js');
  w.getEvent = () => h.event;
  w.getCurrentAppLanguage = () => w.document.documentElement.lang || 'en';
  w.ensureTranslationsReady = async () => {};
  w.t = (key, fallback) => languages[w.getCurrentAppLanguage()]?.[key] ?? fallback ?? key;
  w.console.warn = (...args) => h.warnings.push(args);
  const listen = w.document.addEventListener.bind(w.document);
  w.document.addEventListener = (name, ...args) => { if (name !== 'DOMContentLoaded') listen(name, ...args); };
  run('js/registration.js');
  // This suite isolates the API renderer; full controller navigation is covered separately.
  w.initializeRegistrationView = () => {};
  w.initPaymentsTab = () => {};
  w.renderRegistrationSidebar = () => {};
  run('js/registration-dashboard-api.js');
  h.prefix = role === 'school' ? 'school' : 'organizer';
  h.value = (field, source = 'api') => w.document.getElementById(`${h.prefix}Dashboard${field}${source === 'api' ? 'Api' : ''}Value`);
  h.card = field => h.value(field).closest('[data-dashboard-source="api"]');
  for (const field of fields(role)) {
    if (h.value(field, 'front')) h.value(field, 'front').textContent = '17';
  }
  h.init = async (panel = 'dashboard') => { w.location.hash = panel; w.setupRegistrationNavigation(w.getRegistrationRole()); await tick(); };
  h.navigate = async key => { w.showRegistrationPanel(key); await tick(); };
  h.close = () => dom.window.close();
  return h;
}

async function openSchoolFilter(h) {
  const select = h.w.document.getElementById('organizerDashboardSchoolFilter');
  select.dispatchEvent(new h.w.Event('focus'));
  await tick();
  return select;
}
async function selectSchool(h, value) {
  const select = h.w.document.getElementById('organizerDashboardSchoolFilter');
  select.value = value;
  select.dispatchEvent(new h.w.Event('change', { bubbles: true }));
  await tick();
}

for (const role of ['school', 'organizer', 'admin']) {
  test(`${role}: registrations join workshops in the second row only when all other booking types are disabled`, async () => {
    const h = harness(role);
    try {
      h.event.hasWorkshopsServices = true;
      const root = h.w.document.getElementById(role === 'school' ? 'registrationSchoolDashboard' : 'registrationOrganizerDashboard');
      const registrations = root.querySelector('.registration-dashboard-overview-card--registrations');
      const overview = root.querySelector('.registration-dashboard-overview-grid');
      const originalNextSibling = registrations.nextSibling;
      const summaries = root.querySelector('.registration-dashboard-state-groups');
      const workshops = root.querySelector('[data-dashboard-workshop-states]');
      for (const flags of [0, 1, 2, 4, 3, 5, 6, 7, 0]) {
        h.event.hasGalas = Boolean(flags & 1);
        h.event.hasPacks = Boolean(flags & 2);
        h.event.hasExtras = Boolean(flags & 4);
        await h.init();
        const compact = flags === 0;
        assert.equal(root.classList.contains('registration-dashboard--workshops-only'), compact);
        assert.equal(registrations.parentElement, compact ? summaries : overview);
        if (compact) assert.deepEqual([...summaries.children], [registrations, workshops]);
        else assert.equal(registrations.nextSibling, originalNextSibling, 'restore the original position');
        assert.equal(workshops.querySelector('h2').dataset.i18n, compact ? 'registration_dashboard_kpi_workshops' : 'registration_dashboard_workshops_extras');
        assert.equal(h.value('Registrations').textContent, String(h.counts.registrations));
        assert.equal(h.value('WorkshopsTotal').textContent, String(h.counts.workshops_total));
        assert.equal(h.w.document.querySelectorAll(`#${h.prefix}DashboardWorkshopsTotalApiValue`).length, 1);
      }
      h.event.hasWorkshopsServices = false;
      await h.init();
      assert.equal(root.classList.contains('registration-dashboard--workshops-only'), false);
      assert.equal(registrations.parentElement, overview);
      assert.equal(workshops.hidden, true);
      assert.deepEqual(h.warnings, []);
    } finally { h.close(); }
  });
}

for (const role of ['school', 'organizer', 'admin']) {
  test(`${role}: event flags independently hide booking counts and amounts`, async () => {
    const h = harness(role);
    try {
      h.event.hasWorkshopsServices = true;
      for (const [flag, feature] of [['hasGalas', 'galas'], ['hasPacks', 'packs'], ['hasExtras', 'extras'], ['hasDiscounts', 'discounts']]) {
        h.event[flag] = false;
        // Disabled sections need not be returned by the dashboard endpoint.
        delete h.amounts[feature];
        delete h.counts[`${feature}_total`];
        delete h.counts[`${feature}_by_status`];
        await h.init();
        for (const card of h.w.document.querySelectorAll('[data-dashboard-feature]')) {
          assert.equal(card.hidden, card.dataset.dashboardFeature === feature);
        }
        assert.equal(h.value('Registrations').textContent, '12');
        assert.equal(h.value('TotalAmount').textContent, h.w.formatRegistrationCurrency(h.summary.total_amount));
        assert.deepEqual(h.warnings, []);
        h.event[flag] = true;
        h.amounts = amounts();
        h.counts = counts();
      }
      await h.init();
      assert.ok([...h.w.document.querySelectorAll('[data-dashboard-feature]')].every(card => !card.hidden));
      for (const flag of ['hasGalas', 'hasPacks', 'hasExtras', 'hasDiscounts']) delete h.event[flag];
      await h.init();
      assert.ok([...h.w.document.querySelectorAll('[data-dashboard-feature]')].every(card => card.hidden));
      assert.equal(h.value('WorkshopsTotal').textContent, String(h.counts.workshops_total));
      assert.deepEqual(h.warnings, []);
    } finally { h.close(); }
  });
}

for (const role of ['organizer', 'admin']) {
  test(`${role}: school search loads on demand, filters all dashboard data and resets without changing other views`, async () => {
    const h = harness(role);
    try {
      h.event.hasWorkshopsServices = true;
      h.override = call => {
        const schoolId = Number(call.url.searchParams.get('school_id')) || null;
        const body = h.payload();
        body.school_id = schoolId;
        if (schoolId) {
          body.counts = { ...body.counts, schools: 1, registrations: 3, participants: 2,
            registrations_by_status: { VAL: 2, PEN: 1, CRE: 0, REJ: 0 }, workshops_total: 4 };
          body.finance = { ...body.finance, summary: { ...body.finance.summary, total_amount: 500, pending_amount: 200 },
            payments: { ...body.finance.payments, validated_amount: 300 } };
        }
        body.counts.top_schools_by_participants = [{ school_id: 4, school_name: 'Academy', count: schoolId ? 2 : 7 }];
        body.counts.top_schools_by_registrations = [{ school_id: 4, school_name: 'Academy', count: body.counts.registrations,
          by_status: body.counts.registrations_by_status }];
        body.timeline = { registrations: [{ date: '2026-10-01', count: schoolId ? 3 : 12 }], schools: [] };
        return h.response(body);
      };
      await h.init();
      assert.equal(h.schoolCalls.length, 0, 'initial dashboard needs no school list');
      const select = await openSchoolFilter(h);
      assert.equal(h.schoolCalls.length, 1);
      assert.equal(h.schoolCalls[0].url.searchParams.get('event_id'), '42');
      assert.equal(h.schoolCalls[0].headers.get('Authorization'), 'Bearer test-token');
      assert.equal(h.schoolCalls[0].headers.get('X-Event-Id'), role === 'admin' ? '42' : null);
      assert.deepEqual([...select.options].map(option => option.value), ['', '4', '5']);
      await selectSchool(h, '4');
      assert.equal(h.calls.at(-1).url.search, '?school_id=4');
      for (const [field, value] of [['Schools', '1'], ['Registrations', '3'], ['Participants', '2'],
        ['StatusVal', '2'], ['StatusPen', '1'], ['StatusCre', '0'], ['StatusRej', '0'], ['WorkshopsTotal', '4']]) {
        assert.equal(h.value(field).textContent, value);
      }
      assert.equal(h.value('TotalAmount').textContent, h.w.formatRegistrationCurrency(500));
      assert.equal(h.value('PaidAmount').textContent, h.w.formatRegistrationCurrency(300));
      assert.equal(h.value('PendingAmount').textContent, h.w.formatRegistrationCurrency(200));
      assert.equal(h.w.RegistrationDashboardApi.getSchoolRankings().topSchools[0].value, 2);
      assert.equal(h.w.RegistrationDashboardApi.getTimeline().registrations[0].count, 3);
      await h.navigate('payments'); await h.navigate('dashboard');
      assert.equal(h.calls.at(-1).url.search, '?school_id=4', 'selection survives returning to Dashboard');
      assert.equal(h.schoolCalls.length, 1);
      h.w.document.documentElement.lang = 'es'; await tick();
      assert.equal(select.options[0].textContent, languages.es.registration_dashboard_all_schools);
      h.w.document.getElementById('organizerDashboardSchoolReset').click(); await tick();
      assert.equal(select.value, '');
      assert.equal(h.calls.at(-1).url.search, '');
      assert.equal(h.value('Registrations').textContent, '12');
      assert.equal(h.w.RegistrationDashboardApi.getTimeline().registrations[0].count, 12);
      assert.equal(h.w.document.getElementById('organizerDashboardSchoolReset').disabled, true);
      assert.equal(h.w.eval('registrationState.schools.length'), 0);
      assert.deepEqual(h.warnings, []);
    } finally { h.close(); }
  });
}

test('category and style breakdown totals each ID pair and follows the school filter', async () => {
  const h = harness('organizer');
  try {
    h.counts.registrations_by_category_style = [
      { category_id: 8, category_name: 'Junior', style_id: 12, style_name: 'Jazz', status: 'VAL', count: 5 },
      { category_id: 9, category_name: 'Junior', style_id: 12, style_name: 'Jazz', status: 'CRE', count: 2 },
      { category_id: 8, category_name: 'Junior', style_id: 12, style_name: 'Jazz', status: 'PEN', count: 3 },
      { category_id: null, category_name: null, style_id: 13, style_name: null, status: 'REJ', count: 1 },
      { category_id: 10, category_name: null, style_id: null, style_name: null, status: 'PEN', count: 1 }
    ];
    await h.init();
    const breakdown = () => JSON.parse(JSON.stringify(h.w.RegistrationDashboardApi.getCategoryStyleBreakdown()));
    assert.deepEqual(breakdown(), { status: 'ready', items: [
      { label: 'Junior · Jazz', value: 8, byStatus: { CRE: 0, PEN: 3, VAL: 5, REJ: 0 } },
      { label: 'Junior · Jazz', value: 2, byStatus: { CRE: 2, PEN: 0, VAL: 0, REJ: 0 } },
      { label: 'No category · No style', value: 1, byStatus: { CRE: 0, PEN: 0, VAL: 0, REJ: 1 } },
      { label: 'No category · No style', value: 1, byStatus: { CRE: 0, PEN: 1, VAL: 0, REJ: 0 } }
    ] });

    h.w.document.documentElement.lang = 'es';
    await tick();
    assert.equal(breakdown().items[2].label, 'Sin categoría · Sin estilo');
    assert.equal(h.calls.length, 1);
    await openSchoolFilter(h);
    let respond;
    h.override = () => new Promise(resolve => { respond = resolve; });
    await selectSchool(h, '4');
    assert.equal(h.calls[1].url.searchParams.get('school_id'), '4');
    assert.deepEqual(breakdown(), { status: 'loading', items: [] });

    respond(h.response({ ...h.payload(), school_id: 4, counts: {
      ...h.counts, registrations: 0, registrations_by_category_style: []
    } }));
    await tick();
    assert.deepEqual(breakdown(), { status: 'ready', items: [] });
  } finally { h.close(); }
});

test('school filter: a slow previous selection or error cannot overwrite a newer school or reset', async () => {
  const h = harness('organizer'); const pending = [];
  try {
    await h.init(); await openSchoolFilter(h);
    h.override = call => new Promise(resolve => pending.push({ call, resolve }));
    await selectSchool(h, '4'); await selectSchool(h, '5');
    assert.equal(h.value('Registrations').textContent, '\u2014');
    pending[1].resolve(h.response({ ...h.payload(), school_id: 5, counts: { ...h.counts, registrations: 5 } })); await tick();
    assert.equal(h.value('Registrations').textContent, '5');
    pending[0].resolve(new Response('{}', { status: 500 })); await tick();
    assert.equal(h.value('Registrations').textContent, '5');
    await selectSchool(h, '4');
    h.w.document.getElementById('organizerDashboardSchoolReset').click(); await tick();
    pending[3].resolve(h.response()); await tick();
    pending[2].resolve(h.response({ ...h.payload(), school_id: 4, counts: { ...h.counts, registrations: 4 } })); await tick();
    assert.equal(h.value('Registrations').textContent, '12');
    assert.deepEqual(h.warnings, []);
  } finally { h.close(); }
});

test('school filter: wrong response scope is unavailable instead of displaying global data as school data', async () => {
  const h = harness('organizer');
  try {
    await h.init(); await openSchoolFilter(h); await selectSchool(h, '4');
    assert.equal(h.value('Registrations').textContent, '\u2014');
    assert.equal(h.card('Registrations').dataset.apiState, 'error');
  } finally { h.close(); }
});

test('school filter: list failures allow explicit retry without refetching the dashboard', async () => {
  const h = harness('organizer');
  try {
    h.schoolOverride = () => new Response('{}', { status: 500 });
    await h.init(); await openSchoolFilter(h); await openSchoolFilter(h);
    assert.equal(h.schoolCalls.length, 1, 'no automatic error retries');
    assert.equal(h.value('Registrations').textContent, '12');
    assert.equal(h.w.document.getElementById('organizerDashboardSchoolRetry').hidden, false);
    h.schoolOverride = null;
    h.w.document.getElementById('organizerDashboardSchoolRetry').click(); await tick();
    assert.equal(h.schoolCalls.length, 2);
    assert.equal(h.calls.length, 1);
    assert.equal(h.w.document.getElementById('organizerDashboardSchoolFilterStatus').textContent, '');
  } finally { h.close(); }
});

test('school filter: changing events clears the selection and ignores stale school options', async () => {
  const h = harness('admin'); let release;
  try {
    await h.init(); await openSchoolFilter(h);
    h.override = call => h.response({ ...h.payload(), school_id: Number(call.url.searchParams.get('school_id')) || null });
    await selectSchool(h, '4');
    await h.navigate('payments'); h.event.id = 43; await h.navigate('dashboard');
    assert.equal(h.calls.at(-1).url.search, '');
    const select = h.w.document.getElementById('organizerDashboardSchoolFilter');
    assert.equal(select.value, '');
    assert.equal(select.options.length, 1);
    h.schoolOverride = () => new Promise(resolve => { release = resolve; });
    await openSchoolFilter(h); await h.navigate('payments'); h.event.id = 44; await h.navigate('dashboard');
    release(h.response([{ id: 99, name: 'Old event school' }])); await tick();
    assert.equal(select.options.length, 1);
    h.schoolOverride = null; await openSchoolFilter(h);
    assert.equal(h.schoolCalls.at(-1).url.searchParams.get('event_id'), '44');
    assert.equal(select.options.length, 3);
  } finally { h.close(); }
});

test('school role cannot use the organizer school selector or fetch its options', async () => {
  const h = harness('school');
  try {
    await h.init();
    const select = await openSchoolFilter(h);
    select.add(new h.w.Option('Other school', '5'));
    await selectSchool(h, '5');
    assert.equal(h.schoolCalls.length, 0);
    assert.equal(h.calls.length, 1);
    assert.equal(h.calls[0].url.search, '');
    assert.equal(h.value('Registrations').textContent, '12');
  } finally { h.close(); }
});

for (const role of ['organizer', 'admin', 'school']) {
  test(`${role}: counters, states, amounts and payments all use API`, async () => {
    const h = harness(role);
    try {
      await h.init();
      assert.equal(h.calls.length, 1);
      for (const [field, expected] of [['Registrations', 12], ['Participants', 7], ['StatusCre', 1], ['StatusPen', 2], ['StatusVal', 8], ['StatusRej', 1], ...(role === 'school' ? [] : [['Schools', 9]])]) {
        assert.equal(h.value(field).textContent, String(expected));
        assert.equal(h.value(field, 'front'), null, 'overview and states have no legacy counter');
        assert.equal(h.card(field).getAttribute('aria-busy'), 'false');
      }
      for (const [field, expected] of [['PaidAmount', h.w.formatRegistrationCurrency(12345)], ['PendingValidationPayments', '2'],
        ['TotalAmount', h.w.formatRegistrationCurrency(23000)], ['PendingAmount', h.w.formatRegistrationCurrency(10655)], ['RejectedPayments', '1']]) {
        assert.equal(h.value(field).textContent, expected);
        assert.equal(h.value(field, 'front'), null, 'the dashboard has no legacy amount cards');
        assert.equal(h.card(field).getAttribute('aria-busy'), 'false');
      }
      assert.equal(h.w.document.getElementById(`${h.prefix}DashboardPaidAmountApiMeta`).textContent,
        `3 ${languages.en.registration_payments_validated}`);
      assert.equal(h.w.document.getElementById(`${h.prefix}DashboardPendingValidationPaymentsApiMeta`).textContent,
        h.w.formatRegistrationCurrency(678));
      assert.equal(h.w.document.getElementById(`${h.prefix}DashboardRejectedPaymentsApiMeta`).textContent,
        h.w.formatRegistrationCurrency(78));
      assert.equal(h.value('InvoicedAmount').textContent, h.w.formatRegistrationCurrency(45678));
      assert.ok(h.value('InvoicedAmount').closest('.registration-dashboard-payment-section'));
      assert.equal(h.value('RegistrationsAmount').textContent, h.w.formatRegistrationCurrency(23000));
      assert.equal(h.value('RegistrationsAmountVal').textContent, h.w.formatRegistrationCurrency(8000));
      assert.equal(h.value('RegistrationsAmountUnval').textContent, h.w.formatRegistrationCurrency(15000));
      assert.equal(h.card('FeeAmount').hidden, true);
      const amountsPanel = h.value('TotalAmount').closest('.registration-dashboard-amounts-section');
      const paymentsPanel = h.value('PaidAmount').closest('.registration-dashboard-payment-section');
      assert.ok(amountsPanel.compareDocumentPosition(paymentsPanel) & h.w.Node.DOCUMENT_POSITION_FOLLOWING,
        'amounts appear before payments');
      assert.equal(h.w.document.getElementById('schoolDashboardRegistrationsWithoutMusicValue'), null);
      assert.equal(h.w.document.getElementById('organizerDashboardCategoriesWithoutValue'), null);
      assert.equal(h.w.document.getElementById('organizerDashboardStylesWithoutValue'), null);
      assert.equal(h.w.document.getElementById('organizerDashboardMissingItemsModal'), null);
      const ids = [...h.w.document.querySelectorAll('[id]')].map(el => el.id);
      assert.equal(new Set(ids).size, ids.length, 'comparison cards must not duplicate IDs');
      h.counts = { schools: 0, registrations: 0, participants: 0, registrations_by_status: { CRE: 0, PEN: 0, VAL: 0, REJ: 0 } };
      h.payments = { validated_amount: 0, unvalidated_amount: 0, validated_count: 0, unvalidated_count: 0,
        rejected_amount: 0, rejected_count: 0, invoiced_amount: 0 };
      h.amounts.registrations = { total_amount: 0, validated_amount: 0, unvalidated_amount: 0 };
      h.summary = { validated_amount: 0, unvalidated_amount: 0, validated_extras_amount: 0,
        effective_discount_amount: 0, total_amount: 0, pending_amount: 0 };
      await h.navigate('payments'); assert.equal(h.calls.length, 1);
      await h.navigate('dashboard'); assert.equal(h.calls.length, 2);
      for (const field of fields(role)) assert.equal(h.value(field).textContent, '0');
      assert.equal(h.value('InvoicedAmount').textContent, h.w.formatRegistrationCurrency(0));
      assert.equal(h.value('PaidAmount').textContent, h.w.formatRegistrationCurrency(0));
      assert.equal(h.value('PendingValidationPayments').textContent, '0');
      assert.equal(h.value('RejectedPayments').textContent, '0');
      assert.equal(h.value('TotalAmount').textContent, h.w.formatRegistrationCurrency(0));
      assert.equal(h.value('PendingAmount').textContent, h.w.formatRegistrationCurrency(0));
      await h.navigate('participants'); assert.equal(h.calls.length, 2);
      await h.navigate('dashboard'); assert.equal(h.calls.length, 3);
      for (const call of h.calls) {
        assert.equal(call.url.pathname, '/api/registrations/dashboard');
        assert.equal(call.url.search, '');
        assert.equal(call.options.cache, 'no-store');
        assert.equal(call.headers.get('Authorization'), 'Bearer test-token');
        assert.equal(call.headers.get('X-Event-Id'), role === 'admin' ? '42' : null);
      }
      assert.deepEqual(h.warnings, []);
      assert.equal(h.w.eval('registrationState.participants.length'), 0);
    } finally { h.close(); }
  });
}

for (const role of ['organizer', 'admin', 'school']) {
  test(`${role}: workshop details use API totals and states without the removed overview cards`, async () => {
    const h = harness(role); let release;
    try {
      h.event.hasWorkshopsServices = role === 'organizer' ? true : role === 'admin' ? 1 : '1';
      for (const key of ['workshops', 'galas', 'packs', 'extras']) delete h.counts[key];
      h.override = () => new Promise(resolve => { release = resolve; });
      await h.init();
      for (const field of ['Workshops', 'Galas', 'Packs', 'Extras']) {
        assert.equal(h.value(field), null, 'the redundant overview card has been removed');
        assert.equal(h.card(`${field}Total`).hidden, false);
        assert.equal(h.value(`${field}Total`).textContent, '\u2014');
        for (const suffix of ['Val', 'Pen', 'Rej']) {
          assert.equal(h.card(`${field}Status${suffix}`).hidden, false);
          assert.equal(h.value(`${field}Status${suffix}`).textContent, '\u2014');
        }
      }
      release(h.response()); await tick();
      for (const field of ['Workshops', 'Galas', 'Packs', 'Extras']) {
        assert.equal(h.card(`${field}Total`).getAttribute('aria-busy'), 'false');
        assert.equal(h.value(`${field}Total`).textContent, String(h.counts[`${field.toLowerCase()}_total`]));
        for (const [suffix, status] of [['Val', 'VALIDATED'], ['Pen', 'PENDING'], ['Rej', 'REJECTED']]) {
          assert.equal(h.value(`${field}Status${suffix}`).textContent, String(h.counts[`${field.toLowerCase()}_by_status`][status]));
        }
      }
      const bookingPanel = h.card('WorkshopsStatusVal');
      for (const metric of bookingPanel.querySelectorAll('.registration-dashboard-state-metric')) {
        assert.deepEqual([...metric.querySelectorAll('[data-status]')].map(el => el.dataset.status), ['VAL', 'PEN', 'REJ']);
      }
      assert.equal(h.calls.length, 1, 'the four counters share the dashboard request');
      if (role === 'school') assert.equal(h.value('Schools'), null, 'school never displays event-wide school counts');
      h.event.hasWorkshopsServices = false;
      for (const key of ['workshops', 'galas', 'packs', 'extras']) {
        delete h.counts[key];
        delete h.counts[`${key}_total`];
        delete h.counts[`${key}_by_status`];
      }
      h.override = null;
      await h.navigate('payments'); await h.navigate('dashboard');
      assert.equal(bookingPanel.hidden, true);
      assert.equal(h.value('Registrations').textContent, '12');
      assert.deepEqual(h.warnings, []);
      h.event.hasWorkshopsServices = true;
      h.counts = { ...counts(), workshops: 0, galas: 0, packs: 0, extras: 0 };
      for (const key of ['workshops', 'galas', 'packs', 'extras']) {
        h.counts[`${key}_total`] = 0;
        h.counts[`${key}_by_status`] = { VALIDATED: 0, PENDING: 0, REJECTED: 0 };
      }
      await h.navigate('payments'); await h.navigate('dashboard');
      for (const field of ['Workshops', 'Galas', 'Packs', 'Extras']) {
        assert.equal(h.card(`${field}Total`).hidden, false);
        assert.equal(h.value(`${field}Total`).textContent, '0');
        for (const suffix of ['Val', 'Pen', 'Rej']) assert.equal(h.value(`${field}Status${suffix}`).textContent, '0');
      }
    } finally { if (release) release(h.response()); await tick(); h.close(); }
  });
}

for (const role of ['organizer', 'admin', 'school']) {
  test(`${role}: economic amounts read cents from API and hide only disabled FEE types`, async () => {
    const h = harness(role);
    try {
      h.event.hasWorkshopsServices = true;
      h.amounts.registrations = { total_amount: 15000, validated_amount: 5000, unvalidated_amount: 10000 };
      h.amounts.fee = { type: 'PAR', unit_cost: 1000, units: 2, total_amount: 2000, validated_amount: 1000, unvalidated_amount: 1000 };
      h.amounts.discounts = { applied_amount: 900, effective_amount: 700 };
      for (const [index, key] of ['workshops', 'galas', 'packs', 'extras'].entries()) {
        h.amounts[key] = { VALIDATED: (index + 1) * 1000, PENDING: 101 + index, REJECTED: 11 + index };
      }
      h.summary = { total_amount: 26300, pending_amount: 13955, validated_amount: 6000,
        unvalidated_amount: 11000, validated_extras_amount: 10000, effective_discount_amount: 700 };
      await h.init();
      for (const [field, cents] of [['TotalAmount', 26300], ['RegistrationsAmount', 15000],
        ['RegistrationsAmountVal', 5000], ['RegistrationsAmountUnval', 10000],
        ['FeeAmount', 2000], ['FeeAmountVal', 1000], ['FeeAmountUnval', 1000],
        ['DiscountAppliedAmount', 900], ['DiscountEffectiveAmount', 700]]) {
        assert.equal(h.value(field).textContent, h.w.formatRegistrationCurrency(cents));
      }
      assert.equal(h.card('FeeAmount').hidden, false);
      for (const field of ['Workshops', 'Galas', 'Packs', 'Extras']) {
        for (const [suffix, status] of [['Val', 'VALIDATED'], ['Pen', 'PENDING'], ['Rej', 'REJECTED']]) {
          const value = h.value(`${field}Amount${suffix}`);
          assert.equal(value.textContent, h.w.formatRegistrationCurrency(h.amounts[field.toLowerCase()][status]));
          assert.equal(value.closest('[data-dashboard-workshop-amounts]').hidden, false);
        }
      }
      assert.equal(h.calls.length, 1, 'all economic cards share the dashboard GET');
      h.amounts.fee.type = 'NON';
      h.event.hasWorkshopsServices = false;
      await h.navigate('payments'); await h.navigate('dashboard');
      assert.equal(h.card('FeeAmount').hidden, true, 'NON hides FEE even if a positive legacy cost remains');
      assert.equal(h.card('DiscountEffectiveAmount').hidden, true);
      assert.equal(h.value('WorkshopsAmountVal').closest('[data-dashboard-workshop-amounts]').hidden, true);
      for (const type of ['PAR', 'REG', 'SCH']) {
        h.amounts.fee = { type, unit_cost: 0, units: 3, total_amount: 0, validated_amount: 0, unvalidated_amount: 0 };
        await h.navigate('payments'); await h.navigate('dashboard');
        assert.equal(h.card('FeeAmount').hidden, false, 'zero-cost enabled fees still have their sub-block');
        assert.equal(h.value('FeeAmount').textContent, h.w.formatRegistrationCurrency(0));
        assert.ok(h.w.document.getElementById(`${h.prefix}DashboardFeeAmountApiMeta`).textContent
          .includes(h.w.getRegistrationFeeTypeInfo(type).label));
      }
      assert.deepEqual(h.warnings, []);
    } finally { h.close(); }
  });
}

test('starting on another tab does not request dashboard counters until dashboard opens', async () => {
  const h = harness('organizer');
  try {
    await h.init('schools'); assert.equal(h.calls.length, 0);
    await h.navigate('dashboard'); assert.equal(h.calls.length, 1);
  } finally { h.close(); }
});

test('loading and API failures show unavailable API values without replacing legacy metrics or opening modals', async () => {
  const h = harness('organizer'); let release;
  h.override = () => new Promise(resolve => { release = resolve; });
  try {
    await h.init();
    assert.equal(h.card('Schools').getAttribute('aria-busy'), 'true');
    assert.equal(h.value('Schools').textContent, '\u2014');
    assert.equal(h.value('PaidAmount').textContent, '\u2014');
    assert.equal(h.value('TotalAmount').textContent, '\u2014');
    assert.equal(h.value('PendingAmount').textContent, '\u2014');
    assert.equal(h.value('RejectedPayments').textContent, '\u2014');
    assert.equal(h.value('RegistrationsAmount').textContent, '\u2014');
    assert.equal(h.w.document.getElementById(`${h.prefix}DashboardPendingValidationPaymentsApiMeta`).textContent, '');
    release(new Response('{}', { status: 500 })); await tick();
    assert.equal(h.card('Schools').dataset.apiState, 'error');
    assert.equal(h.card('Schools').getAttribute('aria-busy'), 'false');
    assert.equal(h.value('Schools').textContent, '\u2014');
    assert.equal(h.card('Schools').querySelector('[data-dashboard-api-note]').textContent, languages.en.registration_dashboard_api_unavailable);
    assert.equal(h.calls.length, 1); assert.equal(h.warnings.length, 1);
    assert.equal(h.value('StatusCre').textContent, '\u2014');
    assert.equal(h.value('TotalAmount', 'front'), null);
    assert.equal(h.card('PaidAmount').dataset.apiState, 'error');
    assert.equal(h.w.document.querySelector('.modal.show'), null);
    h.override = null;
    await h.navigate('payments'); await h.navigate('dashboard');
    assert.equal(h.value('Schools').textContent, '9');
    h.override = async () => { throw new Error('Network unavailable'); };
    await h.navigate('payments'); await h.navigate('dashboard');
    assert.equal(h.card('Schools').dataset.apiState, 'error');
    assert.equal(h.warnings.length, 2);
  } finally { if (release) release(h.response()); await tick(); h.close(); }
});

test('rapid navigation ignores old successful responses and errors', async () => {
  const h = harness('organizer'); const pending = [];
  h.override = () => new Promise(resolve => pending.push(resolve));
  try {
    await h.init(); await h.navigate('payments'); await h.navigate('dashboard');
    pending[1](h.response()); await tick();
    pending[0](new Response('{}', { status: 500 })); await tick();
    assert.equal(h.value('Schools').textContent, '9'); assert.deepEqual(h.warnings, []);
    await h.navigate('payments'); await h.navigate('dashboard');
    await h.navigate('schools');
    pending[2](h.response({ ...h.payload(), counts: { ...h.counts, schools: 111 } })); await tick();
    assert.equal(h.value('Schools').textContent, '\u2014');
  } finally { pending.forEach(resolve => resolve(h.response())); await tick(); h.close(); }
});

test('responses from the previous event cannot fill cards for a different event', async () => {
  const h = harness('organizer'); let release;
  h.override = () => new Promise(resolve => { release = resolve; });
  try {
    await h.init(); const oldPayload = h.payload();
    h.event = { id: 43 };
    release(h.response(oldPayload)); await tick();
    assert.equal(h.value('Schools').textContent, '\u2014');
    h.override = null;
    await h.navigate('dashboard');
    assert.equal(h.value('Schools').textContent, '9');
  } finally { if (release) release(h.response()); await tick(); h.close(); }
});

test('responses from a previous school session cannot fill the comparison for another school', async () => {
  const h = harness('school'); let release;
  h.override = () => new Promise(resolve => { release = resolve; });
  try {
    await h.init(); const oldPayload = h.payload();
    h.schoolId = 5;
    release(h.response(oldPayload)); await tick();
    assert.equal(h.value('Participants').textContent, '\u2014');
    h.override = null;
    await h.navigate('dashboard');
    assert.equal(h.value('Participants').textContent, '7');
  } finally { if (release) release(h.response()); await tick(); h.close(); }
});

for (const variant of ['event', 'school', 'missing', 'negative', 'missing payments', 'negative payments', 'payment unit',
  'missing summary', 'negative total', 'fractional pending', 'missing booking states', 'negative booking states', 'missing booking totals', 'missing rejected payments',
  'missing registration amounts', 'negative booking amounts', 'missing discounts', 'invalid fee type']) {
  test(`invalid ${variant} response never appears as a valid API comparison`, async () => {
    const h = harness('organizer');
    if (variant.includes('booking')) h.event.hasWorkshopsServices = true;
    if (variant === 'missing discounts') h.event.hasWorkshopsServices = true;
    h.override = async () => {
      const payload = h.payload();
      if (variant === 'event') payload.event_id = 99;
      if (variant === 'school') payload.school_id = 99;
      if (variant === 'missing') delete payload.counts.registrations_by_status;
      if (variant === 'negative') payload.counts.participants = -1;
      if (variant === 'missing payments') delete payload.finance.payments;
      if (variant === 'negative payments') payload.finance.payments.unvalidated_count = -1;
      if (variant === 'payment unit') payload.finance.amount_unit = 'euro';
      if (variant === 'missing summary') delete payload.finance.summary;
      if (variant === 'negative total') payload.finance.summary.total_amount = -1;
      if (variant === 'fractional pending') payload.finance.summary.pending_amount = 1.5;
      if (variant === 'missing booking states') delete payload.counts.galas_by_status;
      if (variant === 'negative booking states') payload.counts.packs_by_status.REJECTED = -1;
      if (variant === 'missing booking totals') delete payload.counts.extras_total;
      if (variant === 'missing rejected payments') delete payload.finance.payments.rejected_amount;
      if (variant === 'missing registration amounts') delete payload.finance.registrations;
      if (variant === 'negative booking amounts') payload.finance.extras.REJECTED = -1;
      if (variant === 'missing discounts') delete payload.finance.discounts;
      if (variant === 'invalid fee type') payload.finance.fee.type = 'INVALID';
      return h.response(payload);
    };
    try {
      await h.init();
      assert.equal(h.card('Schools').dataset.apiState, 'error');
      assert.equal(h.value('Schools').textContent, '\u2014');
      assert.equal(h.value('StatusCre').textContent, '\u2014');
      if (variant.includes('booking')) {
        assert.equal(h.value('WorkshopsStatusVal').textContent, '\u2014');
        assert.equal(h.value('WorkshopsTotal').textContent, '\u2014');
        assert.equal(h.card('WorkshopsStatusVal').dataset.apiState, 'error');
      }
      assert.equal(h.value('PaidAmount').textContent, '\u2014');
      assert.equal(h.value('RejectedPayments').textContent, '\u2014');
      assert.equal(h.value('TotalAmount').textContent, '\u2014');
      assert.equal(h.value('PendingAmount').textContent, '\u2014');
    } finally { h.close(); }
  });
}

test('language changes reformat API counts without another GET and dictionaries name school/individual accounts', async () => {
  const h = harness('organizer');
  try {
    h.counts.schools = 10000;
    h.event.hasWorkshopsServices = true;
    h.counts.workshops_by_status.PENDING = 10000;
    h.counts.workshops_total = 10016;
    await h.init();
    h.w.document.documentElement.lang = 'fr'; await tick();
    assert.equal(h.value('Schools').textContent, new Intl.NumberFormat('fr').format(10000));
    assert.equal(h.value('WorkshopsStatusPen').textContent, new Intl.NumberFormat('fr').format(10000));
    assert.equal(h.value('WorkshopsTotal').textContent, new Intl.NumberFormat('fr').format(10016));
    assert.equal(h.value('PaidAmount').textContent, h.w.formatRegistrationCurrency(12345));
    assert.equal(h.value('TotalAmount').textContent, h.w.formatRegistrationCurrency(23000));
    assert.equal(h.value('PendingAmount').textContent, h.w.formatRegistrationCurrency(10655));
    assert.equal(h.value('RegistrationsAmountVal').textContent, h.w.formatRegistrationCurrency(8000));
    assert.equal(h.w.document.getElementById(`${h.prefix}DashboardPendingValidationPaymentsApiMeta`).textContent,
      h.w.formatRegistrationCurrency(678));
    assert.equal(h.w.document.getElementById(`${h.prefix}DashboardRejectedPaymentsApiMeta`).textContent,
      h.w.formatRegistrationCurrency(78));
    assert.equal(h.calls.length, 1);
    assert.equal(languages.es.registration_dashboard_kpi_schools, 'Escuelas/Particulares');
    for (const lang of Object.keys(languages)) {
      assert.ok(languages[lang].registration_dashboard_api_loading);
      assert.ok(languages[lang].registration_dashboard_api_unavailable);
    }
  } finally { h.close(); }
});

test('API payments retain the PAY/VAL and PAY/PEN-or-REJ rules and expose rejected payments separately', async () => {
  const h = harness('school');
  try {
    await h.init();
    assert.equal(h.value('PaidAmount').textContent, h.w.formatRegistrationCurrency(h.payments.validated_amount));
    assert.equal(h.value('PendingValidationPayments').textContent, String(h.payments.unvalidated_count));
    assert.equal(h.value('RejectedPayments').textContent, '1');
    assert.equal(h.w.document.getElementById(`${h.prefix}DashboardRejectedPaymentsApiMeta`).textContent,
      h.w.formatRegistrationCurrency(78));
  } finally { h.close(); }
});

test('total and balance use API amounts directly, retain negative balances, and clear old amounts while loading', async () => {
  const h = harness('school'); let release;
  try {
    h.summary = { validated_amount: 100, unvalidated_amount: 0, validated_extras_amount: 0,
      effective_discount_amount: 0, total_amount: 100, pending_amount: -100 };
    h.payments.validated_amount = 200;
    await h.init();
    assert.equal(h.value('TotalAmount').textContent, h.w.formatRegistrationCurrency(100));
    assert.equal(h.value('PendingAmount').textContent, h.w.formatRegistrationCurrency(-100));
    assert.equal(h.value('TotalAmount', 'front'), null);
    assert.equal(h.value('PendingAmount', 'front'), null);
    h.override = () => new Promise(resolve => { release = resolve; });
    await h.navigate('payments'); await h.navigate('dashboard');
    assert.equal(h.value('TotalAmount').textContent, '\u2014');
    assert.equal(h.value('PendingAmount').textContent, '\u2014');
    assert.equal(h.value('RegistrationsAmount').textContent, '\u2014');
    assert.equal(h.w.document.getElementById(`${h.prefix}DashboardTotalBreakdown`), null);
    release(h.response()); await tick();
    assert.equal(h.value('PendingAmount').textContent, h.w.formatRegistrationCurrency(-100));
    assert.equal(h.value('RegistrationsAmountVal').textContent, h.w.formatRegistrationCurrency(8000));
  } finally { if (release) release(h.response()); await tick(); h.close(); }
});
