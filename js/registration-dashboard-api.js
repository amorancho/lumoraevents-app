// Dashboard values come from the API. Never write API data to registrationState.
(() => {
  const state = { requestId: 0, context: null, status: 'idle', counts: null, finance: null, timeline: null };
  const schoolFilter = { session: null, schoolId: null, status: 'idle', requestId: 0, select: null };
  const filterElement = document.getElementById('organizerDashboardSchoolFilter');
  const resetButton = document.getElementById('organizerDashboardSchoolReset');
  const retryButton = document.getElementById('organizerDashboardSchoolRetry');
  const getContext = () => {
    const user = getUserFromToken();
    const role = getRegistrationRole(user);
    const session = getRegistrationSessionKey();
    return { eventId: Number(getEvent()?.id), role, session,
      schoolId: role === 'school' ? Number(user?.id) : schoolFilter.session === session ? schoolFilter.schoolId : null,
      workshopsEnabled: Number(getEvent()?.hasWorkshopsServices) === 1,
      galasEnabled: Number(getEvent()?.hasGalas) === 1,
      packsEnabled: Number(getEvent()?.hasPacks) === 1,
      extrasEnabled: Number(getEvent()?.hasExtras) === 1,
      discountsEnabled: Number(getEvent()?.hasDiscounts) === 1 };
  };
  const sameContext = (a, b) => a && b && a.eventId === b.eventId && a.role === b.role && a.schoolId === b.schoolId
    && a.session === b.session && ['workshops', 'galas', 'packs', 'extras', 'discounts']
      .every(feature => a[`${feature}Enabled`] === b[`${feature}Enabled`]);
  const allSchoolsLabel = () => t('registration_dashboard_all_schools', 'All schools');
  const renderSchoolFilter = () => {
    if (!filterElement || getContext().role !== 'organizer') return;
    if (schoolFilter.select) {
      schoolFilter.select.updateOption('', { value: '', text: allSchoolsLabel() });
      const placeholder = t('registration_competitions_participant_placeholder', 'Type to search...');
      schoolFilter.select.settings.placeholder = placeholder;
      schoolFilter.select.control_input.setAttribute('placeholder', placeholder);
    } else if (filterElement.options[0]) filterElement.options[0].textContent = allSchoolsLabel();
    resetButton.disabled = schoolFilter.schoolId === null;
    resetButton.title = allSchoolsLabel();
    resetButton.setAttribute('aria-label', allSchoolsLabel());
    const statusElement = document.getElementById('organizerDashboardSchoolFilterStatus');
    statusElement.textContent = schoolFilter.status === 'loading'
      ? t('registration_dashboard_api_loading', 'Loading…')
      : schoolFilter.status === 'error' ? t('schools_load_error', 'Error loading schools.') : '';
    retryButton.hidden = schoolFilter.status !== 'error';
  };
  const initializeSchoolFilter = () => {
    const context = getContext();
    if (!filterElement || context.role !== 'organizer') return;
    if (schoolFilter.session !== context.session) {
      schoolFilter.select?.destroy();
      schoolFilter.select = null;
      schoolFilter.session = context.session;
      schoolFilter.schoolId = null;
      schoolFilter.status = 'idle';
      schoolFilter.requestId++;
      filterElement.replaceChildren(new Option(allSchoolsLabel(), ''));
    }
    if (window.TomSelect && !schoolFilter.select) {
      schoolFilter.select = new TomSelect(filterElement, {
        maxItems: 1, maxOptions: null, create: false, allowEmptyOption: true,
        placeholder: t('registration_competitions_participant_placeholder', 'Type to search...'),
        onFocus: () => loadSchoolOptions()
      });
    }
    renderSchoolFilter();
  };
  const loadSchoolOptions = async () => {
    if (registrationNavigationState.activeKey !== 'dashboard' || getContext().role !== 'organizer') return;
    initializeSchoolFilter();
    if (['loading', 'ready', 'error'].includes(schoolFilter.status)) return;
    const context = getContext();
    const requestId = ++schoolFilter.requestId;
    schoolFilter.status = 'loading';
    renderSchoolFilter();
    // The list belongs only to this selector, never to another subview's state.
    const isCurrent = () => requestId === schoolFilter.requestId
      && context.session === getContext().session && getContext().role === 'organizer'
      && registrationNavigationState.activeKey === 'dashboard';
    try {
      const response = await lumoraApiFetch(`/api/schools?event_id=${context.eventId}`, { cache: 'no-store' }, {
        auth: 'required', eventContext: 'current'
      });
      if (!isCurrent()) return;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const schools = await response.json();
      if (!isCurrent()) return;
      if (!Array.isArray(schools)) throw new Error('Invalid school options');
      for (const school of schools) {
        if (!Number.isSafeInteger(Number(school.id)) || Number(school.id) <= 0) continue;
        const value = String(school.id);
        const text = school.name || school.school_name || '-';
        if (schoolFilter.select) schoolFilter.select.addOption({ value, text });
        else filterElement.add(new Option(text, value));
      }
      schoolFilter.select?.refreshOptions(false);
      schoolFilter.status = 'ready';
    } catch (error) {
      if (!isCurrent()) return;
      schoolFilter.status = 'error';
      console.warn('Dashboard school options request failed:', error);
    }
    if (isCurrent()) renderSchoolFilter();
  };
  const workshopFields = [['Workshops', 'workshops'], ['Galas', 'galas'], ['Packs', 'packs'], ['Extras', 'extras']];
  const getWorkshopFields = context => context.workshopsEnabled
    ? workshopFields.filter(([, key]) => context[`${key}Enabled`]) : [];
  const bookingStates = [['Val', 'VALIDATED'], ['Pen', 'PENDING'], ['Rej', 'REJECTED']];
  const getFields = context => [
    ...(context.role === 'organizer' ? [['Schools', 'schools']] : []),
    ['Registrations', 'registrations'], ['Participants', 'participants'],
    ...getWorkshopFields(context).map(([id, key]) => [`${id}Total`, `${key}_total`]),
    ...getWorkshopFields(context).flatMap(([id, key]) => bookingStates
      .map(([suffix, status]) => [`${id}Status${suffix}`, `${key}_by_status`, status])),
    ...[['Cre', 'CRE'], ['Pen', 'PEN'], ['Val', 'VAL'], ['Rej', 'REJ']]
      .map(([id, status]) => [`Status${id}`, 'registrations_by_status', status])
  ];
  const readCount = (counts, [, key, status]) => status ? counts?.[key]?.[status] : counts?.[key];
  const paymentFields = [
    ['PaidAmount', 'validated_amount', true, 'validated_count'],
    ['PendingValidationPayments', 'unvalidated_count', false, 'unvalidated_amount'],
    ['RejectedPayments', 'rejected_count', false, 'rejected_amount']
  ];
  const paymentKeys = ['validated_amount', 'unvalidated_amount', 'validated_count', 'unvalidated_count', 'rejected_amount', 'rejected_count', 'invoiced_amount'];
  const summaryKeys = ['total_amount', 'pending_amount', 'validated_amount', 'unvalidated_amount',
    'validated_extras_amount', 'effective_discount_amount'];
  const activeFeeTypes = ['PAR', 'REG', 'SCH'];
  const getAmountFields = (context, finance) => [
    ['TotalAmount', 'summary', 'total_amount'],
    ['RegistrationsAmount', 'registrations', 'total_amount'],
    ['RegistrationsAmountVal', 'registrations', 'validated_amount'],
    ['RegistrationsAmountUnval', 'registrations', 'unvalidated_amount'],
    ...(activeFeeTypes.includes(finance?.fee?.type) ? [
      ['FeeAmount', 'fee', 'total_amount'], ['FeeAmountVal', 'fee', 'validated_amount'],
      ['FeeAmountUnval', 'fee', 'unvalidated_amount']
    ] : []),
    ...(context.workshopsEnabled && context.discountsEnabled ? [
      ['DiscountEffectiveAmount', 'discounts', 'effective_amount'],
      ['DiscountAppliedAmount', 'discounts', 'applied_amount']
    ] : []),
    ...getWorkshopFields(context).flatMap(([id, key]) => bookingStates.map(([suffix, status]) => [`${id}Amount${suffix}`, key, status]))
  ];
  const readAmount = (finance, [, section, key]) => finance?.[section]?.[key];

  const registrationStates = ['CRE', 'PEN', 'VAL', 'REJ'];
  const readSchoolRanking = (rows, includeStatuses = false) => {
    if (!Array.isArray(rows) || rows.length > 5) return null;
    const schools = new Set();
    for (const row of rows) {
      if (!Number.isSafeInteger(row?.school_id) || row.school_id <= 0 || schools.has(row.school_id)
        || !Number.isSafeInteger(row.count) || row.count < 0
        || (row.school_name != null && typeof row.school_name !== 'string')) return null;
      schools.add(row.school_id);
      if (includeStatuses && (!registrationStates.every(status => Number.isSafeInteger(row.by_status?.[status]) && row.by_status[status] >= 0)
        || registrationStates.reduce((sum, status) => sum + row.by_status[status], 0) !== row.count)) return null;
    }
    // The API owns ordering and unique participant totals. Only registration
    // rankings have an additive status breakdown, checked against their count.
    return rows.map(row => ({
      label: row.school_name || t('registration_dashboard_unassigned', 'Unassigned'), value: row.count,
      ...(includeStatuses ? { byStatus: { ...row.by_status } } : {})
    }));
  };
  const getSchoolRankings = () => {
    const empty = { status: 'loading', topSchools: [], topRegistrationSchools: [] };
    if (getContext().role !== 'organizer' || registrationNavigationState.activeKey !== 'dashboard'
      || !sameContext(state.context, getContext())) return empty;
    if (state.status !== 'ready') return { ...empty, status: state.status };
    const topSchools = readSchoolRanking(state.counts?.top_schools_by_participants);
    const topRegistrationSchools = readSchoolRanking(state.counts?.top_schools_by_registrations, true);
    if (!topSchools || !topRegistrationSchools) return { ...empty, status: 'error' };
    return { status: 'ready', topSchools, topRegistrationSchools };
  };
  const readTimelineSeries = rows => {
    if (!Array.isArray(rows)) return null;
    let previous = '';
    for (const row of rows) {
      if (typeof row?.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || row.date <= previous
        || !Number.isSafeInteger(row.count) || row.count < 0) return null;
      const date = new Date(`${row.date}T00:00:00Z`);
      if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== row.date) return null;
      previous = row.date;
    }
    return rows.map(row => ({ date: row.date, count: row.count }));
  };
  const getTimeline = () => {
    const empty = { status: 'loading', registrations: [], schools: [] };
    if (getContext().role !== 'organizer' || registrationNavigationState.activeKey !== 'dashboard'
      || !sameContext(state.context, getContext())) return empty;
    if (state.status !== 'ready') return { ...empty, status: state.status };
    const registrations = readTimelineSeries(state.timeline?.registrations);
    const schools = readTimelineSeries(state.timeline?.schools);
    return registrations && schools ? { status: 'ready', registrations, schools } : { ...empty, status: 'error' };
  };

  const dashboardLayouts = ['organizer', 'school'].map(role => {
    const dashboard = document.getElementById(`registration${role === 'school' ? 'School' : 'Organizer'}Dashboard`);
    const registrations = dashboard.querySelector('.registration-dashboard-overview-card--registrations');
    return { dashboard, registrations, nextSibling: registrations.nextSibling,
      overview: registrations.parentElement,
      summaries: dashboard.querySelector('.registration-dashboard-state-groups'),
      workshopHeading: dashboard.querySelector('[data-dashboard-workshop-states] > h2') };
  });
  const renderDashboardLayout = context => {
    const workshopsOnly = context.workshopsEnabled && !context.galasEnabled && !context.packsEnabled && !context.extrasEnabled;
    for (const { dashboard, registrations, nextSibling, overview, summaries, workshopHeading } of dashboardLayouts) {
      dashboard.classList.toggle('registration-dashboard--workshops-only', workshopsOnly);
      if (workshopsOnly && registrations.parentElement !== summaries) summaries.prepend(registrations);
      else if (!workshopsOnly && registrations.parentElement !== overview) overview.insertBefore(registrations, nextSibling);
      workshopHeading.dataset.i18n = workshopsOnly ? 'registration_dashboard_kpi_workshops' : 'registration_dashboard_workshops_extras';
      workshopHeading.textContent = t(workshopHeading.dataset.i18n, workshopsOnly ? 'Workshops' : 'Workshops and extras');
    }
  };

  const groupCategoryStyleRows = rows => {
    if (!Array.isArray(rows)) return null;
    const combinations = new Map();
    for (const row of rows) {
      if (!row || !Number.isSafeInteger(row.count) || row.count < 0
        || !registrationStates.includes(row.status)
        || ![row.category_id, row.style_id].every(id => id === null || Number.isSafeInteger(id))
        || ![row.category_name, row.style_name].every(name => name === null || typeof name === 'string')) return null;
      const key = JSON.stringify([row.category_id, row.style_id]);
      if (!combinations.has(key)) {
        combinations.set(key, {
          category: row.category_id === null ? null : row.category_name,
          style: row.style_id === null ? null : row.style_name,
          counts: new Map(),
          total: 0
        });
      }
      const combination = combinations.get(key);
      if (combination.counts.has(row.status)) return null;
      combination.counts.set(row.status, row.count);
      combination.total += row.count;
    }
    return [...combinations.values()];
  };

  const getCategoryStyleBreakdown = () => {
    const empty = { status: 'loading', items: [] };
    const context = getContext();
    if (context.role !== 'organizer' || registrationNavigationState.activeKey !== 'dashboard'
      || !sameContext(state.context, context)) return empty;
    if (state.status !== 'ready') return { ...empty, status: state.status };
    const combinations = groupCategoryStyleRows(state.counts.registrations_by_category_style);
    if (!combinations) return { ...empty, status: 'error' };
    const noCategory = t('org_registrations_no_category', 'No category');
    const noStyle = t('registration_dashboard_no_style', 'No style');
    return {
      status: 'ready',
      items: combinations.map(({ category, style, counts, total }) => ({
        label: `${category || noCategory} · ${style || noStyle}`,
        value: total,
        byStatus: Object.fromEntries(registrationStates.map(status => [status, counts.get(status) ?? 0]))
      }))
    };
  };
  window.RegistrationDashboardApi = { getSchoolRankings, getTimeline, getCategoryStyleBreakdown };

  const render = () => {
    const context = getContext();
    renderDashboardLayout(context);
    renderSchoolFilter();
    document.querySelectorAll('[data-dashboard-workshop-states], [data-dashboard-workshop-amounts]').forEach(card => {
      card.hidden = !context.workshopsEnabled;
    });
    document.querySelectorAll('[data-dashboard-feature]').forEach(card => {
      card.hidden = !context.workshopsEnabled || !context[`${card.dataset.dashboardFeature}Enabled`];
    });
    const feeEnabled = sameContext(state.context, context) && state.status === 'ready'
      && activeFeeTypes.includes(state.finance?.fee?.type);
    document.querySelectorAll('[data-dashboard-fee-amounts]').forEach(card => { card.hidden = !feeEnabled; });
    if (!sameContext(state.context, context)) return;
    const prefix = state.context.role === 'school' ? 'school' : 'organizer';
    const payments = state.finance?.payments;
    const format = new Intl.NumberFormat(getRegistrationLanguage());
    const note = state.status === 'loading'
      ? t('registration_dashboard_api_loading', 'Loading…')
      : state.status === 'error' ? t('registration_dashboard_api_unavailable', 'Unavailable') : '';
    const renderValue = (id, formatted) => {
      const value = document.getElementById(`${prefix}Dashboard${id}ApiValue`);
      if (!value) return;
      const card = value.closest('[data-dashboard-source="api"]');
      value.textContent = state.status === 'ready' ? formatted : '—';
      card.dataset.apiState = state.status;
      card.setAttribute('aria-busy', String(state.status === 'loading'));
      card.querySelector('[data-dashboard-api-note]').textContent = note;
    };
    for (const field of getFields(state.context)) {
      renderValue(field[0], state.status === 'ready' ? format.format(readCount(state.counts, field)) : '');
    }
    for (const [id, key, money, metaKey] of paymentFields) {
      renderValue(id, state.status === 'ready'
        ? money ? formatRegistrationCurrency(payments[key]) : format.format(payments[key]) : '');
      const meta = document.getElementById(`${prefix}Dashboard${id}ApiMeta`);
      if (meta) meta.textContent = state.status !== 'ready' ? '' : money
        ? `${format.format(payments[metaKey])} ${t('registration_payments_validated', 'Validated payments')}`
        : formatRegistrationCurrency(payments[metaKey]);
    }
    renderValue('InvoicedAmount', state.status === 'ready' ? formatRegistrationCurrency(payments.invoiced_amount) : '');
    renderValue('PendingAmount', state.status === 'ready' ? formatRegistrationCurrency(state.finance.summary.pending_amount) : '');
    for (const field of getAmountFields(context, state.finance)) {
      renderValue(field[0], state.status === 'ready' ? formatRegistrationCurrency(readAmount(state.finance, field)) : '');
    }
    const feeMeta = document.getElementById(`${prefix}DashboardFeeAmountApiMeta`);
    if (feeMeta) {
      const fee = state.finance?.fee;
      feeMeta.textContent = feeEnabled
        ? `${format.format(fee.units)} × ${formatRegistrationCurrency(fee.unit_cost)} · ${getRegistrationFeeTypeInfo(fee.type).label}` : '';
    }
    if (context.role === 'organizer') {
      window.dispatchEvent(new CustomEvent('registration:dashboard-data-updated'));
    }
  };

  const loadDashboard = async () => {
    const requestId = ++state.requestId;
    if (registrationNavigationState.activeKey !== 'dashboard') return;
    initializeSchoolFilter();
    const context = getContext();
    if (!['school', 'organizer'].includes(context.role)) return;
    state.context = context;
    state.counts = null;
    state.finance = null;
    state.timeline = null;
    state.status = 'loading';
    render();
    const isCurrent = () => requestId === state.requestId
      && registrationNavigationState.activeKey === 'dashboard' && sameContext(context, getContext());
    try {
      const path = '/api/registrations/dashboard'
        + (context.role === 'organizer' && context.schoolId !== null ? `?school_id=${context.schoolId}` : '');
      const response = await lumoraApiFetch(path, { cache: 'no-store' }, {
        auth: 'required', eventContext: 'current'
      });
      if (!isCurrent()) return;
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = await response.json();
      if (!isCurrent()) return;
      const correctScope = Number(data?.event_id) === context.eventId
        && (context.schoolId === null ? data.school_id === null : Number(data?.school_id) === context.schoolId);
      if (!correctScope || !getFields(context).every(field => {
        const count = readCount(data.counts, field);
        return Number.isSafeInteger(count) && count >= 0;
      })) throw new Error('Invalid dashboard counters or scope');
      const payments = data.finance?.payments;
      if (data.finance?.currency !== 'EUR' || data.finance?.amount_unit !== 'cent'
        || !paymentKeys.every(key => Number.isSafeInteger(payments?.[key]) && payments[key] >= 0)) {
        throw new Error('Invalid dashboard payment amounts or counts');
      }
      const summary = data.finance.summary;
      if (!summaryKeys.every(key => Number.isSafeInteger(summary?.[key])
        && (key === 'pending_amount' || summary[key] >= 0))) {
        throw new Error('Invalid dashboard financial summary');
      }
      const finance = data.finance;
      if (!['NON', ...activeFeeTypes].includes(finance.fee?.type)
        || !getAmountFields(context, finance).every(field => Number.isSafeInteger(readAmount(finance, field)) && readAmount(finance, field) >= 0)
        || (activeFeeTypes.includes(finance.fee.type)
          && !['units', 'unit_cost'].every(key => Number.isSafeInteger(finance.fee[key]) && finance.fee[key] >= 0))) {
        throw new Error('Invalid dashboard economic amounts or fee configuration');
      }
      state.counts = data.counts;
      state.finance = finance;
      state.timeline = data.timeline;
      state.status = 'ready';
      render();
    } catch (error) {
      if (!isCurrent()) return;
      state.status = 'error';
      state.counts = null;
      state.finance = null;
      state.timeline = null;
      render();
      console.warn('Registration dashboard API request failed:', error);
    }
  };

  filterElement?.addEventListener('focus', () => loadSchoolOptions());
  filterElement?.addEventListener('change', () => {
    if (getContext().role !== 'organizer' || registrationNavigationState.activeKey !== 'dashboard'
      || schoolFilter.session !== getContext().session) return;
    const schoolId = filterElement.value === '' ? null : Number(filterElement.value);
    if (schoolId !== null && (!Number.isSafeInteger(schoolId) || schoolId <= 0)) return;
    if (schoolId === schoolFilter.schoolId) return;
    schoolFilter.schoolId = schoolId;
    loadDashboard();
  });
  resetButton?.addEventListener('click', () => {
    if (getContext().role !== 'organizer' || schoolFilter.schoolId === null) return;
    if (schoolFilter.select) schoolFilter.select.setValue('', true);
    else filterElement.value = '';
    filterElement.dispatchEvent(new Event('change', { bubbles: true }));
  });
  retryButton?.addEventListener('click', () => {
    if (schoolFilter.status !== 'error') return;
    schoolFilter.status = 'idle';
    loadSchoolOptions();
  });
  window.addEventListener('registration:panel-changed', event => {
    if (event.detail?.key === 'dashboard') loadDashboard();
    else {
      state.requestId++;
      schoolFilter.requestId++;
      if (schoolFilter.status === 'loading') schoolFilter.status = 'idle';
    }
  });

  const languageObserver = new MutationObserver(async () => {
    if (typeof ensureTranslationsReady === 'function') await ensureTranslationsReady();
    render();
  });
  languageObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['lang'] });
  window.addEventListener('beforeunload', () => languageObserver.disconnect(), { once: true });
})();
