var title = 'Competition Tracking';

const allowedRoles = ["admin", "organizer"];
const voteDetailsInFlight = new Set();
let trackingVoteDetailsRequestId = 0;
let trackingFeedbackAudioUrl = '';
const competitionDetailsInFlight = new Set();
const SIDEBAR_STATUS_FILTER_NOT_FINISHED = '__NOT_FINISHED__';
const TRACKING_SIDEBAR_FILTERS_STORAGE_PREFIX = 'lumora.tracking.sidebarFilters';
const LIVE_TRACKING_POLL_INTERVAL_MS = 15000;
const trackingSidebarMobileMediaQuery = window.matchMedia('(max-width: 767.98px)');
let trackingMobileSelectionRequestId = 0;
const classificationExportState = {
  competitions: [],
  scope: 'FULL',
  competitionIds: []
};
const trackingUiState = {
  selectedCategoryId: null,
  selectedStyleId: null,
  selectedCompetitionId: null,
  selectedCompetitionRevision: null,
  sidebarCompetitions: [],
  sidebarFilters: {
    category: '',
    style: '',
    scenario: '',
    status: ''
  }
};
const liveTrackingState = {
  intervalId: null,
  competitionId: null,
  isPolling: false
};
const penaltyAssignmentState = {
  context: null,
  penalties: [],
  competitionPenalties: []
};
const trackingDancersOrderState = {
  sortable: null,
  modal: null
};

function initTrackingOrganizationSidebarToggle() {
  const button = document.getElementById('trackingOrgSidebarToggle');
  const sidebar = document.querySelector('.tracking-org-sidebar');
  if (!button || !sidebar) return;

  const setOpen = (isOpen) => {
    if (!isOpen && sidebar.contains(document.activeElement)) {
      const focusTarget = window.matchMedia('(max-width: 991.98px)').matches
        ? document.getElementById('organizationSidebarHeaderToggle')
        : button;
      focusTarget?.focus();
    }
    document.body.classList.toggle('tracking-org-sidebar-open', isOpen);
    button.setAttribute('aria-expanded', String(isOpen));
    const labelKey = isOpen ? 'tracking_hide_menu' : 'tracking_show_menu';
    button.dataset.i18nAriaLabel = labelKey;
    button.dataset.i18nTitle = labelKey;
    const label = t(labelKey, isOpen ? 'Hide menu' : 'Show menu');
    button.setAttribute('aria-label', label);
    button.title = label;
  };

  button.addEventListener('click', () => {
    setOpen(!document.body.classList.contains('tracking-org-sidebar-open'));
  });
  window.matchMedia('(max-width: 991.98px)').addEventListener?.('change', (event) => {
    if (event.matches) setOpen(false);
  });
  setOpen(false);
}

function getTrackingSidebarFiltersStorageKey() {
  const eventId = typeof getEvent === 'function' ? (getEvent()?.id ?? 'no_event') : 'no_event';
  const userId = typeof getUserId === 'function' ? (getUserId() ?? 'no_user') : 'no_user';
  return `${TRACKING_SIDEBAR_FILTERS_STORAGE_PREFIX}:${eventId}:${userId}`;
}

function normalizeTrackingSidebarFilters(filters) {
  return {
    category: typeof filters?.category === 'string' ? filters.category : '',
    style: typeof filters?.style === 'string' ? filters.style : '',
    scenario: typeof filters?.scenario === 'string' ? filters.scenario : '',
    status: typeof filters?.status === 'string' ? filters.status : ''
  };
}

function loadTrackingSidebarFilters() {
  try {
    const raw = localStorage.getItem(getTrackingSidebarFiltersStorageKey());
    if (!raw) return normalizeTrackingSidebarFilters({});

    const parsed = JSON.parse(raw);
    return normalizeTrackingSidebarFilters(parsed);
  } catch {
    return normalizeTrackingSidebarFilters({});
  }
}

function saveTrackingSidebarFilters(filters = trackingUiState.sidebarFilters) {
  try {
    const normalized = normalizeTrackingSidebarFilters(filters);
    localStorage.setItem(getTrackingSidebarFiltersStorageKey(), JSON.stringify(normalized));
  } catch {
    // ignore
  }
}

function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function parseClassificationVisible(value) {
  if (value === true || value === 1) return true;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === '1' || normalized === 'true' || normalized === 'yes';
  }
  return false;
}

function getClassificationVisibilityText(isVisible) {
  return isVisible
    ? t('classification_visibility_state_visible', 'La clasificación es visible')
    : t('classification_visibility_state_hidden', 'La clasificación no es visible');
}

function parseJudgeFlag(value) {
  if (value === true || value === 1) return true;
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    return normalized === '1' || normalized === 'true' || normalized === 'yes';
  }
  return false;
}

function shouldShowSidebarAllowChangesButton() {
  return Boolean(getEvent()?.judgesCanChangeVotes);
}

function shouldShowTrackingScenario() {
  return Boolean(getEvent()?.hasMultipleScenarios);
}

function getTrackingCompetitionScenario(comp) {
  const directScenario = String(comp?.scenario ?? '').trim();
  if (directScenario) return directScenario;

  const competitionId = comp?.id ?? comp?.competition_id;
  const categoryId = comp?.category_id ?? comp?.category?.id ?? '';
  const styleId = comp?.style_id ?? comp?.style?.id ?? '';
  const sidebarCompetition = (trackingUiState.sidebarCompetitions || []).find((item) => {
    const itemId = item?.id ?? item?.competition_id;
    if (competitionId !== undefined && competitionId !== null && String(itemId) === String(competitionId)) {
      return true;
    }
    const itemCategoryId = item?.category_id ?? item?.category?.id ?? '';
    const itemStyleId = item?.style_id ?? item?.style?.id ?? '';
    return String(itemCategoryId) === String(categoryId) && String(itemStyleId) === String(styleId);
  });

  return String(sidebarCompetition?.scenario ?? '').trim();
}

function getSidebarAllowChangesButtonClass(allowChanges) {
  return allowChanges ? 'btn-outline-success' : 'btn-outline-secondary';
}

function getSidebarAllowChangesButtonLabel(allowChanges) {
  return allowChanges
    ? t('allow_vote_changes_disable_action', 'Do not allow judges to change votes')
    : t('allow_vote_changes_enable_action', 'Allow judges to change votes');
}

function renderSidebarAllowChangesButtonContent(allowChanges) {
  const iconClass = allowChanges ? 'bi-unlock-fill' : 'bi-lock-fill';
  const stateLabel = allowChanges
    ? t('allow_vote_changes_enabled', 'Vote changes allowed')
    : t('allow_vote_changes_disabled', 'Vote changes blocked');

  return `
    <i class="bi ${iconClass}" aria-hidden="true"></i>
    <span class="visually-hidden">${escapeHtml(stateLabel)}</span>
  `;
}

function renderTrackingSummaryAllowChangesBadge(allowChanges) {
  const badgeClass = allowChanges
    ? 'tracking-allow-changes-badge--allowed'
    : 'tracking-allow-changes-badge--blocked';
  const label = allowChanges
    ? t('tracking_summary_allow_vote_changes_enabled', 'JUECES PUEDEN CAMBIAR VOTOS')
    : t('tracking_summary_allow_vote_changes_disabled', 'JUECES NO PUEDEN CAMBIAR VOTOS');

  return `<span class="badge tracking-allow-changes-badge ${badgeClass} fs-6 px-2 py-1">${escapeHtml(label)}</span>`;
}

function refreshSidebarAllowChangesTooltip(button, allowChanges) {
  if (!button) return;

  const tooltipText = getSidebarAllowChangesButtonLabel(allowChanges);
  button.setAttribute('data-bs-title', tooltipText);
  button.setAttribute('data-bs-original-title', tooltipText);
  button.setAttribute('aria-label', tooltipText);
  button.removeAttribute('title');

  if (!window.bootstrap?.Tooltip) return;

  const existingTooltip = bootstrap.Tooltip.getInstance(button);
  if (existingTooltip) {
    if (typeof existingTooltip.setContent === 'function') {
      existingTooltip.setContent({ '.tooltip-inner': tooltipText });
    }
    existingTooltip.update();
    return;
  }
  bootstrap.Tooltip.getOrCreateInstance(button);
}

function normalizeCompetitionRevision(value) {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function extractCompetitionRevision(payload) {
  if (payload === null || payload === undefined) return null;

  const directRevision = normalizeCompetitionRevision(payload);
  if (directRevision !== null) return directRevision;

  if (typeof payload !== 'object') return null;

  const candidates = [
    payload.revision,
    payload.competition_revision,
    payload.competitionRevision,
    payload.data?.revision,
    payload.data?.competition_revision,
    payload.data?.competitionRevision
  ];

  for (const candidate of candidates) {
    const normalized = normalizeCompetitionRevision(candidate);
    if (normalized !== null) return normalized;
  }

  return null;
}

function getCompetitionExportLabel(competition) {
  const categoryName = competition?.category_name || competition?.category?.name || t('category', 'Category');
  const styleName = competition?.style_name || competition?.style?.name || '';
  return styleName ? `${categoryName} - ${styleName}` : categoryName;
}

function normalizeCompetitionExportOptions(competitions) {
  const source = Array.isArray(competitions) ? competitions : [];
  const seenCompetitionIds = new Set();

  return source.reduce((acc, competition) => {
    if (competition?.status !== 'FIN') {
      return acc;
    }

    const competitionId = Number(competition?.id ?? competition?.competition_id);
    if (!Number.isFinite(competitionId) || seenCompetitionIds.has(competitionId)) {
      return acc;
    }

    seenCompetitionIds.add(competitionId);
    acc.push({
      id: competitionId,
      name: getCompetitionExportLabel(competition)
    });
    return acc;
  }, []);
}

function renderClassificationExportOptions(competitions) {
  const modalBody = document.getElementById('classificationExportOptionsBody');
  if (!modalBody) return;

  const competitionsCount = competitions.length;
  const competitionRows = competitions.map((competition, index) => {
    const inputId = `export-competition-option-${competition.id}-${index}`;
    return `
      <div class="form-check mb-2">
        <input class="form-check-input js-export-competition-option" type="checkbox" value="${competition.id}" id="${inputId}">
        <label class="form-check-label" for="${inputId}">
          ${escapeHtml(competition.name)}
        </label>
      </div>
    `;
  }).join('');

  modalBody.innerHTML = `
    <div class="alert alert-warning py-2 mb-3" role="alert">
      ${escapeHtml(t('export_modal_finished_only_disclaimer', 'Only finished competitions can be exported.'))}
    </div>
    <div class="mb-3">
      <div class="form-check">
        <input class="form-check-input js-export-scope-option" type="radio" name="classificationExportScope" id="exportScopeFull" value="FULL" checked>
        <label class="form-check-label" for="exportScopeFull">${escapeHtml(t('export_modal_scope_full', 'All competitions'))}</label>
      </div>
      <div class="form-check">
        <input class="form-check-input js-export-scope-option" type="radio" name="classificationExportScope" id="exportScopeSelectedCompetitions" value="SELECTED">
        <label class="form-check-label" for="exportScopeSelectedCompetitions">${escapeHtml(t('export_modal_scope_selected', 'Select competitions'))}</label>
      </div>
    </div>
    <div id="exportCompetitionsWrapper" class="d-none">
      <p class="fw-semibold mb-2">
        ${escapeHtml(t('export_modal_available_competitions', 'Available competitions'))}
        (${competitionsCount})
      </p>
      <div class="border rounded p-3 export-competitions-list">
        ${competitionRows}
      </div>
    </div>
    <div id="exportSelectionValidation" class="alert alert-warning py-2 mt-3 mb-0 d-none"></div>
    <small class="text-muted d-block mt-3" id="exportSelectionHint"></small>
  `;

  const scopeInputs = Array.from(modalBody.querySelectorAll('.js-export-scope-option'));
  const competitionInputs = Array.from(modalBody.querySelectorAll('.js-export-competition-option'));
  const competitionsWrapper = modalBody.querySelector('#exportCompetitionsWrapper');
  const selectionHint = modalBody.querySelector('#exportSelectionHint');
  const validationEl = modalBody.querySelector('#exportSelectionValidation');
  const exportExcelBtn = document.getElementById('classificationExportExcelBtn');
  const exportPdfBtn = document.getElementById('classificationExportPdfBtn');
  const exportButtons = [exportExcelBtn, exportPdfBtn].filter(Boolean);

  const clearValidation = () => {
    if (!validationEl) return;
    validationEl.textContent = '';
    validationEl.classList.add('d-none');
  };

  const syncSelectionState = () => {
    const selectedScope = scopeInputs.find(input => input.checked)?.value || 'FULL';
    const isCustomSelection = selectedScope === 'SELECTED';

    classificationExportState.scope = selectedScope;
    if (competitionsWrapper) {
      competitionsWrapper.classList.toggle('d-none', !isCustomSelection);
    }

    competitionInputs.forEach(input => {
      input.disabled = !isCustomSelection;
      if (!isCustomSelection) {
        input.checked = false;
      }
    });

    classificationExportState.competitionIds = isCustomSelection
      ? competitionInputs
        .filter(input => input.checked)
        .map(input => Number(input.value))
        .filter(value => Number.isFinite(value))
      : [];

    exportButtons.forEach(button => {
      button.disabled = isCustomSelection && classificationExportState.competitionIds.length === 0;
    });

    if (selectionHint) {
      selectionHint.textContent = isCustomSelection
        ? `${classificationExportState.competitionIds.length}/${competitionsCount} ${t('export_modal_competitions_selected', 'competitions selected')}`
        : t('export_modal_full_selected', 'All finished competitions will be exported.');
    }

    clearValidation();
  };

  scopeInputs.forEach(input => input.addEventListener('change', syncSelectionState));
  competitionInputs.forEach(input => input.addEventListener('change', syncSelectionState));
  syncSelectionState();
}

function setButtonLoading(button, isLoading, loadingText = t('loading')) {
  if (!button) return;

  if (isLoading) {
    if (!button.dataset.originalHtml) {
      button.dataset.originalHtml = button.innerHTML;
    }
    button.innerHTML = `
      <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
      <span>${escapeHtml(loadingText)}</span>
    `;
    button.disabled = true;
    return;
  }

  if (button.dataset.originalHtml) {
    button.innerHTML = button.dataset.originalHtml;
    delete button.dataset.originalHtml;
  }
  button.disabled = false;
}

function getFilenameFromContentDisposition(dispositionHeader) {
  if (!dispositionHeader || typeof dispositionHeader !== 'string') return null;

  const utf8Match = dispositionHeader.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1].trim());
    } catch {
      // ignore malformed uri encoding
    }
  }

  const asciiMatch = dispositionHeader.match(/filename=\"?([^\";]+)\"?/i);
  return asciiMatch?.[1]?.trim() || null;
}

function downloadBlobFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename || 'results-export';
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function exportClassificationResults(eventId, competitionIds = [], format = 'pdf') {
  if (!eventId) {
    throw new Error(t('error_title'));
  }

  const normalizedCompetitionIds = Array.isArray(competitionIds)
    ? competitionIds
      .map(value => Number(value))
      .filter(value => Number.isFinite(value))
      .filter((value, index, values) => values.indexOf(value) === index)
    : [];

  if (!normalizedCompetitionIds.length) {
    throw new Error(t('export_modal_select_competition_validation', 'Select at least one competition to export.'));
  }

  const normalizedFormat = format === 'excel' ? 'excel' : 'pdf';

  const response = await fetch(`${API_BASE_URL}/api/competitions/results/export`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event_id: eventId,
      competitionIds: normalizedCompetitionIds,
      format: normalizedFormat
    })
  });

  if (!response.ok) {
    let message = t('error_title');
    try {
      const data = await response.json();
      message = data?.error || data?.message || message;
    } catch {
      // ignore non-json errors
    }
    throw new Error(message);
  }

  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition');
  const fallbackExtension = normalizedFormat === 'excel' ? 'xlsx' : 'pdf';
  const filename = getFilenameFromContentDisposition(disposition) || `results-event-${eventId}.${fallbackExtension}`;

  downloadBlobFile(blob, filename);
}

function initEventRanking(prefix, endpoint, nameField) {
  const element = suffix => document.getElementById(`${prefix}${suffix}`);
  const modal = element('Modal');
  if (!modal || modal.dataset.initialized) return;
  modal.dataset.initialized = 'true';
  const loading = element('Loading');
  const empty = element('Empty');
  const error = element('Error');
  const table = element('Table');
  const rows = element('Rows');
  const retry = element('Retry');
  let controller;

  async function loadRanking() {
    controller?.abort();
    controller = new AbortController();
    const { signal } = controller;
    const eventId = getEvent()?.id;
    rows.replaceChildren();
    for (const target of [empty, error, table, retry]) target.classList.add('d-none');
    loading.classList.remove('d-none');

    try {
      if (!eventId) throw new Error('Missing event ID');
      const params = new URLSearchParams({ event_id: eventId });
      const response = await lumoraApiFetch(`/api/competitions/${endpoint}?${params}`,
        { cache: 'no-store', signal }, { auth: 'required', eventContext: 'current' });
      if (!response.ok) throw new Error(`Ranking request failed (${response.status})`);
      const data = await response.json();
      if (signal.aborted) return;
      const ranking = Array.isArray(data) ? data : data?.ranking;
      if (String(getEvent()?.id) !== String(eventId)
          || (data?.event_id != null && String(data.event_id) !== String(eventId))
          || !Array.isArray(ranking)) throw new Error('Invalid event ranking');

      for (const entry of ranking) {
        const row = rows.insertRow();
        const values = [entry.position, entry[nameField], entry.performances_count, entry.average_score];
        values.forEach((value, index) => {
          const cell = row.insertCell();
          cell.textContent = value;
          if (index >= 2) cell.classList.add('text-end');
        });
      }
      (ranking.length ? table : empty).classList.remove('d-none');
    } catch {
      if (!signal.aborted) {
        error.classList.remove('d-none');
        retry.classList.remove('d-none');
      }
    } finally {
      if (!signal.aborted) loading.classList.add('d-none');
    }
  }

  modal.addEventListener('show.bs.modal', loadRanking);
  modal.addEventListener('hide.bs.modal', () => controller?.abort());
  retry.addEventListener('click', loadRanking);
}

function initCategoryGeneralRanking() {
  const element = suffix => document.getElementById(`categoryGeneralRanking${suffix}`);
  const button = element('Btn');
  const modalElement = element('Modal');
  if (!button || !modalElement || button.dataset.initialized) return;
  button.dataset.initialized = 'true';
  const form = element('Form');
  const categoryFilter = element('CategoryFilter');
  const styleFilter = element('StyleFilter');
  const competitionList = element('CompetitionList');
  const selectAll = element('SelectAll');
  const clear = element('Clear');
  const selectionPanel = element('Selection');
  const resultsPanel = element('Results');
  const back = element('Back');
  const viewButton = element('ViewBtn');
  const menuStatus = element('MenuStatus');
  const menuError = element('MenuError');
  const competitionsRetry = element('CompetitionsRetry');
  const body = element('Body');
  const loading = element('Loading');
  const error = element('Error');
  const notice = element('Notice');
  const empty = element('Empty');
  const tableWrap = element('TableWrap');
  const rows = element('Rows');
  const retry = element('Retry');
  const modal = bootstrap.Modal.getOrCreateInstance(modalElement);
  let competitions = [];
  let competitionsLoading = false;
  let optionsEventId = null;
  const selectedIds = new Set();
  let menuVersion = 0;
  let rankingVersion = 0;
  let rankingBusy = false;
  let controller = null;
  let selection = null;
  const validId = value => /^[1-9]\d*$/.test(String(value)) && Number.isSafeInteger(Number(value));
  const text = (key, fallback) => t(`tracking_general_ranking_${key}`, fallback);
  const setError = (target, message = '') => {
    target.textContent = message;
    target.classList.toggle('d-none', !message);
  };
  const filteredCompetitions = () => competitions.filter(competition =>
    (!categoryFilter.value || String(competition.categoryId) === categoryFilter.value)
    && (!styleFilter.value || String(competition.styleId) === styleFilter.value));
  const updateControls = () => {
    const visible = filteredCompetitions();
    const checkedCount = visible.filter(competition => selectedIds.has(competition.id)).length;
    categoryFilter.disabled = styleFilter.disabled = competitionsLoading || !competitions.length;
    competitionsRetry.disabled = competitionsLoading;
    selectAll.disabled = competitionsLoading || !visible.length;
    selectAll.checked = visible.length > 0 && checkedCount === visible.length;
    selectAll.indeterminate = checkedCount > 0 && checkedCount < visible.length;
    clear.disabled = competitionsLoading || !selectedIds.size;
    viewButton.disabled = competitionsLoading || rankingBusy || !competitions.some(competition => selectedIds.has(competition.id));
    element('SelectionCount').textContent = text('selected_count', '{count} competitions selected')
      .replace('{count}', String(selectedIds.size));
  };
  const renderCompetitionOptions = () => {
    competitionList.replaceChildren();
    const visible = filteredCompetitions();
    for (const competition of visible) {
      const label = document.createElement('label');
      label.className = 'tracking-ranking-competition-option';
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.className = 'form-check-input';
      input.value = String(competition.id);
      input.checked = selectedIds.has(competition.id);
      const names = document.createElement('span');
      names.className = 'tracking-ranking-competition-names';
      const category = document.createElement('span');
      category.className = 'tracking-ranking-competition-category';
      category.textContent = competition.categoryName;
      const style = document.createElement('span');
      style.className = 'tracking-ranking-competition-style';
      style.textContent = competition.styleName;
      names.append(category, style);
      const count = document.createElement('span');
      count.className = 'tracking-ranking-competition-count';
      const value = document.createElement('strong');
      value.textContent = String(competition.participants);
      const countLabel = document.createElement('span');
      countLabel.textContent = text('participants', 'Participants');
      count.append(value, countLabel);
      label.append(input, names, count);
      competitionList.appendChild(label);
    }
    menuStatus.textContent = !menuError.classList.contains('d-none') ? '' : competitionsLoading ? t('loading', 'Loading...')
      : !competitions.length ? text('no_competitions', 'No competitions are available for this event.')
      : !visible.length ? text('no_matches', 'No competitions match these filters.') : '';
    updateControls();
  };
  const populateFilter = (select, idKey, nameKey, allLabel) => {
    const selected = select.value;
    select.replaceChildren(new Option(allLabel, ''));
    const options = new Map(competitions.map(competition => [competition[idKey], competition[nameKey]]));
    for (const [id, name] of options) select.add(new Option(name, String(id)));
    select.value = options.has(Number(selected)) ? selected : '';
  };
  const showSelection = () => {
    selectionPanel.classList.remove('d-none');
    resultsPanel.classList.add('d-none');
    back.classList.add('d-none');
    retry.classList.add('d-none');
    element('CategoryName').textContent = '';
    renderCompetitionOptions();
  };

  async function request(path, eventId, signal) {
    if (!validId(eventId) || Number(getEvent()?.id) !== eventId) throw new Error(text('event_changed', 'The event is unavailable. Reopen the category selector.'));
    const response = await lumoraApiFetch(path, { cache: 'no-store', signal }, { auth: 'required', eventContext: 'current' });
    const data = await response.json().catch(() => null);
    if (Number(getEvent()?.id) !== eventId) throw new Error(text('event_changed', 'The event is unavailable. Reopen the category selector.'));
    if (!response.ok) throw new Error(data?.error || text('load_error', 'Unable to load the category ranking.'));
    return data;
  }

  async function loadCompetitions() {
    const version = ++menuVersion;
    const eventId = Number(getEvent()?.id);
    if (optionsEventId !== eventId) {
      selectedIds.clear();
      categoryFilter.value = styleFilter.value = '';
    }
    competitionsLoading = true;
    competitions = [];
    competitionList.replaceChildren();
    menuStatus.textContent = t('loading', 'Loading...');
    setError(menuError);
    competitionsRetry.classList.add('d-none');
    updateControls();
    try {
      const data = await request(`/api/competitions?event_id=${eventId}`, eventId);
      if (version !== menuVersion) return;
      if (!Array.isArray(data)) throw new Error(text('load_error', 'Unable to load the category ranking.'));
      const seen = new Set();
      competitions = data.filter(competition => {
        if (!validId(competition.id) || !validId(competition.category_id) || !validId(competition.style_id)
          || seen.has(Number(competition.id))) return false;
        seen.add(Number(competition.id));
        return true;
      }).map(competition => ({
        id: Number(competition.id), categoryId: Number(competition.category_id), styleId: Number(competition.style_id),
        categoryName: competition.category_name || `#${competition.category_id}`,
        styleName: competition.style_name || `#${competition.style_id}`,
        participants: Number.isSafeInteger(Number(competition.num_dancers)) && Number(competition.num_dancers) >= 0
          ? Number(competition.num_dancers) : '—'
      }));
      optionsEventId = eventId;
      for (const id of selectedIds) if (!seen.has(id)) selectedIds.delete(id);
      populateFilter(categoryFilter, 'categoryId', 'categoryName', t('tracking_filters_all_categories', 'All categories'));
      populateFilter(styleFilter, 'styleId', 'styleName', t('tracking_filters_all_styles', 'All styles'));
    } catch (failure) {
      if (version !== menuVersion) return;
      menuStatus.textContent = '';
      setError(menuError, failure.message || text('load_error', 'Unable to load the category ranking.'));
      competitionsRetry.classList.remove('d-none');
    } finally {
      if (version === menuVersion) {
        competitionsLoading = false;
        renderCompetitionOptions();
      }
    }
  }

  async function showRanking(context) {
    if (rankingBusy) return;
    if (!validId(context.eventId) || !Array.isArray(context.categoryIds) || !context.categoryIds.length
      || !context.categoryIds.every(validId)) {
      setError(menuError, text('select_required', 'Select at least one competition.'));
      return;
    }
    selection = context;
    const version = ++rankingVersion;
    controller = new AbortController();
    rankingBusy = true;
    updateControls();
    element('CategoryName').textContent = context.name;
    rows.replaceChildren();
    setError(error);
    notice.classList.add('d-none');
    empty.classList.add('d-none');
    tableWrap.classList.add('d-none');
    retry.classList.add('d-none');
    loading.classList.remove('d-none');
    body.setAttribute('aria-busy', 'true');
    selectionPanel.classList.add('d-none');
    resultsPanel.classList.remove('d-none');
    back.classList.remove('d-none');
    try {
      const params = new URLSearchParams({ event_id: String(context.eventId), categories_id: context.categoryIds.join(',') });
      const data = await request(`/api/competitions/general-ranking?${params}`, context.eventId, controller.signal);
      if (version !== rankingVersion) return;
      const returnedIds = Array.isArray(data?.categories_id) ? data.categories_id.map(Number) : [];
      if (Number(data?.event_id) !== context.eventId || returnedIds.length !== context.categoryIds.length
        || new Set(returnedIds).size !== returnedIds.length || !context.categoryIds.every(id => returnedIds.includes(id))
        || !Array.isArray(data.ranking) || !Array.isArray(data.pending_styles) || typeof data.is_provisional !== 'boolean') {
        throw new Error(text('load_error', 'Unable to load the category ranking.'));
      }
      notice.className = data.is_provisional ? 'alert alert-warning mb-3' : 'lm-status lm-status-success mb-3';
      notice.textContent = data.is_provisional
        ? text('provisional', 'Provisional ranking. Pending completion: {styles}.').replace('{styles}', data.pending_styles.map(style => style.style_name || `#${style.style_id}`).join(', '))
        : text('final', 'Final ranking');
      // Keep API positions and ordering, including configured ties and repeated participants across styles.
      data.ranking.forEach(item => {
        const row = rows.insertRow();
        [item.position, item.dancer_name, item.style_name, formatResultScore(item.total_score)].forEach((value, index) => {
          const cell = row.insertCell();
          cell.textContent = value ?? '—';
          if (index === 3) cell.className = 'text-end fw-semibold';
        });
      });
      empty.classList.toggle('d-none', data.ranking.length > 0);
      tableWrap.classList.toggle('d-none', data.ranking.length === 0);
    } catch (failure) {
      if (version !== rankingVersion) return;
      setError(error, failure.message || text('load_error', 'Unable to load the category ranking.'));
      retry.classList.remove('d-none');
    } finally {
      if (version === rankingVersion) {
        rankingBusy = false;
        loading.classList.add('d-none');
        body.setAttribute('aria-busy', 'false');
        updateControls();
      }
    }
  }

  button.addEventListener('click', () => {
    showSelection();
    modal.show();
    loadCompetitions();
  });
  [categoryFilter, styleFilter].forEach(select => select.addEventListener('change', renderCompetitionOptions));
  competitionList.addEventListener('change', event => {
    if (!event.target.matches('input[type="checkbox"]') || competitionsLoading) return;
    const id = Number(event.target.value);
    if (!competitions.some(competition => competition.id === id)) return;
    event.target.checked ? selectedIds.add(id) : selectedIds.delete(id);
    updateControls();
  });
  selectAll.addEventListener('change', () => {
    if (competitionsLoading) return;
    filteredCompetitions().forEach(competition => selectAll.checked ? selectedIds.add(competition.id) : selectedIds.delete(competition.id));
    renderCompetitionOptions();
  });
  clear.addEventListener('click', () => { selectedIds.clear(); renderCompetitionOptions(); });
  competitionsRetry.addEventListener('click', () => { if (!competitionsLoading) loadCompetitions(); });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (competitionsLoading || rankingBusy || !form.reportValidity()) return;
    const selected = competitions.filter(competition => selectedIds.has(competition.id));
    const eventId = Number(getEvent()?.id);
    if (!selected.length || !validId(eventId) || optionsEventId !== eventId) {
      setError(menuError, text('select_required', 'Select at least one competition.'));
      return;
    }
    showRanking({ eventId, competitionIds: selected.map(competition => competition.id),
      categoryIds: [...new Set(selected.map(competition => competition.categoryId))],
      name: selected.map(competition => `${competition.categoryName} · ${competition.styleName}`).join(', ') });
  });
  back.addEventListener('click', () => {
    rankingVersion++;
    controller?.abort();
    rankingBusy = false;
    body.setAttribute('aria-busy', 'false');
    showSelection();
    categoryFilter.focus();
  });
  retry.addEventListener('click', () => { if (selection) showRanking(selection); });
  modalElement.addEventListener('hide.bs.modal', () => {
    menuVersion++;
    rankingVersion++;
    controller?.abort();
    competitionsLoading = false;
    rankingBusy = false;
    body.setAttribute('aria-busy', 'false');
    updateControls();
  });
  modalElement.addEventListener('hidden.bs.modal', () => button.focus());
  updateControls();
}

function initClassificationExportOptions() {
  const exportBtn = document.getElementById('exportBtn');
  const modalEl = document.getElementById('classificationExportOptionsModal');
  const modalBody = document.getElementById('classificationExportOptionsBody');
  const exportExcelBtn = document.getElementById('classificationExportExcelBtn');
  const exportPdfBtn = document.getElementById('classificationExportPdfBtn');
  const exportButtons = [exportExcelBtn, exportPdfBtn].filter(Boolean);

  if (!exportBtn || !modalEl || !modalBody || exportButtons.length !== 2) return;

  const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
  exportButtons.forEach(button => {
    button.disabled = true;
  });

  exportBtn.addEventListener('click', async () => {
    if (exportBtn.disabled) return;

    const originalContent = exportBtn.innerHTML;
    exportBtn.disabled = true;
    exportBtn.innerHTML = `
      <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
      ${t('loading')}
    `;

    modalBody.innerHTML = `
      <div class="d-flex align-items-center justify-content-center py-4">
        <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
        <span>${t('loading')}</span>
      </div>
    `;
    exportButtons.forEach(button => {
      button.disabled = true;
    });

    modal.show();

    try {
      const eventId = getEvent()?.id;
      if (!eventId) {
        throw new Error(t('error_title'));
      }

      if (!Array.isArray(trackingUiState.sidebarCompetitions) || trackingUiState.sidebarCompetitions.length === 0) {
        await loadCompetitionSidebar();
      }

      const competitions = normalizeCompetitionExportOptions(trackingUiState.sidebarCompetitions);

      classificationExportState.competitions = competitions;
      classificationExportState.scope = 'FULL';
      classificationExportState.competitionIds = [];

      if (!competitions.length) {
        modalBody.innerHTML = `
          <div class="alert alert-info mb-0">
            ${escapeHtml(t('export_modal_no_options', 'No classification results are available to export.'))}
          </div>
        `;
        exportButtons.forEach(button => {
          button.disabled = true;
        });
        return;
      }

      renderClassificationExportOptions(competitions);
    } catch (error) {
      console.error('Error loading classification export options:', error);
      classificationExportState.competitions = [];
      classificationExportState.scope = 'FULL';
      classificationExportState.competitionIds = [];

      modalBody.innerHTML = `
        <div class="alert alert-danger mb-0">
          ${escapeHtml(error?.message || t('error_title'))}
        </div>
      `;
      exportButtons.forEach(button => {
        button.disabled = true;
      });
    } finally {
      exportBtn.innerHTML = originalContent;
      exportBtn.disabled = false;
    }
  });

  const handleClassificationExport = async (format, triggerButton) => {
    if (!triggerButton || triggerButton.disabled) return;

    const eventId = getEvent()?.id;
    if (!eventId) {
      showMessageModal(t('error_title'), t('error_title'));
      return;
    }

    const validationEl = modalBody.querySelector('#exportSelectionValidation');
    const competitionIds = classificationExportState.scope === 'FULL'
      ? classificationExportState.competitions.map(competition => competition.id)
      : [...classificationExportState.competitionIds];

    if (competitionIds.length === 0) {
      if (validationEl) {
        validationEl.textContent = t('export_modal_select_competition_validation', 'Select at least one competition to export.');
        validationEl.classList.remove('d-none');
      }
      return;
    }

    if (validationEl) {
      validationEl.textContent = '';
      validationEl.classList.add('d-none');
    }

    setButtonLoading(triggerButton, true, t('exporting', 'Exporting...'));
    exportButtons
      .filter(button => button !== triggerButton)
      .forEach(button => {
        button.disabled = true;
      });

    try {
      await exportClassificationResults(eventId, competitionIds, format);
      modal.hide();
    } catch (error) {
      console.error('Error exporting results:', error);
      showMessageModal(error?.message || t('error_title'), t('error_title'));
    } finally {
      setButtonLoading(triggerButton, false);
      const requiresSelection = classificationExportState.scope === 'SELECTED'
        && classificationExportState.competitionIds.length === 0;
      exportButtons.forEach(button => {
        button.disabled = requiresSelection;
      });
    }
  };

  exportExcelBtn.addEventListener('click', async () => {
    await handleClassificationExport('excel', exportExcelBtn);
  });

  exportPdfBtn.addEventListener('click', async () => {
    await handleClassificationExport('pdf', exportPdfBtn);
  });
}

function getClassificationExportSelection() {
  return {
    scope: classificationExportState.scope,
    competitionIds: classificationExportState.scope === 'FULL'
      ? classificationExportState.competitions.map(competition => competition.id)
      : [...classificationExportState.competitionIds]
  };
}

window.getClassificationExportSelection = getClassificationExportSelection;

function getCompetitionJudges(competition) {
  const directJudges = Array.isArray(competition?.judges) ? competition.judges.filter(Boolean) : [];
  if (directJudges.length) return directJudges;

  const judgesById = new Map();
  const dancers = Array.isArray(competition?.dancers) ? competition.dancers : [];
  dancers.forEach(dancer => {
    const votes = Array.isArray(dancer?.votes) ? dancer.votes : [];
    votes.forEach(vote => {
      const judge = vote?.judge;
      if (!judge || judge.id === undefined || judge.id === null) return;
      judgesById.set(String(judge.id), judge);
    });
  });

  return Array.from(judgesById.values());
}

function normalizeCompetitionCriteriaDetails(details, { respectVisibility = false } = {}) {
  const sourceDetails = Array.isArray(details) ? details : [];
  const shouldFilterByVisibility = respectVisibility
    && sourceDetails.some(detail => detail?.visible !== undefined && detail?.visible !== null);

  return sourceDetails
    .filter(detail => !shouldFilterByVisibility || parseJudgeFlag(detail?.visible))
    .map(detail => ({
      criteria_id: detail?.criteria_id,
      criteria_name: detail?.criteria_name || '',
      percentage: detail?.percentage,
      max_score: detail?.max_score
    }));
}

function getCompetitionCriteriaByJudge(competition, judges) {
  const criteriaByJudge = new Map();
  const dancers = Array.isArray(competition?.dancers) ? competition.dancers : [];
  const sourceDancer = dancers.find(dancer => Array.isArray(dancer?.votes) && dancer.votes.length) || null;
  const sourceVotes = Array.isArray(sourceDancer?.votes) ? sourceDancer.votes : [];

  judges.forEach((judge) => {
    const judgeId = String(judge?.id ?? '');
    const vote = sourceVotes.find(item => String(item?.judge?.id) === judgeId);
    criteriaByJudge.set(
      judgeId,
      normalizeCompetitionCriteriaDetails(vote?.details, { respectVisibility: true })
    );
  });

  return criteriaByJudge;
}

function isSameCriteriaReference(leftCriteria, rightCriteria) {
  if (!leftCriteria || !rightCriteria) return false;

  if (
    leftCriteria?.criteria_id !== undefined
    && leftCriteria?.criteria_id !== null
    && rightCriteria?.criteria_id !== undefined
    && rightCriteria?.criteria_id !== null
  ) {
    return leftCriteria.criteria_id === rightCriteria.criteria_id;
  }

  return String(leftCriteria?.criteria_name || '') === String(rightCriteria?.criteria_name || '');
}

function getCombinedCompetitionCriteria(criteriaByJudge) {
  const combinedCriteria = new Map();

  if (!(criteriaByJudge instanceof Map)) {
    return [];
  }

  criteriaByJudge.forEach((criteriaList) => {
    criteriaList.forEach((criteria) => {
      const criteriaKey = criteria?.criteria_id !== undefined && criteria?.criteria_id !== null
        ? `id:${criteria.criteria_id}`
        : `name:${String(criteria?.criteria_name || '')}`;

      if (!combinedCriteria.has(criteriaKey)) {
        combinedCriteria.set(criteriaKey, criteria);
      }
    });
  });

  return Array.from(combinedCriteria.values());
}

function findVoteDetailByCriteria(vote, criteriaRef) {
  const details = Array.isArray(vote?.details) ? vote.details : [];
  if (!details.length) return null;

  return details.find(detail => isSameCriteriaReference(detail, criteriaRef)) || null;
}

function formatVoteScore(score) {
  if (score === null || score === undefined || score === '') {
    return '-';
  }

  const numericValue = Number(score);
  if (Number.isFinite(numericValue) && (numericValue === 0 || numericValue === -1)) {
    return '-';
  }

  return escapeHtml(score);
}

function parseCriterionScore(score) {
  if (score === null || score === undefined || score === '') {
    return null;
  }

  const numericValue = Number(score);
  if (!Number.isFinite(numericValue) || numericValue === -1 || numericValue === 0) {
    return null;
  }

  return numericValue;
}

function formatVoteTotalScore(score) {
  if (score === null || score === undefined || score === '') {
    return '-';
  }

  const numericValue = Number(score);
  if (!Number.isFinite(numericValue)) {
    return escapeHtml(score);
  }
  if (numericValue === -1) {
    return '-';
  }

  if (getEvent()?.criteriaConfig === 'WITH_POR') {
    return escapeHtml(numericValue.toFixed(2));
  }

  return escapeHtml(formatResultScore(numericValue));
}

function formatCriteriaPercentageLabel(rawPercentage) {
  if (rawPercentage === null || rawPercentage === undefined || rawPercentage === '') {
    return '';
  }

  const normalizedValue = String(rawPercentage).trim();
  if (!normalizedValue) return '';

  if (normalizedValue.endsWith('%')) {
    return normalizedValue;
  }

  const numericValue = Number(normalizedValue);
  if (Number.isFinite(numericValue)) {
    return `${numericValue}%`;
  }

  return normalizedValue;
}

function formatCriteriaMaxScoreLabel(rawMaxScore) {
  if (rawMaxScore === null || rawMaxScore === undefined || rawMaxScore === '') {
    return '';
  }

  const normalizedValue = String(rawMaxScore).trim();
  if (!normalizedValue) return '';

  const numericValue = Number(normalizedValue);
  if (Number.isFinite(numericValue)) {
    return String(numericValue);
  }

  return normalizedValue;
}

function getCriteriaDisplayParts(rawName, rawPercentage, rawMaxScore) {
  const name = String(rawName || '');
  const percentageText = formatCriteriaPercentageLabel(rawPercentage);
  if (percentageText) {
    return {
      caption: `${name} (${percentageText})`,
      suffix: percentageText
    };
  }

  const maxScoreText = formatCriteriaMaxScoreLabel(rawMaxScore);
  if (maxScoreText) {
    return {
      caption: `${name} (Max: ${maxScoreText})`,
      suffix: `Max: ${maxScoreText}`
    };
  }

  return {
    caption: name,
    suffix: ''
  };
}

function getVoteStatusBadgeClass(status) {
  if (status === 'Completed') return 'success';
  if (status === 'Pending') return 'warning';
  if (status === 'Incompatible') return 'danger';
  if (status === 'Max Judges Voted') return 'danger';
  if (status === 'No Show') return 'noshown';
  if (status === 'Disqualified') return 'danger';
  return 'secondary';
}

function renderVoteStatusBadge(status, extraClasses = '') {
  const statusText = status ? escapeHtml(status) : '-';
  const badgeClass = getVoteStatusBadgeClass(status);
  const badgeClasses = ['badge', `bg-${badgeClass}`];
  if (extraClasses) {
    badgeClasses.push(extraClasses);
  }
  return `<span class="${badgeClasses.join(' ')}">${statusText}</span>`;
}

function voteHasComment(vote) {
  return vote?.has_comment === true || vote?.has_comments === true;
}

function voteHasFeedback(vote) {
  return vote?.has_feedback === true;
}

function renderVoteStatusIcons(vote) {
  const icons = [];

  if (voteHasComment(vote)) {
    const commentLabel = escapeHtml(t('comments', 'Comments'));
    icons.push(`
      <i
        class="bi bi-chat-left-text-fill tracking-vote-status-icon"
        title="${commentLabel}"
        aria-label="${commentLabel}"
      ></i>
    `);
  }

  if (voteHasFeedback(vote)) {
    const feedbackLabel = escapeHtml(t('feedback', 'Feedback'));
    icons.push(`
      <i
        class="bi bi-mic-fill tracking-vote-status-icon"
        title="${feedbackLabel}"
        aria-label="${feedbackLabel}"
      ></i>
    `);
  }

  if (!icons.length) return '';

  return `<span class="tracking-vote-status-icons">${icons.join('')}</span>`;
}

function shouldCollapseCriteriaByStatus(status) {
  return Boolean(status) && !['Completed', 'Pending'].includes(status);
}

function getCompetitionStatusBadgeInfo(status) {
  if (status === 'OPE') return { label: 'OPEN', className: 'bg-warning text-dark' };
  if (status === 'CLO') return { label: 'CLOSED', className: 'bg-danger' };
  if (status === 'FIN') return { label: 'FINISHED', className: 'bg-success' };
  if (status === 'PRO') return { label: 'IN PROGRESS', className: 'bg-primary' };
  return { label: status || '-', className: 'bg-secondary' };
}

function renderVotingDetailsModalTitle(competition) {
  const baseTitle = t('voting_details', 'Voting details');
  const titleParts = [competition?.category_name, competition?.style_name]
    .filter(Boolean)
    .map(value => escapeHtml(value));
  const titleText = titleParts.length
    ? `${escapeHtml(baseTitle)}: ${titleParts.join(' - ')}`
    : escapeHtml(baseTitle);

  const statusInfo = getCompetitionStatusBadgeInfo(competition?.status);
  return `${titleText} <span class="badge ${statusInfo.className} ms-2">${escapeHtml(statusInfo.label)}</span>`;
}

function buildVoteDetailsDomId(...parts) {
  return parts
    .flat()
    .map(part => String(part ?? '').trim())
    .filter(Boolean)
    .join('-')
    .replace(/[^a-zA-Z0-9_-]+/g, '-');
}

function getCompetitionVotingDetailsContext(competition) {
  const judges = getCompetitionJudges(competition);
  const criteriaByJudge = getCompetitionCriteriaByJudge(competition, judges);

  return {
    competition,
    judges,
    criteriaByJudge,
    criteria: getCombinedCompetitionCriteria(criteriaByJudge),
    dancers: Array.isArray(competition?.dancers) ? competition.dancers : [],
    showPenaltiesColumn: shouldShowTrackingPenaltyAction()
  };
}

function getCompetitionDancerKey(dancer) {
  const dancerId = dancer?.dancer_id ?? dancer?.id;
  return dancerId !== undefined && dancerId !== null ? String(dancerId) : '';
}

function getDancerVotes(dancer) {
  return Array.isArray(dancer?.votes) ? dancer.votes : [];
}

function getDancerVoteForJudge(dancer, judgeId) {
  return getDancerVotes(dancer).find(vote => String(vote?.judge?.id) === String(judgeId)) || null;
}

function parseRankingScore(score, { zeroIsNull = false } = {}) {
  if (score === null || score === undefined || score === '') {
    return null;
  }

  const numericValue = Number(score);
  if (!Number.isFinite(numericValue) || numericValue === -1) {
    return null;
  }
  if (zeroIsNull && numericValue === 0) {
    return null;
  }

  return numericValue;
}

function buildScoreRankingEntries(items, { getScore, getName, getTieBreaker } = {}) {
  const sourceItems = Array.isArray(items) ? items : [];
  const normalizedItems = sourceItems.map((item, index) => {
    const score = typeof getScore === 'function' ? getScore(item, index) : null;
    const tieBreaker = typeof getTieBreaker === 'function' ? getTieBreaker(item, index) : index;
    return {
      item,
      score,
      hasScore: score !== null,
      name: typeof getName === 'function' ? getName(item, index) : '',
      tieBreaker: Number.isFinite(Number(tieBreaker)) ? Number(tieBreaker) : index,
      originalIndex: index
    };
  });

  normalizedItems.sort((left, right) => {
    if (left.hasScore !== right.hasScore) {
      return left.hasScore ? -1 : 1;
    }
    if (left.hasScore && right.hasScore && left.score !== right.score) {
      return right.score - left.score;
    }
    if (left.tieBreaker !== right.tieBreaker) {
      return left.tieBreaker - right.tieBreaker;
    }
    const nameComparison = String(left.name || '').localeCompare(
      String(right.name || ''),
      undefined,
      { sensitivity: 'base' }
    );
    if (nameComparison !== 0) {
      return nameComparison;
    }
    return left.originalIndex - right.originalIndex;
  });

  const displayPositions = getDisplayPositionsByScore(
    normalizedItems,
    (entry) => entry.hasScore ? String(formatResultScore(entry.score)) : '__NO_SCORE__'
  );

  return normalizedItems.map((entry, index) => ({
    ...entry,
    displayPosition: displayPositions[index]
  }));
}

function renderVoteDetailsPositionBadge(position, className = 'bg-info') {
  const numericPosition = Number(position);
  if (!Number.isFinite(numericPosition) || numericPosition <= 0) {
    return '';
  }

  return `<span class="badge ${className} vote-details-dancer-badge">#${escapeHtml(numericPosition)}</span>`;
}

function renderVoteDetailsJudgeLabel(judge) {
  const reserveBadge = parseJudgeFlag(judge?.reserve)
    ? `<span class="badge bg-secondary ms-1" title="${t('judge_in_reserve')}">R</span>`
    : '';
  const headBadge = parseJudgeFlag(judge?.head)
    ? `<span class="badge bg-dark ms-1" title="${t('judge_is_head', 'Head Judge')}">H</span>`
    : '';

  return `${escapeHtml(judge?.name || '')}${reserveBadge}${headBadge}`;
}

function renderVoteDetailsSection(titleHtml, bodyHtml, subtitleHtml = '') {
  return `
    <section class="vote-details-section-card">
      <div class="vote-details-section-header">
        <div class="vote-details-section-title">${titleHtml}</div>
        ${subtitleHtml ? `<div class="vote-details-section-subtitle">${subtitleHtml}</div>` : ''}
      </div>
      <div class="vote-details-section-body">
        ${bodyHtml}
      </div>
    </section>
  `;
}

function renderVoteDetailsCompetitionHeader(context) {
  const competition = context?.competition || {};
  const titleParts = [competition?.category_name, competition?.style_name]
    .filter(Boolean)
    .map(value => escapeHtml(value));
  const statusInfo = getCompetitionStatusBadgeInfo(competition?.status);
  const title = titleParts.length ? titleParts.join(' - ') : escapeHtml(t('voting_details', 'Voting details'));
  return `
    <div class="vote-details-competition-heading">
      <span>${title}</span>
      <span class="badge ${statusInfo.className}">${escapeHtml(statusInfo.label)}</span>
    </div>
  `;
}

function renderCompetitionCriteriaLeadersSummary(competition, criteria, criteriaByJudge = null, instanceKey = 'default') {
  if (!Array.isArray(criteria) || !criteria.length) {
    return '';
  }

  const dancers = Array.isArray(competition?.dancers) ? competition.dancers : [];
  if (!dancers.length) {
    return '';
  }

  const criteriaRows = criteria.map((criteriaRef) => {
    const dancerScores = dancers.map((dancer) => {
      const votes = getDancerVotes(dancer);
      let dancerTotal = 0;
      let hasAnyScore = false;

      votes.forEach((vote) => {
        const judgeCriteria = criteriaByJudge instanceof Map
          ? (criteriaByJudge.get(String(vote?.judge?.id ?? '')) || [])
          : null;

        if (Array.isArray(judgeCriteria) && !judgeCriteria.some(item => isSameCriteriaReference(item, criteriaRef))) {
          return;
        }

        const detail = findVoteDetailByCriteria(vote, criteriaRef);
        const numericScore = parseCriterionScore(detail?.score);
        if (numericScore === null) return;
        dancerTotal += numericScore;
        hasAnyScore = true;
      });

      return {
        name: dancer?.dancer_name || t('dancer'),
        total: dancerTotal,
        hasAnyScore
      };
    });

    dancerScores.sort((a, b) => {
      if (a.hasAnyScore !== b.hasAnyScore) {
        return a.hasAnyScore ? -1 : 1;
      }
      if (a.hasAnyScore && b.hasAnyScore && a.total !== b.total) {
        return b.total - a.total;
      }
      return String(a.name || '').localeCompare(String(b.name || ''));
    });

    const criteriaName = escapeHtml(
      getCriteriaDisplayParts(
        criteriaRef?.criteria_name || t('criteria', 'Criteria'),
        criteriaRef?.percentage,
        criteriaRef?.max_score
      ).caption
    );
    const rankingText = dancerScores.length
      ? dancerScores.map((entry) => {
        const dancerName = escapeHtml(entry?.name || t('dancer'));
        const scoreText = entry.hasAnyScore ? formatVoteTotalScore(entry.total) : '-';
        return `${dancerName} <span class="text-muted">(${scoreText})</span>`;
      }).join(', ')
      : '-';

    return `
      <div class="vote-details-criteria-leader-item">
        <span class="vote-details-criteria-leader-name">${criteriaName}:</span>
        <span class="vote-details-criteria-leader-value">${rankingText}</span>
      </div>
    `;
  }).join('');

  const accordionId = buildVoteDetailsDomId('voteDetailsCriteriaLeadersAccordion', instanceKey);
  const headerId = buildVoteDetailsDomId('voteDetailsCriteriaLeadersHeader', instanceKey);
  const collapseId = buildVoteDetailsDomId('voteDetailsCriteriaLeadersCollapse', instanceKey);

  return `
    <div class="vote-details-criteria-leaders">
      <div class="accordion" id="${accordionId}">
        <div class="accordion-item vote-details-criteria-leaders-accordion-item">
          <h2 class="accordion-header" id="${headerId}">
            <button class="accordion-button collapsed vote-details-criteria-leaders-title" type="button" data-bs-toggle="collapse" data-bs-target="#${collapseId}" aria-expanded="false" aria-controls="${collapseId}">
              ${t('top_by_criteria', 'Top score by criteria')}
            </button>
          </h2>
          <div id="${collapseId}" class="accordion-collapse collapse" aria-labelledby="${headerId}" data-bs-parent="#${accordionId}">
            <div class="accordion-body vote-details-criteria-leaders-list">
              ${criteriaRows}
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}

function renderVoteDetailsEmptyState(message = t('no_data')) {
  return `<div class="alert alert-info mb-0">${escapeHtml(message)}</div>`;
}

function renderVoteDetailsFooter(showCriteria = false, showToggle = true) {
  const toggleButton = showToggle
    ? `
      <button
        type="button"
        class="btn btn-outline-primary btn-sm btn-toggle-vote-details"
        data-show-criteria="${showCriteria ? '1' : '0'}"
        aria-pressed="${showCriteria ? 'true' : 'false'}">
        ${showCriteria ? t('hide_vote_details', 'Hide voting details') : t('show_vote_details', 'Show voting details')}
      </button>
    `
    : '';

  return `
    ${toggleButton}
    <button type="button" class="btn btn-secondary btn-sm ms-auto" data-bs-dismiss="modal">${t('close')}</button>
  `;
}

function getActiveVoteDetailsTabPane(container) {
  if (!container) return null;
  return container.querySelector('.vote-details-tab-pane.active.show')
    || container.querySelector('.vote-details-tab-pane.active')
    || null;
}

function syncVoteDetailsFooter(modalBody, modalFooter) {
  if (!modalFooter) return;

  const activePane = getActiveVoteDetailsTabPane(modalBody);
  if (!activePane) {
    modalFooter.innerHTML = renderVoteDetailsFooter(false, false);
    return;
  }

  const showCriteria = activePane.classList.contains('vote-details-show-criteria');
  const showToggle = activePane.dataset.showToggle === '1';
  modalFooter.innerHTML = renderVoteDetailsFooter(showCriteria, showToggle);
}

function setVoteDetailsCriteriaVisibility(tabPane, modalFooter, showCriteria) {
  if (!tabPane) {
    if (modalFooter) {
      modalFooter.innerHTML = renderVoteDetailsFooter(false, false);
    }
    return;
  }

  tabPane.classList.toggle('vote-details-show-criteria', Boolean(showCriteria));
  tabPane.dataset.showCriteria = showCriteria ? '1' : '0';
  tabPane.querySelectorAll('.vote-details-judge-group-head').forEach((headerCell) => {
    const expandedSpan = Number(headerCell.dataset.colspanExpanded || headerCell.colSpan || 1);
    headerCell.colSpan = showCriteria ? expandedSpan : 1;
  });

  if (modalFooter) {
    const showToggle = tabPane.dataset.showToggle === '1';
    modalFooter.innerHTML = renderVoteDetailsFooter(showCriteria, showToggle);
  }
}

function renderCompetitionVotingMatrixTable(context, options = {}) {
  const judges = Array.isArray(options.judges) && options.judges.length
    ? options.judges
    : context.judges;
  const dancers = Array.isArray(options.dancers)
    ? options.dancers
    : context.dancers;
  const showPenaltiesColumn = options.showPenaltiesColumn ?? context.showPenaltiesColumn;
  const criteriaLeadersSummary = options.showCriteriaLeadersSummary
    ? renderCompetitionCriteriaLeadersSummary(
      context.competition,
      context.criteria,
      context.criteriaByJudge,
      options.instanceKey || 'default'
    )
    : '';

  if (!judges.length || !dancers.length) {
    return renderVoteDetailsEmptyState();
  }

  const getBadgeHtml = typeof options.getBadgeHtml === 'function'
    ? options.getBadgeHtml
    : (dancer) => renderVoteDetailsPositionBadge(dancer?.position, 'bg-info');

  const staticColumnsCount = showPenaltiesColumn ? 3 : 2;
  const detailCols = judges.map((judge) => {
    const judgeCriteria = context.criteriaByJudge.get(String(judge?.id)) || [];
    if (!judgeCriteria.length) {
      return '<col class="vote-details-col-judge-total">';
    }

    const criteriaCols = new Array(judgeCriteria.length)
      .fill('<col class="vote-details-col-criteria vote-details-criteria-col">')
      .join('');
    return `${criteriaCols}<col class="vote-details-col-judge-total">`;
  }).join('');

  const judgeHeaderCells = judges.map((judge) => {
    const judgeCriteria = context.criteriaByJudge.get(String(judge?.id)) || [];
    const detailColumnsPerJudge = judgeCriteria.length > 0 ? (judgeCriteria.length + 1) : 1;
    return `
      <th class="text-center vote-details-judge-group-head" colspan="${detailColumnsPerJudge}" data-colspan-expanded="${detailColumnsPerJudge}">
        ${renderVoteDetailsJudgeLabel(judge)}
      </th>
    `;
  }).join('');

  const criteriaHeaderCells = judges.map((judge) => {
    const judgeCriteria = context.criteriaByJudge.get(String(judge?.id)) || [];
    if (!judgeCriteria.length) {
      return `<th class="text-center vote-details-criteria-head vote-details-judge-total-head">${t('total')}</th>`;
    }

    const criteriaHeads = judgeCriteria.map(item => {
      const rawName = item?.criteria_name || '';
      const { caption, suffix } = getCriteriaDisplayParts(rawName, item?.percentage, item?.max_score);
      const captionEscaped = escapeHtml(caption);
      const nameEscaped = escapeHtml(rawName);
      const suffixEscaped = escapeHtml(suffix);
      return `
        <th class="text-center vote-details-criteria-head vote-details-criteria-col" title="${captionEscaped}">
          <span class="vote-details-criteria-caption">
            <span class="vote-details-criteria-name">${nameEscaped}</span>
            ${suffix ? `<span class="vote-details-criteria-percentage">${suffixEscaped}</span>` : ''}
          </span>
        </th>
      `;
    }).join('');

    return `
      ${criteriaHeads}
      <th class="text-center vote-details-criteria-head vote-details-judge-total-head" title="${t('total')}">${t('total')}</th>
    `;
  }).join('');

  const rows = dancers.map((dancer, index) => {
    const dancerName = escapeHtml(dancer?.dancer_name || '');
    const badgeHtml = getBadgeHtml(dancer, index);
    const dancerTotalScore = formatVoteTotalScore(dancer?.total_score);
    const parsedTotalPenalties = Number(dancer?.total_penalties);
    const totalPenaltiesValue = Number.isFinite(parsedTotalPenalties) ? parsedTotalPenalties : 0;
    const dancerPenaltiesScore = escapeHtml(formatResultScore(totalPenaltiesValue));

    const judgeCells = judges.map((judge) => {
      const vote = getDancerVoteForJudge(dancer, judge?.id);
      const judgeCriteria = context.criteriaByJudge.get(String(judge?.id)) || [];
      if (!vote) {
        if (!judgeCriteria.length) {
          return '<td class="vote-details-cell vote-details-score-cell vote-details-judge-total-cell text-muted">-</td>';
        }
        const emptyCriteriaCells = new Array(judgeCriteria.length)
          .fill('<td class="vote-details-cell vote-details-score-cell text-muted vote-details-criteria-col">-</td>')
          .join('');
        return `${emptyCriteriaCells}<td class="vote-details-cell vote-details-score-cell vote-details-judge-total-cell text-muted">-</td>`;
      }

      const statusTitle = escapeHtml(vote?.status || '');
      if (!judgeCriteria.length) {
        const score = formatVoteTotalScore(vote?.total);
        if (shouldCollapseCriteriaByStatus(vote?.status)) {
          return `<td class="vote-details-cell vote-details-score-cell vote-details-judge-total-cell" title="${statusTitle}">${renderVoteStatusBadge(vote?.status)}</td>`;
        }
        return `<td class="vote-details-cell vote-details-score-cell vote-details-judge-total-cell" title="${statusTitle}">${score}</td>`;
      }

      if (shouldCollapseCriteriaByStatus(vote?.status)) {
        const judgeTotalScore = formatVoteTotalScore(vote?.total);
        return `
          <td class="vote-details-cell vote-details-status-cell vote-details-criteria-col" colspan="${judgeCriteria.length}" title="${statusTitle}">
            ${renderVoteStatusBadge(vote?.status)}
          </td>
          <td class="vote-details-cell vote-details-score-cell vote-details-judge-total-cell" title="${statusTitle}">${judgeTotalScore}</td>
        `;
      }

      const criteriaCells = judgeCriteria.map(criteriaRef => {
        const detail = findVoteDetailByCriteria(vote, criteriaRef);
        const score = formatVoteScore(detail?.score);
        return `<td class="vote-details-cell vote-details-score-cell vote-details-criteria-col" title="${statusTitle}">${score}</td>`;
      }).join('');

      const judgeTotalScore = formatVoteTotalScore(vote?.total);
      return `${criteriaCells}<td class="vote-details-cell vote-details-score-cell vote-details-judge-total-cell" title="${statusTitle}">${judgeTotalScore}</td>`;
    }).join('');

    return `
      <tr>
        <th scope="row" class="text-start vote-details-sticky-col">
          <div class="vote-details-dancer-cell">
            <span class="vote-details-dancer-name" title="${dancerName}">${dancerName}</span>
            ${badgeHtml}
          </div>
        </th>
        <td class="vote-details-cell vote-details-score-cell vote-details-dancer-total-cell">${dancerTotalScore}</td>
        ${showPenaltiesColumn ? `<td class="vote-details-cell vote-details-score-cell vote-details-dancer-total-cell">${dancerPenaltiesScore}</td>` : ''}
        ${judgeCells}
      </tr>
    `;
  }).join('');

  return `
    ${criteriaLeadersSummary}
    <div class="vote-details-scroll-group">
      <div class="vote-details-scrollbar-top" aria-hidden="true">
        <div class="vote-details-scrollbar-spacer"></div>
      </div>
      <div class="vote-details-table-wrap">
        <table class="table table-bordered align-middle text-center vote-details-table mb-0" data-static-cols="${staticColumnsCount}">
          <colgroup>
            <col class="vote-details-col-dancer">
            <col class="vote-details-col-dancer-total">
            ${showPenaltiesColumn ? '<col class="vote-details-col-dancer-total">' : ''}
            ${detailCols}
          </colgroup>
          <thead class="table-light">
            <tr>
              <th class="text-start vote-details-sticky-col" rowspan="2">${t('dancer')}</th>
              <th class="text-center vote-details-total-head" rowspan="2">${t('total')}</th>
              ${showPenaltiesColumn ? `<th class="text-center vote-details-total-head" rowspan="2">Penal.</th>` : ''}
              ${judgeHeaderCells}
            </tr>
            <tr>
              ${criteriaHeaderCells}
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

function renderParticipationVoteDetailsView(context) {
  return renderCompetitionVotingMatrixTable(context, {
    instanceKey: buildVoteDetailsDomId('participation', context.competition?.id ?? context.competition?.category_id ?? 'competition'),
    getBadgeHtml: (dancer) => renderVoteDetailsPositionBadge(dancer?.position, 'bg-info')
  });
}

function getOfficialTotalVoteDetailsRanking(context) {
  const officialResults = Array.isArray(context?.officialResults) ? context.officialResults : [];
  if (!officialResults.length) {
    return null;
  }

  const officialDisplayPositions = getResultsDisplayPositions(officialResults);
  const officialPositionByDancerId = new Map();
  const dancerById = new Map();

  context.dancers.forEach((dancer) => {
    const dancerKey = getCompetitionDancerKey(dancer);
    if (dancerKey) {
      dancerById.set(dancerKey, dancer);
    }
  });

  const orderedDancers = [];
  officialResults.forEach((result, index) => {
    const dancerKey = getCompetitionDancerKey(result);
    if (!dancerKey) return;

    officialPositionByDancerId.set(dancerKey, officialDisplayPositions[index]);
    const dancer = dancerById.get(dancerKey);
    if (!dancer) return;

    orderedDancers.push(dancer);
    dancerById.delete(dancerKey);
  });

  if (!orderedDancers.length) {
    return null;
  }

  const fallbackRankingEntries = buildScoreRankingEntries(context.dancers, {
    getScore: (dancer) => parseRankingScore(dancer?.total_score),
    getName: (dancer) => dancer?.dancer_name || t('dancer'),
    getTieBreaker: (dancer, index) => {
      const numericPosition = Number(dancer?.position);
      return Number.isFinite(numericPosition) ? numericPosition : index;
    }
  });

  const fallbackPositionByDancerId = new Map(
    fallbackRankingEntries.map((entry) => [getCompetitionDancerKey(entry.item), entry.displayPosition])
  );

  return {
    dancers: [...orderedDancers, ...Array.from(dancerById.values())],
    positionByDancerId: officialPositionByDancerId,
    fallbackPositionByDancerId
  };
}

function renderTotalVoteDetailsView(context) {
  const officialRanking = getOfficialTotalVoteDetailsRanking(context);
  if (officialRanking) {
    return renderCompetitionVotingMatrixTable(context, {
      dancers: officialRanking.dancers,
      instanceKey: buildVoteDetailsDomId('total', context.competition?.id ?? context.competition?.category_id ?? 'competition'),
      getBadgeHtml: (dancer) => {
        const dancerKey = getCompetitionDancerKey(dancer);
        const displayPosition = officialRanking.positionByDancerId.get(dancerKey)
          ?? officialRanking.fallbackPositionByDancerId.get(dancerKey);
        return renderVoteDetailsPositionBadge(displayPosition, 'bg-success');
      }
    });
  }

  const rankingEntries = buildScoreRankingEntries(context.dancers, {
    getScore: (dancer) => parseRankingScore(dancer?.total_score),
    getName: (dancer) => dancer?.dancer_name || t('dancer'),
    getTieBreaker: (dancer, index) => {
      const numericPosition = Number(dancer?.position);
      return Number.isFinite(numericPosition) ? numericPosition : index;
    }
  });

  return renderCompetitionVotingMatrixTable(context, {
    dancers: rankingEntries.map(entry => entry.item),
    instanceKey: buildVoteDetailsDomId('total', context.competition?.id ?? context.competition?.category_id ?? 'competition'),
    getBadgeHtml: (_dancer, index) => renderVoteDetailsPositionBadge(
      rankingEntries[index]?.displayPosition,
      'bg-success'
    )
  });
}

function renderJudgeVoteDetailsView(context) {
  if (!context.judges.length || !context.dancers.length) {
    return renderVoteDetailsEmptyState();
  }

  return context.judges.map((judge) => {
    const rankingEntries = buildScoreRankingEntries(context.dancers, {
      getScore: (dancer) => parseRankingScore(getDancerVoteForJudge(dancer, judge?.id)?.total),
      getName: (dancer) => dancer?.dancer_name || t('dancer'),
      getTieBreaker: (_dancer, index) => index
    });

    const tableHtml = renderCompetitionVotingMatrixTable(context, {
      judges: [judge],
      dancers: rankingEntries.map(entry => entry.item),
      showPenaltiesColumn: false,
      instanceKey: buildVoteDetailsDomId('judge', judge?.id, context.competition?.id ?? context.competition?.category_id ?? 'competition'),
      getBadgeHtml: (_dancer, index) => renderVoteDetailsPositionBadge(
        rankingEntries[index]?.displayPosition,
        'bg-warning text-dark'
      )
    });

    return renderVoteDetailsSection(
      renderVoteDetailsJudgeLabel(judge),
      tableHtml
    );
  }).join('');
}

function getJudgesForCriteria(context, criteriaRef) {
  return context.judges.filter((judge) => {
    const judgeCriteria = context.criteriaByJudge.get(String(judge?.id)) || [];
    return judgeCriteria.some(item => isSameCriteriaReference(item, criteriaRef));
  });
}

function getDancerCriteriaTotalScore(dancer, judges, criteriaRef) {
  let total = 0;
  let hasAnyScore = false;

  judges.forEach((judge) => {
    const vote = getDancerVoteForJudge(dancer, judge?.id);
    const detail = findVoteDetailByCriteria(vote, criteriaRef);
    const numericScore = parseCriterionScore(detail?.score);
    if (numericScore === null) return;
    total += numericScore;
    hasAnyScore = true;
  });

  return hasAnyScore ? total : null;
}

function renderCompetitionCriteriaRankingSection(context, criteriaRef, index) {
  const judges = getJudgesForCriteria(context, criteriaRef);
  if (!judges.length) {
    return '';
  }

  const rankingEntries = buildScoreRankingEntries(context.dancers, {
    getScore: (dancer) => getDancerCriteriaTotalScore(dancer, judges, criteriaRef),
    getName: (dancer) => dancer?.dancer_name || t('dancer'),
    getTieBreaker: (_dancer, itemIndex) => itemIndex
  });

  const rows = rankingEntries.map((entry) => {
    const dancer = entry.item;
    const dancerName = escapeHtml(dancer?.dancer_name || '');
    const totalScore = entry.hasScore ? formatVoteTotalScore(entry.score) : '-';
    const judgeCells = judges.map((judge) => {
      const vote = getDancerVoteForJudge(dancer, judge?.id);
      if (!vote) {
        return '<td class="vote-details-cell vote-details-score-cell text-muted">-</td>';
      }

      const statusTitle = escapeHtml(vote?.status || '');
      const detail = findVoteDetailByCriteria(vote, criteriaRef);
      const numericScore = parseCriterionScore(detail?.score);
      if (numericScore !== null) {
        return `<td class="vote-details-cell vote-details-score-cell" title="${statusTitle}">${formatVoteScore(detail?.score)}</td>`;
      }
      if (shouldCollapseCriteriaByStatus(vote?.status)) {
        return `<td class="vote-details-cell vote-details-score-cell" title="${statusTitle}">${renderVoteStatusBadge(vote?.status)}</td>`;
      }
      return `<td class="vote-details-cell vote-details-score-cell text-muted" title="${statusTitle}">-</td>`;
    }).join('');

    return `
      <tr>
        <th scope="row" class="text-start vote-details-sticky-col">
          <div class="vote-details-dancer-cell">
            <span class="vote-details-dancer-name" title="${dancerName}">${dancerName}</span>
            ${renderVoteDetailsPositionBadge(entry.displayPosition, 'bg-danger')}
          </div>
        </th>
        <td class="vote-details-cell vote-details-score-cell vote-details-dancer-total-cell">${totalScore}</td>
        ${judgeCells}
      </tr>
    `;
  }).join('');

  const detailParts = getCriteriaDisplayParts(
    criteriaRef?.criteria_name || t('criteria', 'Criteria'),
    criteriaRef?.percentage,
    criteriaRef?.max_score
  );
  const titleHtml = escapeHtml(detailParts.caption);
  const subtitleHtml = `${judges.length} ${escapeHtml(t('judges', 'Judges'))}`;

  const tableHtml = `
    <div class="vote-details-scroll-group">
      <div class="vote-details-scrollbar-top" aria-hidden="true">
        <div class="vote-details-scrollbar-spacer"></div>
      </div>
      <div class="vote-details-table-wrap">
        <table class="table table-bordered align-middle text-center vote-details-table mb-0" data-static-cols="2">
          <colgroup>
            <col class="vote-details-col-dancer">
            <col class="vote-details-col-dancer-total">
            ${judges.map(() => '<col class="vote-details-col-judge-total">').join('')}
          </colgroup>
          <thead class="table-light">
            <tr>
              <th class="text-start vote-details-sticky-col">${t('dancer')}</th>
              <th class="text-center vote-details-total-head">${t('total')}</th>
              ${judges.map(judge => `<th class="text-center vote-details-total-head">${renderVoteDetailsJudgeLabel(judge)}</th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    </div>
  `;

  return renderVoteDetailsSection(titleHtml, tableHtml, subtitleHtml);
}

function renderCriteriaVoteDetailsView(context) {
  if (!context.criteria.length || !context.dancers.length) {
    return renderVoteDetailsEmptyState();
  }

  return context.criteria
    .map((criteriaRef, index) => renderCompetitionCriteriaRankingSection(context, criteriaRef, index))
    .filter(Boolean)
    .join('');
}

function renderVoteDetailsViewByTab(context, tabKey) {
  if (tabKey === 'participation') {
    return renderParticipationVoteDetailsView(context);
  }
  if (tabKey === 'total') {
    return renderTotalVoteDetailsView(context);
  }
  if (tabKey === 'judge') {
    return renderJudgeVoteDetailsView(context);
  }
  if (tabKey === 'criteria') {
    return renderCriteriaVoteDetailsView(context);
  }
  return renderVoteDetailsEmptyState();
}

function getVoteDetailsTabDefinitions() {
  return [
    {
      key: 'participation',
      label: t('voting_details_tab_participation', 'Participation order'),
      showToggle: true
    },
    {
      key: 'total',
      label: t('voting_details_tab_total', 'Total ranking'),
      showToggle: true
    },
    {
      key: 'judge',
      label: t('voting_details_tab_judge', 'Ranking by judge'),
      showToggle: true
    },
    {
      key: 'criteria',
      label: t('voting_details_tab_criteria', 'Ranking by criteria'),
      showToggle: false
    }
  ];
}

function renderVoteDetailsCompetitionBlock(context, innerHtml, showHeader = false) {
  return `
    <div class="vote-details-competition-block">
      ${showHeader ? renderVoteDetailsCompetitionHeader(context) : ''}
      ${innerHtml}
    </div>
  `;
}

function renderCompetitionVoteDetailsTabs(contexts) {
  const tabDefinitions = getVoteDetailsTabDefinitions();
  const showCompetitionHeaders = contexts.length > 1;

  const navHtml = tabDefinitions.map((tab, index) => {
    const tabId = buildVoteDetailsDomId('voteDetailsTab', tab.key);
    const paneId = buildVoteDetailsDomId('voteDetailsPane', tab.key);
    return `
      <li class="nav-item" role="presentation">
        <button
          class="nav-link ${index === 0 ? 'active' : ''} vote-details-tab-trigger"
          id="${tabId}"
          data-bs-toggle="tab"
          data-bs-target="#${paneId}"
          type="button"
          role="tab"
          aria-controls="${paneId}"
          aria-selected="${index === 0 ? 'true' : 'false'}">
          ${escapeHtml(tab.label)}
        </button>
      </li>
    `;
  }).join('');

  const panesHtml = tabDefinitions.map((tab, index) => {
    const paneId = buildVoteDetailsDomId('voteDetailsPane', tab.key);
    const paneContent = contexts.map((context) => (
      renderVoteDetailsCompetitionBlock(
        context,
        renderVoteDetailsViewByTab(context, tab.key),
        showCompetitionHeaders
      )
    )).join('');

    return `
      <div
        class="tab-pane fade vote-details-tab-pane ${index === 0 ? 'show active' : ''}"
        id="${paneId}"
        role="tabpanel"
        aria-labelledby="${buildVoteDetailsDomId('voteDetailsTab', tab.key)}"
        data-show-toggle="${tab.showToggle ? '1' : '0'}"
        data-show-criteria="0">
        ${paneContent}
      </div>
    `;
  }).join('');

  return `
    <div class="vote-details-tabs">
      <ul class="nav nav-tabs vote-details-tab-nav" role="tablist">
        ${navHtml}
      </ul>
      <div class="tab-content pt-3">
        ${panesHtml}
      </div>
    </div>
  `;
}

function initVoteDetailsScrollSync(container) {
  if (!container) return;

  const groups = container.querySelectorAll('.vote-details-scroll-group');
  groups.forEach(group => {
    const topBar = group.querySelector('.vote-details-scrollbar-top');
    const spacer = group.querySelector('.vote-details-scrollbar-spacer');
    const tableWrap = group.querySelector('.vote-details-table-wrap');
    const tableEl = group.querySelector('.vote-details-table');
    if (!topBar || !spacer || !tableWrap || !tableEl) return;

    const updateScrollbar = () => {
      spacer.style.width = `${tableWrap.scrollWidth}px`;
      const hasHorizontalOverflow = tableWrap.scrollWidth > (tableWrap.clientWidth + 1);
      topBar.style.display = hasHorizontalOverflow ? 'block' : 'none';
      if (hasHorizontalOverflow) {
        topBar.scrollLeft = tableWrap.scrollLeft;
      }

      const firstHeaderRow = tableEl.querySelector('thead tr:first-child');
      if (firstHeaderRow) {
        const rowHeight = Math.ceil(firstHeaderRow.getBoundingClientRect().height);
        tableEl.style.setProperty('--vote-details-header-second-row-top', `${rowHeight}px`);
      }
    };

    if (!group.dataset.scrollSyncBound) {
      let syncingFromTop = false;
      let syncingFromTable = false;

      topBar.addEventListener('scroll', () => {
        if (syncingFromTable) return;
        syncingFromTop = true;
        tableWrap.scrollLeft = topBar.scrollLeft;
        syncingFromTop = false;
      });

      tableWrap.addEventListener('scroll', () => {
        if (syncingFromTop) return;
        syncingFromTable = true;
        topBar.scrollLeft = tableWrap.scrollLeft;
        syncingFromTable = false;
      });

      group.dataset.scrollSyncBound = '1';
    }

    updateScrollbar();
    requestAnimationFrame(updateScrollbar);
  });
}

function initVoteDetailsGridHover(container) {
  if (!container) return;

  const clearHover = (table) => {
    table.querySelectorAll('.vote-details-hover-row').forEach(row => row.classList.remove('vote-details-hover-row'));
    table.querySelectorAll('.vote-details-hover-col').forEach(cell => cell.classList.remove('vote-details-hover-col'));
    table._hoverColStart = null;
    table._hoverColEnd = null;
    table._hoverRowEl = null;
  };

  const getCellRange = (cell) => {
    if (!cell || !cell.parentElement) {
      return { start: 0, end: 0 };
    }

    let start = 0;
    const siblings = Array.from(cell.parentElement.children);
    for (const sibling of siblings) {
      if (sibling === cell) break;
      start += Number(sibling.colSpan || 1);
    }

    const span = Math.max(1, Number(cell.colSpan || 1));
    return {
      start,
      end: start + span - 1
    };
  };

  const rangesOverlap = (startA, endA, startB, endB) => {
    return startA <= endB && startB <= endA;
  };

  const highlightColumnRange = (table, colStart, colEnd) => {
    const firstHeaderRow = table.querySelector('thead tr:first-child');
    const secondHeaderRow = table.querySelector('thead tr:nth-child(2)');
    const staticCols = Number(table.dataset.staticCols || 1);

    if (firstHeaderRow) {
      for (let colIndex = colStart; colIndex <= colEnd; colIndex++) {
        if (colIndex < staticCols) {
          const staticHead = firstHeaderRow.cells[colIndex];
          if (staticHead) staticHead.classList.add('vote-details-hover-col');
        }
      }
    }

    if (secondHeaderRow) {
      for (let colIndex = colStart; colIndex <= colEnd; colIndex++) {
        if (colIndex >= staticCols) {
          const criteriaHead = secondHeaderRow.cells[colIndex - staticCols];
          if (criteriaHead) criteriaHead.classList.add('vote-details-hover-col');
        }
      }
    }

    if (firstHeaderRow && colEnd >= staticCols) {
      let currentStart = staticCols;
      const headerCells = Array.from(firstHeaderRow.cells).filter((cell, idx) => idx >= staticCols);
      for (const headerCell of headerCells) {
        const span = Number(headerCell.colSpan || 1);
        const groupStart = currentStart;
        const groupEnd = currentStart + span - 1;
        if (rangesOverlap(colStart, colEnd, groupStart, groupEnd)) {
          headerCell.classList.add('vote-details-hover-col');
        }
        currentStart += span;
      }
    }

    table.querySelectorAll('tbody tr').forEach(row => {
      Array.from(row.children).forEach((rowCell) => {
        const { start, end } = getCellRange(rowCell);
        if (rangesOverlap(colStart, colEnd, start, end)) {
          rowCell.classList.add('vote-details-hover-col');
        }
      });
    });
  };

  container.querySelectorAll('.vote-details-table').forEach(table => {
    if (table.dataset.hoverBound === '1') return;

    table.addEventListener('mousemove', (event) => {
      const cell = event.target.closest('tbody td, tbody th');
      if (!cell || !table.contains(cell)) {
        clearHover(table);
        return;
      }

      const row = cell.parentElement;
      const cellRange = getCellRange(cell);
      if (
        table._hoverRowEl === row &&
        table._hoverColStart === cellRange.start &&
        table._hoverColEnd === cellRange.end
      ) {
        return;
      }

      clearHover(table);
      row.classList.add('vote-details-hover-row');
      highlightColumnRange(table, cellRange.start, cellRange.end);
      table._hoverRowEl = row;
      table._hoverColStart = cellRange.start;
      table._hoverColEnd = cellRange.end;
    });

    table.addEventListener('mouseleave', () => clearHover(table));
    table.dataset.hoverBound = '1';
  });
}

function adjustVoteDetailsModalWidth(modalEl, modalBody) {
  const dialogEl = modalEl?.querySelector('.modal-dialog');
  if (!dialogEl) return;

  dialogEl.style.maxWidth = '';
}

function scheduleVoteDetailsModalWidthAdjustment(modalEl, modalBody) {
  adjustVoteDetailsModalWidth(modalEl, modalBody);
  requestAnimationFrame(() => adjustVoteDetailsModalWidth(modalEl, modalBody));
  setTimeout(() => adjustVoteDetailsModalWidth(modalEl, modalBody), 0);
  setTimeout(() => adjustVoteDetailsModalWidth(modalEl, modalBody), 120);
}

function refreshVoteDetailsActivePane(modalEl, modalBody) {
  if (!modalBody) return;
  const activePane = getActiveVoteDetailsTabPane(modalBody) || modalBody;
  const footerEl = modalEl?.querySelector('.modal-footer');
  if (activePane.classList?.contains('vote-details-tab-pane')) {
    setVoteDetailsCriteriaVisibility(activePane, footerEl, activePane.dataset.showCriteria === '1');
  } else {
    syncVoteDetailsFooter(modalBody, footerEl);
  }
  initVoteDetailsScrollSync(activePane);
  initVoteDetailsGridHover(activePane);
  scheduleVoteDetailsModalWidthAdjustment(modalEl, modalBody);
}

async function showCompetitionVotingDetails(categoryId, styleId) {
  if (!categoryId || !styleId) return;

  const requestKey = `${categoryId}-${styleId}`;
  if (competitionDetailsInFlight.has(requestKey)) return;
  competitionDetailsInFlight.add(requestKey);

  const modalEl = document.getElementById('voteDetailsModal');
  const modalBody = document.getElementById('voteDetailsBody');
  const modalTitle = modalEl?.querySelector('.modal-title');
  const modalFooter = modalEl?.querySelector('.modal-footer');

  if (!modalEl || !modalBody) {
    competitionDetailsInFlight.delete(requestKey);
    return;
  }

  if (!modalEl.dataset.voteDetailsToggleBound) {
    modalEl.addEventListener('click', (event) => {
      const toggleBtn = event.target.closest('.btn-toggle-vote-details');
      if (!toggleBtn) return;

      const bodyEl = document.getElementById('voteDetailsBody');
      const footerEl = modalEl.querySelector('.modal-footer');
      if (!bodyEl || !footerEl) return;

      const activePane = getActiveVoteDetailsTabPane(bodyEl);
      if (!activePane || activePane.dataset.showToggle !== '1') return;

      const showCriteria = toggleBtn.dataset.showCriteria !== '1';
      setVoteDetailsCriteriaVisibility(activePane, footerEl, showCriteria);
      initVoteDetailsScrollSync(activePane);
      initVoteDetailsGridHover(activePane);
      scheduleVoteDetailsModalWidthAdjustment(modalEl, bodyEl);
    });
    modalEl.dataset.voteDetailsToggleBound = '1';
  }

  if (!modalEl.dataset.voteDetailsTabsBound) {
    modalEl.addEventListener('shown.bs.tab', (event) => {
      const tabTrigger = event.target.closest('.vote-details-tab-trigger');
      if (!tabTrigger) return;

      const body = document.getElementById('voteDetailsBody');
      if (!body) return;
      refreshVoteDetailsActivePane(modalEl, body);
    });
    modalEl.dataset.voteDetailsTabsBound = '1';
  }

  if (!modalEl.dataset.voteDetailsShownBound) {
    modalEl.addEventListener('shown.bs.modal', () => {
      const body = document.getElementById('voteDetailsBody');
      if (!body) return;
      refreshVoteDetailsActivePane(modalEl, body);
    });
    modalEl.dataset.voteDetailsShownBound = '1';
  }

  if (modalTitle) {
    modalTitle.textContent = t('voting_details', 'Voting details');
  }
  syncVoteDetailsFooter(modalBody, modalFooter);

  modalBody.innerHTML = `
    <div class="d-flex align-items-center justify-content-center py-4">
      <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
      <span>${t('loading')}</span>
    </div>
  `;
  syncVoteDetailsFooter(modalBody, modalFooter);
  scheduleVoteDetailsModalWidthAdjustment(modalEl, modalBody);

  const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
  modal.show();

  try {
    const url = `${API_BASE_URL}/api/competitions/tracking/voting-details?event_id=${getEvent().id}&category_id=${categoryId}&style_id=${styleId}`;
    const response = await fetch(url);
    const data = await response.json().catch(() => null);

    if (!response.ok) {
      throw new Error(data?.error || t('error_title'));
    }

    const competitions = Array.isArray(data) ? data : (data ? [data] : []);
    if (!competitions.length) {
      modalBody.innerHTML = renderVoteDetailsEmptyState();
      syncVoteDetailsFooter(modalBody, modalFooter);
      scheduleVoteDetailsModalWidthAdjustment(modalEl, modalBody);
      return;
    }

    const competitionContexts = competitions.map(getCompetitionVotingDetailsContext);
    await Promise.all(competitionContexts.map(async (context) => {
      if (context?.competition?.status !== 'FIN') return;

      try {
        context.officialResults = await fetchCompetitionTrackingResults(
          context?.competition?.category_id ?? categoryId,
          context?.competition?.style_id ?? styleId
        );
      } catch (resultsError) {
        console.error('Error fetching official competition results for vote details:', resultsError);
      }
    }));
    const firstCompetition = competitionContexts[0]?.competition || competitions[0];
    if (modalTitle) {
      modalTitle.innerHTML = renderVotingDetailsModalTitle(firstCompetition);
    }

    modalBody.innerHTML = renderCompetitionVoteDetailsTabs(competitionContexts);
    syncVoteDetailsFooter(modalBody, modalFooter);
    refreshVoteDetailsActivePane(modalEl, modalBody);
    if (!modalEl.dataset.voteDetailsResizeBound) {
      window.addEventListener('resize', () => {
        const body = document.getElementById('voteDetailsBody');
        if (body) {
          refreshVoteDetailsActivePane(modalEl, body);
        }
      });
      modalEl.dataset.voteDetailsResizeBound = '1';
    }
  } catch (error) {
    console.error('Error fetching competition voting details:', error);
    modalBody.innerHTML = `<div class="alert alert-danger mb-0">${escapeHtml(error?.message || t('error_title'))}</div>`;
    syncVoteDetailsFooter(modalBody, modalFooter);
    scheduleVoteDetailsModalWidthAdjustment(modalEl, modalBody);
  } finally {
    competitionDetailsInFlight.delete(requestKey);
  }
}

document.addEventListener('DOMContentLoaded', async () => {

  validateRoles(allowedRoles);
  document.getElementById('detailsModal').addEventListener('hide.bs.modal', () => {
    trackingVoteDetailsRequestId += 1;
    clearTrackingFeedbackAudio();
  });

  await WaitEventLoaded();
  await ensureTranslationsReady();
  initTrackingOrganizationSidebarToggle();
  trackingUiState.sidebarFilters = loadTrackingSidebarFilters();
  initClassificationExportOptions();
  initCategoryGeneralRanking();
  initEventRanking('choreographerRanking', 'choreographer-ranking', 'choreographer');
  initEventRanking('schoolRanking', 'school-ranking', 'club_name');
  initTrackingDancersOrderModal();
  initPenaltyAssignmentModal();
  bindSidebarFilters();
  window.addEventListener('beforeunload', stopLiveTrackingPolling);
  await loadCompetitionSidebar();

  const saveClassificationBtn = document.getElementById('saveClassificationBtn');
  if (saveClassificationBtn) {
    saveClassificationBtn.addEventListener('click', async () => {
      if (!getEvent().canDecidePositions) return;

      const modalEl = document.getElementById('resultsModal');
      const tbody = modalEl?.querySelector('tbody');
      const categoryId = modalEl?.dataset.categoryId;
      const styleId = modalEl?.dataset.styleId;

      if (!tbody || !categoryId || !styleId) return;

      const classification = buildClassificationFromResultsTable(tbody, modalEl?._resultsData);
      const originalText = saveClassificationBtn.innerHTML;

      saveClassificationBtn.disabled = true;
      saveClassificationBtn.innerHTML = `
        <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
        ${t('loading')}
      `;

      try {
        const response = await fetch(`${API_BASE_URL}/api/competitions/set-classification`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event_id: getEvent().id,
            category_id: Number(categoryId),
            style_id: Number(styleId),
            classification
          })
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          showMessageModal(data.error || t('error_title'), t('error_title'));
          return;
        }

        const modal = bootstrap.Modal.getInstance(modalEl);
        if (modal) modal.hide();

        await reloadSelectedCompetition();
      } catch (err) {
        showMessageModal(err.message || t('error_title'), t('error_title'));
      } finally {
        saveClassificationBtn.disabled = false;
        saveClassificationBtn.innerHTML = originalText;
      }
    });
  }

});

function syncSelectedCompetitionLiveTrackingState(
  competitions = trackingUiState.sidebarCompetitions,
  categoryId = trackingUiState.selectedCategoryId,
  styleId = trackingUiState.selectedStyleId
) {
  if (categoryId === undefined || categoryId === null || categoryId === '') return false;
  if (styleId === undefined || styleId === null || styleId === '') return false;

  const selectedCompetition = findCompetitionByCategoryAndStyle(competitions, categoryId, styleId);
  if (!selectedCompetition) return false;

  const selectedCompetitionId = selectedCompetition?.id ?? selectedCompetition?.competition_id;
  const previousSelectedCompetitionId = String(trackingUiState.selectedCompetitionId || '').trim();
  if (selectedCompetitionId !== undefined && selectedCompetitionId !== null && String(selectedCompetitionId).trim() !== '') {
    const normalizedSelectedCompetitionId = String(selectedCompetitionId).trim();
    trackingUiState.selectedCompetitionId = normalizedSelectedCompetitionId;
    if (normalizedSelectedCompetitionId !== previousSelectedCompetitionId) {
      trackingUiState.selectedCompetitionRevision = null;
    }
  }

  const selectedCompetitionRevision = extractCompetitionRevision(selectedCompetition);
  if (selectedCompetitionRevision !== null) {
    trackingUiState.selectedCompetitionRevision = selectedCompetitionRevision;
  }

  return true;
}

function stopLiveTrackingPolling() {
  if (liveTrackingState.intervalId) {
    clearInterval(liveTrackingState.intervalId);
    liveTrackingState.intervalId = null;
  }
  liveTrackingState.competitionId = null;
  liveTrackingState.isPolling = false;
}

function ensureLiveTrackingPolling() {
  const selectedCompetitionId = String(trackingUiState.selectedCompetitionId || '').trim();
  if (!selectedCompetitionId) {
    stopLiveTrackingPolling();
    return;
  }

  if (liveTrackingState.intervalId && String(liveTrackingState.competitionId) === selectedCompetitionId) {
    return;
  }

  stopLiveTrackingPolling();
  liveTrackingState.competitionId = selectedCompetitionId;
  liveTrackingState.intervalId = setInterval(() => {
    void pollSelectedCompetitionRevision();
  }, LIVE_TRACKING_POLL_INTERVAL_MS);
}

async function pollSelectedCompetitionRevision() {
  const selectedCompetitionId = String(trackingUiState.selectedCompetitionId || '').trim();
  if (!selectedCompetitionId || liveTrackingState.isPolling) return;

  liveTrackingState.isPolling = true;
  const pollingCompetitionId = selectedCompetitionId;

  try {
    const response = await fetch(`${API_BASE_URL}/api/competitions/${encodeURIComponent(pollingCompetitionId)}/revision`);
    if (!response.ok) {
      throw new Error(`Failed to fetch revision for competition ${pollingCompetitionId}`);
    }

    const payload = await response.json().catch(() => ({}));
    if (String(trackingUiState.selectedCompetitionId || '').trim() !== pollingCompetitionId) {
      return;
    }

    const nextRevision = extractCompetitionRevision(payload);
    if (nextRevision === null) return;

    const currentRevision = normalizeCompetitionRevision(trackingUiState.selectedCompetitionRevision);
    if (currentRevision === null) {
      trackingUiState.selectedCompetitionRevision = nextRevision;
      return;
    }

    if (nextRevision <= currentRevision) return;

    trackingUiState.selectedCompetitionRevision = nextRevision;
    await executeGetCompetitions(
      trackingUiState.selectedCategoryId,
      trackingUiState.selectedStyleId,
      {
        competitionId: pollingCompetitionId,
        revision: nextRevision
      }
    );
  } catch (error) {
    console.error('Error polling competition revision:', error);
  } finally {
    liveTrackingState.isPolling = false;
  }
}

async function executeGetCompetitions(categoryId, styleId, options = {}) {
  const {
    competitionId = null,
    revision = null
  } = options;

  if (categoryId === undefined || categoryId === null || categoryId === '') return;
  if (styleId === undefined || styleId === null || styleId === '') return;

  const previousCompetitionId = String(trackingUiState.selectedCompetitionId || '').trim();
  trackingUiState.selectedCategoryId = String(categoryId);
  trackingUiState.selectedStyleId = String(styleId);

  const normalizedCompetitionId = String(competitionId || '').trim();
  if (normalizedCompetitionId) {
    trackingUiState.selectedCompetitionId = normalizedCompetitionId;
    if (normalizedCompetitionId !== previousCompetitionId) {
      trackingUiState.selectedCompetitionRevision = null;
    }
  }

  const normalizedRevision = normalizeCompetitionRevision(revision);
  if (normalizedRevision !== null) {
    trackingUiState.selectedCompetitionRevision = normalizedRevision;
  }

  if (!normalizedCompetitionId && normalizedRevision === null) {
    syncSelectedCompetitionLiveTrackingState(trackingUiState.sidebarCompetitions, categoryId, styleId);
  }

  ensureLiveTrackingPolling();
  updateSidebarSelectedCompetition(trackingUiState.selectedCategoryId, trackingUiState.selectedStyleId);
  return loadCompetitions(
    trackingUiState.selectedCategoryId,
    trackingUiState.selectedStyleId,
    { syncSidebarState: true }
  );
}

async function reloadSelectedCompetition(options = {}) {
  if (!trackingUiState.selectedCategoryId || !trackingUiState.selectedStyleId) return;
  await loadCompetitions(trackingUiState.selectedCategoryId, trackingUiState.selectedStyleId, options);
}

async function changeCompetitionStatus(compId, action, options = {}) {
  const {
    reloadMain = false,
    reloadSidebar = false
  } = options;

  const response = await fetch(`${API_BASE_URL}/api/competitions/${compId}/changestatus`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ event_id: getEvent().id, action })
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error || t('error_change_competition_status'));
  }

  if (reloadMain) {
    await reloadSelectedCompetition();
    return data;
  }

  if (reloadSidebar) {
    await loadCompetitionSidebar();
  }

  return data;
}

async function setCompetitionAllowChanges(compId, nextAllowChanges) {
  const response = await fetch(`${API_BASE_URL}/api/competitions/allow-changes`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event_id: Number(getEvent().id),
      competition_id: Number(compId),
      'allow-changes': nextAllowChanges
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || t('error_set_allow_vote_changes', 'Error updating vote change access.'));
  }

  return data;
}


async function loadCompetitions(categoryId, styleId, options = {}) {
  const {
    reloadSidebar = false,
    syncSidebarState = false
  } = options;
  try {
    trackingUiState.selectedCategoryId = String(categoryId);
    trackingUiState.selectedStyleId = String(styleId);

    let url = `${API_BASE_URL}/api/competitions/tracking?event_id=${getEvent().id}&category_id=${categoryId}`;
    if (styleId) {
      url += `&style_id=${styleId}`;
    }
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error('Network response was not ok');
    }
    const competitions = await response.json();
    renderCompetitions(competitions);
    if (reloadSidebar) {
      await loadCompetitionSidebar();
    } else if (syncSidebarState) {
      syncSelectedCompetitionSidebarState(competitions, categoryId, styleId);
      rerenderSidebarPreservingScroll();
    }

    const syncedFromTracking = syncSelectedCompetitionLiveTrackingState(competitions, categoryId, styleId);
    const syncedFromSidebar = syncedFromTracking
      || syncSelectedCompetitionLiveTrackingState(trackingUiState.sidebarCompetitions, categoryId, styleId);
    if (!syncedFromSidebar) {
      trackingUiState.selectedCompetitionId = null;
      trackingUiState.selectedCompetitionRevision = null;
    }
    ensureLiveTrackingPolling();

    const tooltipTriggerList = [].slice.call(document.querySelectorAll('[data-bs-toggle="tooltip"]'))
    tooltipTriggerList.map(el => new bootstrap.Tooltip(el));
    return competitions;
  } catch (error) {
    console.error('Error fetching competitions:', error);
    return [];
  }
}

function getCompetitionListStatusLabel(status) {
  if (status === 'OPE') return 'OPEN';
  if (status === 'CLO') return 'CLOSED';
  if (status === 'FIN') return 'FINISHED';
  if (status === 'PRO') return 'IN PROGRESS';
  return status || '-';
}

function getCompetitionListStatusBadgeClass(status) {
  if (status === 'OPE') return 'bg-warning text-dark';
  if (status === 'CLO') return 'bg-danger';
  if (status === 'FIN') return 'bg-success';
  if (status === 'PRO') return 'bg-primary';
  return 'bg-secondary';
}

function shouldShowTrackingPenaltyAction() {
  const rawHasPenalties = getEvent()?.has_penalties;
  if (rawHasPenalties === true || rawHasPenalties === 1) return true;
  if (typeof rawHasPenalties === 'string') {
    const normalized = rawHasPenalties.trim().toLowerCase();
    return normalized === '1' || normalized === 'true' || normalized === 'yes';
  }
  return false;
}

function getCompetitionStatusFromAction(action) {
  if (action === 'open') return 'OPE';
  if (action === 'close') return 'CLO';
  return null;
}

function extractCompetitionAllowChangesValue(payload) {
  if (payload === null || payload === undefined) return null;

  const candidates = [
    payload?.allow_changes,
    payload?.allowChanges,
    payload?.competition?.allow_changes,
    payload?.competition?.allowChanges,
    payload?.data?.allow_changes,
    payload?.data?.allowChanges,
    payload?.data?.competition?.allow_changes,
    payload?.data?.competition?.allowChanges
  ];

  for (const candidate of candidates) {
    if (candidate === null || candidate === undefined || candidate === '') continue;
    return parseJudgeFlag(candidate);
  }

  return null;
}

function extractCompetitionStatusValue(payload) {
  if (payload === null || payload === undefined) return null;

  const candidates = [
    payload?.status,
    payload?.competition?.status,
    payload?.data?.status,
    payload?.data?.competition?.status
  ];

  for (const candidate of candidates) {
    const normalized = normalizeSidebarCompetitionStatus(candidate);
    if (normalized) return normalized;
  }

  return null;
}

function updateSidebarSelectedCompetition(categoryId, styleId) {
  const container = document.getElementById('competitionsSidebarList');
  if (!container) return;

  const selectedCategoryId = String(categoryId ?? '');
  const selectedStyleId = String(styleId ?? '');

  container.querySelectorAll('.js-sidebar-competition-item').forEach(item => {
    const itemCategoryId = String(item.dataset.categoryId ?? '');
    const itemStyleId = String(item.dataset.styleId ?? '');
    const listItem = item.closest('.list-group-item');
    if (!listItem) return;

    const isSelected = itemCategoryId === selectedCategoryId && itemStyleId === selectedStyleId;
    listItem.classList.toggle('sidebar-competition-item-active', isSelected);

    const liveIndicator = listItem.querySelector('.js-live-tracking-indicator');
    if (liveIndicator) {
      liveIndicator.classList.toggle('d-none', !isSelected);
    }
  });
  updateTrackingSidebarMobileHeight();
}

function normalizeSidebarCompetitionStatus(status) {
  const value = String(status || '').trim().toUpperCase();
  if (!value) return '';
  if (value === 'OPEN') return 'OPE';
  if (value === 'CLOSED') return 'CLO';
  if (value === 'FINISHED') return 'FIN';
  if (value === 'IN PROGRESS') return 'PRO';
  return value;
}

function getSidebarCompetitionCategoryLabel(comp) {
  return String(comp?.category_name ?? comp?.category?.name ?? '').trim();
}

function getSidebarCompetitionStyleLabel(comp) {
  return String(comp?.style_name ?? comp?.style?.name ?? '').trim();
}

function getSidebarCompetitionCategoryKey(comp) {
  const categoryId = comp?.category_id ?? comp?.category?.id;
  if (categoryId !== undefined && categoryId !== null && String(categoryId).trim() !== '') {
    return `id:${String(categoryId).trim()}`;
  }
  const label = getSidebarCompetitionCategoryLabel(comp);
  return label ? `name:${label.toLowerCase()}` : '';
}

function getSidebarCompetitionStyleKey(comp) {
  const styleId = comp?.style_id ?? comp?.style?.id;
  if (styleId !== undefined && styleId !== null && String(styleId).trim() !== '') {
    return `id:${String(styleId).trim()}`;
  }
  const label = getSidebarCompetitionStyleLabel(comp);
  return label ? `name:${label.toLowerCase()}` : '';
}

function getSidebarCompetitionStatusKey(comp) {
  return normalizeSidebarCompetitionStatus(comp?.status);
}

function syncSidebarFilterLabels() {
  const categorySelect = document.getElementById('trackingCategoryFilter');
  const styleSelect = document.getElementById('trackingStyleFilter');
  const scenarioSelect = document.getElementById('trackingScenarioFilter');
  const statusSelect = document.getElementById('trackingStatusFilter');

  if (categorySelect) {
    const label = t('category', 'Categoria');
    categorySelect.setAttribute('aria-label', label);
    categorySelect.setAttribute('title', label);
  }
  if (styleSelect) {
    const label = t('style', 'Estilo');
    styleSelect.setAttribute('aria-label', label);
    styleSelect.setAttribute('title', label);
  }
  if (statusSelect) {
    const label = t('status', 'Estado');
    statusSelect.setAttribute('aria-label', label);
    statusSelect.setAttribute('title', label);
  }
  if (scenarioSelect) {
    const label = t('scenario', 'Escenario');
    scenarioSelect.setAttribute('aria-label', label);
    scenarioSelect.setAttribute('title', label);
  }
}

function populateSidebarFilterSelect(select, options, selectedValue, allLabel) {
  if (!select) return;
  select.innerHTML = '';

  const allOption = document.createElement('option');
  allOption.value = '';
  allOption.textContent = allLabel;
  select.appendChild(allOption);

  options.forEach(({ value, label }) => {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    select.appendChild(option);
  });

  const hasSelection = selectedValue && options.some(item => String(item.value) === String(selectedValue));
  select.value = hasSelection ? selectedValue : '';
}

function getDistinctSidebarOptions(list, getKey, getLabel) {
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach(comp => {
    const key = getKey(comp);
    const label = getLabel(comp);
    if (!key || !label) return;
    if (!map.has(key)) {
      map.set(key, label);
    }
  });

  return Array.from(map.entries())
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => String(a.label).localeCompare(String(b.label), undefined, { sensitivity: 'base' }));
}

function getDistinctSidebarStatusOptions(list) {
  const map = new Map();
  (Array.isArray(list) ? list : []).forEach(comp => {
    const statusKey = getSidebarCompetitionStatusKey(comp);
    if (!statusKey) return;
    if (!map.has(statusKey)) {
      map.set(statusKey, getCompetitionListStatusLabel(statusKey));
    }
  });

  const order = ['OPE', 'PRO', 'CLO', 'FIN'];
  return Array.from(map.entries())
    .map(([value, label]) => ({ value, label }))
    .sort((a, b) => {
      const aOrder = order.indexOf(a.value);
      const bOrder = order.indexOf(b.value);
      if (aOrder !== -1 || bOrder !== -1) {
        if (aOrder === -1) return 1;
        if (bOrder === -1) return -1;
        return aOrder - bOrder;
      }
      return String(a.label).localeCompare(String(b.label), undefined, { sensitivity: 'base' });
    });
}

function renderSidebarFilters(competitions = trackingUiState.sidebarCompetitions) {
  const categorySelect = document.getElementById('trackingCategoryFilter');
  const styleSelect = document.getElementById('trackingStyleFilter');
  const scenarioSelect = document.getElementById('trackingScenarioFilter');
  const statusSelect = document.getElementById('trackingStatusFilter');
  const scenarioColumn = document.getElementById('trackingScenarioFilterColumn');
  const filterRows = document.getElementById('trackingSidebarFilterRows');
  if (!categorySelect || !styleSelect || !statusSelect) return;

  const showScenario = shouldShowTrackingScenario();
  scenarioColumn?.classList.toggle('d-none', !showScenario);
  filterRows?.classList.toggle('tracking-sidebar-filters--scenarios', showScenario);

  syncSidebarFilterLabels();

  const categories = getDistinctSidebarOptions(
    competitions,
    getSidebarCompetitionCategoryKey,
    getSidebarCompetitionCategoryLabel
  );
  const styles = getDistinctSidebarOptions(
    competitions,
    getSidebarCompetitionStyleKey,
    getSidebarCompetitionStyleLabel
  );
  const statuses = getDistinctSidebarStatusOptions(competitions);
  const scenarios = getDistinctSidebarOptions(
    competitions,
    comp => String(comp?.scenario ?? '').trim(),
    comp => String(comp?.scenario ?? '').trim()
  );
  const statusFilterOptions = [
    {
      value: SIDEBAR_STATUS_FILTER_NOT_FINISHED,
      label: t('tracking_filters_not_finished', 'No finalizados')
    },
    ...statuses
  ];
  const allCategoriesLabel = t('tracking_filters_all_categories', 'Todas Categorías');
  const allStylesLabel = t('tracking_filters_all_styles', 'Todos Estilos');
  const allStatusesLabel = t('tracking_filters_all_statuses', 'Todos Estados');
  const allScenariosLabel = t('tracking_filters_all_scenarios', 'Todos los escenarios');

  populateSidebarFilterSelect(categorySelect, categories, trackingUiState.sidebarFilters.category, allCategoriesLabel);
  populateSidebarFilterSelect(styleSelect, styles, trackingUiState.sidebarFilters.style, allStylesLabel);
  populateSidebarFilterSelect(scenarioSelect, scenarios, trackingUiState.sidebarFilters.scenario, allScenariosLabel);
  populateSidebarFilterSelect(statusSelect, statusFilterOptions, trackingUiState.sidebarFilters.status, allStatusesLabel);

  trackingUiState.sidebarFilters.category = categorySelect.value || '';
  trackingUiState.sidebarFilters.style = styleSelect.value || '';
  trackingUiState.sidebarFilters.scenario = showScenario ? (scenarioSelect?.value || '') : '';
  trackingUiState.sidebarFilters.status = statusSelect.value || '';
  saveTrackingSidebarFilters();
}

function bindSidebarFilters() {
  const categorySelect = document.getElementById('trackingCategoryFilter');
  const styleSelect = document.getElementById('trackingStyleFilter');
  const scenarioSelect = document.getElementById('trackingScenarioFilter');
  const statusSelect = document.getElementById('trackingStatusFilter');
  if (!categorySelect || !styleSelect || !statusSelect) return;

  syncSidebarFilterLabels();

  [categorySelect, styleSelect, scenarioSelect, statusSelect].filter(Boolean).forEach(select => {
    select.addEventListener('change', () => {
      trackingUiState.sidebarFilters.category = categorySelect.value || '';
      trackingUiState.sidebarFilters.style = styleSelect.value || '';
      trackingUiState.sidebarFilters.scenario = shouldShowTrackingScenario() ? (scenarioSelect?.value || '') : '';
      trackingUiState.sidebarFilters.status = statusSelect.value || '';
      saveTrackingSidebarFilters();
      renderCompetitionSidebar();
    });
  });
}

function getFilteredSidebarCompetitions(competitions = trackingUiState.sidebarCompetitions) {
  const filters = trackingUiState.sidebarFilters || {};
  return (Array.isArray(competitions) ? competitions : []).filter(comp => {
    if (filters.category && getSidebarCompetitionCategoryKey(comp) !== filters.category) return false;
    if (filters.style && getSidebarCompetitionStyleKey(comp) !== filters.style) return false;
    if (shouldShowTrackingScenario() && filters.scenario && String(comp?.scenario ?? '').trim() !== filters.scenario) return false;
    if (filters.status) {
      const competitionStatus = getSidebarCompetitionStatusKey(comp);
      if (filters.status === SIDEBAR_STATUS_FILTER_NOT_FINISHED) {
        if (competitionStatus === 'FIN') return false;
      } else if (competitionStatus !== filters.status) {
        return false;
      }
    }
    return true;
  });
}

function updateSidebarCompetitionStatusInState(compId, nextStatus) {
  const normalized = normalizeSidebarCompetitionStatus(nextStatus);
  if (!normalized || !Array.isArray(trackingUiState.sidebarCompetitions)) return;

  const target = trackingUiState.sidebarCompetitions.find(comp => String(comp?.id) === String(compId));
  if (target) {
    target.status = normalized;
  }
}

function findCompetitionByCategoryAndStyle(competitions, categoryId, styleId) {
  return (Array.isArray(competitions) ? competitions : []).find(comp => {
    const compCategoryId = comp?.category_id ?? comp?.category?.id ?? '';
    const compStyleId = comp?.style_id ?? comp?.style?.id ?? '';
    return String(compCategoryId) === String(categoryId) && String(compStyleId) === String(styleId);
  }) || null;
}

function syncSelectedCompetitionSidebarState(competitions, categoryId, styleId) {
  if (!Array.isArray(trackingUiState.sidebarCompetitions) || trackingUiState.sidebarCompetitions.length === 0) {
    return false;
  }

  const selectedCompetition = findCompetitionByCategoryAndStyle(
    competitions,
    categoryId ?? trackingUiState.selectedCategoryId,
    styleId ?? trackingUiState.selectedStyleId
  );
  if (!selectedCompetition) return false;

  const sidebarCompetition = trackingUiState.sidebarCompetitions.find(comp => {
    const sameId = comp?.id !== undefined
      && comp?.id !== null
      && selectedCompetition?.id !== undefined
      && selectedCompetition?.id !== null
      && String(comp.id) === String(selectedCompetition.id);
    if (sameId) return true;

    const compCategoryId = comp?.category_id ?? comp?.category?.id ?? '';
    const compStyleId = comp?.style_id ?? comp?.style?.id ?? '';
    const selectedCategoryId = selectedCompetition?.category_id ?? selectedCompetition?.category?.id ?? '';
    const selectedStyleId = selectedCompetition?.style_id ?? selectedCompetition?.style?.id ?? '';
    return String(compCategoryId) === String(selectedCategoryId)
      && String(compStyleId) === String(selectedStyleId);
  });
  if (!sidebarCompetition) return false;

  sidebarCompetition.status = normalizeSidebarCompetitionStatus(selectedCompetition?.status) || sidebarCompetition.status;
  if (selectedCompetition?.scenario !== undefined && selectedCompetition?.scenario !== null) {
    sidebarCompetition.scenario = selectedCompetition.scenario;
  }
  sidebarCompetition.clasification_visible = parseClassificationVisible(selectedCompetition?.clasification_visible) ? 1 : 0;
  sidebarCompetition.allow_changes = parseJudgeFlag(selectedCompetition?.allow_changes) ? 1 : 0;
  const selectedRevision = extractCompetitionRevision(selectedCompetition);
  if (selectedRevision !== null) {
    sidebarCompetition.revision = selectedRevision;
  }
  return true;
}

function updateSidebarCompetitionClassificationVisibilityInState(categoryId, styleId, isVisible) {
  if (!Array.isArray(trackingUiState.sidebarCompetitions) || trackingUiState.sidebarCompetitions.length === 0) {
    return false;
  }

  const target = trackingUiState.sidebarCompetitions.find(comp => {
    const compCategoryId = comp?.category_id ?? comp?.category?.id ?? '';
    const compStyleId = comp?.style_id ?? comp?.style?.id ?? '';
    return String(compCategoryId) === String(categoryId)
      && String(compStyleId) === String(styleId);
  });
  if (!target) return false;

  target.clasification_visible = isVisible ? 1 : 0;
  return true;
}

function updateSidebarCompetitionAllowChangesInState(compId, allowChanges) {
  if (!Array.isArray(trackingUiState.sidebarCompetitions) || trackingUiState.sidebarCompetitions.length === 0) {
    return false;
  }

  const normalizedCompId = String(compId || '').trim();
  if (!normalizedCompId) return false;

  const target = trackingUiState.sidebarCompetitions.find(comp => String(comp?.id ?? comp?.competition_id ?? '').trim() === normalizedCompId);
  if (!target) return false;

  target.allow_changes = allowChanges ? 1 : 0;
  return true;
}

function syncSidebarCompetitionAllowChangesControls(compId, allowChanges) {
  const normalizedCompId = String(compId || '').trim();
  if (!normalizedCompId) return;

  updateSidebarCompetitionAllowChangesInState(normalizedCompId, allowChanges);

  document.querySelectorAll('.js-sidebar-allow-changes-btn').forEach(button => {
    if (String(button.dataset.compId || '').trim() !== normalizedCompId) return;
    button.dataset.allowChanges = allowChanges ? '1' : '0';
    button.classList.remove('btn-outline-success', 'btn-outline-secondary');
    button.classList.add(getSidebarAllowChangesButtonClass(allowChanges));
    button.innerHTML = renderSidebarAllowChangesButtonContent(allowChanges);
    refreshSidebarAllowChangesTooltip(button, allowChanges);
  });
}

function rerenderSidebarPreservingScroll() {
  const container = document.getElementById('competitionsSidebarList');
  const previousScrollTop = container ? container.scrollTop : 0;
  renderSidebarFilters();
  renderCompetitionSidebar();
  if (container) {
    container.scrollTop = previousScrollTop;
  }
}

function updateTrackingSidebarMobileHeight() {
  const container = document.getElementById('competitionsSidebarList');
  if (!container) return;

  if (!trackingSidebarMobileMediaQuery.matches) {
    container.style.removeProperty('max-height');
    return;
  }

  const items = Array.from(container.children).filter(item => item.classList.contains('list-group-item'));
  if (items.length <= 5) {
    container.style.maxHeight = 'none';
    return;
  }

  const visibleItems = items.slice(0, 5);
  const rowGap = parseFloat(getComputedStyle(container).rowGap) || 0;
  const visibleHeight = visibleItems.reduce((height, item) => height + item.getBoundingClientRect().height, 0)
    + rowGap * (visibleItems.length - 1);
  container.style.maxHeight = `${Math.ceil(visibleHeight)}px`;
}

trackingSidebarMobileMediaQuery.addEventListener?.('change', updateTrackingSidebarMobileHeight);

function renderCompetitionSidebar(competitions = trackingUiState.sidebarCompetitions) {
  const container = document.getElementById('competitionsSidebarList');
  if (!container) return;

  const filteredCompetitions = getFilteredSidebarCompetitions(competitions);
  if (!Array.isArray(filteredCompetitions) || filteredCompetitions.length === 0) {
    container.innerHTML = `
      <div class="list-group-item text-center text-muted py-3">
        ${escapeHtml(t('no_competitions_found'))}
      </div>
    `;
    updateTrackingSidebarMobileHeight();
    return;
  }

  container.innerHTML = filteredCompetitions.map(comp => {
    const categoryName = comp?.category_name || '-';
    const styleName = comp?.style_name || '-';
    const categoryId = comp?.category_id ?? comp?.category?.id ?? '';
    const styleId = comp?.style_id ?? comp?.style?.id ?? '';
    const compId = comp?.id ?? '';
    const competitionRevision = extractCompetitionRevision(comp);
    const status = getCompetitionListStatusLabel(comp?.status);
    const isFinished = comp?.status === 'FIN';
    const isOpen = comp?.status === 'OPE' || comp?.status === 'PRO';
    const isClassificationVisible = parseClassificationVisible(comp?.clasification_visible);
    const allowChanges = parseJudgeFlag(comp?.allow_changes);
    const btnDisabled = getEvent().status === 'finished' ? 'disabled' : '';
    const statusBadgeClass = getCompetitionListStatusBadgeClass(comp?.status);
    const estimatedStart = comp?.estimated_start_form || t('not_defined');
    const scenario = getTrackingCompetitionScenario(comp);
    const scenarioDetail = scenario
      ? `<span class="tracking-competition-scenario"><i class="bi bi-pin-map" aria-hidden="true"></i>${escapeHtml(scenario)}</span>`
      : '';
    const visibilityButtonDisabled = !isFinished ? 'disabled' : '';
    const classificationVisibilityActionButton = isFinished
      ? `
        <button
          type="button"
          class="btn btn-sm ${getSidebarClassificationVisibleButtonClass(isClassificationVisible)} js-classification-visible-btn sidebar-classification-visible-btn"
          data-control-variant="sidebar"
          data-category-id="${categoryId}"
          data-style-id="${styleId}"
          data-visible="${isClassificationVisible ? '1' : '0'}"
          ${visibilityButtonDisabled}>
          ${renderClassificationVisibleButtonContent(isClassificationVisible, 'sidebar')}
        </button>
      `
      : '';
    const allowChangesActionButton = shouldShowSidebarAllowChangesButton() && compId !== ''
      ? `
        <button
          type="button"
          class="btn btn-sm ${getSidebarAllowChangesButtonClass(allowChanges)} js-sidebar-allow-changes-btn sidebar-allow-changes-btn"
          data-bs-toggle="tooltip"
          data-bs-placement="top"
          data-bs-title="${escapeHtml(getSidebarAllowChangesButtonLabel(allowChanges))}"
          data-comp-id="${compId}"
          data-category-id="${categoryId}"
          data-style-id="${styleId}"
          data-allow-changes="${allowChanges ? '1' : '0'}"
          aria-label="${escapeHtml(getSidebarAllowChangesButtonLabel(allowChanges))}">
          ${renderSidebarAllowChangesButtonContent(allowChanges)}
        </button>
      `
      : '';
    const statusActionButton = !isFinished
      ? `
        <button
          type="button"
          class="btn btn-outline-${isOpen ? 'warning' : 'success'} btn-sm btn-toggle-status-sidebar"
          data-action="${isOpen ? 'close' : 'open'}"
          data-comp-id="${compId}"
          data-category-id="${categoryId}"
          data-style-id="${styleId}" ${btnDisabled}>
          <i class="bi ${isOpen ? 'bi-lock' : 'bi-unlock'} me-1"></i>
          ${isOpen ? t('close_competition') : t('open_competition')}
        </button>
      `
      : '';
    const isSelected = String(trackingUiState.selectedCategoryId) === String(categoryId)
      && String(trackingUiState.selectedStyleId) === String(styleId);
    const itemClassName = isSelected
      ? 'list-group-item tracking-competition-item sidebar-competition-item-active'
      : 'list-group-item tracking-competition-item';
    return `
      <div class="${itemClassName}">
        <button
          type="button"
          class="tracking-competition-info js-sidebar-competition-item"
          data-competition-id="${compId}"
          data-category-id="${categoryId}"
          data-style-id="${styleId}"
          data-revision="${competitionRevision !== null ? competitionRevision : ''}">
          <span class="tracking-competition-info-head">
            <span class="tracking-competition-tags">
              <span class="badge tracking-category-badge fs-7 px-2 py-1">${escapeHtml(categoryName || '-')}</span>
              <span class="badge tracking-style-badge fs-7 px-2 py-1">${escapeHtml(styleName || '-')}</span>
            </span>
            <span class="tracking-competition-states">
              <span class="badge ${statusBadgeClass} js-sidebar-status-badge">${escapeHtml(status)}</span>
            </span>
          </span>
          <span class="tracking-competition-meta">
            <span class="tracking-competition-date"><i class="bi bi-calendar3" aria-hidden="true"></i>${escapeHtml(estimatedStart)}</span>
            <span
              class="tracking-live-indicator js-live-tracking-indicator ${isSelected ? '' : 'd-none'}"
              title="${escapeHtml(t('tracking_live_tooltip', 'Automatic updates every 30 seconds'))}">
              <span class="tracking-live-dot" aria-hidden="true"></span>
              <span>${escapeHtml(t('tracking_live_badge', 'LiveTracking'))}</span>
            </span>
            ${scenarioDetail}
          </span>
        </button>
        <div class="tracking-competition-actions" role="group" aria-label="${escapeHtml(t('actions', 'Actions'))}">
          <div class="sidebar-competition-actions-row">
            ${statusActionButton}
            ${allowChangesActionButton}
            ${classificationVisibilityActionButton}
          </div>
          ${isFinished ? `
          <small
            class="js-classification-visible-text sidebar-classification-visible-text"
            data-category-id="${categoryId}"
            data-style-id="${styleId}">${escapeHtml(getClassificationVisibilityText(isClassificationVisible))}</small>
          ` : ''}
        </div>
      </div>
    `;
  }).join('');

  updateTrackingSidebarMobileHeight();

  container.querySelectorAll('.js-sidebar-competition-item').forEach(item => {
    item.addEventListener('click', async () => {
      const categoryId = item.dataset.categoryId;
      const styleId = item.dataset.styleId;
      const competitionId = item.dataset.competitionId;
      const revision = item.dataset.revision;
      if (!categoryId || !styleId) return;
      const requestId = ++trackingMobileSelectionRequestId;
      const competitions = await executeGetCompetitions(categoryId, styleId, { competitionId, revision });
      if (!trackingSidebarMobileMediaQuery.matches || requestId !== trackingMobileSelectionRequestId) return;
      if (!Array.isArray(competitions) || competitions.length === 0) return;

      requestAnimationFrame(() => {
        if (!trackingSidebarMobileMediaQuery.matches || requestId !== trackingMobileSelectionRequestId) return;
        const summaries = Array.from(document.querySelectorAll('#competitionsContainer .tracking-summary-card'));
        const summary = summaries.find(card => card.dataset.competitionId === String(competitionId)) || summaries[0];
        summary?.scrollIntoView({
          behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
          block: 'start'
        });
      });
    });
  });

  container.querySelectorAll('.btn-toggle-status-sidebar').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;

      const compId = btn.dataset.compId;
      const action = btn.dataset.action;
      const categoryId = btn.dataset.categoryId;
      const styleId = btn.dataset.styleId;
      if (!compId || !action) return;

      btn.disabled = true;
      try {
        const result = await changeCompetitionStatus(compId, action);
        const nextStatus = extractCompetitionStatusValue(result) || getCompetitionStatusFromAction(action);
        const nextAllowChanges = extractCompetitionAllowChangesValue(result);

        updateSidebarCompetitionStatusInState(compId, nextStatus);
        if (nextAllowChanges !== null) {
          updateSidebarCompetitionAllowChangesInState(compId, nextAllowChanges);
        }
        rerenderSidebarPreservingScroll();

        await executeGetCompetitions(categoryId, styleId, { competitionId: compId });
      } catch (error) {
        console.error('Error changing competition status:', error);
        showMessageModal(error?.message || t('error_change_competition_status'), t('error_title'));
      } finally {
        if (btn.isConnected) {
          btn.disabled = false;
        }
      }
    });
  });

  container.querySelectorAll('.js-classification-visible-btn').forEach(bindClassificationVisibilityButton);
  container.querySelectorAll('.js-sidebar-allow-changes-btn').forEach(button => {
    refreshSidebarAllowChangesTooltip(button, button.dataset.allowChanges === '1');
  });
  container.querySelectorAll('.js-sidebar-allow-changes-btn').forEach(button => {
    button.addEventListener('click', async event => {
      event.preventDefault();
      event.stopPropagation();
      if (button.disabled) return;

      const compId = String(button.dataset.compId || '').trim();
      const categoryId = button.dataset.categoryId;
      const styleId = button.dataset.styleId;
      const currentAllowChanges = button.dataset.allowChanges === '1';
      const nextAllowChanges = !currentAllowChanges;

      if (!compId) {
        showMessageModal(t('error_set_allow_vote_changes', 'Error updating vote change access.'), t('error_title'));
        return;
      }

      button.disabled = true;
      try {
        await setCompetitionAllowChanges(compId, nextAllowChanges);
        syncSidebarCompetitionAllowChangesControls(compId, nextAllowChanges);

        const isSelectedCompetition = String(trackingUiState.selectedCategoryId) === String(categoryId)
          && String(trackingUiState.selectedStyleId) === String(styleId);
        if (isSelectedCompetition) {
          await reloadSelectedCompetition({ syncSidebarState: true });
        }
      } catch (error) {
        console.error('Error changing allow vote changes state:', error);
        showMessageModal(
          error?.message || t('error_set_allow_vote_changes', 'Error updating vote change access.'),
          t('error_title')
        );
      } finally {
        if (button.isConnected) {
          button.disabled = false;
        }
      }
    });
  });
}

async function loadCompetitionSidebar() {
  const container = document.getElementById('competitionsSidebarList');
  if (!container) return;

  container.innerHTML = `
    <div class="list-group-item d-flex align-items-center justify-content-center py-3">
      <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
      <span>${escapeHtml(t('loading'))}</span>
    </div>
  `;

  try {
    const eventId = getEvent()?.id;
    if (!eventId) {
      throw new Error('Missing event id');
    }

    const response = await fetch(`${API_BASE_URL}/api/competitions?event_id=${eventId}`);
    if (!response.ok) {
      throw new Error('Network response was not ok');
    }

    const competitions = await response.json();
    trackingUiState.sidebarCompetitions = Array.isArray(competitions) ? competitions : [];
    const hasSyncedSelectedCompetition = syncSelectedCompetitionLiveTrackingState(trackingUiState.sidebarCompetitions);
    if (!hasSyncedSelectedCompetition && trackingUiState.selectedCategoryId && trackingUiState.selectedStyleId) {
      trackingUiState.selectedCompetitionId = null;
      trackingUiState.selectedCompetitionRevision = null;
    }
    ensureLiveTrackingPolling();
    renderSidebarFilters(trackingUiState.sidebarCompetitions);
    renderCompetitionSidebar();
  } catch (error) {
    console.error('Error loading competition sidebar:', error);
    trackingUiState.sidebarCompetitions = [];
    renderSidebarFilters(trackingUiState.sidebarCompetitions);
    container.innerHTML = `
      <div class="list-group-item text-danger text-center py-3">
        ${escapeHtml(t('error_title'))}
      </div>
    `;
  }
}

function computeCompetitionProgress(comp) {
  const dancers = Array.isArray(comp?.dancers) ? comp.dancers : [];
  const totalDancers = dancers.length;
  if (!totalDancers) {
    return {
      completed: 0,
      total: 0,
      percentage: 0
    };
  }

  const pendingCount = dancers.filter(dancer => {
    const votes = Array.isArray(dancer?.votes) ? dancer.votes : [];
    return votes.some(vote => vote?.status === 'Pending');
  }).length;

  const completed = Math.max(0, totalDancers - pendingCount);
  const percentage = Math.round((completed / totalDancers) * 100);
  return {
    completed,
    total: totalDancers,
    percentage
  };
}

function getSidebarClassificationVisibleButtonLabel(isVisible) {
  return isVisible
    ? t('classification_visibility_action_hide', 'Ocultar')
    : t('classification_visibility_action_show', 'Hacer visible');
}

function getClassificationVisibleButtonIcon(isVisible) {
  return isVisible ? 'bi-eye-slash' : 'bi-eye-fill';
}

function getSidebarClassificationVisibleButtonClass(isVisible) {
  return isVisible ? 'btn-outline-secondary' : 'btn-outline-primary';
}

function renderClassificationVisibleButtonContent(isVisible) {
  return `
    <i class="bi ${getClassificationVisibleButtonIcon(isVisible)}"></i>
    <span>${getSidebarClassificationVisibleButtonLabel(isVisible)}</span>
  `;
}

function buildComparisonSummaryCard(comp, statusText, isFinished, isClassificationVisible) {
  const statusBadgeClass = getCompetitionListStatusBadgeClass(comp.status);
  const scenario = getTrackingCompetitionScenario(comp) || t('scenario_not_defined', 'Stage not defined');
  const scenarioBadge = shouldShowTrackingScenario()
    ? `<span class="badge text-bg-info fs-6 px-2 py-1">${escapeHtml(scenario)}</span>`
    : '';
  const progress = computeCompetitionProgress(comp);
  const progressBarColorClass = progress.percentage >= 100 ? 'bg-success' : 'bg-warning';
  const progressTextClass = progress.percentage >= 100 ? 'text-white' : 'text-dark';
  const progressText = `${progress.completed}/${progress.total} (${progress.percentage}%)`;
  const competitionId = Number(comp?.id ?? comp?.competition_id);
  const exportButtonDisabled = !isFinished || !Number.isFinite(competitionId) ? 'disabled' : '';
  const competitionLabel = getCompetitionExportLabel(comp);
  const canJudgesChangeVotesAtEventLevel = Boolean(getEvent()?.judgesCanChangeVotes);
  const allowChangesSummaryBadge = canJudgesChangeVotesAtEventLevel
    ? renderTrackingSummaryAllowChangesBadge(parseJudgeFlag(comp?.allow_changes))
    : '';

  const card = document.createElement('div');
  card.className = 'card mb-3 tracking-summary-card';
  card.dataset.competitionId = String(comp?.id ?? comp?.competition_id ?? '');
  card.innerHTML = `
    <div class="card-body">
      <div class="tracking-summary-layout">
        <div class="tracking-summary-top">
          <div class="tracking-summary-badges">
            <span class="badge tracking-category-badge fs-6 px-2 py-1">${escapeHtml(comp.category_name || '-')}</span>
            <span class="badge tracking-style-badge fs-6 px-2 py-1">${escapeHtml(comp.style_name || '-')}</span>
            <span class="badge ${statusBadgeClass} fs-6 px-2 py-1">${escapeHtml(statusText || '-')}</span>
            ${scenarioBadge}
            ${allowChangesSummaryBadge}
          </div>
          <div class="d-flex align-items-center gap-3 tracking-summary-progress">
            <div class="progress flex-grow-1 position-relative" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${progress.percentage}">
              <div class="progress-bar progress-bar-striped ${progressBarColorClass}" style="width: ${progress.percentage}%"></div>
              <span class="position-absolute top-50 start-50 translate-middle fw-bold fs-6 text-nowrap tracking-progress-label ${progressTextClass}">
                ${progressText}
              </span>
            </div>
          </div>
        </div>
        <div class="tracking-summary-actions">
          <button type="button"
            class="btn btn-outline-secondary btn-sm btn-competition-details tracking-summary-btn"
            data-category-id="${comp.category_id}"
            data-style-id="${comp.style_id}"
            data-status="${comp.status}">
            <i class="bi bi-info-circle me-1"></i>
            <span class="tracking-summary-btn-label">${t('view_details')}</span>
          </button>
          <button type="button"
            class="btn btn-outline-primary btn-sm btn-view-results tracking-summary-btn"
            data-category-id="${comp.category_id}"
            data-style-id="${comp.style_id}"
            data-status="${comp.status}">
            <i class="bi bi-trophy me-1"></i>
            <span class="tracking-summary-btn-label">${t('results_button', 'Results')}</span>
          </button>
          <button type="button"
            class="btn btn-outline-warning btn-sm btn-export-competition-results tracking-summary-btn"
            data-competition-id="${Number.isFinite(competitionId) ? competitionId : ''}"
            data-competition-label="${escapeHtml(competitionLabel || '-')}"
            ${exportButtonDisabled}>
            <i class="bi bi-filetype-pdf me-1"></i>
            <span class="tracking-summary-btn-label">${t('export_results_button', 'Export Results')}</span>
          </button>
        </div>
      </div>
    </div>
  `;

  return card;
}

function syncClassificationVisibilityControls(categoryId, styleId, isVisible) {
  const normalizedCategoryId = String(categoryId);
  const normalizedStyleId = String(styleId);
  updateSidebarCompetitionClassificationVisibilityInState(normalizedCategoryId, normalizedStyleId, isVisible);

  document.querySelectorAll('.js-classification-visible-btn').forEach(button => {
    if (String(button.dataset.categoryId) !== normalizedCategoryId) return;
    if (String(button.dataset.styleId) !== normalizedStyleId) return;
    button.dataset.visible = isVisible ? '1' : '0';
    button.classList.remove('btn-success', 'btn-outline-secondary', 'btn-outline-primary');
    button.classList.add(getSidebarClassificationVisibleButtonClass(isVisible));
    button.innerHTML = renderClassificationVisibleButtonContent(isVisible);
  });

  document.querySelectorAll('.js-classification-visible-text').forEach(text => {
    if (String(text.dataset.categoryId) !== normalizedCategoryId) return;
    if (String(text.dataset.styleId) !== normalizedStyleId) return;
    text.textContent = getClassificationVisibilityText(isVisible);
  });
}

async function setClassificationVisibility(categoryId, styleId, nextVisible) {
  const response = await fetch(`${API_BASE_URL}/api/competitions/set-classification-visible`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event_id: Number(getEvent().id),
      category_id: Number(categoryId),
      style_id: Number(styleId),
      visible: nextVisible
    })
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || t('error_set_classification_visible', 'Error updating result visibility.'));
  }
}

function bindClassificationVisibilityButton(button) {
  button.addEventListener('click', async event => {
    event.preventDefault();
    event.stopPropagation();
    if (button.disabled) return;

    const categoryId = Number(button.dataset.categoryId);
    const styleId = Number(button.dataset.styleId);
    const currentVisible = button.dataset.visible === '1';
    const nextVisible = !currentVisible;

    if (!Number.isFinite(categoryId) || !Number.isFinite(styleId)) {
      showMessageModal(t('error_set_classification_visible', 'Error updating result visibility.'), t('error_title'));
      return;
    }

    const confirmMessage = nextVisible
      ? t('confirm_classification_visible_on', 'Are you sure you want to make the result visible?')
      : t('confirm_classification_visible_off', 'Are you sure you want to hide the result?');

    const confirmed = await showModal(confirmMessage);
    if (!confirmed) return;

    button.disabled = true;
    try {
      await setClassificationVisibility(categoryId, styleId, nextVisible);
      syncClassificationVisibilityControls(categoryId, styleId, nextVisible);
    } catch (error) {
      showMessageModal(error?.message || t('error_set_classification_visible', 'Error updating result visibility.'), t('error_title'));
    } finally {
      if (button.isConnected) {
        button.disabled = false;
      }
    }
  });
}

function renderCompetitions(competitions) {
  const container = document.getElementById('competitionsContainer');
  const showPenaltyAction = shouldShowTrackingPenaltyAction();
  container.innerHTML = '';

  let btnDisabled = '';
  if (getEvent().status === 'finished') {
    btnDisabled = 'disabled';
  }

  if (!competitions || competitions.length === 0) {
    container.innerHTML = `
      <div class="alert alert-warning text-center my-4 lm-notice">
        ${t('no_competitions_found')}
      </div>
    `;
    return;
  }

  competitions.forEach((comp, index) => {

    let statusText;
    if (comp.status === 'OPE') {
      statusText = 'OPEN';
    } else if (comp.status === 'FIN') {
      statusText = 'FINISHED';
    } else if (comp.status === 'CLO') {
      statusText = 'CLOSED';      
    } else if (comp.status === 'PRO') {
      statusText = 'IN PROGRESS';
    } else {
      statusText = comp.status;
    }
    const isFinished = comp.status === 'FIN';
    const isClassificationVisible = parseClassificationVisible(comp.clasification_visible);

    const comparisonCard = buildComparisonSummaryCard(comp, statusText, isFinished, isClassificationVisible);
    container.appendChild(comparisonCard);

    // Tabla de votaciones
    if (!comp.judges.length || !comp.dancers.length) {
      const alertDiv = document.createElement('div');
      alertDiv.className = 'alert alert-info text-center lm-notice';
      alertDiv.textContent = t('no_data');
      container.appendChild(alertDiv);
    } else {
      const competitionId = comp.id ?? comp.competition_id ?? '';
      const competitionLabel = `${comp.category_name || ''}${comp.style_name ? ` - ${comp.style_name}` : ''}`.trim();
      let mobileCardsHTML = '';

      let tableHTML = `
        <table class="table table-bordered align-middle text-center tracking-votes-table">
          <thead>
            <tr>
              <th class="tracking-votes-dancer-head">
                <div class="tracking-votes-dancer-head-content">
                  <span>${t('dancer')}</span>
                  <button
                    type="button"
                    class="btn btn-outline-secondary btn-sm js-change-dancers-order"
                    data-competition-id="${escapeHtml(competitionId)}"
                    ${btnDisabled}>
                    ${escapeHtml(t('change_order', 'Change order'))}
                  </button>
                </div>
              </th>
              ${comp.judges.map(j => `
                <th class="text-center">
                  ${j.name}
                  ${parseJudgeFlag(j.reserve) ? `<span class="badge bg-secondary ms-1" data-bs-toggle="tooltip" data-bs-placement="top" title="${t('judge_in_reserve')}">R</span>` : ''}
                  ${parseJudgeFlag(j.head) ? `<span class="badge bg-dark ms-1" data-bs-toggle="tooltip" data-bs-placement="top" title="${t('judge_is_head', 'Head Judge')}">H</span>` : ''}
                </th>
              `).join('')}              
              <th>${t('total')}</th>
              ${shouldShowAvgPlaceColumn() ? `<th>${t('avg_place')}</th>` : ''}
            </tr>
          </thead>
          <tbody>
      `;

      comp.dancers.forEach(d => {
        const dancerFlagHtml = getDancerFlagImgHtml(d.nationality, {
          className: 'me-2',
          style: 'vertical-align: middle;'
        });
        const penaltiesCount = Number(d?.num_penalties) || 0;
        const hasPenalties = penaltiesCount > 0;
        const penaltiesTooltip = escapeHtml(t('dancer_has_penalties_tooltip', 'Tiene penalizaciones'));
        const penaltiesIndicatorHtml = hasPenalties
          ? `
              <span
                class="tracking-penalties-indicator"
                data-bs-toggle="tooltip"
                data-bs-placement="top"
                title="${penaltiesTooltip}"
                aria-label="${penaltiesTooltip}">
                <i class="bi bi-exclamation-octagon-fill"></i>
                <span>${penaltiesCount}</span>
              </span>
            `
          : '';

        const dancerActionsMenuHtml = `
          <div class="dropdown">
            <button class="btn btn-outline-secondary btn-sm dropdown-toggle"
              type="button"
              data-bs-toggle="dropdown"
              aria-expanded="false" ${btnDisabled}>
              ${t('actions')}
            </button>
            <ul class="dropdown-menu dropdown-menu-end">
              <li>
                <button class="dropdown-item js-no-show"
                  type="button"
                  data-category-id="${comp.category_id}"
                  data-style-id="${comp.style_id}"
                  data-dancer-id="${d.dancer_id ?? d.id}"
                  data-dancer-name="${escapeHtml(d.dancer_name || '')}" ${btnDisabled}>
                  ${t('no_show')}
                </button>
              </li>
              <li>
                <button class="dropdown-item js-disqualify"
                  type="button"
                  data-category-id="${comp.category_id}"
                  data-style-id="${comp.style_id}"
                  data-dancer-id="${d.dancer_id ?? d.id}"
                  data-dancer-name="${escapeHtml(d.dancer_name || '')}" ${btnDisabled}>
                  ${t('disqualify')}
                </button>
              </li>
              ${showPenaltyAction ? `
                <li>
                  <button class="dropdown-item js-penalty-action"
                    type="button"
                    data-competition-id="${competitionId}"
                    data-category-id="${comp.category_id}"
                    data-style-id="${comp.style_id}"
                    data-dancer-id="${d.dancer_id ?? d.id}"
                    data-dancer-name="${escapeHtml(d.dancer_name || '')}"
                    data-competition-label="${escapeHtml(competitionLabel)}"
                    data-assigned-by="O"
                    ${btnDisabled}>
                    ${t('penalty')}
                  </button>
                </li>
              ` : ''}
            </ul>
          </div>
        `;

        const dancerCell = `
          <div class="d-flex align-items-center justify-content-between">
            <div class="d-flex align-items-center">
              ${dancerFlagHtml}
              <span>${d.dancer_name}</span>
            </div>
            <div class="d-flex align-items-center gap-2">
              ${penaltiesIndicatorHtml}
              ${dancerActionsMenuHtml}
              <span class="badge bg-info">#${d.position}</span>
            </div>
          </div>
        `;

        const voteCells = d.votes.map((v, judgeIndex) => {
          // async function resetVote(categoryId, styleId, judgeId, dancerId, rowId) {

          let ind = `${comp.id}-${d.dancer_id}-${v.judge.id}`; // ID de la fila para localizarla en reset

          if (['Completed', 'No Show', 'Disqualified'].includes(v.status)) {

            let showEye = v.status === 'Completed';
            
            return `
              <td class="text-center" id="row-${ind}">
                <div class="tracking-vote-cell-layout">
                  <div class="tracking-vote-cell-side tracking-vote-cell-side-start gap-1">
                    <!-- Ver detalles (izquierda) -->
                    <button class="btn btn-link text-primary p-0 js-show-vote-details"
                      type="button"
                      data-category-id="${comp.category_id}"
                      data-style-id="${comp.style_id}"
                      data-judge-id="${v.judge.id}"
                      data-dancer-id="${d.dancer_id}"
                      data-row-id="${escapeHtml(ind)}"
                      data-dancer-name="${escapeHtml(d.dancer_name || '')}"
                      data-judge-name="${escapeHtml(v.judge.name || '')}"
                      title="${t('ver_detalles')}"
                      style="visibility: ${showEye ? 'visible' : 'hidden'};">
                      <i class="bi bi-eye"></i>
                    </button>
                    ${renderVoteStatusIcons(v)}
                  </div>

                  <!-- Badge (centro) -->
                  <div class="tracking-vote-cell-center">
                    ${renderVoteStatusBadge(v?.status, 'status-badge')}
                  </div>

                  <!-- Reiniciar voto (derecha) -->
                  <div class="tracking-vote-cell-side tracking-vote-cell-side-end">
                    <button class="btn btn-link text-danger p-0 js-reset-vote"
                      type="button"
                      data-category-id="${comp.category_id}"
                      data-style-id="${comp.style_id}"
                      data-judge-id="${v.judge.id}"
                      data-dancer-id="${d.dancer_id}"
                      data-row-id="${escapeHtml(ind)}"
                      data-dancer-name="${escapeHtml(d.dancer_name || '')}"
                      data-judge-name="${escapeHtml(v.judge.name || '')}"
                      title="${t('reiniciar_voto')}" ${btnDisabled}>
                      <i class="bi bi-arrow-counterclockwise"></i>
                    </button>
                  </div>
                </div>
              </td>
            `;

          }

          return `
            <td class="text-center" id="row-${ind}">
              ${renderVoteStatusBadge(v?.status, 'status-badge')}
            </td>
          `;
        }).join('');

        // Asignar ID a la fila combinando competición-dancer-judge (para poder localizarla en reset)
        const mobileVoteRows = d.votes.map((v) => {
          const judge = comp.judges.find(item => String(item?.id) === String(v?.judge?.id)) || v.judge || {};
          const voteRowId = `${comp.id}-${d.dancer_id}-${v?.judge?.id}`;
          const hasVoteActions = ['Completed', 'No Show', 'Disqualified'].includes(v.status);
          const showVoteDetailsAction = v.status === 'Completed';
          const judgeFlags = `
            ${parseJudgeFlag(judge.reserve) ? `<span class="badge bg-secondary ms-1" title="${t('judge_in_reserve')}">R</span>` : ''}
            ${parseJudgeFlag(judge.head) ? `<span class="badge bg-dark ms-1" title="${t('judge_is_head', 'Head Judge')}">H</span>` : ''}
          `;
          const voteActions = hasVoteActions
            ? `
              <span class="tracking-dancer-card__vote-actions">
                ${showVoteDetailsAction ? `
                  <button class="btn btn-outline-primary js-show-vote-details"
                    type="button"
                    data-category-id="${comp.category_id}"
                    data-style-id="${comp.style_id}"
                    data-judge-id="${v.judge.id}"
                    data-dancer-id="${d.dancer_id}"
                    data-row-id="${escapeHtml(voteRowId)}"
                    data-dancer-name="${escapeHtml(d.dancer_name || '')}"
                    data-judge-name="${escapeHtml(v.judge.name || '')}"
                    title="${t('ver_detalles')}"
                    aria-label="${t('ver_detalles')}">
                    <i class="bi bi-eye"></i>
                  </button>
                ` : ''}
                <button class="btn btn-outline-danger js-reset-vote"
                  type="button"
                  data-category-id="${comp.category_id}"
                  data-style-id="${comp.style_id}"
                  data-judge-id="${v.judge.id}"
                  data-dancer-id="${d.dancer_id}"
                  data-row-id="${escapeHtml(voteRowId)}"
                  data-dancer-name="${escapeHtml(d.dancer_name || '')}"
                  data-judge-name="${escapeHtml(v.judge.name || '')}"
                  title="${t('reiniciar_voto')}"
                  aria-label="${t('reiniciar_voto')}" ${btnDisabled}>
                  <i class="bi bi-arrow-counterclockwise"></i>
                </button>
              </span>
            `
            : '';

          return `
            <div class="tracking-dancer-card__vote">
              <div class="tracking-dancer-card__judge">
                <i class="bi bi-person-badge me-1 text-muted" aria-hidden="true"></i>${escapeHtml(judge.name || '-')}${judgeFlags}
              </div>
              <div class="tracking-dancer-card__vote-result">
                ${hasVoteActions ? renderVoteStatusIcons(v) : ''}
                ${renderVoteStatusBadge(v?.status, 'status-badge')}
                ${voteActions}
              </div>
            </div>
          `;
        }).join('');

        const parsedTotalScore = Number(d?.total_score);
        const totalScoreValue = Number.isFinite(parsedTotalScore) ? parsedTotalScore : 0;
        const totalScoreText = formatResultScore(totalScoreValue);
        const parsedTotalPenalties = Number(d?.total_penalties);
        const totalPenaltiesValue = Number.isFinite(parsedTotalPenalties) ? parsedTotalPenalties : 0;
        const totalWithPenaltiesText = formatResultScore(totalScoreValue + totalPenaltiesValue);
        const totalCellHtml = hasPenalties
          ? `
            <div class="d-inline-flex justify-content-center position-relative" style="line-height: 1;">
              <span class="text-danger" style="position: absolute; left: 50%; transform: translate(-50%, -0.75rem); font-size: 0.75em; white-space: nowrap;">${totalWithPenaltiesText}</span>
              <span>${totalScoreText}</span>
            </div>
          `
          : `${totalScoreText}`;
        const avgPlaceText = formatAvgPlace(d.avg_place);
        const penalizedScoreHtml = hasPenalties
          ? `<span class="tracking-dancer-card__score-penalized">${totalWithPenaltiesText}</span>`
          : '';
        mobileCardsHTML += `
          <article class="tracking-dancer-card">
            <div class="tracking-dancer-card__header">
              <div class="tracking-dancer-card__identity">
                ${dancerFlagHtml}
                <span class="tracking-dancer-card__name">${escapeHtml(d.dancer_name || '-')}</span>
              </div>
              <div class="tracking-dancer-card__header-actions">
                ${penaltiesIndicatorHtml}
                ${dancerActionsMenuHtml}
                <span class="badge bg-info">#${d.position}</span>
              </div>
            </div>
            <div class="tracking-dancer-card__scores">
              <div class="tracking-dancer-card__score">
                <span class="tracking-dancer-card__score-label">${t('total')}</span>
                ${penalizedScoreHtml}
                <strong class="tracking-dancer-card__score-value">${totalScoreText}</strong>
              </div>
              ${shouldShowAvgPlaceColumn() ? `
                <div class="tracking-dancer-card__score">
                  <span class="tracking-dancer-card__score-label">${t('avg_place')}</span>
                  <strong class="tracking-dancer-card__score-value">${avgPlaceText}</strong>
                </div>
              ` : ''}
            </div>
            <div class="tracking-dancer-card__votes">${mobileVoteRows}</div>
          </article>
        `;
        tableHTML += `<tr id="row-${comp.id}-${d.id}">${'<td>' + dancerCell + '</td>' + voteCells}        
        <td class="bg-light">${totalCellHtml}</td>
        ${shouldShowAvgPlaceColumn() ? `<td class="bg-light">${avgPlaceText}</td>` : ''}</tr>`;
      });

      tableHTML += '</tbody></table>';
      container.insertAdjacentHTML('beforeend', `
        <div class="tracking-mobile-order-action">
          <button
            type="button"
            class="btn btn-outline-secondary btn-sm js-change-dancers-order"
            data-competition-id="${escapeHtml(competitionId)}"
            ${btnDisabled}>
            <i class="bi bi-list-ol me-1" aria-hidden="true"></i>${escapeHtml(t('change_order', 'Change order'))}
          </button>
        </div>
        <div class="table-responsive tracking-desktop-votes-table tracking-votes-panel mb-3">${tableHTML}</div>
        <div class="tracking-mobile-votes-list mb-3">${mobileCardsHTML}</div>
      `);
    }

    // Separador entre competiciones (menos después de la última)
    if (index < competitions.length - 1) {
      const hr = document.createElement('hr');
      hr.className = 'tracking-separator';
      container.appendChild(hr);
    }
  });

  container.querySelectorAll('.js-no-show').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      await markNoShow(
        btn.dataset.categoryId,
        btn.dataset.styleId,
        btn.dataset.dancerId,
        btn.dataset.dancerName
      );
    });
  });

  container.querySelectorAll('.js-disqualify').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      await markDisqualified(
        btn.dataset.categoryId,
        btn.dataset.styleId,
        btn.dataset.dancerId,
        btn.dataset.dancerName
      );
    });
  });

  container.querySelectorAll('.js-penalty-action').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      await openPenaltyAssignmentModal({
        competitionId: btn.dataset.competitionId,
        categoryId: btn.dataset.categoryId,
        styleId: btn.dataset.styleId,
        dancerId: btn.dataset.dancerId,
        dancerName: btn.dataset.dancerName,
        competitionLabel: btn.dataset.competitionLabel,
        assignedBy: btn.dataset.assignedBy
      });
    });
  });

  container.querySelectorAll('.js-show-vote-details').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      await showVoteDetails(
        Number(btn.dataset.categoryId),
        Number(btn.dataset.styleId),
        Number(btn.dataset.judgeId),
        Number(btn.dataset.dancerId),
        btn.dataset.rowId,
        btn.dataset.dancerName,
        btn.dataset.judgeName
      );
    });
  });

  container.querySelectorAll('.js-reset-vote').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      await resetVote(
        Number(btn.dataset.categoryId),
        Number(btn.dataset.styleId),
        Number(btn.dataset.judgeId),
        Number(btn.dataset.dancerId),
        btn.dataset.rowId,
        btn.dataset.dancerName,
        btn.dataset.judgeName
      );
    });
  });

  container.querySelectorAll('.btn-competition-details').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      await showCompetitionVotingDetails(btn.dataset.categoryId, btn.dataset.styleId);
    });
  });

  container.querySelectorAll('.btn-view-results').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      await showResults(btn.dataset.categoryId, btn.dataset.styleId, btn.dataset.status);
    });
  });

  container.querySelectorAll('.js-classification-visible-btn').forEach(bindClassificationVisibilityButton);
  container.querySelectorAll('.js-change-dancers-order').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (btn.disabled) return;
      await openTrackingDancersOrderModal(btn.dataset.competitionId);
    });
  });

  container.querySelectorAll('.btn-export-competition-results').forEach(button => {
    button.addEventListener('click', async () => {
      if (button.disabled) return;

      const eventId = Number(getEvent()?.id);
      const competitionId = Number(button.dataset.competitionId);
      const competitionLabel = button.dataset.competitionLabel || '-';

      if (!Number.isFinite(eventId) || !Number.isFinite(competitionId)) {
        showMessageModal(t('error_title'), t('error_title'));
        return;
      }

      const confirmTemplate = t(
        'confirm_export_competition_pdf',
        'Are you sure you want to export the PDF for competition {competition}?'
      );
      const confirmMessage = confirmTemplate.replace('{competition}', competitionLabel);

      const confirmed = await showModal(confirmMessage);
      if (!confirmed) return;

      setButtonLoading(button, true, t('exporting', 'Exporting...'));
      try {
        await exportClassificationResults(eventId, [competitionId]);
      } catch (error) {
        console.error('Error exporting competition results:', error);
        showMessageModal(error?.message || t('error_title'), t('error_title'));
      } finally {
        if (button.isConnected) {
          setButtonLoading(button, false);
        }
      }
    });
  });

  initActionDropdowns(container);
}

function initTrackingDancersOrderModal() {
  const modalEl = document.getElementById('dancersOrderModal');
  const listEl = document.getElementById('sortableDancers');
  const saveBtn = document.getElementById('saveDancerOrder');
  if (!modalEl || !listEl || !saveBtn) return;
  if (modalEl.dataset.initialized === '1') return;

  trackingDancersOrderState.modal = bootstrap.Modal.getOrCreateInstance(modalEl);

  if (window.Sortable) {
    trackingDancersOrderState.sortable = new Sortable(listEl, {
      animation: 150,
      onEnd: () => {
        document.querySelectorAll('#sortableDancers .order-number').forEach((el, index) => {
          el.textContent = `${index + 1}.`;
        });
      }
    });
  }

  saveBtn.addEventListener('click', async () => {
    const competitionId = String(listEl.dataset.competitionId || '').trim();
    if (!competitionId) return;

    const dancerIds = Array.from(listEl.querySelectorAll('li'))
      .map(item => item.dataset.id)
      .filter(Boolean);

    setButtonLoading(saveBtn, true, t('loading'));
    try {
      const response = await fetch(`${API_BASE_URL}/api/competitions/${competitionId}/order?event_id=${getEvent().id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          competition_id: competitionId,
          order: dancerIds
        })
      });

      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload?.error || payload?.message || t('error_title'));
      }

      trackingDancersOrderState.modal?.hide();
      await reloadSelectedCompetition({ syncSidebarState: true });
    } catch (error) {
      console.error('Error saving dancers order:', error);
      showMessageModal(error?.message || t('error_title'), t('error_title'));
    } finally {
      setButtonLoading(saveBtn, false);
    }
  });

  modalEl.addEventListener('hidden.bs.modal', () => {
    listEl.innerHTML = '';
    delete listEl.dataset.competitionId;
  });

  modalEl.dataset.initialized = '1';
}

async function openTrackingDancersOrderModal(competitionId) {
  const modalEl = document.getElementById('dancersOrderModal');
  const listEl = document.getElementById('sortableDancers');
  if (!modalEl || !listEl || !competitionId) return;

  const modal = trackingDancersOrderState.modal || bootstrap.Modal.getOrCreateInstance(modalEl);
  trackingDancersOrderState.modal = modal;

  listEl.innerHTML = `
    <li class="list-group-item d-flex align-items-center justify-content-center py-4">
      <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
      <span>${escapeHtml(t('loading'))}</span>
    </li>
  `;
  listEl.dataset.competitionId = competitionId;
  modal.show();

  try {
    const response = await fetch(`${API_BASE_URL}/api/competitions/${competitionId}/dancers?event_id=${getEvent().id}`);
    if (!response.ok) {
      throw new Error('Error fetching dancers');
    }

    const dancers = await response.json();
    listEl.innerHTML = '';

    dancers.forEach(dancer => {
      const li = document.createElement('li');
      li.className = 'list-group-item d-flex align-items-center draggable-item';
      li.dataset.id = dancer.id;
      li.innerHTML = `
        <span class="me-3 text-muted drag-icon"><i class="bi bi-grip-vertical"></i></span>
        <span class="me-2 order-number">${dancer.position}.</span>
        ${getDancerFlagImgHtml(dancer.nationality, { className: 'me-2', style: 'width: 24px;' })}
        <span class="dancer-name">${escapeHtml(dancer.dancer_name)}</span>
      `;
      listEl.appendChild(li);
    });
  } catch (error) {
    console.error('Error loading dancers order modal:', error);
    listEl.innerHTML = `
      <li class="list-group-item text-danger text-center py-3">
        ${escapeHtml(error?.message || t('error_title'))}
      </li>
    `;
  }
}

function initActionDropdowns(container) {
  container.querySelectorAll('[data-bs-toggle="dropdown"]').forEach(btn => {
    if (bootstrap.Dropdown.getInstance(btn)) return;
    new bootstrap.Dropdown(btn, {
      popperConfig: {
        strategy: 'fixed',
        modifiers: [
          { name: 'preventOverflow', options: { boundary: 'viewport' } }
        ]
      }
    });
  });
}

function clearTrackingFeedbackAudio() {
  const player = document.getElementById('trackingFeedbackAudioPlayer');
  if (player) {
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  if (trackingFeedbackAudioUrl) {
    URL.revokeObjectURL(trackingFeedbackAudioUrl);
    trackingFeedbackAudioUrl = '';
  }
}

async function loadTrackingFeedbackAudio(competitionId, judgeId, dancerId, requestId) {
  const section = document.createElement('div');
  section.className = 'col-12 mt-3 text-start';
  section.innerHTML = `
    <label class="form-label fw-semibold" for="trackingFeedbackAudioPlayer">${escapeHtml(t('audio_feedback', 'Audio feedback'))}</label>
    <div role="status">${escapeHtml(t('audio_feedback_loading', 'Loading audio...'))}</div>
  `;
  criteriaContainer.appendChild(section);

  try {
    if (!competitionId) throw new Error(t('audio_feedback_load_error', 'Error loading audio feedback.'));
    const params = new URLSearchParams({
      event_id: String(getEvent().id),
      judge_id: String(judgeId),
      dancer_id: String(dancerId)
    });
    const response = await fetch(`${API_BASE_URL}/api/competitions/${competitionId}/feedback/download?${params.toString()}`);
    if (requestId !== trackingVoteDetailsRequestId) return;
    if (response.status === 404) {
      section.remove();
      return;
    }
    if (!response.ok) throw new Error(t('audio_feedback_load_error', 'Error loading audio feedback.'));
    const blob = await response.blob();
    if (requestId !== trackingVoteDetailsRequestId) return;

    trackingFeedbackAudioUrl = URL.createObjectURL(blob);
    const player = document.createElement('audio');
    player.id = 'trackingFeedbackAudioPlayer';
    player.className = 'tracking-feedback-audio-player';
    player.controls = true;
    player.preload = 'metadata';
    player.src = trackingFeedbackAudioUrl;
    section.querySelector('[role="status"]').replaceWith(player);
  } catch (error) {
    if (requestId !== trackingVoteDetailsRequestId) return;
    const status = section.querySelector('[role="status"]');
    status.className = 'alert alert-danger mb-0';
    status.setAttribute('role', 'alert');
    status.textContent = t('audio_feedback_load_error', 'Error loading audio feedback.');
    console.error('Error loading tracking audio feedback:', error);
  }
}

async function showVoteDetails(categoryId, styleId, judgeId, dancerId, rowId, dancerName, judgeName) {
  if (voteDetailsInFlight.has(rowId)) {
    return;
  }
  voteDetailsInFlight.add(rowId);
  const requestId = ++trackingVoteDetailsRequestId;
  clearTrackingFeedbackAudio();
  const modalEl = document.getElementById('detailsModal');

  document.getElementById('detailsModalLabel').textContent = `${t('judge')}: ${judgeName} / ${t('dancer')}: ${dancerName}`;

  criteriaContainer.innerHTML = '';

  let total = 0;

  try {
    const res = await fetch(`${API_BASE_URL}/api/voting?event_id=${getEvent().id}&judge=${judgeId}&category=${categoryId}&style=${styleId}`);
    if (!res.ok) {
      throw new Error(t('error_fetch_vote_details'));
    }

    const data = await res.json();
    if (requestId !== trackingVoteDetailsRequestId) return;

    const formatCriteriaLabel = (criteria) =>
      getCriteriaDisplayParts(criteria?.name, criteria?.percentage, criteria?.max_score).caption;

    // Filtramos dancerId de data.dancers
    data.dancers = data.dancers.find(d => d.id === dancerId);
    if (!data.dancers) throw new Error(t('error_vote_details_dancer_not_found'));

    data.criteria.forEach(c => {
      const value = data.dancers.scores?.[c.name] ?? '-';
      const col = document.createElement('div');
      col.className = 'col-6 text-center';

      // Solo lectura
      if (typeof value === 'number') total += value;
      col.innerHTML = `
        <div class="mb-1 fw-semibold">${formatCriteriaLabel(c)}</div>
        <span class="badge bg-info fs-5">${value}</span>
      `;    

      criteriaContainer.appendChild(col);
    });

    // Total
    const totalCol = document.createElement('div');
    totalCol.className = 'col-12 mt-3 text-center';
    totalCol.innerHTML = `
      <div class="fw-bold mb-1">${t('total')}</div>
      <span id="totalScore" class="badge bg-success fs-4 px-4">${data.dancers.totalScore}</span>
    `;
    criteriaContainer.appendChild(totalCol);

    if (data.dancers.comments != null) {
      const commentsCol = document.createElement('div');
      commentsCol.className = 'col-12 mt-2 text-start';
      commentsCol.innerHTML = `
        <label class="form-label fw-semibold" for="voteDetailsComments">${t('comments', 'Comments')}</label>
        <textarea
          id="voteDetailsComments"
          class="form-control"
          rows="4"
          readonly
        >${escapeHtml(data.dancers.comments)}</textarea>
      `;
      criteriaContainer.appendChild(commentsCol);
    }

    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);

    // Footer  limpiar primero
    const footer = modal._element.querySelector('.modal-footer');
    footer.innerHTML = `<button type="button" class="btn btn-secondary btn-sm" data-bs-dismiss="modal">${t('close')}</button>`;

    modal.show();
    if (parseJudgeFlag(data.dancers.has_feedback)) {
      void loadTrackingFeedbackAudio(data.dancers.competition_id ?? data.competition?.id, judgeId, dancerId, requestId);
    }
  } catch (error) {
    if (requestId !== trackingVoteDetailsRequestId) return;
    console.error('Error loading vote details modal:', error);
    showMessageModal(error?.message || t('error_fetch_vote_details'), t('error_title'));
  } finally {
    voteDetailsInFlight.delete(rowId);
  }
}

async function resetVote(categoryId, styleId, judgeId, dancerId, rowId, dancerName, judgeName) {

  const confirmed = await showModal(`${t('confirm_reset_1')} "${judgeName}" ${t('confirm_reset_2')} "${dancerName}"?`);

  if (!confirmed) return;

  try {
    const res = await fetch(`${API_BASE_URL}/api/voting/resetVoting?event_id=${getEvent().id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        category_id: categoryId,
        style_id: styleId,
        judge_id: judgeId,
        dancer_id: dancerId
      })
    });

    if (!res.ok) throw new Error('Error al reiniciar el voto');

    const data = await res.json();
    
    if (data.success) {
      await reloadSelectedCompetition({ syncSidebarState: true });
    }


  } catch (err) {
    alert(err.message);
  }
}

async function markNoShow(categoryId, styleId, dancerId, dancerName) {
  const confirmed = await showModal(`${t('confirm_no_show_1')} "${dancerName}"${t('confirm_no_show_2')}`);
  if (!confirmed) return;

  try {
    const res = await fetch(`${API_BASE_URL}/api/voting/markNoShow`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_id: Number(getEvent().id),
        category_id: Number(categoryId),
        style_id: Number(styleId),
        dancer_id: Number(dancerId)
      })
    });

    const data = await res.json();

    if (!res.ok) {
      showMessageModal(data.error || t('error_mark_no_show'), t('error_title'));
      return;
    }

    await reloadSelectedCompetition({ syncSidebarState: true });
  } catch (err) {
    showMessageModal(err.message || t('error_mark_no_show'), t('error_title'));
  }
}

async function markDisqualified(categoryId, styleId, dancerId, dancerName) {
  const confirmed = await showModal(`${t('confirm_disqualify_1')} "${dancerName}"${t('confirm_disqualify_2')}`);
  if (!confirmed) return;

  try {
    const res = await fetch(`${API_BASE_URL}/api/voting/setDesqualified`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event_id: Number(getEvent().id),
        category_id: Number(categoryId),
        style_id: Number(styleId),
        dancer_id: Number(dancerId)
      })
    });

    const data = await res.json();

    if (!res.ok) {
      showMessageModal(data.error || t('error_set_disqualified'), t('error_title'));
      return;
    }

    await reloadSelectedCompetition({ syncSidebarState: true });
  } catch (err) {
    showMessageModal(err.message || t('error_set_disqualified'), t('error_title'));
  }
}

function parseOptionalNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const numericValue = Number(value);
  return Number.isFinite(numericValue) ? numericValue : null;
}

function extractArrayPayload(payload, candidateKeys = []) {
  if (Array.isArray(payload)) return payload;
  for (const key of candidateKeys) {
    if (Array.isArray(payload?.[key])) {
      return payload[key];
    }
  }
  if (Array.isArray(payload?.data)) return payload.data;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.rows)) return payload.rows;
  return [];
}

function normalizePenaltyDefinition(rawPenalty) {
  const id = parseOptionalNumber(rawPenalty?.id ?? rawPenalty?.penalty_id);
  if (id === null) return null;

  let minPenalty = parseOptionalNumber(rawPenalty?.min_penalty);
  let maxPenalty = parseOptionalNumber(rawPenalty?.max_penalty);

  if (minPenalty === null && maxPenalty !== null) minPenalty = maxPenalty;
  if (maxPenalty === null && minPenalty !== null) maxPenalty = minPenalty;
  if (minPenalty === null && maxPenalty === null) {
    minPenalty = 0;
    maxPenalty = 0;
  }

  const safeMin = Math.min(minPenalty, maxPenalty);
  const safeMax = Math.max(minPenalty, maxPenalty);
  const name = String(rawPenalty?.name || '').trim() || `${t('penalty', 'Penalty')} #${id}`;

  return {
    id,
    name,
    forJudges: parseJudgeFlag(rawPenalty?.for_judges),
    minPenalty: safeMin,
    maxPenalty: safeMax,
    isFixedScore: safeMin === safeMax
  };
}

function normalizeCompetitionPenalty(rawPenalty) {
  const penaltyId = parseOptionalNumber(rawPenalty?.penalty_id ?? rawPenalty?.id);
  if (penaltyId === null) return null;
  const rawAssignedBy = String(rawPenalty?.assigned_by || '').trim().toUpperCase();
  const assignedBy = (rawAssignedBy === 'O' || rawAssignedBy === 'J') ? rawAssignedBy : null;

  return {
    penaltyId,
    score: parseOptionalNumber(rawPenalty?.penalty_score),
    assignedBy
  };
}

async function fetchPenaltyDefinitionsForEvent(eventId) {
  const response = await lumoraApiFetch(
    `${API_BASE_URL}/api/penalties?event_id=${eventId}`,
    {},
    { auth: 'required', eventContext: 'current' }
  );
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(payload?.error || t('penalty_modal_load_error', 'Error loading penalties.'));
  }

  const penaltyItems = extractArrayPayload(payload, ['penalties']);
  const uniqueById = new Map();

  penaltyItems.forEach((item) => {
    const normalized = normalizePenaltyDefinition(item);
    if (!normalized) return;
    uniqueById.set(String(normalized.id), normalized);
  });

  return Array.from(uniqueById.values())
    .sort((a, b) => String(a?.name || '').localeCompare(String(b?.name || '')));
}

async function fetchCompetitionPenaltiesForDancer(eventId, competitionId, dancerId) {
  const url = `${API_BASE_URL}/api/competitions/penalties?event_id=${eventId}&competition_id=${competitionId}&dancer_id=${dancerId}`;
  const response = await fetch(url);
  const payload = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 404) return [];
    throw new Error(payload?.error || t('penalty_modal_load_error', 'Error loading penalties.'));
  }

  const competitionPenaltyItems = extractArrayPayload(payload, ['competition_penalties', 'penalties']);
  const uniqueByPenaltyId = new Map();

  competitionPenaltyItems.forEach((item) => {
    const normalized = normalizeCompetitionPenalty(item);
    if (!normalized) return;
    uniqueByPenaltyId.set(String(normalized.penaltyId), normalized);
  });

  return Array.from(uniqueByPenaltyId.values());
}

function renderPenaltyAssignmentLoadingState() {
  return `
    <div class="d-flex align-items-center justify-content-center py-4">
      <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
      <span>${escapeHtml(t('loading'))}</span>
    </div>
  `;
}

function setPenaltyAssignmentSaveDisabled(disabled) {
  const saveBtn = document.getElementById('penaltyAssignmentSaveBtn');
  if (!saveBtn) return;
  saveBtn.disabled = Boolean(disabled);
}

function clearPenaltyAssignmentValidationMessage() {
  const validationEl = document.getElementById('penaltyAssignmentValidation');
  if (!validationEl) return;
  validationEl.textContent = '';
  validationEl.classList.add('d-none');
}

function setPenaltyAssignmentValidationMessage(message) {
  const validationEl = document.getElementById('penaltyAssignmentValidation');
  if (!validationEl) return;
  validationEl.textContent = message || '';
  validationEl.classList.toggle('d-none', !message);
}

function syncPenaltyAssignmentSelectionSummary() {
  const bodyEl = document.getElementById('penaltyAssignmentModalBody');
  const summaryEl = document.getElementById('penaltyAssignmentSummary');
  const totalBadgeEl = document.getElementById('penaltyAssignmentTotalBadge');
  if (!bodyEl || !summaryEl) return;

  const rows = Array.from(bodyEl.querySelectorAll('.js-penalty-row'));
  let selectedCount = 0;
  let totalPenaltyScore = 0;

  rows.forEach((rowEl) => {
    const toggleEl = rowEl.querySelector('.js-penalty-toggle');
    if (!toggleEl?.checked) return;

    selectedCount += 1;
    const scoreInput = rowEl.querySelector('.js-penalty-score');
    const parsedScore = parseOptionalNumber(scoreInput?.value);
    if (parsedScore !== null) {
      totalPenaltyScore += parsedScore;
      return;
    }

    const fixedScore = parseOptionalNumber(rowEl.dataset.minPenalty);
    if (fixedScore !== null) {
      totalPenaltyScore += fixedScore;
    }
  });

  summaryEl.textContent = `${selectedCount} ${t('penalty_modal_selected_count', 'penalties applied')}`;
  if (totalBadgeEl) {
    totalBadgeEl.textContent = `${totalPenaltyScore}`;
  }
}

function syncPenaltyAssignmentRow(rowEl) {
  if (!rowEl) return;

  const toggleEl = rowEl.querySelector('.js-penalty-toggle');
  const scoreInput = rowEl.querySelector('.js-penalty-score');
  const feedbackEl = rowEl.querySelector('.js-penalty-score-feedback');
  if (!toggleEl || !scoreInput) return;

  const isChecked = toggleEl.checked;
  const isFixedScore = rowEl.dataset.fixedScore === '1';
  const minPenalty = parseOptionalNumber(rowEl.dataset.minPenalty);

  scoreInput.classList.remove('is-invalid');
  if (feedbackEl) {
    feedbackEl.textContent = '';
  }

  if (!isChecked) {
    scoreInput.disabled = true;
    scoreInput.readOnly = false;
    scoreInput.value = '';
    return;
  }

  if (isFixedScore) {
    scoreInput.disabled = true;
    scoreInput.readOnly = false;
    scoreInput.value = minPenalty !== null ? String(minPenalty) : '';
    return;
  }

  scoreInput.disabled = false;
  scoreInput.readOnly = false;
  if (scoreInput.value === '' && minPenalty !== null) {
    scoreInput.value = String(minPenalty);
  }
}

function collectPenaltyAssignmentsFromModal() {
  const bodyEl = document.getElementById('penaltyAssignmentModalBody');
  if (!bodyEl) {
    return { isValid: false, assignments: [] };
  }

  const rows = Array.from(bodyEl.querySelectorAll('.js-penalty-row'));
  const assignments = [];
  let isValid = true;

  rows.forEach((rowEl) => {
    const toggleEl = rowEl.querySelector('.js-penalty-toggle');
    const scoreInput = rowEl.querySelector('.js-penalty-score');
    const feedbackEl = rowEl.querySelector('.js-penalty-score-feedback');
    if (!toggleEl || !scoreInput) return;

    scoreInput.classList.remove('is-invalid');
    if (feedbackEl) feedbackEl.textContent = '';

    if (!toggleEl.checked) return;

    const penaltyId = parseOptionalNumber(rowEl.dataset.penaltyId);
    const isFixedScore = rowEl.dataset.fixedScore === '1';
    const minPenalty = parseOptionalNumber(rowEl.dataset.minPenalty);
    const maxPenalty = parseOptionalNumber(rowEl.dataset.maxPenalty);

    if (penaltyId === null) {
      isValid = false;
      return;
    }

    let score = minPenalty;
    if (!isFixedScore) {
      score = parseOptionalNumber(scoreInput.value);
      if (score === null) {
        isValid = false;
        scoreInput.classList.add('is-invalid');
        if (feedbackEl) {
          feedbackEl.textContent = t('penalty_modal_score_required', 'Score is required.');
        }
        return;
      }
      if (
        (minPenalty !== null && score < minPenalty) ||
        (maxPenalty !== null && score > maxPenalty)
      ) {
        isValid = false;
        scoreInput.classList.add('is-invalid');
        if (feedbackEl) {
          feedbackEl.textContent = t('penalty_modal_score_out_of_range', 'Score must be within range.');
        }
        return;
      }
    }

    assignments.push({
      penalty_id: penaltyId,
      penalty_score: score
    });
  });

  return { isValid, assignments };
}

async function saveCompetitionPenalties({ eventId, competitionId, dancerId, assignedBy = 'O', penalties = [] } = {}) {
  const normalizedAssignedBy = String(assignedBy).trim().toUpperCase() === 'J' ? 'J' : 'O';
  const response = await fetch(`${API_BASE_URL}/api/competitions/penalties`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      event_id: Number(eventId),
      competition_id: Number(competitionId),
      dancer_id: Number(dancerId),
      assigned_by: normalizedAssignedBy,
      penalties
    })
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(
      payload?.error
      || payload?.message
      || t('penalty_modal_save_error', 'Error saving penalties.')
    );
  }

  return payload;
}

function renderPenaltyAssignmentModalContent() {
  const bodyEl = document.getElementById('penaltyAssignmentModalBody');
  if (!bodyEl) return;

  const context = penaltyAssignmentState.context || {};
  const penalties = Array.isArray(penaltyAssignmentState.penalties) ? penaltyAssignmentState.penalties : [];
  const allCompetitionPenalties = Array.isArray(penaltyAssignmentState.competitionPenalties)
    ? penaltyAssignmentState.competitionPenalties
    : [];
  const competitionPenalties = context?.assignedBy === 'J'
    ? allCompetitionPenalties.filter(item => item?.assignedBy === 'J')
    : allCompetitionPenalties;

  if (!penalties.length) {
    bodyEl.innerHTML = `
      <div class="alert alert-info mb-0">
        ${escapeHtml(t('penalty_modal_no_penalties', 'No penalties available.'))}
      </div>
    `;
    setPenaltyAssignmentSaveDisabled(true);
    return;
  }

  const selectedByPenaltyId = new Map();
  competitionPenalties.forEach((item) => {
    if (item?.penaltyId === null || item?.penaltyId === undefined) return;
    selectedByPenaltyId.set(String(item.penaltyId), item);
  });

  const rowsHtml = penalties.map((penalty, index) => {
    const selectedPenalty = selectedByPenaltyId.get(String(penalty.id)) || null;
    const isSelected = Boolean(selectedPenalty);
    const scoreValue = isSelected
      ? (penalty.isFixedScore ? penalty.minPenalty : (selectedPenalty?.score ?? ''))
      : '';
    const rangeText = penalty.isFixedScore
      ? String(penalty.minPenalty)
      : `${penalty.minPenalty} - ${penalty.maxPenalty}`;
    const fixedBadge = penalty.isFixedScore
      ? `<span class="badge text-bg-warning text-dark penalty-fixed-badge">${escapeHtml(t('penalty_modal_fixed_score', 'Fixed'))}</span>`
      : '';
    const assignedByBadge = selectedPenalty?.assignedBy === 'O'
      ? `<span class="badge bg-primary">${escapeHtml(t('penalty_modal_assigned_by_org', 'ORGANIZATION'))}</span>`
      : selectedPenalty?.assignedBy === 'J'
        ? `<span class="badge bg-dark">${escapeHtml(t('penalty_modal_assigned_by_jury', 'JURY'))}</span>`
        : '<span class="text-muted">-</span>';
    const forJudgesIcon = penalty.forJudges
      ? '<i class="bi bi-check-circle-fill text-success"></i>'
      : '<i class="bi bi-dash-circle text-muted"></i>';
    const inputId = `penaltyScore_${penalty.id}_${index}`;

    return `
      <tr
        class="js-penalty-row"
        data-penalty-id="${penalty.id}"
        data-min-penalty="${penalty.minPenalty}"
        data-max-penalty="${penalty.maxPenalty}"
        data-fixed-score="${penalty.isFixedScore ? '1' : '0'}"
      >
        <td class="text-center align-middle penalty-col-apply" data-label="${escapeHtml(t('penalty_modal_apply', 'Apply'))}">
          <input class="form-check-input js-penalty-toggle" type="checkbox" aria-label="${escapeHtml(`${t('penalty_modal_apply', 'Apply')}: ${penalty.name}`)}" ${isSelected ? 'checked' : ''}>
        </td>
        <td class="align-middle penalty-col-name">
          <div class="fw-semibold">${escapeHtml(penalty.name)}</div>
        </td>
        <td class="text-center align-middle penalty-col-assigned-by" data-label="${escapeHtml(t('penalty_modal_assigned_by', 'Assigned by'))}">
          ${assignedByBadge}
        </td>
        <td class="text-center align-middle penalty-col-for-judges" data-label="${escapeHtml(t('penalty_modal_for_judges', 'For judges'))}" title="${escapeHtml(t('penalty_modal_for_judges', 'For judges'))}">
          ${forJudgesIcon}
        </td>
        <td class="text-center align-middle penalty-col-range" data-label="${escapeHtml(t('penalty_modal_range', 'Range'))}">
          <div class="d-inline-flex align-items-center justify-content-center gap-1 flex-wrap">
            <span class="badge text-bg-light border">${escapeHtml(rangeText)}</span>
            ${fixedBadge}
          </div>
        </td>
        <td class="align-middle penalty-col-score" data-label="${escapeHtml(t('penalty_modal_score', 'Score'))}">
          <input
            id="${inputId}"
            type="number"
            class="form-control form-control-sm js-penalty-score"
            min="${penalty.minPenalty}"
            max="${penalty.maxPenalty}"
            step="1"
            value="${escapeHtml(scoreValue)}"
            ${(isSelected && !penalty.isFixedScore) ? '' : 'disabled'}
          >
          <div class="invalid-feedback js-penalty-score-feedback"></div>
        </td>
      </tr>
    `;
  }).join('');

  const dancerName = context?.dancerName || t('dancer');
  const competitionLabel = String(context?.competitionLabel || '').trim();

  bodyEl.innerHTML = `
    <div class="mb-3 penalty-assignment-header">
      <div class="d-flex align-items-center justify-content-between gap-2 flex-wrap">
        <div class="penalty-assignment-participant fw-semibold">${escapeHtml(dancerName)}</div>
        <div class="d-inline-flex align-items-center gap-1">
          <span class="badge bg-dark">${escapeHtml(t('penalty_modal_total_penalties_label', 'TOTAL PENALTIES'))}</span>
          <span id="penaltyAssignmentTotalBadge" class="badge bg-danger">0</span>
        </div>
      </div>
      ${competitionLabel
    ? `<span class="badge text-bg-light border penalty-assignment-competition-badge">${escapeHtml(competitionLabel)}</span>`
    : ''}
    </div>
    <div class="table-responsive penalty-assignment-table-wrap">
      <table class="table table-sm table-bordered align-middle mb-2 penalty-assignment-table">
        <thead class="table-light">
          <tr>
            <th class="text-center penalty-col-apply">${escapeHtml(t('penalty_modal_apply', 'Apply'))}</th>
            <th class="penalty-col-name">${escapeHtml(t('penalty_modal_name', 'Penalty'))}</th>
            <th class="text-center penalty-col-assigned-by">${escapeHtml(t('penalty_modal_assigned_by', 'Asignado por'))}</th>
            <th class="text-center penalty-col-for-judges">${escapeHtml(t('penalty_modal_for_judges', 'For judges'))}</th>
            <th class="text-center penalty-col-range">${escapeHtml(t('penalty_modal_range', 'Range'))}</th>
            <th class="penalty-col-score">${escapeHtml(t('penalty_modal_score', 'Score'))}</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>
    </div>
    <div id="penaltyAssignmentValidation" class="alert alert-warning py-2 mb-2 d-none"></div>
    <small class="text-muted" id="penaltyAssignmentSummary"></small>
  `;

  Array.from(bodyEl.querySelectorAll('.js-penalty-row')).forEach(syncPenaltyAssignmentRow);
  syncPenaltyAssignmentSelectionSummary();
  clearPenaltyAssignmentValidationMessage();
  setPenaltyAssignmentSaveDisabled(false);
}

function initPenaltyAssignmentModal() {
  const modalEl = document.getElementById('penaltyAssignmentModal');
  const bodyEl = document.getElementById('penaltyAssignmentModalBody');
  const saveBtn = document.getElementById('penaltyAssignmentSaveBtn');
  if (!modalEl || !bodyEl || !saveBtn) return;
  if (modalEl.dataset.initialized === '1') return;

  bodyEl.addEventListener('change', (event) => {
    const toggleEl = event.target.closest('.js-penalty-toggle');
    if (!toggleEl) return;
    const rowEl = toggleEl.closest('.js-penalty-row');
    syncPenaltyAssignmentRow(rowEl);
    syncPenaltyAssignmentSelectionSummary();
    clearPenaltyAssignmentValidationMessage();
  });

  bodyEl.addEventListener('input', (event) => {
    const scoreInput = event.target.closest('.js-penalty-score');
    if (!scoreInput) return;
    scoreInput.classList.remove('is-invalid');
    const rowEl = scoreInput.closest('.js-penalty-row');
    const feedbackEl = rowEl?.querySelector('.js-penalty-score-feedback');
    if (feedbackEl) {
      feedbackEl.textContent = '';
    }
    clearPenaltyAssignmentValidationMessage();
  });

  saveBtn.addEventListener('click', async () => {
    const { isValid, assignments } = collectPenaltyAssignmentsFromModal();
    if (!isValid) {
      setPenaltyAssignmentValidationMessage(
        t('penalty_modal_validation_error', 'Review penalty scores before continuing.')
      );
      return;
    }

    const context = penaltyAssignmentState.context || {};
    const eventId = parseOptionalNumber(context?.eventId);
    const competitionId = parseOptionalNumber(context?.competitionId);
    const dancerId = parseOptionalNumber(context?.dancerId);
    const assignedBy = String(context?.assignedBy || 'O').trim().toUpperCase() === 'J' ? 'J' : 'O';
    if (eventId === null || competitionId === null || dancerId === null) {
      showMessageModal(t('error_title'), t('error_title'));
      return;
    }

    clearPenaltyAssignmentValidationMessage();
    setButtonLoading(saveBtn, true, t('loading'));

    try {
      const result = await saveCompetitionPenalties({
        eventId,
        competitionId,
        dancerId,
        assignedBy,
        penalties: assignments
      });

      penaltyAssignmentState.competitionPenalties = assignments.map(item => ({
        penaltyId: item.penalty_id,
        score: item.penalty_score,
        assignedBy
      }));

      const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
      modal.hide();
      await reloadSelectedCompetition();

      const fallbackMessage = result?.changed
        ? t('penalty_modal_saved', 'Penalties saved successfully.')
        : t('penalty_modal_no_changes', 'No penalty changes detected.');
      showMessageModal(result?.message || fallbackMessage, t('penalty'), 'success');
    } catch (error) {
      console.error('Error saving competition penalties:', error);
      showMessageModal(
        error?.message || t('penalty_modal_save_error', 'Error saving penalties.'),
        t('error_title')
      );
    } finally {
      setButtonLoading(saveBtn, false);
    }
  });

  modalEl.addEventListener('hidden.bs.modal', () => {
    penaltyAssignmentState.context = null;
    penaltyAssignmentState.penalties = [];
    penaltyAssignmentState.competitionPenalties = [];
    bodyEl.innerHTML = renderPenaltyAssignmentLoadingState();
    setPenaltyAssignmentSaveDisabled(false);
    clearPenaltyAssignmentValidationMessage();
  });

  modalEl.dataset.initialized = '1';
}

async function openPenaltyAssignmentModal({ competitionId, dancerId, dancerName, competitionLabel = '', assignedBy = 'O' } = {}) {
  const modalEl = document.getElementById('penaltyAssignmentModal');
  const bodyEl = document.getElementById('penaltyAssignmentModalBody');
  const modalTitleEl = document.getElementById('penaltyAssignmentModalLabel');
  if (!modalEl || !bodyEl || !modalTitleEl) return;

  const eventId = parseOptionalNumber(getEvent()?.id);
  const parsedCompetitionId = parseOptionalNumber(competitionId);
  const parsedDancerId = parseOptionalNumber(dancerId);

  if (eventId === null || parsedCompetitionId === null || parsedDancerId === null) {
    showMessageModal(t('error_title'), t('error_title'));
    return;
  }

  penaltyAssignmentState.context = {
    eventId,
    competitionId: parsedCompetitionId,
    dancerId: parsedDancerId,
    dancerName: dancerName || t('dancer'),
    competitionLabel,
    assignedBy: String(assignedBy).trim().toUpperCase() === 'J' ? 'J' : 'O'
  };

  modalTitleEl.textContent = t('penalty_modal_title', 'Penalties');
  bodyEl.innerHTML = renderPenaltyAssignmentLoadingState();
  clearPenaltyAssignmentValidationMessage();
  setPenaltyAssignmentSaveDisabled(true);

  const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
  modal.show();

  try {
    const [penalties, competitionPenalties] = await Promise.all([
      fetchPenaltyDefinitionsForEvent(eventId),
      fetchCompetitionPenaltiesForDancer(eventId, parsedCompetitionId, parsedDancerId)
    ]);

    penaltyAssignmentState.penalties = penalties;
    penaltyAssignmentState.competitionPenalties = competitionPenalties;
    renderPenaltyAssignmentModalContent();
  } catch (error) {
    console.error('Error loading competition penalties:', error);
    bodyEl.innerHTML = `
      <div class="alert alert-danger mb-0">
        ${escapeHtml(error?.message || t('penalty_modal_load_error', 'Error loading penalties.'))}
      </div>
    `;
    setPenaltyAssignmentSaveDisabled(true);
  }
}

function showModal(message) {
  return new Promise((resolve) => {
    const modalEl = document.getElementById('deleteModal');
    const modal = bootstrap.Modal.getOrCreateInstance(modalEl);
    const confirmBtn = document.getElementById('confirmDeleteBtn');
    const titleEl = modalEl.querySelector('.modal-title');
    if (titleEl) {
      titleEl.textContent = t('confirm_action_title', 'Confirm action');
    }
    document.getElementById('deleteModalMessage').textContent = message;

    let confirmed = false;

    const onConfirm = () => {
      confirmed = true;
      modal.hide();
    };

    const onHidden = () => {
      confirmBtn.removeEventListener('click', onConfirm);
      modalEl.removeEventListener('hidden.bs.modal', onHidden);
      resolve(confirmed);
    };

    confirmBtn.addEventListener('click', onConfirm);
    modalEl.addEventListener('hidden.bs.modal', onHidden);
    modal.show();
  });
}

function formatResultScore(totalScore) {
  if (getEvent().criteriaConfig === 'WITH_POR') {
    return Number(totalScore ?? 0).toFixed(2);
  }
  return totalScore ?? 0;
}

function formatAvgPlace(avgPlace) {
  return avgPlace ?? '';
}

function shouldShowAvgPlaceColumn() {
  return getEvent().totalSystem === 'AVG_POSJUD';
}

function formatPositionCount(positionCount) {
  if (!positionCount || typeof positionCount !== 'object') return '';
  const entries = Object.entries(positionCount)
    .filter(([, count]) => count !== null && count !== undefined && count !== '')
    .sort((a, b) => Number(a[0]) - Number(b[0]));
  if (!entries.length) return '';
  return entries.map(([pos, count]) => `${pos}(${count})`).join(', ');
}

function formatPositionCountKey(positionCount) {
  if (!positionCount || typeof positionCount !== 'object') return '';
  const entries = Object.entries(positionCount)
    .filter(([, count]) => count !== null && count !== undefined && count !== '')
    .sort((a, b) => Number(a[0]) - Number(b[0]));
  if (!entries.length) return '';
  return entries.map(([pos, count]) => `${pos}:${count}`).join('|');
}

function getResultsDisplayPositions(results) {
  return getDisplayPositionsByScore(
    results,
    (result) => String(formatResultScore(result?.total_score))
  );
}

async function fetchCompetitionTrackingResults(categoryId, styleId) {
  const url = `${API_BASE_URL}/api/competitions/tracking/results?event_id=${getEvent().id}&category_id=${categoryId}&style_id=${styleId}`;
  const response = await fetch(url);
  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(payload?.error || payload?.message || 'Error loading results');
  }

  return Array.isArray(payload) ? payload : [];
}

function updateResultsPositions(tbody) {
  const rows = Array.from(tbody.querySelectorAll('tr'));
  const displayPositions = getDisplayPositionsByScore(
    rows,
    (row) => row.dataset.score || ''
  );

  rows.forEach((row, index) => {
    const cell = row.querySelector('td');
    if (!cell) return;
    const position = displayPositions[index];
    const positionText = `${position}`;
    if (row.dataset.draggable === 'true') {
      cell.innerHTML = `<i class="bi bi-grip-vertical text-muted me-2 tie-move-icon" aria-hidden="true"></i>${positionText}`;
    } else {
      cell.textContent = positionText;
    }
  });
}

function initResultsTieSorting(bodyEl, status) {
  if (status !== 'FIN') return;
  if (!getEvent().canDecidePositions || !window.Sortable) return;

  const tbody = bodyEl.querySelector('tbody');
  if (!tbody) return;

  const rows = Array.from(tbody.querySelectorAll('tr'));
  if (!rows.length) return;

  const usesAvgPosJud = getEvent().totalSystem === 'AVG_POSJUD';
  const getTieKey = (row) => {
    if (usesAvgPosJud) {
      const avgPlace = row.dataset.avgPlace || '';
      const positionCountKey = row.dataset.positionCountKey || '';
      return `${avgPlace}|${positionCountKey}`;
    }
    return row.dataset.score || '';
  };

  const scoreCounts = rows.reduce((acc, row) => {
    const key = getTieKey(row);
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});

  let hasTies = false;
  rows.forEach(row => {
    const key = getTieKey(row);
    if (scoreCounts[key] > 1) {
      row.dataset.draggable = 'true';
      row.classList.add('results-draggable');
      const firstCell = row.querySelector('td');
      if (firstCell && !firstCell.querySelector('.tie-move-icon')) {
        firstCell.insertAdjacentHTML(
          'afterbegin',
          '<i class="bi bi-grip-vertical text-muted me-2 tie-move-icon" aria-hidden="true"></i>'
        );
      }
      hasTies = true;
    } else {
      row.dataset.draggable = 'false';
    }
  });

  if (!hasTies) return;

  new Sortable(tbody, {
    animation: 150,
    draggable: 'tr[data-draggable="true"]',
    onMove: (evt) => {
      const draggedKey = evt.dragged ? getTieKey(evt.dragged) : '';
      const relatedKey = evt.related ? getTieKey(evt.related) : '';
      if (!draggedKey || !relatedKey) return false;
      return draggedKey === relatedKey;
    },
    onEnd: () => updateResultsPositions(tbody)
  });
}

function buildClassificationFromResultsTable(tbody, resultsData) {
  const rows = Array.from(tbody.querySelectorAll('tr'));
  const byId = new Map();
  if (Array.isArray(resultsData)) {
    resultsData.forEach(item => {
      const key = item?.dancer_id ?? item?.id;
      if (key !== undefined && key !== null) {
        byId.set(String(key), item);
      }
    });
  }

  return rows.map((row, index) => {
    const dancerIdRaw = row.dataset.dancerId;
    const dancerId = dancerIdRaw !== undefined ? String(dancerIdRaw) : null;
    if (dancerId && byId.has(dancerId)) {
      return { ...byId.get(dancerId) };
    }

    const avgPlaceRaw = row.dataset.avgPlace;
    const totalScoreRaw = row.dataset.score;
    return {
      dancer_id: dancerId ? Number(dancerId) : null,
      dancer_name: null,
      dancer_nationality: null,
      total_score: totalScoreRaw !== undefined && totalScoreRaw !== '' ? Number(totalScoreRaw) : null,
      avg_place: avgPlaceRaw !== undefined && avgPlaceRaw !== '' ? Number(avgPlaceRaw) : null
    };
  });
}

async function showResults(categoryId, styleId, status) {
  const modalEl = document.getElementById('resultsModal');
  const bodyEl = document.getElementById('resultsModalBody');
  const modalTitle = document.getElementById('resultsModalLabel');
  const saveClassificationBtn = document.getElementById('saveClassificationBtn');
  const showAvgPlace = shouldShowAvgPlaceColumn();
  const showPositions = showAvgPlace && status === 'FIN';

  modalTitle.textContent = t('view_results');
  if (modalEl) {
    modalEl.dataset.categoryId = categoryId;
    modalEl.dataset.styleId = styleId;
    const dialogEl = modalEl.querySelector('.modal-dialog');
    if (dialogEl) {
      dialogEl.classList.toggle('results-modal-wide', showPositions);
    }
  }
  if (saveClassificationBtn) {
    if (getEvent().canDecidePositions) {
      saveClassificationBtn.classList.remove('d-none');
      saveClassificationBtn.disabled = false;
    } else {
      saveClassificationBtn.classList.add('d-none');
    }
  }
  const provisionalNote = status !== 'FIN'
    ? `
      <div class="alert alert-warning text-center mb-3">
        ${t('results_provisional')}
      </div>
    `
    : '';

  bodyEl.innerHTML = `
    ${provisionalNote}
    <div class="d-flex align-items-center justify-content-center py-4">
      <span class="spinner-border spinner-border-sm me-2" role="status" aria-hidden="true"></span>
      <span>${t('loading')}</span>
    </div>
  `;

  const modal = new bootstrap.Modal(modalEl);
  modal.show();

  try {
    const results = await fetchCompetitionTrackingResults(categoryId, styleId);
    if (modalEl) {
      modalEl._resultsData = results;
    }

    if (!results || results.length === 0) {
      bodyEl.innerHTML = `
        <div class="alert alert-info text-center mb-0">
          ${t('no_votes_yet')}
        </div>
      `;
      return;
    }

    const displayPositions = getResultsDisplayPositions(results);
    const rows = results.map((r, index) => {
      const dancerFlagHtml = getDancerFlagImgHtml(r.dancer_nationality, {
        className: 'me-2',
        style: 'vertical-align: middle;'
      });
      const dancerCell = `
        <div class="d-flex align-items-center gap-2 results-dancer-row">
          <div class="d-flex align-items-center results-dancer-content">
            ${dancerFlagHtml}
            <span class="results-dancer-name">${r.dancer_name}</span>
          </div>
        </div>
      `;
      const scoreValue = formatResultScore(r.total_score);
      const scoreKey = String(scoreValue);
      const avgPlaceText = formatAvgPlace(r.avg_place);
      const positionCountText = formatPositionCount(r.positionCount);
      const positionCountKey = formatPositionCountKey(r.positionCount);
      const dancerId = r.dancer_id ?? r.id ?? '';
      const avgPlaceKey = r.avg_place ?? '';
      return `
        <tr data-score="${scoreKey}" data-dancer-id="${dancerId}" data-avg-place="${avgPlaceKey}" data-position-count-key="${positionCountKey}">
          <td class="fw-semibold">${displayPositions[index]}</td>
          <td class="results-dancer-cell">${dancerCell}</td>
          <td class="fw-semibold">${scoreValue}</td>
          ${showPositions ? `<td class="fw-semibold">${positionCountText}</td>` : ''}
          ${showAvgPlace ? `<td class="fw-semibold">${avgPlaceText}</td>` : ''}
        </tr>
      `;
    }).join('');

    bodyEl.innerHTML = `
      ${provisionalNote}
      <div class="table-responsive">
        <table class="table table-bordered align-middle text-center mb-0">
          <thead class="table-light">
            <tr>
              <th>#</th>
              <th>${t('dancer')}</th>
              <th>${t('total')}</th>
              ${showPositions ? `<th>${t('positions')}</th>` : ''}
              ${showAvgPlace ? `<th>${t('avg_place')}</th>` : ''}
            </tr>
          </thead>
          <tbody>
            ${rows}
          </tbody>
        </table>
      </div>
    `;

    initResultsTieSorting(bodyEl, status);
  } catch (err) {
    console.error('Error fetching results:', err);
    bodyEl.innerHTML = `
      ${provisionalNote}
      <div class="alert alert-danger text-center mb-0">
        ${t('error_title')}
      </div>
    `;
  }
}




