(() => {
  'use strict';
  let data = [];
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
    range: { from: '', to: '', includeFrom: false },
    // Values left out on purpose (category and component only): an entry with
    // one of them never shows, whatever else is selected.
    exclude: { category: new Set(), component: new Set() },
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
  // range, ?group=, ?sort= and ?dir=asc|desc, ?view=table|cards. Build pages ignore
  // ?year=, ?build= and ?group=year|build (they show one build) and only pass a range on.
  let viewInUrl = ['table', 'cards'].includes(new URLSearchParams(location.search).get('view'));
  const QUERY_KEYS = ['q', 'year', 'build', 'category', 'component', 'xcategory', 'xcomponent', 'from', 'to', 'include', 'group', 'sort', 'dir'];
  // Build pages have no range filter, but a range that came with the link
  // (from an entry page's navigation) stays in the address and goes on to the
  // entry links, so their release buttons stay inside it.
  const passedRange = (() => {
    if (!fixedBuild) return '';
    const query = new URLSearchParams(location.search),
      kept = new URLSearchParams();
    for (const key of ['from', 'to']) if (query.get(key)) kept.set(key, query.get(key));
    if (kept.has('from') && query.get('include') === '1') kept.set('include', '1');
    return kept.toString();
  })();
  function writeQuery() {
    const url = new URL(window.location.href);
    const query = url.searchParams;
    for (const key of [...QUERY_KEYS, 'view']) query.delete(key);
    if (state.q.trim()) query.set('q', state.q.trim());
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
    const next = url.pathname + url.search + url.hash;
    if (next !== location.pathname + location.search + location.hash)
      history.replaceState(history.state, '', next);
  }
  function readQuery() {
    const query = new URLSearchParams(location.search);
    const known = (field, key = field) => query.getAll(key).filter((value) => values[field].includes(value));
    if (!fixedBuild) {
      const build = (key) => known('build', key)[0] || '';
      const from = build('from'),
        to = build('to');
      if (from || to) setRange({ from, to, includeFrom: query.get('include') === '1' });
      for (const field of ['year', 'build']) for (const value of known(field)) state[field].add(value);
    }
    for (const field of ['category', 'component']) {
      for (const value of known(field, 'x' + field)) state.exclude[field].add(value);
      for (const value of known(field)) if (!state.exclude[field].has(value)) state[field].add(value);
    }
    if (query.has('q')) state.q = query.get('q');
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
  let rangeFields = 0;
  function rangeBox() {
    const box = document.createElement('div');
    box.className = 'range';
    const title = document.createElement('div');
    title.className = 'range-title';
    title.textContent = 'Range (all years)';
    // From and To: a text field with the matching builds below it (the build
    // number starts with what was typed). A complete build number, typed or
    // pasted, applies at once; anything else marks the field and changes nothing.
    const field = (key, empty) => {
      const id = 'range-' + key + '-' + ++rangeFields;
      const input = document.createElement('input');
      input.type = 'text';
      input.dataset.range = key;
      input.placeholder = empty;
      input.autocomplete = 'off';
      input.spellcheck = false;
      input.setAttribute('autocapitalize', 'off');
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-expanded', 'false');
      input.setAttribute('aria-controls', id);
      input.setAttribute('aria-label', key === 'from' ? 'Range start build' : 'Range end build');
      input.title =
        'Type or paste a build number; the list shows the builds starting with it. Empty: ' +
        (key === 'from' ? 'from the oldest build' : 'up to the newest build');
      const list = document.createElement('ul');
      list.className = 'range-suggest';
      list.id = id;
      list.setAttribute('role', 'listbox');
      list.hidden = true;
      let active = -1;
      const matches = () => {
        const typed = input.value.trim();
        return values.build.filter((build) => build.startsWith(typed));
      };
      const mark = (index) => {
        const options = list.children;
        active = options.length ? Math.max(0, Math.min(index, options.length - 1)) : -1;
        [...options].forEach((option, i) => option.classList.toggle('active', i === active));
        if (active < 0) input.removeAttribute('aria-activedescendant');
        else {
          input.setAttribute('aria-activedescendant', options[active].id);
          options[active].scrollIntoView({ block: 'nearest' });
        }
      };
      const show = () => {
        const found = matches();
        list.replaceChildren(
          ...found.map((build, i) => {
            const option = document.createElement('li');
            option.id = id + '-' + i;
            option.setAttribute('role', 'option');
            option.setAttribute('aria-selected', String(build === state.range[key]));
            option.textContent = build;
            // pointerdown: before the field loses focus.
            option.addEventListener('pointerdown', (event) => {
              event.preventDefault();
              apply(build);
            });
            return option;
          }),
        );
        list.hidden = !found.length;
        input.setAttribute('aria-expanded', String(!list.hidden));
        active = -1;
        input.removeAttribute('aria-activedescendant');
      };
      const hide = () => {
        list.hidden = true;
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
      };
      const apply = (build) => {
        input.value = build;
        input.removeAttribute('aria-invalid');
        hide();
        if (build === state.range[key]) return;
        setRange({ [key]: build });
        sync();
        render();
      };
      // Applies what is in the field: empty is Oldest or Newest, a known
      // build is taken as it is, a start that fits one build only takes it.
      const commit = () => {
        const typed = input.value.trim();
        if (!typed) return apply('');
        if (values.build.includes(typed)) return apply(typed);
        const found = matches();
        if (found.length === 1) return apply(found[0]);
        input.setAttribute('aria-invalid', 'true');
        hide();
      };
      input.addEventListener('focus', show);
      input.addEventListener('input', (event) => {
        input.removeAttribute('aria-invalid');
        const typed = input.value.trim();
        if (event.inputType === 'insertFromPaste' && values.build.includes(typed)) return apply(typed);
        show();
      });
      input.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          if (list.hidden) show();
          mark(active + (event.key === 'ArrowDown' ? 1 : -1));
        } else if (event.key === 'Enter') {
          event.preventDefault();
          if (active >= 0) apply(list.children[active].textContent);
          else commit();
        } else if (event.key === 'Escape' && !list.hidden) {
          event.preventDefault();
          event.stopPropagation();
          hide();
        }
      });
      input.addEventListener('blur', () => {
        if (input.value.trim() !== state.range[key]) commit();
        else hide();
      });
      const label = document.createElement('label');
      label.className = 'range-field';
      label.append(key === 'from' ? 'From' : 'To', input, list);
      return label;
    };
    const include = document.createElement('label');
    include.className = 'range-include';
    const box2 = document.createElement('input');
    box2.type = 'checkbox';
    box2.dataset.range = 'includeFrom';
    box2.addEventListener('change', () => {
      setRange({ includeFrom: box2.checked });
      sync();
      render();
    });
    include.title = 'Also show the start build itself. Otherwise the range starts after it, as for an upgrade from that build';
    include.append(box2, 'Include start build');
    box.append(title, field('from', 'Oldest'), field('to', 'Newest'), include);
    return box;
  }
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
    clear.textContent = 'Clear selection';
    clear.title = excludable(field) ? 'Untick everything and allow excluded entries again' : 'Untick everything in this list';
    clear.addEventListener('click', () => {
      state[field].clear();
      if (excludable(field)) state.exclude[field].clear();
      if (field === 'build') setRange({ from: '', to: '', includeFrom: false });
      sync();
      render();
    });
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
      if (field === 'build' && !fixedBuild) choices.append(rangeBox());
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
      if (!details.open) return;
      if (!details.closest('.filters.open'))
        document.querySelectorAll('details.multi').forEach((d) => {
          if (d !== details) d.open = false;
        });
      choices.style.left = '0';
      choices.style.top = 'calc(100% + 3px)';
      const longest = Math.max(0, ...values[field].map((v) => v.length));
      const desired = Math.min(
        560,
        Math.max(280, longest * 7.8 + 52 + (excludable(field) ? 30 : 0), details.clientWidth),
      );
      choices.style.width = Math.max(160, Math.min(desired, window.innerWidth - 24)) + 'px';
      const bounds = choices.getBoundingClientRect();
      if (bounds.right > window.innerWidth - 12)
        choices.style.left = Math.min(0, window.innerWidth - 12 - bounds.right) + 'px';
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
  function updateBuildChoices() {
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
          !inRange(label.dataset.value) ||
          !label.dataset.value.toLowerCase().includes(query);
      });
      details.querySelectorAll('[data-range]').forEach((field) => {
        if (field.type === 'checkbox') {
          field.checked = state.range.includeFrom;
          field.disabled = !state.range.from;
        } else if (field !== document.activeElement) {
          field.value = state.range[field.dataset.range];
          field.removeAttribute('aria-invalid');
        }
      });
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
  function sync() {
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
    writeQuery();
    renderChips();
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
    if (getComputedStyle($('filterToggle')).display !== 'none' && !sheet.classList.contains('open'))
      $('filterToggle').click();
    if (target === 'search') return $('qTop').focus();
    if (target === 'group') return $('group').focus();
    const details = widgets[target === 'range' ? 'build' : target][0];
    if (!details) return;
    details.open = true;
    details.scrollIntoView({ block: 'nearest' });
    // After the dropdown's own toggle handling, which focuses its search field.
    setTimeout(() => {
      const from = target === 'range' && details.querySelector('input[data-range=from]');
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
        remove();
        sync();
        render();
      });
      box.append(open, x);
      return box;
    };
    const group = (label, buttons) => {
      const box = document.createElement('span');
      box.className = 'chip-group';
      const name = document.createElement('span');
      name.className = 'chip-label';
      name.textContent = label;
      box.append(name, ...buttons);
      groups.push(box);
    };
    if (state.q.trim())
      group('Search', [chip('“' + state.q.trim() + '”', 'search', () => (state.q = ''), 'search')]);
    if (rangeActive()) {
      count++;
      const builds = values.build.filter(inRange).length;
      group('Range', [
        chip(rangeText() + ' (' + builds + (builds === 1 ? ' build)' : ' builds)'), 'range', () =>
          setRange({ from: '', to: '', includeFrom: false }), 'range',
        ),
      ]);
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
    $('filterCount').textContent = count;
    $('filterCount').hidden = !count;
  }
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
    return data.filter(
      (x) =>
        ['year', 'build', 'category', 'component'].every(
          (f) => !state[f].size || state[f].has(String(x[f])),
        ) &&
        !state.exclude.category.has(String(x.category)) &&
        !state.exclude.component.has(String(x.component)) &&
        inRange(x.build) &&
        wildcard(state.q, [x.title, x.text, x.category, x.component, x.build].join(' ')),
    );
  }
  function sorted(rows) {
    return rows.sort((a, b) => {
      // A range reads like an upgrade path: oldest release first.
      if (state.sort === 'default' || state.direction === 0)
        return (
          (rangeActive() ? version(a.build, b.build) : version(b.build, a.build)) ||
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
  async function loadTexts() {
    const years = fixedBuild ? [fixedBuild.split('.')[0]] : state.year.size ? [...state.year] : values.year;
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
  }
  async function render() {
    const generation = ++searchGeneration;
    if (state.q.trim()) {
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
  function renderNow() {
    const token = ++renderToken,
      result = sorted(filtered()),
      total = data.length;
    const builds = new Set(result.map((x) => x.build)).size;
    $('count').textContent =
      `${result.length.toLocaleString()} visible ${result.length === 1 ? 'entry' : 'entries'} of ${total.toLocaleString()} total across ${builds} ${builds === 1 ? 'build' : 'builds'}`;
    $('page').textContent =
      `${result.length.toLocaleString()} visible / ${total.toLocaleString()} total ${total === 1 ? 'entry' : 'entries'}`;
    // The filter sheet's main button says what closing it will show.
    $('filterDone').textContent = result.length === 1 ? 'Show 1 result' : `Show ${result.length.toLocaleString()} results`;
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
    function appendBatch() {
      if (token !== renderToken) return;
      const fragment = document.createDocumentFragment(),
        end = Math.min(cursor + 100, result.length);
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
        for (const value of [x.year, x.build, x.released || '-', x.category, x.component, null, x.pages.join(', '), x.images]) {
          const td = document.createElement('td');
          if (value === null) {
            const link = document.createElement('a');
            // A range goes along to the entry page: its navigation stays inside it.
            // Folder addresses without index.html.
            link.href =
              x.html.replace(/(^|\/)index\.html$/, '$1') +
              (rangeActive() ? location.search : passedRange ? '?' + passedRange : '');
            link.textContent = x.title;
            td.append(link);
          } else td.textContent = value;
          tr.append(td);
        }
        // Card label "PDF page:" or "PDF pages:" (CSS reads the attribute).
        tr.children[6].dataset.label = x.pages.length === 1 ? 'PDF page: ' : 'PDF pages: ';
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
      $(id).addEventListener('click', () => {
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
    holder.append(copy);
    // The copied sort buttons click the real ones.
    copy.addEventListener('click', (event) => {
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
    for (const field of ['year', 'build', 'category', 'component']) state[field].clear();
    for (const excluded of Object.values(state.exclude)) excluded.clear();
    if (!fixedBuild) setRange({ from: '', to: '', includeFrom: false });
    state.q = '';
    state.group = '';
    state.sort = 'default';
    state.direction = 0;
    $('group').value = '';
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
      for (const x of result) {
        x.released = released.get(x.build) || '';
        // dd.mm.yyyy -> yyyy-mm-dd for sorting
        x.releasedKey = x.released.split('.').reverse().join('-');
      }
      data = result;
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
      $('back').href = '../';
      $('back').hidden = false;
    } else {
      $('back').hidden = true;
    }
    readQuery();
    sync();
    render();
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
        writeQuery();
      });
  }
  initializeViewToggle();
  initialize();
})();
