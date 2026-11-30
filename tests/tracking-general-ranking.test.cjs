// Functional DOM/API tests only; no rendering, previews or screenshots. Uses jsdom 26.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const languages = Object.fromEntries(['es', 'en', 'fr', 'it', 'pt'].map(lang => [lang, JSON.parse(read(`lang/tracking.${lang}.json`))]));
const tick = async () => { for (let i = 0; i < 8; i++) await new Promise(resolve => setImmediate(resolve)); };

function harness(role = 'organizer') {
  const dom = new JSDOM(read('tracking.html'), { url: 'http://localhost/tracking.html?eventId=demo', runScripts: 'outside-only' });
  const w = dom.window;
  const h = { dom, w, calls: [], overrides: {}, event: { id: 1, criteriaConfig: 'WITH_POR' } };
  h.competitions = [
    { id: 10, category_id: 4, category_name: 'Solos', style_id: 5, style_name: 'Jazz', num_dancers: 8 },
    { id: 11, category_id: 4, category_name: 'Solos', style_id: 6, style_name: 'Ballet', num_dancers: 4 },
    { id: 12, category_id: 8, category_name: 'Grupos <unsafe>', style_id: 7, style_name: 'Hip hop', num_dancers: 0 }
  ];
  h.rankings = {
    4: { event_id: 1, categories_id: [4], is_provisional: true, pending_styles: [{ category_id: 4, style_id: 6, style_name: 'Ballet' }], ranking: [
      { position: 1, competition_id: 10, dancer_id: 20, dancer_name: 'Ana <img src=x onerror=alert(1)>', style_id: 5, style_name: 'Jazz', total_score: 25.5 },
      { position: 1, competition_id: 11, dancer_id: 20, dancer_name: 'Ana <img src=x onerror=alert(1)>', style_id: 6, style_name: 'Ballet', total_score: 25.5 },
      { position: 3, competition_id: 10, dancer_id: 21, dancer_name: 'Bea', style_id: 5, style_name: 'Jazz', total_score: 20 }
    ] },
    8: { event_id: 1, categories_id: [8], is_provisional: false, pending_styles: [], ranking: [
      { position: 1, competition_id: 12, dancer_id: 25, dancer_name: 'Grupo B', style_id: 7, style_name: 'Hip hop', total_score: 30.75 }
    ] }
  };
  h.rankings['4,8'] = { event_id: 1, categories_id: [4, 8], is_provisional: true,
    pending_styles: h.rankings[4].pending_styles,
    ranking: [h.rankings[8].ranking[0], ...h.rankings[4].ranking].map((row, i) => ({ ...row, position: i + 1 })) };
  w.Headers = Headers;
  w.matchMedia = () => ({ matches: false, addEventListener() {} });
  w.fetch = async (url, options = {}) => {
    const parsed = new URL(url);
    const call = { url: parsed, ...options, headers: Object.fromEntries(new Headers(options.headers)) };
    h.calls.push(call);
    const override = h.overrides[parsed.pathname];
    const response = override ? await override(call) : { data: parsed.pathname === '/api/competitions'
      ? h.competitions : h.rankings[parsed.searchParams.get('categories_id')] };
    return new Response(JSON.stringify(response.data), { status: response.status || 200 });
  };
  w.localStorage.setItem('token', 'test-token');
  w.localStorage.setItem('lang', 'es');
  w.jwt_decode = () => ({ role, id: 2, exp: Date.now() / 1000 + 3600 });
  const run = file => vm.runInContext(read(file), dom.getInternalVMContext(), { filename: file });
  run('js/utils.js');
  w.getEvent = () => h.event;
  w.getCurrentAppLanguage = () => w.localStorage.getItem('lang');
  w.t = (key, fallback) => languages[w.getCurrentAppLanguage()][key] ?? fallback ?? key;
  const modals = new Map();
  w.bootstrap = {
    Modal: class {
      constructor(element) { this.element = element; modals.set(element, this); }
      static getOrCreateInstance(element) { return modals.get(element) || new this(element); }
      show() { this.element.classList.add('show'); this.element.dispatchEvent(new w.Event('shown.bs.modal')); }
      hide() {
        this.element.dispatchEvent(new w.Event('hide.bs.modal'));
        this.element.classList.remove('show');
        this.element.dispatchEvent(new w.Event('hidden.bs.modal'));
      }
    }
  };
  const listen = w.document.addEventListener.bind(w.document);
  w.document.addEventListener = (name, ...args) => { if (name !== 'DOMContentLoaded') listen(name, ...args); };
  run('js/tracking.js');
  w.initCategoryGeneralRanking();
  h.el = suffix => w.document.getElementById(`categoryGeneralRanking${suffix}`);
  h.open = async () => { h.el('Btn').click(); await tick(); };
  h.choose = (id, checked = true) => {
    const input = h.el('CompetitionList').querySelector(`input[value="${id}"]`);
    assert.ok(input, `competition ${id} is available`);
    input.checked = checked;
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
  };
  h.filter = (type, id = '') => {
    h.el(`${type}Filter`).value = String(id);
    h.el(`${type}Filter`).dispatchEvent(new w.Event('change'));
  };
  h.view = async () => { h.el('ViewBtn').click(); await tick(); };
  h.dismiss = () => w.bootstrap.Modal.getOrCreateInstance(h.el('Modal')).hide();
  h.rankingCalls = () => h.calls.filter(call => call.url.pathname === '/api/competitions/general-ranking');
  h.close = () => dom.window.close();
  return h;
}


for (const role of ['organizer', 'admin']) {
  test(`${role}: modal lists all competitions and requests the plural categories parameter for one selection`, async () => {
    const h = harness(role);
    try {
      assert.equal(h.w.document.getElementById('exportBtn').nextElementSibling, h.el('Btn'));
      assert.equal(h.calls.length, 0);
      await h.open();
      assert.equal(h.el('Modal').classList.contains('show'), true);
      assert.equal(h.calls[0].url.pathname, '/api/competitions');
      assert.equal(h.calls[0].url.search, '?event_id=1');
      assert.equal(h.el('CompetitionList').querySelectorAll('input').length, 3);
      assert.deepEqual([...h.el('CompetitionList').querySelectorAll('strong')].map(node => node.textContent), ['8', '4', '0']);
      assert.equal(h.el('CompetitionList').querySelector('unsafe'), null);
      assert.equal(h.el('ViewBtn').disabled, true);
      h.choose(10); await h.view();
      const call = h.rankingCalls()[0];
      assert.equal(call.url.search, '?event_id=1&categories_id=4');
      assert.equal(call.url.searchParams.has('category_id'), false);
      assert.equal(call.url.href.includes('undefined'), false);
      assert.equal(h.el('Rows').rows.length, 3);
      assert.deepEqual([...h.el('Rows').rows].map(row => row.cells[0].textContent), ['1', '1', '3']);
      assert.deepEqual([...h.el('Rows').rows].map(row => row.cells[2].textContent), ['Jazz', 'Ballet', 'Jazz']);
      assert.equal(h.el('Rows').rows[0].cells[3].textContent, '25.50');
      assert.equal(h.el('Rows').querySelector('img'), null);
      assert.equal(h.el('Notice').textContent, languages.es.tracking_general_ranking_provisional.replace('{styles}', 'Ballet'));
      assert.equal(h.el('Selection').classList.contains('d-none'), true);
      assert.equal(h.el('Results').classList.contains('d-none'), false);
      assert.equal(h.el('Body').getAttribute('aria-busy'), 'false');
      for (const call of h.calls) {
        assert.equal(call.headers.authorization, 'Bearer test-token');
        assert.equal(call.headers['accept-language'], 'es');
        assert.equal(call.headers['x-event-id'], role === 'admin' ? '1' : undefined);
      }
    } finally { h.close(); }
  });
}

test('multiple competitions send unique category IDs separated by commas and preserve API result ordering', async () => {
  const h = harness();
  try {
    await h.open(); h.choose(10); h.choose(11); h.choose(12); await h.view();
    const call = h.rankingCalls()[0];
    assert.equal(call.url.searchParams.get('event_id'), '1');
    assert.equal(call.url.searchParams.get('categories_id'), '4,8');
    assert.equal(call.url.searchParams.has('category_id'), false);
    assert.equal(h.el('Rows').rows.length, 4);
    assert.deepEqual([...h.el('Rows').rows].map(row => row.cells[1].textContent), h.rankings['4,8'].ranking.map(row => row.dancer_name));
    assert.deepEqual([...h.el('Rows').rows].map(row => row.cells[0].textContent), ['1', '2', '3', '4']);
    assert.equal(h.el('CategoryName').textContent, 'Solos \u00b7 Jazz, Solos \u00b7 Ballet, Grupos <unsafe> \u00b7 Hip hop');
  } finally { h.close(); }
});

test('category and style filters intersect, keep hidden selections, and select-all affects only visible competitions', async () => {
  const h = harness();
  try {
    await h.open(); h.choose(12);
    h.filter('Category', 4);
    assert.equal(h.el('CompetitionList').querySelectorAll('input').length, 2);
    h.filter('Style', 5);
    assert.equal(h.el('CompetitionList').querySelectorAll('input').length, 1);
    h.el('SelectAll').checked = true; h.el('SelectAll').dispatchEvent(new h.w.Event('change'));
    assert.equal(h.el('SelectionCount').textContent, languages.es.tracking_general_ranking_selected_count.replace('{count}', '2'));
    h.filter('Category'); h.filter('Style');
    assert.deepEqual([...h.el('CompetitionList').querySelectorAll('input:checked')].map(input => input.value), ['10', '12']);
    assert.equal(h.el('SelectAll').indeterminate, true);
    h.filter('Category', 4); h.filter('Style', 7);
    assert.equal(h.el('CompetitionList').children.length, 0);
    assert.equal(h.el('MenuStatus').textContent, languages.es.tracking_general_ranking_no_matches);
    assert.equal(h.el('ViewBtn').disabled, false, 'hidden selections remain included');
    h.el('Clear').click();
    assert.equal(h.el('ViewBtn').disabled, true);
    assert.equal(h.el('SelectAll').disabled, true);
    h.filter('Style'); h.el('SelectAll').checked = true;
    h.el('SelectAll').dispatchEvent(new h.w.Event('change'));
    h.el('SelectAll').checked = false; h.el('SelectAll').dispatchEvent(new h.w.Event('change'));
    assert.equal(h.el('CompetitionList').querySelectorAll('input:checked').length, 0);
  } finally { h.close(); }
});

test('back retains selections and final results replace previous provisional results', async () => {
  const h = harness();
  try {
    await h.open(); h.choose(10); await h.view();
    h.el('Back').click();
    assert.equal(h.el('Selection').classList.contains('d-none'), false);
    assert.equal(h.el('CompetitionList').querySelector('input[value="10"]').checked, true);
    h.el('Clear').click(); h.choose(12); await h.view();
    assert.equal(h.el('Rows').rows.length, 1);
    assert.equal(h.el('CategoryName').textContent, 'Grupos <unsafe> \u00b7 Hip hop');
    assert.equal(h.el('Notice').textContent, languages.es.tracking_general_ranking_final);
    assert.equal(h.el('Notice').classList.contains('alert-warning'), false);
    assert.equal(h.el('Rows').rows[0].cells[1].textContent, 'Grupo B');
    h.dismiss(); assert.equal(h.w.document.activeElement, h.el('Btn'));
  } finally { h.close(); }
});

test('pending styles remain visible and safe when the API ranking is empty', async () => {
  const h = harness();
  try {
    h.rankings[4].ranking = [];
    h.rankings[4].pending_styles.push({ style_id: 9, style_name: '<unsafe>' });
    await h.open(); h.choose(10); await h.view();
    assert.ok(h.el('Notice').textContent.includes('Ballet, <unsafe>'));
    assert.equal(h.el('Notice').querySelector('unsafe'), null);
    assert.equal(h.el('Empty').classList.contains('d-none'), false);
    assert.equal(h.el('TableWrap').classList.contains('d-none'), true);
    assert.equal(h.el('Notice').classList.contains('d-none'), false);
  } finally { h.close(); }
});

for (const status of [400, 404]) {
  test(`HTTP ${status}: retry keeps the original category list`, async () => {
    const h = harness();
    try {
      h.overrides['/api/competitions/general-ranking'] = () => ({ status, data: { error: `API error ${status}` } });
      await h.open(); h.choose(10); h.choose(12); await h.view();
      assert.equal(h.el('Error').textContent, `API error ${status}`);
      assert.equal(h.el('Rows').rows.length, 0);
      assert.equal(h.el('Retry').classList.contains('d-none'), false);
      delete h.overrides['/api/competitions/general-ranking'];
      h.el('Retry').click(); await tick();
      assert.equal(h.rankingCalls().length, 2);
      assert.equal(h.rankingCalls()[1].url.searchParams.get('categories_id'), '4,8');
      assert.equal(h.el('Rows').rows.length, 4);
      assert.equal(h.el('Error').classList.contains('d-none'), true);
    } finally { h.close(); }
  });
}

test('competition loading errors stay in the selector and support retry', async () => {
  const h = harness();
  try {
    h.overrides['/api/competitions'] = () => ({ status: 403, data: { error: 'Access denied' } });
    await h.open();
    assert.equal(h.el('MenuError').textContent, 'Access denied');
    assert.equal(h.el('CategoryFilter').disabled, true);
    assert.equal(h.el('ViewBtn').disabled, true);
    delete h.overrides['/api/competitions'];
    h.el('CompetitionsRetry').click(); await tick();
    assert.equal(h.el('CategoryFilter').disabled, false);
    h.choose(10); await h.view();
    assert.equal(h.rankingCalls().length, 1);
  } finally { h.close(); }
});

test('empty competitions, unchecked or forged selections and changed events never submit invalid IDs', async () => {
  const h = harness();
  try {
    h.competitions = [];
    await h.open();
    assert.equal(h.el('MenuStatus').textContent, languages.es.tracking_general_ranking_no_competitions);
    h.el('Form').dispatchEvent(new h.w.Event('submit', { cancelable: true })); await tick();
    assert.equal(h.rankingCalls().length, 0);
    h.dismiss();
    h.competitions = [{ id: 10, category_id: 4, category_name: 'Solos', style_id: 5, style_name: 'Jazz', num_dancers: 1 },
      { id: 13, category_id: undefined, style_id: 5 }];
    await h.open();
    assert.equal(h.el('CompetitionList').querySelectorAll('input').length, 1);
    h.el('Form').dispatchEvent(new h.w.Event('submit', { cancelable: true })); await tick();
    assert.equal(h.rankingCalls().length, 0);
    const forged = h.w.document.createElement('input'); forged.type = 'checkbox'; forged.value = '999'; forged.checked = true;
    h.el('CompetitionList').append(forged); forged.dispatchEvent(new h.w.Event('change', { bubbles: true }));
    h.el('Form').dispatchEvent(new h.w.Event('submit', { cancelable: true })); await tick();
    assert.equal(h.rankingCalls().length, 0);
    h.choose(10); h.event.id = 2;
    await h.view();
    assert.equal(h.rankingCalls().length, 0, 'old event competitions cannot be submitted');
  } finally { h.close(); }
});

test('duplicate submits are blocked and closing discards old responses before a new selection', async () => {
  const h = harness(); let release;
  try {
    h.overrides['/api/competitions/general-ranking'] = () => new Promise(resolve => { release = resolve; });
    await h.open(); h.choose(10); await h.view();
    h.el('Form').dispatchEvent(new h.w.Event('submit', { cancelable: true })); await tick();
    assert.equal(h.rankingCalls().length, 1);
    h.dismiss(); assert.equal(h.rankingCalls()[0].signal.aborted, true);
    delete h.overrides['/api/competitions/general-ranking'];
    await h.open(); h.el('Clear').click(); h.choose(12); await h.view();
    release({ data: h.rankings[4] }); await tick();
    assert.equal(h.el('Rows').rows.length, 1);
    assert.equal(h.el('Rows').rows[0].cells[1].textContent, 'Grupo B');
  } finally { h.close(); }
});

test('back aborts an in-flight ranking and its response cannot replace the selector', async () => {
  const h = harness(); let release;
  try {
    h.overrides['/api/competitions/general-ranking'] = () => new Promise(resolve => { release = resolve; });
    await h.open(); h.choose(10); await h.view(); h.el('Back').click();
    assert.equal(h.rankingCalls()[0].signal.aborted, true);
    release({ data: h.rankings[4] }); await tick();
    assert.equal(h.el('Results').classList.contains('d-none'), true);
    assert.equal(h.el('Selection').classList.contains('d-none'), false);
    assert.equal(h.el('Body').getAttribute('aria-busy'), 'false');
  } finally { h.close(); }
});

test('changing events rejects an in-flight response and clears selections when reopening', async () => {
  const h = harness(); let release;
  try {
    h.overrides['/api/competitions/general-ranking'] = () => new Promise(resolve => { release = resolve; });
    await h.open(); h.choose(10); await h.view();
    h.event.id = 2; release({ data: h.rankings[4] }); await tick();
    assert.equal(h.el('Rows').rows.length, 0);
    assert.equal(h.el('Error').textContent, languages.es.tracking_general_ranking_event_changed);
    h.dismiss(); await h.open();
    assert.equal(h.el('CompetitionList').querySelectorAll('input:checked').length, 0);
    assert.equal(h.el('ViewBtn').disabled, true);
  } finally { h.close(); }
});

for (const returnedIds of [undefined, [], [8], [4, 4], [4, 8]]) {
  test(`response scope ${JSON.stringify(returnedIds)} cannot display results for a different selection`, async () => {
    const h = harness();
    try {
      h.rankings[4].categories_id = returnedIds;
      await h.open(); h.choose(10); await h.view();
      assert.equal(h.el('Rows').rows.length, 0);
      assert.equal(h.el('Error').classList.contains('d-none'), false);
    } finally { h.close(); }
  });
}

test('the ranking translations exist in every supported language', () => {
  const keys = Object.keys(languages.es).filter(key => key.startsWith('tracking_general_ranking_'));
  for (const language of Object.values(languages)) {
    assert.deepEqual(Object.keys(language).filter(key => key.startsWith('tracking_general_ranking_')), keys);
    assert.ok(language.tracking_general_ranking_provisional.includes('{styles}'));
    assert.ok(language.tracking_general_ranking_selected_count.includes('{count}'));
    keys.forEach(key => assert.ok(language[key].length));
  }
});
