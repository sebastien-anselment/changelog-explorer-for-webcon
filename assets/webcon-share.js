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
  const HEADER_KEY = 'webconCopyHeader';
  const SAVED_KEY = 'webconSaved';
  const NOTES_KEY = 'webconNotes';
  const NOTES_COPY_KEY = 'webconCopyNotes';
  const NOTE_MAX = 4000;
  const ID_PATTERN = /^WCE-\d{2}-\d{4,}$/;
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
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
      // A form (the update report) keeps its own keys: Tab moves between its fields.
      if (event.target.closest('form')) return;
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
  function toast(message, anchor, failed) {
    if (!toastBox) {
      toastBox = document.createElement('div');
      toastBox.className = 'share-toast';
      toastBox.setAttribute('role', 'status');
      toastBox.setAttribute('aria-live', 'polite');
      document.body.append(toastBox);
    }
    toastBox.textContent = (failed ? '' : '✓ ') + message;
    toastBox.classList.toggle('failed', Boolean(failed));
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
    toastTimer = setTimeout(() => toastBox.classList.remove('show'), failed ? 4000 : 1800);
  }

  // The copy menu: one item per format, and whether tables get a header row.
  // count: number of entries, or a text for the menu head.
  function copyMenu(button, rows, head, title) {
    const check = (key, on, label) =>
      `<label class="share-check" data-check="${key}" role="menuitemcheckbox" aria-checked="${on}" tabindex="-1"><input type="checkbox"${on ? ' checked' : ''} tabindex="-1"> ${label}</label>`;
    const box = menu(button, () => {
      const header = headerRow();
      return (
        (head ? `<div class="share-head">${esc(head)}</div>` : '') +
        Object.entries(FORMATS)
          .map(
            ([key, f]) =>
              `<button type="button" role="menuitem" data-format="${key}"><b>${esc(f.label)}</b><span>${esc(f.hint)}</span></button>`,
          )
          .join('') +
        check('header', header, 'Table with header row') +
        check('notes', notesOn(), 'Include my notes')
      );
    });
    if (!box) return;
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
    onChange(listener) {
      savedListeners.add(listener);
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
    onChange(listener) {
      noteListeners.add(listener);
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
  function saveHits(paths, back, extra = {}) {
    try {
      sessionStorage.setItem(HITS_KEY, JSON.stringify({ back, paths, ...extra }));
      return true;
    } catch (e) {
      return false;
    }
  }
  function loadHits() {
    try {
      const hits = JSON.parse(sessionStorage.getItem(HITS_KEY));
      return hits && Array.isArray(hits.paths) ? hits : null;
    } catch (e) {
      return null;
    }
  }
  // The address of an entry page in the results: a build range of the
  // current page goes along (the entry navigation keeps it), and ?read=1.
  function hitHref(path) {
    const query = new URLSearchParams();
    const here = new URLSearchParams(location.search);
    for (const key of ['from', 'to', 'include']) if (here.get(key)) query.set(key, here.get(key));
    query.set('read', '1');
    return path + '?' + query;
  }
  // The picked entries of a search page (webcon-search.js keeps them per page
  // in sessionStorage): Select on an entry page adds to them.
  const PICKED_KEY = 'webconPicked';
  const picks = {
    read(path) {
      try {
        const kept = JSON.parse(sessionStorage.getItem(PICKED_KEY));
        return kept && kept.path === path && Array.isArray(kept.ids) ? kept.ids : [];
      } catch (e) {
        return [];
      }
    },
    write(path, ids) {
      try {
        if (ids.length) sessionStorage.setItem(PICKED_KEY, JSON.stringify({ path, ids }));
        else sessionStorage.removeItem(PICKED_KEY);
      } catch (e) {}
    },
  };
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
    first: '<path d="M6 5v14"/><path d="M18 6l-7 6 7 6"/>',
    prev: '<path d="M15 6l-6 6 6 6"/>',
    next: '<path d="M9 6l6 6-6 6"/>',
    last: '<path d="M18 5v14"/><path d="M6 6l7 6-7 6"/>',
    // « »: a build back or on, as in the build navigation (webcon_render.py).
    'older-release': '<path d="M12 6l-6 6 6 6"/><path d="M19 6l-6 6 6 6"/>',
    'newer-release': '<path d="M5 6l6 6-6 6"/><path d="M12 6l6 6-6 6"/>',
    back: '<path d="M14 6l-6 6 6 6"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>',
    box: '<rect x="4" y="4" width="16" height="16" rx="3"/>',
    ticked: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.5l3 3 5-6"/>',
    // The two ways through the entries: the build (a page) and the list read
    // one after another (an open book, as on Read in the search page).
    build: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
    book: '<path d="M3 5h6a3 3 0 0 1 3 3v12a2 2 0 0 0-2-2H3z"/><path d="M21 5h-6a3 3 0 0 0-3 3v12a2 2 0 0 1 2-2h7z"/>',
    // Where the list comes from (listSource, webcon-search.js).
    search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
    bookmark: '<path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4.5L5 21V4a1 1 0 0 1 1-1z"/>',
    notes: '<path d="M5 4h10l4 4v12H5z"/><path d="M15 4v4h4M8 12h8M8 16h5"/>',
    filter: '<path d="M4 5h16l-6 7.5V19l-4 1.5v-8z"/>',
    sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
    selected: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12.5l3 3 5-6"/>',
  };
  const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${HIT_ICONS[name] || HIT_ICONS.list}</svg>`;
  // Build on an entry page keeps the reading line on the entries of the list
  // (paused: the navigation goes through the build). Reading again, or the
  // list page opened again, ends that.
  function pauseHits(on) {
    const hits = loadHits();
    if (!hits || Boolean(hits.paused) === on) return;
    saveHits(hits.paths, hits.back, { ...hits, paused: on });
  }
  const HINT_KEY = 'webconModeHint';
  // Reading a list (?read=1): the results or the selection of the overview.
  // A line above the navigation:
  //   ‹≡  back to the list, at this entry (Esc);
  //   Select: adds the entry to the selection of the list;
  //   where the list comes from ("CVE", "Bookmarks", "12 selected"), a
  //       popup with all its filters;
  //   Build | Results: the two ways through the entries (R switches).
  // Results: the navigation goes through the list meanwhile:
  //   ‹ ›  previous and next result, across builds;
  //   |‹ ›| the first and last result of this build's run in the list; on
  //        the first (last) one they become « (») to the first result of the
  //        previous build in the list (the last result of the next one);
  //   2 / 485 with the build and the place in it below; it opens the outline
  //        of the results, by build.
  // Shift with the arrow keys steps by build as well. Build gives the
  // navigation back to the build; the line stays on the entries of the list
  // (paused), so Results goes on from there. The page itself stays where it
  // is when switching; only the line and the navigation change.
  function hitsBar() {
    const query = new URLSearchParams(location.search);
    const reading = query.get('read') === '1' || query.get('hits') === '1';
    const nav = document.querySelector('.webcon-nav');
    const hits = loadHits();
    const position = hits ? hits.paths.indexOf(location.pathname) : -1;
    // The mode is in the address: ?read=1 reads the list, without it the
    // navigation pages through the build (Back and shared links keep it).
    const setAddress = (on) => {
      const url = new URL(location.href);
      url.searchParams.delete('hits');
      if (on) url.searchParams.set('read', '1');
      else url.searchParams.delete('read');
      history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    };
    if (!nav || position < 0) {
      // No list with this entry here (an address with ?read=1 opened in
      // another tab, or the list was read anew): the page pages through its
      // build, and the address says so.
      if (reading) setAddress(false);
      return;
    }
    if (!reading && !hits.paused) return;
    const total = hits.paths.length;
    const rows = Array.isArray(hits.rows) && hits.rows.length === total ? hits.rows : null;
    const go = (i) => {
      if (i >= 0 && i < total) location.href = hitHref(hits.paths[i]);
    };
    // Where the reading stands, for "Continue reading" on the search page.
    saveHits(hits.paths, hits.back, { ...hits, at: position });
    // An old address (?hits=1) shows the current name.
    if (query.get('hits') === '1') setAddress(true);
    const selection = hits.kind === 'selected';
    const what = selection ? total.toLocaleString() + ' selected' : plural(total, 'result', 'results');
    const back = new URL(hits.back || '../../../', location.href);
    back.hash = 'hit=' + encodeURIComponent(location.pathname);
    const listPath = new URL(hits.back || '../../../', location.href).pathname;
    // Builds in reading order: this build's run of results (runStart to
    // runEnd), the first result of the run before it, the first of the run
    // after the next one (» skips the next build, as on the build pages).
    const build = (i) => (rows ? rows[i].b : '');
    const here = build(position);
    let runStart = position,
      runEnd = position,
      prevBuild = -1,
      nextBuild = -1,
      skipped = -1;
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
    // The outer buttons (and Shift with the arrow keys): the ends of this run;
    // at the start the start of the run before, at the end » skips a run.
    const leftTo = position > runStart ? runStart : prevBuild,
      rightTo = position < runEnd ? runEnd : nextBuild;
    const inBuild = rows ? rows.map((r, i) => i).filter((i) => build(i) === here) : [];
    // Where the list comes from; lists kept before there was a source say
    // what is read.
    const src = hits.src && hits.src.text ? hits.src : { icon: selection ? 'selected' : 'list', text: what, more: 0, filters: [] };
    const filters = Array.isArray(src.filters) ? src.filters : [];
    const thisBuild = here ? 'build ' + here : 'this build';
    const tips = {
      build: `Build: page through all entries of ${thisBuild}`,
      read: `${selection ? 'Selection' : 'Results'}: read the ${what} one after another, across builds`,
    };
    const bar = document.createElement('div');
    bar.className = 'nav-hits';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Reading a list');
    bar.innerHTML =
      `<a class="hit-back" href="${esc(back.href)}" aria-label="Back to the list" title="Back to the list, at this entry (Esc)">${svg('back')}${svg('list')}<span class="hit-label">Back to list</span></a>` +
      (rows
        ? `<button type="button" class="hit-select" aria-pressed="false">${svg('box')}<span class="hit-select-label">Select</span></button>`
        : '') +
      `<span class="hit-src-wrap"><button type="button" class="hit-src" aria-haspopup="menu" aria-expanded="false">` +
      `${svg(src.icon)}<span class="hit-src-text">${esc(src.text)}</span>` +
      (src.more > 0 ? `<span class="hit-src-more">+${src.more.toLocaleString()}</span>` : '') +
      '</button></span>' +
      '<span class="hit-mode" role="radiogroup" aria-label="Go through">' +
      '<span class="hit-mode-thumb" aria-hidden="true"></span>' +
      `<button type="button" role="radio" data-mode="build" aria-label="Build ${esc(here)}" title="${esc(tips.build)} (R)">${svg('build')}<span class="hit-mode-label">Build</span></button>` +
      `<button type="button" role="radio" data-mode="read" aria-label="${selection ? 'Selection' : 'Results'}, ${esc(what)}" title="${esc(tips.read)} (R)">${svg('book')}<span class="hit-mode-label">${selection ? 'Selection' : 'Results'}</span></button>` +
      '</span>';
    const gap = document.createElement('span');
    gap.className = 'nav-break hits-break';
    nav.prepend(bar, gap);
    // Select: this entry in the picked entries of the list it came from.
    const select = bar.querySelector('.hit-select');
    function paintSelect() {
      if (!select) return;
      const ids = picks.read(listPath),
        on = ids.includes(rows[position].id);
      select.setAttribute('aria-pressed', String(on));
      select.innerHTML =
        svg(on ? 'ticked' : 'box') +
        `<span class="hit-select-label">${on ? 'Selected' : 'Select'}</span>` +
        (ids.length ? `<span class="hit-select-count">${ids.length.toLocaleString()}</span>` : '');
      select.title = on
        ? 'Selected: back in the list it is ticked. Click to take it out of the selection'
        : 'Select this entry: back in the list it is ticked, to copy, share or bookmark the selection';
      select.setAttribute('aria-label', (on ? 'Selected' : 'Select') + (ids.length ? ', ' + plural(ids.length, 'entry', 'entries') + ' selected' : ''));
    }
    select?.addEventListener('click', () => {
      const id = rows[position].id,
        ids = picks.read(listPath);
      picks.write(listPath, ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]);
      paintSelect();
    });
    paintSelect();
    // The source: what is read, and a popup with all filters of the list.
    const srcButton = bar.querySelector('.hit-src');
    srcButton.title =
      `Reading ${what}` + (filters.length ? ': ' + filters.map((f) => f.g + ' ' + f.t).join(', ') : '') + '. Click for details';
    srcButton.setAttribute('aria-label', `Reading ${what}, show the filters`);
    srcButton.addEventListener('click', () =>
      menu(srcButton, () => {
        const item = (b, s) =>
          `<a role="menuitem" href="${esc(back.href)}"><b>${esc(b)}</b><span>${esc(s)}</span></a>`;
        return (
          `<div class="share-head">Reading ${esc(what)}</div>` +
          (filters.length ? filters.map((f) => item(f.g, f.t)).join('') : selection ? item('Selection', 'Entries ticked in the list') : '') +
          item('Back to list', filters.length ? 'Change the filters there' : 'At this entry')
        );
      }),
    );
    // The navigation through the results.
    const pager = nav.querySelector('.nav-pager');
    const own = pager ? [...pager.children] : [];
    const toggle = document.getElementById('nav-outline-toggle');
    const list = document.getElementById('nav-outline-list');
    const filterBox = document.getElementById('nav-outline-filter');
    const step = (name, label, i) => {
      const off = i < 0 || i >= total || i === position;
      const el = document.createElement(off ? 'span' : 'a');
      el.className = 'nav-btn hit-nav';
      if (off) el.setAttribute('aria-disabled', 'true');
      else el.href = hitHref(hits.paths[i]);
      el.setAttribute('aria-label', label);
      el.title = label;
      el.innerHTML = svg(name);
      return el;
    };
    // The arrows follow the list (newest build first, oldest first with a
    // range); the tooltips name the target by age, which holds either way.
    const older = (a, b) => {
      const x = String(a).split('.').map(Number),
        y = String(b).split('.').map(Number);
      for (let k = 0; k < Math.max(x.length, y.length); k++) if ((x[k] || 0) !== (y[k] || 0)) return (x[k] || 0) < (y[k] || 0);
      return false;
    };
    const buildLabel = (i, which, end) =>
      i < 0
        ? (which === 'previous' ? 'First' : 'Last') + ' build in the list'
        : (older(build(i), here) ? 'Older' : 'Newer') + ' build: ' + build(i) + ', ' + end + ' result';
    const skipLabel =
      skipped < 0
        ? 'Last build in the list'
        : nextBuild < 0
          ? 'No build after ' + build(skipped) + ' in the list to skip to'
          : 'Skip build ' + build(skipped) + ': first result in build ' + build(nextBuild);
    const leftStep =
      position > runStart
        ? step('first', 'First result in build ' + here, runStart)
        : step('older-release', buildLabel(prevBuild, 'previous', 'first'), prevBuild);
    const rightStep =
      position < runEnd
        ? step('last', 'Last result in build ' + here, runEnd)
        : step('newer-release', skipLabel, nextBuild);
    const ours = rows
      ? [leftStep, step('prev', 'Previous result', position - 1)]
      : [step('first', 'First result', 0), step('prev', 'Previous result', position - 1)];
    const after = rows
      ? [step('next', 'Next result', position + 1), rightStep]
      : [step('next', 'Next result', position + 1), step('last', 'Last result', total - 1)];
    const saved = toggle && {
      html: toggle.innerHTML,
      label: toggle.getAttribute('aria-label'),
      title: toggle.title,
      src: list?.dataset.src,
      current: list?.dataset.current,
      placeholder: filterBox?.placeholder,
    };
    function inBuildCount(b) {
      let n = 0;
      for (const r of rows) if (r.b === b) n++;
      return n;
    }
    // The outline of the results, in the build outline's panel and format.
    let outlineSrc = '';
    function resultsOutline() {
      if (outlineSrc || !rows) return outlineSrc;
      let html = '',
        lastBuild = null,
        lastGroup = null;
      rows.forEach((r, i) => {
        if (r.b !== lastBuild) {
          if (lastGroup !== null) html += '</ol>';
          const n = inBuildCount(r.b);
          html += `<h3>Build ${esc(r.b)} · ${n === 1 ? '1 result' : n.toLocaleString() + ' results'}</h3>`;
          lastBuild = r.b;
          lastGroup = null;
        }
        if (r.c !== lastGroup) {
          if (lastGroup !== null) html += '</ol>';
          html += `<h4>${esc(r.c || '')}</h4><ol>`;
          lastGroup = r.c;
        }
        html += `<li><a href="${esc(hitHref(hits.paths[i]))}"><span class="num">${i + 1}</span><span class="txt">${esc(r.t || '')}</span></a></li>`;
      });
      if (lastGroup !== null) html += '</ol>';
      return (outlineSrc = URL.createObjectURL(new Blob([html], { type: 'text/html' })));
    }
    // The breadcrumb menus list the builds with results (webcon_render.py).
    let crumbBuilds = null;
    if (rows) {
      crumbBuilds = new Map();
      rows.forEach((r, i) => {
        const e = crumbBuilds.get(r.b);
        if (e) e.n++;
        else crumbBuilds.set(r.b, { n: 1, href: hitHref(hits.paths[i]) });
      });
    }
    let installed = false,
      marked = false;
    // Results: the navigation goes through the list.
    function installReading() {
      if (installed) return;
      installed = true;
      if (!marked) {
        markSearch(searchWords(hits.q));
        marked = true;
      }
      window.__webconHits = crumbBuilds;
      if (!pager || !toggle) return;
      own.forEach((el) => {
        if (el !== toggle) el.style.display = 'none';
      });
      toggle.before(...ours);
      toggle.after(...after);
      toggle.classList.add('hit-pos-btn');
      toggle.innerHTML =
        svg('book') +
        `<span class="hit-where"><b>${(position + 1).toLocaleString()} / ${total.toLocaleString()}</b>` +
        (rows ? `<small>${esc(here)} · ${inBuild.indexOf(position) + 1} / ${inBuild.length}</small>` : '') +
        '</span>';
      toggle.setAttribute('aria-label', `Result ${position + 1} of ${total}, show all results`);
      toggle.title = 'All results, by build';
      if (list && rows) {
        list.dataset.src = resultsOutline();
        list.dataset.current = String(position + 1);
        list.innerHTML = '<p class="outline-empty">Loading entries…</p>';
        if (filterBox) filterBox.placeholder = 'Filter or result number';
        window.__webconOutlineReset?.();
      }
    }
    // Build: the navigation goes through the build again.
    function removeReading() {
      if (!installed) return;
      installed = false;
      window.__webconHits = null;
      [...ours, ...after].forEach((el) => el.remove());
      own.forEach((el) => (el.style.display = ''));
      if (toggle && saved) {
        toggle.classList.remove('hit-pos-btn');
        toggle.innerHTML = saved.html;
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
    const thumb = bar.querySelector('.hit-mode-thumb');
    const srcWrap = bar.querySelector('.hit-src-wrap');
    // The marker under the chosen mode; it glides over (CSS) once placed.
    function placeThumb() {
      const on = radios.find((r) => r.dataset.mode === mode);
      if (!on || !on.offsetWidth) return;
      thumb.style.width = on.offsetWidth + 'px';
      thumb.style.transform = `translateX(${on.offsetLeft}px)`;
    }
    // The source folds away in Build and unfolds in Results.
    function foldSource(open, animate) {
      srcWrap.getAnimations().forEach((a) => a.cancel());
      if (!animate) {
        srcWrap.hidden = !open;
        return;
      }
      if (open) srcWrap.hidden = false;
      const width = srcWrap.getBoundingClientRect().width;
      const frames = reduced()
        ? [{ opacity: 0 }, { opacity: 1 }]
        : [
            { maxWidth: '0px', opacity: 0 },
            { maxWidth: width + 'px', opacity: 1 },
          ];
      const run = srcWrap.animate(open ? frames : frames.slice().reverse(), {
        duration: reduced() ? 160 : 240,
        easing: EASE,
        fill: open ? 'none' : 'forwards',
      });
      if (!open)
        run.finished.then(
          () => {
            srcWrap.hidden = true;
            run.cancel();
          },
          () => {},
        );
    }
    let mode = null;
    function setMode(next, animate) {
      if (next === mode) return;
      const first = mode === null;
      mode = next;
      bar.dataset.mode = next;
      radios.forEach((r) => {
        const on = r.dataset.mode === next;
        r.setAttribute('aria-checked', String(on));
        r.tabIndex = on ? 0 : -1;
      });
      if (next === 'read') installReading();
      else removeReading();
      if (!first) setAddress(next === 'read');
      pauseHits(next === 'build');
      foldSource(next === 'read', !first && animate);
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
            part.animate(
              still || el !== toggle
                ? [{ opacity: 0 }, { opacity: 1 }]
                : [
                    { opacity: 0, transform: 'translateY(5px)' },
                    { opacity: 1, transform: 'none' },
                  ],
              { duration: 220, easing: EASE },
            ),
          );
        });
    }
    setMode(reading ? 'read' : 'build', false);
    // The marker glides only after it was placed once (fonts may come late).
    requestAnimationFrame(() => {
      placeThumb();
      requestAnimationFrame(() => bar.classList.add('ready'));
    });
    document.fonts?.ready.then(placeThumb);
    addEventListener('resize', placeThumb);
    radios.forEach((r) =>
      r.addEventListener('click', () => {
        hideHint();
        setMode(r.dataset.mode, true);
      }),
    );
    // A radio group: the arrow keys move between the two modes.
    bar.querySelector('.hit-mode').addEventListener('keydown', (event) => {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      event.stopPropagation();
      const next = mode === 'read' ? 'build' : 'read';
      setMode(next, true);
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
      true,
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
        if (!escBusy) location.href = back.href;
        return;
      }
      if ((event.key === 'r' || event.key === 'R') && !event.shiftKey) {
        event.preventDefault();
        hideHint();
        setMode(mode === 'read' ? 'build' : 'read', true);
        return;
      }
      if (mode !== 'read' || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
      event.preventDefault();
      if (event.shiftKey) go(event.key === 'ArrowLeft' ? leftTo : rightTo);
      else go(position + (event.key === 'ArrowLeft' ? -1 : 1));
    });
    const panel = document.querySelector('.entry-panel');
    let start = null;
    panel?.addEventListener(
      'touchstart',
      (event) => {
        const t = event.touches[0];
        // Not from something that scrolls sideways itself (wide tables, code).
        const scroller = event.target.closest?.('pre, table, .table-wrap');
        start =
          event.touches.length === 1 && !scroller ? { x: t.clientX, y: t.clientY, at: Date.now() } : null;
      },
      { passive: true },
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
      { passive: true },
    );
  }

  // ------------------------------------------------------------------------
  // Entry page
  // ------------------------------------------------------------------------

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
      saved.onChange(show);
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
    hitsBar();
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
    addEventListener('pagehide', store);
    notes.onChange(() => {
      paint();
      // Another tab or an import changed it; not while typing here.
      if (!timer && document.activeElement !== area) area.value = notes.get(id);
    });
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
      if (event.key === 'Escape' && notePanel) {
        event.stopPropagation();
        closeNotePanel(true);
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
  };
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
