// Copy, Share and reading through search results, for the search pages and
// the entry pages (window.WebconShare).
//
// Copy puts every format into the clipboard twice: as HTML (Confluence,
// Word, Outlook and Excel build a real table or links from it) and as plain
// text (everything else). Each entry is a row with the same fields; see
// COLUMNS.
//
// Reading through results: the search page keeps the list of its results
// (in their order) in sessionStorage and adds ?read=1 to the entry link. An
// entry page opened that way shows "Result 3 of 27" above its navigation,
// with the previous and next result; arrow keys and a swipe go there too.
// Without ?read=1 (earlier ?hits=1, still understood), or when the page is not
// in the list, nothing changes.
//
// Saved entries: the IDs (WCE-27-0042) in localStorage, on this device only;
// never sent anywhere. The search page shows them with ?list=<ids>, which is
// also the link to share or to open the list on another device.
//
// Notes: a private note per entry, by its ID, in localStorage as well; never
// in a shared link. Copy takes them along (on by default, a switch in the copy
// menu). Export and import as a small JSON file carry them to another device
// or keep a backup, since a browser may clear its storage.
(() => {
  'use strict';
  const HITS_KEY = 'webconHits';
  const STATE_KEY = 'webconHitsState';
  const HEADER_KEY = 'webconCopyHeader';
  const SAVED_KEY = 'webconSaved';
  const NOTES_KEY = 'webconNotes';
  const NOTES_COPY_KEY = 'webconCopyNotes';
  const NOTE_MAX = 4000;
  const ID_PATTERN = /^WCE-\d{2}-\d{4,}$/;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
  // Entry pages: another entry opens in this page (webcon-turn.js). signal ends
  // the listeners of an entry when it is left.
  const signal = () => window.webconPage?.signal;
  const goTo = (href) => (window.webconPage ? webconPage.go(href) : (location.href = href));
  const plural = (n, one, many) => n.toLocaleString() + ' ' + (n === 1 ? one : many);

  // ------------------------------------------------------------------------
  // Formats
  // ------------------------------------------------------------------------

  // An entry: { id, build, released, category, component, title, text, url, buildUrl, pdf, pdfUrl }.
  // The text of a single bullet loses its bullet; several bullets keep theirs.
  const lines = (row) => {
    const text = String(row.text || row.title || '').trim();
    const all = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    return all.filter((line) => /^•/.test(line)).length > 1
      ? all
      : all.map((line) => line.replace(/^•\s*/, ''));
  };
  const flat = (row) => lines(row).join(' ');
  const link = (href, text) => (href ? `<a href="${esc(href)}">${esc(text)}</a>` : esc(text));
  // The ID links the entry page, the build its overview, the PDF the page.
  const NOTE_COLUMN = {
    name: 'Note',
    text: (r) => r.note || '',
    html: (r) =>
      String(r.note || '')
        .split(/\r?\n/)
        .map(esc)
        .join('<br>'),
  };
  // The note column only when a copied entry has a note.
  const columns = (rows) => (rows.some((r) => r.note) ? [...COLUMNS, NOTE_COLUMN] : COLUMNS);
  const COLUMNS = [
    { name: 'ID', text: (r) => r.id || '', html: (r) => link(r.url, r.id || (r.url ? 'Entry page' : '')) },
    { name: 'Build', text: (r) => r.build, html: (r) => link(r.buildUrl, r.build) },
    { name: 'Release date', text: (r) => r.released || '' },
    { name: 'Category', text: (r) => r.category || '' },
    { name: 'Component', text: (r) => r.component || '' },
    {
      name: 'Entry',
      text: (r) => lines(r).join('\n'),
      html: (r) => lines(r).map(esc).join('<br>'),
    },
    { name: 'PDF', text: (r) => r.pdf || '', html: (r) => link(r.pdfUrl, r.pdf || (r.pdfUrl ? 'PDF' : '')) },
  ];
  // Tab separated, a field with tabs, line breaks or quotes in quotes (Excel
  // reads such a field as one cell).
  const tsvField = (value) => {
    const s = String(value ?? '');
    return /[\t\n"]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  const heading = (r) =>
    `${r.id ? r.id + ' · ' : ''}WEBCON ${r.build}: ${r.category}${r.component ? ' › ' + r.component : ''}`;
  // Markdown: the ID links the entry page and the build its overview.
  const mdLink = (text, href) => (href ? `[${text}](${href})` : text);
  const mdHeading = (r) =>
    `${r.id ? mdLink(r.id, r.url) + ' · ' : ''}WEBCON ${mdLink(r.build, r.buildUrl)}: ${r.category}${r.component ? ' › ' + r.component : ''}`;
  // A title above the entries (the update report): Markdown and plain text only,
  // a table stays a plain table for Excel.
  const titled = (title, text, markdown) =>
    title ? (markdown ? '## ' + title : title) + '\n\n' + text : text;
  const FORMATS = {
    table: {
      label: 'Table',
      hint: 'Confluence, Excel, Word, Outlook',
      build(rows, header) {
        const cols = columns(rows);
        const head = header
          ? '<thead><tr>' + cols.map((c) => `<th>${esc(c.name)}</th>`).join('') + '</tr></thead>'
          : '';
        const body = rows
          .map(
            (r) =>
              '<tr>' + cols.map((c) => `<td>${c.html ? c.html(r) : esc(c.text(r))}</td>`).join('') + '</tr>',
          )
          .join('');
        const text = [
          ...(header ? [cols.map((c) => c.name).join('\t')] : []),
          ...rows.map((r) => cols.map((c) => tsvField(c.text(r))).join('\t')),
        ].join('\n');
        return { html: `<table>${head}<tbody>${body}</tbody></table>`, text };
      },
    },
    markdown: {
      label: 'Markdown',
      hint: 'Jira, GitHub, Teams, Notion',
      build(rows, header, title) {
        const text = rows
          .map((r) => {
            const meta = [
              r.released ? 'Released ' + r.released : '',
              !r.id && r.url ? `[Entry page](${r.url})` : '',
              r.pdf ? mdLink(r.pdf, r.pdfUrl) : '',
            ]
              .filter(Boolean)
              .join(' · ');
            const body = lines(r)
              .map((line) => (/^•/.test(line) ? '- ' + line.replace(/^•\s*/, '') : line))
              .join('\n');
            const note = r.note
              ? '\n\n' +
                String(r.note)
                  .split(/\r?\n/)
                  .map((line, i) => '> ' + (i ? '' : '**Note:** ') + line)
                  .join('\n')
              : '';
            return `### ${mdHeading(r)}\n${meta ? meta + '\n' : ''}\n${body}${note}`;
          })
          .join('\n\n');
        return { text: titled(title, text, true) };
      },
    },
    text: {
      label: 'Plain text',
      hint: 'Email, chat',
      build(rows, header, title) {
        const text = rows
          .map((r) =>
            [
              heading(r) + (r.released ? ` (released ${r.released})` : ''),
              ...lines(r),
              r.note ? 'Note: ' + r.note : '',
              r.url,
            ]
              .filter(Boolean)
              .join('\n'),
          )
          .join('\n\n');
        return { text: titled(title, text) };
      },
    },
    links: {
      label: 'Links',
      hint: 'Title with its address',
      build(rows) {
        const title = (r) => {
          const t = flat({ text: r.title || r.text });
          return `${r.id ? r.id + ' · ' : ''}WEBCON ${r.build}: ${t.length > 120 ? t.slice(0, 119).trimEnd() + '…' : t}`;
        };
        const html =
          rows.length === 1
            ? `<a href="${esc(rows[0].url)}">${esc(title(rows[0]))}</a>`
            : '<ul>' +
              rows.map((r) => `<li><a href="${esc(r.url)}">${esc(title(r))}</a></li>`).join('') +
              '</ul>';
        return {
          html,
          text: rows.map((r) => title(r) + (r.note ? '\nNote: ' + r.note : '') + '\n' + r.url).join('\n\n'),
        };
      },
    },
  };

  // ------------------------------------------------------------------------
  // Clipboard
  // ------------------------------------------------------------------------

  // Synchronous, within the click: a copy event that fills the clipboard itself.
  function copyNow({ html, text }) {
    let done = false;
    const fill = (event) => {
      if (html) event.clipboardData.setData('text/html', html);
      event.clipboardData.setData('text/plain', text);
      event.preventDefault();
      done = true;
    };
    document.addEventListener('copy', fill, { once: true });
    try {
      document.execCommand('copy');
    } catch (e) {}
    document.removeEventListener('copy', fill);
    return done;
  }
  // Content that is still loading: ClipboardItem takes it as a promise, so the
  // click still counts as the user's action (Safari needs that).
  async function copyLater(promise) {
    if (window.ClipboardItem && navigator.clipboard?.write) {
      const part = (type) =>
        promise.then((c) => new Blob([type === 'text/html' ? c.html || esc(c.text) : c.text], { type }));
      await navigator.clipboard.write([
        new ClipboardItem({ 'text/html': part('text/html'), 'text/plain': part('text/plain') }),
      ]);
      return true;
    }
    const content = await promise;
    if (copyNow(content)) return true;
    await navigator.clipboard.writeText(content.text);
    return true;
  }
  // rows: the entries, or a function returning them or a promise of them.
  async function copy(rows, format, anchor, title) {
    const header = headerRow();
    const withNotes = notesOn();
    // Notes are added here, for every way to copy (menu, phone sheet, report).
    const made = (list) =>
      FORMATS[format].build(
        list.map((r) => ({ ...r, note: withNotes && r.id ? notes.get(r.id) : '' })),
        header,
        title,
      );
    const label = (n) =>
      `Copied ${plural(n, 'entry', 'entries')}` +
      (format === 'table'
        ? ' as a table'
        : format === 'markdown'
          ? ' as Markdown'
          : format === 'links'
            ? ' as links'
            : '');
    try {
      const list = typeof rows === 'function' ? rows() : rows;
      if (Array.isArray(list)) {
        if (!copyNow(made(list))) await copyLater(Promise.resolve(made(list)));
        toast(label(list.length), anchor);
      } else {
        let count = 0;
        await copyLater(list.then((l) => ((count = l.length), made(l))));
        toast(label(count), anchor);
      }
    } catch (error) {
      toast('Copying did not work: ' + (error?.message || error), anchor, true);
    }
  }
  // Switches of the copy menu, both on until switched off.
  const setting = (key) => {
    try {
      return localStorage.getItem(key) !== 'off';
    } catch (e) {
      return true;
    }
  };
  const headerRow = () => setting(HEADER_KEY);
  const notesOn = () => setting(NOTES_COPY_KEY);
  // Read, or switch with a value (the action sheet on phones has no menu).
  function copyHeader(on) {
    if (on !== undefined)
      try {
        localStorage.setItem(HEADER_KEY, on ? 'on' : 'off');
      } catch (e) {}
    return headerRow();
  }
  function copyNotes(on) {
    if (on !== undefined)
      try {
        localStorage.setItem(NOTES_COPY_KEY, on ? 'on' : 'off');
      } catch (e) {}
    return notesOn();
  }

  // ------------------------------------------------------------------------
  // Popup menu and the short "Copied" note
  // ------------------------------------------------------------------------

  let openMenu = null;
  // A small menu next to its button: below it, or above when there is more
  // room there (the buttons in the bottom bar). It fades in; it stays between
  // the page header and the bottom bar and scrolls when it is too tall
  // (webconPlace, webcon-theme.js).
  function menu(button, build) {
    if (openMenu) {
      const same = openMenu.button === button;
      closeMenu();
      if (same) return;
    }
    const box = document.createElement('div');
    box.className = 'share-pop';
    box.setAttribute('role', 'menu');
    box.innerHTML = build();
    document.body.append(box);
    const place = () => webconPlace(box, button);
    place();
    // Content added later (the fields of the update report) places it again.
    if ('ResizeObserver' in window) {
      let size = '';
      new ResizeObserver(() => {
        const now = box.scrollWidth + 'x' + box.scrollHeight;
        if (now !== size && openMenu?.box === box) place();
        size = now;
      }).observe(box);
    }
    button.setAttribute('aria-expanded', 'true');
    openMenu = { box, button, place };
    if (!reduced())
      box.animate(
        [
          { opacity: 0, transform: `translateY(${box.classList.contains('up') ? 6 : -6}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 160, easing: 'cubic-bezier(.2,.8,.3,1)' },
      );
    const items = () => [...box.querySelectorAll('[role=menuitem], [role=menuitemcheckbox]')];
    box.addEventListener('keydown', (event) => {
      // The update report keeps its own keys: Tab moves between its fields.
      if (event.target.closest('.range-block')) return;
      const list = items(),
        i = list.indexOf(document.activeElement);
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        list[(i + (event.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length]?.focus();
      } else if (event.key === 'Tab') closeMenu();
    });
    if (matchMedia('(pointer: fine)').matches) items()[0]?.focus({ preventScroll: true });
    return box;
  }
  function closeMenu(focus) {
    window.__webconPanelClose?.();
    if (!openMenu) return;
    const { box, button } = openMenu;
    openMenu = null;
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus();
    if (reduced()) return box.remove();
    box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out' }).finished.then(
      () => box.remove(),
      () => box.remove(),
    );
  }
  document.addEventListener('pointerdown', (event) => {
    if (openMenu && !openMenu.box.contains(event.target) && !openMenu.button.contains(event.target))
      closeMenu();
  });
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && openMenu) {
        // An open list of builds closes first.
        if (event.target.closest?.('[role=combobox][aria-expanded=true]')) return;
        event.stopPropagation();
        closeMenu(true);
      }
    },
    true,
  );
  addEventListener('resize', () => openMenu?.place());
  addEventListener('scroll', () => openMenu?.place(), { passive: true });
  // The header folds and unfolds while the page scrolls: the room changes.
  document.addEventListener('DOMContentLoaded', () => {
    const header = document.querySelector('body > header');
    if (header && 'ResizeObserver' in window)
      new ResizeObserver(() => {
        openMenu?.place();
        notePanel?.place();
      }).observe(header);
  });

  let toastBox = null,
    toastTimer = 0;
  // "Copied ✓" over the button for a moment; read out by screen readers.
  // action: a button in it ({label, run}, e.g. Undo); it stays longer then.
  function toast(message, anchor, failed, action) {
    if (!toastBox) {
      toastBox = document.createElement('div');
      toastBox.className = 'share-toast';
      toastBox.setAttribute('role', 'status');
      toastBox.setAttribute('aria-live', 'polite');
      document.body.append(toastBox);
    }
    toastBox.textContent = (failed ? '' : '✓ ') + message;
    toastBox.classList.toggle('failed', Boolean(failed));
    toastBox.classList.toggle('has-action', Boolean(action));
    if (action) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = action.label;
      button.addEventListener('click', () => {
        toastBox.classList.remove('show');
        action.run();
      });
      toastBox.append(button);
    }
    // A hidden button (phones: behind the Actions button) stands in for its
    // nearest visible parent.
    let near = anchor && anchor.isConnected ? anchor : document.body;
    while (near !== document.body && !near.getClientRects().length) near = near.parentElement;
    const r = near.getBoundingClientRect();
    toastBox.classList.add('show');
    const w = toastBox.offsetWidth,
      h = toastBox.offsetHeight;
    const free = webconRoom();
    const top = r.top - h - 8 > free.top ? r.top - h - 8 : Math.min(Math.max(r.bottom + 8, free.top), free.bottom - h);
    toastBox.style.left = Math.max(free.left, Math.min(r.left + r.width / 2 - w / 2, free.right - w)) + 'px';
    toastBox.style.top = top + 'px';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastBox.classList.remove('show'), action ? 7000 : failed ? 4000 : 1800);
  }

  // Which builds are shown: all, a range or an update report. The same icon
  // stands for each of them everywhere (switch, chips, buttons).
  const MODES = {
    builds: { label: 'Builds', icon: '<path d="M12 3l9 4.5-9 4.5-9-4.5z"/><path d="M3 12l9 4.5 9-4.5"/><path d="M3 16.5L12 21l9-4.5"/>' },
    range: { label: 'Builds in range', icon: '<path d="M4 5v14M20 5v14M8 12h8M11 9l-3 3 3 3M13 9l3 3-3 3"/>' },
    report: { label: 'Update report', icon: '<path d="M4 17l5-5 4 4 7-8"/><path d="M15 8h5v5"/>' },
  };
  const modeIcon = (mode) => `<svg viewBox="0 0 24 24" aria-hidden="true">${MODES[mode].icon}</svg>`;
  const modeSwitch = (current) =>
    '<div class="mode-switch" role="group" aria-label="Which builds">' +
    Object.entries(MODES)
      .map(([key, m]) => `<button type="button" data-mode-of="${key}" aria-pressed="${key === current}">${modeIcon(key)}<span>${m.label}</span></button>`)
      .join('') +
    '</div>';
  // Builds looked at while a range or a report still applies (mode): it says
  // so. The overview has a button to show them there, the entry pages one that
  // only ends the range or the report.
  const buildsNote = (mode) => `<p class="builds-note">${mode === 'report' ? 'The update report is still open.' : 'The range still applies.'}</p>`;
  const allBuilds = (mode) =>
    `${buildsNote(mode)}<div class="panel-buttons"><button type="button" class="panel-btn primary" data-show-builds></button></div>`;
  const endMode = (mode) =>
    `<div class="builds-end">${buildsNote(mode)}<button type="button" class="panel-btn" data-end-mode>${mode === 'report' ? 'Close report' : 'Delete range'}</button></div>`;
  // A button that cannot do anything right now looks the same everywhere
  // (webcon-share.css) and still answers: its reason (why) is its tooltip and,
  // tapped, a short hint. Without a reason the button works again.
  function setOff(button, why) {
    if (why) {
      button.setAttribute('aria-disabled', 'true');
      button.title = why;
    } else button.removeAttribute('aria-disabled');
  }
  document.addEventListener(
    'click',
    (event) => {
      const button = event.target.closest?.(':is(button, .nav-btn)[aria-disabled="true"]');
      if (!button) return;
      // A build still being typed counts first: the button may work then.
      button.closest('.range-block')?.settle();
      if (button.getAttribute('aria-disabled') !== 'true') return;
      event.preventDefault();
      event.stopPropagation();
      if (button.title) toast(button.title, button, true);
    },
    true,
  );

  const compareBuilds = (a, b) => {
    const x = a.split('.').map(Number),
      y = b.split('.').map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
    return 0;
  };
  // A build field: a text field with the builds below it. Opened (focus or
  // tap) it lists every option, the current one marked and in view; typing
  // narrows them to the builds that start with what was typed. A complete
  // build applies at once, also a pasted one.
  // options: [{ value, text, label }], text for the field, label for the list.
  let buildFields = 0;
  function buildField({ text, ariaLabel, options, get, set }) {
    const id = 'build-field-' + ++buildFields;
    const input = document.createElement('input');
    input.type = 'text';
    input.autocomplete = 'off';
    input.spellcheck = false;
    for (const [name, value] of Object.entries({
      autocapitalize: 'off',
      role: 'combobox',
      'aria-autocomplete': 'list',
      'aria-expanded': 'false',
      'aria-controls': id,
      'aria-label': ariaLabel,
    }))
      input.setAttribute(name, value);
    input.title = 'Type or paste a build number, or pick one from the list';
    const list = document.createElement('ul');
    list.className = 'range-suggest';
    list.id = id;
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', ariaLabel);
    list.hidden = true;
    let active = -1,
      found = [];
    // Until something is typed, the list holds every option.
    let typing = false;
    const typed = () => input.value.trim().toLowerCase();
    const matching = () => options.filter((o) => o.text.toLowerCase().startsWith(typed()));
    const current = () => options.find((o) => o.value === get());
    const paint = () => {
      input.value = current()?.text ?? get();
      input.removeAttribute('aria-invalid');
    };
    const mark = (index) => {
      const items = list.children;
      active = items.length ? Math.max(0, Math.min(index, items.length - 1)) : -1;
      [...items].forEach((item, i) => item.classList.toggle('active', i === active));
      if (active < 0) input.removeAttribute('aria-activedescendant');
      else {
        input.setAttribute('aria-activedescendant', items[active].id);
        items[active].scrollIntoView({ block: 'nearest' });
      }
    };
    const show = () => {
      found = typing ? matching() : options;
      const now = get();
      let selected = null;
      list.replaceChildren(
        ...found.map((option, i) => {
          const item = document.createElement('li');
          item.id = id + '-' + i;
          item.setAttribute('role', 'option');
          item.setAttribute('aria-selected', String(option.value === now));
          if (option.value === now) selected = item;
          item.textContent = option.label || option.text;
          // A click: a tap, not a swipe that scrolls the list.
          item.addEventListener('click', () => {
            apply(option);
            // Touch screens: picked, so the keyboard goes away.
            if (matchMedia('(pointer: coarse)').matches) input.blur();
          });
          return item;
        }),
      );
      list.hidden = !found.length;
      input.setAttribute('aria-expanded', String(!list.hidden));
      active = -1;
      input.removeAttribute('aria-activedescendant');
      // The current build in view, without moving the page.
      if (selected && !typing) list.scrollTop = selected.offsetTop - (list.clientHeight - selected.offsetHeight) / 2;
      if (!list.hidden) list.scrollIntoView({ block: 'nearest' });
    };
    const hide = () => {
      typing = false;
      list.hidden = true;
      input.setAttribute('aria-expanded', 'false');
      input.removeAttribute('aria-activedescendant');
    };
    const apply = (option) => {
      hide();
      if (option.value !== get()) set(option.value);
      // The other build may have been swapped with this one.
      paint();
    };
    // Applies what is in the field: a known build, or a start that fits only
    // one. Empty puts back what was there.
    const commit = () => {
      if (!typing) return hide();
      const hits = matching(),
        exact = hits.find((o) => o.text.toLowerCase() === typed());
      if (!typed()) {
        hide();
        paint();
      } else if (exact || hits.length === 1) apply(exact || hits[0]);
      else {
        hide();
        typing = true;
        input.setAttribute('aria-invalid', 'true');
      }
    };
    const open = () => {
      if (!list.hidden) return;
      show();
      // Typing replaces what is there.
      if (!typing) setTimeout(() => document.activeElement === input && !typing && input.select());
    };
    input.addEventListener('focus', open);
    // Tapping the focused field again opens the list again.
    input.addEventListener('click', open);
    input.addEventListener('input', () => {
      input.removeAttribute('aria-invalid');
      typing = true;
      const hits = matching();
      // Complete, and nothing longer starts with it: nothing left to type.
      if (hits.length === 1 && hits[0].text.toLowerCase() === typed()) return apply(hits[0]);
      show();
    });
    input.addEventListener('paste', () =>
      setTimeout(() => {
        const exact = options.find((o) => o.text.toLowerCase() === typed());
        if (exact) apply(exact);
      }),
    );
    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault();
        if (list.hidden) open();
        if (active < 0) active = found.findIndex((o) => o.value === get());
        mark(active + (event.key === 'ArrowDown' ? 1 : -1));
      } else if (event.key === 'Enter') {
        event.preventDefault();
        if (active >= 0 && !list.hidden) apply(found[active]);
        else commit();
      } else if (event.key === 'Escape' && !list.hidden) {
        event.preventDefault();
        event.stopPropagation();
        hide();
        paint();
      }
    });
    input.addEventListener('blur', () => {
      commit();
      input.dispatchEvent(new CustomEvent('settled', { bubbles: true }));
    });
    const label = document.createElement('label');
    label.className = 'range-field';
    label.append(text, input);
    // What is being typed or does not fit stays, unless all is painted anew.
    const repaint = (anew) => {
      if (anew) typing = false;
      if (anew || !(typing || input.hasAttribute('aria-invalid'))) paint();
    };
    return { label, input, list, commit, paint: repaint };
  }
  // The builds of a range or of an update report: two fields, whether the
  // first build counts, and the buttons (left ends it, only while it applies;
  // right applies). The same block in the build filter, in the build panel of
  // the entry pages and in the popup of Update report.
  // kind: 'range' | 'report'; builds: all, newest first; get(): the values
  // shown { from, to, includeFrom }, from '' = oldest, to '' = newest;
  // saved(): the values that apply, or null; change(values), apply(values) and
  // end() are called from the fields and buttons.
  function rangeBlock({ kind, builds, get, saved, change, apply, end }) {
    const report = kind === 'report';
    const oldest = builds[builds.length - 1],
      newest = builds[0];
    // From the oldest build on, included, is no limit; without it the range
    // starts after the oldest build.
    const resolve = ({ from, to, includeFrom }) =>
      report
        ? { from, to: to || newest, includeFrom: Boolean(includeFrom) }
        : !from || from === oldest
          ? includeFrom
            ? { from: '', to, includeFrom: true }
            : { from: oldest, to, includeFrom: false }
          : { from, to, includeFrom: Boolean(includeFrom) };
    const same = (a, b) => a.from === b.from && a.to === b.to && a.includeFrom === b.includeFrom;
    const plain = builds.map((b) => ({ value: b, text: b }));
    const field = (key, text, end) =>
      buildField({
        text,
        ariaLabel: report ? text + ' build' : key === 'from' ? 'Range start build' : 'Range end build',
        options: report ? plain : [end, ...plain],
        get: () => get()[key] || (report ? newest : ''),
        set: (build) => {
          const before = get(),
            next = { ...before, [key]: build };
          if (next.from && next.to && compareBuilds(next.from, next.to) > 0) [next.from, next.to] = [next.to, next.from];
          // Another start build is part of a range, not of an update report
          // (the installed build), unless changed afterwards.
          if (next.from !== before.from) next.includeFrom = !report;
          change(next);
          paint();
        },
      });
    const from = field('from', report ? 'Installed' : 'From', { value: '', text: 'Oldest', label: `Oldest (${oldest})` }),
      to = field('to', report ? 'Target' : 'To', { value: '', text: 'Newest', label: `Newest (${newest})` });
    from.input.dataset.range = 'from';
    to.input.dataset.range = 'to';
    const el = document.createElement('div');
    el.className = 'range-block';
    el.dataset.kind = kind;
    const include = document.createElement('label');
    include.className = 'range-include';
    include.innerHTML = `<input type="checkbox" data-range="includeFrom"> Include ${report ? 'installed' : 'start'} build`;
    const check = include.querySelector('input');
    check.addEventListener('change', () => {
      change({ ...get(), includeFrom: check.checked });
      paint();
    });
    const buttons = document.createElement('div');
    buttons.className = 'panel-buttons';
    buttons.innerHTML = `<button type="button" class="panel-btn" data-end>${report ? 'Close report' : 'Delete range'}</button><button type="button" class="panel-btn primary" data-apply></button>`;
    const [left, right] = buttons.children;
    function why() {
      if (el.querySelector('[aria-invalid]')) return 'Pick a build from the list';
      const now = resolve(get()),
        old = saved();
      if (report && now.from === now.to) return 'Pick two different builds';
      if (old && same(now, resolve(old))) return report ? 'Change a build first' : 'Change the range first';
      if (!report && !now.from && !now.to) return 'This range covers all builds';
      if (!report && !builds.some((b) => (!now.to || compareBuilds(b, now.to) <= 0) && (!now.from || compareBuilds(b, now.from) >= (now.includeFrom ? 0 : 1))))
        return 'No build in this range';
      return '';
    }
    function paint(anew) {
      from.paint(anew);
      to.paint(anew);
      check.checked = Boolean(get().includeFrom);
      const on = Boolean(saved());
      left.hidden = !on;
      right.textContent = report ? (on ? 'Change report' : 'Open update report') : 'Apply range';
      const reason = why();
      right.title = right.textContent;
      setOff(right, reason);
    }
    // The buttons take what is typed first; the field keeps the focus until
    // then, so nothing moves under the finger.
    buttons.addEventListener('mousedown', (event) => event.preventDefault());
    el.settle = () => {
      for (const f of [from, to]) f.commit();
      paint();
      if (el.contains(document.activeElement)) document.activeElement.blur();
    };
    buttons.addEventListener('click', el.settle, true);
    left.addEventListener('click', () => end());
    right.addEventListener('click', () => !why() && apply(resolve(get())));
    // A list closes when its field is left; pressing in it keeps the field.
    for (const f of [from, to]) f.list.addEventListener('mousedown', (event) => event.preventDefault());
    el.addEventListener('settled', () => paint());
    el.append(from.label, to.label, from.list, to.list, include, buttons);
    paint();
    return { el, paint, value: () => resolve(get()), changed: () => !why() };
  }
  // Leaving a build field folds its list, which moves everything around it.
  // Pressing something else in the same panel keeps the field until the click
  // has arrived, so nothing moves away under the finger.
  const leavesField = (event) => {
    const field = document.activeElement?.closest?.('.range-block [role=combobox]');
    const target = event.target.closest?.('button, a, label');
    if (!field || !target || target.contains(field) || target.querySelector('[role=combobox]')) return null;
    return field.closest('.nav-menu, .choices, .share-pop')?.contains(target) ? field : null;
  };
  document.addEventListener('mousedown', (event) => leavesField(event) && event.preventDefault(), true);
  document.addEventListener(
    'click',
    (event) => {
      const field = leavesField(event);
      if (field) setTimeout(() => field.blur());
    },
    true,
  );
  // A phone's keyboard covers the lower part of the window: while a build
  // field has the focus, its panel moves up onto the keyboard and scrolls
  // inside the room that is left.
  if (window.visualViewport) {
    let lifted = null;
    const lift = () => {
      openMenu?.place();
      const field = document.activeElement?.closest?.('.range-block [role=combobox]');
      const panel = field?.closest('.nav-menu, .filters.open');
      if (lifted && lifted !== panel) {
        lifted.style.translate = lifted.style.maxHeight = '';
        lifted.classList.remove('on-keyboard');
        lifted = null;
      }
      if (!panel) return;
      const vv = visualViewport;
      panel.style.translate = '';
      const over = panel.getBoundingClientRect().bottom - (vv.offsetTop + vv.height);
      if (innerHeight - vv.height < 120 || over <= 0) {
        panel.style.maxHeight = '';
        panel.classList.remove('on-keyboard');
        return;
      }
      lifted = panel;
      panel.classList.add('on-keyboard');
      panel.style.translate = `0 ${-over}px`;
      panel.style.maxHeight = vv.height - 8 + 'px';
      const list = document.getElementById(field.getAttribute('aria-controls'));
      (list && !list.hidden ? list : field).scrollIntoView({ block: 'nearest' });
    };
    for (const type of ['resize', 'scroll']) visualViewport.addEventListener(type, lift);
    document.addEventListener('focusin', lift);
    document.addEventListener('focusout', () => setTimeout(lift, 60));
  }

  // Asks before something is lost: a title, lines of text, an optional
  // checkbox (keep, with a note while it is off) and two buttons, cancel left.
  // Resolves with { ok, keep }, or null when closed without a choice (Esc).
  function ask({ title, lines = [], keep, cancel = 'Cancel', ok }) {
    return new Promise((resolve) => {
      const box = document.createElement('dialog');
      box.className = 'share-ask';
      box.setAttribute('role', 'alertdialog');
      box.setAttribute('aria-label', title);
      box.innerHTML =
        `<h2>${esc(title)}</h2>` +
        lines
          .filter(Boolean)
          .map((line) => `<p>${esc(line)}</p>`)
          .join('') +
        (keep
          ? `<label><input type="checkbox"${keep.checked ? ' checked' : ''}> ${esc(keep.label)}</label><p class="ask-note"${keep.checked ? ' hidden' : ''}>${esc(keep.note)}</p>`
          : '') +
        `<div class="panel-buttons"><button type="button" class="panel-btn" data-no>${esc(cancel)}</button><button type="button" class="panel-btn primary" data-ok>${esc(ok)}</button></div>`;
      const check = box.querySelector('input');
      check?.addEventListener('change', () => (box.querySelector('.ask-note').hidden = check.checked));
      let answer = null;
      const done = (value) => {
        answer = value;
        box.close();
      };
      box.querySelector('[data-no]').addEventListener('click', () => done({ ok: false }));
      box.querySelector('[data-ok]').addEventListener('click', () => done({ ok: true, keep: !check || check.checked }));
      // The page below (open panels, keys) does not react to the question.
      for (const type of ['pointerdown', 'keydown', 'click']) box.addEventListener(type, (event) => event.stopPropagation());
      box.addEventListener('close', () => {
        box.remove();
        resolve(answer);
      });
      document.body.append(box);
      // No button is marked at first: the question itself has the focus, Enter
      // takes the right button.
      box.tabIndex = -1;
      box.autofocus = true;
      box.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' && event.target === box) box.querySelector('[data-ok]').click();
      });
      box.showModal();
      box.focus();
    });
  }

  // The copy menu: one item per format, and whether tables get a header row.
  // count: number of entries, or a text for the menu head.
  // The formats and the two switches of the copy menu, as menu items.
  const copyCheck = (key, on, label) =>
    `<label class="share-check" data-check="${key}" role="menuitemcheckbox" aria-checked="${on}" tabindex="-1"><input type="checkbox"${on ? ' checked' : ''} tabindex="-1"> ${label}</label>`;
  const copyItems = () =>
    Object.entries(FORMATS)
      .map(
        ([key, f]) =>
          `<button type="button" role="menuitem" data-format="${key}"><b>${esc(f.label)}</b><span>${esc(f.hint)}</span></button>`,
      )
      .join('') +
    '<div class="share-head share-sub">Copy options</div>' +
    copyCheck('header', headerRow(), 'Table with header row') +
    copyCheck('notes', notesOn(), 'Include my notes');
  function wireCopy(box, rows, button, title) {
    box.querySelectorAll('[data-format]').forEach((item) =>
      item.addEventListener('click', () => {
        closeMenu(true);
        copy(rows, item.dataset.format, button, title);
      }),
    );
    box.querySelectorAll('.share-check').forEach((label) => {
      const input = label.querySelector('input');
      const key = label.dataset.check === 'notes' ? NOTES_COPY_KEY : HEADER_KEY;
      const set = (on) => {
        input.checked = on;
        label.setAttribute('aria-checked', String(on));
        try {
          localStorage.setItem(key, on ? 'on' : 'off');
        } catch (e) {}
      };
      input.addEventListener('change', () => set(input.checked));
      label.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          set(!input.checked);
        }
      });
    });
  }
  function copyMenu(button, rows, head, title) {
    const box = menu(button, () => (head ? `<div class="share-head">${esc(head)}</div>` : '') + copyItems());
    if (!box) return;
    wireCopy(box, rows, button, title);
  }


  // ------------------------------------------------------------------------
  // Share
  // ------------------------------------------------------------------------

  const apple = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  const TARGETS = [
    {
      name: 'LinkedIn',
      href: (s) => 'https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(s.url),
    },
    {
      name: 'X',
      href: (s) =>
        'https://x.com/intent/tweet?text=' +
        encodeURIComponent(s.title) +
        '&url=' +
        encodeURIComponent(s.url),
    },
    {
      name: 'Bluesky',
      href: (s) => 'https://bsky.app/intent/compose?text=' + encodeURIComponent(s.title + ' ' + s.url),
    },
    { name: 'WhatsApp', href: (s) => 'https://wa.me/?text=' + encodeURIComponent(s.title + ' ' + s.url) },
    {
      name: 'Telegram',
      href: (s) =>
        'https://t.me/share/url?url=' + encodeURIComponent(s.url) + '&text=' + encodeURIComponent(s.title),
    },
    { name: 'Messages', apple: true, href: (s) => 'sms:?&body=' + encodeURIComponent(s.title + ' ' + s.url) },
    {
      name: 'Email',
      href: (s) =>
        'mailto:?subject=' +
        encodeURIComponent(s.title) +
        '&body=' +
        encodeURIComponent((s.text ? s.text + '\n\n' : '') + s.url),
    },
  ];
  // Phones and tablets: the system's share sheet (WhatsApp, Signal, iMessage,
  // Mail and every other app there). Elsewhere a menu with the usual
  // services, the system sheet where the browser has one, and Copy link.
  function share(button, data) {
    const s = typeof data === 'function' ? data() : data;
    const native = navigator.share && (!navigator.canShare || navigator.canShare({ url: s.url }));
    if (native && matchMedia('(pointer: coarse)').matches) {
      navigator.share({ title: s.title, text: s.title, url: s.url }).catch(() => {});
      return;
    }
    const box = menu(
      button,
      () =>
        TARGETS.filter((t) => !t.apple || apple)
          .map(
            (t) =>
              `<a role="menuitem" href="${esc(t.href(s))}" target="_blank" rel="noopener noreferrer">${esc(t.name)}</a>`,
          )
          .join('') +
        (native
          ? '<button type="button" role="menuitem" data-native>More…<span>System share sheet (Signal, Messages, …)</span></button>'
          : '') +
        '<button type="button" role="menuitem" data-link><b>Copy link</b></button>',
    );
    if (!box) return;
    box.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => closeMenu()));
    box.querySelector('[data-native]')?.addEventListener('click', () => {
      closeMenu(true);
      navigator.share({ title: s.title, text: s.title, url: s.url }).catch(() => {});
    });
    box.querySelector('[data-link]').addEventListener('click', () => {
      closeMenu(true);
      if (copyNow({ html: `<a href="${esc(s.url)}">${esc(s.title)}</a>`, text: s.url }))
        toast('Link copied', button);
      else
        navigator.clipboard.writeText(s.url).then(
          () => toast('Link copied', button),
          (e) => toast('Copying did not work: ' + e.message, button, true),
        );
    });
  }

  // ------------------------------------------------------------------------
  // Saved entries (this browser only)
  // ------------------------------------------------------------------------

  const savedListeners = new Set();
  const saved = {
    ids() {
      try {
        const list = JSON.parse(localStorage.getItem(SAVED_KEY) || '[]');
        return Array.isArray(list) ? list.filter((id) => ID_PATTERN.test(id)) : [];
      } catch (e) {
        return [];
      }
    },
    has(id) {
      return saved.ids().includes(id);
    },
    write(list) {
      try {
        localStorage.setItem(SAVED_KEY, JSON.stringify([...new Set(list)]));
      } catch (e) {
        return false;
      }
      savedListeners.forEach((listener) => listener());
      return true;
    },
    // Adds or removes one entry; returns whether it is saved now.
    toggle(id) {
      const list = saved.ids();
      const on = !list.includes(id);
      saved.write(on ? [...list, id] : list.filter((x) => x !== id));
      return on;
    },
    add(ids) {
      return saved.write([...saved.ids(), ...ids.filter((id) => ID_PATTERN.test(id))]);
    },
    clear() {
      return saved.write([]);
    },
    onChange(listener, until) {
      savedListeners.add(listener);
      until?.addEventListener('abort', () => savedListeners.delete(listener));
    },
  };
  // Another tab changed the list.
  addEventListener('storage', (event) => {
    if (event.key === SAVED_KEY) savedListeners.forEach((listener) => listener());
  });
  // ?list=WCE-27-0042,WCE-27-0107: the IDs, valid ones only, in their order.
  const parseList = (value) =>
    [
      ...new Set(
        String(value || '')
          .toUpperCase()
          .split(/[\s,;]+/)
          .filter((id) => ID_PATTERN.test(id)),
      ),
    ];

  // ------------------------------------------------------------------------
  // Notes (this browser only)
  // ------------------------------------------------------------------------

  // { "WCE-27-0042": { "text": "…", "updated": "2026-12-18T09:00:00.000Z" } }
  const noteListeners = new Set();
  const notes = {
    all() {
      try {
        const map = JSON.parse(localStorage.getItem(NOTES_KEY) || '{}');
        if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
        const clean = {};
        for (const [id, note] of Object.entries(map))
          if (ID_PATTERN.test(id) && note && typeof note.text === 'string' && note.text.trim())
            clean[id] = { text: note.text, updated: String(note.updated || '') };
        return clean;
      } catch (e) {
        return {};
      }
    },
    get(id) {
      return notes.all()[id]?.text || '';
    },
    ids() {
      return Object.keys(notes.all());
    },
    write(map) {
      try {
        if (Object.keys(map).length) localStorage.setItem(NOTES_KEY, JSON.stringify(map));
        else localStorage.removeItem(NOTES_KEY);
      } catch (e) {
        return false;
      }
      noteListeners.forEach((listener) => listener());
      return true;
    },
    // An empty text removes the note.
    set(id, text) {
      if (!ID_PATTERN.test(id)) return false;
      const map = notes.all();
      const value = String(text || '').slice(0, NOTE_MAX);
      if (map[id]?.text === value) return true;
      if (value.trim()) map[id] = { text: value, updated: new Date().toISOString() };
      else delete map[id];
      return notes.write(map);
    },
    onChange(listener, until) {
      noteListeners.add(listener);
      until?.addEventListener('abort', () => noteListeners.delete(listener));
    },
    // A file to keep or to open on another device.
    exportFile() {
      const map = notes.all();
      if (!Object.keys(map).length) return 0;
      const sorted = Object.fromEntries(Object.keys(map).sort().map((id) => [id, map[id]]));
      const file = { format: 'webcon-notes', version: 1, exported: new Date().toISOString(), notes: sorted };
      const blob = new Blob([JSON.stringify(file, null, 2) + '\n'], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'webcon-notes-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
      return Object.keys(sorted).length;
    },
    // Merges a file into the notes here: per entry the newer note wins.
    // Returns { added, updated, kept } or throws on a file that is no notes file.
    importText(text) {
      let file;
      try {
        file = JSON.parse(text);
      } catch (e) {
        throw new Error('not a notes file');
      }
      const incoming = file && file.format === 'webcon-notes' ? file.notes : null;
      if (!incoming || typeof incoming !== 'object') throw new Error('not a notes file');
      const map = notes.all();
      const result = { added: 0, updated: 0, kept: 0 };
      for (const [id, note] of Object.entries(incoming)) {
        if (!ID_PATTERN.test(id) || !note || typeof note.text !== 'string' || !note.text.trim()) continue;
        const value = { text: note.text.slice(0, NOTE_MAX), updated: String(note.updated || '') };
        const mine = map[id];
        if (!mine) result.added++;
        else if (mine.text === value.text) {
          result.kept++;
          continue;
        } else if (value.updated > mine.updated) result.updated++;
        else {
          result.kept++;
          continue;
        }
        map[id] = value;
      }
      if (result.added || result.updated) notes.write(map);
      return result;
    },
    // Opens the file picker and imports the file chosen; resolves with the
    // result, or null when nothing was chosen.
    pickAndImport() {
      return new Promise((resolve, reject) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.addEventListener('change', () => {
          const file = input.files[0];
          if (!file) return resolve(null);
          file.text().then((text) => {
            try {
              resolve(notes.importText(text));
            } catch (e) {
              reject(e);
            }
          }, reject);
        });
        input.click();
      });
    },
  };
  addEventListener('storage', (event) => {
    if (event.key === NOTES_KEY) noteListeners.forEach((listener) => listener());
  });
  // "Imported 3 notes, 1 updated" and the like.
  function importSummary(result) {
    if (!result.added && !result.updated)
      return result.kept ? 'Nothing new: your notes are up to date' : 'The file has no notes';
    return [
      result.added ? 'Imported ' + plural(result.added, 'note', 'notes') : '',
      result.updated ? plural(result.updated, 'note', 'notes') + ' updated' : '',
      result.kept ? plural(result.kept, 'note', 'notes') + ' kept' : '',
    ]
      .filter(Boolean)
      .join(', ')
      .replace(/^./, (c) => c.toUpperCase());
  }

  // ------------------------------------------------------------------------
  // Reading through results
  // ------------------------------------------------------------------------

  // paths: the entry pages (location.pathname) in reading order; back: the
  // search page with its filters. rows (same order): id (the pick key of the
  // search page), b build, c category / component, t title, for the outline of
  // the results, Select and the build steps; q the search, to mark it; at the
  // position read last ("Continue reading" on the search page).
  // The list can hold thousands of entries (Read all): it is written once and
  // parsed once per page. What changes while reading (at: where it stands,
  // paused, stale) is kept beside it.
  function saveHits(paths, back, { at, paused, stale, ...extra } = {}) {
    try {
      sessionStorage.setItem(HITS_KEY, JSON.stringify({ back, paths, ...extra }));
      sessionStorage.setItem(STATE_KEY, JSON.stringify({ at, paused, stale }));
      return true;
    } catch (e) {
      return false;
    }
  }
  function saveState(state) {
    try {
      sessionStorage.setItem(STATE_KEY, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(STATE_KEY)), ...state }));
    } catch (e) {}
  }
  // Parsed anew only when the stored text changed (also by another script).
  const parsed = new Map();
  function stored(key) {
    const text = sessionStorage.getItem(key);
    if (parsed.get(key)?.text !== text) parsed.set(key, { text, value: JSON.parse(text) });
    return parsed.get(key).value;
  }
  function loadHits() {
    try {
      const hits = stored(HITS_KEY);
      return hits && Array.isArray(hits.paths) ? { ...hits, ...stored(STATE_KEY) } : null;
    } catch (e) {
      return null;
    }
  }
  // The address of an entry page in the results: a build range of the
  // current page goes along (the entry navigation keeps it), and ?read=1.
  function hitHref(path) {
    const query = new URLSearchParams();
    const here = new URLSearchParams(location.search);
    for (const key of ['from', 'to', 'include', 'report']) if (here.get(key)) query.set(key, here.get(key));
    query.set('read', '1');
    return path + '?' + query;
  }
  // The selection of this tab (build|key per entry, as the search page
  // keys them): ticked in every overview, Select on the entry pages. Kept
  // until the tab is closed.
  const PICKED_KEY = 'webconPicked';
  const picks = {
    read() {
      try {
        const kept = stored(PICKED_KEY);
        return kept && Array.isArray(kept.ids) ? [...kept.ids] : [];
      } catch (e) {
        return [];
      }
    },
    write(ids) {
      try {
        if (ids.length) sessionStorage.setItem(PICKED_KEY, JSON.stringify({ ids }));
        else sessionStorage.removeItem(PICKED_KEY);
      } catch (e) {}
    },
  };
  const selectionOnly = (hits) => Boolean(hits) && hits.kind === 'selected' && Array.isArray(hits.rows) && hits.rows.length === hits.paths.length;
  // The list being read is the selection: entries deselected meanwhile drop
  // out of it (on the next page, the entry itself stays open until then).
  function currentHits() {
    const hits = loadHits();
    if (!selectionOnly(hits)) return hits;
    const ids = new Set(picks.read());
    // The entry open here stays in its place although it is not selected:
    // the arrows lead to its selected neighbours, and it drops out after that.
    const here = (i) => hits.paths[i] === location.pathname;
    const keep = hits.rows.map((r, i) => (ids.has(r.id) || here(i) ? i : -1)).filter((i) => i >= 0);
    const selected = hits.rows.filter((r) => ids.has(r.id)).length;
    if (keep.length === hits.rows.length && selected) return hits;
    if (!selected) {
      try {
        sessionStorage.removeItem(HITS_KEY);
      } catch (e) {}
      return null;
    }
    const { back, paths, at, ...extra } = hits;
    saveHits(
      keep.map((i) => paths[i]),
      back,
      { ...extra, rows: keep.map((i) => hits.rows[i]), src: hits.src },
    );
    return loadHits();
  }
  // The builds of a list in the reading order chosen (window.__webconOrder,
  // MENU_SCRIPT in webcon_render.py); inside a build the order stays. Lists
  // sorted in another way, or of a single build, stay as they are.
  const byBuild = (hits) =>
    Boolean(hits?.order && Array.isArray(hits.rows) && hits.rows.length === hits.paths.length && new Set(hits.rows.map((r) => r.b)).size > 1);
  function inOrder(hits) {
    if (!byBuild(hits) || !window.__webconOrder) return hits;
    const { rows, paths } = hits;
    if (compareBuilds(rows[0].b, rows[rows.length - 1].b) < 0 === window.__webconOrder.up()) return hits;
    const runs = new Map();
    rows.forEach((r, i) => (runs.has(r.b) ? runs.get(r.b).push(i) : runs.set(r.b, [i])));
    const turned = [...runs.values()].reverse().flat();
    return { ...hits, rows: turned.map((i) => rows[i]), paths: turned.map((i) => paths[i]) };
  }
  // The range changed in Build: the search runs again on the list page and
  // comes back to this entry (webconResume).
  function resumeList() {
    const hits = loadHits();
    if (!hits?.stale || !hits.back) return false;
    try {
      sessionStorage.setItem('webconResume', location.pathname);
    } catch (e) {
      return false;
    }
    location.href = hits.back;
    return true;
  }
  // Reads the selection from an entry page, starting here: this entry keeps
  // its place in it even when it is not selected. The catalog says what the
  // entries are.
  async function readSelection(anchor) {
    const ids = new Set(picks.read());
    if (!ids.size) return toast('Select entries to read them', anchor, true);
    const root = new URL('../../../', location.href);
    try {
      const response = await fetch(new URL('catalog.json', root));
      if (!response.ok) throw new Error('HTTP ' + response.status);
      const rows = (await response.json()).filter((x) => ids.has(x.id) || new URL(x.html, root).pathname === location.pathname);
      if (!rows.some((x) => ids.has(x.id))) throw new Error('not in the list any more');
      const up = window.__webconOrder?.up() ? 1 : -1;
      rows.sort((a, b) => up * compareBuilds(a.build, b.build));
      const paths = rows.map((x) => new URL(x.html, root).pathname);
      saveHits(paths, window.webconListBack?.()?.href || root.href, {
        rows: rows.map((x) => ({
          id: x.id,
          b: x.build,
          c: [x.category, x.component].filter(Boolean).join(' / '),
          t: String(x.title || '').slice(0, 110),
        })),
        q: '',
        kind: 'selected',
        order: true,
        src: { filters: [] },
      });
      goTo(hitHref(location.pathname));
    } catch (error) {
      toast('Could not open the selection: ' + (error?.message || error), anchor, true);
    }
  }
  // Words for the search marks: the parts of a % wildcard search.
  function searchWords(q) {
    q = String(q || '').trim();
    if (!q || /^WCE-\d*-?\d*$/i.test(q)) return [];
    return q
      .split('%')
      .map((w) => w.trim())
      .filter((w) => w.length > 1);
  }
  // Marks the search in the text of the entry (not in its buttons and links
  // above, nor in the footer).
  function markSearch(words) {
    const panel = document.querySelector('.entry-panel');
    if (!panel || !words.length) return;
    const pattern = new RegExp(words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
    const skip = 'h2.entry-meta, .also-in, .disclaimer, footer, script, style, button, mark, .webcon-disclaimer';
    const walker = document.createTreeWalker(panel, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node.parentElement.closest(skip) || !node.nodeValue.trim() ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const text = node.nodeValue;
      pattern.lastIndex = 0;
      if (!pattern.test(text)) continue;
      pattern.lastIndex = 0;
      const fragment = document.createDocumentFragment();
      let at = 0;
      for (const match of text.matchAll(pattern)) {
        fragment.append(text.slice(at, match.index));
        const mark = document.createElement('mark');
        mark.className = 'hit-mark';
        mark.textContent = match[0];
        fragment.append(mark);
        at = match.index + match[0].length;
      }
      fragment.append(text.slice(at));
      node.replaceWith(fragment);
    }
  }

  const HIT_ICONS = {
    // A search or filters narrow the list.
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 7.6h.01"/>',
    first: '<path d="M6 5v14"/><path d="M18 6l-7 6 7 6"/>',
    prev: '<path d="M15 6l-6 6 6 6"/>',
    next: '<path d="M9 6l6 6-6 6"/>',
    last: '<path d="M18 5v14"/><path d="M6 6l7 6-7 6"/>',
    // « »: a build back or on, as in the build navigation (webcon_render.py).
    'older-release': '<path d="M12 6l-6 6 6 6"/><path d="M19 6l-6 6 6 6"/>',
    'newer-release': '<path d="M5 6l6 6-6 6"/><path d="M12 6l6 6-6 6"/>',
    back: '<path d="M14 6l-6 6 6 6"/>',
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/><path d="M10 20v-5h4v5"/>',
    more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    box: '<rect x="4" y="4" width="16" height="16" rx="3"/>',
    ticked: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.5l3 3 5-6"/>',
    // The two ways through the entries: the build (a page) and the list read
    // one after another (an open book, as on Read in the search page).
    build: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    book: '<path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z"/><path d="M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/>',
  };
  const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${HIT_ICONS[name] || MODES[name]?.icon || HIT_ICONS.list}</svg>`;
  // Build on an entry page keeps the reading line on the entries of the list
  // (paused: the navigation goes through the build). Reading again, or the
  // list page opened again, ends that.
  function pauseHits(on) {
    const hits = loadHits();
    if (!hits || Boolean(hits.paused) === on) return;
    saveState({ paused: on });
  }
  // The first row of the entry navigation, on every entry page:
  //   🏠  all builds;
  //   ‹≡  back to the list (Esc) while there is one, else all builds of the year;
  //   ☐   Select: this entry in the selection (one per tab, with or without
  //       a list), with the number selected;
  //   the build with the build panel (webcon_render.py);
  //   ⋯   the entry's actions (its buttons below the title, and Copy);
  //   Build | Results: the two ways through the entries (R switches);
  //       Results only with a list.
  function footerBar(nav, list, actions) {
    const { build: buildName } = nav.querySelector('.nav-menu').dataset;
    // 🏠 opens a clean overview: no search, filters, range or selection.
    const home = new URL('../../../', location.href).href;
    const word = list ? (list.selection ? 'Selection' : 'Results') : 'Results';
    const bar = document.createElement('div');
    bar.className = 'nav-hits';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', list ? 'Reading a list' : 'Entry');
    bar.innerHTML =
      `<a class="hit-home" data-clean href="${esc(home)}" aria-label="All builds" title="All builds">${svg('home')}<span class="hit-label">All builds</span></a>` +
      `<a class="hit-back">${svg('back')}${svg('list')}<span class="hit-label"></span></a>` +
      `<button type="button" class="hit-select" aria-pressed="false">${svg('box')}<span class="hit-select-label">Select</span></button>` +
      '<span class="hit-spacer"></span>' +
      `<button type="button" class="hit-build" aria-haspopup="dialog" aria-expanded="false" aria-label="${list ? 'Builds with results' : 'Switch build'}" title="${list ? 'Builds with results' : 'Switch build'}"><span>${esc(buildName)}</span></button>` +
      `<button type="button" class="hit-more" aria-haspopup="menu" aria-expanded="false" aria-label="Actions" title="Actions: copy, bookmark, select, share">${svg('more')}<span class="hit-label">Actions</span></button>` +
      '<span class="hit-mode" role="radiogroup" aria-label="Go through">' +
      '<span class="hit-mode-thumb" aria-hidden="true"></span>' +
      `<button type="button" role="radio" data-mode="build" aria-label="Build ${esc(buildName)}" title="Build: page through all entries of build ${esc(buildName)}${list ? ' (R)' : ''}">${svg('build')}<span class="hit-mode-label">Build</span></button>` +
      `<button type="button" role="radio" data-mode="read">${svg('book')}<span class="hit-mode-label">${word}</span></button>` +
      '</span>';
    // Back, always at this entry: reading to the list being read, in Build to
    // the entries of the build, with a range or an update report to theirs.
    const back = bar.querySelector('.hit-back');
    bar.paintBack = () => {
      const reading = list && bar.dataset.mode === 'read';
      const report = nav.classList.contains('reported'),
        range = nav.classList.contains('ranged');
      const href = reading ? list.back : range ? rangeList(home) : new URL('../../', location.href).href;
      back.href = href.split('#')[0] + '#hit=' + encodeURIComponent(location.pathname);
      const [icon, text, title] = report
        ? ['report', 'Update report', 'Back to the update report']
        : range
          ? ['range', 'Builds in range', 'Back to the builds in range']
          : reading
            ? ['list', 'Back to list', 'Back to the ' + (list.selection ? 'selection' : 'results')]
            : ['list', 'Entries of ' + buildName, 'All entries of build ' + buildName];
      if (back.dataset.icon !== icon) {
        back.dataset.icon = icon;
        back.querySelector('svg:nth-of-type(2)').outerHTML = svg(icon);
      }
      back.querySelector('.hit-label').textContent = text;
      back.title = title + ', at this entry' + (list ? ' (Esc)' : '');
      back.setAttribute('aria-label', title);
    };
    window.__webconBackPaint = bar.paintBack;
    const gap = document.createElement('span');
    gap.className = 'nav-break hits-break';
    nav.prepend(bar, gap);
    if (!list) {
      bar.dataset.mode = 'build';
      bar.paintBack();
      const [b, r] = bar.querySelectorAll('[role=radio]');
      b.setAttribute('aria-checked', 'true');
      r.setAttribute('aria-checked', 'false');
      r.tabIndex = -1;
      r.addEventListener('click', () => (picks.read().length ? readSelection(r) : resumeList()));
      bar.placeThumb = modeMarker(bar);
    }
    // Read takes the selection as soon as there is one, otherwise the results
    // of the list. With neither it only looks switched off: a tap says why.
    const readButton = bar.querySelector('[data-mode=read]');
    function paintRead() {
      const n = picks.read().length;
      const now = bar.dataset.mode === 'read';
      const stale = !list && loadHits()?.stale;
      const off = !now && !n && !stale && (!list || list.selection);
      const selected = now ? list?.selection : n > 0;
      const name = selected ? 'Selection' : 'Results';
      const what = now ? list.what : n ? n.toLocaleString() + ' selected' : list?.what || 'results';
      readButton.setAttribute('aria-label', name + (off ? '' : ', ' + what));
      setOff(readButton, off && 'Select entries to read them');
      if (!off) readButton.title = `${name}: read the ${what} one after another, across builds` + (list ? ' (R)' : '');
      const text = readButton.querySelector('.hit-mode-label');
      if (text.textContent !== name) {
        text.textContent = name;
        bar.placeThumb?.();
      }
    }
    bar.paintRead = paintRead;
    // Select: this entry in the selection of this tab.
    const select = bar.querySelector('.hit-select');
    const id = entryKey();
    function paintSelect() {
      const ids = picks.read(),
        on = ids.includes(id);
      select.setAttribute('aria-pressed', String(on));
      select.innerHTML =
        svg(on ? 'ticked' : 'box') +
        `<span class="hit-select-label">${on ? 'Selected' : 'Select'}</span>` +
        (ids.length ? `<span class="hit-select-count">${ids.length.toLocaleString()}</span>` : '');
      select.title = on
        ? 'Selected: in the list it is ticked. Click to take it out of the selection'
        : 'Select this entry: in the list it is ticked, to read, copy, share or bookmark the selection';
      select.setAttribute('aria-label', (on ? 'Selected' : 'Select') + (ids.length ? ', ' + plural(ids.length, 'entry', 'entries') + ' selected' : ''));
      paintRead();
      bar.onSelect?.(on, ids.length);
    }
    const toggleSelect = () => {
      const ids = picks.read();
      picks.write(ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
      paintSelect();
      // The first entry selected while reading results: they stay the list.
      if (!ids.length && list && !list.selection && bar.dataset.mode === 'read')
        toast(`Selected. Still reading ${list.total === 1 ? 'the 1 result' : 'all ' + list.total.toLocaleString() + ' results'}`, select, false, {
          label: 'Read selection',
          run: () => readSelection(readButton),
        });
    };
    select.addEventListener('click', toggleSelect);
    paintSelect();
    // Back from the browser's memory: the selection may have changed since.
    addEventListener('pageshow', (event) => event.persisted && paintSelect(), { signal: signal() });
    // The build opens the build panel (years on top, the builds below; while
    // reading only the builds with results).
    const buildButton = bar.querySelector('.hit-build');
    buildButton.addEventListener('click', () => window.__webconBuildPanel(buildButton));
    fitBuild(buildButton, buildName);
    fitBar(bar);
    // The room changes with the window, the number selected and the icon of
    // a range or report.
    const refit = new ResizeObserver(() => fitBuild(buildButton, buildName));
    refit.observe(buildButton);
    refit.observe(buildButton.firstElementChild);
    document.fonts?.ready.then(() => fitBuild(buildButton, buildName));
    const more = bar.querySelector('.hit-more');
    more.addEventListener('click', () => actions?.(more, { selected: () => picks.read().includes(id), toggleSelect, count: () => picks.read().length }));
    // Colours fade and the marker glides only once the bar was painted.
    requestAnimationFrame(() => requestAnimationFrame(() => bar.classList.add('ready')));
    return bar;
  }
  // Between phone and desktop, or with a wide font, not every label fits: the
  // buttons left and right of the build go down to their icons first, then
  // Select and the two modes. Measured, so the same in every theme.
  function fitBar(bar) {
    const steps = ['fit-icons', 'fit-all-icons'];
    const fit = () => {
      bar.classList.remove(...steps);
      for (const step of steps) if (bar.scrollWidth > bar.clientWidth) bar.classList.add(step);
    };
    const follow = new ResizeObserver(fit);
    [bar, ...bar.children].forEach((el) => !el.matches('.hit-spacer, .hit-build') && follow.observe(el));
  }
  // The marker under the chosen mode; it glides over (CSS) once placed. The
  // font of the theme may come after the first measure (Safari), so it follows
  // the size of the two buttons, then without gliding.
  function modeMarker(bar) {
    const thumb = bar.querySelector('.hit-mode-thumb');
    const place = (jump) => {
      const on = bar.querySelector(`.hit-mode [data-mode=${bar.dataset.mode}]`);
      if (!on?.offsetWidth) return;
      const width = on.offsetWidth + 'px',
        transform = `translateX(${on.offsetLeft}px)`;
      if (thumb.style.width === width && thumb.style.transform === transform) return;
      if (jump) thumb.style.transition = 'none';
      thumb.style.width = width;
      thumb.style.transform = transform;
      if (!jump) return;
      thumb.getBoundingClientRect();
      thumb.style.transition = '';
    };
    const follow = new ResizeObserver(() => place(true));
    bar.querySelectorAll('.hit-mode [role=radio]').forEach((radio) => follow.observe(radio));
    return () => place(false);
  }
  // The list of the range or the update report in the address: the one this tab
  // showed last when it is of the same builds (it may be filtered further).
  function rangeList(home) {
    const keys = ['from', 'to', 'include', 'report'];
    const now = new URLSearchParams(location.search),
      own = new URL(home);
    for (const key of keys) if (now.get(key)) own.searchParams.set(key, now.get(key));
    try {
      const last = new URL(sessionStorage.getItem('webconList'));
      if (last.origin === own.origin && last.pathname === own.pathname && keys.every((key) => last.searchParams.get(key) === own.searchParams.get(key))) return last.href;
    } catch (e) {}
    return own.href;
  }
  // The build's name as large as it fits: 13, 12, 11 px, then without the
  // century (27.1.2.5), smaller again if it has to be. The same in every theme.
  function fitBuild(button, name) {
    const span = button.firstElementChild;
    if (!span || !button.offsetWidth) return;
    span.textContent = name;
    const { paddingLeft, paddingRight } = getComputedStyle(button);
    const room = button.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
    const fits = (sizes) =>
      sizes.some((size) => {
        span.style.fontSize = size + 'px';
        const icon = parseFloat(getComputedStyle(button, '::before').width) || 0;
        return span.scrollWidth <= room - (icon ? icon + 4 : 0);
      });
    if (fits([13, 12, 11])) return;
    span.textContent = name.replace(/^20(\d\d\.)/, '$1');
    fits([12, 11, 10, 9]);
  }
  // The entry of this page as the search page keys it: build|key.
  function entryKey() {
    const match = location.pathname.match(/\/([^/]+)\/entries\/([^/]+)\/[^/]*$/);
    return match ? decodeURIComponent(match[1]) + '|' + decodeURIComponent(match[2]) : location.pathname;
  }
  // The bar is built before the entry below it is there (WebconShare.footer).
  const whenRead = (run) => (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', run, { once: true }) : run());
  const HINT_KEY = 'webconModeHint';
  // Reading a list (?read=1): the results or the selection of the overview.
  // A line above the navigation:
  //   ‹≡  back to the list, in Build to the entries of the build (Esc);
  //   Select: adds the entry to the selection of the list;
  //   Build | Results: the two ways through the entries (R switches).
  // Results: the navigation goes through the list meanwhile:
  //   ‹ ›  previous and next result, across builds;
  //   |‹ ›| the first and last result of this build's run in the list; on
  //        the first (last) one they become « (») to the first result of the
  //        previous build in the list (the last result of the next one);
  //   2 / 485 with the build and the place in it below; it opens the outline
  //        of the results, by build. ⓘ there: a search or filters narrow the
  //        list, named on top of the outline.
  // Shift with the arrow keys steps by build as well. Build gives the
  // navigation back to the build; the line stays on the entries of the list
  // (paused), so Results goes on from there. The page itself stays where it
  // is when switching; only the line and the navigation change.
  function hitsBar(actions) {
    const query = new URLSearchParams(location.search);
    const reading = query.get('read') === '1' || query.get('hits') === '1';
    const nav = document.querySelector('.webcon-nav');
    const kept = currentHits();
    let hits = inOrder(kept);
    let position = hits ? hits.paths.indexOf(location.pathname) : -1;
    // The mode is in the address: ?read=1 reads the list, without it the
    // navigation pages through the build (Back and shared links keep it).
    const setAddress = (on) => {
      const url = new URL(location.href);
      url.searchParams.delete('hits');
      if (on) url.searchParams.set('read', '1');
      else url.searchParams.delete('read');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    };
    if (!nav) return;
    const listed = position >= 0 && (reading || Boolean(hits.paused));
    // No list with this entry here (an address with ?read=1 opened in
    // another tab, or the list was read anew): the page pages through its
    // build, and the address says so.
    if (reading && !listed) setAddress(false);
    if (!listed) {
      footerBar(nav, null, actions);
      return;
    }
    const total = hits.paths.length;
    let rows = Array.isArray(hits.rows) && hits.rows.length === total ? hits.rows : null;
    const go = (i) => {
      if (i >= 0 && i < total) goTo(hitHref(hits.paths[i]));
    };
    // Where the reading stands, for "Continue reading" on the search page.
    if (hits === kept) saveState({ at: position });
    else saveHits(hits.paths, hits.back, { ...hits, at: position });
    // An old address (?hits=1) shows the current name.
    if (query.get('hits') === '1') setAddress(true);
    const selection = hits.kind === 'selected';
    // The rows read: all, or those of the selection as it is now.
    const pickedNow = () => {
      const ids = selection && new Set(picks.read());
      return (r) => !ids || ids.has(r.id);
    };
    const what = selection ? (rows ? rows.filter(pickedNow()).length : total).toLocaleString() + ' selected' : plural(total, 'result', 'results');
    const back = new URL(hits.back || '../../../', location.href);
    back.hash = 'hit=' + encodeURIComponent(location.pathname);
    // Builds in reading order: this build's run of results (runStart to
    // runEnd), the first result of the run before it, the first of the run
    // after the next one (» skips the next build, as on the build pages).
    const build = (i) => (rows ? rows[i].b : '');
    const here = build(position);
    let runStart, runEnd, prevBuild, nextBuild, skipped, leftTo, rightTo, inBuild;
    function findRuns() {
      runStart = runEnd = position;
      prevBuild = nextBuild = skipped = -1;
      inBuild = rows ? rows.map((r, i) => i).filter((i) => build(i) === here) : [];
      if (rows) {
        while (runStart > 0 && build(runStart - 1) === here) runStart--;
        while (runEnd < total - 1 && build(runEnd + 1) === here) runEnd++;
        if (runStart > 0) {
          prevBuild = runStart - 1;
          while (prevBuild > 0 && build(prevBuild - 1) === build(runStart - 1)) prevBuild--;
        }
        if (runEnd < total - 1) {
          skipped = runEnd + 1;
          nextBuild = skipped;
          while (nextBuild < total && build(nextBuild) === build(skipped)) nextBuild++;
          if (nextBuild >= total) nextBuild = -1;
        }
      }
      // The outer buttons (and Shift with the arrow keys): the ends of this
      // run; at the start the start of the run before, at the end » skips a run.
      leftTo = position > runStart ? runStart : prevBuild;
      rightTo = position < runEnd ? runEnd : nextBuild;
    }
    findRuns();
    // What narrows the list. A range or an update report is on the back button
    // and in the build panel, the order in the panel of the results.
    const elsewhere = ['Sort', ...Object.values(MODES).map((m) => m.label)];
    const filters = (Array.isArray(hits.src?.filters) ? hits.src.filters : []).filter((f) => !elsewhere.includes(f.g));
    const fields = [...new Set(filters.map((f) => f.g))].map((g) => [g, filters.filter((f) => f.g === g).map((f) => f.t)]);
    const narrowedBy = (most) =>
      fields.map(([g, t]) => `${g}: ${t.slice(0, most).join(', ')}${t.length > most ? ` +${(t.length - most).toLocaleString()}` : ''}`).join(' · ');
    const thisBuild = here ? 'build ' + here : 'this build';
    const bar = footerBar(nav, { back: back.href, what, selection, total }, actions);
    // The navigation through the results.
    const pager = nav.querySelector('.nav-pager');
    // The arrows of the build; the others (hit-nav) are those of the list.
    const own = () => [...pager.children].filter((el) => !el.classList.contains('hit-nav'));
    const toggle = document.getElementById('nav-outline-toggle');
    const list = document.getElementById('nav-outline-list');
    const filterBox = document.getElementById('nav-outline-filter');
    const step = (name, text, i, end = text) => {
      const off = i < 0 || i >= total || i === position,
        label = off ? end : text;
      const el = document.createElement(off ? 'span' : 'a');
      el.className = 'nav-btn hit-nav';
      if (off) el.setAttribute('aria-disabled', 'true');
      else el.href = hitHref(hits.paths[i]);
      el.setAttribute('aria-label', label);
      el.title = label;
      el.innerHTML = svg(name);
      return el;
    };
    // The arrows follow the reading order; the tooltips name the target by
    // age, which holds either way.
    const buildLabel = (i, which, end) =>
      i < 0
        ? (which === 'previous' ? 'First' : 'Last') + ' build in the list'
        : (compareBuilds(build(i), here) < 0 ? 'Older' : 'Newer') + ' build: ' + build(i) + ', ' + end + ' result';
    let ours, after;
    function buildArrows() {
      const skipLabel =
        skipped < 0
          ? 'Last build in the list'
          : nextBuild < 0
            ? 'No build after ' + build(skipped) + ' in the list to skip to'
            : 'Skip build ' + build(skipped) + ': first result in build ' + build(nextBuild);
      const leftStep = !rows
        ? step('first', 'First result', 0)
        : position > runStart
          ? step('first', 'First result in build ' + here, runStart)
          : step('older-release', buildLabel(prevBuild, 'previous', 'first'), prevBuild);
      const rightStep = !rows
        ? step('last', 'Last result', total - 1)
        : position < runEnd
          ? step('last', 'Last result in build ' + here, runEnd)
          : step('newer-release', skipLabel, nextBuild);
      ours = [leftStep, step('prev', 'Previous result', position - 1, 'First result')];
      after = [step('next', 'Next result', position + 1, 'Last result'), rightStep];
    }
    buildArrows();
    const saved = toggle && {
      html: toggle.innerHTML,
      label: toggle.getAttribute('aria-label'),
      title: toggle.title,
      src: list?.dataset.src,
      current: list?.dataset.current,
      placeholder: filterBox?.placeholder,
    };
    // The outline of the results, in the build outline's panel and format:
    // made when the panel opens (NAV_SCRIPT, webcon_render.py).
    let outlines = 0;
    function resultsOutline() {
      const picked = pickedNow();
      const shown = rows.map((r, i) => [r, i]).filter(([r]) => picked(r));
      const counts = new Map();
      for (const [r] of shown) counts.set(r.b, (counts.get(r.b) || 0) + 1);
      const query = hitHref('');
      let html = '',
        lastBuild = null,
        lastGroup = null,
        number = 0;
      shown.forEach(([r, i]) => {
        number++;
        if (r.b !== lastBuild) {
          if (lastGroup !== null) html += '</ol>';
          const n = counts.get(r.b);
          html += `<h3>Build ${esc(r.b)} · ${n === 1 ? '1 result' : n.toLocaleString() + ' results'}</h3>`;
          lastBuild = r.b;
          lastGroup = null;
        }
        if (r.c !== lastGroup) {
          if (lastGroup !== null) html += '</ol>';
          html += `<h4>${esc(r.c || '')}</h4><ol>`;
          lastGroup = r.c;
        }
        html += `<li><a href="${esc(hits.paths[i] + query)}"><span class="num">${number}</span><span class="txt">${esc(r.t || '')}</span></a></li>`;
      });
      if (lastGroup !== null) html += '</ol>';
      return html;
    }
    // The build panel lists the builds with results (webcon_render.py).
    function crumbBuilds() {
      if (!rows) return null;
      const builds = new Map(),
        picked = pickedNow();
      rows.forEach((r, i) => {
        if (!picked(r)) return;
        const e = builds.get(r.b);
        if (e) e.n++;
        else builds.set(r.b, { n: 1, href: hitHref(hits.paths[i]) });
      });
      return builds;
    }
    const DIR = toggle?.querySelector('.nav-dir')?.outerHTML || '';
    let installed = false,
      marked = false;
    // Where the reading stands and what is read. In a selection an entry just
    // deselected says so; it drops out when you move on.
    function paintWhere() {
      const n = picks.read().length;
      const gone = selection && !picks.read().includes(entryKey());
      toggle.innerHTML =
        svg('book') +
        '<span class="hit-where">' +
        (gone
          ? `<b>${DIR}Not selected</b><small>${n.toLocaleString()} selected</small>`
          : `<b>${DIR}${(position + 1).toLocaleString()} / ${total.toLocaleString()} <span>${selection ? 'selected' : total === 1 ? 'result' : 'results'}</span>${fields.length ? `<i class="hit-info">${svg('info')}</i>` : ''}</b>` +
            (rows ? `<small>${esc(here)} · ${inBuild.indexOf(position) + 1} / ${inBuild.length}</small>` : '')) +
        '</span>';
      fitWhere();
    }
    // On phones the position is as large as it fits: first without the word,
    // then in smaller type. The same in every theme.
    function fitWhere() {
      const where = toggle.querySelector('.hit-where'),
        text = where?.querySelector('b');
      if (!text) return;
      const word = text.querySelector('span:not(.nav-dir)');
      text.style.fontSize = '';
      if (word) word.hidden = false;
      const fits = () => text.scrollWidth <= where.clientWidth;
      if (fits()) return;
      if (word) word.hidden = true;
      for (const size of [13, 12, 11, 10]) {
        if (fits()) return;
        text.style.fontSize = size + 'px';
      }
    }
    if (toggle) {
      new ResizeObserver(() => installed && fitWhere()).observe(toggle);
      document.fonts?.ready.then(() => installed && fitWhere());
    }
    // The panel of the results and the builds with results.
    function showResults() {
      window.__webconHits = crumbBuilds();
      if (!list || !rows) return;
      window.__webconOutlineMake = resultsOutline;
      list.dataset.src = 'results ' + ++outlines;
      list.dataset.current = pickedNow()(rows[position]) ? String(position + 1) : '';
      window.__webconOutlineReset?.();
    }
    bar.onSelect = () => {
      if (!installed || !toggle) return;
      paintWhere();
      if (selection) showResults();
    };
    // The reading order was turned round (the button in the results or the
    // outline panel): the same entry, the builds the other way.
    window.__webconOrderChanged = () => {
      const turned = inOrder(hits);
      if (turned === hits) return;
      hits = turned;
      rows = hits.rows;
      position = hits.paths.indexOf(location.pathname);
      saveHits(hits.paths, hits.back, { ...hits, ...pausedNow(), at: position });
      findRuns();
      if (installed) [...ours, ...after].forEach((el) => el.remove());
      buildArrows();
      if (!installed || !toggle) return;
      toggle.before(...ours);
      toggle.after(...after);
      paintWhere();
      showResults();
    };
    const pausedNow = () => ({ paused: Boolean(loadHits()?.paused), stale: loadHits()?.stale });
    // On top of the panel of the results: the search and the filters they come
    // from. The ⓘ at the position says that there are some.
    const origin = document.createElement('p');
    origin.className = 'outline-origin';
    origin.innerHTML = svg('info') + `<span>${esc(narrowedBy(3))}</span>`;
    origin.title = narrowedBy(Infinity);
    // Results: the navigation goes through the list.
    function installReading() {
      if (installed) return;
      installed = true;
      if (!marked) {
        whenRead(() => markSearch(searchWords(hits.q)));
        marked = true;
      }
      window.__webconHits = crumbBuilds();
      if (!pager || !toggle) return;
      nav.classList.toggle('dir-none', !byBuild(hits));
      own().forEach((el) => {
        if (el !== toggle) el.style.display = 'none';
      });
      toggle.before(...ours);
      toggle.after(...after);
      toggle.classList.add('hit-pos-btn');
      paintWhere();
      toggle.setAttribute('aria-label', `Result ${position + 1} of ${total}, show all results` + (fields.length ? '. ' + narrowedBy(Infinity) : ''));
      toggle.title = 'All results, by build' + (fields.length ? '\n' + narrowedBy(Infinity) : '');
      if (fields.length) list?.parentElement.querySelector('.outline-head').after(origin);
      if (list && rows) {
        list.innerHTML = '<p class="outline-empty">Loading entries…</p>';
        if (filterBox) filterBox.placeholder = 'Filter or result number';
        showResults();
      }
    }
    // Build: the navigation goes through the build again.
    function removeReading() {
      if (!installed) return;
      installed = false;
      window.__webconHits = window.__webconOutlineMake = null;
      [...ours, ...after, origin].forEach((el) => el.remove());
      own().forEach((el) => (el.style.display = ''));
      if (toggle && saved) {
        toggle.classList.remove('hit-pos-btn');
        toggle.innerHTML = saved.html;
        window.__webconOrder?.paint();
        toggle.setAttribute('aria-label', saved.label);
        toggle.title = saved.title;
        if (list) {
          list.dataset.src = saved.src;
          list.dataset.current = saved.current;
          list.innerHTML = '<p class="outline-empty">Loading entries…</p>';
        }
        if (filterBox) filterBox.placeholder = saved.placeholder;
        window.__webconOutlineReset?.();
      }
    }
    const EASE = 'cubic-bezier(.2,.8,.3,1)';
    const radios = [...bar.querySelectorAll('[role=radio]')];
    const placeThumb = (bar.placeThumb = modeMarker(bar));
    let mode = null;
    function setMode(next, animate) {
      if (next === mode) return;
      const first = mode === null;
      mode = next;
      bar.dataset.mode = next;
      bar.paintBack();
      bar.paintRead();
      radios.forEach((r) => {
        const on = r.dataset.mode === next;
        r.setAttribute('aria-checked', String(on));
        r.tabIndex = on ? 0 : -1;
      });
      if (next === 'read') installReading();
      else removeReading();
      if (!first) setAddress(next === 'read');
      pauseHits(next === 'build');
      placeThumb();
      if (first || !animate || !pager) return;
      // The navigation fades over to its new buttons; the numbers come in
      // from a little below. Reduce motion: a plain fade.
      const still = reduced();
      [...pager.children]
        .filter((el) => el.style.display !== 'none')
        .forEach((el) => {
          const inner = el === toggle ? [...el.children] : [el];
          inner.forEach((part) =>
            // Only where it starts: it ends as the part is styled. The arrow of
            // the reading order may be hidden and is turned by its transform.
            part.animate(
              still || el !== toggle || part.classList.contains('nav-dir') ? [{ opacity: 0 }, {}] : [{ opacity: 0, transform: 'translateY(5px)' }, {}],
              { duration: 220, easing: EASE },
            ),
          );
        });
    }
    setMode(reading ? 'read' : 'build', false);
    // Read: the selection when there is one (built anew when it is not the
    // list already), otherwise the results.
    function read() {
      const ids = picks.read();
      if (!ids.length && selection) return toast('Select entries to read them', radios[1], true);
      // The list may still hold this entry although it is not selected.
      const listIds = new Set(selection && rows ? rows.map((r) => r.id) : []);
      if (ids.length && !ids.every((x) => listIds.has(x))) return readSelection(radios[1]);
      if (!ids.length && resumeList()) return;
      setMode('read', true);
    }
    requestAnimationFrame(placeThumb);
    radios.forEach((r) =>
      r.addEventListener('click', () => {
        hideHint();
        if (r.dataset.mode === 'build') setMode('build', true);
        else if (mode !== 'read' || !selection) read();
      }),
    );
    // A radio group: the arrow keys move between the two modes.
    bar.querySelector('.hit-mode').addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const next = mode === 'read' ? 'build' : 'read';
      if (next === 'read') read();
      else setMode(next, true);
      radios.find((r) => r.dataset.mode === next).focus();
    });
    // Esc goes back to the list, unless it closes something first (a menu,
    // the outline, a panel): seen before those close themselves.
    let escBusy = false;
    addEventListener(
      'keydown',
      (event) => {
        if (event.key === 'Escape')
          escBusy = Boolean(
            openMenu ||
              hint ||
              document.querySelector('[aria-expanded="true"], .nav-outline:not([hidden]), .nav-menu:not([hidden]), #webcon-lightbox.open, .note-pop'),
          );
      },
      { capture: true, signal: signal() },
    );
    // Once: a short hint at the two modes, gone with the next touch or key.
    let hint = null;
    function hideHint() {
      if (!hint) return;
      const box = hint;
      hint = null;
      if (reduced()) return box.remove();
      box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 160, easing: 'ease-out' }).finished.then(
        () => box.remove(),
        () => box.remove(),
      );
    }
    try {
      if (!localStorage.getItem(HINT_KEY)) {
        localStorage.setItem(HINT_KEY, '1');
        hint = document.createElement('div');
        hint.className = 'share-pop hit-hint';
        hint.setAttribute('role', 'note');
        const keys = matchMedia('(pointer: fine)').matches ? ' Press R to switch.' : '';
        hint.innerHTML =
          `<p><b>${selection ? 'Selection' : 'Results'}</b> reads your list one after another, across builds.</p>` +
          `<p><b>Build</b> pages through all entries of ${esc(thisBuild)}.${keys}</p>`;
        document.body.append(hint);
        webconPlace(hint, bar.querySelector('.hit-mode'));
        if (!reduced())
          hint.animate(
            [
              { opacity: 0, transform: 'translateY(6px)' },
              { opacity: 1, transform: 'none' },
            ],
            { duration: 200, easing: EASE },
          );
        const away = () => {
          hideHint();
          removeEventListener('pointerdown', away, true);
          removeEventListener('keydown', away, true);
          removeEventListener('scroll', away);
        };
        addEventListener('pointerdown', away, true);
        addEventListener('keydown', away, true);
        setTimeout(() => addEventListener('scroll', away, { passive: true }), 600);
        setTimeout(away, 8000);
      }
    } catch (e) {}
    // Arrow keys (not while typing or in a panel) and a sideways swipe over the
    // entry go to the previous or next result; with Shift the keys go by build.
    document.addEventListener('keydown', (event) => {
      if (!bar.isConnected || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (event.target.closest?.('input, textarea, select, [contenteditable], .nav-menu, .nav-outline, .share-pop'))
        return;
      if (document.getElementById('webcon-lightbox')?.classList.contains('open')) return;
      if (event.key === 'Escape') {
        if (!escBusy) location.href = bar.querySelector('.hit-back').href;
        return;
      }
      if ((event.key === 'r' || event.key === 'R') && !event.shiftKey) {
        event.preventDefault();
        hideHint();
        if (mode === 'read') setMode('build', true);
        else read();
        return;
      }
      if (mode !== 'read' || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      event.preventDefault();
      if (event.shiftKey) go(event.key === 'ArrowLeft' ? leftTo : rightTo);
      else go(position + (event.key === 'ArrowLeft' ? -1 : 1));
    }, { signal: signal() });
    let start = null;
    whenRead(() => {
      const panel = document.querySelector('.entry-panel');
      panel?.addEventListener(
        'touchstart',
        (event) => {
          const t = event.touches[0];
          // Not from something that scrolls sideways itself (wide tables, code).
          const scroller = event.target.closest?.('pre, table, .table-wrap');
          start =
            event.touches.length === 1 && !scroller ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
        },
        { passive: true, signal: signal() },
      );
      panel?.addEventListener(
        'touchend',
        (event) => {
          if (!start || mode !== 'read') return;
          const t = event.changedTouches[0],
            dx = t.clientX - start.x,
            dy = t.clientY - start.y;
          const quick = Date.now() - start.at < 600;
          start = null;
          if (!quick || Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) / 2 || String(getSelection()).length)
            return;
          go(position + (dx < 0 ? 1 : -1));
        },
        { passive: true, signal: signal() },
      );
    });
  }

  // ------------------------------------------------------------------------
  // Entry page
  // ------------------------------------------------------------------------

  // The bar at the bottom, called right below it in the page, so it is
  // complete when the page appears. Its ⋯ needs the entry, read later.
  let showActions = null;
  const footer = () => hitsBar((button, sel) => showActions?.(button, sel));
  // ‹ and › answer at once: the pages behind them are fetched while the reader
  // is on this one (webcon-turn.js keeps them for some minutes). Not with
  // reduced data use.
  function prefetchNext() {
    const pager = document.querySelector('.webcon-nav .nav-pager');
    if (!pager || !window.webconPage || navigator.connection?.saveData) return;
    const known = new Set();
    let timer = 0;
    const run = () => {
      const shown = [...pager.children].filter((el) => el.style.display !== 'none');
      const at = shown.findIndex((el) => el.id === 'nav-outline-toggle');
      for (const el of [shown[at + 1], shown[at - 1]]) {
        const href = el?.href?.split('#')[0];
        if (!href || known.has(href)) continue;
        known.add(href);
        webconPage.prefetch(href).catch(() => known.delete(href));
      }
    };
    const soon = () => {
      clearTimeout(timer);
      timer = setTimeout(run, 150);
    };
    // Build or Read, the reading order and a range change the targets.
    const targets = new MutationObserver(soon);
    signal()?.addEventListener('abort', () => (targets.disconnect(), clearTimeout(timer)));
    targets.observe(pager, { childList: true, subtree: true, attributes: true, attributeFilter: ['href', 'style'] });
    if (document.readyState === 'complete') soon();
    else addEventListener('load', soon, { once: true });
  }
  function entryPage() {
    const data = document.getElementById('entry-data');
    if (!data) return;
    let entry;
    try {
      entry = JSON.parse(data.textContent);
    } catch (e) {
      return;
    }
    const canonical = document.querySelector('link[rel=canonical]');
    if (!entry.url) entry.url = canonical ? canonical.href : location.href.split(/[?#]/)[0];
    // <build>/entries/<key>/: the build overview two levels up.
    if (!entry.buildUrl) entry.buildUrl = new URL('../../', entry.url).href;
    const copyButton = document.getElementById('entryCopy'),
      shareButton = document.getElementById('entryShare');
    copyButton?.addEventListener('click', () => copyMenu(copyButton, [entry]));
    // The ID pill copies the ID itself.
    const idButton = document.getElementById('entryId');
    idButton?.addEventListener('click', () => {
      const id = idButton.dataset.id;
      if (copyNow({ text: id })) toast('Copied ' + id, idButton);
      else
        navigator.clipboard.writeText(id).then(
          () => toast('Copied ' + id, idButton),
          (e) => toast('Copying did not work: ' + e.message, idButton, true),
        );
    });
    // Bookmark: on the list of bookmarked entries in this browser.
    const saveButton = document.getElementById('entrySave');
    if (saveButton && entry.id) {
      const show = () => {
        const on = saved.has(entry.id);
        saveButton.setAttribute('aria-pressed', String(on));
        saveButton.querySelector('.save-label').textContent = on ? 'Bookmarked' : 'Bookmark';
        saveButton.title = on
          ? 'Bookmarked in this browser. Click to remove the bookmark'
          : 'Bookmark this entry (kept in this browser only)';
      };
      show();
      saved.onChange(show, signal());
      saveButton.addEventListener('click', () => {
        const on = saved.toggle(entry.id);
        toast(on ? 'Bookmarked' : 'Bookmark removed', saveButton);
      });
    }
    if (entry.id) noteBox(entry.id);
    shareButton?.addEventListener('click', () =>
      share(shareButton, {
        title: `WEBCON ${entry.build}: ${flat({ text: entry.title })}`,
        text: flat(entry),
        url: entry.url,
      }),
    );
    // ⋯ in the navigation: the buttons below the title, Select and the copy
    // formats, one tap from the bottom of the page.
    showActions = (button, sel) => {
      const pills = [...document.querySelectorAll('h2.entry-meta > a, h2.entry-meta > button, h2.entry-meta .entry-actions > a, h2.entry-meta .entry-actions > button')].filter(
        (el) => el.id !== 'entryCopy' && el.id !== 'entryShare' && el.getClientRects().length,
      );
      // Phones and desktop: the docked panel of the bar (grip, ×), as the
      // build panel; a popup only where the bar has none.
      const fill = (build) => {
        if (!window.__webconPanelOpen) return menu(button, build);
        let box = null;
        window.__webconPanelOpen(button, (panel) => {
          const title = 'Actions for ' + (entry.id || 'this entry');
          panel.setAttribute('aria-label', title);
          panel.innerHTML =
            `<div class="menu-head">${esc(title)}<button type="button" aria-label="Close">×</button></div><div class="act-list" role="menu">` +
            build() +
            '</div>';
          box = panel.querySelector('.act-list');
        });
        return box;
      };
      const box = fill(() => {
        const rows = pills.map((el, i) => {
          const icon = el.querySelector('svg')?.outerHTML || '';
          const text = el.id === 'entryId' ? 'Copy ' + el.dataset.id : el.textContent.replace(/^Entry ID /, '').trim();
          const hint = el.id === 'entryId' ? 'The ID never changes' : el.title || '';
          return el.tagName === 'A'
            ? `<a role="menuitem" class="act-item" href="${esc(el.href)}"${el.target ? ` target="${esc(el.target)}" rel="noopener"` : ''}>${icon}<span><b>${esc(text)}</b>${hint ? `<span>${esc(hint)}</span>` : ''}</span></a>`
            : `<button type="button" role="menuitem" class="act-item" data-pill="${i}">${icon}<span><b>${esc(text)}</b>${hint ? `<span>${esc(hint)}</span>` : ''}</span></button>`;
        });
        const n = sel.count();
        return (
          rows.join('') +
          `<button type="button" role="menuitemcheckbox" aria-checked="${sel.selected()}" class="act-item" data-act="select">${svg(sel.selected() ? 'ticked' : 'box')}<span><b>${sel.selected() ? 'Selected' : 'Select'}</b><span>${n ? plural(n, 'entry', 'entries') + ' selected in this tab' : 'Collect entries to read, copy or share them together'}</span></span></button>` +
          (shareButton ? `<button type="button" role="menuitem" class="act-item" data-act="share">${shareButton.querySelector('svg')?.outerHTML || ''}<span><b>Share</b><span>A link to this entry</span></span></button>` : '') +
          '<div class="share-head">Copy</div>' +
          copyItems()
        );
      });
      if (!box) return;
      wireCopy(box, [entry], button);
      box.querySelectorAll('[data-pill]').forEach((item) =>
        item.addEventListener('click', () => {
          closeMenu();
          const pill = pills[+item.dataset.pill];
          // A panel of its own (the note) opens at its button.
          if (pill.id !== 'entryId' && pill.id !== 'entrySave') pill.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' });
          pill.click();
        }),
      );
      box.querySelector('[data-act=select]')?.addEventListener('click', () => {
        closeMenu();
        sel.toggleSelect();
      });
      box.querySelector('[data-act=share]')?.addEventListener('click', () => {
        closeMenu();
        share(button, {
          title: `WEBCON ${entry.build}: ${flat({ text: entry.title })}`,
          text: flat(entry),
          url: entry.url,
        });
      });
    };
    prefetchNext();
  }

  // The note of an entry page: a box below the meta line, open when there is a
  // note; the Note button opens and closes it. Saved while typing.
  const NOTE_ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h10l4 4v12H5z"/><path d="M15 4v4h4M8 12h8M8 16h5"/></svg>';
  function noteBox(id) {
    const button = document.getElementById('entryNote');
    const meta = document.querySelector('h2.entry-meta');
    if (!button || !meta) return;
    const box = document.createElement('section');
    box.className = 'entry-note';
    box.id = 'entryNoteBox';
    box.setAttribute('aria-label', 'My note');
    box.innerHTML =
      `<label class="note-head" for="entryNoteText">${NOTE_ICON}<b>My note</b><span class="note-status" aria-live="polite"></span></label>` +
      `<textarea id="entryNoteText" rows="3" maxlength="${NOTE_MAX}" placeholder="A note for yourself, e.g. ticket, customer, decision"></textarea>` +
      '<div class="note-foot"><span>Kept in this browser only, never shared.</span>' +
      '<button type="button" data-note="export" title="Save all your notes as a file: a backup, or to import them on another device">Export notes</button>' +
      '<button type="button" data-note="import" title="Add the notes from an exported file; the newer note of an entry wins">Import</button>' +
      '<button type="button" data-note="delete" title="Delete this note">Delete</button></div>';
    meta.after(box);
    button.setAttribute('aria-controls', box.id);
    const area = box.querySelector('textarea'),
      status = box.querySelector('.note-status');
    let timer = 0;
    const paint = () => {
      const has = Boolean(notes.get(id));
      button.setAttribute('aria-pressed', String(has));
      button.title = has ? 'Your note on this entry (kept in this browser only)' : 'Add a note to this entry (kept in this browser only)';
      box.querySelector('[data-note=delete]').hidden = !has;
    };
    const show = (on, focus) => {
      box.hidden = !on;
      button.setAttribute('aria-expanded', String(on));
      if (on && focus) area.focus();
    };
    const store = () => {
      clearTimeout(timer);
      timer = 0;
      if (area.value === notes.get(id)) return;
      status.textContent = notes.set(id, area.value) ? (area.value.trim() ? 'Saved' : 'Deleted') : 'Could not save';
    };
    area.value = notes.get(id);
    paint();
    show(Boolean(area.value));
    area.addEventListener('input', () => {
      status.textContent = '';
      clearTimeout(timer);
      timer = setTimeout(store, 500);
    });
    area.addEventListener('blur', store);
    addEventListener('pagehide', store, { signal: signal() });
    signal()?.addEventListener('abort', store);
    notes.onChange(() => {
      paint();
      // Another tab or an import changed it; not while typing here.
      if (!timer && document.activeElement !== area) area.value = notes.get(id);
    }, signal());
    button.addEventListener('click', () => {
      const on = box.hidden;
      show(on, on);
      if (!on) store();
    });
    box.addEventListener('click', (event) => {
      const action = event.target.closest('[data-note]')?.dataset.note;
      if (action === 'delete') {
        area.value = '';
        store();
        show(false);
        toast('Note deleted', button);
      } else if (action === 'export') {
        store();
        const n = notes.exportFile();
        toast(n ? 'Exported ' + plural(n, 'note', 'notes') : 'No notes to export', event.target, !n);
      } else if (action === 'import') {
        store();
        notes.pickAndImport().then(
          (result) => result && toast(importSummary(result), event.target),
          (e) => toast('Import did not work: ' + e.message, event.target, true),
        );
      }
    });
  }

  // The note of a result in a small panel at its note mark: when it was
  // edited and its text, editable with Save and Cancel. A mouse opens it by
  // resting on the mark (a click still opens the entry), a tap on a phone by
  // tapping it, the keyboard by focusing the mark (Tab then moves into it).
  // options.onOpen(open link) runs before "Open entry" follows the link.
  let notePanel = null;
  const noteWhen = (iso) => {
    const date = new Date(iso);
    return isNaN(date)
      ? ''
      : 'Edited ' + date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  };
  function closeNotePanel(focus) {
    if (!notePanel) return;
    const { box, link, timer } = notePanel;
    clearTimeout(timer);
    notePanel = null;
    link.setAttribute('aria-expanded', 'false');
    if (focus && link.isConnected) link.focus({ preventScroll: true });
    if (reduced()) return box.remove();
    box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: 'ease-out' }).finished.then(
      () => box.remove(),
      () => box.remove(),
    );
  }
  function openNotePanel(link, options, how) {
    if (notePanel?.link === link) return notePanel;
    closeNotePanel();
    const id = link.dataset.note;
    const note = notes.all()[id];
    if (!note) return null;
    const box = document.createElement('div');
    box.className = 'share-pop note-pop';
    box.id = 'notePop';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'My note on ' + id);
    box.innerHTML =
      `<div class="note-pop-head">${NOTE_ICON}<b>My note</b><span>${esc(id)}</span></div>` +
      `<time datetime="${esc(note.updated)}">${esc(noteWhen(note.updated))}</time>` +
      '<div class="note-pop-text"></div>' +
      `<textarea rows="4" maxlength="${NOTE_MAX}" aria-label="My note on ${esc(id)}" hidden></textarea>` +
      '<div class="note-pop-foot">' +
      '<button type="button" data-pop="edit">Edit</button>' +
      `<a data-pop="open" href="${esc(link.getAttribute('href'))}">Open entry</a>` +
      '<button type="button" data-pop="cancel" hidden>Cancel</button>' +
      '<button type="button" data-pop="save" class="primary" hidden>Save</button>' +
      '</div>';
    box.querySelector('.note-pop-text').textContent = note.text;
    if (!box.querySelector('time').textContent) box.querySelector('time').remove();
    document.body.append(box);
    const area = box.querySelector('textarea'),
      save = box.querySelector('[data-pop=save]');
    const state = { box, link, options, how, timer: 0, editing: false, place: null };
    // Below the mark, or above it when there is more room there; never under
    // the bottom bar or a phone's keyboard.
    state.place = () => {
      const anchor = state.link;
      if (!anchor.isConnected || !anchor.getClientRects().length) {
        // The results were drawn again: the same entry's new mark, if any.
        const again = document.querySelector('.note-mark[data-note="' + CSS.escape(id) + '"]:not([hidden])');
        if (again) {
          state.link = again;
          again.setAttribute('aria-expanded', 'true');
        } else if (!state.editing) return closeNotePanel();
        else return;
      }
      webconPlace(state.box, state.link, { min: 140 });
    };
    notePanel = state;
    link.setAttribute('aria-expanded', 'true');
    link.setAttribute('aria-controls', box.id);
    state.place();
    if (!reduced())
      box.animate(
        [
          { opacity: 0, transform: `translateY(${box.classList.contains('up') ? 6 : -6}px)` },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 160, easing: 'cubic-bezier(.2,.8,.3,1)' },
      );
    const mode = (editing) => {
      state.editing = editing;
      box.classList.toggle('editing', editing);
      box.querySelector('.note-pop-text').hidden = editing;
      area.hidden = !editing;
      box.querySelectorAll('[data-pop]').forEach((b) => {
        b.hidden = editing === ['edit', 'open'].includes(b.dataset.pop);
      });
      state.place();
    };
    const paintSave = () => {
      const empty = !area.value.trim();
      save.textContent = empty ? 'Delete note' : 'Save';
    };
    const edit = () => {
      area.value = notes.get(id);
      paintSave();
      mode(true);
      area.focus({ preventScroll: true });
      area.setSelectionRange(area.value.length, area.value.length);
    };
    const store = () => {
      const text = area.value;
      const ok = notes.set(id, text);
      const mark = () =>
        document.querySelector('.note-mark[data-note="' + CSS.escape(id) + '"]') || state.link;
      closeNotePanel(state.how === 'keyboard');
      if (!ok) toast('Could not save the note', mark(), true);
      else toast(text.trim() ? 'Note saved' : 'Note deleted', mark());
    };
    state.changed = () => state.editing && area.value !== notes.get(id);
    state.store = store;
    area.addEventListener('input', paintSave);
    area.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        store();
      }
    });
    box.addEventListener('click', (event) => {
      const action = event.target.closest('[data-pop]')?.dataset.pop;
      if (action === 'edit') edit();
      else if (action === 'cancel') closeNotePanel(true);
      else if (action === 'save') store();
      else if (action === 'open') state.options.onOpen?.(event.target.closest('a'));
    });
    // A mouse leaving the mark and the panel closes it, unless editing.
    box.addEventListener('pointerenter', () => clearTimeout(state.timer));
    box.addEventListener('pointerleave', (event) => {
      if (event.pointerType === 'mouse' && !state.editing) leaveSoon();
    });
    box.addEventListener('keydown', (event) => {
      if (event.key !== 'Tab') return;
      const all = [...box.querySelectorAll('button:not([hidden]), a:not([hidden]), textarea:not([hidden])')];
      if (event.shiftKey && document.activeElement === all[0]) {
        event.preventDefault();
        state.link.focus({ preventScroll: true });
      } else if (!event.shiftKey && document.activeElement === all[all.length - 1] && !state.editing)
        closeNotePanel(true);
    });
    return state;
  }
  function leaveSoon() {
    if (!notePanel || notePanel.editing) return;
    clearTimeout(notePanel.timer);
    notePanel.timer = setTimeout(() => !notePanel?.editing && closeNotePanel(), 220);
  }
  function notePop(link, options = {}) {
    link.setAttribute('aria-haspopup', 'dialog');
    link.setAttribute('aria-expanded', 'false');
    let pointer = '',
      rest = 0;
    link.addEventListener('pointerenter', (event) => {
      if (event.pointerType !== 'mouse') return;
      if (notePanel?.link === link) return clearTimeout(notePanel.timer);
      clearTimeout(rest);
      // A short rest, so that passing over the marks opens nothing.
      rest = setTimeout(() => {
        if (notePanel?.editing) return;
        openNotePanel(link, options, 'mouse');
      }, 280);
    });
    link.addEventListener('pointerleave', (event) => {
      clearTimeout(rest);
      if (event.pointerType === 'mouse' && notePanel?.link === link) leaveSoon();
    });
    link.addEventListener('pointerdown', (event) => (pointer = event.pointerType));
    // A tap opens and closes the panel; a click with the mouse opens the entry.
    link.addEventListener('click', (event) => {
      const tap = pointer === 'touch' || pointer === 'pen';
      pointer = '';
      if (!tap) return;
      event.preventDefault();
      if (notePanel?.link === link) closeNotePanel();
      else openNotePanel(link, options, 'touch');
    });
    link.addEventListener('focus', () => {
      if (link.matches(':focus-visible') && !notePanel?.editing) openNotePanel(link, options, 'keyboard');
    });
    link.addEventListener('blur', (event) => {
      if (notePanel?.link === link && notePanel.how === 'keyboard' && !notePanel.box.contains(event.relatedTarget))
        closeNotePanel();
    });
    link.addEventListener('keydown', (event) => {
      if (event.key === 'Tab' && !event.shiftKey && notePanel?.link === link) {
        event.preventDefault();
        notePanel.box.querySelector('button:not([hidden])')?.focus();
      }
    });
  }
  document.addEventListener('pointerdown', (event) => {
    if (!notePanel || notePanel.box.contains(event.target) || notePanel.link.contains(event.target)) return;
    // A changed text stays until Save or Cancel.
    if (notePanel.editing && notePanel.box.querySelector('textarea').value !== notes.get(notePanel.link.dataset.note))
      return;
    closeNotePanel();
  });
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key === 'Escape' && notePanel && !document.querySelector('dialog.share-ask')) {
        event.stopPropagation();
        const state = notePanel;
        if (!state.changed()) return closeNotePanel(true);
        event.preventDefault();
        ask({ title: 'Save the changed note?', lines: ['The text of your note was changed.'], cancel: 'Discard', ok: 'Save note' }).then((answer) => {
          if (!answer) return;
          if (answer.ok) state.store();
          else closeNotePanel(true);
        });
      }
    },
    true,
  );
  addEventListener('resize', () => notePanel?.place());
  addEventListener('scroll', () => notePanel?.place(), { passive: true });
  if (window.visualViewport) visualViewport.addEventListener('resize', () => notePanel?.place());
  // Another tab or an import changed the note: shown, unless being edited.
  notes.onChange(() => {
    if (!notePanel || notePanel.editing) return;
    const note = notes.all()[notePanel.link.dataset.note];
    if (!note) return closeNotePanel();
    notePanel.box.querySelector('.note-pop-text').textContent = note.text;
    const time = notePanel.box.querySelector('time');
    if (time) time.textContent = noteWhen(note.updated);
  });

  window.WebconShare = {
    FORMATS,
    COLUMNS,
    ID_PATTERN,
    copy,
    copyMenu,
    share,
    toast,
    setOff,
    ask,
    rangeBlock,
    MODES,
    modeIcon,
    modeSwitch,
    allBuilds,
    endMode,
    outside,
    outsideText,
    footer,
    entryPage,
    menu,
    closeMenu,
    saveHits,
    loadHits,
    pauseHits,
    hitHref,
    saved,
    parseList,
    notes,
    adoptAliases,
    notePop,
    importSummary,
    copyNotes,
    copyHeader,
    picks,
  };
  // A range and an update report treat the selection alike, wherever they are
  // set: selected entries inside stay selected, those outside are deselected,
  // after asking (outsideText). range: { from, to, includeFrom }, '' = open.
  function outside(ids, { from, to, includeFrom }) {
    return ids.filter((id) => {
      const build = String(id).split('|')[0];
      return (to && compareBuilds(build, to) > 0) || (from && compareBuilds(build, from) < (includeFrom ? 0 : 1));
    });
  }
  function outsideText(all, out) {
    if (!out) return '';
    const n = (k) => k.toLocaleString();
    if (out === all) return all === 1 ? 'Your selected entry is outside and will be deselected.' : `All ${n(all)} selected entries are outside and will be deselected.`;
    return `${n(out)} of ${n(all)} selected entries ${out === 1 ? 'is' : 'are'} outside and will be deselected. ${n(all - out)} ${all - out === 1 ? 'remains' : 'remain'} selected.`;
  }
  // IDs of entries that were joined to another one (aliases in the catalog):
  // bookmarks and notes move to the entry they now belong to. A note on both
  // keeps both texts.
  function adoptAliases(aliasOf) {
    const list = saved.ids();
    if (list.some((id) => aliasOf.has(id))) saved.write(list.map((id) => aliasOf.get(id) || id));
    const map = notes.all();
    const moved = Object.keys(map).filter((id) => aliasOf.has(id));
    if (!moved.length) return;
    for (const id of moved) {
      const target = aliasOf.get(id);
      const note = map[id];
      delete map[id];
      map[target] = map[target]
        ? { text: map[target].text + '\n\n' + note.text, updated: map[target].updated }
        : note;
    }
    notes.write(map);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', entryPage);
  else entryPage();
})();
