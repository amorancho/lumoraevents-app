function initCompetitionsTab() {
  const view = getRegistrationView('competitions');
  if (view.initialized) return;
  const registrationState = view.state;
  const fetch = bindRegistrationViewRequest(view, window.fetch);
  const fetchSchoolRecord = bindRegistrationViewRequest(view, window.fetchSchoolRecord);
  const fetchRegistrationCategories = bindRegistrationViewRequest(view, window.fetchRegistrationCategories);
  const fetchRegistrationStyles = bindRegistrationViewRequest(view, window.fetchRegistrationStyles);
  const fetchRegistrationParticipants = bindRegistrationViewRequest(view, window.fetchRegistrationParticipants);
  const tableBody = document.getElementById('registrationsTable');
  const mobileCards = document.getElementById('registrationsMobileCards');
  const countEl = document.getElementById('registrationsCount');
  const feeTotalEl = document.getElementById('registrationsFeeTotal');
  const feeTypeEl = document.getElementById('registrationsFeeType');
  const feeSummaryEl = feeTotalEl?.closest('.school-registrations-fee');
  const emptyEl = document.getElementById('registrationsEmpty');
  const createBtn = document.getElementById('createRegistrationBtn');
  const copyTsvBtn = document.getElementById('competitionsCopyTsvBtn');
  const modalEl = document.getElementById('registrationModal');
  const audioModalEl = document.getElementById('registrationAudioModal');
  const deleteModalEl = document.getElementById('deleteRegistrationModal');
  const deleteAudioModalEl = document.getElementById('deleteAudioModal');
  const membersModalEl = document.getElementById('registrationMembersModal');
  const confirmModalEl = document.getElementById('confirmRegistrationModal');

  if (!tableBody || !mobileCards || !modalEl || !audioModalEl || !deleteModalEl || !membersModalEl || !confirmModalEl) {
    return;
  }

  view.initialized = true;
  const user = getUserFromToken();
  if (!user || !user.id) {
    showMessageModal(t('registration_school_no_user', 'No user found.'), t('error_title', 'Error'));
    return;
  }
  const isSchoolUser = `${user?.role || ''}`.toLowerCase() === 'school';

  const form = document.getElementById('registrationForm');
  const elements = {
    id: document.getElementById('registrationId'),
    choreographyName: document.getElementById('choreographyName'),
    participantsCountAddon: document.getElementById('registrationParticipantsCountAddon'),
    choreoName: document.getElementById('registrationChoreoName'),
    choreographer: document.getElementById('choreographerName'),
    category: document.getElementById('registrationCategory'),
    style: document.getElementById('registrationStyle'),
    observations: document.getElementById('registrationObservations'),
    categoryInfo: document.getElementById('categoryRuleInfo'),
    statusWrapper: document.getElementById('registrationStatusWrapper'),
    statusBadge: document.getElementById('registrationStatusBadge'),
    totalAmountWrapper: document.getElementById('registrationTotalAmountWrapper'),
    totalAmountValue: document.getElementById('registrationTotalAmountValue'),
    rejectWrapper: document.getElementById('registrationRejectReasonWrapper'),
    rejectReason: document.getElementById('registrationRejectReason'),
    participantSelect: document.getElementById('registrationParticipantSelect'),
    addMemberBtn: document.getElementById('addRegistrationMemberBtn'),
    membersTable: document.getElementById('registrationMembersTable'),
    membersMobileCards: document.getElementById('registrationMembersMobileCards'),
    memberPicker: document.getElementById('registrationMemberPicker'),
    memberSearch: document.getElementById('registrationMemberSearch'),
    availableMembers: document.getElementById('registrationAvailableMembers'),
    availableMembersEmpty: document.getElementById('registrationAvailableMembersEmpty'),
    membersCount: document.getElementById('registrationMembersCount'),
    membersOutOfRangeInfo: document.getElementById('registrationMembersOutOfRangeInfo'),
    membersBelowRangeNote: document.getElementById('registrationMembersBelowRangeNote'),
    membersEmpty: document.getElementById('registrationMembersEmpty'),
    membersSaveBtn: document.getElementById('registrationMembersSaveBtn'),
    membersRuleInfo: document.getElementById('registrationMembersRuleInfo'),
    membersChoreo: document.getElementById('registrationMembersChoreo'),
    membersCategory: document.getElementById('registrationMembersCategory'),
    membersStyle: document.getElementById('registrationMembersStyle'),
    membersAgeInfoBtn: document.getElementById('registrationMembersAgeInfoBtn'),
    membersGenderHeader: document.querySelector('#registrationMembersModal th[data-i18n="registration_competitions_member_gender"]'),
    membersAuthorizationHeader: document.querySelector('#registrationMembersModal .registration-members-authorization-header'),
    saveBtn: document.getElementById('registrationSaveBtn'),
    membersForm: document.getElementById('registrationMembersForm'),
    membersId: document.getElementById('registrationMembersId'),
    modalTitle: document.getElementById('registrationModalTitle'),
    deleteMessage: document.getElementById('deleteRegistrationMessage'),
    confirmDeleteBtn: document.getElementById('confirmDeleteRegistrationBtn'),
    confirmMessage: document.getElementById('confirmRegistrationMessage'),
    confirmAcceptWrapper: document.getElementById('confirmRegistrationAcceptWrapper'),
    confirmAcceptCheck: document.getElementById('confirmRegistrationAcceptCheck'),
    confirmAcceptText: document.getElementById('confirmRegistrationAcceptText'),
    confirmRegistrationBtn: document.getElementById('confirmRegistrationBtn'),
    audioDeleteModal: deleteAudioModalEl,
    audioDeleteMessage: document.getElementById('deleteAudioMessage'),
    audioDeleteConfirmBtn: document.getElementById('confirmDeleteAudioBtn'),
    audioSection: document.getElementById('registrationAudioSection')
  };

  const registrationModal = new bootstrap.Modal(modalEl);
  const registrationAudioModal = new bootstrap.Modal(audioModalEl);
  const deleteModal = new bootstrap.Modal(deleteModalEl);
  const audioDeleteModal = deleteAudioModalEl ? new bootstrap.Modal(deleteAudioModalEl) : null;
  const registrationMembersModal = new bootstrap.Modal(membersModalEl);
  const confirmModal = new bootstrap.Modal(confirmModalEl);
  const audioElements = {
    modal: audioModalEl,
    choreo: document.getElementById('registrationAudioModalChoreo'),
    category: document.getElementById('registrationAudioModalCategory'),
    style: document.getElementById('registrationAudioModalStyle'),
    statusBadge: document.getElementById('registrationAudioModalStatusBadge'),
    uploadControls: document.getElementById('registrationAudioModalUploadControls'),
    dropzone: document.getElementById('registrationAudioModalDropzone'),
    input: document.getElementById('registrationAudioModalInput'),
    browseBtn: document.getElementById('registrationAudioModalBrowseBtn'),
    name: document.getElementById('registrationAudioModalName'),
    duration: document.getElementById('registrationAudioModalDuration'),
    size: document.getElementById('registrationAudioModalSize'),
    min: document.getElementById('registrationAudioModalMin'),
    max: document.getElementById('registrationAudioModalMax'),
    error: document.getElementById('registrationAudioModalError'),
    unsavedWarning: document.getElementById('registrationAudioModalUnsavedWarning'),
    discardBtn: document.getElementById('registrationAudioModalDiscardBtn'),
    removeBtn: document.getElementById('registrationAudioModalRemoveBtn'),
    saveBtn: document.getElementById('registrationAudioModalSaveBtn')
  };
  const registrationHasMusic = (registration) => Number(registration?.has_music) === 1 || registration?.has_music === true || Boolean(registration?.audio);

  const registrationEndpoints = {
    list: '/api/registrations/choreographies',
    registerChoreography: '/api/registrations/choreographies',
    registration: '/api/registrations/choreographies',
    members: (id) => `/api/registrations/choreographies/${id}/members`,
    detail: (id) => `/api/registrations/${id}`,
    confirm: (id) => `/api/registrations/choreographies/${id}/confirm`,
    desconfirm: (id) => `/api/registrations/choreographies/${id}/desconfirm`,
    music: (id) => `/api/registrations/choreographies/${id}/music`
  };

  let participantSelect = null;
  let participantsById = new Map();
  let categoryById = new Map();
  let styleById = new Map();
  let selectedMembers = [];
  let registrationToDelete = null;
  let registrationToConfirm = null;
  let confirmAction = 'confirm';
  let membersRegistration = null;
  let membersCategoryId = null;
  let audioRegistration = null;
  let registrationsTooltipInstances = [];
  let audioState = {
    file: null,
    duration: null,
    minDuration: null,
    maxDuration: null,
    existingName: '',
    existingDuration: null,
    existingSize: null,
    hasRemote: false,
    isValid: true
  };
  const saveBtnLabel = elements.saveBtn ? elements.saveBtn.textContent : '';
  const membersSaveBtnLabel = elements.membersSaveBtn ? elements.membersSaveBtn.textContent : '';
  const audioSaveBtnLabel = audioElements.saveBtn ? audioElements.saveBtn.textContent : '';
  let audioModalDiscardRequested = false;

  const getEventIdValue = () => {
    const eventObj = getEvent();
    return eventObj.id;
  };

  const safeJson = async (res) => {
    try {
      return await res.json();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      return null;
    }
  };

  const normalizeNumber = (value) => {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  };

  const getLanguage = () => getCurrentAppLanguage?.() || document.documentElement.getAttribute('lang') || 'es';

  const formatCurrencyDisplay = (value) => {
    const cents = normalizeNumber(value);
    const amount = (cents ?? 0) / 100;
    return new Intl.NumberFormat(getLanguage(), {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(amount);
  };

  const getCategoryRegistrationPrice = (category) => {
    const currentPrice = Array.isArray(category?.prices)
      ? category.prices.find(price => price?.is_current === true || price?.is_current === 1)
      : null;
    // The API resolves the current tariff; the base price can still be zero.
    for (const value of [category?.reg_price_by_date, currentPrice?.price, category?.registration_price]) {
      if (value == null || String(value).trim() === '') continue;
      const price = normalizeNumber(value);
      if (price !== null && price >= 0) return price;
    }
    return null;
  };

  const getSelectedCategory = () => {
    const categoryId = elements.category ? elements.category.value : '';
    if (!categoryId) return null;
    return categoryById.get(`${categoryId}`) || null;
  };

  const updateIndividualChoreographyName = () => {
    if (form?.dataset.mode !== 'create' || getEvent()?.registrationIndividual !== true) return;
    const category = getSelectedCategory();
    if (Number(category?.min_par) === 1 && Number(category?.max_par) === 1
      && elements.choreographyName && registrationState.school?.name) {
      elements.choreographyName.value = registrationState.school.name;
    }
  };

  const getSelectedCategorySupplement = (category) => {
    const styleId = elements.style?.value;
    if (!styleId || !Array.isArray(category?.supplements)) return 0;
    const supplement = category.supplements.find(item =>
      Number(item.category_id) === Number(category.id)
      && Number(item.style_id) === Number(styleId)
      && Number(item.event_id) === Number(getEvent()?.id));
    const price = Number(supplement?.price);
    return Number.isSafeInteger(price) && price >= 0 ? price : 0;
  };

  const getRegistrationCategoryId = (registration) => registration?.reg_category_id
    ?? registration?.category_id
    ?? registration?.reg_category?.id
    ?? registration?.reg_category
    ?? '';

  const getRegistrationStyleId = (registration) => registration?.reg_style_id
    ?? registration?.style_id
    ?? registration?.reg_style?.id
    ?? registration?.reg_style
    ?? '';

  const getMembersCategory = () => {
    if (!membersCategoryId) return null;
    return categoryById.get(`${membersCategoryId}`) || null;
  };

  const getRegistrationParticipantsCount = (registration) => {
    if (!registration) return 0;
    const directCount = registration.member_count
      ?? registration.members_count
      ?? registration.participants_count
      ?? registration.num_participants;
    if (directCount !== undefined && directCount !== null) {
      return Number(directCount) || 0;
    }
    if (Array.isArray(registration.members)) return registration.members.length;
    if (Array.isArray(registration.participants)) return registration.participants.length;
    return 0;
  };

  const formatParticipantsCountLabel = (registration) => {
    const count = getRegistrationParticipantsCount(registration);
    const suffix = count === 1
      ? t('registration_competitions_member_single', 'miembro')
      : t('registration_competitions_member_plural', 'miembros');
    return `${count} ${suffix}`;
  };

  const getRegistrationTotalAmount = (registration) => {
    return normalizeNumber(registration?.total_amount) ?? 0;
  };

  const getRegistrationPrice = (registration) => {
    return normalizeNumber(registration?.registration_price);
  };

  const isIndividualCategory = (category) => {
    if (!category) return false;
    const minPar = normalizeNumber(category.min_par);
    const maxPar = normalizeNumber(category.max_par);
    return minPar === 1 && maxPar === 1;
  };

  const categoryHasAgeRange = (category) => {
    if (!category) return false;
    const minYears = normalizeNumber(category.min_years);
    const maxYears = normalizeNumber(category.max_years);
    return minYears !== null || maxYears !== null;
  };

  const getCategoryMaxOutOfRange = (category, memberCount) => {
    const limit = normalizeNumber(category?.max_outofrange) ?? 0;
    return category?.outofrange_type === 'P' ? Math.ceil(memberCount * limit / 100) : limit;
  };

  const formatCategoryMaxOutOfRange = (category) => {
    const limit = normalizeNumber(category?.max_outofrange);
    if (limit === null) return '-';
    return category?.outofrange_type === 'P'
      ? `${limit}%`
      : `${limit} ${t('registration_categories_outofrange_people', 'people')}`;
  };

  const updateMembersAgeHeaderTooltip = () => {
    syncRegistrationAgeTooltipButton(elements.membersAgeInfoBtn);
  };

  const syncMembersGenderUi = () => {
    if (elements.membersGenderHeader) {
      elements.membersGenderHeader.classList.toggle('d-none', !Boolean(getEvent()?.showGender));
    }
    if (elements.membersAuthorizationHeader) {
      elements.membersAuthorizationHeader.classList.toggle('d-none', getEvent()?.hasAuthorizations !== true);
    }
  };

  const getMemberAgeValue = (member) => calculateAge(
    getDateOnlyValue(member?.date_of_birth),
    getRegistrationAgeReferenceDate()
  );

  const getMemberAgeRangeStatus = (member, category = getMembersCategory()) => {
    return getRegistrationMemberAgeRangeStatus(member, category);
  };

  const getAboveAgeRangeMembersCount = (members = selectedMembers, category = getMembersCategory()) => {
    if (!Array.isArray(members) || !categoryHasAgeRange(category)) return 0;
    return members.reduce(
      (count, member) => count + (getMemberAgeRangeStatus(member, category) === 'above' ? 1 : 0),
      0
    );
  };

  const updateCategoryInfo = () => {
    if (!elements.categoryInfo) return;
    const category = getSelectedCategory();
    if (!category) {
      elements.categoryInfo.innerHTML = '';
      return;
    }

    const minLabel = t('registration_competitions_rule_min', 'Min');
    const maxLabel = t('registration_competitions_rule_max', 'Max');
    const participantsLabel = t('registration_competitions_table_participants', 'Participantes');
    const ageRequirementsLabel = category.years_validation === 'BY_YEAR'
      ? t('registration_competitions_rule_birth_year', 'AÑO NACIMIENTO')
      : t('registration_competitions_rule_age', 'Edad');
    const musicLabel = t('registration_competitions_table_music', 'Música');
    const musicDurationLabel = t('registration_categories_field_music_max_duration', 'Duración música');
    const economicsLabel = t('registration_competitions_rule_economics', 'Información económica');
    const minPar = normalizeNumber(category.min_par);
    const maxPar = normalizeNumber(category.max_par);
    const minYears = normalizeNumber(category.min_years);
    const maxYears = normalizeNumber(category.max_years);
    const musicMaxDuration = normalizeNumber(category.music_max_duration);
    const maxOutOfRangeLabel = t('registration_competitions_rule_max_outofrange', 'Máx. fuera');
    const participantsInfo = `
      <div class="registration-category-info-card registration-category-info-card--rules">
        <div class="registration-category-info-title">
          <i class="bi bi-people"></i>
          <span>${participantsLabel}</span>
        </div>
        <div class="registration-category-info-values">
          <span><strong>${minLabel}:</strong> ${minPar ?? '-'}</span>
          <span><strong>${maxLabel}:</strong> ${maxPar ?? '-'}</span>
        </div>
      </div>
    `;
    const hasAgeInfo = categoryHasAgeRange(category);
    const ageInfo = hasAgeInfo
      ? `
        <div class="registration-category-info-card registration-category-info-card--age">
          <div class="registration-category-info-title">
            <i class="bi bi-hourglass-split"></i>
            <span>${ageRequirementsLabel}</span>
          </div>
          <div class="registration-category-info-values">
            <span><strong>${minLabel}:</strong> ${minYears ?? '-'}</span>
            <span><strong>${maxLabel}:</strong> ${maxYears ?? '-'}</span>
            <span><strong>${maxOutOfRangeLabel}:</strong> ${formatCategoryMaxOutOfRange(category)}</span>
          </div>
        </div>
      `
      : '';
    const musicInfo = `
      <div class="registration-category-info-card registration-category-info-card--music">
        <div class="registration-category-info-title">
          <i class="bi bi-music-note-beamed"></i>
          <span>${musicLabel}</span>
        </div>
        <div class="registration-category-info-values">
          <span><strong>${musicDurationLabel}:</strong> ${musicMaxDuration == null ? '-' : formatDuration(musicMaxDuration)}</span>
        </div>
      </div>
    `;

    const pricePerPaxLabel = t('registration_categories_field_price', 'Precio por pax');
    const supplement = getSelectedCategorySupplement(category);
    const supplementInfo = supplement > 0
      ? `<span><strong>${t('registration_supplements_amount', 'Supplement')}:</strong> +${formatCurrencyDisplay(supplement)}</span>`
      : '';
    const economicsValue = `<span><strong>${pricePerPaxLabel}:</strong></span>${supplementInfo}`;
    const feeExemptionInfo = Number(category.apply_fee ?? 1) === 1
      ? ''
      : `<span aria-hidden="true">·</span><span>${t('registration_categories_no_fee', 'No aplica Fee')}</span>`;
    const economicsInfo = `
      <div class="registration-category-info-card registration-category-info-card--economics">
        <div class="registration-category-info-title">
          <i class="bi bi-cash-stack"></i>
          <span>${economicsLabel}</span>
        </div>
        <div class="registration-category-info-values">
          ${economicsValue}
          ${feeExemptionInfo}
        </div>
      </div>
    `;

    const gridClassName = hasAgeInfo
      ? 'registration-category-info-grid'
      : 'registration-category-info-grid registration-category-info-grid--no-age';
    elements.categoryInfo.innerHTML = `<div class="${gridClassName}">${participantsInfo}${ageInfo}${musicInfo}${economicsInfo}</div>`;
    elements.categoryInfo.querySelector('.registration-category-info-card--economics').appendChild(
      createRegistrationCategoryPriceRanges(category, {
        fallbackPrice: getCategoryRegistrationPrice(category),
        freeLabel: t('registration_competitions_free_registration', 'Inscripción gratuita'),
        showCurrentLabel: true,
        supplement
      })
    );
  };

  const formatDuration = (value) => {
    const totalSeconds = Math.round(Number(value));
    if (!Number.isFinite(totalSeconds)) return '-';
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${String(seconds).padStart(2, '0')}`;
  };

  const formatBytes = (value) => {
    const bytes = Number(value);
    if (!Number.isFinite(bytes)) return '-';
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    const mb = kb / 1024;
    return `${mb.toFixed(1)} MB`;
  };

  const setAudioSectionVisible = (visible) => {
    if (!elements.audioSection) return;
    elements.audioSection.classList.toggle('d-none', !visible);
  };

  const setAudioUploadControlsVisible = (visible) => {
    if (!audioElements.uploadControls) return;
    audioElements.uploadControls.classList.toggle('d-none', !visible);
  };

  const setAudioRemoveVisible = (visible) => {
    if (!audioElements.removeBtn) return;
    audioElements.removeBtn.classList.toggle('d-none', !visible);
  };

  const setAudioError = (message) => {
    if (!audioElements.error) return;
    if (message) {
      audioElements.error.textContent = message;
      audioElements.error.classList.remove('d-none');
    } else {
      audioElements.error.textContent = '';
      audioElements.error.classList.add('d-none');
    }
  };

  const setAudioUnsavedWarningVisible = (visible) => {
    if (!audioElements.unsavedWarning) return;
    audioElements.unsavedWarning.classList.toggle('d-none', !visible);
  };

  const validateAudioDuration = () => {
    if (!audioState.file) {
      audioState.isValid = true;
      setAudioError('');
      if (audioElements.saveBtn) audioElements.saveBtn.disabled = true;
      return true;
    }

    if (audioState.duration == null) {
      audioState.isValid = false;
      setAudioError('No se pudo leer la duracion del audio.');
      if (audioElements.saveBtn) audioElements.saveBtn.disabled = true;
      return false;
    }

    const TIME_EXTRA = getEvent().musicExtraTime || 0;
    if (audioState.minDuration != null && audioState.duration < audioState.minDuration) {
      audioState.isValid = false;
      const minError = t('registration_audio_min_duration_error', 'La duración no alcanza el mínimo permitido ({duration}).')
        .replace('{duration}', formatDuration(audioState.minDuration));
      setAudioError(minError);
      if (audioElements.saveBtn) audioElements.saveBtn.disabled = true;
      return false;
    }

    const maxDuration = audioState.maxDuration != null ? audioState.maxDuration + TIME_EXTRA : null;
    if (maxDuration != null && audioState.duration > maxDuration) {
      audioState.isValid = false;
      setAudioError(`La duración supera el máximo permitido (${formatDuration(maxDuration)}).`);
      if (audioElements.saveBtn) audioElements.saveBtn.disabled = true;
      return false;
    }

    audioState.isValid = true;
    setAudioError('');
    if (audioElements.saveBtn) audioElements.saveBtn.disabled = false;
    return true;
  };

  const updateAudioDurationLimits = (categoryId = null) => {
    const category = categoryId ? categoryById.get(`${categoryId}`) : null;
    const minDuration = normalizeNumber(category?.music_min_duration);
    const maxDuration = normalizeNumber(category?.music_max_duration);
    audioState.minDuration = minDuration;
    audioState.maxDuration = maxDuration;
    if (audioElements.min) {
      audioElements.min.textContent = minDuration == null ? '-' : formatDuration(minDuration);
    }
    if (audioElements.max) {
      audioElements.max.textContent = maxDuration == null ? '-' : `${formatDuration(maxDuration)} (+${getEvent().musicExtraTime || 0} sec extra)`;
    }
    validateAudioDuration();
  };

  const updateAudioStatusBadge = (registration = audioRegistration) => {
    if (!audioElements.statusBadge) return;
    if (!registration || typeof getRegistrationMusicBadgeInfo !== 'function') {
      audioElements.statusBadge.className = 'badge bg-secondary-subtle text-secondary-emphasis';
      audioElements.statusBadge.textContent = '-';
      return;
    }
    const badgeInfo = getRegistrationMusicBadgeInfo(registration);
    audioElements.statusBadge.className = `badge ${badgeInfo.className}`;
    audioElements.statusBadge.textContent = badgeInfo.label;
  };

  const updateAudioUi = () => {
    setAudioUploadControlsVisible(!audioState.hasRemote);
    setAudioRemoveVisible(audioState.hasRemote);
    updateAudioStatusBadge();

    const name = audioState.file
      ? audioState.file.name
      : (audioState.existingName || '-');
    if (audioElements.name) {
      audioElements.name.textContent = name;
    }

    const durationValue = audioState.file ? audioState.duration : audioState.existingDuration;
    if (audioElements.duration) {
      audioElements.duration.textContent = durationValue != null ? formatDuration(durationValue) : '-';
    }

    const sizeValue = audioState.file ? audioState.file.size : audioState.existingSize;
    if (audioElements.size) {
      audioElements.size.textContent = sizeValue != null ? formatBytes(sizeValue) : '-';
    }

    if (audioElements.removeBtn) {
      audioElements.removeBtn.disabled = !audioState.hasRemote && !audioState.file;
    }

    validateAudioDuration();
  };

  const resetAudioState = () => {
    audioState = {
      file: null,
      duration: null,
      minDuration: audioState.minDuration ?? null,
      maxDuration: audioState.maxDuration ?? null,
      existingName: '',
      existingDuration: null,
      existingSize: null,
      hasRemote: false,
      isValid: true
    };
    if (audioElements.input) audioElements.input.value = '';
    setAudioError('');
    setAudioUnsavedWarningVisible(false);
    updateAudioUi();
  };

  const setRemoteAudioInfo = (info) => {
    audioState.existingName = info?.original_name || '';
    audioState.existingDuration = normalizeNumber(info?.duration);
    audioState.existingSize = normalizeNumber(info?.size);
    audioState.hasRemote = Boolean(audioState.existingName);
    updateAudioUi();
  };

  const buildActionUrl = (endpoint) => {
    const eventIdValue = getEventIdValue();
    return eventIdValue
      ? `${API_BASE_URL}${endpoint}?event_id=${encodeURIComponent(eventIdValue)}`
      : `${API_BASE_URL}${endpoint}`;
  };

  const getMusicUrl = (registrationId) => {
    return buildActionUrl(registrationEndpoints.music(registrationId));
  };

  const fetchRegistrationAudioInfo = async (registrationId) => {
    if (!registrationId) return;
    resetAudioState();
    try {
      const url = getMusicUrl(registrationId);
      const res = await fetch(url);
      if (!res.ok) {
        if (res.status === 404) {
          return;
        }
        const data = await safeJson(res);
        const message = data?.error || 'Error al cargar el audio.';
        throw new Error(message);
      }
      const data = await safeJson(res);
      if (!data || !data.original_name) {
        return;
      }
      setRemoteAudioInfo(data);
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showMessageModal(err.message || 'Error al cargar el audio.', t('error_title', 'Error'));
    }
  };

  const readAudioDuration = (file) => new Promise((resolve) => {
    const audio = document.createElement('audio');
    audio.preload = 'metadata';
    const objectUrl = URL.createObjectURL(file);
    audio.src = objectUrl;
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      URL.revokeObjectURL(objectUrl);
      resolve(Number.isFinite(duration) ? duration : null);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(null);
    };
  });

  const handleAudioFile = async (file) => {
    if (!file) return;
    if (!file.type || !file.type.startsWith('audio/')) {
      setAudioError('Selecciona un archivo de audio valido.');
      return;
    }
    setAudioUnsavedWarningVisible(false);
    audioState.file = file;
    audioState.duration = await readAudioDuration(file);
    updateAudioUi();
  };

  const clearSelectedAudio = () => {
    audioState.file = null;
    audioState.duration = null;
    if (audioElements.input) audioElements.input.value = '';
    setAudioUnsavedWarningVisible(false);
    updateAudioUi();
  };

  const saveRegistrationAudio = async () => {
    const registrationId = audioRegistration?.id ? `${audioRegistration.id}` : '';
    if (!registrationId) return;
    const selectedFile = audioState.file;
    const selectedDuration = audioState.duration;
    if (!selectedFile) {
      showMessageModal('Selecciona un archivo de audio.', t('error_title', 'Error'));
      return;
    }
    if (!validateAudioDuration()) {
      return;
    }

    if (audioElements.saveBtn) {
      audioElements.saveBtn.disabled = true;
      audioElements.saveBtn.textContent = t('saving', 'Guardando...');
    }

    try {
      const url = getMusicUrl(registrationId);
      const formData = new FormData();
      formData.append('audio', selectedFile);
      if (selectedDuration != null) {
        formData.append('duration', `${Math.round(selectedDuration)}`);
      }

      const res = await fetch(url, {
        method: 'POST',
        body: formData
      });

      const data = await safeJson(res);
      if (!res.ok) {
        const message = data?.error || 'Error al guardar el audio.';
        throw new Error(message);
      }

      audioState.existingName = selectedFile.name;
      audioState.existingDuration = selectedDuration;
      audioState.existingSize = selectedFile.size;
      audioState.hasRemote = true;
      if (audioRegistration) {
        audioRegistration.has_music = true;
        audioRegistration.music_validated = false;
      }
      if (audioState.file === selectedFile) {
        clearSelectedAudio();
      }
      await loadRegistrations();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showMessageModal(err.message || 'Error al guardar el audio.', t('error_title', 'Error'));
    } finally {
      if (audioElements.saveBtn) {
        audioElements.saveBtn.disabled = !(audioState.file && audioState.isValid);
        audioElements.saveBtn.textContent = audioSaveBtnLabel;
      }
    }
  };

  const deleteRegistrationAudio = async () => {
    const registrationId = audioRegistration?.id ? `${audioRegistration.id}` : '';
    if (!registrationId || !audioState.existingName) return;

    const confirmDelete = await showAudioDeleteConfirm();
    if (!confirmDelete) {
      return;
    }

    if (audioElements.removeBtn) {
      audioElements.removeBtn.disabled = true;
    }

    try {
      const url = getMusicUrl(registrationId);
      const res = await fetch(url, { method: 'DELETE' });
      const data = await safeJson(res);
      if (!res.ok) {
        const message = data?.error || 'Error al eliminar el audio.';
        throw new Error(message);
      }
      audioState.existingName = '';
      audioState.existingDuration = null;
      audioState.existingSize = null;
      audioState.hasRemote = false;
      if (audioRegistration) {
        audioRegistration.has_music = false;
        audioRegistration.music_validated = false;
      }
      updateAudioUi();
      await loadRegistrations();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showMessageModal(err.message || 'Error al eliminar el audio.', t('error_title', 'Error'));
    } finally {
      if (audioElements.removeBtn) {
        audioElements.removeBtn.disabled = !(audioState.file || audioState.existingName);
      }
    }
  };

  const areMembersReadOnly = () => isSchoolUser && membersRegistration?.status === 'VAL';

  const updateMemberControls = () => {
    if (!elements.addMemberBtn) return;
    const category = getMembersCategory();
    if (areMembersReadOnly() || !category || !registrationState.participants.length) {
      elements.addMemberBtn.disabled = true;
      return;
    }
    const maxPar = normalizeNumber(category.max_par);
    const reachedMax = maxPar !== null && selectedMembers.length >= maxPar;
    elements.addMemberBtn.disabled = reachedMax;
  };

  const updateMemberCount = () => {
    if (elements.membersCount) {
      elements.membersCount.textContent = `${selectedMembers.length}`;
    }
  };

  const updateMembersOutOfRangeInfo = () => {
    if (!elements.membersOutOfRangeInfo) return;

    const category = getMembersCategory();
    if (!categoryHasAgeRange(category)) {
      elements.membersOutOfRangeInfo.textContent = '';
      elements.membersOutOfRangeInfo.classList.add('d-none');
      elements.membersOutOfRangeInfo.classList.remove('text-danger', 'fw-semibold', 'text-warning-emphasis');
      elements.membersOutOfRangeInfo.classList.add('text-muted');
      return;
    }

    const outOfRangeCount = getAboveAgeRangeMembersCount(selectedMembers, category);
    const allowedOutOfRange = getCategoryMaxOutOfRange(category, selectedMembers.length);
    elements.membersOutOfRangeInfo.textContent = formatTemplate(
      t('registration_competitions_members_outofrange_count', 'Above the age range: {count} / {allowed}'),
      { count: outOfRangeCount, allowed: allowedOutOfRange }
    );
    elements.membersOutOfRangeInfo.classList.remove('d-none', 'text-muted', 'text-warning-emphasis', 'text-danger', 'fw-semibold');

    if (outOfRangeCount > allowedOutOfRange) {
      elements.membersOutOfRangeInfo.classList.add('text-danger', 'fw-semibold');
    } else if (outOfRangeCount > 0) {
      elements.membersOutOfRangeInfo.classList.add('text-warning-emphasis');
    } else {
      elements.membersOutOfRangeInfo.classList.add('text-muted');
    }
  };

  const updateMembersBelowRangeNote = () => {
    if (!elements.membersBelowRangeNote) return;

    const category = getMembersCategory();
    const lowerAgeBound = category?.years_validation === 'BY_YEAR' ? category?.max_years : category?.min_years;
    const hasMinimumAge = lowerAgeBound !== null && lowerAgeBound !== undefined && lowerAgeBound !== '' && Number.isFinite(Number(lowerAgeBound));
    elements.membersBelowRangeNote.classList.toggle('d-none', !hasMinimumAge);
    elements.membersBelowRangeNote.classList.toggle('d-flex', hasMinimumAge);
  };

  const renderMembersTable = () => {
    if (!elements.membersTable) return;
    elements.membersTable.innerHTML = '';
    elements.membersMobileCards?.replaceChildren();
    const showMemberPrice = getEvent()?.registrationPricePerPax === true;
    document.getElementById('registrationMembersPriceHeader')?.classList.toggle('d-none', !showMemberPrice);
    const readOnly = areMembersReadOnly();
    elements.memberPicker?.classList.toggle('d-none', readOnly);
    elements.participantSelect?.closest('.d-flex')?.classList.toggle('d-none', readOnly);
    if (elements.participantSelect) elements.participantSelect.disabled = readOnly;
    if (participantSelect) {
      if (readOnly) participantSelect.disable();
      else participantSelect.enable();
    }
    if (elements.membersSaveBtn) {
      elements.membersSaveBtn.classList.toggle('d-none', readOnly);
      elements.membersSaveBtn.disabled = readOnly;
    }
    membersModalEl.querySelector('th[data-i18n="registration_competitions_member_actions"]')?.classList.toggle('d-none', readOnly);

    updateMemberCount();
    updateMembersOutOfRangeInfo();
    updateMembersBelowRangeNote();

    if (!selectedMembers.length) {
      if (elements.membersEmpty) elements.membersEmpty.classList.remove('d-none');
      updateMemberControls();
      return;
    }

    if (elements.membersEmpty) elements.membersEmpty.classList.add('d-none');

    const deleteTitle = t('delete', 'Delete');
    const category = getMembersCategory();

    selectedMembers.forEach(member => {

      const row = document.createElement('tr');
      row.dataset.id = member.id;
      const memberAge = getMemberAgeValue(member);
      const ageRangeStatus = getMemberAgeRangeStatus(member, category);
      const isAboveRange = ageRangeStatus === 'above';
      const isBelowRange = ageRangeStatus === 'below';
      if (isAboveRange) {
        row.classList.add('table-warning');
      } else if (isBelowRange) {
        row.classList.add('table-info');
      }

      const nameCell = document.createElement('td');
      nameCell.textContent = member.name || '';
      row.appendChild(nameCell);

      if (getEvent()?.showGender) {
        const genderCell = document.createElement('td');
        genderCell.textContent = member.gender || '-';
        row.appendChild(genderCell);
      }

      const dobCell = document.createElement('td');
      dobCell.className = 'text-nowrap';
      dobCell.textContent = formatRegistrationBirthDate(member.date_of_birth);
      row.appendChild(dobCell);

      const ageCell = document.createElement('td');
      appendRegistrationAgeWithMinorBadge(ageCell, memberAge);
      if (isAboveRange) {
        ageCell.classList.add('fw-semibold', 'text-warning-emphasis');
      } else if (isBelowRange) {
        ageCell.classList.add('fw-semibold', 'text-info-emphasis');
      }
      row.appendChild(ageCell);

      const actionsCell = document.createElement('td');
      actionsCell.className = 'text-center';
      actionsCell.classList.toggle('d-none', readOnly);
      const removeBtn = document.createElement('button');
      removeBtn.type = 'button';
      removeBtn.disabled = readOnly;
      removeBtn.className = 'btn btn-outline-danger btn-sm btn-remove-member';
      removeBtn.dataset.id = member.id;
      removeBtn.title = deleteTitle;
      removeBtn.setAttribute('aria-label', deleteTitle);
      removeBtn.innerHTML = '<i class="bi bi-trash"></i>';
      actionsCell.appendChild(removeBtn);
      row.appendChild(actionsCell);

      if (getEvent()?.hasAuthorizations === true) {
        const authorizationCell = document.createElement('td');
        authorizationCell.className = 'text-center text-nowrap';
        appendRegistrationAuthorizationStatus(authorizationCell, member, fetch);
        row.appendChild(authorizationCell);
      }

      if (showMemberPrice) {
        const priceCell = document.createElement('td');
        priceCell.className = 'text-end text-nowrap';
        priceCell.textContent = member.pricePendingCalculation
          ? t('registration_competitions_member_price_pending', 'Pend. Calcular')
          : formatCurrencyDisplay(member.price);
        row.appendChild(priceCell);
      }

      elements.membersTable.appendChild(row);
      elements.membersMobileCards?.appendChild(createRegistrationMemberMobileCard(member, {
        age: memberAge,
        ageRangeStatus,
        readOnly,
        authorizationRequest: fetch,
        showPrice: showMemberPrice,
        priceText: showMemberPrice
          ? (member.pricePendingCalculation
            ? t('registration_competitions_member_price_pending', 'Pend. Calcular')
            : formatCurrencyDisplay(member.price))
          : ''
      }));
    });

    updateMemberControls();
  };
  const renderAvailableParticipantCards = () => {
    if (!elements.availableMembers) return;
    elements.availableMembers.replaceChildren();
    const excluded = new Set(selectedMembers.map(member => `${member.id}`));
    const normalizeSearch = value => `${value || ''}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
    const query = normalizeSearch(elements.memberSearch?.value);
    const available = registrationState.participants.filter(participant => (
      !excluded.has(`${participant.id}`) && normalizeSearch(participant.name || participant.id).includes(query)
    ));
    available.forEach(participant => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'registration-member-option';
      button.dataset.id = participant.id;
      button.disabled = areMembersReadOnly() || elements.addMemberBtn.disabled;
      button.setAttribute('aria-label', `${t('registration_competitions_add_member', 'Add')}: ${participant.name || participant.id}`);
      const name = document.createElement('span');
      name.className = 'registration-member-option-name';
      name.textContent = participant.name || `${participant.id}`;
      const info = document.createElement('span');
      info.className = 'registration-member-option-info';
      const birth = document.createElement('span');
      birth.textContent = formatRegistrationBirthDate(participant.date_of_birth);
      birth.setAttribute('aria-label', `${t('registration_competitions_member_birth', 'Birth date')}: ${birth.textContent}`);
      info.appendChild(birth);
      const age = calculateAge(getDateOnlyValue(participant.date_of_birth), getRegistrationAgeReferenceDate());
      if (isRegistrationMinorAge(age)) {
        const minor = document.createElement('span');
        minor.className = 'badge bg-warning-subtle text-warning-emphasis';
        minor.textContent = t('registration_participants_minor', 'MINOR');
        info.appendChild(minor);
      }
      button.append(name, info);
      elements.availableMembers.appendChild(button);
    });
    elements.availableMembersEmpty?.classList.toggle('d-none', available.length > 0);
  };

  const refreshParticipantSelect = () => {
    renderAvailableParticipantCards();
    if (!elements.participantSelect) return;

    const excluded = new Set(selectedMembers.map(member => `${member.id}`));
    const options = registrationState.participants
      .filter(participant => !excluded.has(`${participant.id}`))
      .map(participant => ({
        value: `${participant.id}`,
        text: participant.name || `${participant.id}`,
        dob: participant.date_of_birth
      }));

    if (participantSelect) {
      participantSelect.clear(true);
      participantSelect.clearOptions();
      participantSelect.addOptions(options);
      participantSelect.refreshOptions(false);
      return;
    }

    if (window.TomSelect) {
      participantSelect = new TomSelect(elements.participantSelect, {
        options,
        allowEmptyOption: true,
        maxOptions: 200,
        placeholder: t('registration_competitions_participant_placeholder', 'Escribe para buscar...'),
        render: {
          option: (data, escape) => {
            const birthDate = formatRegistrationBirthDate(data.dob);
            const ageValue = calculateAge(getDateOnlyValue(data.dob), getRegistrationAgeReferenceDate());
            const ageText = ageValue === '-' ? '' : `(${ageValue})`;
            const minorBadge = isRegistrationMinorAge(ageValue)
              ? `<span class="badge rounded-pill bg-warning-subtle text-warning-emphasis border border-warning-subtle">${escape(t('registration_participants_minor', 'MINOR'))}</span>`
              : '';
            return `<div class="registration-participant-option d-flex flex-column gap-1">
              <span class="text-break">${escape(data.text)}</span>
              <span class="d-inline-flex flex-wrap align-items-center gap-2">
                <span class="text-muted small text-nowrap">${escape(t('registration_participants_birth', 'FEC. NAC.'))}: ${escape(birthDate)}</span>
                <span class="text-muted small">${escape(ageText)}</span>
                ${minorBadge}
              </span>
            </div>`;
          },
          item: (data, escape) => `<div>${escape(data.text)}</div>`
        }
      });
      return;
    }

    elements.participantSelect.innerHTML = '<option value=""></option>';
    options.forEach(optionData => {
      const option = document.createElement('option');
      option.value = optionData.value;
      option.textContent = `${optionData.text} · ${formatRegistrationBirthDate(optionData.dob)}`;
      elements.participantSelect.appendChild(option);
    });
  };

  const ensureParticipantsLoaded = async () => {
    const scope = view.capture();
    if (!registrationState.participants.length) {
      const participants = await fetchRegistrationParticipants(user.id);
      if (!view.current(scope)) throw registrationStaleRequest();
      registrationState.participants = participants;
    }
    participantsById = new Map(registrationState.participants.map(p => [`${p.id}`, p]));
  };

  const populateSelect = (selectEl, items) => {
    if (!selectEl) return;
    selectEl.innerHTML = '<option value=""></option>';
    items.forEach(item => {
      const option = document.createElement('option');
      option.value = item.id ?? item.value ?? '';
      option.textContent = item.name ?? item.label ?? '';
      selectEl.appendChild(option);
    });
  };

  const ensureRegistrationCategories = async () => {
    if (typeof fetchRegistrationCategories === 'function') {
      const categories = await fetchRegistrationCategories();
      registrationState.registrationConfig.categories = categories;
      return categories;
    }

    const params = new URLSearchParams();
    const eventIdValue = getEventIdValue();
    if (eventIdValue) {
      params.set('event_id', eventIdValue);
    }

    const url = params.toString()
      ? `${API_BASE_URL}/api/registrations/categories?${params.toString()}`
      : `${API_BASE_URL}/api/registrations/categories`;

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(t('registration_categories_load_error', 'Error loading categories.'));
    }

    const data = await res.json();
    const categories = Array.isArray(data)
      ? data
      : (Array.isArray(data?.categories) ? data.categories : []);
    registrationState.registrationCategories = categories;
    registrationState.registrationConfig.categories = categories;
    return categories;
  };

  const ensureRegistrationStyles = async () => {
    if (typeof fetchRegistrationStyles === 'function') {
      const styles = await fetchRegistrationStyles();
      registrationState.registrationConfig.styles = styles;
      return styles;
    }

    const params = new URLSearchParams();
    const eventIdValue = getEventIdValue();
    if (eventIdValue) {
      params.set('event_id', eventIdValue);
    }

    const url = params.toString()
      ? `${API_BASE_URL}/api/registrations/styles?${params.toString()}`
      : `${API_BASE_URL}/api/registrations/styles`;

    const res = await fetch(url);
    if (!res.ok) {
      throw new Error(t('registration_disciplines_load_error', 'Error loading disciplines.'));
    }

    const data = await res.json();
    const styles = Array.isArray(data)
      ? data
      : (Array.isArray(data?.styles) ? data.styles : (Array.isArray(data?.disciplines) ? data.disciplines : []));
    registrationState.registrationDisciplines = styles;
    registrationState.registrationConfig.styles = styles;
    return styles;
  };

  const loadRegistrationConfig = async () => {
    if (!view.active()) return;
    const scope = view.capture();
    const categories = await ensureRegistrationCategories();
    const styles = await ensureRegistrationStyles();
    if (!view.current(scope)) throw registrationStaleRequest();
    const orderedStyles = [...styles].sort((a, b) => (a.position ?? 9999) - (b.position ?? 9999));

    registrationState.registrationConfig = { categories, styles: orderedStyles };
    categoryById = new Map(categories.map(item => [`${item.id}`, item]));
    styleById = new Map(orderedStyles.map(item => [`${item.id}`, item]));

    const selectedCategory = elements.category?.value || '';
    const selectedStyle = elements.style?.value || '';

    populateSelect(elements.category, categories);
    populateSelect(elements.style, orderedStyles);

    if (elements.category && selectedCategory) elements.category.value = selectedCategory;
    if (elements.style && selectedStyle) elements.style.value = selectedStyle;
  };
  const normalizeMembers = (members) => {
    if (!Array.isArray(members)) return [];
    return members.map(member => {
      if (member && typeof member === 'object') {
        const memberId = member.participant_id ?? member.id;
        const fallback = memberId ? participantsById.get(`${memberId}`) : null;
        return {
          ...fallback,
          ...member,
          id: memberId,
          name: member.name || (memberId != null ? `#${memberId}` : ''),
          date_of_birth: member.date_of_birth || fallback?.date_of_birth
        };
      }
      const fallback = participantsById.get(`${member}`);
      return fallback || { id: member, name: `#${member}` };
    }).filter(Boolean);
  };

  const fetchRegistrationDetails = async (registrationId) => {
    const params = new URLSearchParams();
    params.set('school_id', user.id);
    const eventIdValue = getEventIdValue();
    if (eventIdValue) {
      params.set('event_id', eventIdValue);
    }

    const url = params.toString()
      ? `${API_BASE_URL}${registrationEndpoints.detail(registrationId)}?${params.toString()}`
      : `${API_BASE_URL}${registrationEndpoints.detail(registrationId)}`;

    const res = await fetch(url);
    if (!res.ok) {
      return null;
    }
    return safeJson(res);
  };

  const getRegistrationObservationsValue = (data) => data?.notes
    ?? data?.observations
    ?? data?.observation
    ?? data?.observaciones
    ?? data?.remarks
    ?? '';

  const disposeRegistrationsTooltips = () => {
    registrationsTooltipInstances.forEach((instance) => instance.dispose());
    registrationsTooltipInstances = [];
  };

  const initRegistrationsTooltips = () => {
    disposeRegistrationsTooltips();
    const tooltipElements = [
      ...tableBody.querySelectorAll('[data-bs-toggle="tooltip"]'),
      ...mobileCards.querySelectorAll('[data-bs-toggle="tooltip"]')
    ];
    registrationsTooltipInstances = Array.from(tooltipElements).map((element) =>
      new bootstrap.Tooltip(element)
    );
  };

  const setObservationsEditable = (editable) => {
    if (!elements.observations) return;
    elements.observations.readOnly = !editable;
    elements.observations.classList.toggle('bg-light', !editable);
  };

  const showAudioDeleteConfirm = () => new Promise((resolve) => {
    const deletingValidatedAudio = isSchoolUser
      && isRegistrationFlagEnabled(audioRegistration?.music_validated);
    const confirmMessage = deletingValidatedAudio
      ? t(
          'registration_audio_delete_validated_confirm',
          'Esta música ya está validada. Si la eliminas, la nueva música que subas tendrá que volver a validarse. ¿Quieres continuar?'
        )
      : t('registration_audio_delete_confirm', '¿Seguro que deseas eliminar la música?');

    if (!audioDeleteModal || !elements.audioDeleteConfirmBtn || !elements.audioDeleteModal) {
      resolve(window.confirm(confirmMessage));
      return;
    }

    if (elements.audioDeleteMessage) {
      elements.audioDeleteMessage.textContent = confirmMessage;
    }
    elements.audioDeleteConfirmBtn.textContent = deletingValidatedAudio
      ? t('registration_audio_delete_validated_continue', 'Continuar y eliminar')
      : t('delete', 'Eliminar');

    let resolved = false;
    const handleHidden = () => {
      if (!resolved) resolve(false);
    };

    elements.audioDeleteModal.addEventListener('hidden.bs.modal', handleHidden, { once: true });
    elements.audioDeleteConfirmBtn.onclick = () => {
      resolved = true;
      audioDeleteModal.hide();
      resolve(true);
    };

    audioDeleteModal.show();
  });

  const resolveRegistrationMembers = async (registration) => {
    if (!registration) return [];
    if (Array.isArray(registration.members)) {
      return normalizeMembers(registration.members);
    }
    const details = await fetchRegistrationDetails(registration.id);
    if (details && Array.isArray(details.members)) {
      return normalizeMembers(details.members);
    }
    return [];
  };

  const resetChoreoForm = () => {
    if (form) form.classList.remove('was-validated');
    if (elements.id) elements.id.value = '';
    if (elements.choreographyName) elements.choreographyName.value = '';
    if (elements.participantsCountAddon) {
      elements.participantsCountAddon.classList.add('d-none');
      elements.participantsCountAddon.textContent = formatParticipantsCountLabel(null);
    }
    if (elements.choreoName) elements.choreoName.value = '';
    if (elements.choreographer) elements.choreographer.value = '';
    if (elements.category) elements.category.value = '';
    if (elements.style) elements.style.value = '';
    if (elements.observations) elements.observations.value = '';
    setObservationsEditable(true);
    updateCategoryInfo();
  };

  const resetMembersState = () => {
    if (elements.memberSearch) elements.memberSearch.value = '';
    if (elements.membersForm) elements.membersForm.classList.remove('was-validated');
    if (elements.membersId) elements.membersId.value = '';
    selectedMembers = [];
    membersRegistration = null;
    membersCategoryId = null;
    if (elements.membersRuleInfo) elements.membersRuleInfo.textContent = '';
    if (elements.membersChoreo) elements.membersChoreo.textContent = '-';
    if (elements.membersCategory) elements.membersCategory.textContent = '-';
    if (elements.membersStyle) elements.membersStyle.textContent = '-';
    renderMembersTable();
    refreshParticipantSelect();
  };

  const openRegistrationModal = async (mode, registration = null) => {
    if (!form) return;

    form.dataset.mode = mode;
    form.classList.remove('was-validated');

    if (elements.modalTitle) {
      elements.modalTitle.textContent = mode === 'edit'
        ? t('registration_competitions_modal_edit', 'Editar inscripcion')
        : t('registration_competitions_modal_create', 'Crear inscripcion');
    }

    if (elements.saveBtn) {
      elements.saveBtn.textContent = saveBtnLabel;
    }

    try {
      await loadRegistrationConfig();
      await ensureParticipantsLoaded();
      if (mode === 'create' && getEvent()?.registrationIndividual === true) {
        await fetchSchoolRecord(user.id);
      }
      refreshParticipantSelect();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showMessageModal(err.message || t('registration_competitions_load_error', 'Error loading registrations.'), t('error_title', 'Error'));
      return;
    }

    if (mode === 'create') {
      resetChoreoForm();
      const styleOptions = Array.from(elements.style?.options || []).filter(option => option.value !== '');
      if (styleOptions.length === 1) {
        elements.style.value = styleOptions[0].value;
      }
      setAudioSectionVisible(false);
      updateModalStatusInfo('', '');
      updateRegistrationTotalAmountInfo(null);
      registrationModal.show();
      return;
    }

    if (!registration) {
      resetChoreoForm();
      setAudioSectionVisible(false);
      updateModalStatusInfo('', '');
      updateRegistrationTotalAmountInfo(null);
      registrationModal.show();
      return;
    }

    let registrationData = registration;
    const details = registration.id ? await fetchRegistrationDetails(registration.id) : null;
    if (details && typeof details === 'object') {
      registrationData = { ...registration, ...details };
    }

    elements.id.value = registrationData.id || '';
    elements.choreographyName.value = registrationData.name || '';
    if (elements.participantsCountAddon) {
      elements.participantsCountAddon.textContent = formatParticipantsCountLabel(registrationData);
      elements.participantsCountAddon.classList.remove('d-none');
    }
    if (elements.choreoName) elements.choreoName.value = registrationData.choreo_name || '';
    elements.choreographer.value = registrationData.choreographer || '';
    elements.category.value = registrationData.reg_category_id ?? registrationData.category_id ?? registration.reg_category_id ?? '';
    elements.style.value = registrationData.reg_style_id ?? registrationData.style_id ?? registration.reg_style_id ?? '';
    if (elements.observations) {
      elements.observations.value = getRegistrationObservationsValue(registrationData);
    }

    updateCategoryInfo();
    setAudioSectionVisible(false);
    updateRegistrationTotalAmountInfo(registrationData);
    const statusValue = registrationData.status || registration.status || '';
    const rejectReason = getRejectReasonValue(registrationData) || getRejectReasonValue(registration);
    setObservationsEditable(!statusValue || ['CRE', 'REJ'].includes(`${statusValue}`));
    updateModalStatusInfo(statusValue, rejectReason);
    registrationModal.show();
  };

  const openAudioModal = async (registration) => {
    if (!registration) return;

    try {
      await loadRegistrationConfig();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showMessageModal(err.message || t('registration_audio_load_error', 'Error loading audio.'), t('error_title', 'Error'));
      return;
    }

    audioRegistration = registration;

    const categoryId = getRegistrationCategoryId(registration);
    const category = categoryById.get(`${categoryId}`) || null;
    const styleId = getRegistrationStyleId(registration);
    const styleName = styleById.get(`${styleId}`)?.name || registration.style_name || '-';

    if (audioElements.choreo) {
      audioElements.choreo.textContent = registration.name || registration.choreography || '-';
    }
    if (audioElements.category) {
      audioElements.category.textContent = category?.name || registration.category_name || '-';
    }
    if (audioElements.style) {
      audioElements.style.textContent = styleName;
    }

    updateAudioDurationLimits(categoryId);
    resetAudioState();
    await fetchRegistrationAudioInfo(registration.id);
    registrationAudioModal.show();
  };

  const openMembersModal = async (registration) => {
    if (!registration) return;

    try {
      await loadRegistrationConfig();
      await ensureParticipantsLoaded();
      refreshParticipantSelect();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showMessageModal(err.message || t('registration_competitions_load_error', 'Error loading registrations.'), t('error_title', 'Error'));
      return;
    }

    resetMembersState();
    membersRegistration = registration;
    if (elements.memberPicker) elements.memberPicker.open = false;
    const rawCategoryId = registration.reg_category_id
      || registration.category_id
      || registration.reg_category?.id
      || registration.reg_category;
    membersCategoryId = rawCategoryId ? `${rawCategoryId}` : null;
    if (elements.membersId) {
      elements.membersId.value = registration.id || '';
    }

    updateMembersRuleInfo();
    updateMembersChoreoInfo(registration);
    selectedMembers = await resolveRegistrationMembers(registration);
    renderMembersTable();
    refreshParticipantSelect();
    registrationMembersModal.show();
  };

  const updateMembersChoreoInfo = (registration) => {
    if (!registration) return;
    if (elements.membersChoreo) {
      elements.membersChoreo.textContent = registration.name || registration.choreography || '-';
    }
    const category = getMembersCategory();
    if (elements.membersCategory) {
      elements.membersCategory.textContent = category?.name || registration.category_name || '-';
    }
    const styleName = styleById.get(`${registration.reg_style_id}`)?.name || registration.style_name || registration.style;
    if (elements.membersStyle) {
      elements.membersStyle.textContent = styleName || '-';
    }
  };
  const updateMembersRuleInfo = () => {
    if (!elements.membersRuleInfo) return;
    const category = getMembersCategory();
    if (!category) {
      elements.membersRuleInfo.innerHTML = '';
      return;
    }

    const minLabel = t('registration_competitions_rule_min', 'Min');
    const maxLabel = t('registration_competitions_rule_max', 'Max');
    const participantsLabel = t('registration_competitions_table_participants', 'Participantes');
    const ageRequirementsLabel = category.years_validation === 'BY_YEAR'
      ? t('registration_competitions_rule_birth_year', 'AÑO NACIMIENTO')
      : t('registration_competitions_rule_age', 'Edad');
    const minPar = normalizeNumber(category.min_par);
    const maxPar = normalizeNumber(category.max_par);
    const minYears = normalizeNumber(category.min_years);
    const maxYears = normalizeNumber(category.max_years);
    const maxOutOfRangeLabel = t('registration_competitions_rule_max_outofrange', 'Máx. fuera');
    const participantsInfo = `
      <div class="registration-category-info-card registration-category-info-card--rules">
        <div class="registration-category-info-title">
          <i class="bi bi-people"></i>
          <span>${participantsLabel}</span>
        </div>
        <div class="registration-category-info-values">
          <span><strong>${minLabel}:</strong> ${minPar ?? '-'}</span>
          <span><strong>${maxLabel}:</strong> ${maxPar ?? '-'}</span>
        </div>
      </div>
    `;
    const hasAgeInfo = categoryHasAgeRange(category);
    const ageInfo = hasAgeInfo
      ? `
        <div class="registration-category-info-card registration-category-info-card--age">
          <div class="registration-category-info-title">
            <i class="bi bi-hourglass-split"></i>
            <span>${ageRequirementsLabel}</span>
          </div>
          <div class="registration-category-info-values">
            <span><strong>${minLabel}:</strong> ${minYears ?? '-'}</span>
            <span><strong>${maxLabel}:</strong> ${maxYears ?? '-'}</span>
            <span><strong>${maxOutOfRangeLabel}:</strong> ${formatCategoryMaxOutOfRange(category)}</span>
          </div>
        </div>
      `
      : '';
    const gridClassName = hasAgeInfo
      ? 'registration-category-info-grid'
      : 'registration-category-info-grid registration-category-info-grid--no-age';
    elements.membersRuleInfo.innerHTML = `<div class="${gridClassName}">${participantsInfo}${ageInfo}</div>`;
  };
  /*
  const getParticipantsCount = (registration) => {
    if (!registration) return 0;
    const count = registration.participants_count ?? registration.members_count ?? registration.num_participants;
    if (count !== undefined && count !== null) return Number(count) || 0;
    if (Array.isArray(registration.members)) return registration.members.length;
    if (Array.isArray(registration.participants)) return registration.participants.length;
    return 0;
  };
  */
  const formatStatusInfo = (status) => {
    const statusMap = {
      CRE: { label: t('registration_status_creation', 'Borrador'), color: 'primary' },
      PEN: { label: t('registration_status_pending', 'Pendiente validar'), color: 'warning' },
      VAL: { label: t('registration_status_validated', 'Validada'), color: 'success' },
      REJ: { label: t('registration_status_rejected', 'Rechazada'), color: 'danger' }
    };
    const info = statusMap[status] || { label: status || '-', color: 'secondary' };
    return { ...info, label: `${info.label}`.toUpperCase() };
  };

  const getRejectReasonValue = (data) => data?.reject_reason
    || data?.rejection_reason
    || data?.rejectReason
    || data?.reject_note
    || '';

  const updateModalStatusInfo = (status, rejectReason) => {
    if (!elements.statusWrapper || !elements.statusBadge) return;
    if (!status) {
      elements.statusWrapper.classList.add('d-none');
      if (elements.totalAmountWrapper) elements.totalAmountWrapper.classList.add('d-none');
      if (elements.rejectWrapper) elements.rejectWrapper.classList.add('d-none');
      return;
    }

    const statusInfo = formatStatusInfo(status);
    elements.statusBadge.className = `badge bg-${statusInfo.color}`;
    elements.statusBadge.textContent = statusInfo.label;
    elements.statusWrapper.classList.remove('d-none');

    if (elements.rejectWrapper && elements.rejectReason) {
      if (`${status}` === 'REJ') {
        elements.rejectReason.textContent = rejectReason || '-';
        elements.rejectWrapper.classList.remove('d-none');
      } else {
        elements.rejectWrapper.classList.add('d-none');
      }
    }
  };

  const updateRegistrationTotalAmountInfo = (registration = null) => {
    if (!elements.totalAmountWrapper || !elements.totalAmountValue) return;
    if (!registration) {
      elements.totalAmountWrapper.classList.add('d-none');
      elements.totalAmountValue.textContent = '-';
      return;
    }

    elements.totalAmountValue.textContent = formatCurrencyDisplay(getRegistrationTotalAmount(registration));
    elements.totalAmountWrapper.classList.remove('d-none');
  };

  const updateRegistrationFeeInfo = (registrations) => {
    const fee = buildRegistrationFeeMetrics(registrations, categoryById, { schoolId: user.id });
    feeSummaryEl?.classList.toggle('d-none', fee.type === 'NON');
    const feeTypeInfo = getRegistrationFeeTypeInfo(fee.type);
    if (feeTypeEl && feeTypeInfo) {
      feeTypeEl.dataset.i18n = feeTypeInfo.key;
      feeTypeEl.textContent = feeTypeInfo.label;
    }
    if (feeTotalEl) feeTotalEl.textContent = formatRegistrationCurrency(fee.totalFee);
  };

  const renderRegistrations = () => {
    disposeRegistrationsTooltips();
    tableBody.innerHTML = '';
    mobileCards.innerHTML = '';
    const registrations = Array.isArray(registrationState.registrations)
      ? registrationState.registrations
      : [];
    if (countEl) {
      countEl.textContent = `${registrations.length}`;
    }
    updateRegistrationFeeInfo(registrations);

    if (!registrations.length) {
      if (emptyEl) emptyEl.classList.remove('d-none');
      return;
    }

    if (emptyEl) emptyEl.classList.add('d-none');

    const editTitle = t('edit', 'Edit');
    const notesLabel = t('registration_notes_action', 'View/edit observations');
    const deleteTitle = t('delete', 'Delete');
    const confirmTitle = t('registration_competitions_confirm', 'Confirmar');
    const cancelConfirmTitle = t('registration_competitions_cancel_confirm', 'Cancelar confirmacion');

    registrations.forEach(registration => {
      const row = document.createElement('tr');
      row.dataset.id = registration.id;
      const isPending = `${registration.status}` === 'PEN';
      const isValidated = `${registration.status}` === 'VAL';

      const nameCell = document.createElement('td');
      const nameWrapper = document.createElement('div');
      nameWrapper.className = 'fw-semibold registration-table-name';
      nameWrapper.textContent = registration.name || '-';
      nameCell.appendChild(nameWrapper);
      row.appendChild(nameCell);

      row.appendChild(createRegistrationTableCategoryCell(registration.category_name, registration.style_name));

      const participantsCell = document.createElement('td');
      participantsCell.className = 'text-center';
      participantsCell.textContent = `${getRegistrationParticipantsCount(registration)}`;
      row.appendChild(participantsCell);

      const observationsCell = document.createElement('td');
      observationsCell.className = 'text-center';
      observationsCell.setAttribute('data-tsv-ignore', 'true');
      const observationsIcon = document.createElement('i');
      const hasObservations = `${getRegistrationObservationsValue(registration)}`.trim().length > 0;
      observationsIcon.className = hasObservations
        ? 'bi bi-chat-left-text-fill text-warning'
        : 'bi bi-dash-circle text-body-tertiary';
      observationsIcon.setAttribute('data-bs-toggle', 'tooltip');
      observationsIcon.setAttribute('data-bs-placement', 'top');
      observationsIcon.setAttribute(
        'data-bs-title',
        hasObservations
          ? t('registration_competitions_observations_yes', 'Con observaciones')
          : t('registration_competitions_observations_no', 'Sin observaciones')
      );
      observationsIcon.setAttribute(
        'aria-label',
        hasObservations
          ? t('registration_competitions_observations_yes', 'Con observaciones')
          : t('registration_competitions_observations_no', 'Sin observaciones')
      );
      observationsCell.appendChild(observationsIcon);
      row.appendChild(observationsCell);

      const alertsCell = document.createElement('td');
      alertsCell.className = 'text-center';
      alertsCell.setAttribute('data-tsv-ignore', 'true');
      alertsCell.appendChild(createRegistrationAlertsIcon(registration));
      row.appendChild(alertsCell);

      const totalAmountCell = document.createElement('td');
      totalAmountCell.className = 'text-center';
      const totalAmount = getRegistrationTotalAmount(registration);
      if (getRegistrationPrice(registration) === 0) {
        const freeBadge = document.createElement('span');
        freeBadge.className = 'badge bg-success';
        freeBadge.textContent = 'FREE';
        totalAmountCell.appendChild(freeBadge);
      } else {
        totalAmountCell.textContent = formatCurrencyDisplay(totalAmount);
      }
      row.appendChild(totalAmountCell);

      const statusCell = document.createElement('td');
      statusCell.className = 'text-center';
      const statusInfo = formatStatusInfo(registration.status);
      const statusBadge = document.createElement('span');
      statusBadge.className = `badge bg-${statusInfo.color}`;
      statusBadge.textContent = statusInfo.label;
      statusCell.appendChild(statusBadge);
      configureRegistrationTableBadge(statusBadge, statusInfo.label, registration.status);
      row.appendChild(statusCell);

      const musicCell = document.createElement('td');
      musicCell.className = 'text-center';
      const musicInfo = getRegistrationMusicBadgeInfo(registration);
      const musicBadge = document.createElement('span');
      musicBadge.className = `badge ${musicInfo.className}`;
      musicBadge.textContent = musicInfo.label;
      musicCell.appendChild(musicBadge);
      configureRegistrationTableBadge(musicBadge, musicInfo.label);
      row.appendChild(musicCell);

      const actionsCell = document.createElement('td');
      actionsCell.className = 'text-center';
      actionsCell.setAttribute('data-tsv-ignore', 'true');
      const actionGroup = document.createElement('div');
      actionGroup.className = 'btn-group';
      actionGroup.setAttribute('role', 'group');

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'btn btn-outline-primary btn-sm btn-edit-registration';
      editBtn.dataset.id = registration.id;
      editBtn.title = editTitle;
      editBtn.setAttribute('aria-label', editTitle);
      editBtn.disabled = isPending || isValidated;
      editBtn.innerHTML = '<i class="bi bi-pencil"></i>';

      const audioBtn = document.createElement('button');
      audioBtn.type = 'button';
      audioBtn.className = 'btn btn-outline-info btn-sm btn-registration-audio';
      audioBtn.dataset.id = registration.id;
      audioBtn.title = t('registration_audio_manage', 'Gestionar música');
      audioBtn.setAttribute('aria-label', audioBtn.title);
      audioBtn.innerHTML = '<i class="bi bi-music-note-beamed"></i>';

      const membersBtn = document.createElement('button');
      membersBtn.type = 'button';
      membersBtn.className = 'btn btn-outline-secondary btn-sm btn-members-registration';
      membersBtn.dataset.id = registration.id;
      membersBtn.title = t('registration_competitions_members_title', 'Gestion de miembros');
      membersBtn.setAttribute('aria-label', membersBtn.title);
      membersBtn.disabled = isPending;
      membersBtn.innerHTML = '<i class="bi bi-people"></i>';

      const confirmBtn = document.createElement('button');
      confirmBtn.type = 'button';
      confirmBtn.className = isPending
        ? 'btn btn-outline-warning btn-sm btn-confirm-registration'
        : 'btn btn-outline-success btn-sm btn-confirm-registration';
      confirmBtn.dataset.id = registration.id;
      confirmBtn.title = isPending ? cancelConfirmTitle : confirmTitle;
      confirmBtn.setAttribute('aria-label', confirmBtn.title);
      confirmBtn.dataset.action = isPending ? 'cancel' : 'confirm';
      confirmBtn.innerHTML = isPending
        ? '<i class="bi bi-x-circle"></i>'
        : '<i class="bi bi-check-circle"></i>';
      confirmBtn.disabled = isValidated;

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'btn btn-outline-danger btn-sm btn-delete-registration';
      deleteBtn.dataset.id = registration.id;
      deleteBtn.title = deleteTitle;
      deleteBtn.setAttribute('aria-label', deleteTitle);
      deleteBtn.innerHTML = '<i class="bi bi-trash"></i>';

      const notesBtn = document.createElement('button');
      notesBtn.type = 'button';
      notesBtn.className = 'btn btn-outline-info btn-sm btn-registration-notes';
      notesBtn.dataset.id = registration.id;
      notesBtn.title = notesLabel;
      notesBtn.setAttribute('aria-label', notesLabel);
      notesBtn.innerHTML = '<i class="bi bi-chat-left-text"></i>';

      actionGroup.appendChild(notesBtn);
      actionGroup.appendChild(editBtn);
      actionGroup.appendChild(audioBtn);
      if (getEvent()?.registrationIndividual !== true) actionGroup.appendChild(membersBtn);
      actionGroup.appendChild(confirmBtn);
      actionGroup.appendChild(deleteBtn);
      actionsCell.appendChild(actionGroup);
      row.appendChild(actionsCell);

      tableBody.appendChild(row);

      mobileCards.appendChild(createRegistrationMobileCard({
        registration,
        name: registration.name || '-',
        statusInfo,
        categoryName: registration.category_name || '-',
        styleName: registration.style_name || '-',
        participantsCount: getRegistrationParticipantsCount(registration),
        totalAmountText: getRegistrationPrice(registration) === 0
          ? 'FREE'
          : formatCurrencyDisplay(totalAmount),
        isFree: getRegistrationPrice(registration) === 0,
        musicInfo,
        hasObservations,
        actions: [
          { className: 'btn-registration-notes', variant: 'btn-outline-info', icon: 'bi-chat-left-text', label: t('registration_competitions_observations', 'Observations'), title: notesLabel },
          {
            className: 'btn-edit-registration',
            variant: 'btn-outline-primary',
            icon: 'bi-pencil',
            label: editTitle,
            disabled: isPending || isValidated
          },
          {
            className: 'btn-registration-audio',
            variant: 'btn-outline-info',
            icon: 'bi-music-note-beamed',
            label: t('registration_competitions_table_music', 'Música'),
            title: t('registration_audio_manage', 'Gestionar música')
          },
          {
            className: 'btn-members-registration',
            variant: 'btn-outline-secondary',
            icon: 'bi-people',
            label: t('registration_competitions_table_participants', 'Participantes'),
            title: t('registration_competitions_members_title', 'Gestion de miembros'),
            disabled: isPending
          },
          {
            className: 'btn-confirm-registration',
            variant: isPending ? 'btn-outline-warning' : 'btn-outline-success',
            icon: isPending ? 'bi-x-circle' : 'bi-check-circle',
            label: isPending ? t('cancel', 'Cancelar') : confirmTitle,
            title: isPending ? cancelConfirmTitle : confirmTitle,
            action: isPending ? 'cancel' : 'confirm',
            disabled: isValidated
          },
          {
            className: 'btn-delete-registration',
            variant: 'btn-outline-danger',
            icon: 'bi-trash',
            label: deleteTitle
          }
        ]
      }));
    });

    initRegistrationsTooltips();
  };
  const showRegistrationsError = (message) => {
    disposeRegistrationsTooltips();
    tableBody.innerHTML = '';
    mobileCards.innerHTML = '';
    const row = document.createElement('tr');
    const cell = document.createElement('td');
    cell.colSpan = 9;
    cell.className = 'text-danger';
    cell.textContent = message;
    row.appendChild(cell);
    tableBody.appendChild(row);
    const mobileError = document.createElement('div');
    mobileError.className = 'alert alert-danger mb-0';
    mobileError.setAttribute('role', 'alert');
    mobileError.textContent = message;
    mobileCards.appendChild(mobileError);
    if (countEl) countEl.textContent = '0';
    updateRegistrationFeeInfo([]);
    if (emptyEl) emptyEl.classList.add('d-none');
  };

  let registrationsLoaded = false;
  const loadRegistrations = async () => {
    if (!view.active()) return;
    const scope = view.capture();
    try {
      const previous = JSON.stringify(registrationState.registrations);
      const params = new URLSearchParams();
      params.set('school_id', user.id);
      const eventIdValue = getEventIdValue();
      if (eventIdValue) {
        params.set('event_id', eventIdValue);
      }

      const url = params.toString()
        ? `${API_BASE_URL}${registrationEndpoints.list}?${params.toString()}`
        : `${API_BASE_URL}${registrationEndpoints.list}`;

      const res = await fetch(url);
      if (!res.ok) {
        throw new Error(t('registration_competitions_load_error', 'Error loading registrations.'));
      }
      const data = await res.json();
      const registrations = Array.isArray(data) ? data : [];
      if (!view.current(scope)) return;
      const hydrated = await hydrateValidatedRegistrationMembers(registrations, {
        schoolId: user.id
      });
      if (!view.current(scope)) return;
      registrationState.registrations = hydrated;
      if (typeof notifySchoolRegistrationsUpdate === 'function') {
        notifySchoolRegistrationsUpdate({
          financeChanged: registrationsLoaded && previous !== JSON.stringify(registrationState.registrations)
        });
      }
      registrationsLoaded = true;
      renderRegistrations();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      if (!view.current(scope) || err.name === 'AbortError') return;
      showRegistrationsError(err.message || t('registration_competitions_load_error', 'Error loading registrations.'));
    }
  };

  const addMember = (participantId) => {
    if (areMembersReadOnly()) return;
    const category = getMembersCategory();
    if (!category) {
      showMessageModal(
        t('registration_competitions_category_required_error', 'Selecciona una categoria.'),
        t('error_title', 'Error')
      );
      return;
    }

    const selectedId = typeof participantId === 'string'
      ? participantId
      : (participantSelect ? participantSelect.getValue() : (elements.participantSelect?.value || ''));
    if (!selectedId) {
      showMessageModal(
        t('registration_competitions_participant_required_error', 'Selecciona un participante.'),
        t('error_title', 'Error')
      );
      return;
    }

    if (selectedMembers.some(member => `${member.id}` === `${selectedId}`)) {
      showMessageModal(
        t('registration_competitions_member_duplicate_error', 'Este participante ya esta anadido.'),
        t('error_title', 'Error')
      );
      return;
    }

    const maxPar = normalizeNumber(category.max_par);
    if (maxPar !== null && selectedMembers.length >= maxPar) {
      const message = formatTemplate(
        t('registration_competitions_member_limit_error', 'El numero de miembros debe estar entre {min} y {max}.'),
        { min: category.min_par ?? '-', max: category.max_par ?? '-' }
      );
      showMessageModal(message, t('error_title', 'Error'));
      return;
    }

    const participant = participantsById.get(`${selectedId}`);
    if (!participant) {
      showMessageModal(
        t('registration_competitions_participant_required_error', 'Selecciona un participante.'),
        t('error_title', 'Error')
      );
      return;
    }

    selectedMembers.push({ ...participant, pricePendingCalculation: true });
    renderMembersTable();
    refreshParticipantSelect();
  };

  const removeMember = (memberId) => {
    if (areMembersReadOnly()) return;
    selectedMembers = selectedMembers.filter(member => `${member.id}` !== `${memberId}`);
    renderMembersTable();
    refreshParticipantSelect();
  };

  const validateRegistration = () => {
    if (!form) return false;
    if (!form.checkValidity()) {
      form.classList.add('was-validated');
      return false;
    }

    const category = getSelectedCategory();
    if (!category) {
      showMessageModal(
        t('registration_competitions_category_required_error', 'Selecciona una categoria.'),
        t('error_title', 'Error')
      );
      return false;
    }

    return true;
  };

  const validateMembersSelection = () => {
    const category = getMembersCategory();
    if (!category) {
      showMessageModal(
        t('registration_competitions_category_required_error', 'Selecciona una categoria.'),
        t('error_title', 'Error')
      );
      return false;
    }

    const maxPar = normalizeNumber(category.max_par);
    if (maxPar !== null && selectedMembers.length > maxPar) {
      const message = formatTemplate(
        t('registration_competitions_member_limit_error', 'El numero de miembros debe estar entre {min} y {max}.'),
        { min: category.min_par ?? '-', max: category.max_par ?? '-' }
      );
      showMessageModal(message, t('error_title', 'Error'));
      return false;
    }

    return true;
  };

  const saveRegistrationMembers = async (registrationId, members, isEdit) => {

    const eventIdValue = getEventIdValue();
    const payload = {
      registration_id: registrationId,
      event_id: eventIdValue,
      members: members.map(member => member.id)
    };

    if (!payload.event_id) delete payload.event_id;

    const url = `${API_BASE_URL}${registrationEndpoints.members(registrationId)}`;
    const method = isEdit ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    if (!res.ok) {
      const errData = await safeJson(res);
      const message = errData?.error || t('registration_competitions_save_error', 'Error saving registration.');
      throw new Error(message);
    }
  };

  const updateRegistrationStatus = (registrationId, status) => {
    const registration = registrationState.registrations.find(item => `${item.id}` === `${registrationId}`);
    if (!registration) return;
    registration.status = status;
    window.RegistrationQuotaAvailability?.refresh();
    renderRegistrations();
  };

  const confirmRegistration = async (registrationId) => {
    const url = `${API_BASE_URL}${registrationEndpoints.confirm(registrationId)}`;
    try {
      const res = await fetch(url, { method: 'POST' });
      if (!res.ok) {
        const data = await safeJson(res);
        const message = data?.error || t('registration_competitions_confirm_error', 'Error al confirmar la inscripcion.');
        throw new Error(message);
      }
      updateRegistrationStatus(registrationId, 'PEN');
      return true;
    } catch (err) {
      if (err?.name === 'AbortError') return;
      confirmModal.hide();
      showMessageModal(err.message || t('registration_competitions_confirm_error', 'Error al confirmar la inscripcion.'), t('error_title', 'Error'));
      return false;
    }
  };

  const cancelConfirmation = async (registrationId) => {
    const url = `${API_BASE_URL}${registrationEndpoints.desconfirm(registrationId)}`;
    try {
      const res = await fetch(url, { method: 'POST' });
      if (!res.ok) {
        const data = await safeJson(res);
        const message = data?.error || t('registration_competitions_cancel_confirm_error', 'Error al cancelar la confirmacion.');
        throw new Error(message);
      }
      updateRegistrationStatus(registrationId, 'CRE');
      return true;
    } catch (err) {
      if (err?.name === 'AbortError') return;
      confirmModal.hide();
      showMessageModal(err.message || t('registration_competitions_cancel_confirm_error', 'Error al cancelar la confirmacion.'), t('error_title', 'Error'));
      return false;
    }
  };

  const saveRegistration = async () => {
    if (elements.saveBtn?.dataset.saving === 'true') return;
    if (form?.dataset.mode === 'create'
      && window.RegistrationQuotaAvailability?.isClosed(elements.category?.value, elements.style?.value)) return;
    if (!validateRegistration()) {
      return;
    }

    const mode = form ? form.dataset.mode : 'create';
    const isEdit = mode === 'edit';
    const registrationId = elements.id ? elements.id.value : '';

    const payload = {
      id: registrationId || undefined,
      name: elements.choreographyName ? elements.choreographyName.value.trim() : '',
      choreo_name: elements.choreoName ? elements.choreoName.value.trim() : '',
      choreographer: elements.choreographer ? elements.choreographer.value.trim() : '',
      notes: elements.observations ? elements.observations.value.trim() : '',
      reg_category_id: elements.category ? elements.category.value : '',
      reg_style_id: elements.style ? elements.style.value : '',
      school_id: user.id,
      event_id: getEventIdValue()
    };

    if (!payload.id) delete payload.id;
    if (!payload.event_id) delete payload.event_id;

    const url = isEdit && registrationId
      ? `${API_BASE_URL}${registrationEndpoints.registration}/${registrationId}`
      : `${API_BASE_URL}${registrationEndpoints.registerChoreography}`;
    const method = isEdit ? 'PUT' : 'POST';

    if (elements.saveBtn) {
      elements.saveBtn.dataset.saving = 'true';
      elements.saveBtn.disabled = true;
      elements.saveBtn.textContent = t('saving', 'Guardando...');
    }

    try {
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const data = await safeJson(res);
      if (!res.ok) {
        const message = data?.error || t('registration_competitions_save_error', 'Error saving registration.');
        throw new Error(message);
      }

      const savedId = registrationId || data?.id || data?.registration_id;
      if (!savedId) {
        throw new Error(t('registration_competitions_save_error', 'Error saving registration.'));
      }

      registrationModal.hide();
      await loadRegistrations();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showMessageModal(err.message || t('registration_competitions_save_error', 'Error saving registration.'), t('error_title', 'Error'));
    } finally {
      if (elements.saveBtn) {
        delete elements.saveBtn.dataset.saving;
        elements.saveBtn.disabled = false;
        elements.saveBtn.textContent = saveBtnLabel;
        window.RegistrationQuotaAvailability?.updateModal();
      }
    }
  };

  const saveMembers = async () => {
    if (areMembersReadOnly()) return;
    if (!validateMembersSelection()) {
      return;
    }

    const registrationId = elements.membersId ? elements.membersId.value : '';
    if (!registrationId) {
      return;
    }

    if (elements.membersSaveBtn) {
      elements.membersSaveBtn.disabled = true;
      elements.membersSaveBtn.textContent = t('saving', 'Guardando...');
    }

    try {
      await saveRegistrationMembers(registrationId, selectedMembers, true);
      registrationMembersModal.hide();
      await loadRegistrations();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showMessageModal(err.message || t('registration_competitions_save_error', 'Error saving registration.'), t('error_title', 'Error'));
    } finally {
      if (elements.membersSaveBtn) {
        elements.membersSaveBtn.disabled = false;
        elements.membersSaveBtn.textContent = membersSaveBtnLabel;
      }
    }
  };
  const deleteRegistration = async () => {
    if (!registrationToDelete) return;

    if (elements.confirmDeleteBtn) {
      elements.confirmDeleteBtn.disabled = true;
    }

    try {
      const eventIdValue = getEventIdValue();
      const payload = {
        id: registrationToDelete.id,
        school_id: user.id,
        event_id: eventIdValue
      };
      if (!payload.event_id) delete payload.event_id;

      const res = await fetch(`${API_BASE_URL}${registrationEndpoints.registration}/${registrationToDelete.id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (!res.ok) {
        const data = await safeJson(res);
        const message = data?.error || t('registration_competitions_delete_error', 'Error deleting registration.');
        throw new Error(message);
      }

      deleteModal.hide();
      await loadRegistrations();
    } catch (err) {
      if (err?.name === 'AbortError') return;
      showMessageModal(err.message || t('registration_competitions_delete_error', 'Error deleting registration.'), t('error_title', 'Error'));
    } finally {
      if (elements.confirmDeleteBtn) {
        elements.confirmDeleteBtn.disabled = false;
      }
      registrationToDelete = null;
    }
  };

  if (elements.category) {
    elements.category.addEventListener('change', () => {
      updateIndividualChoreographyName();
      updateCategoryInfo();
    });
  }

  if (elements.style) {
    elements.style.addEventListener('change', updateCategoryInfo);
  }

  if (elements.addMemberBtn) {
    elements.addMemberBtn.addEventListener('click', addMember);
  }

  elements.memberSearch?.addEventListener('input', renderAvailableParticipantCards);
  elements.availableMembers?.addEventListener('click', event => {
    const button = event.target.closest('.registration-member-option');
    if (button && !button.disabled) addMember(button.dataset.id);
  });
  elements.membersMobileCards?.addEventListener('click', event => {
    const button = event.target.closest('.btn-remove-member');
    if (button && !button.disabled) removeMember(button.dataset.id);
  });

  if (elements.membersTable) {
    elements.membersTable.addEventListener('click', (event) => {
      const removeBtn = event.target.closest('.btn-remove-member');
      if (!removeBtn) return;
      removeMember(removeBtn.dataset.id);
    });
  }

  if (elements.saveBtn) {
    elements.saveBtn.addEventListener('click', saveRegistration);
  }

  if (elements.membersSaveBtn) {
    elements.membersSaveBtn.addEventListener('click', saveMembers);
  }

  if (audioElements.browseBtn && audioElements.input) {
    audioElements.browseBtn.addEventListener('click', () => {
      audioElements.input.click();
    });
  }

  if (audioElements.input) {
    audioElements.input.addEventListener('change', (event) => {
      const file = event.target.files && event.target.files[0];
      handleAudioFile(file);
    });
  }

  if (audioElements.dropzone) {
    ['dragenter', 'dragover'].forEach(eventName => {
      audioElements.dropzone.addEventListener(eventName, (event) => {
        event.preventDefault();
        event.stopPropagation();
        audioElements.dropzone.classList.add('is-dragover');
      });
    });
    ['dragleave', 'drop'].forEach(eventName => {
      audioElements.dropzone.addEventListener(eventName, (event) => {
        event.preventDefault();
        event.stopPropagation();
        audioElements.dropzone.classList.remove('is-dragover');
      });
    });
    audioElements.dropzone.addEventListener('drop', (event) => {
      const file = event.dataTransfer?.files && event.dataTransfer.files[0];
      handleAudioFile(file);
    });
  }

  if (audioElements.removeBtn) {
    audioElements.removeBtn.addEventListener('click', () => {
      if (audioState.file) {
        clearSelectedAudio();
        return;
      }
      deleteRegistrationAudio();
    });
  }

  if (audioElements.saveBtn) {
    audioElements.saveBtn.addEventListener('click', saveRegistrationAudio);
  }

  if (audioElements.discardBtn) {
    audioElements.discardBtn.addEventListener('click', () => {
      audioModalDiscardRequested = true;
      registrationAudioModal.hide();
    });
  }

  if (createBtn) {
    createBtn.addEventListener('click', () => openRegistrationModal('create'));
  }

  if (copyTsvBtn) {
    bindTableTsvExportButton(copyTsvBtn, tableBody);
  }

  const handleSchoolRegistrationAction = (event) => {
    const notesBtn = event.target.closest('.btn-registration-notes');
    if (notesBtn) {
      const registration = registrationState.registrations.find(item => `${item.id}` === `${notesBtn.dataset.id}`);
      if (registration) openRegistrationNotesModal(registration, notes => {
        registration.notes = notes;
        renderRegistrations();
      });
      return;
    }
    const editBtn = event.target.closest('.btn-edit-registration');
    const audioBtn = event.target.closest('.btn-registration-audio');
    const membersBtn = event.target.closest('.btn-members-registration');
    const confirmBtn = event.target.closest('.btn-confirm-registration');
    const deleteBtn = event.target.closest('.btn-delete-registration');

    if (editBtn) {
      const id = editBtn.dataset.id;
      const registration = registrationState.registrations.find(item => `${item.id}` === `${id}`);
      openRegistrationModal('edit', registration || null);
      return;
    }

    if (audioBtn) {
      const id = audioBtn.dataset.id;
      const registration = registrationState.registrations.find(item => `${item.id}` === `${id}`);
      openAudioModal(registration || null);
      return;
    }

    if (membersBtn) {
      const id = membersBtn.dataset.id;
      const registration = registrationState.registrations.find(item => `${item.id}` === `${id}`);
      openMembersModal(registration || null);
      return;
    }

    if (confirmBtn) {
      const id = confirmBtn.dataset.id;
      if (!id) return;
      const registration = registrationState.registrations.find(item => `${item.id}` === `${id}`);
      if (!registration) return;
      registrationToConfirm = registration;
      confirmAction = confirmBtn.dataset.action === 'cancel' ? 'cancel' : 'confirm';
      const requiresAcceptance = confirmAction === 'confirm' && Boolean(registrationState.registrationAcceptText);
      if (elements.confirmMessage) {
        if (confirmAction === 'cancel') {
          const question = t('registration_competitions_cancel_confirm_question', 'Seguro que deseas cancelar la confirmacion de');
          const name = registration.choreography_name || registration.choreography || registration.name || '';
          elements.confirmMessage.innerHTML = `${question} <strong>${name}</strong>?`;
        } else {
          const question = t('registration_competitions_confirm_question', 'Seguro que deseas confirmar la inscripcion de');
          const name = registration.choreography_name || registration.choreography || registration.name || '';
          elements.confirmMessage.innerHTML = `${question} <strong>${name}</strong>?`;
        }
      }
      if (elements.confirmRegistrationBtn) {
        elements.confirmRegistrationBtn.textContent = confirmAction === 'cancel'
          ? t('registration_competitions_cancel_confirm', 'Cancelar confirmacion')
          : t('registration_competitions_confirm', 'Confirmar');
        elements.confirmRegistrationBtn.disabled = requiresAcceptance;
      }
      if (elements.confirmAcceptWrapper) {
        elements.confirmAcceptWrapper.classList.toggle('d-none', !requiresAcceptance);
      }
      if (elements.confirmAcceptCheck) {
        elements.confirmAcceptCheck.checked = false;
      }
      if (elements.confirmAcceptText) {
        elements.confirmAcceptText.innerHTML = requiresAcceptance ? registrationState.registrationAcceptText : '';
      }
      confirmModal.show();
      return;
    }

    if (deleteBtn) {
      const id = deleteBtn.dataset.id;
      const registration = registrationState.registrations.find(item => `${item.id}` === `${id}`);
      if (!registration) return;
      registrationToDelete = registration;
      if (elements.deleteMessage) {
        const name = registration.name;
        const deleteQuestion = t('registration_competitions_delete_question', 'Seguro que deseas eliminar la inscripcion de');
        const musicWarning = t('registration_competitions_delete_music_warning', 'Esta inscripcion tiene musica asociada y tambien se eliminara.');
        const warningHtml = registrationHasMusic(registration)
          ? `<br><span class="text-danger">${musicWarning}</span>`
          : '';
        elements.deleteMessage.innerHTML = `${deleteQuestion} <strong>${name}</strong>?${warningHtml}`;
      }
      deleteModal.show();
    }
  };

  tableBody.addEventListener('click', handleSchoolRegistrationAction);
  mobileCards.addEventListener('click', handleSchoolRegistrationAction);

  if (elements.confirmDeleteBtn) {
    elements.confirmDeleteBtn.addEventListener('click', deleteRegistration);
  }

  if (elements.confirmRegistrationBtn) {
    elements.confirmRegistrationBtn.addEventListener('click', async () => {
      if (!registrationToConfirm) return;
      if (confirmAction === 'confirm' && registrationState.registrationAcceptText && !elements.confirmAcceptCheck?.checked) {
        return;
      }
      elements.confirmRegistrationBtn.disabled = true;
      const originalText = elements.confirmRegistrationBtn.textContent;
      elements.confirmRegistrationBtn.textContent = t('saving', 'Guardando...');
      const registrationId = registrationToConfirm.id;
      const success = confirmAction === 'cancel'
        ? await cancelConfirmation(registrationId)
        : await confirmRegistration(registrationId);
      elements.confirmRegistrationBtn.disabled = false;
      elements.confirmRegistrationBtn.textContent = originalText;
      if (success) {
        confirmModal.hide();
      }
      registrationToConfirm = null;
    });
  }

  if (elements.confirmAcceptCheck) {
    elements.confirmAcceptCheck.addEventListener('change', () => {
      if (!elements.confirmRegistrationBtn) return;
      elements.confirmRegistrationBtn.disabled = confirmAction === 'confirm'
        && Boolean(registrationState.registrationAcceptText)
        && !elements.confirmAcceptCheck.checked;
    });
  }

  confirmModalEl.addEventListener('hidden.bs.modal', () => {
    if (elements.confirmAcceptCheck) {
      elements.confirmAcceptCheck.checked = false;
    }
    if (elements.confirmAcceptWrapper) {
      elements.confirmAcceptWrapper.classList.add('d-none');
    }
    if (elements.confirmAcceptText) {
      elements.confirmAcceptText.replaceChildren();
    }
    if (elements.confirmRegistrationBtn) {
      elements.confirmRegistrationBtn.disabled = false;
    }
  });

  modalEl.addEventListener('hidden.bs.modal', () => {
    setAudioSectionVisible(false);
    updateRegistrationTotalAmountInfo(null);
    if (elements.participantsCountAddon) {
      elements.participantsCountAddon.classList.add('d-none');
      elements.participantsCountAddon.textContent = formatParticipantsCountLabel(null);
    }
    loadRegistrations();
  });

  audioModalEl.addEventListener('hide.bs.modal', (event) => {
    if (audioModalDiscardRequested || !audioState.file) {
      setAudioUnsavedWarningVisible(false);
      return;
    }

    event.preventDefault();
    setAudioUnsavedWarningVisible(true);
  });

  audioModalEl.addEventListener('hidden.bs.modal', () => {
    audioModalDiscardRequested = false;
    audioRegistration = null;
    resetAudioState();
  });

  membersModalEl.addEventListener('hidden.bs.modal', () => {
    resetMembersState();
  });

  const handleConfigUpdate = () => {
    if (!view.active()) return;
    loadRegistrationConfig()
      .then(renderRegistrations)
      .catch(() => {});
  };
  window.addEventListener('registration:config-updated', handleConfigUpdate);

  if (isSchoolUser && elements.membersAgeInfoBtn) {
    const membersAgeLanguageObserver = new MutationObserver(() => {
      updateMembersAgeHeaderTooltip();
      renderRegistrations();
      if (membersRegistration) {
        renderMembersTable();
        refreshParticipantSelect();
      }
    });
    membersAgeLanguageObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['lang']
    });
  }
  window.addEventListener('beforeunload', disposeRegistrationsTooltips);

  updateMembersAgeHeaderTooltip();
  syncMembersGenderUi();
  updateRegistrationFeeInfo([]);
  registerRegistrationViewLoader('competitions', async () => {
    registrationsLoaded = false;
    const scope = view.capture();
    window.RegistrationQuotaAvailability?.init();
    await Promise.allSettled([loadRegistrationConfig()]);
    if (view.current(scope)) await loadRegistrations();
  });
}

function formatTemplate(template, values) {
  if (!template) return '';
  return template.replace(/\{(\w+)\}/g, (match, key) => {
    if (Object.prototype.hasOwnProperty.call(values || {}, key)) {
      return values[key];
    }
    return match;
  });
}
