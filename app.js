const STORAGE_KEY = 'watchlog-items-v1';
const CATALOG = 'https://v3-cinemeta.strem.io/catalog';
const VALID_STATUSES = ['Plan to Watch', 'Watching', 'Completed'];
const VALID_TYPES = ['K-Drama', 'Anime', 'TV Series', 'Movie', 'Other'];
const CTA_ARROW_ICON = '<svg class="cta-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12h14m-7-7 7 7-7 7"></path></svg>';
const $ = id => document.getElementById(id);

const editDialog = $('editDialog');
const detailDialog = $('detailDialog');
const form = $('form');
let items = [];
let searchResults = [];
let activeTab = 'all';
let searchSequence = 0;
let searchTimer;
let activeSearchController;
let toastTimer;
let storageIssue = '';
let driveToken = '';
let driveNickname = '';
let authIntent = 'signin';

function escapeHTML(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function safeImageURL(value) {
  if (typeof value !== 'string' || !value.trim()) return '';
  try {
    const url = new URL(value.trim(), location.href);
    return url.protocol === 'https:' ? url.href : '';
  } catch {
    return '';
  }
}

function readItems() {
  let saved;
  try {
    saved = localStorage.getItem(STORAGE_KEY);
  } catch (error) {
    storageIssue = 'Browser storage is unavailable. Your collection cannot be saved on this device.';
    console.error('Could not read the saved collection.', error);
    return [];
  }
  if (saved === null) return [];

  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || parsed.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
      throw new Error('Saved collection has an unexpected format.');
    }
    return parsed.map((item, index) => ({
      ...item,
      id: String(item.id || `legacy-${index}`),
      title: String(item.title || 'Untitled'),
      type: String(item.type || 'Other'),
      year: item.year == null ? '' : String(item.year),
      status: String(item.status || 'Plan to Watch'),
      rating: item.rating == null ? '' : String(item.rating),
      poster: typeof item.poster === 'string' ? item.poster : '',
      review: typeof item.review === 'string' ? item.review : ''
    }));
  } catch (error) {
    storageIssue = 'Saved collection data could not be read, so saving is paused to protect it. Your original browser data has not been changed.';
    console.error('Could not parse the saved collection.', error);
    return [];
  }
}

function commitItems(nextItems) {
  if (!driveToken) {
    showToast('Sign in with Google to save your collection.');
    $('authDialog').showModal();
    return false;
  }
  if (storageIssue) {
    showToast('Saving is paused to protect your existing collection.');
    return false;
  }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(nextItems));
  } catch (error) {
    storageIssue = 'The collection could not be saved. Check browser storage space and permissions.';
    console.error('Could not save the collection.', error);
    showStorageIssue();
    showToast('Could not save your changes.');
    return false;
  }
  items = nextItems;
  render();
  queueCloudSave();
  return true;
}

function showStorageIssue() {
  const notice = $('storageNotice');
  notice.textContent = storageIssue;
  notice.hidden = !storageIssue;
}

function showToast(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2400);
}

function normalizeTitle(value = '') {
  return String(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function getYear(value) {
  return String(value || '').match(/\b\d{4}\b/)?.[0] || '';
}

function itemBucket(item) {
  if (item.status === 'Completed') return 'watched';
  if (item.status === 'Watching') return 'watching';
  return 'planned';
}

function renderFeatured() {
  const host = $('featuredContent');
  const item = items.find(entry => entry.status === 'Plan to Watch') || items[0];
  if (!item) {
    host.innerHTML = `<div class="featured-copy"><p class="eyebrow">YOUR NEXT STORY STARTS HERE</p><h2>Make room for<br><span>what's next.</span></h2><p>Add a title to your collection and keep your next watch close.</p><button class="button button-primary cta-glow" type="button" data-open-form><span>＋ Add a title</span>${CTA_ARROW_ICON}</button></div><div class="featured-art" aria-hidden="true"><span>N</span></div>`;
    return;
  }
  const poster = safeImageURL(item.poster);
  host.innerHTML = `<div class="featured-copy"><p class="eyebrow">PICKED FROM YOUR COLLECTION</p><h2>${escapeHTML(item.title)}</h2><p class="featured-meta">${escapeHTML(item.type)}${item.year ? ` <span aria-hidden="true">·</span> ${escapeHTML(item.year)}` : ''} <span class="featured-status">${escapeHTML(item.status)}</span></p><div class="featured-actions"><button class="button button-primary cta-glow" type="button" data-open-details="${escapeHTML(item.id)}"><span>View details</span>${CTA_ARROW_ICON}</button>${item.status !== 'Completed' ? `<button class="button button-quiet" type="button" data-mark-watched="${escapeHTML(item.id)}">Mark watched</button>` : ''}</div></div><div class="featured-art">${poster ? `<img src="${escapeHTML(poster)}" alt="" fetchpriority="high">` : '<span aria-hidden="true">N</span>'}<div class="featured-art-shade" aria-hidden="true"></div></div>`;
}

async function initTubesBackground() {
  const canvas = $('tubesCanvas');
  const host = $('featured');
  if (!canvas || !('WebGLRenderingContext' in window)) return;

  try {
    const { default: TubesCursor } = await import('https://cdn.jsdelivr.net/npm/threejs-components@0.0.19/build/cursors/tubes1.min.js');
    const app = TubesCursor(canvas, {
      tubes: {
        colors: ['#ef233c', '#ff526b', '#8f1022'],
        lights: {
          intensity: 200,
          colors: ['#ef233c', '#ff526b', '#ff193d', '#ff867a']
        }
      }
    });

    host.addEventListener('click', event => {
      if (event.target instanceof Element && event.target.closest('button, a')) return;
      const colors = count => Array.from({ length: count }, () =>
        `#${Math.floor(Math.random() * 16777215).toString(16).padStart(6, '0')}`);
      app.tubes.setColors(colors(3));
      app.tubes.setLightsColors(colors(4));
    });
  } catch (error) {
    console.warn('Interactive tubes background could not be loaded.', error);
  }
}

function renderCard(item, options = {}) {
  const poster = safeImageURL(item.poster);
  const id = escapeHTML(item.id);
  const title = escapeHTML(item.title);
  const rating = item.rating ? `★ ${escapeHTML(item.rating)}/10` : 'Not rated';
  const type = escapeHTML(item.type || 'Other');
  const year = escapeHTML(item.year || '');
  const action = options.searchResult
    ? `<button class="card-action" type="button" data-add-result="${options.resultIndex}" ${options.alreadyAdded ? 'disabled' : ''}>${options.alreadyAdded ? 'In your collection' : '＋ Add to Watchlist'}</button>`
    : `${item.status !== 'Completed' ? `<button class="card-action" type="button" data-mark-watched="${id}">Mark Watched</button>` : `<span class="card-action-label">Watched</span>`}<button class="card-action secondary-action" type="button" data-edit="${id}">Edit</button>`;
  const openDetailsAttribute = options.searchResult
    ? `data-open-search="${options.resultIndex}"`
    : `data-open-details="${id}"`;
  return `<article class="poster-card"><div class="poster-frame"><button class="poster-trigger" type="button" ${openDetailsAttribute} aria-label="View details for ${title}"><span class="poster-fallback" aria-hidden="true">${type === 'Anime' ? 'A' : 'N'}</span>${poster ? `<img src="${escapeHTML(poster)}" alt="" loading="lazy" decoding="async">` : ''}</button><div class="card-overlay"><span class="card-type">${type}${year ? ` · ${year}` : ''}</span><h4>${title}</h4><p class="card-rating">${rating}</p><div class="card-actions">${action}</div></div></div></article>`;
}

function renderSkeletons(count = 6) {
  $('results').innerHTML = Array.from({ length: count }, () => '<article class="poster-card skeleton-card" aria-hidden="true"><div class="poster-frame skeleton"><span></span></div><div class="skeleton-line"></div><div class="skeleton-line short"></div></article>').join('');
}

function filterCollection() {
  const query = $('search').value.trim().toLowerCase();
  const type = $('typeFilter').value;
  const status = $('statusFilter').value;
  return items.filter(item =>
    item.title.toLowerCase().includes(query) &&
    (type === 'All types' || item.type === type) &&
    (status === 'All statuses' || item.status === status)
  );
}

function renderRows(filteredItems) {
  const rowDefinitions = [
    { bucket: 'planned', section: 'planningSection', rail: 'planningRail' },
    { bucket: 'watching', section: 'watchingSection', rail: 'watchingRail' },
    { bucket: 'watched', section: 'watchedSection', rail: 'watchedRail' }
  ];
  let visibleCount = 0;
  rowDefinitions.forEach(({ bucket, section, rail }) => {
    const rowItems = filteredItems.filter(item => itemBucket(item) === bucket);
    const isInTab = activeTab === 'all' || activeTab === bucket || (activeTab === 'planned' && bucket === 'planned') || (activeTab === 'watched' && bucket === 'watched');
    const sectionElement = $(section);
    const shown = isInTab && rowItems.length > 0;
    sectionElement.hidden = !shown;
    $(rail).innerHTML = shown ? rowItems.map(item => renderCard(item)).join('') : '';
    if (shown) visibleCount += rowItems.length;
  });
  const empty = $('empty');
  empty.hidden = visibleCount > 0;
  if (!visibleCount) {
    empty.querySelector('h3').textContent = items.length ? 'No titles found.' : 'Your collection is waiting.';
    empty.querySelector('p').textContent = items.length ? 'Try another search or filter.' : 'Add a title or search online to get started.';
  }
  updateRailControls();
}

function updateRailControls() {
  document.querySelectorAll('.rail-section').forEach(section => {
    const viewport = section.querySelector('.rail-viewport');
    const controls = section.querySelector('.rail-controls');
    controls.hidden = viewport.scrollWidth <= viewport.clientWidth + 1;
  });
}

function render() {
  const signedIn = Boolean(driveToken);
  const planned = signedIn ? items.filter(item => item.status === 'Plan to Watch').length : 0;
  const watched = signedIn ? items.filter(item => item.status === 'Completed').length : 0;
  const total = signedIn ? items.length : 0;
  $('collectionAuthNotice').hidden = signedIn;
  $('add').hidden = !signedIn;
  document.querySelector('.collection-tools').hidden = !signedIn;
  document.querySelector('.tabs').hidden = !signedIn;
  $('collectionRows').hidden = !signedIn;
  $('total').textContent = String(total);
  $('tabAllCount').textContent = String(total);
  $('tabPlannedCount').textContent = String(planned);
  $('tabWatchedCount').textContent = String(watched);
  renderFeatured();
  renderRows(filterCollection());
  showStorageIssue();
  renderSearchResults();
}

function setActiveTab(tab, focus = false) {
  activeTab = tab;
  document.querySelectorAll('.tab').forEach(button => {
    const selected = button.dataset.tab === tab;
    button.setAttribute('aria-selected', String(selected));
    button.tabIndex = selected ? 0 : -1;
    if (selected && focus) button.focus();
  });
  const tabButton = $(`tab-${tab}`);
  $('collectionRows').setAttribute('aria-labelledby', tabButton.id);
  renderRows(filterCollection());
}

function openForm(item = null) {
  if (!driveToken) {
    showToast('Sign in with Google to manage your collection.');
    $('authDialog').showModal();
    return;
  }
  form.reset();
  $('id').value = item?.id || '';
  $('modalTitle').textContent = item ? 'Edit title' : 'Add a title';
  if (item) {
    $('title').value = item.title;
    $('type').value = VALID_TYPES.includes(item.type) ? item.type : 'Other';
    $('year').value = item.year || '';
    $('status').value = VALID_STATUSES.includes(item.status) ? item.status : 'Plan to Watch';
    $('rating').value = item.rating || '';
    $('poster').value = safeImageURL(item.poster);
    $('review').value = item.review || '';
  }
  editDialog.showModal();
  $('title').focus();
}

function openDetails(id) {
  const item = items.find(entry => entry.id === id);
  if (!item) return;
  const poster = safeImageURL(item.poster);
  const ratingValue = Math.max(0, Math.min(10, Number(item.rating) || 0));
  $('detailContent').innerHTML = `<div class="detail-art">${poster ? `<img src="${escapeHTML(poster)}" alt="">` : '<span aria-hidden="true">N</span>'}<button type="button" class="icon-button dialog-close" data-close-dialog="detailDialog" aria-label="Close title details">×</button></div><div class="detail-body"><div class="dialog-heading"><div><p class="eyebrow">${escapeHTML(item.type)}${item.year ? ` · ${escapeHTML(item.year)}` : ''}</p><h2 id="detailTitle">${escapeHTML(item.title)}</h2></div><span class="detail-status">${escapeHTML(item.status)}</span></div>${item.review ? `<p class="detail-review">${escapeHTML(item.review)}</p>` : ''}<fieldset class="rating-control"><legend>Your rating <span>${ratingValue ? `${ratingValue}/10` : 'Not rated'}</span></legend><div class="rating-stars">${Array.from({ length: 10 }, (_, index) => { const value = index + 1; return `<button type="button" data-set-rating="${escapeHTML(item.id)}" data-rating-value="${value}" aria-label="Rate ${value} out of 10" aria-pressed="${value <= ratingValue}">★</button>`; }).join('')}</div></fieldset><div class="detail-actions">${item.status !== 'Completed' ? `<button class="button button-primary" type="button" data-mark-watched="${escapeHTML(item.id)}">Mark as watched</button>` : ''}<button class="button button-outline" type="button" data-edit="${escapeHTML(item.id)}">Edit title</button><button class="button button-quiet" type="button" data-delete="${escapeHTML(item.id)}">Delete</button></div></div>`;
  if (!detailDialog.open) detailDialog.showModal();
}

function openSearchDetails(index) {
  const result = searchResults[index];
  if (!result) return;
  const poster = safeImageURL(result.poster);
  const alreadyAdded = items.some(item => item.externalId === result.id);
  $('detailContent').innerHTML = `<div class="detail-art">${poster ? `<img src="${escapeHTML(poster)}" alt="">` : '<span aria-hidden="true">N</span>'}<button type="button" class="icon-button dialog-close" data-close-dialog="detailDialog" aria-label="Close title details">×</button></div><div class="detail-body"><div class="dialog-heading"><div><p class="eyebrow">${escapeHTML(result.type)}${result.year ? ` · ${escapeHTML(result.year)}` : ''}</p><h2 id="detailTitle">${escapeHTML(result.name)}</h2></div></div><div class="detail-actions"><button class="button button-primary" type="button" data-add-result="${index}" ${alreadyAdded ? 'disabled' : ''}>${alreadyAdded ? 'In your collection' : '＋ Add to Watchlist'}</button></div></div>`;
  if (!detailDialog.open) detailDialog.showModal();
}

function updateItem(id, changes) {
  const current = items.find(item => item.id === id);
  if (!current) return false;
  return commitItems(items.map(item => item.id === id ? { ...item, ...changes } : item));
}

function updateDetailRating(id, rating) {
  if (!updateItem(id, { rating })) return;
  const ratingValue = Number(rating);
  $('detailContent').querySelector('.rating-control legend span').textContent = `${ratingValue}/10`;
  $('detailContent').querySelectorAll('[data-set-rating]').forEach(button => {
    button.setAttribute('aria-pressed', String(Number(button.dataset.ratingValue) <= ratingValue));
  });
}

function renderSearchResults() {
  if (!searchResults.length) return;
  $('results').innerHTML = searchResults.map((result, index) => {
    const alreadyAdded = items.some(item => item.externalId === result.id);
    return renderCard({
      id: `search-${index}`,
      title: result.name,
      type: result.type,
      year: result.year,
      rating: '',
      poster: result.poster,
      status: 'Plan to Watch'
    }, { searchResult: true, resultIndex: index, alreadyAdded });
  }).join('');
}

function sanitizeCatalogMeta(meta, catalog) {
  if (!meta || typeof meta.id !== 'string' || typeof meta.name !== 'string' || !meta.name.trim()) return null;
  const releaseInfo = typeof meta.releaseInfo === 'string' ? meta.releaseInfo.slice(0, 80) : '';
  return {
    id: meta.id.slice(0, 300),
    name: meta.name.trim().slice(0, 200),
    type: catalog === 'movie' ? 'Movie' : 'TV Series',
    year: getYear(releaseInfo),
    releaseInfo,
    poster: safeImageURL(meta.poster)
  };
}

async function searchOnline(query, sequence) {
  if (activeSearchController) activeSearchController.abort();
  activeSearchController = new AbortController();
  const { signal } = activeSearchController;
  searchResults = [];
  $('searchMessage').textContent = navigator.onLine === false
    ? 'You appear to be offline. Reconnect to search the online catalog.'
    : 'Searching movies and series...';
  renderSkeletons();

  const catalogs = ['movie', 'series'];
  const requests = catalogs.map(async catalog => {
    const url = `${CATALOG}/${catalog}/top/search=${encodeURIComponent(query)}.json`;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error(`${catalog} search returned ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data.metas)) throw new Error(`${catalog} search returned invalid data`);
    return data.metas.map(meta => sanitizeCatalogMeta(meta, catalog)).filter(Boolean);
  });
  const settled = await Promise.allSettled(requests);
  if (sequence !== searchSequence) return;

  const failures = settled.filter(result => result.status === 'rejected');
  searchResults = settled.filter(result => result.status === 'fulfilled').flatMap(result => result.value);
  const normalizedQuery = normalizeTitle(query);
  const queryWords = normalizedQuery.split(/\s+/).filter(Boolean);
  searchResults = searchResults.filter(result =>
    queryWords.every(word => normalizeTitle(result.name).split(' ').includes(word))
  );
  searchResults.sort((left, right) => {
    const leftName = normalizeTitle(left.name);
    const rightName = normalizeTitle(right.name);
    const leftRank = leftName === normalizedQuery ? 0 : leftName.startsWith(normalizedQuery) ? 1 : 2;
    const rightRank = rightName === normalizedQuery ? 0 : rightName.startsWith(normalizedQuery) ? 1 : 2;
    return leftRank - rightRank;
  });

  if (!searchResults.length) {
    $('results').innerHTML = '';
    $('searchMessage').textContent = failures.length === catalogs.length
      ? (navigator.onLine === false ? 'You appear to be offline. Check your connection and try again.' : 'Could not load online results. Check your connection and try again.')
      : `${failures.length ? 'Some results could not be loaded. ' : ''}No results found for "${query}". Try another title.`;
  } else {
    $('searchMessage').textContent = failures.length
      ? `Some ${failures.length === catalogs.length ? '' : 'movie or series '}results could not be loaded.`
      : `${searchResults.length} results. Save a title to your watchlist, then mark it watched and rate it when you're done.`;
    renderSearchResults();
  }
  if (failures.length) console.error('Online catalog search failed for one or more categories.', failures.map(result => result.reason));
}

function beginSearch() {
  clearTimeout(searchTimer);
  const query = $('onlineSearch').value.trim();
  if (!query) {
    searchSequence += 1;
    if (activeSearchController) activeSearchController.abort();
    searchResults = [];
    $('results').innerHTML = '';
    $('searchMessage').textContent = '';
    return;
  }
  const sequence = ++searchSequence;
  searchOnline(query, sequence).catch(error => {
    if (sequence !== searchSequence || error.name === 'AbortError') return;
    console.error('Online catalog search failed.', error);
    searchResults = [];
    $('results').innerHTML = '';
    $('searchMessage').textContent = navigator.onLine === false
      ? 'You appear to be offline. Check your connection and try again.'
      : 'Could not load online results. Check your connection and try again.';
  });
}

function createId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function addSearchResult(index) {
  const result = searchResults[index];
  if (!result || items.some(item => item.externalId === result.id)) return;
  const item = {
    id: createId(),
    externalId: result.id,
    title: result.name,
    type: result.type,
    year: result.year,
    status: 'Plan to Watch',
    rating: '',
    poster: result.poster,
    review: ''
  };
  if (commitItems([item, ...items])) showToast('Added to your watchlist.');
}

function handleClick(event) {
  const target = event.target.closest('button');
  if (!target) return;

  if (target.dataset.openForm !== undefined) {
    openForm();
  } else if (target.dataset.openDetails) {
    openDetails(target.dataset.openDetails);
  } else if (target.dataset.openSearch !== undefined) {
    openSearchDetails(Number(target.dataset.openSearch));
  } else if (target.dataset.addResult !== undefined) {
    addSearchResult(Number(target.dataset.addResult));
    if (detailDialog.open) openSearchDetails(Number(target.dataset.addResult));
  } else if (target.dataset.markWatched) {
    const id = target.dataset.markWatched;
    if (updateItem(id, { status: 'Completed' })) {
      showToast('Marked as watched.');
      if (detailDialog.open) openDetails(id);
    }
  } else if (target.dataset.setRating) {
    updateDetailRating(target.dataset.setRating, target.dataset.ratingValue);
  } else if (target.dataset.edit) {
    const item = items.find(entry => entry.id === target.dataset.edit);
    if (item) {
      if (detailDialog.open) detailDialog.close();
      openForm(item);
    }
  } else if (target.dataset.delete) {
    const id = target.dataset.delete;
    const item = items.find(entry => entry.id === id);
    if (item && confirm(`Delete "${item.title}" from your collection?`) &&
        commitItems(items.filter(entry => entry.id !== id))) {
      if (detailDialog.open) detailDialog.close();
      showToast('Title deleted.');
    }
  } else if (target.dataset.closeDialog) {
    $(target.dataset.closeDialog).close();
  } else if (target.dataset.scroll) {
    const rail = $(target.dataset.scroll);
    const viewport = rail.parentElement;
    const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    viewport.scrollBy({ left: Number(target.dataset.direction) * viewport.clientWidth * 0.8, behavior });
  }
}

render();
initTubesBackground();
document.addEventListener('click', handleClick);
document.addEventListener('pointermove', event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('.cta-glow');
  if (!button) return;
  const bounds = button.getBoundingClientRect();
  button.style.setProperty('--pointer-x', `${event.clientX - bounds.left}px`);
  button.style.setProperty('--pointer-y', `${event.clientY - bounds.top}px`);
});
document.addEventListener('pointerout', event => {
  if (!(event.target instanceof Element)) return;
  const button = event.target.closest('.cta-glow');
  if (!button || (event.relatedTarget instanceof Node && button.contains(event.relatedTarget))) return;
  button.style.removeProperty('--pointer-x');
  button.style.removeProperty('--pointer-y');
});

['add', 'addEmpty'].forEach(id => $(id).addEventListener('click', () => openForm()));
$('form').addEventListener('submit', event => {
  event.preventDefault();
  const posterInput = $('poster').value.trim();
  const poster = posterInput ? safeImageURL(posterInput) : '';
  if (posterInput && !poster) {
    $('poster').setCustomValidity('Enter a valid HTTPS poster URL.');
    $('poster').reportValidity();
    return;
  }
  $('poster').setCustomValidity('');
  const id = $('id').value;
  const existing = items.find(item => item.id === id);
  const item = {
    ...existing,
    id: id || createId(),
    title: $('title').value.trim(),
    type: $('type').value,
    year: $('year').value,
    status: $('status').value,
    rating: $('rating').value,
    poster,
    review: $('review').value.trim()
  };
  if (!item.title) return;
  const nextItems = id ? items.map(entry => entry.id === id ? item : entry) : [item, ...items];
  if (commitItems(nextItems)) {
    editDialog.close();
    showToast(id ? 'Changes saved.' : 'Added to your collection.');
  }
});
$('poster').addEventListener('input', () => $('poster').setCustomValidity(''));
$('search').addEventListener('input', () => renderRows(filterCollection()));
['typeFilter', 'statusFilter'].forEach(id => $(id).addEventListener('change', () => renderRows(filterCollection())));
$('onlineSearch').addEventListener('input', () => {
  clearTimeout(searchTimer);
  searchSequence += 1;
  if (activeSearchController) activeSearchController.abort();
  searchResults = [];
  const query = $('onlineSearch').value.trim();
  $('results').innerHTML = '';
  $('searchMessage').textContent = query ? 'Waiting to search...' : '';
  if (query) searchTimer = setTimeout(beginSearch, 350);
});
$('discoverForm').addEventListener('submit', event => {
  event.preventDefault();
  beginSearch();
});
document.querySelectorAll('.tab').forEach(button => {
  button.addEventListener('click', () => setActiveTab(button.dataset.tab));
  button.addEventListener('keydown', event => {
    const tabs = [...document.querySelectorAll('.tab')];
    const current = tabs.indexOf(button);
    let next = current;
    if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') next = (current + tabs.length - 1) % tabs.length;
    else if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tabs.length - 1;
    else return;
    event.preventDefault();
    setActiveTab(tabs[next].dataset.tab, true);
  });
});
document.addEventListener('error', event => {
  if (event.target instanceof HTMLImageElement) {
    event.target.hidden = true;
    event.target.closest('.poster-frame')?.classList.add('has-no-image');
  }
}, true);
window.addEventListener('resize', updateRailControls);
for (const dialog of [editDialog, detailDialog]) {
  dialog.addEventListener('click', event => {
    if (event.target === dialog) dialog.close();
  });
}
window.addEventListener('online', () => {
  if ($('onlineSearch').value.trim()) beginSearch();
});
window.addEventListener('offline', () => {
  $('searchMessage').textContent = 'You are offline. Previously saved titles remain available; online search needs a connection.';
});

let deferredPrompt;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredPrompt = event;
  $('install').hidden = false;
});
$('install').addEventListener('click', async () => {
  if (!deferredPrompt) return;
  deferredPrompt.prompt();
  await deferredPrompt.userChoice;
  deferredPrompt = null;
  $('install').hidden = true;
});
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(error => {
    console.error('Service worker registration failed.', error);
  }));
}

function normalizeItems(list) {
  return list.map((item, index) => ({
    ...item,
    id: String(item.id || `legacy-${index}`),
    title: String(item.title || 'Untitled'),
    type: String(item.type || 'Other'),
    year: item.year == null ? '' : String(item.year),
    status: String(item.status || 'Plan to Watch'),
    rating: item.rating == null ? '' : String(item.rating),
    poster: typeof item.poster === 'string' ? item.poster : '',
    review: typeof item.review === 'string' ? item.review : ''
  }));
}

// ---- Google sign-in: each person's list is saved in their own Google Drive ----
const GOOGLE_CLIENT_ID = '780830417248-jb3nmfdcib8d5bv87rpuje57lvgvcmaq.apps.googleusercontent.com';
const DRIVE_FILE = 'nextep-collection.json';
let driveFileId = '';
let cloudQueue = Promise.resolve();

async function driveFetch(url, options = {}) {
  const response = await fetch(url, { ...options, headers: { ...options.headers, Authorization: `Bearer ${driveToken}` } });
  if (!response.ok) throw new Error(`Google Drive returned ${response.status}`);
  return response;
}

async function uploadList() {
  if (!driveFileId) {
    const response = await driveFetch('https://www.googleapis.com/drive/v3/files', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: DRIVE_FILE, parents: ['appDataFolder'] })
    });
    driveFileId = (await response.json()).id;
  }
  await driveFetch(`https://www.googleapis.com/upload/drive/v3/files/${driveFileId}?uploadType=media`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ items, nickname: driveNickname })
  });
}

function queueCloudSave() {
  if (!driveToken) return Promise.resolve(false);
  cloudQueue = cloudQueue.then(uploadList).then(() => true).catch(error => {
    console.error('Could not save to Google Drive.', error);
    showToast('Not saved to Google. Sign in again.');
    return false;
  });
  return cloudQueue;
}

async function connectDrive() {
  const query = new URLSearchParams({ spaces: 'appDataFolder', q: `name='${DRIVE_FILE}'`, fields: 'files(id)' });
  const { files } = await (await driveFetch(`https://www.googleapis.com/drive/v3/files?${query}`)).json();
  driveFileId = files[0]?.id || '';
  if (driveFileId && authIntent === 'create') {
    clearDriveSession(false);
    showAuthMessage('A NextEp account already exists for this Google account. Choose Sign in instead.');
    return;
  }
  if (!driveFileId && authIntent === 'signin') {
    clearDriveSession(false);
    showAuthMessage('No NextEp account was found for this Google account. Choose Create account to get started.');
    return;
  }
  if (driveFileId) {
    const saved = await (await driveFetch(`https://www.googleapis.com/drive/v3/files/${driveFileId}?alt=media`)).json();
    const savedItems = Array.isArray(saved) ? saved : saved?.items;
    if (!Array.isArray(savedItems)) throw new Error('Google Drive watchlist has an unexpected format.');
    driveNickname = typeof saved.nickname === 'string' ? saved.nickname.trim() : '';
    const cloud = normalizeItems(savedItems);
    const loaded = commitItems(cloud);
    renderAccount();
    if (loaded && driveNickname) showToast('Your list is loaded.');
    openNicknameDialog();
  } else {
    const local = readItems();
    const copy = local.length && confirm(`This browser already has ${local.length} saved title${local.length === 1 ? '' : 's'}. Copy them to your Google account? Choose Cancel to start with an empty collection.`);
    driveNickname = '';
    items = copy ? local : [];
    render();
    renderAccount();
    openNicknameDialog();
  }
}

function showAuthMessage(message) {
  $('authMessage').textContent = message;
  $('authMessage').hidden = false;
  $('authDialog').showModal();
}

function renderAccount() {
  const signedIn = Boolean(driveToken);
  $('googleSignIn').hidden = signedIn;
  $('accountMenu').hidden = !signedIn;
  $('accountName').textContent = driveNickname || 'Account';
  $('accountAvatar').textContent = (driveNickname.trim().charAt(0) || 'A').toUpperCase();
}

function openNicknameDialog() {
  const hasNickname = Boolean(driveNickname);
  $('nickname').value = '';
  $('nickname').required = !hasNickname;
  $('nickname').disabled = hasNickname;
  $('nicknameDisplay').textContent = driveNickname;
  $('nicknameDisplay').hidden = !hasNickname;
  $('nicknameField').hidden = hasNickname;
  $('nicknameSave').hidden = hasNickname;
  $('nicknameOkay').hidden = !hasNickname;
  $('nicknameTitle').textContent = hasNickname ? `Welcome back, ${driveNickname}` : 'Welcome! Create a nickname';
  $('nicknameDialog').showModal();
  if (!hasNickname) $('nickname').focus();
}

function clearDriveSession(notify = true) {
  const token = driveToken;
  driveToken = '';
  driveFileId = '';
  driveNickname = '';
  items = [];
  $('accountDropdown').hidden = true;
  $('accountButton').setAttribute('aria-expanded', 'false');
  if ($('nicknameDialog').open) $('nicknameDialog').close();
  renderAccount();
  render();
  if (token && window.google?.accounts?.oauth2) {
    window.google.accounts.oauth2.revoke(token, () => {});
  }
  if (notify) showToast('Signed out of Google.');
}

function setupGoogleSignIn() {
  let client;
  $('googleSignIn').addEventListener('click', () => {
    if (!GOOGLE_CLIENT_ID) return showToast('Accounts are not set up yet.');
    $('authMessage').hidden = true;
    $('authDialog').showModal();
  });
  $('collectionSignIn').addEventListener('click', () => $('googleSignIn').click());
  const startGoogleAuth = intent => {
    if (!GOOGLE_CLIENT_ID) return showToast('Accounts are not set up yet.');
    if (!client) return showToast('Google is still loading. Try again.');
    authIntent = intent;
    $('authDialog').close();
    client.requestAccessToken({ prompt: 'select_account' });
  };
  $('createAccount').addEventListener('click', () => startGoogleAuth('create'));
  $('signInAccount').addEventListener('click', () => startGoogleAuth('signin'));
  $('authClose').addEventListener('click', () => $('authDialog').close());
  $('authDialog').addEventListener('click', event => {
    if (event.target === $('authDialog')) $('authDialog').close();
  });
  $('accountButton').addEventListener('click', () => {
    const dropdown = $('accountDropdown');
    dropdown.hidden = !dropdown.hidden;
    $('accountButton').setAttribute('aria-expanded', String(!dropdown.hidden));
  });
  $('signOut').addEventListener('click', () => clearDriveSession());
  $('nicknameSignOut').addEventListener('click', () => clearDriveSession());
  $('nicknameOkay').addEventListener('click', () => $('nicknameDialog').close());
  $('nicknameForm').addEventListener('submit', async event => {
    event.preventDefault();
    const nickname = $('nickname').value.trim();
    if (!nickname) {
      $('nickname').setCustomValidity('Enter a nickname.');
      $('nickname').reportValidity();
      return;
    }
    $('nickname').setCustomValidity('');
    const previousNickname = driveNickname;
    driveNickname = nickname;
    renderAccount();
    if (!await queueCloudSave()) {
      driveNickname = previousNickname;
      renderAccount();
      return;
    }
    $('nicknameDialog').close();
    showToast('Nickname saved.');
  });
  $('nickname').addEventListener('input', () => $('nickname').setCustomValidity(''));
  $('nicknameDialog').addEventListener('cancel', event => {
    if (driveToken) event.preventDefault();
  });
  document.addEventListener('click', event => {
    if (!$('accountMenu').contains(event.target)) {
      $('accountDropdown').hidden = true;
      $('accountButton').setAttribute('aria-expanded', 'false');
    }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !$('nicknameDialog').open) {
      $('accountDropdown').hidden = true;
      $('accountButton').setAttribute('aria-expanded', 'false');
    }
  });
  renderAccount();
  if (!GOOGLE_CLIENT_ID) return;
  const script = document.createElement('script');
  script.src = 'https://accounts.google.com/gsi/client';
  script.onload = () => {
    client = google.accounts.oauth2.initTokenClient({
      client_id: GOOGLE_CLIENT_ID,
      scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: response => {
        if (!response.access_token) return showToast('Sign-in was not completed.');
        driveToken = response.access_token;
        connectDrive().catch(error => {
          clearDriveSession(false);
          console.error('Could not open Google Drive.', error);
          showToast('Could not load your Google list.');
        });
      }
    });
  };
  document.head.append(script);
}

setupGoogleSignIn();
