// Functional DOM/API regressions for the shared payment loader. No rendering or screenshots.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { JSDOM } = require('jsdom');
const read = file => fs.readFileSync(path.join(__dirname, '..', '..', file), 'utf8');
const tick = async () => { for (let i = 0; i < 12; i++) await new Promise(resolve => setImmediate(resolve)); };

function harness(role = 'organizer') {
  const dom = new JSDOM(read('registration.html'), { url: 'http://localhost/registration.html', runScripts: 'outside-only' });
  const w = dom.window;
  const h = { w, dom, role, calls: [], messages: [], overrides: new Map(), errors: [],
    event: { id: 42, status: 'ongoing', registrationFeeType: 'NON', registrationFeeCost: 0, hasWorkshopsServices: false },
    schools: [{ id: 4, name: 'Academy' }, { id: 5, name: 'Other school' }],
    rankings: { top_schools_by_participants: [], top_schools_by_registrations: [] },
    timeline: { registrations: [], schools: [] },
    rows: [
      { id: 1, event_id: 42, school_id: 4, school_name: 'Academy', amount: 1200, payment_type: 'PAY', status: 'VAL', by_organizer: 1 },
      { id: 2, event_id: 42, school_id: 4, school_name: 'Academy', amount: 300, payment_type: 'PAY', status: 'PEN', by_organizer: 0 },
      { id: 3, event_id: 42, school_id: 5, school_name: 'Other school', amount: 5000, payment_type: 'PAY', status: 'VAL', by_organizer: 1 },
      { id: 4, event_id: 42, school_id: 4, school_name: 'Academy', amount: 600, payment_type: 'INV', status: 'VAL' },
      { id: 5, event_id: 42, school_id: 5, school_name: 'Other school', amount: 50, payment_type: 'INV', status: 'VAL' }
    ] };
  w.console.error = (...args) => h.errors.push(args);
  w.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  w.ResizeObserver = class { observe() {} disconnect() {} };
  w.Headers = Headers;
  w.localStorage.setItem('token', 'test-token');
  w.jwt_decode = () => ({ role, id: role === 'school' ? 4 : 99, exp: Date.now() / 1000 + 3600 });
  w.fetch = async (url, options = {}) => {
    const parsed = new URL(url);
    const method = options.method || 'GET';
    const body = typeof options.body === 'string' ? JSON.parse(options.body)
      : options.body ? Object.fromEntries(options.body.entries()) : undefined;
    const call = { url: parsed, method, body, headers: Object.fromEntries(new Headers(options.headers).entries()), cache: options.cache };
    h.calls.push(call);
    let result;
    const override = h.overrides.get(`${method} ${parsed.pathname}`);
    if (override) result = await override(call);
    else if (parsed.pathname === '/api/registrations/payments' && method === 'GET') {
      result = { data: h.rows.filter(row => String(row.event_id) === parsed.searchParams.get('event_id') && (role !== 'school' || row.school_id === 4)) };
    } else if (parsed.pathname === '/api/registrations/payments' && method === 'POST') {
      const row = { ...body, id: 100 + h.rows.length, event_id: Number(body.event_id), school_id: Number(body.school_id),
        school_name: h.schools.find(school => school.id === Number(body.school_id))?.name, amount: Number(body.amount), status: 'PEN' };
      h.rows.push(row); result = { status: 201, data: row };
    } else if (parsed.pathname.startsWith('/api/registrations/payments/')) {
      const id = Number(parsed.pathname.split('/')[4]);
      const row = h.rows.find(row => row.id === id);
      if (method === 'PUT') row.amount = body.amount;
      else if (method === 'DELETE') h.rows = h.rows.filter(row => row.id !== id);
      else if (method === 'POST') { row.status = parsed.pathname.endsWith('/validate') ? 'VAL' : 'REJ'; row.reject_reason = body?.reject_reason; }
      result = { data: row || {} };
    } else if (parsed.pathname === '/api/registrations/dashboard') {
      const statuses = { CRE: 0, PEN: 0, VAL: 0, REJ: 0 };
      const reservations = { VALIDATED: 0, PENDING: 0, REJECTED: 0 };
      result = { data: { event_id: h.event.id, school_id: role === 'school' ? 4 : null, ...(role === 'school' ? {} : { timeline: h.timeline }), counts: {
        schools: 2, registrations: 0, participants: 0, registrations_by_status: statuses, ...h.rankings,
        ...Object.fromEntries(['workshops', 'galas', 'packs', 'extras'].flatMap(key => [[key, 0], [`${key}_total`, 0], [`${key}_by_status`, reservations]]))
      }, finance: { currency: 'EUR', amount_unit: 'cent',
        registrations: { total_amount: 0, validated_amount: 0, unvalidated_amount: 0 },
        fee: { type: 'NON', total_amount: 0, validated_amount: 0, unvalidated_amount: 0 },
        discounts: { applied_amount: 0, effective_amount: 0 },
        ...Object.fromEntries(['workshops', 'galas', 'packs', 'extras'].map(key => [key, reservations])),
        payments: { validated_amount: 0, unvalidated_amount: 0, validated_count: 0, unvalidated_count: 0, rejected_amount: 0, rejected_count: 0, invoiced_amount: 0 },
        summary: { total_amount: 0, pending_amount: 0, validated_amount: 0, unvalidated_amount: 0, validated_extras_amount: 0, effective_discount_amount: 0 } } } };
    } else if (parsed.pathname === '/api/schools') result = { data: h.schools };
    else if (['/api/registrations/choreographies', '/api/registrations/categories', '/api/registrations/styles', '/api/participants'].includes(parsed.pathname)) result = { data: [] };
    else if (parsed.pathname === '/api/schools/4') result = { data: { id: 4, event_id: h.event.id, name: 'Academy' } };
    else if (parsed.pathname === '/api/registrations/quotas/availability' || parsed.pathname === '/api/registrations/quotas' || parsed.pathname === '/api/registrations/supplements') result = { data: [] };
    else if (parsed.pathname.startsWith('/api/extras/')) result = { data: [] };
    else if (parsed.pathname.endsWith('/info')) result = { data: {} };
    else throw new Error(`Unexpected request: ${method} ${parsed.pathname}`);
    if (parsed.pathname === '/api/registrations/dashboard') h.dashboardPayload = result.data;
    return new Response(JSON.stringify(result.data), { status: result.status || 200 });
  };
  const run = file => vm.runInContext(read(file), dom.getInternalVMContext(), { filename: file });
  run('js/utils.js');
  // Same session/auth wrapper used by common.js; native requests stay fully simulated.
  w.fetch = (url, options = {}) => w.lumoraSessionFetch(url, options, true);
  w.getEvent = () => h.event;
  const language = JSON.parse(read('lang/registration.en.json'));
  w.t = (key, fallback) => language[key] ?? fallback ?? key;
  w.getCurrentAppLanguage = () => 'en';
  w.WaitEventLoaded = async () => h.event;
  w.ensureTranslationsReady = async () => {};
  w.requestAnimationFrame = callback => { queueMicrotask(callback); return 1; };
  w.showMessageModal = message => h.messages.push(message);
  w.bindTableTsvExportButton = () => {};
  w.getFlagEmoji = () => '';
  w.countries = [];
  const modals = new Map();
  w.bootstrap = {
    Modal: class {
      constructor(element) { this.element = element; modals.set(element, this); }
      static getOrCreateInstance(element) { return modals.get(element) || new this(element); }
      show() { this.element.classList.add('show'); }
      hide() { this.element.classList.remove('show'); queueMicrotask(() => this.element.dispatchEvent(new w.Event('hidden.bs.modal'))); }
    },
    Tooltip: class { dispose() {} setContent() {} update() {} static getInstance() { return null; } static getOrCreateInstance() { return new this(); } }
  };
  const addListener = w.document.addEventListener.bind(w.document);
  const startup = [];
  w.document.addEventListener = (name, ...args) => { if (name === 'DOMContentLoaded') startup.push(args[0]); else addListener(name, ...args); };
  h.boot = async panel => { w.location.hash = panel; for (const callback of startup) await callback(); await tick(); };
  run('js/registration.js');
  for (const file of ['registration-payments', 'registration-competitions', 'registration-extras', 'registration-quotas', 'registration-supplements', 'registration-dashboard-api']) run(`js/${file}.js`);
  h.state = w.eval('registrationState'); h.state.schools = h.schools;
  h.state.school = { id: 4, event_id: 42 };
  h.el = id => w.document.getElementById(id);
  h.gets = () => h.calls.filter(call => call.method === 'GET' && call.url.pathname === '/api/registrations/payments');
  h.mutations = () => h.calls.filter(call => call.method !== 'GET');
  h.init = async (panel = 'dashboard') => {
    w.location.hash = panel; w.RegistrationExtras.init(w.getRegistrationRole()); w.setupRegistrationNavigation(w.getRegistrationRole());
    await tick();
  };
  h.navigate = async panel => { w.showRegistrationPanel(panel); await tick(); };
  h.click = async selector => { const el = w.document.querySelector(selector); assert.ok(el, selector); el.click(); await tick(); };
  h.submit = async id => { h.el(id).dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true })); await tick(); };
  h.file = () => Object.defineProperty(h.el('registrationPaymentsCreateFile'), 'files', { configurable: true, value: [new w.File(['test'], 'receipt.pdf', { type: 'application/pdf' })] });
  h.close = () => dom.window.close();
  return h;
}


module.exports = { harness, tick, read };
