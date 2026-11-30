// Functional DOM/data/API checks only; no rendering, previews or screenshots.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
const run = (dom, file) => vm.runInContext(read(file), dom.getInternalVMContext());
const features = { has_galas: 'hasGalas', has_packs: 'hasPacks', has_extras: 'hasExtras', has_discounts: 'hasDiscounts' };

test('Common exposes event feature booleans and defaults absent values to false', async () => {
  for (const value of [undefined, null, 0, '0', 1, '1']) {
    const dom = new JSDOM('<html><body></body></html>', { url: 'http://localhost/admin.html?eventId=demo', runScripts: 'outside-only' });
    const w = dom.window;
    try {
      w.Headers = Headers; w.AbortController = AbortController;
      w.document.addEventListener = () => {};
      w.fetch = async () => new Response(JSON.stringify({ id: 58, code: 'demo', ...Object.fromEntries(Object.keys(features).map(key => [key, value])) }));
      run(dom, 'js/utils.js'); run(dom, 'js/common.js');
      await w.WaitEventLoaded();
      for (const property of Object.values(features)) assert.equal(w.getEvent()[property], Number(value) === 1);
    } finally { dom.window.close(); }
  }
});

test('Admin groups feature checks in Registrations and persists independent 1/0 values', async () => {
  const dom = new JSDOM(read('admin.html'), { url: 'http://localhost/admin.html', runScripts: 'outside-only' });
  const w = dom.window;
  try {
    w.document.addEventListener = () => {};
    w.API_BASE_URL = 'http://localhost';
    w.bootstrap = { Tab: { getOrCreateInstance: () => ({ show() {} }) } };
    run(dom, 'js/admin-panel.js');
    w.renderAdminLayout();
    for (const name of ['populateClientSelect', 'updateLogoPreview', 'updateUrlPreview', 'setEventPanelState', 'setEventWelcomeInfo', 'setLoadingButtonState', 'loadClients', 'loadEvents']) w[name] = () => {};
    w.buildOrganizerInfo = () => '';
    const keys = ['has_workshops_services', ...Object.keys(features)];
    const row = w.document.getElementById(keys[0]).closest('.row');
    for (const key of keys) {
      const field = w.document.getElementById(key);
      assert.equal(field.closest('.row'), row);
      assert.ok(field.closest('#eventRegistrationsContent'));
    }
    const form = w.document.getElementById('eventForm');
    for (const action of ['create', 'update']) {
      const flags = Object.fromEntries(keys.map((key, index) => [key, (index + (action === 'create' ? 0 : 1)) % 2]));
      w.populateEventForm({ id: 58, ...flags });
      for (const key of keys) assert.equal(w.document.getElementById(key).checked, flags[key] === 1);
      form.dataset.action = action; form.dataset.id = '58';
      let request;
      w.fetch = async (url, options) => { request = { url, ...options }; return { ok: true, json: async () => ({ id: 58 }) }; };
      await w.saveEvent();
      assert.equal(request.method, action === 'create' ? 'POST' : 'PUT');
      for (const key of keys) assert.equal(JSON.parse(request.body)[key], flags[key]);
    }
    w.resetEventForm();
    for (const key of keys) assert.equal(w.collectEventFormData()[key], 0);
  } finally { dom.window.close(); }
});
