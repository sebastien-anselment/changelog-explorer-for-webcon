(() => {
  'use strict';
  let data = [];
  const aliasOf = new Map();
  // Page-specific settings come from the data attributes of this script tag.
  const config = document.currentScript.dataset;
  const catalogUrl = config.catalog;
  const textBase = config.textBase;
  const fixedBuild = config.build || null;
  const loadedYears = new Map();
  const $ = (id) => document.getElementById(id);
  const state = {
    year: new Set(),
    build: new Set(),
    category: new Set(),
    component: new Set(),
    q: '',
    sort: 'default',
    direction: 0,
    group: '',
    // Build range (overview only): builds after `from` (or from it on, with
    // includeFrom) up to and including `to`, in build-number order.
    range: { from: '', to: '', includeFrom: false, report: false },
    // Values left out on purpose (category and component only): an entry with
    // one of them never shows, whatever else is selected.
    exclude: { category: new Set(), component: new Set() },
    // A list of entries by ID (overview only, ?list=): the saved entries or a
    // shared list. null: no list.
    list: null,
    // Only entries with a note of the visitor (?notes=1).
    notes: false,
  };
  const excludable = (field) => field in state.exclude;
  // Entries that head their list, set off from the rest: Important
  // information is near the top of every release PDF and much the same each year.
  const PINNED = { component: ['Important information'] };
  let renderToken = 0,
    nextBatch = null,
    searchGeneration = 0;
  const cmp = (a, b) =>
    String(a ?? '').localeCompare(String(b ?? ''), undefined, { numeric: true, sensitivity: 'base' });
  const version = (a, b) => {
    const x = String(a).split('.').map(Number),
      y = String(b).split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++)
      if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  };
  // Cards in or near the viewport get class deco-live: themes animate their
  // decoration only there (see webcon-theme.css).
  const liveCards =
    'IntersectionObserver' in window
      ? new IntersectionObserver(
          (entries) => {
            for (const entry of entries) entry.target.classList.toggle('deco-live', entry.isIntersecting);
          },
          { rootMargin: '200px' },
        )
      : null;
  const order = new Map();
  const values = { year: [], build: [], category: [], component: [] };
  const widgets = { year: [], build: [], category: [], component: [] };
  const labels = { year: 'Year', build: 'Build', category: 'Category', component: 'Component' };
  // Help shown as a tooltip (title) on each filter.
  const help = {
    year: 'Show entries of the ticked years only',
    build: 'Show entries of the ticked builds only, or of a range of builds across all years',
    category: 'Show entries of the ticked categories only; ⊘ leaves a category out',
    component: 'Show entries of the ticked components only; ⊘ leaves a component out',
  };
  function initializeValues() {
    order.clear();
    for (const x of data) {
      const rank = Number(x.categoryOrder ?? (Number(String(x.section || '').split('.')[0]) || 999));
      order.set(x.category, Math.min(order.get(x.category) ?? 999, rank));
    }
    values.year = [...new Set(data.map((x) => String(x.year)))].sort((a, b) => Number(b) - Number(a));
    values.build = [...new Set(data.map((x) => x.build))].sort((a, b) => version(b, a));
    values.category = [...new Set(data.map((x) => x.category))].sort(
      (a, b) => order.get(a) - order.get(b) || cmp(a, b),
    );
    values.component = [...new Set(data.map((x) => x.component))].sort(cmp);
    for (const [field, pinned] of Object.entries(PINNED)) {
      const first = pinned.filter((v) => values[field].includes(v));
      values[field] = [...first, ...values[field].filter((v) => !first.includes(v))];
    }
  }
  const rangeActive = () => Boolean(state.range.from || state.range.to);
  // Which builds are shown: 'builds' (all, or those ticked), a 'range' or an
  // update 'report' (a range after the installed build, ?report=1).
  const buildMode = () => (rangeActive() ? (state.range.report ? 'report' : 'range') : 'builds');
  // Inactive buttons say why (webcon-share.js).
  const setOff = (button, why) => window.WebconShare?.setOff(button, why);
  const NO_RANGE = { from: '', to: '', includeFrom: false, report: false };
  function inRange(build) {
    const { from, to, includeFrom } = state.range;
    if (from && (includeFrom ? version(build, from) < 0 : version(build, from) <= 0)) return false;
    return !to || version(build, to) <= 0;
  }
  function rangeText() {
    const { from, to } = state.range;
    return (from || 'oldest') + ' → ' + (to || 'newest');
  }
  // Every filter is part of the URL, so a link shows the same entries:
  // ?q= search, ?year= ?build= ?category= ?component= (repeated for several
  // values), ?xcategory= ?xcomponent= excluded values, ?from= ?to= ?include=1
  // range, ?report=1 the range is an update report, ?group=, ?sort= and ?dir=asc|desc, ?view=table|cards, ?list=ID,ID a list of
  // entries. Overview only: ?bookmarks opens the visitor's own bookmarks, ?id=WCE-27-0042
  // opens that entry's page (like the short link x/WCE-27-0042/). Build pages ignore
  // ?year=, ?build= and ?group=year|build (they show one build) and only pass a range on.
  let viewInUrl = ['table', 'cards'].includes(new URLSearchParams(location.search).get('view'));
  const QUERY_KEYS = ['q', 'list', 'notes', 'year', 'build', 'category', 'component', 'xcategory', 'xcomponent', 'from', 'to', 'include', 'report', 'group', 'sort', 'dir'];
  // Build pages have no range filter, but a range that came with the link
  // (from an entry page's navigation) stays in the address and goes on to the
  // entry links, so their release buttons stay inside it.
  const passedRange = (() => {
    if (!fixedBuild) return '';
    const query = new URLSearchParams(location.search),
      kept = new URLSearchParams();
    for (const key of ['from', 'to']) if (query.get(key)) kept.set(key, query.get(key));
    if (kept.has('from') && query.get('include') === '1') kept.set('include', '1');
    if (kept.has('from') && query.get('report') === '1') kept.set('report', '1');
    return kept.toString();
  })();
  // A filter change is a step of the browser history, so Back goes to the
  // filters before it. Changes in quick succession (typing a search, ticking
  // several boxes) are one step; the first address of a page, the view and the
  // own bookmarks following a click are not steps of their own.
  let historyReady = false,
    lastWrite = 0,
    shownSearch = null;
  function writeQuery(mode) {
    const url = new URL(window.location.href);
    const query = url.searchParams;
    // ?bookmarks and ?id= only open something; the address then shows it.
    for (const key of [...QUERY_KEYS, 'view', 'bookmarks', 'id']) query.delete(key);
    if (state.q.trim()) query.set('q', state.q.trim());
    if (state.list && !fixedBuild) query.set('list', state.list.join(','));
    if (state.notes) query.set('notes', '1');
    for (const field of ['year', 'build', 'category', 'component']) {
      if (fixedBuild && (field === 'year' || field === 'build')) continue;
      for (const value of [...state[field]].sort(field === 'build' ? (a, b) => version(b, a) : cmp))
        query.append(field, value);
    }
    for (const field of Object.keys(state.exclude))
      for (const value of [...state.exclude[field]].sort(cmp)) query.append('x' + field, value);
    if (!fixedBuild) {
      if (state.range.from) query.set('from', state.range.from);
      if (state.range.to) query.set('to', state.range.to);
      if (state.range.from && state.range.includeFrom) query.set('include', '1');
      if (state.range.from && state.range.report) query.set('report', '1');
    }
    if (state.group) query.set('group', state.group);
    if (state.sort !== 'default' && state.direction) {
      query.set('sort', state.sort);
      query.set('dir', state.direction === 1 ? 'asc' : 'desc');
    }
    // The view (table or cards) once it was picked or came with the link, or
    // with any filter: a plain address stays plain.
    if (viewInUrl || [...query.keys()].some((key) => QUERY_KEYS.includes(key)))
      query.set('view', document.documentElement.classList.contains('view-cards') ? 'cards' : 'table');
    for (const [key, value] of new URLSearchParams(passedRange)) query.set(key, value);
    // The IDs of a list stay readable: commas, not %2C.
    shownSearch = url.search.replace(/%2C/gi, ',');
    const next = url.pathname + shownSearch + url.hash;
    if (next === location.pathname + location.search + location.hash) return;
    const now = Date.now();
    if (mode !== 'replace' && historyReady && now - lastWrite > 1000) history.pushState(null, '', next);
    else history.replaceState(history.state, '', next);
    lastWrite = now;
  }
  // Back and Forward between filter steps: the filters of that address.
  function clearState() {
    for (const field of ['year', 'build', 'category', 'component']) state[field].clear();
    for (const excluded of Object.values(state.exclude)) excluded.clear();
    if (!fixedBuild) setRange(NO_RANGE);
    state.list = null;
    showingMine = false;
    state.notes = false;
    state.q = '';
    state.group = '';
    state.sort = 'default';
    state.direction = 0;
    $('group').value = '';
  }
  window.addEventListener('popstate', () => {
    // A jump inside the page (#…) changes no filter.
    if (!data.length || location.search === shownSearch) return;
    clearState();
    readQuery();
    sync('replace');
    render();
  });
  // ?id=WCE-27-0042: straight to the entry page (the theme goes along). An
  // unknown ID is searched for instead, which shows that nothing matches.
  function openEntryById(query) {
    const id = (query.get('id') || '').trim().toUpperCase();
    if (!id || fixedBuild) return false;
    const x = data.find((row) => row.entryId === id || (row.aliases || []).includes(id));
    if (!x) {
      state.q = id;
      $('qTop').value = id;
      return false;
    }
    const url = new URL(x.html.replace(/(^|\/)index\.html$/, '$1'), location.href);
    if (query.get('theme')) url.searchParams.set('theme', query.get('theme'));
    location.replace(url.href);
    return true;
  }
  function readQuery() {
    const query = new URLSearchParams(location.search);
    if (openEntryById(query)) return;
    const known = (field, key = field) => query.getAll(key).filter((value) => values[field].includes(value));
    if (!fixedBuild) {
      const build = (key) => known('build', key)[0] || '';
      const from = build('from'),
        to = build('to');
      if (from || to) setRange({ from, to, includeFrom: query.get('include') === '1', report: Boolean(from) && query.get('report') === '1' });
      for (const field of ['year', 'build']) for (const value of known(field)) state[field].add(value);
    }
    for (const field of ['category', 'component']) {
      for (const value of known(field, 'x' + field)) state.exclude[field].add(value);
      for (const value of known(field)) if (!state.exclude[field].has(value)) state[field].add(value);
    }
    if (query.has('q')) state.q = query.get('q');
    if (query.has('list') && !fixedBuild && share)
      state.list = [...new Set(share.parseList(query.get('list')).map((id) => aliasOf.get(id) || id))];
    if (query.has('bookmarks') && !fixedBuild && share) {
      state.list = share.saved.ids();
      showingMine = true;
    }
    if (query.get('notes') === '1' && share) state.notes = true;
    const group = query.get('group');
    if (group && [...$('group').options].some((option) => option.value === group)) {
      state.group = group;
      $('group').value = group;
    }
    const sort = query.get('sort'),
      dir = query.get('dir');
    if (sort && document.querySelector('[data-sort="' + CSS.escape(sort) + '"]') && (dir === 'asc' || dir === 'desc')) {
      state.sort = sort;
      state.direction = dir === 'asc' ? 1 : -1;
    }
  }
  function setRange(range) {
    Object.assign(state.range, range);
    const { from, to } = state.range;
    if (from && to && version(from, to) > 0) Object.assign(state.range, { from: to, to: from });
    // Years outside the range are dropped in updateBuildChoices; a year inside
    // it narrows the range.
  }
  // The build filter shows one of three things (the switch on top): the
  // builds, a range or the update report. buildView: the part looked at while
  // another one still applies. The fields edit a draft (rangeDraft), applied
  // with the button below them (share.rangeBlock). The builds ticked while a
  // range or the report still applies are a draft too (buildDraft), applied
  // with "Show … results".
  let buildView = null,
    rangeDraft = null,
    buildDraft = new Set();
  const buildsPending = () => buildView === 'builds' && buildMode() !== 'builds';
  // How many results the ticked builds would show without the range.
  function pendingCount() {
    const { range, build } = state;
    state.range = { ...range, ...NO_RANGE };
    state.build = buildDraft;
    const n = filtered().length;
    state.range = range;
    state.build = build;
    return n;
  }
  const showResults = (n) => (n === 1 ? 'Show 1 result' : `Show ${n.toLocaleString()} results`);
  // The buttons that say what they will show: the filter sheet's, and the one
  // of the builds not applied yet.
  function paintShow() {
    const pending = buildsPending();
    const text = showResults(pending ? pendingCount() : currentResult.length);
    $('filterDone').textContent = text;
    if (pending) for (const b of document.querySelectorAll('[data-show-builds]')) b.textContent = text;
  }
  // All builds, or those ticked, instead of the range or the report.
  function showBuilds() {
    const chosen = new Set(buildDraft);
    buildView = null;
    buildDraft.clear();
    return closeRange(chosen);
  }
  const shownRange = (r) => ({ from: r.from, to: r.to, includeFrom: r.from ? r.includeFrom : true });
  const rangeWords = (r) =>
    !r.from && !r.to ? 'all builds' : `from ${r.from ? r.from + (r.includeFrom ? '' : ' (not included)') : 'the oldest build'} to ${r.to || 'the newest build'}`;
  // The values a block starts with: those that apply, for a report the builds
  // last asked for.
  function blockStart(kind) {
    const mode = buildMode();
    if (mode === kind) return shownRange(state.range);
    if (kind === 'range') return mode === 'report' ? { from: state.range.from, to: state.range.to, includeFrom: true } : { from: '', to: '', includeFrom: true };
    const last = lastReport(),
      builds = reportBuilds();
    // The page of a build asks what the upgrade to it brings, from the build
    // installed last time or the one before it; the oldest build has none.
    if (fixedBuild) {
      const older = builds.filter((build) => version(build, fixedBuild) < 0);
      if (!older.length) return { from: fixedBuild, to: builds[0], includeFrom: false };
      return { from: older.includes(last?.from) ? last.from : older[0], to: fixedBuild, includeFrom: false };
    }
    return { from: last?.from || builds[Math.min(1, builds.length - 1)], to: last?.to || builds[0], includeFrom: false };
  }
  // Before a range or an update report applies: asks when selected entries lie
  // outside, and always when the build filter was closed with it (leaving).
  // Resolves with the entries to deselect, null: leave it.
  async function askOutside(range, report, leaving) {
    const ids = [...picked, ...foreign],
      out = share ? share.outside(ids, range) : [];
    if (!share || (!out.length && !leaving)) return out;
    const changing = report && buildMode() === 'report';
    const answer = await share.ask({
      title: !report ? 'Apply the new range?' : changing ? 'Change the update report?' : 'Open the update report?',
      lines: [...(leaving ? [`Builds ${rangeWords(range)}.`, `Before: ${rangeWords(state.range)}.`] : []), share.outsideText(ids.length, out.length)],
      cancel: leaving ? 'Discard' : 'Cancel',
      ok: !report ? 'Apply range' : changing ? 'Change report' : 'Open update report',
    });
    return answer?.ok ? out : null;
  }
  // With nothing left selected Read takes all entries again.
  function dropOutside(out) {
    for (const id of out) {
      picked.delete(id);
      foreign.delete(id);
    }
    if (!allPicked()) pickUsed = false;
    updatePicks();
  }
  async function applyRange(chosen, leaving) {
    const range = { ...chosen, includeFrom: Boolean(chosen.from && chosen.includeFrom), report: false };
    const out = await askOutside(range, false, leaving);
    if (!out) return updateBuildChoices(true);
    buildView = rangeDraft = null;
    setRange(range);
    sync();
    render();
    dropOutside(out);
  }
  // The build filter closes: builds changed but not applied ask.
  async function leaveRange(details) {
    const draft = rangeDraft,
      kind = buildView || buildMode(),
      block = details._blocks?.[kind];
    const open = draft && block?.changed() ? block.value() : null;
    const ticked = buildsPending() && buildDraft.size ? new Set(buildDraft) : null;
    buildView = rangeDraft = null;
    buildDraft.clear();
    updateBuildChoices(true);
    paintShow();
    if (ticked) return closeRange(ticked, 'Discard');
    if (!open) return;
    return kind === 'report' ? applyReport(open, true) : applyRange(open, true);
  }
  // Ends the range or the report, always after asking. builds: those to show
  // then (none: all). Resolves with whether it was ended.
  // reset: everything else is cleared as well.
  async function closeRange(builds, cancel, reset) {
    const report = buildMode() === 'report',
      n = allPicked(),
      chosen = builds instanceof Set ? [...builds] : [];
    let keep = true;
    if (share) {
      const answer = await share.ask({
        title: report ? 'Close the update report?' : 'Delete the range?',
        lines: [
          chosen.length > 1
            ? `The ${chosen.length.toLocaleString()} builds you ticked are shown.`
            : chosen.length
              ? `Build ${chosen[0]} is shown.`
              : reset
                ? 'The search and all filters are cleared as well.'
                : 'All builds are shown again.',
        ],
        keep: n ? { label: `Keep ${n.toLocaleString()} selected ${n === 1 ? 'entry' : 'entries'}`, checked: true, note: 'Your selection will be cleared.' } : null,
        cancel,
        ok: report ? 'Close report' : 'Delete range',
      });
      if (!answer?.ok) {
        updateBuildChoices(true);
        paintShow();
        return false;
      }
      keep = answer.keep;
    }
    buildView = rangeDraft = null;
    setRange(NO_RANGE);
    if (chosen.length) state.build = new Set(chosen);
    if (reset) clearState();
    sync();
    render();
    if (!keep) clearPicks($('readResults'));
    return true;
  }
  // The fields of a range or of the update report in the build filter.
  function rangeBox(kind, details) {
    const block = share.rangeBlock({
      kind,
      builds: values.build,
      get: () => (rangeDraft && (buildView || buildMode()) === kind ? rangeDraft : blockStart(kind)),
      saved: () => (buildMode() === kind ? shownRange(state.range) : null),
      change: (next) => (rangeDraft = next),
      apply(range) {
        // Its own question, if any: closing the filter asks nothing more.
        if (kind === 'range') return applyRange(range);
        rangeDraft = null;
        buildView = null;
        applyReport(range);
      },
      end: () => closeRange(),
    });
    block.el.dataset.view = kind;
    (details._blocks ||= {})[kind] = block;
    return block.el;
  }
  function modeBox() {
    const box = document.createElement('div');
    box.innerHTML = share.modeSwitch('builds');
    box.addEventListener('click', (event) => {
      const to = event.target.closest('[data-mode-of]')?.dataset.modeOf;
      if (!to) return;
      const mode = buildMode();
      if (to === (buildView || mode)) return;
      rangeDraft = null;
      buildDraft.clear();
      buildView = to === mode ? null : to;
      updateBuildChoices(true);
      paintShow();
      const choices = box.closest('.choices');
      if (!choices.closest('.filters.open')) fitDropdown(choices);
    });
    return box.firstElementChild ? box : null;
  }
  function paintModes(details) {
    const mode = buildMode(),
      view = buildView || mode;
    details.querySelectorAll('[data-mode-of]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.modeOf === view)));
    details.querySelectorAll('[data-view]').forEach((part) => (part.hidden = part.dataset.view !== view));
    // The builds: those of the range or report that applies, or all of them.
    const pending = buildsPending();
    for (const part of details.querySelectorAll('.choice-search, .choice-list')) part.hidden = view !== mode && !pending;
    details.querySelectorAll('.choice-list input').forEach((box) => (box.checked = (pending ? buildDraft : state.build).has(box.value)));
    const show = details.querySelector('.builds-show');
    if (!show) return;
    if (show.hidden === pending) {
      show.innerHTML = pending ? share.allBuilds(mode) : '';
      show.hidden = !pending;
    }
    // "All builds" unticks what applies.
    details.querySelector('button[data-view="builds"]').hidden = view !== 'builds' || pending;
  }
  // A filter list ends above the bottom bar: its list gets shorter (it
  // scrolls anyway), and if even that is not enough, the whole dropdown
  // scrolls (webconRoom, webcon-theme.js). Not in the filter sheet, which
  // scrolls itself.
  function fitDropdown(choices) {
    const list = choices.querySelector('.choice-list');
    choices.style.maxHeight = '';
    choices.style.overflowY = '';
    if (list) list.style.maxHeight = '';
    if (choices.closest('.filters.open') || !window.webconRoom) return;
    const room = webconRoom().bottom - choices.getBoundingClientRect().top;
    const over = choices.offsetHeight - room;
    if (over <= 0) return;
    if (list) list.style.maxHeight = Math.max(96, list.clientHeight - over) + 'px';
    if (choices.offsetHeight > room) {
      choices.style.maxHeight = Math.max(120, room) + 'px';
      choices.style.overflowY = 'auto';
    }
  }
  addEventListener('resize', () =>
    document.querySelectorAll('details.multi[open] > .choices').forEach(fitDropdown),
  );
  function multiSelect(field, where) {
    const details = document.createElement('details');
    details.className = 'multi';
    const summary = document.createElement('summary');
    summary.textContent = 'All';
    summary.setAttribute('aria-label', field + ' filter');
    const choices = document.createElement('div');
    choices.className = 'choices';
    const clear = document.createElement('button');
    clear.type = 'button';
    // Named after what it shows then (like the summary "Year: All"); "Clear
    // selection" is the selection of entries.
    clear.textContent = { year: 'All years', build: 'All builds', category: 'All categories', component: 'All components' }[field];
    clear.title =
      field === 'build'
        ? 'Show all builds: untick everything here'
        : excludable(field)
          ? 'Show all again: untick everything here and allow excluded entries again'
          : 'Show all again: untick everything here';
    clear.addEventListener('click', () => {
      state[field].clear();
      if (excludable(field)) state.exclude[field].clear();
      if (field === 'build') setRange(NO_RANGE);
      sync();
      render();
    });
    if (field === 'build' && share && !fixedBuild) {
      choices.append(modeBox());
      clear.dataset.view = 'builds';
    }
    choices.append(clear);
    let search = null;
    if (field !== 'year') {
      // Builds, categories and components: the list shows the entries that
      // contain what was typed.
      const plural = { build: 'builds', category: 'categories', component: 'components' }[field];
      search = document.createElement('input');
      search.type = 'search';
      search.className = 'choice-search';
      search.placeholder = 'Search ' + plural + '...';
      search.setAttribute('aria-label', 'Search available ' + plural);
      search.title =
        'Show only ' + plural + (field === 'build' ? ' containing this text' : ' whose name contains this text') +
        '. Enter ticks the entry when only one is left';
      search.addEventListener('input', () => (field === 'build' ? updateBuildChoices() : updateTextChoices()));
      search.addEventListener('keydown', (event) => {
        // Enter with one entry left: tick or untick it.
        if (event.key === 'Enter') {
          event.preventDefault();
          const left = [...list.querySelectorAll('label')].filter((label) => !label.hidden);
          const box = left.length === 1 && left[0].querySelector('input');
          if (box && !box.disabled) box.click();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          details.open = false;
          summary.focus();
        }
      });
      choices.append(search);
      if (field === 'build' && share && !fixedBuild) search.before(rangeBox('range', details), rangeBox('report', details));
    }
    const list = document.createElement('div');
    list.className = 'choice-list';
    for (const value of values[field]) {
      const label = document.createElement('label');
      label.dataset.value = value;
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.value = value;
      box.dataset.field = field;
      box.addEventListener('change', () => {
        if (field === 'build' && buildsPending()) {
          if (box.checked) buildDraft.add(value);
          else buildDraft.delete(value);
          return paintShow();
        }
        if (box.checked) state[field].add(value);
        else state[field].delete(value);
        sync();
        requestAnimationFrame(render);
      });
      // The name is cut with … when it is too long; the tooltip shows it whole.
      const text = document.createElement('span');
      text.className = 'choice-text';
      text.textContent = value || '(empty)';
      text.title = value || '(empty)';
      label.append(box, text);
      if (PINNED[field]?.includes(value)) label.classList.add('pinned');
      if (excludable(field)) {
        // Leaves the value out; its box is unticked and locked meanwhile.
        const exclude = document.createElement('button');
        exclude.type = 'button';
        exclude.className = 'choice-exclude';
        exclude.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M6.5 17.5l11-11"/></svg>';
        exclude.setAttribute('aria-label', 'Exclude ' + (value || '(empty)'));
        exclude.addEventListener('click', (event) => {
          event.preventDefault();
          event.stopPropagation();
          const excluded = state.exclude[field];
          if (excluded.has(box.value)) excluded.delete(box.value);
          else {
            excluded.add(box.value);
            state[field].delete(box.value);
          }
          sync();
          requestAnimationFrame(render);
        });
        label.append(exclude);
      }
      list.append(label);
    }
    choices.append(list);
    if (field === 'build' && share && !fixedBuild) {
      const show = document.createElement('div');
      show.className = 'builds-show';
      show.hidden = true;
      show.addEventListener('click', (event) => event.target.closest('[data-show-builds]') && showBuilds());
      choices.append(show);
    }
    details.append(summary, choices);
    $(where).append(details);
    // In the filter sheet a list rolls down from its field and up again; the
    // fields below move along smoothly (its height is animated).
    summary.addEventListener('click', (event) => {
      if (!details.closest('.filters.open')) return;
      event.preventDefault();
      if (details.open && details._rolling !== 'shut') rollShut(details);
      else {
        document.querySelectorAll('.filters.open details.multi[open]').forEach((d) => d !== details && rollShut(d));
        rollOpen(details);
      }
    });
    details.addEventListener('toggle', () => {
      if (!details.open) {
        if (field === 'build' && share && !fixedBuild) leaveRange(details);
        return;
      }
      if (!details.closest('.filters.open'))
        document.querySelectorAll('details.multi').forEach((d) => {
          if (d !== details) d.open = false;
        });
      choices.style.left = '0';
      choices.style.top = 'calc(100% + 3px)';
      const longest = Math.max(0, ...values[field].map((v) => v.length));
      const desired = Math.min(
        560,
        Math.max(field === 'build' ? 330 : 280, longest * 7.8 + 52 + (excludable(field) ? 30 : 0), details.clientWidth),
      );
      choices.style.width = Math.max(160, Math.min(desired, window.innerWidth - 24)) + 'px';
      const bounds = choices.getBoundingClientRect();
      if (bounds.right > window.innerWidth - 12)
        choices.style.left = Math.min(0, window.innerWidth - 12 - bounds.right) + 'px';
      fitDropdown(choices);
      if (search) {
        search.value = '';
        if (field === 'build') updateBuildChoices();
        else updateTextChoices();
        // Touch screens: no focus, it would pop up the keyboard over the list.
        if (!matchMedia('(pointer: coarse)').matches) search.focus();
      }
      requestAnimationFrame(() => {
        const selected = [...list.querySelectorAll('input:checked')].find(
          (input) => !input.closest('label').hidden,
        );
        if (selected) {
          const label = selected.closest('label');
          list.scrollTop = Math.max(
            0,
            label.offsetTop - list.offsetTop - (list.clientHeight - label.offsetHeight) / 2,
          );
        } else list.scrollTop = 0;
      });
    });
    widgets[field].push(details);
  }
  const rollEase = 'cubic-bezier(.2,.8,.3,1)';
  function rollOpen(details) {
    const choices = details.querySelector('.choices');
    choices.getAnimations().forEach((a) => a.cancel());
    details.open = true;
    details._rolling = 'open';
    const h = choices.offsetHeight;
    choices.style.overflow = 'hidden';
    choices
      .animate([{ height: '0px', paddingTop: '0px', paddingBottom: '0px' }, { height: h + 'px' }], { duration: 280, easing: rollEase })
      .finished.then(() => {
        if (details._rolling === 'open') { choices.style.overflow = ''; details._rolling = null; }
      }, () => {});
  }
  function rollShut(details) {
    if (!details.open || details._rolling === 'shut') return;
    const choices = details.querySelector('.choices');
    choices.getAnimations().forEach((a) => a.cancel());
    details._rolling = 'shut';
    const h = choices.offsetHeight;
    choices.style.overflow = 'hidden';
    choices
      .animate([{ height: h + 'px' }, { height: '0px', paddingTop: '0px', paddingBottom: '0px', borderBottomWidth: '0px' }],
        { duration: 240, easing: rollEase, fill: 'forwards' })
      .finished.then(() => {
        if (details._rolling !== 'shut') return;
        details.open = false;
        details._rolling = null;
        choices.style.overflow = '';
        choices.getAnimations().forEach((a) => a.cancel());
      }, () => {});
  }
  document.addEventListener('pointerdown', (event) => {
    // In the filter sheet (phones) the lists open in place; closing one there
    // would move the sheet's buttons under the finger.
    if (event.target.closest('.filters.open')) return;
    document.querySelectorAll('details.multi[open]').forEach((d) => {
      if (!d.contains(event.target)) d.open = false;
    });
  });
  // anew: the fields of the range show what applies, not what was typed.
  function updateBuildChoices(anew) {
    // With a range, only years that have a build in it can be picked.
    const rangeYears = new Set(values.build.filter(inRange).map((build) => build.split('.')[0]));
    if (rangeActive()) {
      for (const year of [...state.year]) if (!rangeYears.has(year)) state.year.delete(year);
    }
    for (const details of widgets.year)
      details.querySelectorAll('.choice-list label').forEach((label) => {
        label.hidden = rangeActive() && !rangeYears.has(label.dataset.value);
      });
    const allowed = new Set(
      values.build.filter((build) => !state.year.size || state.year.has(build.split('.')[0])),
    );
    for (const build of [...state.build]) if (!allowed.has(build) || !inRange(build)) state.build.delete(build);
    for (const details of widgets.build) {
      const search = details.querySelector('.choice-search');
      const query = search ? search.value.trim().toLowerCase() : '';
      details.querySelectorAll('.choice-list label').forEach((label) => {
        label.hidden =
          !allowed.has(label.dataset.value) ||
          (!buildsPending() && !inRange(label.dataset.value)) ||
          !label.dataset.value.toLowerCase().includes(query);
      });
      if (share) paintModes(details);
      for (const block of Object.values(details._blocks || {})) block.paint(anew === true);
    }
  }
  // Category and component lists: entries containing the search text, plus
  // every ticked or excluded one, so the active choices stay in view.
  function updateTextChoices() {
    for (const field of Object.keys(state.exclude))
      for (const details of widgets[field]) {
        const search = details.querySelector('.choice-search');
        const query = search ? search.value.trim().toLowerCase() : '';
        details.querySelectorAll('.choice-list label').forEach((label) => {
          const value = label.dataset.value;
          label.hidden =
            Boolean(query) &&
            !(value || '(empty)').toLowerCase().includes(query) &&
            !state[field].has(value) &&
            !state.exclude[field].has(value);
        });
      }
  }
  function sync(mode) {
    updateBuildChoices();
    updateTextChoices();
    for (const field of ['year', 'build', 'category', 'component'])
      for (const details of widgets[field]) {
        const selected = state[field],
          summary = details.querySelector('summary');
        const excluded = excludable(field) ? [...state.exclude[field]].sort(cmp) : [];
        const not = excluded.map((value) => value || '(empty)').join(', ');
        summary.textContent =
          labels[field] +
          ': ' +
          (selected.size
            ? [...selected].sort(field === 'build' ? (a, b) => version(b, a) : cmp).join(', ') +
              (not ? ' · not: ' + not : '')
            : field === 'build' && rangeActive()
              ? rangeText()
              : not
                ? 'All except ' + not
                : 'All');
        summary.title = summary.textContent + '\n' + help[field];
        // In the narrow filter of the bar a range is named, not spelled out:
        // its builds are in the chip below and in the tooltip.
        const named = field === 'build' && share && rangeActive() && !selected.size;
        details.classList.toggle('named', named);
        if (named) {
          const part = (name, text) => Object.assign(document.createElement('span'), { className: name, textContent: text });
          summary.replaceChildren(labels[field] + ':\u00a0', part('in-sheet', rangeText()), part('in-bar', share.MODES[buildMode()].label));
        }
        details.querySelectorAll('.choice-list input[type=checkbox]').forEach((box) => {
          const out = excludable(field) && state.exclude[field].has(box.value);
          box.checked = selected.has(box.value);
          box.disabled = out;
          const label = box.closest('label');
          label.classList.toggle('excluded', out);
          const button = label.querySelector('.choice-exclude');
          if (button) {
            button.setAttribute('aria-pressed', String(out));
            button.setAttribute('aria-label', (out ? 'Include ' : 'Exclude ') + (box.value || '(empty)') + (out ? ' again' : ''));
            button.title = out ? 'Excluded: click to allow again' : 'Exclude';
          }
        });
      }
    if ($('qTop').value !== state.q) $('qTop').value = state.q;
    writeQuery(mode);
    renderChips();
    updateSaved();
    document.querySelectorAll('[data-sort]').forEach((button) => {
      const key = button.dataset.sort;
      const arrow =
        state.sort === key ? (state.direction === 1 ? '↑' : state.direction === -1 ? '↓' : '↕') : '↕';
      button.textContent = button.textContent.replace(/ [↑↓↕]$/, '') + ' ' + arrow;
      const name = button.textContent.replace(/ [↑↓↕]$/, '');
      button.title =
        state.sort !== key || !state.direction
          ? 'Sort by ' + name + ', ascending'
          : state.direction === 1
            ? 'Sorted by ' + name + ', ascending. Click for descending'
            : 'Sorted by ' + name + ', descending. Click for the default order';
    });
  }
  // Active filters as removable chips below the bar, and their number on the
  // Filters button (phones).
  // Open the filters (the sheet on phones) at the setting a chip stands for.
  function showFilter(target) {
    const sheet = $('filterSheet');
    if (target === 'report') return $('reportOpen').click();
    if (getComputedStyle($('filterToggle')).display !== 'none' && !sheet.classList.contains('open'))
      $('filterToggle').click();
    if (target === 'search') return $('qTop').focus();
    if (target === 'list' || target === 'notes') {
      if (!mineWidget || (target === 'list' && !isMyList())) return;
      mineWidget.open = true;
      mineWidget.scrollIntoView({ block: 'nearest' });
      setTimeout(() => mineWidget.querySelector('summary').focus(), 50);
      return;
    }
    if (target === 'group') return $('group').focus();
    const details = widgets[target === 'range' ? 'build' : target][0];
    if (!details) return;
    details.open = true;
    details.scrollIntoView({ block: 'nearest' });
    // After the dropdown's own toggle handling, which focuses its search field.
    setTimeout(() => {
      const from = target === 'range' && details.querySelector('[data-view]:not([hidden]) input[data-range=from]');
      (from || details.querySelector('summary')).focus();
    }, 50);
  }
  function renderChips() {
    const groups = [];
    let count = 0;
    // The chip text opens the matching filter, only × removes it.
    const chip = (text, label, remove, target) => {
      const box = document.createElement('span');
      box.className = 'chip';
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'chip-text';
      open.textContent = text;
      open.setAttribute('aria-label', 'Change ' + label + ' filter ' + text);
      open.title = 'Change this filter';
      open.addEventListener('click', () => showFilter(target));
      const x = document.createElement('button');
      x.type = 'button';
      x.className = 'chip-x';
      x.innerHTML =
        '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
      x.setAttribute('aria-label', 'Remove ' + label + ' filter ' + text);
      x.title = 'Remove this filter';
      x.addEventListener('click', () => {
        if (remove() === false) return;
        sync();
        render();
      });
      box.append(open, x);
      return box;
    };
    const group = (label, buttons, icon = '') => {
      const box = document.createElement('span');
      box.className = 'chip-group';
      const name = document.createElement('span');
      name.className = 'chip-label';
      name.innerHTML = icon;
      name.append(label);
      box.append(name, ...buttons);
      groups.push(box);
    };
    if (state.q.trim())
      group('Search', [chip('“' + state.q.trim() + '”', 'search', () => (state.q = ''), 'search')]);
    if (state.list) {
      count++;
      const n = state.list.length;
      group(isMyList() ? 'Bookmarks' : 'Shared list', [
        chip(n === 1 ? '1 entry' : n.toLocaleString() + ' entries', 'list', () => {
          state.list = null;
          showingMine = false;
        }, 'list'),
      ]);
    }
    if (state.notes) {
      count++;
      group('Notes', [chip('With my notes', 'notes', () => (state.notes = false), 'notes')]);
    }
    if (rangeActive()) {
      count++;
      const builds = values.build.filter(inRange).length;
      const mode = buildMode();
      const text = rangeText() + ' (' + builds + (builds === 1 ? ' build)' : ' builds)');
      // × asks first (closeRange).
      const remove = () => {
        closeRange();
        return false;
      };
      group(share ? share.MODES[mode].label : 'Range', [chip(text, mode === 'report' ? 'report' : 'range', remove, mode)], share ? share.modeIcon(mode) : '');
    }
    for (const field of ['year', 'build', 'category', 'component']) {
      const selected = [...state[field]].sort(field === 'build' ? (a, b) => version(b, a) : cmp);
      const excluded = excludable(field) ? [...state.exclude[field]].sort(cmp) : [];
      if (!selected.length && !excluded.length) continue;
      count += selected.length + excluded.length;
      group(labels[field], [
        ...selected.map((value) =>
          chip(
            value || '(empty)',
            labels[field],
            () => {
              state[field].delete(value);
            },
            field,
          ),
        ),
        ...excluded.map((value) => {
          const box = chip(
            'not ' + (value || '(empty)'),
            labels[field],
            () => state.exclude[field].delete(value),
            field,
          );
          box.classList.add('chip-excluded');
          return box;
        }),
      ]);
    }
    if (state.group) {
      count++;
      group('Group by', [
        chip(
          labels[state.group] || state.group,
          'grouping',
          () => {
            state.group = '';
            $('group').value = '';
          },
          'group',
        ),
      ]);
    }
    $('chips').replaceChildren(...groups);
    $('chips').hidden = !groups.length;
    fadeChips();
    $('filterCount').textContent = count;
    $('filterCount').hidden = !count;
    // Reset only stands out (and works) when there is something to reset.
    const active = Boolean(count || state.q.trim() || (state.sort !== 'default' && state.direction));
    $('reset').classList.toggle('primary', active);
    if (active) $('reset').title = 'Clear the search, all filters, the range, the grouping and the sort';
    setOff($('reset'), !active && 'Nothing to reset');
  }
  // Phones: the active filters on one line that scrolls sideways; a fade at
  // the right edge shows that more follow (CSS .overflowing, .at-end).
  function fadeChips() {
    const chips = $('chips');
    requestAnimationFrame(() => {
      chips.classList.toggle('overflowing', chips.scrollWidth > chips.clientWidth + 1);
      chips.classList.toggle('at-end', chips.scrollLeft + chips.clientWidth >= chips.scrollWidth - 2);
    });
  }
  $('chips').addEventListener('scroll', fadeChips, { passive: true });
  addEventListener('resize', fadeChips);
  function wildcard(q, text) {
    if (!q) return true;
    const pattern = q
      .toLowerCase()
      .split('%')
      .map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('.*');
    try {
      return new RegExp(pattern, 'i').test(text);
    } catch {
      return text.toLowerCase().includes(q.toLowerCase());
    }
  }
  function filtered() {
    const listIds = state.list ? new Set(state.list) : null;
    // The visitor's notes: searched too, and the filter "with my notes".
    const noted = share ? share.notes.all() : {};
    return data.filter(
      (x) =>
        ['year', 'build', 'category', 'component'].every(
          (f) => !state[f].size || state[f].has(String(x[f])),
        ) &&
        !state.exclude.category.has(String(x.category)) &&
        !state.exclude.component.has(String(x.component)) &&
        inRange(x.build) &&
        (!listIds || listIds.has(x.entryId)) &&
        (!state.notes || Boolean(noted[x.entryId])) &&
        wildcard(
          state.q,
          [x.entryId, ...(x.aliases || []), x.title, x.text, x.category, x.component, x.build, noted[x.entryId]?.text || ''].join(' '),
        ),
    );
  }
  function sorted(rows) {
    return rows.sort((a, b) => {
      // The newest build first; an update report reads like the upgrade
      // itself: oldest build first.
      if (state.sort === 'default' || state.direction === 0)
        return (
          (buildMode() === 'report' ? version(a.build, b.build) : version(b.build, a.build)) ||
          Number(a.categoryOrder ?? 999) - Number(b.categoryOrder ?? 999) ||
          Number(a.ordinal ?? 0) - Number(b.ordinal ?? 0)
        );
      const key = state.sort,
        dir = state.direction;
      let result;
      if (['year', 'images', 'pages'].includes(key))
        result =
          (Number(key === 'pages' ? a.pages[0] : a[key]) || 0) -
          (Number(key === 'pages' ? b.pages[0] : b[key]) || 0);
      else if (key === 'build') result = version(a.build, b.build);
      else if (key === 'released') {
        // Builds without a date at the end, in both directions.
        if (!a.releasedKey !== !b.releasedKey) return a.releasedKey ? -1 : 1;
        result = cmp(a.releasedKey, b.releasedKey);
      }
      else result = cmp(a[key], b[key]);
      return dir * result || version(b.build, a.build);
    });
  }
  // Years whose texts are in data (row.text): copying can then go on at once.
  const textsReady = new Set();
  async function loadTexts(only) {
    const years = only || (fixedBuild ? [fixedBuild.split('.')[0]] : state.year.size ? [...state.year] : values.year);
    const missing = years.filter((year) => !loadedYears.has(year));
    await Promise.all(
      missing.map(async (year) => {
        const promise = fetch(textBase + 'text-' + encodeURIComponent(year) + '.json')
          .then((response) => {
            if (!response.ok) throw new Error('HTTP ' + response.status + ' for ' + year);
            return response.json();
          })
          .catch((error) => {
            loadedYears.delete(year);
            throw error;
          });
        loadedYears.set(year, promise);
        await promise;
      }),
    );
    const texts = await Promise.all(years.map((year) => loadedYears.get(year)));
    const byYear = new Map(years.map((year, i) => [year, texts[i]]));
    for (const row of data) {
      const chunk = byYear.get(String(row.year));
      if (chunk) row.text = chunk[row.id] ?? '';
    }
    for (const year of years) textsReady.add(String(year));
  }
  // The scroll position survives a reload (Safari reloads tabs it dropped
  // from memory): the topmost visible entry, by its ID, per address.
  let scrollTarget = null;
  const scrollKey = () => 'webconScrollAt:' + location.pathname + location.search;
  function rememberScroll() {
    let timer = 0;
    addEventListener(
      'scroll',
      () => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          const top = (window.webconRoom ? webconRoom().top : 0) + 4;
          const ids = new Map(currentResult.map((x) => [x.id, x.entryId]));
          let at = '';
          if (window.scrollY > 40)
            for (const link of $('rows').querySelectorAll('a[data-id]')) {
              if (link.getBoundingClientRect().bottom > top) {
                at = ids.get(link.dataset.id) || '';
                break;
              }
            }
          try {
            if (at) sessionStorage.setItem(scrollKey(), at);
            else sessionStorage.removeItem(scrollKey());
          } catch (e) {}
        }, 200);
      },
      { passive: true },
    );
  }
  async function render() {
    const generation = ++searchGeneration;
    // An entry ID needs no texts: the catalog has the IDs.
    if (state.q.trim() && !/^WCE-\d*-?\d*$/i.test(state.q.trim())) {
      $('count').textContent = 'Loading full-text data…';
      try {
        await loadTexts();
      } catch (error) {
        if (generation === searchGeneration) {
          $('count').textContent = 'Unable to load full-text data: ' + error.message;
          $('rows').replaceChildren();
        }
        return;
      }
    }
    if (generation === searchGeneration) renderNow();
  }
  // No results: why, and the way out.
  function emptyNote(n) {
    const note = $('emptyNote');
    note.replaceChildren();
    note.hidden = n > 0;
    if (n) return;
    const q = state.q.trim(),
      bookmarks = share ? share.saved.ids() : [],
      noted = share ? Object.keys(share.notes.all()) : [];
    const text = document.createElement('p');
    if (state.list && isMyList() && !bookmarks.length)
      text.textContent = 'No bookmarks yet. Bookmark an entry with the icon next to its title, or with Bookmark on its page.';
    else if (state.list && !state.list.length) text.textContent = 'This list has no entries.';
    else if (state.notes && !noted.length) text.textContent = 'No notes yet. Add one with Note on the page of an entry.';
    else if (/^WCE-\d{2}-\d{4,}$/i.test(q) && !data.some((x) => x.entryId === q.toUpperCase() || aliasOf.has(q.toUpperCase())))
      text.textContent = 'There is no entry with the ID ' + q.toUpperCase() + '.';
    else {
      const filters = Number($('filterCount').textContent) > 0;
      text.textContent = q
        ? 'No entries match “' + q + '”' + (filters ? ' with these filters.' : '.')
        : 'No entries match these filters.';
    }
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Show all entries';
    button.title = 'Clear the search and all filters';
    button.addEventListener('click', () => $('reset').click());
    note.append(text, button);
  }
  // The PDF pages, each a link into the build's changelog PDF on that page
  // (nav-builds.json). Cards show the entry ID first on this line, then
  // "PDF page: 5"; the table only the pages (the ID follows the title there).
  function pdfCell(td, x) {
    if (x.entryId) {
      const id = document.createElement('span');
      id.className = 'card-id';
      id.textContent = x.entryId;
      id.title = 'Entry ID: it never changes';
      td.append(id);
    }
    if (!x.pages.length) return;
    const label = document.createElement('span');
    label.className = 'pdf-label';
    label.textContent = x.pages.length === 1 ? 'PDF page: ' : 'PDF pages: ';
    td.append(label);
    const pdf = pdfOf.get(x.build);
    x.pages.forEach((page, i) => {
      if (i) td.append(', ');
      if (!pdf) return td.append(String(page));
      const link = document.createElement('a');
      link.href = pdf + '#page=' + page;
      link.target = '_blank';
      link.rel = 'noopener';
      link.textContent = page;
      link.title = 'Open the changelog PDF of ' + x.build + ' on page ' + page;
      td.append(link);
    });
  }
  // "Also in 2026.2, 2025.2": the release lines, short. A click shows the
  // builds behind them in full, each linking its entry page (alsoIn,
  // Render-WebconSite.py).
  function alsoTag(x) {
    const rows = (x.alsoIn || []).map((id) => {
      const [build, key] = id.split('|');
      // <build>/entries/<key>/content.html, three levels above this entry's page.
      const page = new URL(x.html, location.href);
      return { build, href: new URL('../../../' + build + '/entries/' + key + '/content.html', page).pathname };
    });
    if (!rows.length || !share?.menu) {
      const tag = document.createElement('span');
      tag.className = 'also-in';
      tag.textContent = 'Also in ' + x.also.join(', ');
      tag.title = 'The same entry is also listed in ' + x.also.join(', ') + '. The entry page links them.';
      return tag;
    }
    const tag = document.createElement('button');
    tag.type = 'button';
    tag.className = 'also-in';
    tag.textContent = 'Also in ' + x.also.join(', ');
    tag.title = 'The same entry is also listed in ' + rows.map((r) => r.build).join(', ');
    tag.setAttribute('aria-haspopup', 'menu');
    tag.setAttribute('aria-expanded', 'false');
    tag.addEventListener('click', (event) => {
      event.preventDefault();
      share.menu(tag, () => {
        const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
        return (
          `<div class="share-head">Same entry in ${rows.length === 1 ? '1 other build' : rows.length + ' other builds'}</div>` +
          rows
            .map((r) => {
              const date = buildDates.get(r.build);
              return `<a role="menuitem" href="${esc(r.href)}"><b>${esc(r.build)}</b>${date ? `<span>Released ${esc(date)}</span>` : ''}</a>`;
            })
            .join('')
        );
      });
    });
    return tag;
  }
  function renderNow() {
    const token = ++renderToken,
      result = sorted(filtered()),
      total = data.length;
    currentResult = result;
    updatePicks();
    renderReport(result);
    const builds = new Set(result.map((x) => x.build)).size;
    $('count').textContent =
      `${result.length.toLocaleString()} visible ${result.length === 1 ? 'entry' : 'entries'} of ${total.toLocaleString()} total across ${builds} ${builds === 1 ? 'build' : 'builds'}`;
    // The filter sheet's main button says what closing it will show.
    paintShow();
    $('prev').hidden = true;
    $('next').hidden = true;
    const tbody = $('rows');
    if (liveCards) liveCards.disconnect();
    tbody.replaceChildren();
    if (nextBatch) {
      nextBatch.disconnect();
      nextBatch = null;
    }
    let cursor = 0,
      previous = null;
    // Back from reading the results (#hit=<entry page>): the first batch goes
    // at least down to that entry, which is then scrolled to and marked.
    const back = location.hash.startsWith('#hit=') ? decodeURIComponent(location.hash.slice(5)) : '';
    const backAt = back
      ? result.findIndex((x) => new URL(x.html, location.href).pathname === back)
      : scrollTarget
        ? result.findIndex((x) => x.entryId === scrollTarget)
        : -1;
    const restoring = !back && backAt >= 0;
    scrollTarget = null;
    function appendBatch() {
      if (token !== renderToken) return;
      const fragment = document.createDocumentFragment(),
        end = Math.min(cursor + Math.max(100, backAt + 20 - cursor), result.length);
      for (; cursor < end; cursor++) {
        const x = result[cursor],
          group = state.group ? String(x[state.group]) : null;
        if (group !== null && group !== previous) {
          const row = document.createElement('tr');
          row.className = 'group';
          const cell = document.createElement('td');
          cell.colSpan = 8;
          cell.textContent = group;
          row.append(cell);
          fragment.append(row);
          previous = group;
        }
        const tr = document.createElement('tr');
        if (liveCards) liveCards.observe(tr);
        for (const value of [x.year, x.build, x.released || '-', x.category, x.component, null, undefined, x.images]) {
          const td = document.createElement('td');
          if (value === null) {
            const link = document.createElement('a');
            // A range goes along to the entry page: its navigation stays inside it.
            // Reading the results (?read=1, webcon-share.js) only starts when the
            // link is followed from a narrowed list or a selection (follow).
            link.href = entryHref(x);
            link.dataset.id = x.id;
            link.textContent = x.title;
            // The box picks the entry for Copy and Read.
            const cell = document.createElement('div');
            cell.className = 'entry-cell';
            const pick = document.createElement('input');
            pick.type = 'checkbox';
            pick.className = 'pick';
            // Not filled in again by the browser's form memory: the picked
            // entries decide (restorePicks).
            pick.autocomplete = 'off';
            pick.value = x.id;
            pick.checked = picked.has(x.id);
            pick.setAttribute('aria-label', 'Select this entry');
            pick.title = 'Select this entry, to read, bookmark, copy or share it with the others selected';
            const text = document.createElement('span');
            text.append(link);
            cell.append(pick, text);
            // The entry ID, and the bookmark that saves the entry (this browser only).
            if (x.entryId) {
              const id = document.createElement('span');
              id.className = 'entry-id';
              id.textContent = x.entryId;
              id.title = 'Entry ID: it never changes';
              text.append(' ', id);
              if (share) cell.append(noteMark(x), saveToggle(x.entryId));
            }
            td.append(cell);
            // The same text in builds of other release lines (Render-WebconSite.py).
            if (x.also) text.append(' ', alsoTag(x));
          } else if (value === undefined) pdfCell(td, x);
          else td.textContent = value;
          tr.append(td);
        }
        fragment.append(tr);
      }
      tbody.append(fragment);
      if (cursor < result.length) {
        const sentinel = document.createElement('tr');
        sentinel.className = 'load-sentinel';
        const cell = document.createElement('td');
        cell.colSpan = 8;
        cell.textContent = 'Loading more entries…';
        sentinel.append(cell);
        tbody.append(sentinel);
        nextBatch = new IntersectionObserver(
          (entries) => {
            if (token !== renderToken) return;
            if (entries.some((e) => e.isIntersecting)) {
              nextBatch.disconnect();
              nextBatch = null;
              sentinel.remove();
              requestAnimationFrame(appendBatch);
            }
          },
          { rootMargin: '450px' },
        );
        nextBatch.observe(sentinel);
      }
    }
    appendBatch();
    emptyNote(result.length);
    if (restoring) {
      const row = $('rows').querySelector('a[data-id="' + CSS.escape(result[backAt].id) + '"]')?.closest('tr');
      if (row)
        requestAnimationFrame(() => {
          const top = window.webconRoom ? webconRoom().top : 0;
          window.scrollTo(0, row.getBoundingClientRect().top + window.scrollY - top - 8);
        });
    }
    if (back) {
      history.replaceState(history.state, '', location.pathname + location.search);
      const row = backAt >= 0 && $('rows').querySelector('a[data-id="' + CSS.escape(result[backAt].id) + '"]')?.closest('tr');
      if (row)
        requestAnimationFrame(() => {
          row.scrollIntoView({ block: 'center' });
          row.classList.add('hit-return');
        });
    }
  }
  $('qTop').addEventListener('input', (event) => {
    state.q = event.target.value;
    sync();
    render();
  });
  $('group').addEventListener('change', (event) => {
    state.group = event.target.value;
    sync();
    render();
  });
  // Phones: the filters open as a sheet from the bottom.
  function initializeFilterSheet() {
    const bar = $('filterBar'),
      sheet = $('filterSheet'),
      toggle = $('filterToggle');
    // The sheet rolls up from the bottom edge and back down (not with reduced
    // motion).
    const open = (on) => {
      toggle.setAttribute('aria-expanded', String(on));
      if (on) {
        sheet.classList.remove('closing');
        sheet.classList.add('open');
        bar.classList.add('sheet-open');
        return;
      }
      if (!sheet.classList.contains('open') || sheet.classList.contains('closing')) return;
      const done = () => {
        if (!sheet.classList.contains('closing')) return;
        sheet.classList.remove('open', 'closing');
        bar.classList.remove('sheet-open');
        document.querySelectorAll('details.multi[open]').forEach((d) => (d.open = false));
      };
      if (sheet.dataset.swiped || matchMedia('(prefers-reduced-motion: reduce)').matches || getComputedStyle(sheet).display === 'none') {
        sheet.classList.add('closing');
        return done();
      }
      sheet.classList.add('closing');
      sheet.addEventListener('animationend', done, { once: true });
    };
    toggle.addEventListener('click', () => open(!sheet.classList.contains('open') || sheet.classList.contains('closing')));
    for (const id of ['filterDone', 'filterClose'])
      $(id).addEventListener('click', async () => {
        // Builds not applied yet: this button shows them, after asking.
        if (id === 'filterDone' && buildsPending() && !(await showBuilds())) return;
        open(false);
        toggle.focus();
      });
    document.addEventListener('keydown', (event) => {
      if (
        event.key === 'Escape' &&
        sheet.classList.contains('open') &&
        !sheet.querySelector('details[open]')
      ) {
        open(false);
        toggle.focus();
      }
    });
    document.addEventListener('pointerdown', (event) => {
      if (sheet.classList.contains('open') && !sheet.contains(event.target) && !toggle.contains(event.target))
        open(false);
    });
    // Height of the sticky bar: table headings and jump targets stay below it.
    const set = () => document.documentElement.style.setProperty('--filterbar-h', bar.offsetHeight + 'px');
    set();
    if ('ResizeObserver' in window) new ResizeObserver(set).observe(bar, { box: 'border-box' });
  }
  initializeFilterSheet();
  // The note on what the site is: hidden for good with its close button.
  (function initializeIntro() {
    const intro = $('intro');
    if (!intro) return;
    $('introClose').addEventListener('click', () => {
      try {
        localStorage.setItem('webconChangelogIntro', 'hidden');
      } catch (e) {}
      intro.style.height = intro.offsetHeight + 'px';
      intro.offsetHeight;
      intro.classList.add('closing');
      const done = () => document.documentElement.classList.add('intro-hidden');
      if (matchMedia('(prefers-reduced-motion: reduce)').matches) return done();
      intro.addEventListener('transitionend', (e) => e.propertyName === 'height' && done());
      setTimeout(done, 400);
    });
  })();
  // ------------------------------------------------------------------------
  // Picking results, and Read, Copy and Share in the bottom bar
  // (webcon-share.js). Without picks they take every result, in its order.
  // ------------------------------------------------------------------------
  let currentResult = [];
  const picked = new Set();
  const share = window.WebconShare;
  // The selection is one per tab (sessionStorage), shared by every overview
  // and the entry pages (Select there, webcon-share.js): kept until the tab
  // is closed. Entries this page does not list (a build page) stay selected.
  const PICKED_KEY = 'webconPicked';
  let picksRestored = false;
  // Set once entries were selected on this page: from then on an empty
  // selection means nothing to read, not all results. A page loaded without a
  // selection starts afresh.
  let pickUsed = false;
  // Read: "Read all" until the selection was used, then the selected entries.
  const readLabel = () => (allPicked() === 1 ? 'Read selected entry' : allPicked() || pickUsed ? 'Read selected entries' : 'Read all');
  const readBlocked = () => !allPicked() && pickUsed;
  // Why Read (and the other actions) cannot do anything now.
  const readOff = () => (readBlocked() ? 'Select entries to read them' : chosen().length ? '' : 'No results');
  const foreign = new Set();
  function storePicks() {
    // Not before restorePicks has read what was kept.
    if (!picksRestored) return;
    try {
      if (picked.size || foreign.size) sessionStorage.setItem(PICKED_KEY, JSON.stringify({ ids: [...picked, ...foreign] }));
      else sessionStorage.removeItem(PICKED_KEY);
    } catch (e) {}
  }
  function restorePicks() {
    picksRestored = true;
    picked.clear();
    foreign.clear();
    try {
      const kept = JSON.parse(sessionStorage.getItem(PICKED_KEY));
      if (!kept || !Array.isArray(kept.ids)) return;
      const known = new Set(data.map((x) => x.id));
      for (const id of kept.ids) (known.has(id) ? picked : foreign).add(id);
    } catch (e) {}
  }
  // A page the browser kept in memory comes back as it was: the selection
  // may have changed on the entry pages meanwhile.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && picksRestored) {
      pickUsed = false;
      restorePicks();
      updatePicks();
    }
    document.querySelectorAll('#rows .pick').forEach((box) => (box.checked = picked.has(box.value)));
  });
  // The page's address on the published site: copied and shared links stay
  // valid (a preview is removed by the next deploy).
  const canonical = document.querySelector('link[rel=canonical]')?.href || location.href.split(/[?#]/)[0];
  function entryHref(x, reading = false) {
    const url = new URL(x.html.replace(/(^|\/)index\.html$/, '$1'), location.href);
    url.search = rangeActive() ? location.search : passedRange ? '?' + passedRange : '';
    if (reading) url.searchParams.set('read', '1');
    return url.pathname + url.search;
  }
  // A narrowed list (a search, a filter, a range, an update report, a list,
  // the notes or another order) is there to be read: its entries open in Read.
  // Out of all builds an entry opens in its build.
  const narrowed = () =>
    Boolean(
      state.q.trim() ||
        rangeActive() ||
        ['year', 'build', 'category', 'component'].some((field) => state[field].size) ||
        Object.values(state.exclude).some((excluded) => excluded.size) ||
        state.list ||
        showingMine ||
        state.notes ||
        state.sort !== 'default',
    );
  // An entry link followed: read through the selection (the entry is in it)
  // or the narrowed results; otherwise the entry page pages through its build.
  // An entry page widened the range of the list it was reading: read on
  // from that entry when it is still in the new results.
  function resumeReading() {
    let path = null;
    try {
      path = sessionStorage.getItem('webconResume');
      sessionStorage.removeItem('webconResume');
    } catch (e) {}
    if (!path) return false;
    const row = currentResult.find((x) => new URL(x.html, location.href).pathname === path);
    if (!row || !saveReading(currentResult)) return false;
    const url = new URL(row.html, location.href);
    for (const key of ['from', 'to', 'include', 'report']) {
      const v = new URLSearchParams(location.search).get(key);
      if (v) url.searchParams.set(key, v);
    }
    url.searchParams.set('read', '1');
    location.replace(url.pathname + url.search);
    return true;
  }
  function startReading(link) {
    const mine = picked.has(link.dataset.id);
    // With a selection Read means the selection: another entry just opens.
    if (!mine && (allPicked() || !narrowed())) return share.pauseHits(false);
    saveReading(mine ? pickedRows() : currentResult, mine);
    const url = new URL(link.href, location.href);
    url.searchParams.set('read', '1');
    link.href = url.pathname + url.search;
  }
  const pickedRows = () => sorted(data.filter((x) => picked.has(x.id)));
  // Picked entries the current filters hide: they stay picked, and Read, Copy
  // and Bookmark still take them, so their number is shown with the picks.
  const allPicked = () => picked.size + foreign.size;
  const hiddenPicks = () => picked.size + foreign.size - currentResult.filter((x) => picked.has(x.id)).length;
  const hiddenText = () => {
    const n = hiddenPicks();
    return n ? n.toLocaleString() + ' hidden by filters' : '';
  };
  // What Read and Copy take: the picked entries, otherwise all results.
  const chosen = () => (picked.size ? pickedRows() : currentResult);
  // Clears the selection (one tap, also a partial one), with a way back.
  function clearPicks(anchor) {
    const before = [...picked],
      beforeForeign = [...foreign],
      n = allPicked();
    const paint = () => document.querySelectorAll('#rows .pick').forEach((box) => (box.checked = picked.has(box.value)));
    picked.clear();
    foreign.clear();
    paint();
    updatePicks();
    if (!n) return;
    share.toast(n.toLocaleString() + (n === 1 ? ' entry' : ' entries') + ' deselected', anchor, false, {
      label: 'Undo',
      run() {
        for (const id of before) picked.add(id);
        for (const id of beforeForeign) foreign.add(id);
        paint();
        updatePicks();
      },
    });
  }
  function updatePicks() {
    if (allPicked()) pickUsed = true;
    storePicks();
    // The way back to this list from the entry and info pages (webconListBack).
    try {
      sessionStorage.setItem('webconList', location.href.split('#')[0]);
      // Another list: the entry pages read in its usual order again.
      const at = new URL(location.href);
      at.searchParams.delete('view');
      const order = JSON.parse(sessionStorage.getItem('webconOrder'));
      if (order && !order.list.endsWith(' ' + at.pathname + at.search)) sessionStorage.removeItem('webconOrder');
    } catch (e) {}
    const all = currentResult.length > 0 && currentResult.every((x) => picked.has(x.id));
    document.querySelectorAll('.pick-all').forEach((box) => {
      box.checked = all;
      box.indeterminate = !all && allPicked() > 0;
      box.title = allPicked() ? 'Clear the selection' : 'Select all results, to read, bookmark, copy or share them';
    });
    const count = $('pickedCount');
    if (!count) return;
    count.textContent = allPicked().toLocaleString();
    const hidden = hiddenText();
    $('pickedHidden').textContent = hidden ? ' · ' + hidden : '';
    $('pickedClear').hidden = !allPicked();
    // The selection line above the results: how many (unticking Select all,
    // or ✕ by the actions, clears the selection).
    if ($('selInfo')) {
      $('selInfo').hidden = !allPicked();
      $('selCount').textContent = allPicked().toLocaleString() + ' selected' + (hidden ? ' · ' + hidden : '');
    }
    $('pickedClear').classList.toggle('has-hidden', Boolean(hidden));
    $('pickedClear').setAttribute('aria-label', 'Clear the selection of ' + allPicked().toLocaleString() + (allPicked() === 1 ? ' entry' : ' entries') + (hidden ? ', ' + hidden : ''));
    $('pickedClear').title = hidden ? 'Clear selection. ' + hidden.replace(/^./, (c) => c.toUpperCase()) + ': Read, Bookmark and Copy take them too' : 'Clear selection';
    const n = chosen().length,
      what =
        (picked.size ? (n === 1 ? 'the selected entry' : 'the ' + n.toLocaleString() + ' selected entries') : n === 1 ? 'the result' : 'the ' + n.toLocaleString() + ' results') +
        (hidden ? ' (' + hidden + ')' : '');
    if ($('moreCount')) {
      $('moreCount').textContent = allPicked() ? allPicked().toLocaleString() : '';
      $('moreCount').hidden = !allPicked();
      $('moreResults').title = 'Read, bookmark, copy or share ' + what;
    }
    if ($('saveResults')) {
      const ids = chosen()
        .map((x) => x.entryId)
        .filter(Boolean);
      const list = share.saved.ids();
      const all = ids.length > 0 && ids.every((id) => list.includes(id));
      $('saveResults').setAttribute('aria-pressed', String(all));
      $('saveResults').title = all ? 'Remove the bookmarks of ' + what : 'Bookmark ' + what + ' (kept in this browser only)';
      setOff($('saveResults'), !ids.length && 'No results');
    }
    $('readResults').title = 'Read ' + what + ' one after another, across builds';
    $('readResults').querySelector('.label').textContent = readLabel();
    $('readCount').textContent = '';
    $('shareResults').title = picked.size ? 'Share a link to ' + what : 'Share a link to these results';
    $('copyResults').title = 'Copy ' + what + ': as a table (Confluence, Excel), Markdown, text or links';
    setOff($('readResults'), readOff());
    for (const id of ['copyResults', 'shareResults']) setOff($(id), !n && 'No results');
  }
  // The list an entry page reads through: entry pages in reading order.
  // With each entry: its key (for Select there), build, category / component
  // and title (the outline of the results), and the search (marked there).
  // selected: the list is the selection (the reading line says so).
  function saveReading(rows, selected = false) {
    return share.saveHits(
      rows.map((x) => new URL(x.html, location.href).pathname),
      location.href,
      {
        rows: rows.map((x) => ({
          id: x.id,
          b: x.build,
          c: [x.category, x.component].filter(Boolean).join(' / '),
          t: String(x.title || '').slice(0, 110),
        })),
        q: state.q.trim(),
        kind: selected ? 'selected' : 'results',
        // By build: the entry pages can turn the order round.
        order: state.sort === 'default' || state.direction === 0,
        src: { filters: listFilters(selected, rows) },
      },
    );
  }
  // The search and the filters the list read on the entry pages comes from
  // (ⓘ at the position there). Entries ticked one by one may come from several
  // searches: then there is none to name.
  function listFilters(selected, rows) {
    if (selected) {
      const shown = new Set(currentResult);
      if (rows.length !== shown.size || !rows.every((x) => shown.has(x))) return [];
    }
    const filters = [];
    const add = (g, t) => filters.push({ g, t });
    if (state.q.trim()) add('Search', '“' + state.q.trim() + '”');
    if (state.list) add(isMyList() ? 'Bookmarks' : 'Shared list', state.list.length === 1 ? '1 entry' : state.list.length.toLocaleString() + ' entries');
    if (state.notes) add('Notes', 'With my notes');
    if (rangeActive()) add(share.MODES[buildMode()].label, rangeText());
    for (const field of ['year', 'build', 'category', 'component']) {
      for (const value of state[field]) add(labels[field], value || '(empty)');
      if (excludable(field)) for (const value of state.exclude[field]) add(labels[field], 'not ' + (value || '(empty)'));
    }
    if (state.sort !== 'default' && state.direction) add('Sort', (labels[state.sort] || state.sort) + (state.direction === 1 ? ' ↑' : ' ↓'));
    return filters;
  }
  // Opened again with the same filters (in this tab) after reading part of
  // the results: an offer to go on where the reading stopped.
  function offerContinue() {
    const note = $('continueNote');
    if (!note || !share || location.hash.startsWith('#hit=')) return;
    if (performance.getEntriesByType?.('navigation')[0]?.type === 'back_forward') return;
    const hits = share.loadHits();
    if (!hits || !(hits.at > 0) || !hits.paths[hits.at] || !hits.back) return;
    const was = new URL(hits.back, location.href);
    if (was.pathname + was.search !== location.pathname + location.search) return;
    const text = document.createElement('span');
    text.textContent = `You were reading result ${(hits.at + 1).toLocaleString()} of ${hits.paths.length.toLocaleString()}.`;
    const go = document.createElement('a');
    go.className = 'continue-go';
    go.href = share.hitHref(hits.paths[hits.at]);
    go.textContent = 'Continue reading';
    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'continue-close';
    close.setAttribute('aria-label', 'Dismiss');
    close.title = 'Dismiss';
    close.textContent = '×';
    close.addEventListener('click', () => {
      note.hidden = true;
      share.saveHits(hits.paths, hits.back, { rows: hits.rows, q: hits.q, kind: hits.kind, order: hits.order, src: hits.src });
    });
    note.replaceChildren(text, go, close);
    note.hidden = false;
  }
  // The changelog PDF per build (nav-builds.json): copied entries link it.
  const pdfOf = new Map();
  // Release date per build (dd.mm.yyyy), for the builds of the Also-in popup.
  const buildDates = new Map();
  function asCopied(x) {
    const pages = x.pages || [];
    const page = new URL(x.html.replace(/(^|\/)index\.html$/, '$1'), canonical).href;
    // Entries with an ID link their short link (x/WCE-27-0042/), three levels
    // above <build>/entries/<key>/content.html.
    const url = x.entryId ? new URL('../../../x/' + x.entryId + '/', page).href : page;
    const pdf = pdfOf.get(x.build);
    return {
      id: x.entryId || '',
      build: x.build,
      released: x.released || '',
      category: x.category || '',
      component: x.component || '',
      title: x.title || '',
      text: x.text || x.title || '',
      url,
      // <build>/entries/<key>/: the build overview two levels up.
      buildUrl: new URL('../../', page).href,
      pdf: x.sourcePdf && pages.length ? x.sourcePdf + (pages.length === 1 ? ' p. ' : ' pp. ') + pages.join(', ') : x.sourcePdf || '',
      pdfUrl: pdf ? pdf + (pages.length ? '#page=' + pages[0] : '') : '',
    };
  }
  // The rows to copy as a function: the texts load right away (while a menu
  // is open); a format picked copies at once if they are there, otherwise as
  // soon as they are.
  function copySource(rows) {
    const years = [...new Set(rows.map((x) => String(x.year)))];
    const ready = () => years.every((year) => textsReady.has(year));
    if (!ready()) loadTexts(years).catch(() => {});
    return () => (ready() ? rows.map(asCopied) : loadTexts(years).then(() => rows.map(asCopied)));
  }
  const chosenText = (rows) =>
    picked.size
      ? (rows.length === 1 ? '1 selected entry' : rows.length.toLocaleString() + ' selected entries') +
        (hiddenText() ? ', ' + hiddenText() : '')
      : rows.length === 1
        ? '1 result'
        : rows.length.toLocaleString() + ' results';
  // Phones: Read, Save, Copy and Share behind one Actions button in the
  // bottom bar, as a bottom sheet like the filters (pulled down to close,
  // webcon-theme.js). The back links keep their room.
  // Phones: the filter bar steps out of the way while scrolling down through
  // the results and is back on the first scroll up (not while it is in use).
  function initializeTuck() {
    const bar = $('filterBar');
    const phone = matchMedia('(max-width: 820px)');
    if (!bar) return;
    let last = scrollY;
    addEventListener(
      'scroll',
      () => {
        const y = scrollY,
          step = y - last;
        if (Math.abs(step) < 6) return;
        last = y;
        const top = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--header-h')) || 0;
        const inUse =
          bar.classList.contains('sheet-open') ||
          bar.contains(document.activeElement) ||
          Boolean(bar.querySelector('details[open]'));
        // Only once the bar's own place in the page has scrolled out of view
        // under the header: tucked earlier, that place showed as an empty area.
        let after = bar.nextElementSibling;
        while (after && !after.getClientRects().length) after = after.nextElementSibling;
        const passed = after ? after.getBoundingClientRect().top <= top + 1 : bar.getBoundingClientRect().top <= top + 1;
        const tuck = phone.matches && step > 0 && !inUse && passed;
        bar.classList.toggle('tucked', tuck);
      },
      { passive: true },
    );
    bar.addEventListener('focusin', () => bar.classList.remove('tucked'));
  }
  initializeTuck();
  function initializeActionSheet() {
    const button = $('moreResults'),
      sheet = $('actionSheet');
    if (!button || !sheet) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const open = (on) => {
      button.setAttribute('aria-expanded', String(on));
      if (on) {
        fill();
        sheet.classList.remove('closing');
        sheet.classList.add('open');
        return;
      }
      if (!sheet.classList.contains('open') || sheet.classList.contains('closing')) return;
      const done = () => sheet.classList.remove('open', 'closing');
      sheet.classList.add('closing');
      if (sheet.dataset.swiped || still.matches) return done();
      sheet.addEventListener('animationend', done, { once: true });
    };
    const icon = (path) => `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
    const ICONS = {
      read: '<path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z"/><path d="M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/>',
      save: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/>',
      copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
      share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
      clear: '<path d="M6 6l12 12M18 6L6 18"/>',
      notes: '<path d="M5 4h10l4 4v12H5z"/><path d="M15 4v4h4M8 12h8M8 16h5"/>',
      box: '<rect x="4" y="4" width="16" height="16" rx="3"/>',
      ticked: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.5l3 3 5-6"/>',
    };
    function fill() {
      const rows = chosen();
      const save = $('saveResults');
      const saved = save.getAttribute('aria-pressed') === 'true';
      const item = (key, label, hint, attrs = '') =>
        `<button type="button" class="action-item" data-action="${key}"${attrs}>${icon(ICONS[key === 'format' ? 'copy' : key])}<span><b>${label}</b>${hint ? `<small>${hint}</small>` : ''}</span></button>`;
      // The two copy switches as checkboxes, as in the copy menu elsewhere.
      const check = (key, label, on) =>
        `<button type="button" class="action-item action-check" data-action="${key}" role="menuitemcheckbox" aria-checked="${on}">${icon(on ? ICONS.ticked : ICONS.box)}<span><b>${label}</b></span></button>`;
      const formats = Object.entries(share.FORMATS)
        .map(([key, f]) => item('format', f.label, f.hint, ` data-format="${key}"`))
        .join('');
      sheet.querySelector('.action-list').innerHTML =
        item('read', readLabel(), readBlocked() ? 'Select entries to read them' : 'One after another') +
        item('save', saved ? 'Remove bookmarks' : 'Bookmark', 'Kept in this browser only') +
        item('share', 'Share', picked.size ? 'A link to the selected entries' : 'A link to these results') +
        '<div class="action-head-sub">Copy</div>' +
        formats +
        '<div class="action-head-sub">Copy options</div>' +
        check('header', 'Table with header row', share.copyHeader()) +
        check('notes', 'Include my notes', share.copyNotes()) +
        (allPicked() ? '<div class="action-line"></div>' + item('clear', 'Clear selection', '') : '');
      sheet.querySelector('.action-what').textContent = rows.length ? chosenText(rows) : 'No results';
      sheet.querySelectorAll('.action-item').forEach((b) => {
        if (['clear', 'notes', 'header'].includes(b.dataset.action)) return;
        setOff(b, b.dataset.action === 'read' ? readOff() : !rows.length && 'No results');
      });
    }
    sheet.addEventListener('click', (event) => {
      const b = event.target.closest('[data-action]');
      if (!b) return;
      const action = b.dataset.action;
      // The switch stays in the open sheet.
      if (action === 'notes' || action === 'header') {
        const set = action === 'notes' ? share.copyNotes : share.copyHeader;
        const on = set(!set());
        b.setAttribute('aria-checked', String(on));
        b.querySelector('svg').innerHTML = on ? ICONS.ticked : ICONS.box;
        return;
      }
      if (action === 'format') {
        const rows = chosen();
        open(false);
        share.copy(copySource(rows), b.dataset.format, button);
        return;
      }
      open(false);
      const target = { read: 'readResults', save: 'saveResults', share: 'shareResults', clear: 'pickedClear' }[action];
      if (target) $(target).click();
    });
    button.addEventListener('click', () => open(!sheet.classList.contains('open') || sheet.classList.contains('closing')));
    $('actionClose').addEventListener('click', () => {
      open(false);
      button.focus();
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape' && sheet.classList.contains('open')) {
        open(false);
        button.focus();
      }
    });
    document.addEventListener('pointerdown', (event) => {
      if (sheet.classList.contains('open') && !sheet.contains(event.target) && !button.contains(event.target)) open(false);
    });
  }
  function initializeResultActions() {
    if (!share || !$('resultActions')) return;
    $('rows').addEventListener('change', (event) => {
      const box = event.target;
      if (!box.classList.contains('pick')) return;
      if (box.checked) picked.add(box.value);
      else picked.delete(box.value);
      updatePicks();
    });
    // The box in the table head, and "All" next to Bookmarks for the cards.
    // Select all: with nothing selected it selects every result; with some or
    // all selected it clears the selection (also entries hidden by filters),
    // as Clear selection did.
    const pickAll = () => {
      if (allPicked()) return clearPicks($('readResults'));
      for (const x of currentResult) picked.add(x.id);
      document.querySelectorAll('#rows .pick').forEach((box) => (box.checked = picked.has(box.value)));
      updatePicks();
    };
    $('pickAll').addEventListener('change', pickAll);
    $('pickAllCards')?.addEventListener('change', pickAll);
    // Save: the picked entries, otherwise all results, on the list in this
    // browser; when all of them are on it already, it takes them off.
    $('saveResults')?.addEventListener('click', () => {
      const ids = chosen()
        .map((x) => x.entryId)
        .filter(Boolean);
      if (!ids.length) return;
      const list = share.saved.ids();
      const n = ids.length === 1 ? '1 entry' : ids.length.toLocaleString() + ' entries';
      if (ids.every((id) => list.includes(id))) {
        share.saved.write(list.filter((id) => !ids.includes(id)));
        share.toast('Removed ' + n + ' from your bookmarks', $('saveResults'));
      } else {
        share.saved.add(ids);
        share.toast('Bookmarked ' + n, $('saveResults'));
      }
    });
    $('pickedClear').addEventListener('click', () => clearPicks($('readResults')));
    // Following an entry link may start reading the results (startReading).
    const follow = (event) => {
      const link = event.target.closest('a[data-id]');
      if (!link || event.defaultPrevented) return;
      startReading(link);
    };
    $('rows').addEventListener('click', follow);
    $('rows').addEventListener('auxclick', follow);
    $('readResults').addEventListener('click', () => {
      const rows = chosen();
      if (!rows.length) return;
      // Nothing selected: Read takes all results into the selection, so that
      // while reading you take out what you do not need, and back in the list
      // copy, share or bookmark the rest. Only stored: the page does not show
      // it any more, it is about to be left.
      if (!picked.size)
        try {
          sessionStorage.setItem(PICKED_KEY, JSON.stringify({ ids: [...rows.map((x) => x.id), ...foreign] }));
        } catch (e) {}
      saveReading(rows, true);
      location.href = entryHref(rows[0], true);
    });
    $('copyResults').addEventListener('click', () => {
      const rows = chosen();
      if (!rows.length) return;
      share.copyMenu($('copyResults'), copySource(rows), chosenText(rows));
    });
    initializeActionSheet();
    // Share: the picked entries as a list (?list=, on the overview, also from
    // a build page), otherwise the results with all their filters.
    $('shareResults').addEventListener('click', () => {
      const ids = picked.size
        ? pickedRows()
            .map((x) => x.entryId)
            .filter(Boolean)
        : [];
      if (ids.length) {
        const root = fixedBuild ? new URL('../', canonical).href : canonical;
        share.share($('shareResults'), {
          title: (ids.length === 1 ? '1 entry' : ids.length.toLocaleString() + ' entries') + ' from the WEBCON changelogs',
          url: root + '?list=' + ids.join(','),
        });
        return;
      }
      const n = currentResult.length,
        q = state.q.trim();
      const where = fixedBuild ? 'WEBCON ' + fixedBuild : 'WEBCON changelogs';
      share.share($('shareResults'), {
        title: (n === 1 ? '1 entry' : n.toLocaleString() + ' entries') + (q ? ' for “' + q + '”' : '') + ' in the ' + where,
        url: canonical + location.search,
      });
    });
    updatePicks();
  }
  initializeResultActions();
  // ------------------------------------------------------------------------
  // Saved entries and shared lists (?list=, overview only). The IDs are kept
  // in this browser (webcon-share.js); the link with ?list= carries them to
  // another device or to colleagues.
  // ------------------------------------------------------------------------
  const BOOKMARK =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/></svg>';
  const sameIds = (a, b) => a.length === b.length && a.every((id) => b.includes(id));
  // The list shown is the visitor's own saved list (not one from a link).
  let showingMine = false;
  const isMyList = () => Boolean(state.list && share && (showingMine || sameIds(state.list, share.saved.ids())));
  function saveToggle(id) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'save-toggle';
    button.dataset.save = id;
    button.innerHTML = BOOKMARK;
    paintToggle(button, share.saved.has(id));
    return button;
  }
  function paintToggle(button, on) {
    button.setAttribute('aria-pressed', String(on));
    button.setAttribute('aria-label', (on ? 'Remove the bookmark of ' : 'Bookmark ') + button.dataset.save);
    button.title = on ? 'Bookmarked in this browser. Click to remove the bookmark' : 'Bookmark (kept in this browser only)';
  }
  // ------------------------------------------------------------------------
  // Notes (webcon-share.js): a mark next to entries with a note of the
  // visitor (a link to the entry page, where the note is), and the filter
  // "with my notes" with export and import.
  // ------------------------------------------------------------------------
  const NOTE_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h10l4 4v12H5z"/><path d="M15 4v4h4M8 12h8M8 16h5"/></svg>';
  function noteMark(x) {
    const link = document.createElement('a');
    link.className = 'note-mark';
    link.dataset.note = x.entryId;
    link.href = entryHref(x);
    link.dataset.id = x.id;
    link.innerHTML = NOTE_ICON;
    paintNote(link, share.notes.get(x.entryId));
    // Resting on it or tapping it shows the note, editable (webcon-share.js).
    share.notePop(link, {
      onOpen: (open) => {
        startReading(link);
        if (open) open.href = link.href;
      },
    });
    return link;
  }
  function paintNote(link, text) {
    link.hidden = !text;
    const short = text.length > 300 ? text.slice(0, 299).trimEnd() + '…' : text;
    link.setAttribute('aria-label', text ? 'My note on ' + link.dataset.note + ': ' + short : '');
  }
  function updateNotes() {
    if (!share || !mineWidget) return;
    const n = share.notes.ids().length;
    const box = mineWidget.querySelector('[data-mine=notes]');
    box.checked = state.notes;
    box.closest('label').querySelector('.choice-count').textContent = n ? n.toLocaleString() : '';
    paintMine();
    box.closest('label').title = state.notes
      ? 'Showing entries with your notes only. Click to show all'
      : n
        ? 'Show the ' + (n === 1 ? 'entry with your note' : n.toLocaleString() + ' entries with your notes') + ' (kept in this browser only)'
        : 'No notes yet: add a note on an entry page, or import your notes';
    const all = share.notes.all();
    document.querySelectorAll('#rows .note-mark').forEach((link) => paintNote(link, all[link.dataset.note]?.text || ''));
  }
  // The note under the bar while the filter is on: export and import.
  function notesNote(note) {
    if (!state.notes) return;
    const n = share.notes.ids().length;
    const text = document.createElement('span');
    text.textContent = n
      ? 'Your notes are kept in this browser only. Export them as a backup or for another device.'
      : 'No notes in this browser yet. Add one on an entry page, or import a file of notes.';
    note.append(text);
    const action = (label, title, run) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.title = title;
      button.addEventListener('click', () => run(button));
      note.append(button);
    };
    if (n)
      action('Export notes', 'Save all your notes as a file: a backup, or to import them on another device', (button) => {
        const count = share.notes.exportFile();
        share.toast('Exported ' + (count === 1 ? '1 note' : count.toLocaleString() + ' notes'), button);
      });
    action('Import notes', 'Add the notes from an exported file; the newer note of an entry wins', (button) =>
      share.notes.pickAndImport().then(
        (result) => result && share.toast(share.importSummary(result), button),
        (e) => share.toast('Import did not work: ' + e.message, button, true),
      ),
    );
  }
  function initializeNotes() {
    if (!share || !mineWidget) return;
    share.notes.onChange(() => {
      // The filtered list and a search in the notes follow a change; otherwise
      // only the marks.
      if (state.notes || state.q.trim()) {
        sync();
        render();
      } else {
        updateNotes();
        updateSaved();
      }
    });
  }
  function listRoot() {
    return fixedBuild ? $('back').href : location.pathname;
  }
  function updateSaved() {
    if (!share || !mineWidget) return;
    const ids = share.saved.ids();
    const box = mineWidget.querySelector('[data-mine=bookmarks]');
    box.checked = isMyList();
    box.closest('label').querySelector('.choice-count').textContent = ids.length ? ids.length.toLocaleString() : '';
    box.closest('label').title = ids.length
      ? 'Show your ' + (ids.length === 1 ? 'bookmark' : ids.length.toLocaleString() + ' bookmarks') + ' (kept in this browser only)'
      : 'No bookmarks yet: bookmark entries with the icon next to them';
    document.querySelectorAll('#rows .save-toggle').forEach((b) => paintToggle(b, ids.includes(b.dataset.save)));
    updateNotes();
    // The note under the bar: what this list is and what can be done with it.
    const note = $('listNote');
    note.replaceChildren();
    note.hidden = !state.list && !state.notes;
    notesNote(note);
    if (!state.list) return;
    const mine = isMyList();
    const missing = state.list.filter((id) => !ids.includes(id));
    const text = document.createElement('span');
    text.textContent = mine
      ? 'Your bookmarks are kept in this browser only. Share opens them on another device.'
      : missing.length
        ? 'A shared list.'
        : 'A shared list; all its entries are in your bookmarks.';
    note.append(text);
    const action = (label, title, run) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = label;
      button.title = title;
      button.addEventListener('click', run);
      note.append(button);
    };
    if (!mine && missing.length)
      action(
        missing.length === 1 ? 'Bookmark it' : 'Bookmark all ' + missing.length.toLocaleString(),
        'Add these entries to your bookmarks in this browser',
        () => {
          share.saved.add(missing);
          share.toast(missing.length === 1 ? 'Bookmarked 1 entry' : 'Bookmarked ' + missing.length.toLocaleString() + ' entries', $('listNote'));
        },
      );
    if (mine && state.list.length)
      action('Clear bookmarks', 'Remove all bookmarks from this browser', () => {
        if (!confirmClear()) return;
        share.saved.clear();
        state.list = [];
        sync();
        render();
      });
  }
  // Two clicks instead of a dialog: the first asks, the second clears.
  let clearArmed = 0;
  function confirmClear() {
    const button = [...$('listNote').querySelectorAll('button')].pop();
    if (Date.now() - clearArmed < 4000) return true;
    clearArmed = Date.now();
    button.textContent = 'Click again to clear';
    return false;
  }
  function showSaved() {
    if (!share) return;
    const ids = share.saved.ids();
    if (fixedBuild) {
      location.href = listRoot() + (ids.length ? '?list=' + ids.join(',') : '');
      return;
    }
    if (isMyList()) {
      state.list = null;
      showingMine = false;
    } else {
      state.list = ids;
      showingMine = true;
    }
    sync();
    render();
  }
  // Mine: your bookmarks and the entries with your notes, one more filter
  // next to year, build, category and component (in the filter sheet on
  // phones). Ticking both shows the bookmarks with notes.
  let mineWidget = null;
  function mineSelect(where) {
    if (!share || !$(where)) return;
    const details = document.createElement('details');
    details.className = 'multi mine';
    const summary = document.createElement('summary');
    summary.textContent = 'Mine: All';
    const choices = document.createElement('div');
    choices.className = 'choices';
    const clear = document.createElement('button');
    clear.type = 'button';
    clear.textContent = 'All entries';
    clear.title = 'Show all entries, not only your bookmarks or notes';
    clear.addEventListener('click', () => {
      if (isMyList()) {
        state.list = null;
        showingMine = false;
      }
      state.notes = false;
      sync();
      render();
    });
    const list = document.createElement('div');
    list.className = 'choice-list';
    const option = (key, text, toggle) => {
      const label = document.createElement('label');
      const box = document.createElement('input');
      box.type = 'checkbox';
      box.dataset.mine = key;
      box.addEventListener('change', toggle);
      const name = document.createElement('span');
      name.className = 'choice-text';
      name.textContent = text;
      const count = document.createElement('span');
      count.className = 'choice-count';
      label.append(box, name, count);
      list.append(label);
    };
    option('bookmarks', 'Bookmarks', showSaved);
    option('notes', 'With my notes', () => {
      state.notes = !state.notes;
      sync();
      render();
    });
    choices.append(clear, list);
    details.append(summary, choices);
    $(where).append(details);
    // As the other filters: in the sheet the list rolls open in place.
    summary.addEventListener('click', (event) => {
      if (!details.closest('.filters.open')) return;
      event.preventDefault();
      if (details.open && details._rolling !== 'shut') rollShut(details);
      else {
        document.querySelectorAll('.filters.open details.multi[open]').forEach((d) => d !== details && rollShut(d));
        rollOpen(details);
      }
    });
    details.addEventListener('toggle', () => {
      if (!details.open || details.closest('.filters.open')) return;
      document.querySelectorAll('details.multi').forEach((d) => {
        if (d !== details) d.open = false;
      });
      choices.style.left = '0';
      choices.style.width = Math.min(260, window.innerWidth - 24) + 'px';
      const bounds = choices.getBoundingClientRect();
      if (bounds.right > window.innerWidth - 12)
        choices.style.left = Math.min(0, window.innerWidth - 12 - bounds.right) + 'px';
      fitDropdown(choices);
    });
    mineWidget = details;
  }
  function paintMine() {
    if (!mineWidget) return;
    const on = [isMyList() && 'Bookmarks', state.notes && 'Notes'].filter(Boolean);
    const summary = mineWidget.querySelector('summary');
    summary.textContent = 'Mine: ' + (on.join(', ') || 'All');
    summary.title = summary.textContent + '\nYour bookmarks and the entries with your notes (kept in this browser only)';
  }
  mineSelect('mineTop');
  function initializeSaved() {
    if (!share || !mineWidget) return;
    $('rows').addEventListener('click', (event) => {
      const button = event.target.closest('.save-toggle');
      if (!button) return;
      const on = share.saved.toggle(button.dataset.save);
      share.toast(on ? 'Bookmarked' : 'Bookmark removed', button);
    });
    share.saved.onChange(() => {
      // The own list follows saving and removing; a removed entry stays in
      // view until the list is opened again, so a slip is easy to undo.
      if (showingMine && state.list) {
        const ids = share.saved.ids();
        state.list = [...state.list.filter((id) => ids.includes(id) || $('rows').querySelector(`[data-save="${id}"]`)), ...ids.filter((id) => !state.list.includes(id))];
        writeQuery('replace');
      }
      updateSaved();
      updatePicks();
    });
    updateSaved();
  }
  initializeSaved();
  initializeNotes();
  // ------------------------------------------------------------------------
  // Update report: the installed and the target build give a range (the
  // installed build itself left out, as for an upgrade). Every range on the
  // overview shows its summary above the results, with Copy for the report.
  // ------------------------------------------------------------------------
  // The builds last asked for are kept in this browser: the popup offers them
  // again, also after leaving the page.
  const REPORT_KEY = 'webconReport';
  const lastReport = () => {
    try {
      const r = JSON.parse(localStorage.getItem(REPORT_KEY));
      return r && reportBuilds().includes(r.from) && reportBuilds().includes(r.to) ? r : null;
    } catch (e) {
      return null;
    }
  };
  // The builds a report can be about, newest first: all of them, also on the
  // page of a build, which loads only its own entries.
  let allBuilds = [];
  const reportBuilds = () => (fixedBuild ? allBuilds : values.build);
  const buildOfPick = (id) => id.split('|')[0];
  const entriesText = (n) => n.toLocaleString() + ' selected ' + (n === 1 ? 'entry' : 'entries');
  // Opens the update report, or changes the one that is open. leaving: the
  // build filter was closed with changed builds.
  async function applyReport(chosen, leaving) {
    const range = { ...chosen, report: true };
    const out = await askOutside(range, true, leaving);
    if (!out) return updateBuildChoices(true);
    try {
      localStorage.setItem(REPORT_KEY, JSON.stringify({ from: range.from, to: range.to }));
    } catch (e) {
      /* private mode: the popup starts from the newest builds again */
    }
    if (fixedBuild) {
      share.picks.write([...picked, ...foreign].filter((id) => !out.includes(id)));
      const query = new URLSearchParams({ from: range.from, to: range.to, ...(range.includeFrom ? { include: '1' } : {}), report: '1' });
      location.href = listRoot() + '?' + query;
      return;
    }
    for (const field of ['year', 'build']) state[field].clear();
    state.list = null;
    buildView = rangeDraft = null;
    setRange(range);
    sync();
    render();
    dropOutside(out);
  }
  function initializeReport() {
    const button = $('reportOpen');
    if (!share || !button) return;
    button.addEventListener('click', () => {
      if (!reportBuilds().length) return;
      if (button.getAttribute('aria-expanded') === 'true') return share.closeMenu();
      const changing = buildMode() === 'report';
      const box = share.menu(button, () => `<div class="share-head">${share.modeIcon('report')}Update report</div>`);
      if (!box) return;
      let draft = blockStart('report');
      const block = share.rangeBlock({
        kind: 'report',
        builds: reportBuilds(),
        get: () => draft,
        saved: () => (changing ? shownRange(state.range) : null),
        change: (next) => (draft = next),
        async apply(range) {
          share.closeMenu();
          await applyReport(range);
          $('report')?.scrollIntoView({ block: 'nearest' });
        },
        end() {
          share.closeMenu();
          closeRange();
        },
      });
      box.classList.add('has-block');
      box.append(block.el);
      webconPlace(box, button);
    });
  }
  initializeReport();
  // The summary of a range: what an upgrade brings, per category.
  function renderReport(result) {
    const box = $('report');
    if (!box) return;
    const isReport = buildMode() === 'report';
    $('reportOpen')?.setAttribute('aria-pressed', String(isReport));
    if (fixedBuild || !rangeActive() || !share) {
      box.hidden = true;
      return;
    }
    const builds = values.build.filter(inRange);
    const counts = new Map();
    for (const x of result) counts.set(x.category, (counts.get(x.category) || 0) + 1);
    const { from, includeFrom } = state.range;
    const title =
      share.MODES[buildMode()].label + ': ' + rangeText() + (from && includeFrom === isReport ? (isReport ? ' (installed build included)' : ' (start build not included)') : '');
    box.hidden = false;
    box.replaceChildren();
    const head = document.createElement('div');
    head.className = 'report-head';
    const h = document.createElement('h2');
    h.innerHTML = share.modeIcon(buildMode());
    h.append(title);
    const sub = document.createElement('span');
    sub.className = 'report-sub';
    sub.textContent =
      (result.length === 1 ? '1 entry' : result.length.toLocaleString() + ' entries') +
      ' in ' +
      (builds.length === 1 ? '1 build' : builds.length.toLocaleString() + ' builds');
    head.append(h, sub);
    const copyButton = document.createElement('button');
    copyButton.type = 'button';
    copyButton.className = 'report-copy';
    copyButton.setAttribute('aria-haspopup', 'menu');
    copyButton.setAttribute('aria-expanded', 'false');
    copyButton.title = 'Copy ' + (isReport ? 'the report' : 'these entries') + ': as a table (Confluence, Excel), Markdown, text or links';
    copyButton.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>' + (isReport ? 'Copy report' : 'Copy list');
    if (!result.length) setOff(copyButton, 'No results');
    copyButton.addEventListener('click', () => {
      const rows = currentResult;
      const years = [...new Set(rows.map((x) => String(x.year)))];
      const ready = () => years.every((year) => textsReady.has(year));
      if (!ready()) loadTexts(years).catch(() => {});
      share.copyMenu(
        copyButton,
        () => (ready() ? rows.map(asCopied) : loadTexts(years).then(() => rows.map(asCopied))),
        title,
        title + ' (' + sub.textContent + ')',
      );
    });
    head.append(copyButton);
    if (isReport) {
      const end = document.createElement('button');
      end.type = 'button';
      end.className = 'report-close';
      end.title = 'Close the report and show all builds again';
      end.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>Close report';
      end.addEventListener('click', () => closeRange());
      head.append(end);
    }
    // One button per category: a click shows that category only (again: all).
    const cats = document.createElement('div');
    cats.className = 'report-cats';
    for (const category of values.category) {
      const n = counts.get(category);
      if (!n) continue;
      const b = document.createElement('button');
      b.type = 'button';
      const only = state.category.size === 1 && state.category.has(category);
      b.setAttribute('aria-pressed', String(only));
      b.title = only ? 'Show all categories again' : 'Show ' + category + ' only';
      const count = document.createElement('b');
      count.textContent = n.toLocaleString();
      b.append(count, ' ' + category);
      b.addEventListener('click', () => {
        state.category.clear();
        if (!only) state.category.add(category);
        sync();
        render();
      });
      cats.append(b);
    }
    box.append(head, cats);
  }
  // Table view where the table does not fit across (phones, and narrower
  // desktop windows): the table scrolls sideways in its own box, and a copy
  // of its head sits in the sticky filter bar, with the column widths and the
  // sideways scrolling of the real table. Wide enough: the real head sticks.
  function initializeStickyHead() {
    const holder = $('stickyHead'),
      wrap = document.querySelector('.results .table-wrap'),
      table = wrap.querySelector('table'),
      narrow = matchMedia('(max-width: 820px)');
    const copy = document.createElement('table');
    copy.append(table.querySelector('thead').cloneNode(true));
    // data-copy-sort instead of data-sort: the copies get no sort handler of their own.
    copy.querySelectorAll('[data-sort]').forEach((button) => {
      button.dataset.copySort = button.dataset.sort;
      button.removeAttribute('data-sort');
    });
    const copiedPick = copy.querySelector('.pick-all');
    if (copiedPick) {
      copiedPick.removeAttribute('id');
      copiedPick.dataset.copy = '1';
    }
    holder.append(copy);
    // The copied sort buttons click the real ones, so does the copied box.
    copy.addEventListener('click', (event) => {
      if (event.target.classList.contains('pick-all')) {
        event.preventDefault();
        $('pickAll').click();
        setTimeout(updatePicks);
        return;
      }
      const button = event.target.closest('[data-copy-sort]');
      if (button) table.querySelector(`thead [data-sort="${button.dataset.copySort}"]`).click();
    });
    function active() {
      if (!document.documentElement.classList.contains('view-table')) return false;
      // Wider than its panel? (In both states: scrollWidth counts what sticks out.)
      return narrow.matches || wrap.scrollWidth > wrap.clientWidth + 1;
    }
    function layout() {
      const on = active();
      holder.hidden = !on;
      document.documentElement.classList.toggle('head-in-bar', on);
      if (!on) return;
      const row = [...table.querySelectorAll('tbody tr')].find(
        (tr) => !tr.classList.contains('group') && !tr.classList.contains('load-sentinel'),
      );
      const source = row ? [...row.children] : [...table.querySelectorAll('thead th')];
      const heads = copy.querySelectorAll('th');
      copy.style.width = table.offsetWidth + 'px';
      // Start where the real table starts (the bar and the result panel have different padding).
      copy.style.marginLeft = wrap.getBoundingClientRect().left - holder.getBoundingClientRect().left + 'px';
      source.forEach((cell, i) => {
        if (heads[i]) heads[i].style.width = cell.offsetWidth + 'px';
      });
      copy.querySelectorAll('[data-copy-sort]').forEach((button) => {
        button.textContent = table.querySelector(
          `thead [data-sort="${button.dataset.copySort}"]`,
        ).textContent;
      });
      // How far the table can scroll sideways: the head copy moves by as much.
      document.documentElement.style.setProperty(
        '--table-scroll',
        Math.max(0, wrap.scrollWidth - wrap.clientWidth) + 'px',
      );
      follow();
    }
    // The head copy follows the table sideways. Where the browser has scroll-
    // driven animations, CSS ties it to the table's scroll position (moves in
    // the same frame, no lag); elsewhere the scroll event moves it.
    const driven = window.CSS && CSS.supports('animation-timeline: scroll()');
    const follow = () => {
      if (!driven) copy.style.transform = `translateX(${-wrap.scrollLeft}px)`;
    };
    wrap.addEventListener('scroll', follow, { passive: true });
    narrow.addEventListener('change', layout);
    new MutationObserver(layout).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class'],
    });
    new MutationObserver(() => requestAnimationFrame(layout)).observe($('rows'), { childList: true });
    if ('ResizeObserver' in window) {
      const watch = new ResizeObserver(() => requestAnimationFrame(layout));
      watch.observe(table);
      watch.observe(wrap);
    }
    layout();
  }
  initializeStickyHead();
  $('reset').addEventListener('click', () => {
    if (rangeActive()) return closeRange(null, undefined, true);
    clearState();
    sync();
    render();
  });
  document.querySelectorAll('[data-sort]').forEach((button) =>
    button.addEventListener('click', () => {
      const key = button.dataset.sort;
      if (state.sort !== key) {
        state.sort = key;
        state.direction = 1;
      } else if (state.direction === 1) state.direction = -1;
      else {
        state.sort = 'default';
        state.direction = 0;
      }
      sync();
      render();
    }),
  );
  async function initialize() {
    $('count').textContent = 'Loading changelog index…';
    try {
      // Release dates per build come from the build list of the navigation.
      const [response, dates] = await Promise.all([
        fetch(catalogUrl),
        fetch(config.builds)
          .then((r) => (r.ok ? r.json() : []))
          .catch(() => []),
      ]);
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const result = await response.json();
      if (!Array.isArray(result)) throw new Error('Invalid catalog');
      const released = new Map(dates.map((b) => [b.b, b.d || '']));
      for (const [build, date] of released) if (date) buildDates.set(build, date);
      for (const b of dates) if (b.p) pdfOf.set(b.b, b.p);
      for (const x of result) {
        x.released = released.get(x.build) || '';
        // dd.mm.yyyy -> yyyy-mm-dd for sorting
        x.releasedKey = x.released.split('.').reverse().join('-');
      }
      allBuilds = dates.map((b) => b.b).sort((a, b) => version(b, a));
      data = result;
      // Joined entries (Extract-WebconBuild.py): their old IDs lead to the entry.
      for (const x of data) for (const alias of x.aliases || []) aliasOf.set(alias, x.entryId);
      if (aliasOf.size && share?.adoptAliases) share.adoptAliases(aliasOf);
      initializeValues();
      state.q = $('qTop').value || '';
      // Build pages load only their own build (<build>/catalog.json) and have
      // no year or build filter.
      for (const field of fixedBuild ? ['category', 'component'] : ['year', 'build', 'category', 'component'])
        multiSelect(field, field + 'Top');
      initializePage();
    } catch (error) {
      $('count').textContent = 'Unable to load changelog index: ' + error.message;
    }
  }
  function initializePage() {
    if (fixedBuild) {
      // Enrichment supplies the date through the header data attribute.
      // Do not overwrite the header later with a bare build number.
      const releaseDate = $('heading').dataset.releaseDate;
      // Build and release date on separate lines, so the date never wraps on phones.
      $('heading').textContent = 'WEBCON ' + fixedBuild;
      if (releaseDate) {
        const date = document.createElement('span');
        date.className = 'release-date';
        date.textContent = 'Release Date: ' + releaseDate;
        $('heading').append(date);
      }
      $('subtitle').textContent = 'Build overview | Full-text search';
      const report = $('reportOpen');
      if (report) {
        // Without the list of all builds there is nothing to compare with.
        report.hidden = allBuilds.length < 2;
        const label = 'Update report ' + (fixedBuild === allBuilds[allBuilds.length - 1] ? 'from' : 'to') + ' this build';
        report.title = label;
        report.setAttribute('aria-label', label);
      }
      $('back').href = '../';
      $('back').hidden = false;
    } else {
      $('back').hidden = true;
    }
    readQuery();
    restorePicks();
    if (!location.hash.startsWith('#hit='))
      try {
        scrollTarget = sessionStorage.getItem(scrollKey());
      } catch (e) {}
    rememberScroll();
    sync('replace');
    historyReady = true;
    render();
    if (resumeReading()) return;
    offerContinue();
    // Back at a list: the entry pages page through their build again until
    // the list is read anew (Build on an entry page kept its reading line).
    share?.pauseHits(false);
  }
  function initializeViewToggle() {
    const root = document.documentElement,
      buttons = document.querySelectorAll('.view-toggle button');
    function show(view) {
      root.classList.toggle('view-cards', view === 'cards');
      root.classList.toggle('view-table', view === 'table');
      for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.view === view));
    }
    show(root.classList.contains('view-cards') ? 'cards' : 'table');
    for (const button of buttons)
      button.addEventListener('click', () => {
        show(button.dataset.view);
        try {
          localStorage.setItem('webconChangelogView', button.dataset.view);
        } catch (e) {}
        viewInUrl = true;
        writeQuery('replace');
      });
  }
  initializeViewToggle();
  initialize();
})();
