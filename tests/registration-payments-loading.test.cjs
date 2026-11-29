// Functional DOM/API regressions for view-owned payment loads. No rendering.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { harness, tick } = require('./helpers/registration-harness.cjs');

for (const role of ['school', 'organizer', 'admin']) {
  test(`payments loading: ${role} fetches only in Payments, once per entry`, async () => {
    const h = harness(role);
    try {
      await h.init(); assert.equal(h.gets().length, 0);
      await h.navigate('payments'); assert.equal(h.gets().length, 1);
      h.w.initPaymentsTab(h.w.getRegistrationRole());
      h.w.notifyRegistrationConfigUpdate(); h.w.notifyOrganizerRegistrationsUpdate();
      h.w.document.documentElement.lang = 'en'; await tick();
      assert.equal(h.gets().length, 1);
      assert.equal(h.el('registrationPaymentsPaidValue'), null);
      assert.equal(h.el('registrationExtrasFinance'), null);
      await h.navigate('dashboard'); assert.equal(h.gets().length, 1);
      await h.navigate('payments'); assert.equal(h.gets().length, 2);
      assert.equal(h.el('registrationPaymentsTable').querySelectorAll('tr').length, role === 'school' ? 2 : 3);
      assert.equal(h.el('registrationInvoicesTable').querySelectorAll('tr').length, role === 'school' ? 1 : 2);
      assert.ok(h.gets().every(call => call.cache === 'no-store' && call.headers.authorization === 'Bearer test-token'));
      assert.equal(h.calls.some(call => call.url.pathname.includes('finance-summary')), false);
      assert.deepEqual(h.errors, []);
    } finally { h.close(); }
  });
}

test('payments loading: filters and language redraw documents without requests', async () => {
  const h = harness();
  try {
    await h.init('payments');
    const filter = h.el('registrationPaymentsSharedSchoolFilter');
    filter.value = 'id:4'; filter.dispatchEvent(new h.w.Event('change')); await tick();
    assert.equal(h.el('registrationPaymentsTable').querySelectorAll('tr').length, 2);
    assert.equal(h.el('registrationInvoicesTable').querySelectorAll('tr').length, 1);
    h.el('registrationPaymentsStatusFilter').value = 'PEN'; h.el('registrationPaymentsStatusFilter').dispatchEvent(new h.w.Event('change')); await tick();
    assert.equal(h.el('registrationPaymentsTable').querySelectorAll('tr').length, 1);
    h.w.document.documentElement.lang = 'en'; await tick();
    h.el('registrationPaymentsSharedFilterClear').click(); await tick();
    assert.equal(h.gets().length, 1);
  } finally { h.close(); }
});

test('payments loading: reentry ignores older successes and errors', async () => {
  const h = harness(); const pending = [];
  h.overrides.set('GET /api/registrations/payments', () => new Promise(resolve => pending.push(resolve)));
  try {
    await h.init('payments'); await h.navigate('schools'); await h.navigate('payments');
    pending[1]({ data: [h.rows[0], h.rows[3]] }); await tick();
    pending[0]({ status: 500, data: { error: 'Old failure' } }); await tick();
    assert.equal(h.state.paymentDocuments.length, 2);
    assert.equal(h.el('registrationPaymentsTable').querySelectorAll('tr').length, 1);
    assert.deepEqual(h.messages, []);
    await h.navigate('schools'); await h.navigate('payments'); await h.navigate('dashboard');
    pending[2]({ data: h.rows }); await tick();
    assert.equal(h.state.paymentDocuments.length, 0, 'dashboard owns a different context');
    assert.equal(h.gets().length, 3);
  } finally { pending.forEach(resolve => resolve({ data: [] })); h.close(); }
});

test('payments loading: failures do not retry and a new Payments entry recovers', async () => {
  const h = harness();
  try {
    h.overrides.set('GET /api/registrations/payments', () => ({ status: 429, data: { error: 'Rate limited' } }));
    await h.init('payments'); assert.equal(h.gets().length, 1); assert.deepEqual(h.messages, ['Rate limited']);
    h.overrides.delete('GET /api/registrations/payments'); await h.navigate('dashboard');
    assert.equal(h.gets().length, 1);
    await h.navigate('payments'); assert.equal(h.gets().length, 2); assert.equal(h.state.paymentDocuments.length, 5);
  } finally { h.close(); }
});

for (const role of ['school', 'organizer']) {
  test(`payments loading: ${role} can create payments with the original permissions and exactly one reload`, async () => {
    const h = harness(role);
    try {
      await h.init('payments');
      await h.click(role === 'school' ? '#registrationPaymentsAddBtn' : '#registrationPaymentsOrganizerAddBtn');
      h.el('registrationPaymentsCreateAmount').value = '12.34';
      if (role === 'organizer') {
        await h.submit('registrationPaymentsCreateForm'); assert.equal(h.mutations().length, 0);
        h.el('registrationPaymentsCreateSchoolSelect').value = '5';
      } else {
        await h.submit('registrationPaymentsCreateForm'); assert.equal(h.mutations().length, 0);
        h.file();
      }
      await h.submit('registrationPaymentsCreateForm');
      assert.equal(h.mutations().length, 1); assert.equal(h.gets().length, 2);
      const call = h.mutations()[0];
      assert.equal(call.body.amount, '1234'); assert.equal(call.body.school_id, role === 'school' ? '4' : '5');
      assert.equal(call.body.payment_type, 'PAY'); assert.equal(call.body.by_organizer, role === 'school' ? undefined : '1');
      assert.equal(Boolean(call.body.payment), role === 'school');
      assert.equal(call.headers.authorization, 'Bearer test-token');
    } finally { h.close(); }
  });
}

test('payments loading: invoice creation retains the PDF requirement and performs one reload', async () => {
  const h = harness();
  try {
    await h.init('payments'); await h.click('#registrationInvoicesAddBtn');
    h.el('registrationPaymentsCreateSchoolSelect').value = '4'; h.el('registrationPaymentsCreateAmount').value = '20';
    await h.submit('registrationPaymentsCreateForm'); assert.equal(h.mutations().length, 0);
    h.file(); await h.submit('registrationPaymentsCreateForm');
    assert.equal(h.mutations().length, 1); assert.equal(h.gets().length, 2);
    assert.equal(h.mutations()[0].body.payment_type, 'INV'); assert.equal(h.mutations()[0].body.by_organizer, undefined);
    assert.equal(h.el('registrationInvoicesTable').querySelectorAll('tr').length, 3);
  } finally { h.close(); }
});

test('payments loading: editing amounts, validating, rejecting and deleting each reload once and update the payment tab', async () => {
  const h = harness();
  try {
    await h.init('payments');
    await h.click('#registrationPaymentsTable [data-id="1"] [data-payment-action="edit-amount"]');
    h.el('registrationPaymentsAmountEditInput').value = '20'; await h.submit('registrationPaymentsAmountEditForm');
    assert.equal(h.gets().length, 2); assert.equal(h.mutations()[0].method, 'PUT');
    await h.click('#registrationPaymentsTable [data-id="2"] [data-payment-action="validate"]');
    await h.click('#confirmValidateRegistrationPaymentBtn');
    assert.equal(h.gets().length, 3); assert.equal(h.rows.find(row => row.id === 2).status, 'VAL');
    await h.click('#registrationPaymentsTable [data-id="2"] [data-payment-action="reject"]');
    h.el('registrationPaymentsRejectReason').value = 'Incorrect receipt'; await h.click('#confirmRejectRegistrationPaymentBtn');
    assert.equal(h.gets().length, 4); assert.equal(h.rows.find(row => row.id === 2).status, 'REJ');
    await h.click('#registrationInvoicesTable [data-id="4"] [data-payment-action="delete"]');
    await h.click('#confirmDeleteRegistrationPaymentBtn');
    assert.equal(h.gets().length, 5); assert.equal(h.mutations().length, 4);
    assert.equal(h.el('registrationInvoicesTable').querySelectorAll('tr').length, 1);
  } finally { h.close(); }
});

test('payments loading: failed or cancelled payment operations do not refetch or discard current data', async () => {
  const h = harness();
  try {
    await h.init('payments');
    await h.click('#registrationPaymentsTable [data-id="2"] [data-payment-action="validate"]');
    h.w.bootstrap.Modal.getOrCreateInstance(h.el('registrationPaymentsValidateModal')).hide(); await tick();
    assert.equal(h.gets().length, 1); assert.equal(h.mutations().length, 0);
    h.overrides.set('PUT /api/registrations/payments/1/amount', () => ({ status: 409, data: { error: 'Conflict' } }));
    await h.click('#registrationPaymentsTable [data-id="1"] [data-payment-action="edit-amount"]');
    h.el('registrationPaymentsAmountEditInput').value = '20'; await h.submit('registrationPaymentsAmountEditForm');
    assert.equal(h.gets().length, 1); assert.equal(h.state.paymentDocuments.length, 5);
    assert.ok(h.messages.includes('Conflict'));
  } finally { h.close(); }
});

test('payments loading: a write completed after leaving Payments defers its reload until the next consumer entry', async () => {
  const h = harness(); let release;
  try {
    await h.init('payments'); await h.click('#registrationPaymentsOrganizerAddBtn');
    h.el('registrationPaymentsCreateSchoolSelect').value = '4'; h.el('registrationPaymentsCreateAmount').value = '10';
    h.overrides.set('POST /api/registrations/payments', () => new Promise(resolve => { release = resolve; }));
    await h.submit('registrationPaymentsCreateForm'); await h.navigate('schools');
    release({ data: {} }); await tick(); assert.equal(h.gets().length, 1);
    await h.navigate('dashboard'); assert.equal(h.gets().length, 1);
    await h.navigate('payments'); assert.equal(h.gets().length, 2);
  } finally { if (release) release({ data: {} }); h.close(); }
});
