// Functional data wiring only. ApexCharts is a recorder; nothing is rendered.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness, tick } = require('./helpers/registration-harness.cjs');
const copy = value => JSON.parse(JSON.stringify(value));

function rankingsHarness(role = 'organizer') {
  const h = harness(role);
  h.charts = new Map();
  h.rawCharts = new Map();
  h.w.ApexCharts = class {
    constructor(element, options) { this.element = element; this.options = options; }
    render() { h.charts.set(this.element.id, copy(this.options)); h.rawCharts.set(this.element.id, this.options); }
    destroy() {}
  };
  h.rankings = {
    top_schools_by_participants: [
      { school_id: 7, school_name: 'API Academy', count: 18 },
      { school_id: 8, school_name: 'API Academy', count: 4 }
    ],
    top_schools_by_registrations: [
      { school_id: 8, school_name: 'Second', count: 12, by_status: { CRE: 1, PEN: 2, VAL: 8, REJ: 1 } },
      { school_id: 7, school_name: 'First', count: 12, by_status: { CRE: 3, PEN: 3, VAL: 3, REJ: 3 } }
    ]
  };
  h.timeline = { registrations: [{ date: '2026-10-01', count: 3 }, { date: '2026-10-02', count: 0 }],
    schools: [{ date: '2026-10-01', count: 1 }, { date: '2026-10-02', count: 0 }] };
  h.chart = key => h.charts.get(`organizerDashboard${key}Chart`);
  h.apiGets = () => h.calls.filter(call => call.url.pathname === '/api/registrations/dashboard');
  return h;
}

for (const role of ['organizer', 'admin']) {
  test(`rankings: ${role} uses API count and API order without adding participant statuses`, async () => {
    const h = rankingsHarness(role);
    try {
      await h.init();
      assert.ok(h.el('organizerDashboardCategoryStyle').nextElementSibling.contains(h.el('organizerDashboardTopSchoolsChart')));
      assert.deepEqual(h.chart('TopSchools').series[0].data, [18, 4]);
      assert.deepEqual(h.chart('TopSchools').xaxis.categories, ['API Academy', 'API Academy']);
      assert.deepEqual(h.chart('TopRegistrationSchools').series.map(series => series.data), [[1, 3], [2, 3], [8, 3], [1, 3]]);
      assert.equal(h.chart('TopRegistrationSchools').chart.stacked, true);
      assert.equal(h.chart('TopRegistrationSchools').legend.show, true);
      const raw = h.rawCharts.get('organizerDashboardTopRegistrationSchoolsChart');
      assert.equal(raw.plotOptions.bar.dataLabels.total.enabled, true);
      for (let i = 0; i < 2; i++) {
        assert.equal(raw.series.reduce((total, series) => total + series.data[i], 0), h.rankings.top_schools_by_registrations[i].count);
        assert.equal(raw.plotOptions.bar.dataLabels.total.formatter(999, { dataPointIndex: i }), '12');
      }
      assert.deepEqual(h.chart('TopRegistrationSchools').xaxis.categories, ['Second', 'First']);
      assert.equal(h.el('organizerDashboardTopSchoolsChart').dataset.apiState, 'ready');
      assert.equal(h.calls.some(call => call.url.pathname === '/api/participants'), false);
      assert.equal(h.apiGets().length, 1);
      // All four charts now share the dashboard response.
      assert.equal(h.calls.filter(call => call.url.pathname === '/api/schools').length, 0);
      assert.equal(h.calls.filter(call => call.url.pathname === '/api/registrations/choreographies').length, 0);
      h.w.document.documentElement.lang = 'es'; await tick();
      assert.deepEqual(h.chart('TopRegistrationSchools').xaxis.categories, ['Second', 'First']);
      assert.equal(h.apiGets().length, 1, 'language uses the loaded response');
      assert.deepEqual(h.errors, []);
    } finally { h.close(); }
  });
}

test('category and style chart uses horizontal stacked status series with totals', async () => {
  const h = rankingsHarness();
  try {
    h.rankings.registrations = 10;
    h.rankings.registrations_by_category_style = [
      { category_id: 8, category_name: 'Junior', style_id: 12, style_name: 'Jazz', status: 'PEN', count: 3 },
      { category_id: 8, category_name: 'Junior', style_id: 12, style_name: 'Jazz', status: 'VAL', count: 5 },
      { category_id: 9, category_name: 'Junior', style_id: 12, style_name: 'Jazz', status: 'CRE', count: 2 }
    ];
    await h.init();
    const chart = h.rawCharts.get('organizerDashboardCategoryStyleChart');
    assert.equal(chart.chart.type, 'bar');
    assert.equal(chart.chart.stacked, true);
    assert.equal(chart.plotOptions.bar.horizontal, true);
    assert.equal(chart.legend.show, true);
    assert.deepEqual(h.chart('CategoryStyle').xaxis.categories, ['Junior · Jazz', 'Junior · Jazz']);
    assert.deepEqual(h.chart('CategoryStyle').series.map(series => series.data), [[0, 2], [3, 0], [5, 0], [0, 0]]);
    assert.equal(chart.plotOptions.bar.dataLabels.total.formatter(0, { dataPointIndex: 0 }), '8');
    assert.equal(chart.plotOptions.bar.dataLabels.total.formatter(0, { dataPointIndex: 1 }), '2');
    assert.equal(h.apiGets().length, 1);
  } finally { h.close(); }
});

test('rankings: API rankings and timeline require no school or choreography list requests', async () => {
  const h = rankingsHarness();
  try {
    for (const path of ['/api/schools', '/api/registrations/choreographies']) {
      h.overrides.set(`GET ${path}`, () => ({ status: 500, data: {} }));
    }
    await h.init();
    assert.deepEqual(h.chart('TopSchools').series[0].data, [18, 4]);
    assert.deepEqual(h.chart('TopRegistrationSchools').series.map(series => series.data), [[1, 3], [2, 3], [8, 3], [1, 3]]);
      assert.equal(h.chart('TopRegistrationSchools').chart.stacked, true);
      assert.equal(h.chart('TopRegistrationSchools').legend.show, true);
  } finally { h.close(); }
});

test('rankings: empty lists and zero counts are valid API results', async () => {
  const h = rankingsHarness();
  try {
    h.rankings.top_schools_by_participants = [{ school_id: 4, school_name: 'Empty school', count: 0 }];
    h.rankings.top_schools_by_registrations = [];
    await h.init();
    assert.deepEqual(h.chart('TopSchools').series[0].data, [0]);
    assert.deepEqual(h.chart('TopRegistrationSchools').series[0].data, []);
    assert.equal(h.el('organizerDashboardTopRegistrationSchoolsChart').dataset.apiState, 'ready');
  } finally { h.close(); }
});

for (const invalid of [null, [{ school_id: 4, school_name: 'Bad count', count: -1 }],
  [{ school_id: 4, school_name: 'Bad count', count: 1.5 }],
  [{ school_id: 4, school_name: 'Duplicate', count: 1 }, { school_id: 4, school_name: 'Duplicate', count: 1 }]]) {
  test(`rankings: invalid ranking ${JSON.stringify(invalid)} clears graphs without affecting valid cards`, async () => {
    const h = rankingsHarness();
    try {
      h.rankings.top_schools_by_participants = invalid;
      await h.init();
      assert.deepEqual(h.chart('TopSchools').series[0].data, []);
      assert.equal(h.el('organizerDashboardTopSchoolsChart').dataset.apiState, 'error');
      assert.equal(h.el('organizerDashboardRegistrationsApiValue').textContent, '0');
      assert.equal(h.el('organizerDashboardRegistrationsApiValue').closest('[data-dashboard-source]').dataset.apiState, 'ready');
    } finally { h.close(); }
  });
}

test('rankings: loading and failed responses clear the previous top five and reentry recovers', async () => {
  const h = rankingsHarness(); let release;
  try {
    await h.init();
    const previousPayload = copy(h.dashboardPayload);
    await h.navigate('payments');
    h.overrides.set('GET /api/registrations/dashboard', () => new Promise(resolve => { release = resolve; }));
    await h.navigate('dashboard');
    assert.deepEqual(h.chart('TopSchools').series[0].data, []);
    assert.equal(h.el('organizerDashboardTopSchoolsChart').dataset.apiState, 'loading');
    assert.equal(h.el('organizerDashboardRegistrationsByDayChart').dataset.apiState, 'loading');
    assert.deepEqual(h.chart('RegistrationsByDay').series[0].data, []);
    release({ status: 429, data: {} }); await tick();
    assert.deepEqual(h.chart('TopSchools').series[0].data, []);
    assert.equal(h.el('organizerDashboardTopSchoolsChart').dataset.apiState, 'error');
    assert.equal(h.el('organizerDashboardSchoolsByDayChart').dataset.apiState, 'error');
    assert.deepEqual(h.chart('SchoolsByDay').series[0].data, []);
    assert.equal(h.apiGets().length, 2, 'no automatic retry');
    h.overrides.delete('GET /api/registrations/dashboard');
    await h.navigate('payments'); await h.navigate('dashboard');
    assert.deepEqual(h.chart('TopSchools').series[0].data, [18, 4]);
    assert.equal(h.apiGets().length, 3);
    // A response from the previous event cannot fill charts for a new event.
    h.overrides.set('GET /api/registrations/dashboard', () => new Promise(resolve => { release = resolve; }));
    await h.navigate('payments'); await h.navigate('dashboard');
    h.event = { ...h.event, id: 43 };
    h.rankings.top_schools_by_participants = [{ school_id: 20, school_name: 'New event', count: 2 }];
    h.overrides.delete('GET /api/registrations/dashboard');
    await h.navigate('payments'); await h.navigate('dashboard');
    release({ data: previousPayload }); await tick();
    assert.deepEqual(h.chart('TopSchools').series[0].data, [2]);
    assert.deepEqual(h.chart('TopSchools').xaxis.categories, ['New event']);
  } finally { if (release) release({ data: {} }); h.close(); }
});

for (const byStatus of [null, { CRE: 0, PEN: 1, VAL: 2 },
  { CRE: 0, PEN: -1, VAL: 13, REJ: 0 }, { CRE: 0, PEN: 1, VAL: 1, REJ: 1 }]) {
  test(`rankings: invalid registration states ${JSON.stringify(byStatus)} cannot paint a misleading total`, async () => {
    const h = rankingsHarness();
    try {
      h.rankings.top_schools_by_registrations[0].by_status = byStatus;
      await h.init();
      assert.equal(h.el('organizerDashboardTopRegistrationSchoolsChart').dataset.apiState, 'error');
      assert.ok(h.chart('TopRegistrationSchools').series.every(series => series.data.length === 0));
      assert.equal(h.el('organizerDashboardRegistrationsByDayChart').dataset.apiState, 'ready');
      assert.equal(h.el('organizerDashboardRegistrationsApiValue').textContent, '0');
      assert.equal(h.calls.length, 1);
    } finally { h.close(); }
  });
}

for (const points of [undefined, [{ date: '2026-02-30', count: 1 }],
  [{ date: {}, count: 1 }], [{ date: '2026-10-01', count: -1 }],
  [{ date: '2026-10-02', count: 1 }, { date: '2026-10-01', count: 2 }],
  [{ date: '2026-10-01', count: 1 }, { date: '2026-10-01', count: 2 }]]) {
  test(`timeline: invalid series ${JSON.stringify(points)} is isolated from counters and rankings`, async () => {
    const h = rankingsHarness();
    try {
      h.timeline.registrations = points;
      await h.init();
      assert.equal(h.el('organizerDashboardRegistrationsByDayChart').dataset.apiState, 'error');
      assert.deepEqual(h.chart('RegistrationsByDay').series[0].data, []);
      assert.equal(h.el('organizerDashboardTopSchoolsChart').dataset.apiState, 'ready');
      assert.deepEqual(h.chart('TopSchools').series[0].data, [18, 4]);
      assert.equal(h.calls.length, 1);
    } finally { h.close(); }
  });
}

test('timeline: dates and daily counts come directly from API; locale changes preserve data and today uses the full date', async () => {
  const h = rankingsHarness();
  const RealDate = h.w.Date;
  h.w.Date = class extends RealDate { constructor(...args) { super(...(args.length ? args : ['2026-10-02T12:00:00Z'])); } };
  try {
    await h.init();
    assert.deepEqual(h.chart('RegistrationsByDay').series[0].data, [3, 0]);
    assert.equal(h.chart('RegistrationsByDay').annotations.xaxis[0].x, h.chart('RegistrationsByDay').xaxis.categories[1]);
    h.w.document.documentElement.lang = 'es'; await tick();
    assert.deepEqual(h.chart('RegistrationsByDay').series[0].data, [3, 0]);
    assert.equal(h.calls.length, 1);
    h.timeline = { registrations: [{ date: '2025-10-02', count: 4 }], schools: [] };
    await h.navigate('payments'); await h.navigate('dashboard');
    assert.equal(h.chart('RegistrationsByDay').annotations, undefined, 'same month/day in a different year is not today');
    assert.deepEqual(h.chart('RegistrationsByDay').series[0].data, [4]);
    assert.equal(h.chart('RegistrationsByDay').xaxis.categories.length, 1, 'frontend does not invent or aggregate days');
    assert.deepEqual(h.chart('SchoolsByDay').series[0].data, []);
    assert.equal(h.el('organizerDashboardSchoolsByDayChart').dataset.apiState, 'ready');
  } finally { h.close(); }
});

test('rankings: school keeps its dashboard and does not initialize organizer charts', async () => {
  const h = rankingsHarness('school');
  try {
    await h.init();
    assert.equal(h.charts.size, 0);
    assert.equal(h.apiGets().length, 1);
    assert.equal(h.calls.length, 1);
  } finally { h.close(); }
});
