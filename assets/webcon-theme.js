// Theme selection for every page. Loaded in <head> so the theme is applied
// before the first paint; the switcher is built once the page is parsed.
(() => {
  'use strict';
  const KEY = 'webconChangelogTheme';
  const root = document.documentElement;
  const dark = matchMedia('(prefers-color-scheme: dark)');

  // Scene orientation: tall windows get the portrait scenes (class
  // scene-portrait). Around 1:1 there is some hysteresis, so resizing near a
  // square window does not flip back and forth; a switch fades the scene out
  // and in again.
  if (typeof innerWidth === 'number' && innerHeight) {
    const ratio = () => innerWidth / innerHeight;
    root.classList.toggle('scene-portrait', ratio() < 1);
    let busy = false;
    addEventListener('resize', () => {
      const portrait = root.classList.contains('scene-portrait');
      if (busy || (portrait ? ratio() < 1.15 : ratio() > 0.87)) return;
      busy = true;
      root.classList.add('scene-switching');
      setTimeout(() => {
        const now = root.classList.contains('scene-portrait');
        root.classList.toggle('scene-portrait', now ? ratio() < 1.15 : ratio() <= 0.87);
        dispatchEvent(new Event('webcon-scene-orientation'));
        requestAnimationFrame(() => root.classList.remove('scene-switching'));
        setTimeout(() => (busy = false), 320);
      }, 300);
    });
  }

  // Theme settings from config/themes.json, built in when the site is
  // rendered (Render-WebconSite.py, webcon_themes.py). Without them (the bare
  // source file) only Light, Dark and System are offered.
  const CONFIG = {"default":"system","themes":[{"id":"light","label":"Light","group":"Mode","enabled":true,"colors":["#f5f7fa","#143d62"]},{"id":"dark","label":"Dark","group":"Mode","enabled":true,"colors":["#0f1620","#2f7fc1"]},{"id":"system","label":"System","group":"Mode","enabled":true,"colors":["#f5f7fa","#0f1620"]},{"id":"neon","label":"Neon sunset","group":"Specials","enabled":true,"colors":["#476186","#a577a6","#fdac8f","#febc5c"],"break":{"icon":"🌴","label":"Sunset break"},"easterEggs":true},{"id":"windsurf","label":"Windsurf","group":"Specials","enabled":true,"colors":["#3f97d8","#1fa7bd","#e3ef2f","#f4e3b5"],"break":{"icon":"🏄","label":"Surf break"},"easterEggs":true,"favicon":"windsurf-favicon.svg"},{"id":"matrix","label":"Matrix","group":"Specials","enabled":true,"colors":["#030805","#0e3a1b","#33ff66","#c8ffd4"],"break":{"icon":"⌨️","label":"Matrix break"},"easterEggs":true,"bootLog":true},{"id":"xmas","label":"Christmas","group":"Specials","enabled":true,"colors":["#0f3d2e","#b8322a","#f3d36b","#fbf7f0"],"season":{"from":"advent1","to":"12-26"},"break":{"icon":"❄️","label":"Snow break"}},{"id":"newyear","label":"New Year's Eve","group":"Specials","enabled":true,"colors":["#070912","#f5c542","#ff6fb5","#6fd3ff"],"season":{"from":"12-27","to":"01-01"},"break":{"icon":"🎆","label":"Firework break"}}]} || {
    default: 'system',
    themes: [
      { id: 'light', label: 'Light', group: 'Mode', colors: ['#f5f7fa', '#143d62'] },
      { id: 'dark', label: 'Dark', group: 'Mode', colors: ['#0f1620', '#2f7fc1'] },
      { id: 'system', label: 'System', group: 'Mode', colors: ['#f5f7fa', '#0f1620'] },
    ],
  };
  // What's new on the site (scripts/whats-new.json): its newest item, built
  // in when the site is rendered (webcon_whatsnew.py). The header links the
  // page (the side panel on phones); a dot on the link and on the menu button
  // shows an item this browser has not seen yet. A first visit shows no dot,
  // everything would be new then. Opening the page marks everything as seen.
  const NEWS = {"id":"2026-12-22-select-and-read","date":"2026-12-22"};
  const NEWS_KEY = 'webconNewsSeen';
  // The header keeps room for the link from the first paint on (webcon-theme.css).
  if (NEWS) root.classList.add('news-menu');
  // Switched-off themes are gone everywhere.
  const THEMES = CONFIG.themes.filter((t) => t.enabled !== false);
  const settings = (id) => THEMES.find((t) => t.id === id) || {};
  // Easter eggs of a theme: on unless switched off in the config.
  const eggsOn = (id) => settings(id).easterEggs !== false;

  // First Sunday of Advent: the fourth Sunday before 25 December.
  function firstAdvent(year) {
    const christmas = new Date(year, 11, 25);
    const back = christmas.getDay() === 0 ? 28 : christmas.getDay() + 21;
    return new Date(year, 11, 25 - back);
  }

  // Easter Sunday (Gregorian calendar; anonymous Gregorian algorithm).
  function easter(year) {
    const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
    return new Date(year, month - 1, day);
  }

  // A season day of the config in a given year: "MM-DD", "advent1" or
  // "easter", optionally with an offset in days ("easter-2", "advent1+7").
  function seasonDay(text, year) {
    const m = /^(?:(\d\d)-(\d\d)|(advent1|easter))([+-]\d+)?$/.exec(text);
    if (!m) return null;
    const base = m[3] === 'advent1' ? firstAdvent(year) : m[3] === 'easter' ? easter(year) : new Date(year, +m[1] - 1, +m[2]);
    return new Date(base.getFullYear(), base.getMonth(), base.getDate() + (m[4] ? +m[4] : 0));
  }

  // Is a day within a season (both ends included)? A season may run over New
  // Year ("12-27" to "01-01"): then it started in the previous year or ends
  // in the next one.
  function inSeason(season, day) {
    const year = day.getFullYear();
    for (const y of [year - 1, year]) {
      const from = seasonDay(season.from, y);
      let to = seasonDay(season.to, y);
      if (!from || !to) return false;
      if (to < from) to = seasonDay(season.to, y + 1);
      if (day >= from && day <= to) return true;
    }
    return false;
  }

  // Seasonal themes offered on a day (visitor's local date).
  function seasonal(today = new Date()) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    return THEMES.filter((t) => t.season && inSeason(t.season, day)).map((t) => t.id);
  }

  function available() {
    const season = seasonal();
    return THEMES.filter((t) => !t.season || season.includes(t.id));
  }

  // ?theme=<id> in the URL chooses the theme (and keeps it, like a choice in
  // the theme menu). Seasonal themes work this way all year.
  function stored() {
    const asked = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('theme');
    if (THEMES.some((t) => t.id === asked)) {
      try {
        if (available().some((t) => t.id === asked)) localStorage.setItem(KEY, asked);
      } catch (e) {}
      return asked;
    }
    let value = null;
    try {
      value = localStorage.getItem(KEY);
    } catch (e) {}
    return available().some((t) => t.id === value) ? value : CONFIG.default || 'system';
  }

  function apply(choice) {
    root.dataset.theme = choice === 'system' ? (dark.matches ? 'dark' : 'light') : choice;
    root.dataset.themeChoice = choice;
  }

  apply(stored());
  // Phones: the header buttons go into the side panel (sidePanel()); the
  // header leaves room for the menu button alone from the first paint on.
  root.classList.add('side-menu');

  // Matrix: the boot log is shown once per visit (browser tab). Until it is on
  // screen the page stays hidden (class mx-booting), so it does not flash up
  // first; should anything go wrong, the page shows after 2.5 s anyway.
  const BOOT_KEY = 'webconMatrixBoot';
  const SCRIPT = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : '';
  const bootSeen = () => {
    try {
      return sessionStorage.getItem(BOOT_KEY) === '1';
    } catch (e) {
      return true;
    }
  };
  const bootLog = () => settings('matrix').bootLog !== false;
  if (root.dataset.theme === 'matrix' && bootLog() && !matchMedia('(prefers-reduced-motion: reduce)').matches && !bootSeen()) {
    root.classList.add('mx-booting');
    setTimeout(() => root.classList.remove('mx-booting'), 2500);
  }
  dark.addEventListener('change', () => {
    if (root.dataset.themeChoice === 'system') apply('system');
  });

  const ICON =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21a9 9 0 1 1 9-9c0 2.5-2 3.5-3.5 3.5H15a2 2 0 0 0-1.5 3.3c.4.5.5 1 .5 1.2 0 .6-.9 1-2 1z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/><circle cx="17" cy="11" r="1"/></svg>';

  // The "break" per scene theme: icon and name (also the title of the
  // rolled-up panel).
  const BREAKS = Object.fromEntries(THEMES.filter((t) => t.break).map((t) => [t.id, [t.break.icon, t.break.label]]));

  function build(slot) {
    const wrapper = document.createElement('div');
    wrapper.className = 'theme-switcher';
    const button = document.createElement('button');
    button.type = 'button';
    button.innerHTML = ICON;
    button.setAttribute('aria-label', 'Colour theme');
    button.setAttribute('title', 'Colour theme');
    button.setAttribute('aria-haspopup', 'true');
    button.setAttribute('aria-expanded', 'false');
    const menu = document.createElement('div');
    menu.className = 'theme-menu ' + (slot.dataset.themeSlot === 'up' ? 'up' : 'down');
    menu.setAttribute('role', 'menu');
    menu.hidden = true;
    let group = null;
    for (const theme of available()) {
      if (theme.group !== group) {
        if (group) menu.insertAdjacentHTML('beforeend', '<div class="theme-separator"></div>');
        const heading = document.createElement('div');
        heading.className = 'theme-group';
        heading.textContent = theme.group;
        menu.append(heading);
        group = theme.group;
      }
      const item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role', 'menuitemradio');
      item.dataset.theme = theme.id;
      const swatch = document.createElement('span');
      swatch.className = 'theme-swatch';
      for (const color of theme.colors) {
        const bar = document.createElement('i');
        bar.style.background = color;
        swatch.append(bar);
      }
      const label = document.createElement('span');
      label.textContent = theme.label;
      item.append(swatch, label);
      item.addEventListener('click', () => {
        apply(theme.id);
        try {
          localStorage.setItem(KEY, theme.id);
        } catch (e) {}
        sync();
        close();
      });
      menu.append(item);
    }
    // Scene themes: the "break" (sceneView) rolls the entry panel away to
    // show the whole scene; offered only where a page has such a panel.
    const breakLine = document.createElement('div');
    breakLine.className = 'theme-separator';
    const breakHead = document.createElement('div');
    breakHead.className = 'theme-group';
    breakHead.textContent = 'Fun';
    const brk = document.createElement('button');
    brk.type = 'button';
    brk.className = 'theme-break';
    brk.setAttribute('role', 'menuitem');
    brk.innerHTML = '<span class="theme-break-icon"></span><span></span>';
    brk.addEventListener('click', () => {
      close();
      if (window.webconTheme.playground) window.webconTheme.playground.toggle();
    });
    menu.append(breakLine, breakHead, brk);
    function sync() {
      for (const item of menu.querySelectorAll('[data-theme]'))
        item.setAttribute('aria-checked', String(item.dataset.theme === root.dataset.themeChoice));
      const pg = window.webconTheme.playground, info = BREAKS[root.dataset.theme];
      const show = Boolean(info && pg && pg.available());
      breakLine.hidden = breakHead.hidden = brk.hidden = !show;
      if (!show) return;
      brk.firstChild.textContent = info[0];
      brk.lastChild.textContent = pg.active() ? 'End break' : info[1];
    }
    function close() {
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    }
    button.addEventListener('click', () => {
      const opening = menu.hidden;
      sync();
      menu.hidden = !opening;
      button.setAttribute('aria-expanded', String(opening));
    });
    document.addEventListener('pointerdown', (e) => {
      if (!wrapper.contains(e.target)) close();
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hidden) {
        close();
        button.focus();
      }
    });
    // The side panel (phones) shows the menu permanently: it asks for the
    // current choice whenever it opens.
    wrapper.addEventListener('webcon-sync', sync);
    wrapper.append(button, menu);
    // Takes the place of the identical button already in the HTML.
    slot.replaceChildren(wrapper);
  }

  // The scene background ends at the top edge of the fixed footer bar, whose
  // height differs between overview pages, entry pages and screen widths.
  // The scenes end just above that bar (--scene-lift): its height plus,
  // on phones, the part of the large viewport that the browser's toolbar
  // covers (measured once per width, so the scene does not jump while the
  // toolbar slides in and out). A change (the range line appearing or going)
  // moves the scene smoothly; while the bar animates its own height
  // (class scene-bar-moving), the scene follows it frame by frame instead.
  // Every change is announced (webcon-scene-lift), so that what is pinned to
  // the scene moves along with it.
  function trackFooter() {
    const footer = document.querySelector('nav.pager, .webcon-nav');
    if (footer) {
      // Below the bar, outside it: a child would change nothing in its layout,
      // but the panels docked onto the bar must not depend on it in any way.
      const cap = document.createElement('span');
      cap.className = 'footer-cap';
      cap.setAttribute('aria-hidden', 'true');
      footer.after(cap);
    }
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;top:0;left:0;width:0;height:100vh;height:100lvh;visibility:hidden;pointer-events:none';
    document.body.append(probe);
    let toolbar = 0, width = 0, lift = '';
    const set = () => {
      if (innerWidth !== width) {
        width = innerWidth;
        toolbar = Math.max(0, probe.offsetHeight - innerHeight);
      }
      const bar = footer ? footer.offsetHeight : 0;
      root.style.setProperty('--scene-footer', bar + 'px');
      const next = bar + toolbar + 6 + 'px';
      root.style.setProperty('--scene-lift', next);
      if (lift && next !== lift) dispatchEvent(new Event('webcon-scene-lift'));
      lift = next;
    };
    set();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('scene-lift-ready')));
    if (footer && 'ResizeObserver' in window) new ResizeObserver(set).observe(footer);
    addEventListener('resize', set);
  }

  // Sticky page header: its height for sticky table headings and jump targets,
  // and a slimmer header once the page is scrolled (with hysteresis, because
  // the header shrinking moves the content).
  function trackHeader() {
    const header = document.querySelector('body > header');
    if (!header) return;
    // The header is fixed above a placeholder of its full height, so its
    // shrinking never changes the page length or moves the content: no
    // feedback with the scroll position, however short the page is.
    const holder = document.createElement('div');
    holder.className = 'header-placeholder';
    holder.setAttribute('aria-hidden', 'true');
    header.after(holder);
    root.classList.add('header-fixed');
    let scrolled = false;
    // Exact heights, not rounded ones: the placeholder takes exactly the
    // header's room, so nothing below moves by a fraction of a pixel when the
    // header becomes fixed.
    const exact = () => header.getBoundingClientRect().height + 'px';
    const set = () => {
      root.style.setProperty('--header-h', exact());
      if (!scrolled && !busy()) root.style.setProperty('--header-full', exact());
    };
    let busyUntil = 0;
    const busy = () => performance.now() < busyUntil;
    set();
    if ('ResizeObserver' in window) new ResizeObserver(set).observe(header, { box: 'border-box' });
    // After growing back, take the full height again once the header is at rest.
    header.addEventListener('transitionend', () => {
      if (!scrolled) root.style.setProperty('--header-full', exact());
    });
    const update = () => {
      const y = window.scrollY;
      if (!scrolled && y > 60) scrolled = true;
      else if (scrolled && y < 8) scrolled = false;
      else return;
      busyUntil = performance.now() + 320;
      root.classList.toggle('scrolled', scrolled);
    };
    update();
    addEventListener('scroll', update, { passive: true });
  }

  // Lines that must stay on one line, whatever the theme's font: the page
  // title in the folded header and the entry count of the overview. Each is
  // measured in its own font and, where it would not fit, set just small
  // enough (not below a floor) instead of being cut off or wrapped.
  function fitLines() {
    const header = document.querySelector('body > header');
    const title = header && header.querySelector('h1');
    const count = document.getElementById('count');
    // The links of an entry (build, PDF pages, download) as one row of pills:
    // where they would wrap, the row is zoomed out a little (not below 75 %).
    const fitPills = () => {
      const pills = document.querySelector('h2.entry-meta');
      if (!pills) return;
      pills.style.zoom = '';
      pills.style.flexWrap = 'nowrap';
      const need = pills.scrollWidth, have = pills.clientWidth;
      pills.style.flexWrap = '';
      if (!need || !have || need <= have) return;
      // Rounding of borders and gaps at the zoomed size can still push the
      // last pill down: then a little further, as long as the floor allows.
      const oneRow = () => new Set([...pills.children].map((el) => Math.round(el.getBoundingClientRect().top))).size <= 1;
      for (let zoom = Math.floor((have / need) * 1000) / 1000 - 0.002; zoom >= 0.75; zoom -= 0.01) {
        pills.style.zoom = String(zoom);
        if (oneRow()) return;
      }
      pills.style.zoom = '';
    };
    // The page title: measured at the folded size (20px) on one line.
    const fitTitle = () => {
      if (!title || title.classList.contains('mx-typing')) return;
      // A copy in the same place (same id and selectors, so the same font),
      // without the release date on its own line below the title.
      const probe = title.cloneNode(true);
      probe.querySelectorAll('.release-date').forEach((el) => el.remove());
      probe.classList.remove('mx-typing');
      probe.setAttribute('aria-hidden', 'true');
      Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', left: '0', top: '0', width: 'max-content',
        whiteSpace: 'nowrap', fontSize: '20px', transition: 'none', overflow: 'visible', textOverflow: 'clip' });
      header.append(probe);
      const need = probe.getBoundingClientRect().width;
      probe.remove();
      const have = title.clientWidth;
      if (!need || !have) return;
      // The largest size that fits, for the folded (20px) and the full title.
      const size = Math.max(12, Math.floor((20 * have * 10) / need) / 10);
      root.style.setProperty('--header-fit', Math.min(20, size) + 'px');
      root.style.setProperty('--header-fit-full', Math.min(24, size) + 'px');
    };
    // The count: its text at the stylesheet's size against the bar's width.
    const fitCount = () => {
      if (!count) return;
      count.style.fontSize = '';
      count.style.whiteSpace = 'nowrap';
      const range = document.createRange();
      range.selectNodeContents(count);
      const need = range.getBoundingClientRect().width, box = count.parentElement;
      count.style.whiteSpace = '';
      const have = box ? box.clientWidth : 0;
      if (!need || !have || need <= have) return;
      const base = parseFloat(getComputedStyle(count).fontSize);
      const size = Math.floor((base * have * 10) / need) / 10 - 0.1;
      if (size >= 11) count.style.fontSize = size + 'px';
    };
    const fit = () => {
      fitTitle();
      fitCount();
      fitPills();
    };
    let width = innerWidth, frame = 0;
    const later = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    };
    fit();
    // Another entry in this page (webcon-turn.js): before it is painted.
    addEventListener('webcon-page', fitPills);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(later);
    addEventListener('resize', () => {
      if (innerWidth !== width) {
        width = innerWidth;
        later();
      }
    });
    new MutationObserver(later).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    if (title) new MutationObserver(later).observe(title, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['class'] });
    if (count) new MutationObserver(later).observe(count, { childList: true, characterData: true, subtree: true });
  }

  // Container for the animated parts of the Neon sunset scene (shown by CSS
  // only in that theme). Decorative, so hidden from assistive technology.
  function addSceneEffects() {
    if (document.querySelector('.scene-fx')) return;
    const fx = document.createElement('div');
    fx.className = 'scene-fx';
    fx.setAttribute('aria-hidden', 'true');
    // Sun, sea, up to seven palms (trunk with the crown as child), dusk and
    // birds; the generated CSS places and animates them.
    // Drawing order: sun, sea (waves, surf, reflection), birds, palms, dusk
    // over all of them (so everything darkens alike).
    let html =
      '<span class="fx-back"></span><span class="fx-sun"><i></i></span><span class="fx-clouds"></span><span class="fx-waves-a"></span>' +
      '<span class="fx-waves-b"></span><span class="fx-surf-1"></span><span class="fx-surf-2"></span><span class="fx-surf-3"></span><span class="fx-surf-4"></span><span class="fx-foam-1"></span><span class="fx-foam-2"></span><span class="fx-foam-3"></span><span class="fx-foam-4"></span><span class="fx-glitter"></span>' +
      // Birds fly over the sea, behind the palms.
      '<span class="fx-birds"><i></i><i></i><i></i></span>';
    for (let n = 1; n <= 7; n++) html += `<span class="fx-palm-${n}"><i></i></span>`;
    fx.innerHTML = html + '<span class="fx-dusk"></span>';
    document.body.prepend(fx);
    // Nearer palms (trunk base lower on screen) are drawn later, in front of
    // farther ones; whatever happens at a palm's foot (a monkey running off,
    // a coconut) is inserted right after it, so only nearer palms cover it.
    // The order depends on the layout (landscape or portrait).
    const depth = () => {
      const palms = [...fx.querySelectorAll('[class^="fx-palm-"]')];
      const base = (p) => p.offsetTop + parseFloat(getComputedStyle(p).transformOrigin.split(' ')[1] || 0);
      const sorted = palms.slice().sort((a, b) => base(a) - base(b));
      if (sorted.some((p, i) => p !== palms[i])) sorted.forEach((p) => fx.querySelector('.fx-dusk').before(p));
    };
    depth();
    addEventListener('webcon-scene-orientation', depth);
  }

  // A tap or click outside an open panel or menu only closes it: it does not
  // follow a link or press a button behind it. Buttons that open a panel or
  // menu of their own still work (the open one closes first).
  function guardOutsideTaps() {
    const openPanels = () => [
      ...document.querySelectorAll('.share-ask[open], .share-pop:not(.hit-hint), .filters.open, .action-sheet.open, details.multi[open]'),
      ...['nav-menu', 'nav-outline', 'webcon-side'].map((id) => document.getElementById(id)).filter((el) => el && !el.hidden),
    ];
    let swallow = false;
    addEventListener(
      'pointerdown',
      (event) => {
        const panels = openPanels();
        swallow =
          panels.length > 0 &&
          !panels.some((panel) => panel.contains(event.target)) &&
          !event.target.closest?.('[aria-haspopup], [aria-expanded], summary');
      },
      true,
    );
    addEventListener(
      'click',
      (event) => {
        if (!swallow) return;
        swallow = false;
        event.preventDefault();
        event.stopPropagation();
      },
      true,
    );
  }

  // Links to all builds (the house icon, data-clean) open a clean list: the
  // selection and the list being read are dropped; filters live in the address.
  function cleanStart() {
    document.addEventListener('click', (event) => {
      if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey) return;
      if (!event.target.closest?.('a[data-clean]')) return;
      try {
        for (const key of ['webconPicked', 'webconHits', 'webconList']) sessionStorage.removeItem(key);
      } catch (e) {}
    });
  }

  // The list this tab showed last (webconList, webcon-search.js) as a way
  // back: kind 'range' or 'report' with one of them, as on the entry pages,
  // 'list' with a selection, a search or a filter; null when it was simply all
  // builds.
  window.webconListBack = () => {
    const siteRoot = new URL('../', SCRIPT || location.href);
    let at = null,
      picked = 0;
    try {
      picked = (JSON.parse(sessionStorage.getItem('webconPicked'))?.ids || []).length;
      at = new URL(sessionStorage.getItem('webconList'));
    } catch (e) {}
    // Only lists of this site (the preview is a site of its own).
    const inside = at && at.origin === location.origin && at.pathname.startsWith(siteRoot.pathname);
    if (!inside || at.pathname.slice(siteRoot.pathname.length).startsWith('preview/')) at = null;
    if (!at) return picked ? { href: siteRoot.href, kind: 'list' } : null;
    const query = at.searchParams;
    if (query.get('from') || query.get('to')) return { href: at.href, kind: query.get('report') === '1' ? 'report' : 'range' };
    const plain = ['view', 'theme', 'group'];
    if (picked || at.pathname !== siteRoot.pathname || [...query.keys()].some((key) => !plain.includes(key))) return { href: at.href, kind: 'list' };
    return null;
  };
  // What's new and Source data issues: that way back next to All builds.
  function listBackButton() {
    const bar = document.querySelector('nav.pager[data-list-back]'),
      back = bar && window.webconListBack();
    if (!back) return;
    // Names and icons as in the bar of the entry pages (webcon-share.js).
    const [text, icon] = {
      range: ['Builds in range', '<path d="M4 5v14M20 5v14M8 12h8M11 9l-3 3 3 3M13 9l3 3-3 3"/>'],
      report: ['Update report', '<path d="M4 17l5-5 4 4 7-8"/><path d="M15 8h5v5"/>'],
      list: ['Back to list', '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>'],
    }[back.kind];
    const link = document.createElement('a');
    link.className = 'pager-btn';
    link.href = back.href;
    link.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 6l-6 6 6 6"/></svg>' +
      '<svg viewBox="0 0 24 24" aria-hidden="true">' +
      icon +
      '</svg><span>' +
      text +
      '</span>';
    bar.append(link);
  }

  // Container for the Windsurf scene (shown by CSS only in that theme): the
  // layers of tools/make_windsurf_backgrounds.py in drawing order, the dune
  // in front of the sea with its grass tufts (each sways round its root). The
  // clouds move up a little faster than the page scrolls (parallax, at most
  // 90 px); with reduced motion they stay put.
  function addSurfScene() {
    if (document.querySelector('.surf-fx')) return;
    const fx = document.createElement('div');
    fx.className = 'surf-fx';
    fx.setAttribute('aria-hidden', 'true');
    let html = '<span class="ws-back"></span><span class="ws-clouds"></span><span class="ws-chop-a"></span><span class="ws-chop-b"></span>';
    for (let n = 1; n <= 5; n++) html += `<span class="ws-swell-${n}"></span>`;
    for (let n = 1; n <= 3; n++) html += `<span class="ws-wash-${n}"></span><span class="ws-foam-${n}"></span>`;
    html += '<span class="ws-dune"></span>';
    for (let n = 1; n <= 11; n++) html += `<span class="ws-tuft-${n}"></span>`;
    fx.innerHTML = html + '<span class="ws-flag"><i></i></span>';
    document.body.prepend(fx);
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const update = () => {
      frame = 0;
      const shift = root.dataset.theme === 'windsurf' && !still.matches ? Math.min(90, scrollY * 0.08) : 0;
      fx.style.setProperty('--ws-parallax', shift.toFixed(1));
    };
    addEventListener('scroll', () => { if (!frame) frame = requestAnimationFrame(update); }, { passive: true });
    still.addEventListener('change', update);
    update();
  }

  // Windsurf session. One surfer sails out to sea on a slant, jumps the
  // waves coming in, jibes, rides back towards the beach on the waves, jibes
  // again, and so on. Each rider has a heading (yaw): drawn with CSS 3D
  // (rotateY), board and rig as separate layers, so a jibe turns in depth
  // and the sail flips a little ahead of the board. Jumps follow the waves:
  // sailing out, he rides up the face of a crest coming at him and takes off
  // when it passes under him, then flies under gravity and lands on the
  // fin. One or two guests cross on lines of their own (one on portrait
  // screens), sometimes racing him a little further in or out; nobody comes
  // close to anyone else, and nobody ever falls. Gusts darken the water as
  // they cross it downwind; whoever they reach speeds up, and the flag on
  // the dune flutters harder. While the visitor scrolls or types, everyone
  // slows down and jumps lower; in a hidden tab or another theme nothing
  // runs; with reduced motion the surfer stands still.
  function surfSession() {
    const fx = document.querySelector('.surf-fx');
    if (!fx) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const px = (v) => v.toFixed(1) + 'px';
    const DEG = 180 / Math.PI, TAU = Math.PI * 2;
    const norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
    // Sail colours: cloth and trim (luff sleeve, battens). The main rider's
    // sail is petrol with neon yellow.
    const SAILS = [['#13808c', '#e3ef2f'], ['#ffc93c', '#2a9df4'], ['#e0457b', '#ffe3ef'], ['#7b5cff', '#7ee0c3'], ['#ff6b4a', '#ffd166']];

    // The rider, drawn facing right with the waterline at the origin; both
    // layers have the view box as their box, so the waterline lies at
    // (170, 220) in each.
    const OX = 170, OY = 220;
    const box = (body) => `<svg viewBox="-${OX} -${OY} 260 240" width="260" height="240" aria-hidden="true">${body}</svg>`;
    // The board is one 3D object: the deck seen from above (with its wake),
    // nose to the right, centred on the mast foot, and standing under its
    // edge the rail in side view with the fin under the tail. Both share one
    // 3D frame, so they always turn together, and the board looks right
    // from every side, nose-on in a jibe too.
    const deckBox = (body) => `<svg viewBox="-220 -60 300 120" width="300" height="120" aria-hidden="true">${body}</svg>`;
    let decks = 0;
    function deckSvg([, accent]) {
      const id = `ws-foam-${++decks}`;
      return deckBox(
        // The wake: two arms of foam and churned water between them, all
        // thinning out behind the board, with some spray off the tail.
        `<defs><linearGradient id="${id}" x1="1" x2="0" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".45" stop-color="#fff" stop-opacity=".32"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient></defs>` +
          `<g class="ws-wake"><path d="M-46-7Q-110-22-214-50Q-120-16-46-1zM-46 7Q-110 22-214 50Q-120 16-46 1zM-48-5Q-120-9-196 0Q-120 9-48 5z" fill="url(#${id})"/>` +
          `<path d="M-62-13h.1M-74-21h.1M-88-17h.1M-66 14h.1M-80 22h.1M-94 17h.1M-104-27h.1M-110 28h.1" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7"/></g>` +
          `<path d="M-54-11Q-10-15 40-9Q62-4 64 0Q62 4 40 9Q-10 15-54 11Q-58 0-54-11z" fill="#fff" stroke="#c9d6df" stroke-width="1.5"/>` +
          `<path d="M-46 0H50" stroke="${accent}" stroke-width="3"/>` +
          `<path d="M-38-7q4-4 8 0M-38 7q4 4 8 0M-20-7q4-4 8 0M-20 7q4 4 8 0" fill="none" stroke="#2b3440" stroke-width="2"/>` +
          `<circle cx="6" cy="0" r="2.5" fill="#2b3440"/>`,
      );
    }
    // The rail: up is the deck side, down goes into the water.
    function railSvg([, accent]) {
      return deckBox(
        `<path d="M-54-2Q-10-3 40-2Q58-1 64-4Q62 2 40 4Q-10 5-54 4z" fill="#eef3f6" stroke="#c9d6df" stroke-width="1.2"/>` +
          `<path d="M-50 1H50" stroke="${accent}" stroke-width="1.6"/><path d="M-38 4L-46 17L-52 4z" fill="#2b3440" opacity=".85"/>`,
      );
    }
    // Rig and rider are drawn in 3D: every point is given on the board, u
    // towards the nose, v to the left, h up from the mast foot, and projected
    // on every frame. So the sail can swing round the mast and the rider can
    // walk round it, and both look right from every side.
    //
    // The sail: tall and narrow, the luff in a sleeve along the slightly bent
    // mast, a narrow head with a cap, the leech bulging out to its widest a
    // little below the middle and coming back to the clew low down; a short
    // foot from the clew down to the tack; a wishbone boom, five battens, a
    // large monofilm window. Points on it are [c, h, q]: c behind the mast, h
    // up, q from the luff (0) to the leech (1), for the belly of the sail.
    const SAIL = (() => {
      const quad = (a, b, c, t) => a.map((_, i) => (1 - t) ** 2 * a[i] + 2 * (1 - t) * t * b[i] + t * t * c[i]);
      const cub = (a, b, c, d, t) => a.map((_, i) => (1 - t) ** 3 * a[i] + 3 * (1 - t) ** 2 * t * b[i] + 3 * (1 - t) * t * t * c[i] + t ** 3 * d[i]);
      const steps = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
      const T = [-6, 6], M = [-14, 124], H = [8, 242];                       // tack, mast bend, head
      const C = [92, 50], L1 = [46, 214], L2 = [122, 118], F = [40, 18];     // clew, leech (roach), foot
      const luff = (t) => [...quad(T, M, H, t), 0], leech = (u) => [...cub(H, L1, L2, C, u), 1];
      const across = (t, u, q) => luff(t).map((v, i) => v + (leech(u)[i] - v) * q);
      const boom = (q) => {
        const b = luff(0.4), e = leech(1);
        return [b[0] + (e[0] - b[0]) * q, b[1] + (e[1] - b[1]) * q - 24 * q * (1 - q), q];
      };
      return {
        outline: [...steps(8, luff), ...steps(10, leech), ...steps(4, (t) => [...quad(C, F, T, t), 1 - t])],
        window: [...steps(4, (k) => across(0.34 + 0.28 * k, 0.66 - 0.3 * k, 0)), ...steps(4, (k) => across(0.62 - 0.28 * k, 0.36 + 0.3 * k, 1))],
        battens: [[0.9, 0.12], [0.77, 0.25], [0.63, 0.4], [0.49, 0.56], [0.35, 0.72]].map(([t, u]) => steps(4, (q) => across(t, u, q * 0.92))),
        mast: steps(8, luff),
        cap: [...steps(2, (k) => luff(1 - 0.04 * k)), leech(0.04)],
        boom: steps(6, boom),
        grip: boom,
        // Points all over the cloth, to tell what is in front (see drawRig()).
        cloth: [0.05, 0.2, 0.35, 0.5, 0.65, 0.8, 0.95].flatMap((t) => [0, 0.2, 0.4, 0.6, 0.8, 1].map((q) => across(t, 1 - t, q))),
      };
    })();
    function rigSvg([cloth, trim]) {
      const W = '#1d2b3a', line = (part, colour, width, extra = '') => `<path data-part="${part}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"${extra}/>`;
      const sailLayer = box(
        line('far', '#2b3440', 2.6) +
          `<path data-part="outline" fill="${cloth}" stroke="#fff" stroke-width="1.4" stroke-opacity=".7" stroke-linejoin="round"/>` +
          '<path data-part="window" fill="#f1f8fa" opacity=".82"/>' +
          line('battens', trim, 2.8) + line('mast', trim, 7) + line('mast', '#2b3440', 1.6) +
          '<path data-part="cap" fill="#2b3440"/>' + line('near', '#2b3440', 2.6),
      );
      const riderLayer = box(
        line('harness', trim, 1.6) + line('legs', W, 7) + line('trunk', W, 11) + line('arms', W, 5) +
          `<g data-part="head"><circle r="7.5" fill="#e9b48f"/><path d="M-7.5-1a7.5 7.5 0 0 1 15 0z" fill="${trim}"/></g>`,
      );
      const sprayLayer = box(line('spray', '#fff', 6, ' opacity=".3"') + line('spray', '#fff', 1.8, ' opacity=".85"') + line('drops', '#fff', 3));
      return `<i class="ws-spray">${sprayLayer}</i><i class="ws-sail">${sailLayer}</i><i class="ws-body">${riderLayer}</i>`;
    }

    // Crests: where each is between horizon (0) and shore (1), from the
    // keyframes of webcon-ws-swell, run linearly between them.
    const KEYS = [[0, 0], [0.25, 0.077], [0.5, 0.2], [0.75, 0.438], [0.9, 0.692], [1, 1]];
    const crestAt = (p) => {
      for (let i = 1; i < KEYS.length; i++)
        if (p <= KEYS[i][0]) return KEYS[i - 1][1] + ((p - KEYS[i - 1][0]) / (KEYS[i][0] - KEYS[i - 1][0])) * (KEYS[i][1] - KEYS[i - 1][1]);
      return 1;
    };
    let swells = [];
    const crests = () => {
      if (!swells.length || swells.some((a) => a.playState === 'idle'))
        swells = [...fx.querySelectorAll('[class^="ws-swell-"]')].map((el) => el.getAnimations()[0]).filter(Boolean);
      // Only crests that are drawn (they fade in at the horizon and out at the shore).
      return swells.map((a) => {
        const p = a.effect.getComputedTiming().progress;
        return p == null || p < 0.12 || p > 0.92 ? null : crestAt(p);
      });
    };

    // Scene in pixels: horizon and sea on screen, px per scene unit.
    let view = null;
    const measure = () => {
      const [w, h, horizon, shore] = getComputedStyle(fx).getPropertyValue('--scene').replace(/['"]/g, '').trim().split(/\s+/).map(Number);
      const area = fx.clientHeight - (parseFloat(getComputedStyle(root).getPropertyValue('--scene-lift')) || 0);
      const u = Math.max(fx.clientWidth / w, area / h);
      const y = (v) => area - (h - v) * u;
      view = { u, W: fx.clientWidth, top: y(horizon), sea: y(shore) - y(horizon), portrait: root.classList.contains('scene-portrait') };
    };
    ['resize', 'webcon-scene-orientation', 'webcon-scene-lift'].forEach((e) => addEventListener(e, () => (view = null)));
    const perspective = (d) => 0.45 + 0.9 * d;

    // The wind blows along the beach, as the flag shows: from the left (1)
    // or from the right (-1). Nobody sails closer than 45° to where it comes
    // from: towards the wind only in a zigzag, away from it on any course.
    const session = { wind: 1 };
    const upwind = () => (session.wind > 0 ? Math.PI : 0);
    const downwind = () => (session.wind > 0 ? 0 : Math.PI);
    const CLOSE = Math.PI / 4;
    const sailable = (a) => Math.abs(norm(a - upwind())) >= CLOSE;
    // The heading of a leg: out to sea or in to the beach, to the right (side
    // 1) or to the left (-1), upwind on a slant 49°-57° off the wind,
    // downwind on a flatter one. Worked out for wind from the left, where
    // right is downwind, and mirrored for wind from the right.
    function heading(leg, across) {
      const r = Math.random(), side = across * session.wind;
      let a = leg === 'out' ? (side > 0 ? 0.4 + r * 0.3 : 2.14 + r * 0.14) : side > 0 ? -0.4 - r * 0.3 : -2.14 - r * 0.14;
      if (session.wind < 0) a = Math.PI - a;
      return norm(a);
    }

    const riders = [];
    function addRider(opts) {
      const el = document.createElement('span');
      el.className = 'ws-rider';
      el.innerHTML = `<span class="ws-board"><i class="ws-deck">${deckSvg(opts.colors)}</i><i class="ws-rail">${railSvg(opts.colors)}</i></span><span class="ws-rig">${rigSvg(opts.colors)}</span>`;
      fx.querySelector('.ws-wash-1').before(el);
      const r = Object.assign(
        { el, board: el.firstChild, rig: el.lastChild, wake: el.querySelector('.ws-wake'), parts: [...el.querySelectorAll('[data-part]')], hand: 0, shift: null, size: 1, v: 0.1, gust: 1, surf: 1,
          z: 0, vz: 0, air: null, jibe: null, ride: 0, lift: 0, pitch: 0, bob: Math.random() * 6, avoid: 0 },
        opts,
      );
      riders.push(r);
      return r;
    }
    const pick = () => {
      const free = SAILS.filter((c) => !riders.some((r) => r.colors === c));
      return free[Math.floor(Math.random() * free.length)] || SAILS[1];
    };
    const main = addRider({ main: true, colors: SAILS[0], size: 1.15, v: 0.1, x: 0.3 + Math.random() * 0.3, d: 0.62, leg: 'out', side: Math.random() < 0.5 ? 1 : -1 });
    main.a = heading(main.leg, main.side);
    session.main = main;

    // The water a rider keeps to: x from the left to the right edge, d from far
    // out to well clear of the beach. The main rider stays in the picture, his
    // limits out and in differ a little from leg to leg. Guests sail across
    // and leave the picture only at the sides.
    const roam = () => {
      const [left, right] = view?.portrait ? [0.24, 0.68] : [0.17, 0.79];
      return { left, right, far: (view?.portrait ? 0.32 : 0.2) + Math.random() * 0.06, near: 0.6 + Math.random() * 0.04 };
    };
    const CROSS = { left: -9, right: 9, far: 0.16, near: 0.6 };
    // Is he about to leave it? The faster he goes, the earlier he turns. After
    // a turn he first sails straight on for a while, with a little more room,
    // so that he never turns twice in a row.
    const leaving = (r, speed, now) => {
      const water = r.main ? (r.water = r.water || roam()) : CROSS, cos = Math.cos(r.a) * speed, down = inwards(r, r.a, speed);
      const fresh = now - (r.turned || -9999) < 2600, ahead = fresh ? 0.5 : 1.2, more = fresh ? 0.05 : 0;
      return (cos > 0 && r.x + cos * ahead > water.right + more) || (cos < 0 && r.x + cos * ahead < water.left - more) ||
        (down > 0 && r.d + down * ahead > water.near + more) || (down < 0 && r.d + down * ahead < water.far - more);
    };
    // Movement towards the beach: foreshortened, and slower far out (perspective).
    const inwards = (r, a, speed) => -Math.sin(a) * speed * 0.16 * (view.W / view.sea) * perspective(r.d);

    // Any rider turns onto a new course. From one course close to the wind to
    // the other he tacks: a short turn through the wind, losing most of his
    // speed. Every other turn is a jibe and never goes through the wind.
    function turn(r, to) {
      let delta = norm(to - r.a);
      const close = (c) => Math.cos(c - upwind()) > 0;
      const tack = close(r.a) && close(to);
      const eye = norm(upwind() - r.a);
      if (!tack && eye * delta > 0 && Math.abs(eye) < Math.abs(delta)) delta -= Math.sign(delta) * TAU;
      return { dur: (tack ? 2600 : 2100) + Math.abs(delta) * 300, from: r.a, to, delta, tack };
    }
    const turnTo = (r, to, now) => (r.jibe = { t0: now, ...turn(r, to) });
    const turnSpeed = (j, t) => 1 - (j.tack ? 0.75 : 0.4) * Math.sin(Math.PI * t);
    // How good a new course is: he sails the turn and the leg after it in his
    // head. Best is a turn that stays in his water, followed by a long leg, so
    // one turn is enough and the next does not follow at once.
    function outlook(r, to, speed, water) {
      const j = turn(r, to), at = { x: r.x, d: r.d };
      let over = 0, run = 0, near = 0;
      // The others go on as they do now: not too close past them.
      const others = riders.filter((o) => o !== r).map((o) => ({ x: o.x, d: o.d, a: o.jibe ? o.jibe.to : o.a, v: o.v }));
      const sail = (p, a, v, dt) => { p.x += Math.cos(a) * v * dt; p.d += inwards(p, a, v) * dt; };
      const go = (a, v, dt) => {
        sail(at, a, v, dt);
        for (const o of others) {
          sail(o, o.a, o.v, dt);
          near = Math.max(near, 1 - Math.hypot((o.x - at.x) / 0.14, (o.d - at.d) / 0.1));
        }
      };
      const outside = () => Math.max(0, water.left - at.x, at.x - water.right) + Math.max(0, water.far - at.d, at.d - water.near);
      for (let k = 0; k < 12; k++) {
        const t = (k + 0.5) / 12;
        go(j.from + j.delta * t * t * (3 - 2 * t), speed * turnSpeed(j, t), j.dur / 12000);
        over = Math.max(over, outside());
      }
      const start = outside();
      for (; run < 7; run += 0.25) {
        go(to, speed, 0.25);
        if (outside() > start) break;
      }
      return run + 3 * Math.min(run, 4) - 50 * over - 15 * near;
    }
    // Turn onto the best of the four slants (out or in, left or right). Guests
    // go on the way they came; before the wind they may also sail along the beach.
    function turnAway(r, now, speed) {
      const water = r.main ? (r.water = roam()) : CROSS, side = Math.cos(r.main ? r.a : r.home) > 0 ? 1 : -1;
      const courses = [['out', 1], ['out', -1], ['in', 1], ['in', -1]].map(([leg, to]) => ({ a: heading(leg, to), leg, side: to }));
      if (!r.main) courses.push({ a: norm(downwind() + (Math.random() - 0.5) * 0.2), leg: 'cross', side: Math.cos(downwind()) });
      // Gusts pass: he reckons with a speed between his own and the present one.
      const pace = (speed + r.v) / 2;
      let best = null;
      for (const c of courses) {
        if (sailable(r.a) && Math.abs(norm(c.a - r.a)) < 0.5) continue;
        c.score = outlook(r, c.a, pace, water) + (c.side === side ? (r.main ? 1 : 4) : 0) + Math.random();
        if (!best || c.score > best.score) best = c;
      }
      if (r.main) Object.assign(r, { leg: best.leg, side: best.side });
      else Object.assign(r, { home: best.a, avoid: 0 });
      turnTo(r, best.a, now);
    }
    // Upwind a guest heads out to sea on a slant and vanishes towards the horizon.
    const slantOut = () => norm(upwind() + (session.wind > 0 ? -1 : 1) * (0.95 + Math.random() * 0.2));

    // Take off: up at vz (units/s), pitched nose up. Tricks (eggs, air.tricks) turn
    // him in flight: spinY (yaw, a spin), spinZ (pitch, a loop) or tilt.
    const G = 820;
    function takeOff(r, height, now) {
      const h = Math.max(18, height);
      r.vz = Math.sqrt(2 * G * h);
      r.air = { t0: now, dur: (2 * r.vz) / G * 1000, g: G, pace: 1, h };
      if (session.onTakeOff) {
        session.onTakeOff(r, r.air);
        // Tricks may ask for more height, and for more time than gravity
        // gives (air.hang, ms), so each can be seen: then he floats, and moves
        // on across the water no further than in a normal jump that high.
        const air = r.air, fall = 2 * Math.sqrt((2 * air.h) / G), time = Math.max(fall, (air.hang || 0) / 1000);
        r.vz = (4 * air.h) / time;
        Object.assign(air, { dur: time * 1000, g: (2 * r.vz) / time, pace: fall / time });
      }
      return r.air;
    }
    session.jump = (r, height = 60) => (r.air || r.jibe || r.shift ? null : takeOff(r, height, performance.now()));

    let readingUntil = 0, calm = 1, gust = null, setUntil = 0, nextSet = 0, nextGuest = 0, nextGust = 0, nextShade = 0;
    ['scroll', 'wheel', 'keydown', 'touchmove'].forEach((e) =>
      addEventListener(e, () => (readingUntil = performance.now() + 2500), { passive: true }));

    // A gust: a darker, rippled band crossing the sea downwind, with wind
    // lines streaking ahead of it; flag and grass whip harder while it
    // blows. Riders it has reached lean into their sails and speed up. A
    // strong gust (easter egg) sweeps the whole sea quickly and reaches
    // everyone; the gusts that come by themselves are smaller and slower.
    function startGust(now, strong) {
      if (!view || gust) return;
      const el = document.createElement('span');
      el.className = 'ws-gust';
      const d = strong ? 0.55 : Math.min(0.8, Math.max(0.3, main.d + (Math.random() - 0.5) * 0.15));
      const dur = strong ? 5500 : 9000 + Math.random() * 4000;
      const h = (strong ? 0.75 : 0.3) * view.sea, w = view.W * (strong ? 0.6 : 0.45), from = session.wind > 0 ? -w : view.W;
      Object.assign(el.style, { left: px(from), top: px(view.top + d * view.sea - h / 2), width: px(w), height: px(h) });
      fx.querySelector('[class^="ws-swell-"]').before(el);
      const shift = session.wind * (view.W + w);
      const anim = el.animate([{ transform: 'translateX(0)', opacity: 0 }, { opacity: 1, offset: 0.12 }, { opacity: 1, offset: 0.85 },
        { transform: `translateX(${px(shift)})`, opacity: 0 }], { duration: dur, easing: 'linear' });
      gust = { el, anim, d, h: h / view.sea, t0: now, dur, w: w / view.W, strong };
      windLines(strong ? 14 : 5, dur);
      whip(strong ? 3 : 2.2);
      const end = () => { el.remove(); gust = null; whip(1); };
      anim.finished.then(end, end);
    }
    session.gust = (strong = true) => startGust(performance.now(), strong);
    // The wind turned: a gust still blowing the old way dies down.
    session.endGust = () => {
      if (!gust) return;
      const { el, anim } = gust;
      el.animate([{}, { opacity: 0 }], { duration: 500 }).finished.then(() => anim.cancel(), () => anim.cancel());
    };
    // Wind lines: thin white streaks with a curl, racing downwind over the
    // water and the lower sky, one after another.
    function windLines(n, dur) {
      for (let i = 0; i < n; i++) {
        const el = document.createElement('span');
        el.className = 'ws-windline';
        el.innerHTML = '<svg viewBox="0 0 160 24" aria-hidden="true"><path d="M2 14H118Q140 14 140 6Q140 0 132 2"/></svg>';
        const w = Math.max(130, 150 * view.u * 2.6) * (0.8 + Math.random() * 0.5), y = view.top - view.top * 0.25 + Math.random() * (view.top * 0.25 + view.sea * 0.7);
        const from = session.wind > 0 ? -w : view.W;
        Object.assign(el.style, { left: px(from), top: px(y), width: px(w), height: px((w * 24) / 160) });
        if (session.wind < 0) el.style.scale = '-1 1';
        fx.querySelector('.ws-dune').before(el);
        const shift = session.wind * (view.W + w), t = 1400 + Math.random() * 900;
        el.animate([{ transform: 'translateX(0)', opacity: 0 }, { opacity: 0.85, offset: 0.2 }, { opacity: 0.85, offset: 0.7 }, { transform: `translateX(${px(shift)})`, opacity: 0 }],
          { duration: t, delay: (i / n) * Math.min(dur * 0.6, 3500) + Math.random() * 300, easing: 'ease-in', fill: 'backwards' })
          .finished.then(() => el.remove(), () => el.remove());
      }
    }
    // The splash of a landing: the higher the jump, the bigger.
    function splash(r, height) {
      const S = perspective(r.d) * view.u * r.size * Math.min(1.5, 0.6 + height / 110), w = 150 * S, h = 46 * S;
      const el = document.createElement('span');
      el.className = 'ws-splash';
      el.innerHTML = '<svg viewBox="0 0 150 46" aria-hidden="true"><path d="M8 46Q20 22 6 10Q38 18 44 36Q50 12 66 4Q68 24 78 36Q88 10 108 6Q100 24 104 36Q118 20 144 16Q128 28 140 46z" fill="#fff" opacity=".75"/><path d="M22 4h.1M54-6h.1M90-4h.1M124 2h.1" stroke="#fff" stroke-width="5" stroke-linecap="round"/></svg>';
      Object.assign(el.style, { left: px(r.x * view.W - w / 2), top: px(view.top + r.d * view.sea - h * 0.85), width: px(w), height: px(h) });
      r.el.before(el);
      el.animate([{ transform: 'scale(0.5, 0.15)', opacity: 0.9 }, { transform: 'scale(1, 1)', opacity: 0.85, offset: 0.4 }, { transform: 'scale(1.25, 0.2)', opacity: 0 }],
        { duration: 620, easing: 'ease-out' }).finished.then(() => el.remove(), () => el.remove());
    }
    // Now and then a cloud's shadow drifts over the water, slowly, with the wind.
    function cloudShade() {
      const el = document.createElement('span'), w = view.W * (view.portrait ? 0.9 : 0.42), h = view.sea * 0.34;
      el.className = 'ws-shade';
      const from = session.wind > 0 ? -w : view.W;
      Object.assign(el.style, { left: px(from), top: px(view.top + view.sea * (0.06 + Math.random() * 0.45)), width: px(w), height: px(h) });
      fx.querySelector('[class^="ws-swell-"]').before(el);
      el.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${px(session.wind * (view.W + w))})` }], { duration: 38000 + Math.random() * 14000, easing: 'linear' })
        .finished.then(() => el.remove(), () => el.remove());
    }
    session.shade = cloudShade;
    // Flag and grass whip harder (their animations run faster).
    const whip = (rate) => {
      for (const el of fx.querySelectorAll('.ws-flag > i, [class^="ws-tuft-"]'))
        for (const a of el.getAnimations()) a.updatePlaybackRate(rate);
    };
    const gustAt = (r, now) => {
      if (!gust) return 1;
      const t = (now - gust.t0) / gust.dur, travelled = -gust.w / 2 + t * (1 + gust.w);
      const front = session.wind > 0 ? travelled + gust.w / 2 : 1 - travelled - gust.w / 2;
      // A strong gust: everyone behind its front; else whoever is in the band.
      if (gust.strong) return (session.wind > 0 ? r.x < front : r.x > front) && t < 0.95 ? 2.5 : 1;
      const centre = session.wind > 0 ? travelled : 1 - travelled;
      return Math.abs(centre - r.x) < gust.w * 0.5 && Math.abs(gust.d - r.d) < gust.h / 2 ? 1.8 : 1;
    };

    // A guest crosses once on a slanted line of his own, mostly further out;
    // in a race he sails parallel to the main rider, clearly further in or out.
    // Beyond the side of the picture: with sail and wake.
    const offside = (r) => 0.04 + (190 * perspective(r.d) * view.u * r.size) / view.W;
    function guest(race) {
      if (!view) measure();
      let d, a;
      if (race) {
        d = main.d + (main.d > 0.42 ? -0.13 : 0.13);
        a = main.a;
      } else {
        d = 0.22 + Math.random() * 0.26;
        // Downwind across, or upwind on a slant.
        a = Math.random() < 0.6 ? norm(downwind() + (Math.random() - 0.5) * 0.6) : slantOut();
      }
      const r = addRider({ colors: pick(), x: 0, d, a, leg: 'cross', side: Math.sign(Math.cos(a)), v: race ? main.v * 1.12 : 0.08 + Math.random() * 0.035, size: 0.95 });
      r.home = a;
      r.x = Math.cos(a) > 0 ? -offside(r) : 1 + offside(r);
      return r;
    }
    session.guest = guest;

    // Nobody sails into anyone: a guest closing in on another rider bears
    // away from him (further out or in) for a while.
    function keepClear(r, dt) {
      if (r.main) return;
      for (const o of riders) {
        if (o === r) continue;
        const dx = o.x - r.x, dd = o.d - r.d;
        if (Math.abs(dx) < 0.2 && Math.abs(dd) < 0.13) r.avoid = dd > 0 ? 1 : -1;
      }
      let want = r.avoid ? norm(r.home + r.avoid * 0.45 * Math.sign(Math.cos(r.home))) : r.home;
      if (!sailable(want)) want = r.home;
      const next = norm(r.a + Math.max(-1, Math.min(1, norm(want - r.a))) * dt * 1.2);
      if (sailable(next)) r.a = next;
      if (r.avoid && Math.random() < dt * 0.4) r.avoid = 0;
    }

    function step(r, dt, now, crest) {
      r.gust += (gustAt(r, now) - r.gust) * Math.min(1, dt * 1.5);
      let a = r.a, speed = r.v * calm * r.gust * r.surf * (r.air ? r.air.pace : 1);
      if (r.jibe) {
        const t = Math.min(1, (now - r.jibe.t0) / r.jibe.dur), e = t * t * (3 - 2 * t);
        a = r.a = norm(r.jibe.from + r.jibe.delta * e);
        // However hard it blows, in a turn he cannot go much faster than usual.
        speed += (Math.min(speed, r.v * 1.3) - speed) * smooth(t, 0, 0.2);
        speed *= turnSpeed(r.jibe, t);
        if (t >= 1) { r.jibe = null; r.turned = now; }
      } else if (r.main && r.steer) {
        // Steered (easter egg): towards the pointer, never into the wind.
        const ty = Math.min(0.62, (r.steer.y - view.top) / view.sea), want = Math.atan2(-(ty - r.d) * view.sea, (r.steer.x - r.x) * view.W);
        let next = norm(a + Math.max(-1, Math.min(1, norm(want - a))) * dt * 1.8);
        // Not into the wind: stop at the edge of the no-go zone; if he is in
        // it (the wind just turned), bear away out of it.
        const off = (b) => Math.abs(norm(b - upwind()));
        if (!sailable(next) && off(next) <= off(a)) next = sailable(a) ? a : norm(a + Math.sign(norm(a - upwind()) || 1) * dt * 1.8);
        a = r.a = next;
        r.leg = Math.sin(a) > 0 ? 'out' : 'in';
      } else if (!r.main && !r.air && (!sailable(r.home) || !sailable(a) || leaving(r, speed, now))) {
        // The wind has turned against a guest, or he comes too close to the
        // beach or too far out: he turns onto another course.
        turnAway(r, now, speed);
      } else keepClear(r, dt);
      // Ground speed into screen motion, across in fractions of the width.
      r.x += Math.cos(a) * speed * dt;
      r.d += inwards(r, a, speed) * dt;
      r.d = Math.min(0.9, Math.max(0.06, r.d));
      // Too close to the wind (it turned while he was turning himself).
      if (r.main && !r.jibe && !sailable(r.a)) r.jibeNext = true;
      if (r.main && !r.jibe && !r.air && !r.steer && (r.jibeNext || leaving(r, speed, now))) {
        r.jibeNext = false;
        turnAway(r, now, speed);
      }
      // Waves. Sailing out, a crest comes at him: he rides up its face and
      // takes off as it passes under him. Sailing in, a crest catches him from
      // behind and he rides it for a moment, a little faster.
      const out = Math.sin(a) > 0.05;
      let lift = 0, pitch = 0, surf = 1;
      if (!r.air) {
        for (let i = 0; i < crest.length; i++) {
          const c = crest[i];
          if (c == null) continue;
          const gap = r.d - c, size = (0.5 + 0.7 * c) * (now < setUntil ? 1.5 : 1);
          if (out && gap > 0 && gap < 0.035) {
            const k = 1 - gap / 0.035;
            lift = Math.max(lift, 16 * size * k);
            pitch = Math.max(pitch, 10 * k);
          }
          if (out && !r.jibe && !r.shift && gap <= 0 && gap > -0.02 && r.prevGap?.[i] > 0 && (r.main || Math.random() < 0.55)) {
            takeOff(r, (34 + 30 * Math.random()) * size * (0.4 + 0.6 * calm) * r.gust, now);
            break;
          }
          if (!out && gap < 0 && gap > -0.03) {
            surf = 1.3;
            pitch = Math.min(pitch, -5);
            lift = Math.max(lift, 8 * size);
          }
        }
        r.prevGap = crest.map((c) => (c == null ? null : r.d - c));
      }
      r.surf += (surf - r.surf) * Math.min(1, dt * 3);
      r.lift += (lift - r.lift) * Math.min(1, dt * 12);
      r.pitch += (pitch - r.pitch) * Math.min(1, dt * 10);
      if (r.air) {
        r.z += r.vz * dt;
        r.vz -= r.air.g * dt;
        if (r.z <= 0) {
          const air = r.air;
          r.z = 0;
          r.air = null;
          r.landed = now;
          splash(r, air.h);
          r.bendV = (r.bendV || 0) + 5 + 9 * Math.min(1, air.h / 90);
          if (session.onLand) session.onLand(r, air);
        }
      }
    }

    // Draw: position and size from x, d and height; deck, rail and rig
    // turned in 3D by the heading, pitched in a jump, heeled into the wind.
    function place(r, now) {
      const S = perspective(r.d) * view.u * r.size;
      const bob = r.air ? 0 : Math.sin(now / 900 + r.bob) * 2.5;
      const up = r.z + r.lift + bob;
      const dt = Math.min(0.1, (now - (r.placed || now)) / 1000);
      r.placed = now;
      let yaw = r.a * DEG, pitch = r.pitch, spin = 0, loop = 0, tilt = 0, wake = Math.min(1, 0.4 + 0.6 * (r.gust * r.surf - 0.6));
      if (r.air) {
        const t = Math.min(1, (now - r.air.t0) / r.air.dur);
        pitch = 18 - 24 * t;
        // Tricks (easter egg) one after another, each in its share of the
        // flight; all end as they began, so the next one follows on.
        const tricks = r.air.tricks;
        if (tricks) {
          const at = Math.min(tricks.length - 1, Math.floor(t * tricks.length)), trick = tricks[at];
          const k = t * tricks.length - at, e = k * k * (3 - 2 * k);
          spin = (trick.spinY || 0) * e;
          loop = (trick.spinZ || 0) * e;
          // A table top: board and rig laid flat out to the side.
          if (trick.tilt) tilt = 65 * Math.sin(Math.PI * k);
        }
        wake = 0;
      } else if (r.landed && now - r.landed < 400) wake = 1;
      // A jibe is carved: board and rig lean into the turn, the more the
      // harder the wind blows, and he goes down into his knees.
      let carve = 0;
      if (r.jibe && !r.jibe.tack && !r.air) {
        const t = Math.min(1, (now - r.jibe.t0) / r.jibe.dur);
        carve = Math.sin(Math.PI * t) * Math.sign(r.jibe.delta) * Math.min(1, Math.abs(r.jibe.delta) / 1.2) * (0.55 + 0.45 * pull(r));
        tilt = 15 * carve;
      }
      // His knees work like springs: up a wave, after a landing, in a jibe;
      // in the air he pulls the board up.
      const flight = r.air ? Math.sin(Math.PI * Math.min(1, (now - r.air.t0) / r.air.dur)) : 0;
      const want = r.air ? 0.6 * flight : Math.max(0.75 * Math.abs(carve), Math.min(0.6, r.lift / 26)) + 0.05 * Math.sin(now / 260 + r.bob);
      r.bendV = (r.bendV || 0) + (130 * (want - (r.bend || 0)) - 14 * (r.bendV || 0)) * dt;
      r.bend = Math.min(1.1, Math.max(-0.1, (r.bend || 0) + r.bendV * dt));
      const heading = yaw + spin, roll = tilt ? ` rotateX(${tilt.toFixed(1)}deg)` : '';
      // The board: laid flat on the water (seen from a little above), turned
      // to the heading, the nose lifted by the pitch.
      r.board.style.transform = `perspective(900px) rotateX(68deg) rotateZ(${(-heading).toFixed(1)}deg) rotateY(${(-pitch - loop).toFixed(1)}deg)${roll}`;
      drawRig(r, now, heading, pitch + loop, tilt, carve);
      r.el.style.transform = `translate3d(${(r.x * view.W - OX).toFixed(1)}px, ${(view.top + r.d * view.sea - OY - up * S).toFixed(1)}px, 0) scale(${S.toFixed(4)})`;
      const w = wake.toFixed(2);
      if (r.wakeShown !== w) r.wake.style.opacity = r.wakeShown = w;
    }

    // Rig and rider. The sail is always on the leeward side, the rider on the
    // windward side (r.hand: 1 left, -1 right of the board), hands on the boom.
    // When the wind comes over the other side, both change sides (r.shift):
    // - tack (bow through the wind): the sail is raked back and swings over the
    //   tail, the rider walks round the mast in front of it
    // - jibe (stern through the wind): the rider steps back and crosses over the
    //   tail, the sail swings round the mast over the bow
    const smooth = (t, from, to) => {
      const k = Math.min(1, Math.max(0, (t - from) / (to - from)));
      return k * k * (3 - 2 * k);
    };
    // How hard the wind pulls, 0 to 1: about half in a gust that comes by itself.
    const pull = (r) => 1 - Math.exp(-2.4 * Math.max(0, r.gust - 1));
    function drawRig(r, now, heading, pitch, tilt, carve) {
      const course = r.jibe ? r.jibe.to : r.a, over = Math.sin(upwind() - course), hand = over > 0 ? 1 : -1;
      if (!r.hand) r.hand = hand;
      // Dead before the wind either side is fine: he stays where he is.
      if (!r.shift && !r.air && hand !== r.hand && Math.abs(over) > 0.12)
        // In step with the turn, unless the wind comes round in the middle of it.
        r.shift = r.jibe && now - r.jibe.t0 < 100 ? { t0: r.jibe.t0, dur: r.jibe.dur, tack: r.jibe.tack } : { t0: now, dur: 2700, tack: Math.cos(course - upwind()) > 0 };
      const free = Math.abs(norm(r.a - upwind())) / Math.PI, power = pull(r);
      // Sheeted out further downwind, pulled in close in a gust.
      const ease = (0.12 + 0.4 * Math.max(0, free - 0.25)) * (1 - 0.5 * power);
      // Bow almost in the wind (in a tack): the sail empties and flutters.
      const luffing = r.air ? 0 : smooth(0.2 - free, 0, 0.14);
      const eased = (r.eased = r.eased == null ? ease : r.eased + (ease - r.eased) * 0.08);
      // Boom and rider as angles round the mast, from the nose to the left.
      const STAND = 2.2;
      let side = r.hand, boom = Math.PI + side * eased, at = side * STAND, busy = 0, back = 0, step = 0;
      if (r.shift) {
        const t = Math.min(1, (now - r.shift.t0) / r.shift.dur);
        const swing = r.shift.tack ? smooth(t, 0.08, 0.55) : smooth(t, 0.25, 0.85);
        const walk = r.shift.tack ? smooth(t, 0.28, 0.8) : smooth(t, 0.26, 0.68);
        boom += side * swing * (r.shift.tack ? -2 * eased : TAU - 2 * eased);
        at += side * walk * (r.shift.tack ? -2 * STAND : TAU - 2 * STAND);
        busy = smooth(t, 0.05, 0.3) - smooth(t, 0.75, 1);
        back = r.shift.tack ? 0 : Math.sin(Math.PI * walk);
        step = walk * (1 - walk) * 4 * Math.sin(walk * Math.PI * 4);
        side *= 1 - 2 * swing;                                               // belly of the sail, lean of the mast
        if (t >= 1) { r.hand = -r.hand; r.shift = null; }
      }
      // The view turns a little less than the board near the side view, so
      // the sail is not seen too narrow on a steady course.
      const yaw = (heading - 18 * Math.sin((2 * heading) / DEG)) / DEG, lie = pitch / DEG, flat = tilt / DEG;
      const key = [yaw, boom, at, side, busy, back, power, lie, flat, r.bend || 0, carve, luffing && now / 1000].map((v) => Math.round(v * 150)).join();
      if (r.drawn === key) return;
      r.drawn = key;
      const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(lie), sp = Math.sin(lie), cr = Math.cos(flat), sr = Math.sin(flat);
      // Onto the screen: rolled and pitched with the board, turned to the
      // heading, seen from a little above (as the board). Third value: how far
      // away from the viewer.
      const project = ([u, v, h]) => {
        const v1 = v * cr + h * sr, h1 = h * cr - v * sr, u2 = u * cp - h1 * sp, h2 = u * sp + h1 * cp;
        const away = u2 * sy + v1 * cy, scale = 900 / (900 + away);
        return [(u2 * cy - v1 * sy) * scale, -(h2 + away * 0.37) * scale, away * 0.93 - h2 * 0.37];
      };
      const path = (points) => 'M' + points.map((p) => project(p).slice(0, 2).map((v) => v.toFixed(1)).join(' ')).join('L');
      // The rig: boom direction, mast raked back and leaning to windward.
      const bu = Math.cos(boom), bv = Math.sin(boom), rake = 0.07 + busy * (r.shift?.tack ? 0.25 : 0.2), lean = side * (0.08 + 0.17 * power * (1 - busy));
      const rig = ([c, h, q], out = 0) => {
        // Belly and twist fall off to leeward.
        // The belly is deeper the harder the wind blows.
        const n = side * (1 - luffing) * ((26 + 26 * power) * q * (1 - q) + 0.16 * c * (h / 242) ** 2) + luffing * 11 * q * Math.sin(7 * q + h / 40 - now / 42) + out * 22 * q * (1 - q) + out * 2;
        return [c * bu - n * bv - h * rake, c * bv + n * bu + h * lean, h];
      };
      // The rider, hanging in his harness against the pull of the sail: in a
      // gust far out over the water, legs and arms almost straight.
      const du = Math.cos(at), dv = Math.sin(at), hang = (1 - busy) * power, down = 12 * Math.max(-0.1, r.bend || 0);
      const loose = 1 - busy, aft = 7 * loose + 25 * back;
      const man = (out, along, h) => [du * out - dv * along - aft, dv * out + du * along, h];
      const foot = (along, lift) => { const p = man(15, along, 4 + 5 * Math.max(0, lift)); return [p[0], p[1] * 0.6, p[2]]; };
      const hips = man(27 + 6 * loose + 15 * hang + down * 0.35, 2, 43 - 3 * loose - 11 * hang - down);
      const neck = man(27 + 10 * loose + 26 * hang, 0, 79 - 4 * loose - 17 * hang - down * 1.05);
      const head = man(27 + 11 * loose + 32 * hang, 0, 92 - 5 * loose - 19 * hang - down * 1.05);
      // Knees bend towards the sail as far as the way from foot to hip leaves.
      const leg = (from) => {
        const mid = from.map((v, i) => (v + hips[i]) / 2), d = Math.hypot(...hips.map((v, i) => v - from[i]));
        const bend = Math.sqrt(Math.max(0, 24 * 24 - (d / 2) ** 2));
        return path([from, [mid[0] - du * bend * 0.7, mid[1] - dv * bend * 0.7, mid[2] + bend * 0.3], hips]);
      };
      const arm = (q, along) => {
        const from = [neck[0] - dv * along, neck[1] + du * along, neck[2] - 3], to = rig(SAIL.grip(q * (1 - busy) + 0.02), 0);
        const d = Math.hypot(...to.map((v, i) => v - from[i])), k = Math.min(1, 54 / d);
        return path([from, from.map((v, i) => v + (to[i] - v) * k)]);
      };
      // Which side of the sail faces the viewer?
      const near = bu * cy - bv * sy > 0 ? -1 : 1;
      // Spray off the inner rail of a carved jibe: a fan of water, thrown up
      // and back, flickering a little.
      const fan = Math.max(0, Math.abs(carve) - 0.25) / 0.75, inner = Math.sign(carve), flick = (i) => 0.8 + 0.2 * Math.sin(now / 55 + i * 2.1);
      // Towards the viewer it spreads flatter, or the board would hide it.
      const jets = [], drops = [], hither = smooth(-inner * cy, -0.3, 0.3), wide = 40 + 26 * hither, high = 58 - 30 * hither;
      if (fan) {
        for (let i = 0; i < 14; i++) {
          // Jets in an arc, low at the mast, highest at the tail; drops ahead of them.
          const u = 10 - i * 4.4, reach = fan * (0.35 + 0.65 * Math.sin((Math.PI * (i + 1)) / 15)) * flick(i * 1.7);
          const jet = (k) => [u - 34 * reach * k, inner * (9 + wide * reach * k), high * reach * (k - 0.42 * k * k)];
          jets.push([0, 0.3, 0.6, 0.85].map(jet));
          if (i % 3 === 1) drops.push(jet(1.15 + 0.15 * flick(i)));
        }
      }
      const shapes = {
        spray: jets.map(path).join(''),
        drops: drops.map((p) => path([p, [p[0] + 0.1, p[1], p[2]]])).join(''),
        outline: path(SAIL.outline.map((p) => rig(p))) + 'z',
        window: path(SAIL.window.map((p) => rig(p))) + 'z',
        battens: SAIL.battens.map((b) => path(b.map((p) => rig(p)))).join(''),
        mast: path(SAIL.mast.map((p) => rig(p))),
        cap: path(SAIL.cap.map((p) => rig(p))) + 'z',
        near: path(SAIL.boom.map((p) => rig(p, near))),
        far: path(SAIL.boom.map((p) => rig(p, -near))),
        legs: leg(foot(-8, step)) + leg(foot(8, -step)),
        harness: busy < 0.05 ? path([hips, rig(SAIL.grip(0.28))]) : '',
        trunk: path([hips, neck]),
        arms: arm(0.18, -5) + arm(0.36, 5),
      };
      for (const el of r.parts) {
        if (el.dataset.part === 'head') {
          const [x, y] = project(head), [nx, ny] = project(neck);
          const turn = Math.atan2(x - nx, ny - y) * DEG * (pitch || tilt ? 1 : 0.4);
          el.setAttribute('transform', `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${turn.toFixed(1)})`);
        }
        else el.setAttribute('d', shapes[el.dataset.part]);
      }
      // Is he behind the sail or in front of it? What counts is who is nearer to
      // the viewer where the two overlap in the picture. Where they do not, the
      // order stays: so it never changes while it can be seen.
      const cloth = SAIL.cloth.map((p) => project(rig(p)));
      let farther = 0;
      for (const p of [hips, neck, head, hips.map((v, i) => (v + neck[i]) / 2)]) {
        const [x, y, z] = project(p);
        let gap = 26, there = null;
        for (const c of cloth) {
          const d = Math.hypot(c[0] - x, c[1] - y);
          if (d < gap) { gap = d; there = c; }
        }
        if (there) farther += Math.max(-12, Math.min(12, z - there[2]));
      }
      const behind = r.behind == null || Math.abs(farther) > 4 ? farther > 0 : r.behind;
      if (r.behind !== behind) r.rig.classList.toggle('behind', (r.behind = behind));
      // The fan in front of him when it flies towards the viewer.
      const front = fan > 0 && inner * cy < 0;
      if (r.front !== front) r.rig.classList.toggle('spray-front', (r.front = front));
      r.pose = { boom: norm(boom), at: norm(at) };                           // for tests
    }

    // Nearer riders are drawn in front of farther ones.
    function sortRiders() {
      const order = riders.slice().sort((p, q) => p.d - q.d), shown = fx.querySelectorAll('.ws-rider');
      if (order.some((r, i) => r.el !== shown[i])) {
        const anchor = fx.querySelector('.ws-wash-1');
        order.forEach((r) => anchor.before(r.el));
      }
    }

    let frame = 0, last = 0;
    function tick(now) {
      frame = 0;
      if (!running()) return;
      if (!view) measure();
      const dt = Math.min(0.05, (now - (last || now)) / 1000);
      last = now;
      calm += ((now < readingUntil ? 0.45 : 1) - calm) * Math.min(1, dt * 2);
      if (!nextSet) {
        nextSet = now + 40000;
        nextGuest = now + 12000 + Math.random() * 15000;
        nextGust = now + 20000 + Math.random() * 20000;
        nextShade = now + 8000 + Math.random() * 15000;
      }
      // A set: for a while the crests come bigger.
      if (now > nextSet) { setUntil = now + 15000; nextSet = now + 45000 + Math.random() * 35000; }
      fx.classList.toggle('set', now < setUntil);
      if (now > nextShade) { cloudShade(); nextShade = now + 70000 + Math.random() * 50000; }
      if (now > nextGust) { startGust(now, false); nextGust = now + 35000 + Math.random() * 45000; }
      if (now > nextGuest) {
        if (riders.length - 1 < (view.portrait ? 1 : 2)) guest(!main.jibe && Math.random() < 0.3);
        nextGuest = now + 20000 + Math.random() * 40000;
      }
      const crest = crests();
      for (const r of [...riders]) {
        step(r, dt, now, crest);
        // A guest leaves at the side, once he and his wake are out of the picture.
        const gone = 0.02 + offside(r);
        if (!r.main && (r.x < -gone || r.x > 1 + gone)) { r.el.remove(); riders.splice(riders.indexOf(r), 1); continue; }
        place(r, now);
      }
      sortRiders();
      if (session.onFrame) session.onFrame(now, dt);
      frame = requestAnimationFrame(tick);
    }
    const running = () => root.dataset.theme === 'windsurf' && !still.matches && !document.hidden;
    function update() {
      cancelAnimationFrame(frame);
      frame = 0;
      last = 0;
      if (root.dataset.theme !== 'windsurf') return;
      if (still.matches) {
        // Standing still: the surfer in the middle of the sea, sailing out a
        // little, no guests.
        for (const r of riders.filter((q) => !q.main)) { r.el.remove(); riders.splice(riders.indexOf(r), 1); }
        Object.assign(main, { x: 0.32, d: 0.6, a: 0.35, z: 0, air: null, jibe: null, shift: null, hand: 0, eased: null, bend: 0, bendV: 0, gust: 1, surf: 1, lift: 0, pitch: 0, steer: null });
        requestAnimationFrame(() => { measure(); place(main, 0); });
        return;
      }
      frame = requestAnimationFrame(tick);
    }
    still.addEventListener('change', update);
    document.addEventListener('visibilitychange', update);
    addEventListener('resize', () => { if (still.matches) update(); });
    new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    Object.assign(session, { set: () => (setUntil = performance.now() + 15000), riders: () => riders, crests, sailable, upwind, jibe: (r) => { if (!r.jibe) r.jibeNext = true; }, view: () => view, measure, running });
    window.webconTheme.surf = session;
    update();
  }

  // Windsurf easter eggs. Nothing hints at them, they make no sound, and with
  // reduced motion (or in another theme) they stay off. On the open scene:
  // - a click on a surfer: at his next jump he shows a trick; more clicks in
  //   a row add to it, and after the landing a score shows briefly at the top
  // - a double click (double tap) on the water: the main surfer jumps now,
  //   higher on a wave; in the sky: a gust sweeps across the sea
  // - holding the water: the main surfer steers towards the pointer (never
  //   into the wind)
  // - a click on the flag: the wind turns round, and everyone follows it
  // - now and then a dolphin jumps along with the main surfer
  // - a crab walks along the beach now and then; clicked, it raises its claws
  //   and digs in; a click on the sand may bring one out
  function surfEggs() {
    const fx = document.querySelector('.surf-fx'), session = window.webconTheme.surf;
    if (!fx || !session) return;
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const px = (v) => v.toFixed(1) + 'px';
    const live = () => root.dataset.theme === 'windsurf' && eggsOn('windsurf') && !still.matches && session.running();
    const view = () => session.view() || (session.measure(), session.view());

    // Where a point lies: sky, water, sand, or the dune (not counted).
    function where(x, y) {
      const v = view();
      if (!v) return null;
      const header = document.querySelector('body > header');
      if (header && y < header.getBoundingClientRect().bottom) return null;
      if (y < v.top) return 'sky';
      if (y < v.top + v.sea) return 'water';
      const duneAt = v.portrait ? 0.6 : 0.68;
      return x / v.W < duneAt ? 'sand' : null;
    }
    const riderAt = (x, y) => session.riders().slice().sort((p, q) => q.d - p.d).find((r) => near(r.el, x, y, 8));

    // Tricks. Each click on a surfer adds one (up to four); they are flown at
    // his next jump one after another; it goes higher and lasts longer the more
    // there are. If no wave comes within a few seconds, he jumps off the chop.
    const TRICKS = [
      { name: 'Forward loop', spinZ: -360, points: 400 },
      { name: 'Back loop', spinZ: 360, points: 450 },
      { name: 'Spin 360', spinY: 360, points: 300 },
      { name: 'Table top', tilt: 1, points: 250 },
    ];
    function addTrick(r) {
      r.tricks = r.tricks || [];
      if (r.tricks.length >= 4) return;
      const last = r.tricks[r.tricks.length - 1];
      const options = TRICKS.filter((t) => t !== last);
      r.tricks.push(options[Math.floor(Math.random() * options.length)]);
      clearTimeout(r.trickTimer);
      const fly = () => {
        // In the middle of a turn or already in the air: right after it.
        if (r.tricks && r.tricks.length && !session.jump(r, 50)) r.trickTimer = setTimeout(fly, 400);
      };
      r.trickTimer = setTimeout(fly, 3500);
    }
    session.onTakeOff = (r, air) => {
      if (r.tricks && r.tricks.length) {
        clearTimeout(r.trickTimer);
        air.tricks = r.tricks;
        r.tricks = [];
        air.h = Math.max(air.h, 70 * (1 + 0.45 * (air.tricks.length - 1)));
        air.hang = 830 + 450 * (air.tricks.length - 1);
      }
      if (r.main) maybeDolphin(r, air);
    };
    session.onLand = (r, air) => {
      if (!air.tricks) return;
      const n = air.tricks.length, sum = air.tricks.reduce((a, t) => a + t.points, 0);
      score(air.tricks.map((t) => t.name).join(' + '), Math.round((sum * (1 + 0.5 * (n - 1))) / 50) * 50);
    };
    let scoreEl = null;
    function score(names, points) {
      if (!scoreEl) {
        scoreEl = document.createElement('div');
        scoreEl.className = 'ws-score';
        scoreEl.setAttribute('aria-hidden', 'true');
        document.body.append(scoreEl);
      }
      scoreEl.innerHTML = '';
      const a = document.createElement('span'), b = document.createElement('b');
      a.textContent = names;
      b.textContent = points.toLocaleString('en-US');
      scoreEl.append(a, b);
      scoreEl.getAnimations().forEach((x) => x.cancel());
      scoreEl.animate([{ opacity: 0, transform: 'translate(-50%, -6px)' }, { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.12 },
        { opacity: 1, transform: 'translate(-50%, 0)', offset: 0.82 }, { opacity: 0, transform: 'translate(-50%, -4px)' }],
      { duration: 2600, easing: 'ease-out', fill: 'forwards' });
    }

    // A dolphin jumps along with the main surfer, a little nearer and ahead.
    let lastDolphin = -Infinity;
    function maybeDolphin(r, air, force) {
      const now = performance.now();
      if (!force && (now - lastDolphin < 120000 || Math.random() > 0.2)) return;
      lastDolphin = now;
      const v = view(), dir = Math.cos(r.a) >= 0 ? 1 : -1;
      const d = Math.min(0.88, r.d + 0.05), S = (0.45 + 0.9 * d) * v.u * 0.9;
      const w = 160 * S, h = 70 * S, x0 = r.x * v.W + dir * 70 * S, y0 = v.top + d * v.sea;
      const el = document.createElement('span');
      el.className = 'ws-dolphin';
      Object.assign(el.style, { left: px(x0 - w / 2), top: px(y0 - h * 0.6), width: px(w), height: px(h) });
      fx.querySelector('.ws-wash-1').before(el);
      const run = dir * 190 * S, up = Math.max(70, air.h * 1.1) * S, flip = dir < 0 ? ' scaleX(-1)' : '';
      const keys = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        keys.push({ transform: `translate(${px(run * t)}, ${px(-4 * up * t * (1 - t))}) rotate(${(dir * (-38 + 76 * t)).toFixed(1)}deg)${flip}`,
          opacity: i === 0 || i === 10 ? 0 : 1, offset: t });
      }
      el.animate(keys, { duration: Math.max(900, air.dur * 1.05), easing: 'linear' }).finished.then(() => el.remove(), () => el.remove());
    }

    // The crab: walks sideways along the dry sand, stops, walks on, and
    // leaves at an edge or digs in. Clicked, it raises its claws and digs in.
    let crab = null;
    function crabOut(x) {
      if (crab || !live()) return;
      const v = view(), area = v.top + v.sea + (fx.clientHeight - (parseFloat(getComputedStyle(root).getPropertyValue('--scene-lift')) || 0) - v.top - v.sea) * 0.5;
      const size = Math.max(34, 44 * v.u * (v.portrait ? 2.2 : 1.8));
      const el = document.createElement('span');
      el.className = 'ws-crab';
      const startX = x == null ? (Math.random() < 0.5 ? -size : v.W * (v.portrait ? 0.55 : 0.62)) : x - size / 2;
      Object.assign(el.style, { left: px(startX), top: px(area - size * 0.66), width: px(size), height: px(size * 0.66) });
      fx.querySelector('.ws-dune').before(el);
      crab = { el, x: startX, size, busy: false, emerged: x != null };
      if (crab.emerged) {
        el.animate([{ transform: `translateY(${px(size * 0.5)})`, clipPath: 'inset(0 0 50% 0)' }, { transform: 'translateY(0)', clipPath: 'inset(0 0 0 0)' }], { duration: 600, easing: 'ease-out' });
      }
      walk(crab.emerged ? 700 : 0);
    }
    function walk(delay) {
      if (!crab) return;
      const c = crab, v = view();
      const limit = v.W * (v.portrait ? 0.58 : 0.64);
      setTimeout(() => {
        if (crab !== c || c.busy) return;
        if (!live()) { dig(); return; }
        const dist = (40 + Math.random() * 120) * (Math.random() < 0.5 ? -1 : 1);
        const to = Math.max(-c.size, Math.min(limit, c.x + dist));
        c.el.classList.add('walking');
        const a = c.el.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${px(to - c.x)})` }], { duration: Math.abs(to - c.x) * 22 + 200, easing: 'linear', fill: 'forwards' });
        c.walkAnim = a;
        a.finished.then(() => {
          if (crab !== c || c.busy) return;
          c.el.classList.remove('walking');
          c.x = to;
          c.el.style.left = px(to);
          a.cancel();
          if (to <= -c.size + 1) { c.el.remove(); crab = null; return; }
          if (Math.random() < 0.18) { dig(); return; }
          walk(600 + Math.random() * 1800);
        }, () => {});
      }, delay);
    }
    function dig(scared) {
      if (!crab) return;
      const c = crab;
      c.busy = true;
      if (c.walkAnim) {
        const m = getComputedStyle(c.el).transform;
        c.walkAnim.cancel();
        if (m && m !== 'none') c.el.style.transform = m;
      }
      c.el.classList.remove('walking');
      if (scared) c.el.classList.add('claws');
      setTimeout(() => {
        c.el.classList.remove('claws');
        const base = c.el.style.transform || '';
        c.el.animate([{ transform: `${base} translateY(0)`, clipPath: 'inset(0 0 0 0)' }, { transform: `${base} translateY(${px(c.size * 0.55)})`, clipPath: 'inset(0 0 60% 0)', opacity: 0.4 }],
          { duration: 900, easing: 'ease-in', fill: 'forwards' }).finished.then(() => { c.el.remove(); if (crab === c) crab = null; });
      }, scared ? 800 : 200);
    }
    const crabLoop = () => {
      if (live() && Math.random() < 0.5) crabOut();
      setTimeout(crabLoop, 70000 + Math.random() * 90000);
    };
    setTimeout(crabLoop, 30000 + Math.random() * 40000);

    // The wind turns round: flag and grass swing over, gusts come from the
    // other side, and the main surfer jibes onto a course for the new wind;
    // guests who would sail into it turn as well (step()).
    function turnWind() {
      session.wind = -session.wind;
      fx.classList.toggle('wind-right', session.wind < 0);
      const m = session.main;
      session.jibe(m);
      session.endGust();
    }
    const onFlag = (x, y) => near(fx.querySelector('.ws-flag'), x, y, 6);

    // Holding the water steers the main surfer towards the pointer.
    let hold = 0, held = false, steerAt = null;
    document.addEventListener('pointerdown', (e) => {
      if (!live() || e.button !== 0 || !onBackdrop(e.target) || where(e.clientX, e.clientY) !== 'water') return;
      held = false;
      steerAt = { x: e.clientX, y: e.clientY };
      hold = setTimeout(() => {
        held = true;
        const v = view();
        session.main.steer = { x: steerAt.x / v.W, y: steerAt.y };
      }, 260);
    });
    document.addEventListener('pointermove', (e) => {
      if (!steerAt) return;
      steerAt = { x: e.clientX, y: e.clientY };
      if (held) session.main.steer = { x: steerAt.x / view().W, y: steerAt.y };
    });
    const release = () => {
      clearTimeout(hold);
      steerAt = null;
      session.main.steer = null;
    };
    document.addEventListener('pointerup', release);
    document.addEventListener('pointercancel', () => { release(); held = false; });

    // Single clicks: surfer, flag, crab, sand.
    document.addEventListener('click', (e) => {
      if (held) { held = false; return; }
      if (!live() || e.button !== 0 || e.defaultPrevented || String(getSelection()).trim() || !onBackdrop(e.target)) return;
      const x = e.clientX, y = e.clientY;
      if (crab && !crab.busy && near(crab.el, x, y, 10)) return dig(true);
      const r = riderAt(x, y);
      if (r) return addTrick(r);
      if (onFlag(x, y)) return turnWind();
      if (where(x, y) === 'sand' && !crab && Math.random() < 0.35) crabOut(x);
    });

    // Double click or double tap: a jump on the water, a gust from the sky.
    function double(x, y) {
      const place = where(x, y);
      if (place === 'water') {
        const m = session.main;
        const crest = session.crests().some((c) => c != null && Math.abs(c - m.d) < 0.06);
        session.jump(m, crest ? 75 : 45);
      } else if (place === 'sky') session.gust();
    }
    let tapped = null, doubledAt = 0;
    document.addEventListener('dblclick', (e) => {
      if (!live() || performance.now() - doubledAt < 600 || !onBackdrop(e.target)) return;
      double(e.clientX, e.clientY);
    });
    // Touch: two taps close together on the open scene. The second tap's
    // default (zooming in) is prevented only there.
    document.addEventListener('touchend', (e) => {
      if (!live() || e.touches.length || e.changedTouches.length !== 1 || !onBackdrop(e.target)) { tapped = null; return; }
      const t = e.changedTouches[0], now = performance.now();
      if (tapped && now - tapped.at < 320 && Math.hypot(t.clientX - tapped.x, t.clientY - tapped.y) < 30) {
        e.preventDefault();
        tapped = null;
        doubledAt = now;
        double(t.clientX, t.clientY);
      } else tapped = { at: now, x: t.clientX, y: t.clientY };
    }, { passive: false });

    // Another theme: the crab goes, the score fades, the wind is reset.
    new MutationObserver(() => {
      if (root.dataset.theme === 'windsurf') return;
      if (crab) { crab.el.remove(); crab = null; }
      if (session.wind < 0) { session.wind = 1; fx.classList.remove('wind-right'); }
    }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });

    Object.assign(session, { eggs: { addTrick, turnWind, crabOut, dig: () => dig(true), dolphin: () => maybeDolphin(session.main, { h: 70, dur: 1100 }, true), double, crab: () => crab } });
  }

  // Phones: while a panel covers the page (filter sheet, entry outline, year
  // or build menu), the page behind it does not scroll.
  function lockScrollUnderPanels() {
    const find = () => ['filterSheet', 'actionSheet', 'nav-outline', 'nav-menu', 'webcon-side'].map((id) => document.getElementById(id)).filter(Boolean);
    let panels = find();
    if (!panels.length) return;
    // The entry outline and menus are bottom sheets up to 640px; the filter
    // sheet only opens on narrow screens anyway.
    const phone = matchMedia('(max-width: 640px)');
    const covers = (panel) =>
      panel.id === 'filterSheet' || panel.id === 'actionSheet'
        ? panel.classList.contains('open')
        : phone.matches && !panel.hidden;
    const update = () => document.documentElement.classList.toggle('panel-open', panels.some(covers));
    const watch = new MutationObserver(update);
    const observe = () => panels.forEach((panel) => watch.observe(panel, { attributes: true, attributeFilter: ['class', 'hidden'] }));
    observe();
    phone.addEventListener('change', update);
    // Another entry in this page (webcon-turn.js) brings panels of its own.
    addEventListener('webcon-page', () => {
      watch.disconnect();
      panels = find();
      observe();
      update();
    });
  }

  // Phones: the bottom sheets (filters, entry outline, year/build menu) close
  // when pulled down by their top area (grip and heading). A drag that starts
  // in a list, in a form field or while the sheet is scrolled is left alone.
  function swipeToClose() {
    const sheets = [
      ['filterSheet', (el) => el.classList.contains('open'), () => document.getElementById('filterDone')],
      ['actionSheet', (el) => el.classList.contains('open'), () => document.getElementById('actionClose')],
      ['nav-outline', (el) => !el.hidden, () => document.getElementById('nav-outline-close')],
      ['nav-menu', (el) => !el.hidden, (el) => el.querySelector('.menu-head button')],
    ];
    // The filter sheet opens only on narrow screens; the entry panels are
    // sheets up to 640px (popups above that).
    const filterWidth = matchMedia('(max-width: 820px)');
    const navWidth = matchMedia('(max-width: 640px)');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    // The panels of the bar are new with each entry (webcon-turn.js).
    addEventListener('webcon-page', () => sheets.filter(([id]) => /^nav-/.test(id)).forEach(wire));
    sheets.forEach(wire);
    function wire([id, isOpen, closer]) {
      const el = document.getElementById(id);
      if (!el) return;
      let start = null;
      let dy = 0;
      // The sheet follows the finger (the grip stays under it), as on the
      // overview. Entry panels are docked onto the top edge of the bar: the
      // part pulled below that edge is cut off, so they slide behind it.
      // Position and cut-off are always set together in one style change, per
      // touch move and per animation frame (no CSS or Web Animations): iOS
      // runs a moving animation on its own and the cut-off later, which let a
      // quickly flicked panel float over the bar.
      const docked = id !== 'filterSheet' && id !== 'actionSheet';
      let glide = 0;
      const move = (y) => {
        el.style.transform = y ? `translateY(${y}px)` : '';
        if (docked) el.style.clipPath = y ? `inset(0px 0px ${y}px 0px)` : '';
      };
      const reset = () => {
        cancelAnimationFrame(glide);
        el.style.transition = '';
        move(0);
      };
      const slide = (from, to, ms, ease, then) => {
        cancelAnimationFrame(glide);
        el.style.transition = 'none';
        const t0 = performance.now();
        const tick = (now) => {
          const x = Math.min(1, (now - t0) / ms);
          move(from + (to - from) * ease(x));
          if (x < 1) glide = requestAnimationFrame(tick);
          else then();
        };
        move(from);
        glide = requestAnimationFrame(tick);
      };
      const easeIn = (x) => x * x * x;
      const easeOut = (x) => 1 - Math.pow(1 - x, 3);
      el.addEventListener(
        'touchstart',
        (e) => {
          start = null;
          const narrow = id === 'filterSheet' ? filterWidth : navWidth;
          // The action sheet exists on phones only (navWidth, up to 640px).
          if (!narrow.matches || !isOpen(el) || e.touches.length !== 1 || el.scrollTop > 0) return;
          const touch = e.touches[0];
          const top = el.getBoundingClientRect().top;
          const inList = e.target.closest('.menu-list, .outline-list, .choices');
          const control = e.target.closest('input, select, textarea, button, a, summary');
          if (touch.clientY - top > 64 || inList || control) return;
          start = { y: touch.clientY, t: e.timeStamp };
          dy = 0;
        },
        { passive: true },
      );
      el.addEventListener(
        'touchmove',
        (e) => {
          if (!start) return;
          dy = Math.max(0, e.touches[0].clientY - start.y);
          if (dy < 4) return;
          e.preventDefault();
          el.style.transition = 'none';
          // A swipe right after opening: the roll-up must not hide the drag.
          if (docked) el.getAnimations().forEach((x) => x.finish());
          cancelAnimationFrame(glide);
          move(dy);
        },
        { passive: false },
      );
      const end = (e) => {
        if (!start) return;
        const fast = dy > 30 && dy / Math.max(1, e.timeStamp - start.t) > 0.5;
        start = null;
        if (dy > 90 || fast) {
          const button = closer(el);
          if (still.matches || !button) {
            reset();
            if (button) button.click();
            return;
          }
          slide(dy, el.offsetHeight, 200, easeIn, () => {
            // Already out of sight: closing must not roll it again.
            el.dataset.swiped = '1';
            button.click();
            delete el.dataset.swiped;
            reset();
          });
        } else if (dy) {
          slide(dy, 0, 220, easeOut, reset);
        }
      };
      el.addEventListener('touchend', end);
      el.addEventListener('touchcancel', end);
      // A sheet always opens at its docking edge, never still moved by a drag.
      new MutationObserver(() => {
        if (!isOpen(el)) {
          start = null;
          reset();
        }
      }).observe(el, { attributes: true, attributeFilter: ['hidden', 'class'] });
    }
  }

  // Back-to-top button: shown once the page is scrolled, scrolls up with an
  // ease-in-out curve (speeds up, slows down before the top).
  function backToTop() {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'to-top';
    button.setAttribute('aria-label', 'Back to top');
    button.title = 'Back to top';
    button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 14l6-6 6 6"/></svg>';
    document.body.append(button);
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const stop = () => cancelAnimationFrame(frame);
    // Only worth it on long pages: shown after half a screen of scrolling.
    const show = () => button.classList.toggle('visible', window.scrollY > Math.max(300, window.innerHeight * 0.5));
    show();
    addEventListener('scroll', show, { passive: true });
    for (const type of ['wheel', 'touchstart', 'keydown']) addEventListener(type, stop, { passive: true });
    // On touch screens the way up ends 1px short of the top. Browsers such as
    // Safari on the iPhone switch their compact address bar to the full
    // toolbar in one step when a scripted scroll reaches the very top (by
    // hand they follow the finger); everything fixed to the bottom of the
    // window would jump with it. 1px below the top the page looks the same
    // (the header unfolds as usual) and the toolbar stays as it is.
    const top = matchMedia('(pointer: coarse)').matches ? 1 : 0;
    button.addEventListener('click', () => {
      stop();
      const start = window.scrollY;
      if (still.matches || start <= top) return window.scrollTo(0, top);
      // At most 1800px are actually travelled (the first 300 from the start,
      // the last 1500 to the top); a longer stretch in between is skipped while
      // moving fastest. The browser cannot paint thousands of pixels per frame.
      const span = Math.min(start - top, 1800);
      const position = (left) => top + (left > 1500 ? start - top - (span - left) : left);
      const duration = Math.min(1600, 450 + span * 0.65);
      // cubic-bezier(0.4, 0, 0.2, 1): gentle start, even middle, long soft stop.
      const bezier = (a, b, u) => 3 * a * u * (1 - u) * (1 - u) + 3 * b * u * u * (1 - u) + u * u * u;
      const ease = (x) => {
        let lo = 0,
          hi = 1,
          u = x;
        for (let i = 0; i < 22; i++) {
          u = (lo + hi) / 2;
          if (bezier(0.4, 0.2, u) < x) lo = u;
          else hi = u;
        }
        return bezier(0, 1, u);
      };
      const t0 = performance.now();
      const step = (now) => {
        const x = Math.min(1, (now - t0) / duration);
        window.scrollTo({ top: Math.round(position(span * (1 - ease(x)))), behavior: 'instant' });
        if (x < 1) frame = requestAnimationFrame(step);
      };
      frame = requestAnimationFrame(step);
    });
  }

  // Scene themes ("playground"): the badge in the corner of an entry panel
  // rolls the panel up to its first line, so the scene behind it is free
  // (for the easter eggs, or just the view). The panel keeps its badge and
  // shows a title per theme ("Sunset break", …); the badge, Escape, a link or a
  // theme change roll it down again.
  function sceneView() {
    // Scene themes with a break in the config.
    const themes = Object.keys(BREAKS);
    const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const duration = 520, easing = 'cubic-bezier(.2,.8,.3,1)';
    let open = null;
    const onBadge = (host, x, y) => {
      const cs = getComputedStyle(host, '::after');
      if (cs.content === 'none' || cs.display === 'none') return false;
      const r = host.getBoundingClientRect(), w = parseFloat(cs.width), h = parseFloat(cs.height);
      const left = r.right - parseFloat(cs.right) - w, top = r.top + parseFloat(cs.top);
      return x >= left - 4 && x <= left + w + 4 && y >= top - 4 && y <= top + h + 4;
    };
    // The panel is clipped to a path: its own box down to height h with its
    // rounded lower corners, plus room above and to the right for the badge.
    const shape = (panel, h) => {
      const w = panel.offsetWidth, r = Math.min(parseFloat(getComputedStyle(panel).borderBottomLeftRadius) || 0, h / 2);
      return `path("M -24 -24 H ${w + 24} V 28 H ${w} V ${h - r} A ${r} ${r} 0 0 1 ${w - r} ${h} H ${r} A ${r} ${r} 0 0 1 0 ${h - r} V 28 H -24 Z")`;
    };
    const firstLine = (panel, heading) => {
      const pad = parseFloat(getComputedStyle(panel).paddingTop) || 0;
      const lh = parseFloat(getComputedStyle(heading).lineHeight) || heading.getBoundingClientRect().height;
      const next = heading.nextElementSibling, limit = next ? next.offsetTop - 4 : Infinity;
      return Math.round(Math.min(heading.offsetTop * 2 + lh + pad, limit));
    };
    // The clip cuts off whatever the panel draws along its lower edge (its
    // border, a ring drawn as box-shadow), whatever the theme. While rolled
    // up, the panel's frame is drawn by a layer of its own that ends at the
    // clip edge and moves along with it: the panel's border as it is, rings
    // (box-shadows without offset and blur) inside the box, where the clip
    // keeps them. Blurred glows are left out; the clip would cut them anyway.
    const ring = (shadow) => {
      const out = [];
      for (const part of shadow === 'none' ? [] : shadow.split(/,(?![^(]*\))/)) {
        const m = part.trim().match(/^(.*?)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px\s+(-?[\d.]+)px(\s+inset)?$/);
        if (m && (m[6] || (+m[2] === 0 && +m[3] === 0 && +m[4] === 0 && +m[5] > 0))) out.push(m[6] ? part.trim() : `inset 0 0 0 ${m[5]}px ${m[1]}`);
      }
      return out.join(', ') || 'none';
    };
    function addFrame(panel, height) {
      const cs = getComputedStyle(panel);
      const el = document.createElement('span');
      el.className = 'playground-frame';
      el.setAttribute('aria-hidden', 'true');
      Object.assign(el.style, { height: height + 'px', borderRadius: cs.borderRadius, boxShadow: ring(cs.boxShadow) });
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
        // A panel without a lower border gets the one of its sides there.
        const from = side === 'Bottom' && cs.borderBottomStyle === 'none' ? 'Left' : side;
        el.style[`border${side}`] = `${cs[`border${from}Width`]} ${cs[`border${from}Style`]} ${cs[`border${from}Color`]}`;
      }
      panel.append(el);
      // The panel's own frame would be cut at the clip edge (and drawn twice).
      panel.style.boxShadow = 'none';
      panel.style.borderColor = 'transparent';
      return el;
    }
    const slide = (el, from, to) => el.animate([{ height: from + 'px' }, { height: to + 'px' }], { duration, easing, fill: 'forwards' });
    function rollUp(panel) {
      const heading = panel.querySelector('h1, h2');
      if (!heading) return;
      const top = panel.getBoundingClientRect().top + scrollY - (document.querySelector('.header-placeholder')?.offsetHeight || 0) - 24;
      if (scrollY > top) window.scrollTo({ top: Math.max(0, top), behavior: 'instant' });
      const strip = firstLine(panel, heading);
      const shown = Math.min(panel.offsetHeight, innerHeight - panel.getBoundingClientRect().top);
      const title = document.createElement('div');
      title.className = 'playground-title';
      title.textContent = (BREAKS[document.documentElement.dataset.theme] || [])[1] || 'Playground mode';
      const hs = getComputedStyle(heading);
      Object.assign(title.style, { top: heading.offsetTop + 'px', left: heading.offsetLeft + 'px', right: heading.offsetLeft + 'px',
        font: hs.font, lineHeight: hs.lineHeight, color: hs.color });
      panel.append(title);
      // Vertically centred in the strip (the panel's top padding and the
      // heading's margins differ between themes and pages).
      // The text itself, not its line box: fonts sit unevenly in their line.
      const range = document.createRange();
      range.selectNodeContents(title);
      const text = range.getBoundingClientRect(), box = title.getBoundingClientRect();
      title.style.top = (strip - text.height) / 2 - (text.top - box.top) + 'px';
      open = { panel, heading, title };
      document.documentElement.classList.add('scene-view');
      panel.classList.add('playground');
      const end = shape(panel, strip);
      open.strip = strip;
      open.frame = addFrame(panel, strip);
      if (still()) { panel.style.clipPath = end; return; }
      slide(open.frame, shown, strip);
      panel.animate([{ clipPath: shape(panel, shown) }, { clipPath: end }], { duration, easing }).finished.then(() => {
        if (open && open.panel === panel) panel.style.clipPath = end;
      });
      heading.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration * 0.5, fill: 'forwards' });
      title.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration * 0.5, delay: duration * 0.35, fill: 'backwards' });
    }
    function rollDown() {
      if (!open) return;
      const closing = open, { panel, heading, title } = open;
      open = null;
      document.documentElement.classList.remove('scene-view');
      const from = getComputedStyle(panel).clipPath;
      panel.getAnimations().forEach((a) => a.cancel());
      panel.style.clipPath = '';
      const frame = closing.frame;
      frame.getAnimations().forEach((a) => a.cancel());
      const done = () => { panel.classList.remove('playground'); frame.remove(); panel.style.boxShadow = ''; panel.style.borderColor = ''; title.remove(); heading.getAnimations().forEach((a) => a.cancel()); };
      if (still()) { done(); return; }
      const shown = Math.min(panel.offsetHeight, innerHeight - panel.getBoundingClientRect().top);
      slide(frame, closing.strip, shown);
      panel.animate([{ clipPath: from }, { clipPath: shape(panel, shown) }], { duration, easing }).finished.then(done);
      title.animate([{ opacity: 1 }, { opacity: 0 }], { duration: duration * 0.3, fill: 'forwards' });
      heading.getAnimations().forEach((a) => a.cancel());
      heading.animate([{ opacity: 0 }, { opacity: 1 }], { duration: duration * 0.5, delay: duration * 0.2, fill: 'backwards' });
    }
    document.addEventListener('click', (e) => {
      if (!themes.includes(document.documentElement.dataset.theme)) return;
      // A tap on the rolled-up panel brings it back (phones have no badge).
      if (open && open.panel.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        rollDown();
        return;
      }
      // The badge sticks out of the panel, so the click may land next to it.
      const panel = document.querySelector('main.deco');
      if (!panel || !onBadge(panel, e.clientX, e.clientY)) return;
      // Only a click on the badge itself (the panel's own box, or the open
      // page right next to it). Anything lying over the badge, such as an
      // open filter sheet or entry panel, gets its click as usual.
      const t = e.target;
      if (t !== panel && t !== document.body && t !== document.documentElement && !(t.closest && t.closest('.scene-fx'))) return;
      if (document.documentElement.classList.contains('panel-open')) return;
      if (e.target.closest && e.target.closest('header a, header button') ) return;
      e.preventDefault();
      e.stopPropagation();
      if (open) rollDown();
      else rollUp(panel);
    }, true);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) rollDown(); });
    // Another entry (webcon-turn.js): the panel is down at once, before its
    // content changes.
    addEventListener('webcon-page-leave', () => {
      if (open) rollDown();
      document.querySelector('main.deco')?.getAnimations({ subtree: true }).forEach((a) => a.effect?.getComputedTiming().endTime !== Infinity && a.finish());
    });
    // A link, the theme switch or the navigation brings the content back.
    document.addEventListener('click', (e) => {
      if (open && e.target.closest('a[href], [data-theme-slot] [data-theme], .webcon-nav button')) rollDown();
    }, true);
    new MutationObserver(() => { if (open && !themes.includes(document.documentElement.dataset.theme)) rollDown(); })
      .observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
    window.webconTheme.playground = {
      available: () => themes.includes(document.documentElement.dataset.theme) && Boolean(document.querySelector('main.deco h1, main.deco h2')),
      active: () => Boolean(open),
      toggle: () => (open ? rollDown() : rollUp(document.querySelector('main.deco'))),
    };
  }

  // Easter eggs of the scene themes react only to the open scene: a press on
  // the page background, not on content, controls or text.
  const BLOCKING = 'a,button,input,select,textarea,label,summary,details,[role],[tabindex],[contenteditable],img,svg,video,canvas,table';
  function onBackdrop(target) {
    for (let el = target; el && el !== document.documentElement; el = el.parentElement) {
      if (el.matches(BLOCKING)) return false;
      const cs = getComputedStyle(el);
      if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none') return false;
      if (el !== document.body && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return false;
    }
    return true;
  }
  function near(el, x, y, pad) {
    const r = el.getBoundingClientRect();
    return r.width && x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
  }

  // Neon easter eggs. A click on the open scene (not on page content) that
  // hits a bird lets it drop something into the sea; a click on a palm crown
  // shakes it and, by turns, drops a coconut, startles a bird or sends a
  // monkey down the trunk and off across the beach. Nothing hints at them,
  // and with reduced motion they stay off.
  function sceneEggs() {
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    // The crown's centre is its transform origin; the hit area an ellipse
    // around it (the fronds' tips do not count).
    const crownCentre = (palm) => {
      const crown = palm.firstElementChild;
      const [ox, oy] = getComputedStyle(crown).transformOrigin.split(' ').map(parseFloat);
      return { x: palm.offsetLeft + crown.offsetLeft + ox, y: palm.offsetTop + crown.offsetTop + oy, w: crown.offsetWidth, h: crown.offsetHeight };
    };
    const inCrown = (palm, x, y) => {
      const c = crownCentre(palm);
      return ((x - c.x) / (c.w * 0.36)) ** 2 + ((y - c.y) / (c.h * 0.3)) ** 2 <= 1;
    };
    const scene = (fx) => {
      const [w, h, horizon, shore] = getComputedStyle(fx).getPropertyValue('--scene').replace(/['"]/g, '').trim().split(/\s+/).map(Number);
      // The scene area ends --scene-lift above the bottom of the layer.
      const area = fx.clientHeight - (parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--scene-lift')) || 0);
      const u = Math.max(fx.clientWidth / w, area / h);
      return { u, y: (v) => area - (h - v) * u, horizon, shore, area, h, W: fx.clientWidth };
    };
    // Easter eggs that stay a while are pinned to the scene: their box is kept
    // in scene units and placed again when the window is resized (their
    // movements are in % of their own size, so they scale along).
    const pinned = new Set();
    const pin = (fx, el) => {
      const s = scene(fx), r = (n) => parseFloat(el.style[n]);
      el._scene = { X: (r('left') - s.W / 2) / s.u, Y: s.h - (s.area - r('top')) / s.u, w: r('width') / s.u, h: r('height') / s.u };
      pinned.add(el);
      return el;
    };
    const pct = (v, size) => ((v / size) * 100).toFixed(2) + '%';
    let replace = 0, lastScene = null;
    {
      const fx = document.querySelector('.scene-fx');
      if (fx && document.documentElement.dataset.theme === 'neon') lastScene = scene(fx);
    }
    const placePinned = () => {
      const fx = document.querySelector('.scene-fx');
      // While the scene switches orientation, the switch carries them over.
      if (!fx || document.documentElement.classList.contains('scene-switching')) return null;
      const s = scene(fx);
      lastScene = s;
      for (const el of pinned) {
        if (!el.isConnected) { pinned.delete(el); continue; }
        const p = el._scene;
        Object.assign(el.style, { left: px(s.W / 2 + p.X * s.u), top: px(s.y(p.Y)), width: px(p.w * s.u), height: px(p.h * s.u) });
      }
      return s;
    };
    addEventListener('resize', () => {
      cancelAnimationFrame(replace);
      replace = requestAnimationFrame(placePinned);
    });
    // The scene moves up or down with the footer bar (--scene-lift, which
    // transitions): pinned eggs are placed again on every frame until the
    // scene area has stood still for a few frames.
    let follow = 0;
    addEventListener('webcon-scene-lift', () => {
      if (follow) return;
      let area = null, still = 0;
      const step = () => {
        const s = placePinned();
        if (!s) { follow = 0; return; }
        still = area !== null && Math.abs(s.area - area) < 0.1 ? still + 1 : 0;
        area = s.area;
        follow = still < 3 ? requestAnimationFrame(step) : 0;
      };
      follow = requestAnimationFrame(step);
    });
    const trunk = (palm) =>
      getComputedStyle(palm).getPropertyValue('--trunk').replace(/['"]/g, '').trim().split(/\s+/).map((p) => p.split(',').map(Number));
    const make = (cls, css) => {
      const el = document.createElement('span');
      el.className = 'egg ' + cls;
      Object.assign(el.style, css);
      return el;
    };
    const px = (v) => v.toFixed(1) + 'px';
    const gone = (el, after) => setTimeout(() => {
      el.animate([{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 900, fill: 'forwards' }).finished.then(() => el.remove());
    }, after);
    const shake = (palm) =>
      palm.firstElementChild.animate(
        [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-3.5deg)' }, { transform: 'rotate(2.5deg)' }, { transform: 'rotate(-1deg)' }, { transform: 'rotate(0deg)' }],
        { duration: 650, easing: 'ease-out', composite: 'add' });

    // A bird drops something; it falls into the sea with a small splash.
    function poop(fx, bird) {
      const r = bird.getBoundingClientRect(), s = scene(fx);
      const size = Math.max(3.5, r.width * 0.22), x = r.left + r.width / 2, y0 = r.top + r.height * 0.6;
      const sea = s.y(s.horizon + (s.shore - s.horizon) * (0.25 + Math.random() * 0.3));
      const y1 = Math.max(sea, y0 + 30);
      const drop = make('egg-drop', { left: px(x - size / 2), top: px(y0), width: px(size), height: px(size * 1.25) });
      fx.querySelector('.fx-birds').after(drop);
      bird.animate([{ translate: '0 0' }, { translate: '0 -35%' }, { translate: '0 0' }], { duration: 380, easing: 'ease-out' });
      const fall = Math.min(1400, 300 + Math.sqrt(y1 - y0) * 34);
      drop.animate([{ transform: 'translate(0,0)' }, { transform: `translate(${px(r.width * 0.4)},${px(y1 - y0)})` }],
        { duration: fall, easing: 'cubic-bezier(.5,0,1,.6)', fill: 'forwards' }).finished.then(() => {
        drop.remove();
        const ring = make('egg-ring', { left: px(x + r.width * 0.4 - size * 2), top: px(y1 - size * 0.6), width: px(size * 4), height: px(size * 1.2) });
        fx.querySelector('.fx-birds').after(ring);
        ring.animate([{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(1.6)', opacity: 0 }], { duration: 750, easing: 'ease-out' })
          .finished.then(() => ring.remove());
      });
    }

    // A coconut falls from the crown, bounces once and rolls a little.
    function coconut(fx, palm) {
      const s = scene(fx), k = s.u * (parseFloat(getComputedStyle(palm).getPropertyValue('--palm-scale')) || 1);
      const c = crownCentre(palm), t = trunk(palm), d = Math.max(8, 22 * k);
      const ground = palm.offsetTop + (t[0][1] / 100) * palm.offsetHeight - d / 2 + Math.random() * 6 * k;
      const side = Math.random() < 0.5 ? -1 : 1, dx = side * (24 + Math.random() * 26) * k, dy = ground - c.y;
      const nut = make('egg-nut', { left: px(c.x - d / 2 + side * 6 * k), top: px(c.y), width: px(d), height: px(d) });
      palm.after(pin(fx, nut));
      const fall = Math.min(1100, 260 + Math.sqrt(Math.max(dy, 1)) * 26), hop = 210, roll = 520, all = fall + 2 * hop + roll;
      const at = (ms) => ms / all, spin = side * 360;
      nut.animate([
        { offset: 0, transform: 'translate(0,0) rotate(0deg)', easing: 'cubic-bezier(.5,0,1,.6)' },
        { offset: at(fall), transform: `translate(${pct(dx * 0.2, d)},${pct(dy, d)}) rotate(${spin * 0.3}deg)`, easing: 'ease-out' },
        { offset: at(fall + hop), transform: `translate(${pct(dx * 0.5, d)},${pct(dy - 14 * k, d)}) rotate(${spin * 0.6}deg)`, easing: 'ease-in' },
        { offset: at(fall + 2 * hop), transform: `translate(${pct(dx * 0.75, d)},${pct(dy, d)}) rotate(${spin * 0.85}deg)`, easing: 'ease-out' },
        { offset: 1, transform: `translate(${pct(dx, d)},${pct(dy, d)}) rotate(${spin * 1.15}deg)` },
      ], { duration: all, fill: 'forwards' });
      const nuts = fx.querySelectorAll('.egg-nut');
      if (nuts.length > 6) nuts[0].remove();
      gone(nut, all + 7000);
    }

    // One to three birds fly up out of the crown and off the screen.
    function startle(fx, palm) {
      const s = scene(fx), k = s.u * (parseFloat(getComputedStyle(palm).getPropertyValue('--palm-scale')) || 1);
      const c = crownCentre(palm), away = c.x < fx.clientWidth / 2 ? -1 : 1;
      const n = 1 + Math.floor(Math.random() * 3);
      for (let i = 0; i < n; i++) {
        const size = Math.max(12, (26 + Math.random() * 8) * k);
        const bird = make('egg-bird', { left: px(c.x - size / 2), top: px(c.y - size / 2), width: px(size), height: px(size),
          animationDelay: `-${(Math.random() * 0.4).toFixed(2)}s` });
        palm.after(bird);
        const tx = away * (fx.clientWidth * (0.35 + Math.random() * 0.3)), ty = -(c.y + size * 2 + Math.random() * 80);
        const mid = `translate(${px(tx * 0.25)},${px(ty * 0.15 - 20 * k)}) rotate(${away * -8}deg)`;
        bird.animate([
          { transform: 'translate(0,0) scale(.6)', opacity: 0 },
          { offset: 0.12, transform: `translate(${px(tx * 0.04)},${px(-12 * k)}) scale(.9)`, opacity: 1 },
          { offset: 0.45, transform: mid },
          { transform: `translate(${px(tx)},${px(ty)}) rotate(${away * -14}deg) scale(1.1)`, opacity: 1 },
        ], { duration: 2200 + Math.random() * 900, delay: i * 140, easing: 'cubic-bezier(.3,.1,.6,1)', fill: 'both' })
          .finished.then(() => bird.remove());
      }
    }

    // A monkey climbs down the trunk (it sways with the palm meanwhile) and
    // runs off along the beach.
    function monkey(fx, palm) {
      const s = scene(fx), k = s.u * (parseFloat(getComputedStyle(palm).getPropertyValue('--palm-scale')) || 1);
      const t = trunk(palm), size = Math.max(22, 66 * k);
      const climber = make('egg-monkey climb', { width: px(size), height: px(size), marginLeft: px(-size / 2), marginTop: px(-size * 0.75) });
      climber.append(document.createElement('i'));
      palm.append(climber);
      palm.dataset.monkey = '1';
      const down = t.slice().reverse().map(([x, y], i) => ({ left: x + '%', top: y + '%', opacity: i ? 1 : 0 }));
      down[1].opacity = 1;
      const climb = 1700 + palm.offsetHeight * 1.2;
      climber.animate(down, { duration: climb, easing: 'cubic-bezier(.4,.1,.7,1)', fill: 'forwards' }).finished.then(() => {
        const [bx, by] = t[0];
        const x = palm.offsetLeft + (bx / 100) * palm.offsetWidth, y = palm.offsetTop + (by / 100) * palm.offsetHeight;
        climber.remove();
        const left = x < fx.clientWidth / 2 ? Math.random() < 0.65 : Math.random() < 0.35;
        const runner = make('egg-monkey run' + (left ? ' left' : ''), { left: px(x - size / 2), top: px(y - size * 0.8), width: px(size), height: px(size) });
        runner.append(document.createElement('i'));
        palm.after(pin(fx, runner));
        const dist = left ? x + size * 2 : fx.clientWidth - x + size * 2;
        const speed = Math.max(140, 300 * s.u);
        runner.animate([
          { transform: 'translate(0,0)' },
          { offset: 0.06, transform: `translate(${pct((left ? -1 : 1) * 10 * k, size)},${pct(-12 * k, size)})` },
          { offset: 0.12, transform: `translate(${pct((left ? -1 : 1) * 22 * k, size)},${pct(4 * k, size)})` },
          { transform: `translate(${pct((left ? -1 : 1) * dist, size)},${pct(10 * k, size)})` },
        ], { duration: (dist / speed) * 1000, easing: 'linear', fill: 'forwards' }).finished.then(() => {
          runner.remove();
          delete palm.dataset.monkey;
        });
      });
    }

    // Now and then a seaplane tows a WEBCON banner across the sky, above the
    // birds and behind the palms. A click makes it fly a careful loop; the
    // banner follows the plane's path on its rope.
    let plane = null;
    const line = (el, [x0, y0], [x1, y1]) => {
      el.style.width = px(Math.hypot(x1 - x0, y1 - y0));
      el.style.transform = `translate(${px(x0)},${px(y0)}) rotate(${Math.atan2(y1 - y0, x1 - x0)}rad)`;
    };
    function flyPlane(fx, done, from) {
      if (plane) return;
      const s = scene(fx), W = fx.clientWidth;
      // from: x where the plane is wanted (it comes in from that side).
      let dir = from === undefined ? (Math.random() < 0.5 ? 1 : -1) : from < W / 2 ? 1 : -1;
      const pw = Math.max(60, 130 * s.u), ph = (pw * 52) / 120, ropeLen = pw * 0.55;
      const rope = make('egg-rope', {}), bridleA = make('egg-rope', {}), bridleB = make('egg-rope', {}), banner = make('egg-banner', { height: px(Math.max(13, 26 * s.u)), fontSize: px(Math.max(9, 15 * s.u)) });
      const el = make('egg-plane', { width: px(pw), height: px(ph) });
      banner.textContent = 'WEBCON';
      // Layers: round body, side view parts, wing from above (see the
      // generator); the propeller disc.
      const [pBody, pSide, pWing] = ['body', 'side', 'wing'].map((n) => { const b = document.createElement('b'); b.className = n; return b; });
      el.append(pBody, pSide, pWing, document.createElement('i'));
      fx.querySelector('.fx-birds').after(rope, bridleA, bridleB, banner, el);
      const bw = banner.offsetWidth, bh = banner.offsetHeight;
      // Cruising speed; turns no tighter than Rmin; the sea is the floor.
      const vc = Math.max(45, W / 26), Rmin = Math.max(30, 48 * s.u);
      let floor = s.y(s.horizon) - ph * 1.2;
      let v = vc, x = dir > 0 ? -pw : W + pw, y = s.y(s.horizon * (0.5 + Math.random() * 0.12)), th = dir > 0 ? 0 : Math.PI, t = 0, last = performance.now();
      const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
      const steerTo = (want, rate) => { const d = wrap(want - th); th += Math.max(-rate, Math.min(rate, d)); };
      const trail = [];
      let roll = 1, twist = 1, side = dir;
      const me = { el, banner, loop: 0, R: Math.max(36, 64 * s.u), steer: null };
      plane = me;
      // On a resize the flight is carried over into the new scale.
      let cur = s, rescale = false;
      const onResize = () => (rescale = true);
      addEventListener('resize', onResize);
      addEventListener('webcon-scene-lift', onResize);
      // A point on the trail, `back` pixels behind its newest point.
      const behind = (back) => {
        let i = trail.length - 1, left = back;
        while (i > 0) {
          const [x1, y1] = trail[i], [x0, y0] = trail[i - 1], d = Math.hypot(x1 - x0, y1 - y0);
          if (d >= left) return [x1 + ((x0 - x1) * left) / d, y1 + ((y0 - y1) * left) / d];
          left -= d; i--;
        }
        const [x0, y0] = trail[0] || [x, y];
        return [x0 - dir * left, y0];
      };
      const frame = (now) => {
        if (plane !== me) {
          removeEventListener('resize', onResize);
          removeEventListener('webcon-scene-lift', onResize);
          [el, banner, rope, bridleA, bridleB].forEach((n) => n.remove());
          return done();
        }
        if (me.remap) {
          const { mapX, mapY } = me.remap;
          me.remap = null;
          rescale = false;
          const map = ([px0, py0]) => [mapX(px0), mapY(py0)];
          [x, y] = map([x, y]);
          trail.forEach((p, i) => (trail[i] = map(p)));
          cur = scene(fx);
          floor = cur.y(cur.horizon) - ph * 1.2;
        }
        if (rescale && !document.documentElement.classList.contains('scene-switching')) {
          rescale = false;
          const s2 = scene(fx), f = s2.u / cur.u;
          const map = ([px0, py0]) => [s2.W / 2 + (px0 - cur.W / 2) * f, s2.area - (cur.area - py0) * f];
          [x, y] = map([x, y]);
          trail.forEach((p, i) => (trail[i] = map(p)));
          cur = s2;
          floor = s2.y(s2.horizon) - ph * 1.2;
        }
        const dt = Math.min(0.05, (now - last) / 1000);
        last = now; t += dt;
        const level = Math.cos(th) >= 0 ? 0 : Math.PI, turn = (v / Rmin) * dt;
        if (plane.loop > 0) {
          const d = Math.min(plane.loop, (v / plane.R) * dt);
          th -= dir * d; plane.loop -= d;
        } else if (y > floor && Math.sin(th) > -0.5) steerTo(Math.cos(th) >= 0 ? -0.6 : Math.PI + 0.6, turn);
        else if (y < ph && Math.sin(th) < 0.2) steerTo(Math.cos(th) >= 0 ? 0.35 : Math.PI - 0.35, turn);
        else if (plane.steer) steerTo(Math.atan2(plane.steer.y - y, plane.steer.x - x), turn);
        else if (Math.abs(wrap(level - th)) > 0.06) steerTo(level, 0.8 * dt);
        else th = level + 0.035 * Math.sin(t * 0.8) * (level ? -1 : 1);
        // Flying the other way round now (after a turn, not in a loop): the
        // pilot rolls the plane upright.
        // The roll is shown: the plane turns about its long axis (its side view
        // flips over through edge-on), the banner twists round once.
        if (plane.loop <= 0 && Math.cos(th) * dir < -0.25) { dir = -dir; roll = -1; }
        roll = Math.min(1, roll + dt * 4);
        if (twist < 1) twist = Math.min(1, twist + dt / 0.45);
        // Diving gains speed, climbing loses it; drag pulls back to cruise.
        // Full throttle while someone flies it.
        const cruise = plane.steer ? vc * 1.8 : vc;
        v = Math.max(vc * 0.55, Math.min(vc * 2.6, v + (vc * 1.3 * Math.sin(th) - 0.7 * (v - cruise)) * dt));
        x += v * Math.cos(th) * dt; y += v * Math.sin(th) * dt;
        // The rope hangs from the tail cone (sprite point 6,23 of 120x52).
        const psi = dir > 0 ? th : th - Math.PI, lx = dir * -0.45 * pw, ly = -0.06 * ph;
        const tail = [x + Math.cos(psi) * lx - Math.sin(psi) * ly, y + Math.sin(psi) * lx + Math.cos(psi) * ly];
        trail.push(tail);
        if (trail.length > 600) trail.splice(0, trail.length - 600);
        const front = behind(ropeLen + bh * 0.8), back = behind(ropeLen + bh * 0.8 + bw);
        const a = Math.atan2(front[1] - back[1], front[0] - back[0]);
        // The banner's text reads upright: when the banner comes to point the
        // other way, it twists round once.
        if (Math.cos(a) * side < -0.2) { side = -side; twist = 0; }
        const rollY = Math.sin((roll * Math.PI) / 2), bdir = twist < 0.5 ? -side : side;
        // Rolling about the long axis: the body stays round, the side view
        // parts fold through edge on, the wing turns into full view.
        el.style.transform = `translate(${px(x - pw / 2)},${px(y - ph / 2)}) rotate(${dir > 0 ? th : th - Math.PI}rad) scaleX(${dir})`;
        pSide.style.transform = `scaleY(${rollY.toFixed(3)})`;
        pWing.style.transform = `scaleY(${Math.cos((roll * Math.PI) / 2).toFixed(3)})`;
        banner.style.transform = `translate(${px((front[0] + back[0]) / 2 - bw / 2)},${px((front[1] + back[1]) / 2 - bh / 2)}) rotate(${bdir > 0 ? a : a - Math.PI}rad) scaleY(${Math.abs(Math.cos(Math.PI * twist)).toFixed(3)})`;
        // Rope to a bridle whose two lines hold the banner's top and bottom.
        const ux = Math.cos(a), uy = Math.sin(a), knot = [front[0] + ux * bh * 0.8, front[1] + uy * bh * 0.8];
        line(rope, tail, knot);
        // The lines hold the banner's corners, also while it twists round.
        const half = bh * 0.45 * Math.abs(Math.cos(Math.PI * twist));
        line(bridleA, knot, [front[0] - uy * half, front[1] + ux * half]);
        line(bridleB, knot, [front[0] + uy * half, front[1] - ux * half]);
        const gone = dir > 0 ? back[0] > cur.W + 20 : back[0] < -20;
        if (plane.loop <= 0 && !plane.steer && gone) {
          [el, banner, rope, bridleA, bridleB].forEach((n) => n.remove()); plane = null; removeEventListener('resize', onResize); removeEventListener('webcon-scene-lift', onResize); done();
          return;
        }
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    }

    // Now and then a yacht comes in from the horizon. It sails like a boat:
    // only ever in the direction its bow points. On a straight course at an
    // angle to the beach (a new angle each time) it comes closer, turns on
    // an arc until it lies parallel to the shore, slows down to a stop and
    // drops anchor. After a while it weighs anchor, gathers speed along the
    // shore, turns away on an arc and heads straight back to the horizon.
    // The course is laid out on the water (x along the shore, z away from
    // the beach) and drawn in perspective: farther away is smaller, higher up
    // and moves less sideways. The hull is a small 3D body (sides, deck,
    // cabin roof, stern), turned to its heading and seen slightly from above,
    // so it does not look flat while it lies at an angle. While it lies at
    // anchor, a click sends someone from the cabin into the sea; the swimmer
    // comes up, swims back, climbs the ladder at the stern and goes back
    // into the cabin.
    let yacht = null;
    const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    // Steady speed, then slowing down evenly to a stop (arrive), or the
    // other way round (leave): fraction of the course after fraction t of
    // the time.
    const arrive = (t) => { const t1 = 0.55, v = 1 / (t1 + (1 - t1) / 2); return t < t1 ? v * t : v * t1 + v * (t - t1) - (v * (t - t1) ** 2) / (2 * (1 - t1)); };
    const leave = (t) => 1 - arrive(1 - t);
    // A course on the water from the anchor outwards: along the shore for
    // `run` (heading 0), then an arc of radius r turning by `angle` (radians)
    // away from the beach, then straight on until it is `far` out. Points
    // every `step`: { x, z, h } (h: heading, positive = away from the beach).
    const layCourse = (run, r, angle, far, step) => {
      const pts = [];
      let x = 0, z = 0, h = 0;
      const put = () => pts.push({ x, z, h });
      put();
      for (let d = step; d <= run; d += step) { x = d; put(); }
      x = run;
      const arc = r * angle;
      for (let d = step; d <= arc; d += step) {
        h = d / r;
        x = run + r * Math.sin(h);
        z = r * (1 - Math.cos(h));
        put();
      }
      h = angle;
      const x0 = run + r * Math.sin(angle), z0 = r * (1 - Math.cos(angle));
      const rest = (far - z0) / Math.sin(angle);
      for (let d = step; d <= rest + step; d += step) {
        x = x0 + d * Math.cos(angle);
        z = z0 + d * Math.sin(angle);
        put();
      }
      return pts;
    };
    // The yacht as a small 3D model in the picture's own units (160 x 60,
    // bow at x 152, deck at y 38, z across the beam). Drawn in perspective
    // for any heading, so it never looks like a flat card while it lies at
    // an angle; side on it matches the picture.
    const YACHT = (() => {
      const C = { hull: [242, 227, 241], deck: [220, 196, 226], top: [234, 217, 239], glass: [59, 26, 68], line: [107, 44, 98] };
      const xs = [6, 14, 24, 40, 60, 80, 100, 115, 128, 140, 148, 152];
      const ws = [0.8, 0.88, 0.94, 0.98, 1, 1, 0.97, 0.9, 0.75, 0.5, 0.25, 0.02].map((f) => f * 19);
      const bot = (x) => (x < 24 ? 38 + 15 * Math.sqrt((x - 6) / 18) : x > 128 ? 53 - 15 * ((x - 128) / 24) ** 2 : 53);
      const faces = [];
      const add = (pts, color, opts = {}) => faces.push({ pts, color, ...opts });
      for (let i = 0; i < xs.length - 1; i++) {
        const [a, b] = [xs[i], xs[i + 1]], [wa, wb] = [ws[i], ws[i + 1]];
        for (const side of [1, -1]) {
          add([[a, 38, side * wa], [b, 38, side * wb], [b, bot(b), side * wb * 0.5], [a, bot(a), side * wa * 0.5]], C.hull);
          // The dark rub rail along the side.
          const at = (x, w) => { const f = (44 - 38) / Math.max(1, bot(x) - 38); return [x, 44, side * w * (1 - 0.5 * Math.min(1, f))]; };
          if (a >= 12 && b <= 150) add([at(a, wa), at(b, wb), [b, 45.6, side * wb * 0.93], [a, 45.6, side * wa * 0.93]], C.line, { flat: true });
        }
      }
      // Deck.
      add([...xs.map((x, i) => [x, 38, ws[i]]), ...xs.map((x, i) => [x, 38, -ws[i]]).reverse()], C.deck);
      // Stern.
      add([[6, 38, ws[0]], [6, 38, -ws[0]], [6, 40, -ws[0] * 0.6], [6, 40, ws[0] * 0.6]], C.hull);
      // A tapered box: bottom from x0 to x1 at y0, top from x2 to x3 at y1.
      const box = (x0, x1, x2, x3, y0, y1, w0, w1, color, glass) => {
        const B = [[x0, y0, w0], [x1, y0, w0], [x1, y0, -w0], [x0, y0, -w0]], T = [[x2, y1, w1], [x3, y1, w1], [x3, y1, -w1], [x2, y1, -w1]];
        add([B[0], B[1], T[1], T[0]], color); add([B[3], B[2], T[2], T[3]], color);
        add([B[1], B[2], T[2], T[1]], color); add([B[0], B[3], T[3], T[0]], color);
        add(T, C.top);
        if (glass) for (const side of [1, -1]) {
          const [gx0, gx1, gy0, gy1] = glass, f = (y) => (y - y0) / (y1 - y0), wx = (y) => (w0 + (w1 - w0) * f(y)) * side * 1.01;
          add([[gx0, gy0, wx(gy0)], [gx1, gy0, wx(gy0)], [gx1, gy1, wx(gy1)], [gx0, gy1, wx(gy1)]], C.glass, { flat: true });
        }
      };
      box(36, 128, 44, 114, 38, 26, 15, 13.5, C.deck, [50, 112, 29.5, 33.5]);
      box(58, 104, 64, 98, 26, 18, 10.5, 9, C.top, [67, 94, 20.5, 23.7]);
      return { faces, C };
    })();
    // Draws the model into an <svg> (viewBox 0 0 160 60): turned by `yaw`
    // (degrees, positive: bow towards the viewer), seen from `tilt` degrees
    // above, in perspective. Far faces first; faces turned away are left out.
    const drawYacht = (svg, yaw, tilt, wake) => {
      const a = (yaw * Math.PI) / 180, t = (tilt * Math.PI) / 180, ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(t), st = Math.sin(t);
      const f = 480, cx = 80, cy = 40;
      const turn = ([x, y, z]) => {
        const X = x - cx, x1 = X * ca - z * sa, z1 = X * sa + z * ca;
        const Y = y - cy, y1 = Y * ct + z1 * st, z2 = -Y * st + z1 * ct;
        return [x1, y1, z2];
      };
      const proj = ([x, y, z]) => { const k = f / (f - z); return [cx + x * k, cy + y * k]; };
      const light = [-0.35, -0.8, 0.5];
      const out = [];
      if (wake) {
        const w = [[6, 51.5, 9], [-48, 51.5, 22], [-48, 51.5, -22], [6, 51.5, -9]].map(turn);
        out.push({ z: -999, svg: `<polygon points="${w.map(proj).map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}" fill="url(#yw)"/>` });
      }
      for (const face of YACHT.faces) {
        const P = face.pts.map(turn);
        // Normal from the first three points, pointing out of the body.
        const [p0, p1, p2] = P, u = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], v = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        const c = P.reduce((m, q) => [m[0] + q[0] / P.length, m[1] + q[1] / P.length, m[2] + q[2] / P.length], [0, 0, 0]);
        const o = turn([80, 34, 0]);
        if (n[0] * (c[0] - o[0]) + n[1] * (c[1] - o[1]) + n[2] * (c[2] - o[2]) < 0) n = n.map((x) => -x);
        const len = Math.hypot(...n) || 1;
        n = n.map((x) => x / len);
        if (n[2] < 0.02) continue;
        const lit = face.flat ? 1 : 0.84 + 0.22 * Math.max(0, n[0] * light[0] + n[1] * light[1] + n[2] * light[2]);
        const col = face.color.map((x) => Math.min(255, Math.round(x * lit))).join(',');
        out.push({ z: c[2] + (face.flat ? 0.5 : 0), svg: `<polygon points="${P.map(proj).map((p) => p.map((x) => x.toFixed(1)).join(',')).join(' ')}" fill="rgb(${col})"/>` });
      }
      out.sort((p, q) => p.z - q.z);
      // Mast and flag.
      const m0 = proj(turn([78, 18, 0])), m1 = proj(turn([78, 6, 0])), fl = [[78, 6, 0], [88, 9, 0], [78, 12, 0]].map((q) => proj(turn(q)));
      svg.innerHTML = '<defs><linearGradient id="yw" x1="1" x2="0"><stop offset="0" stop-color="#fff0fa" stop-opacity=".8"/><stop offset="1" stop-color="#fff0fa" stop-opacity="0"/></linearGradient></defs>' +
        out.map((p) => p.svg).join('') +
        `<path d="M${m0.join(' ')}L${m1.join(' ')}" stroke="#6b2c62" stroke-width="1.6"/><polygon points="${fl.map((p) => p.join(',')).join(' ')}" fill="#ff7eb6"/>`;
    };
    async function sailYacht(fx, done) {
      if (yacht) return;
      const s = scene(fx), W = fx.clientWidth;
      const yw = Math.max(80, 200 * s.u), yh = (yw * 60) / 160;
      const ax = W * (0.14 + Math.random() * 0.72), hy = s.y(s.horizon) + 2;
      const ay = s.y(s.horizon + (s.shore - s.horizon) * (0.28 + Math.random() * 0.14));
      // It comes in from the side with more room and leaves the other way.
      const dir = ax > W / 2 ? 1 : -1;
      // Perspective: size 1 at the anchor line, kMin far out at the horizon,
      // and the height between the horizon and the anchor line shrinks the
      // same way. Sideways distances shrink only gently with distance, so on
      // the screen the yacht always moves the way its bow points.
      const kMin = 0.08, far = 5 * yw, z0 = far / (1 / kMin - 1);
      const size = (z) => 1 / (1 + z / z0);
      const screenX = (x, z, inward) => ax + (inward ? -dir : dir) * x * size(z) ** 0.3;
      // A course whose sideways swing fits on the screen: the angle to the
      // beach is chosen at random (25 to 60 degrees) and made steeper until
      // it fits.
      const margin = yw * 0.6;
      const fit = (inward) => {
        let angle = (25 + Math.random() * 35) * (Math.PI / 180);
        for (;;) {
          const pts = layCourse(yw * (0.8 + Math.random() * 0.6), yw * (1.4 + Math.random() * 0.6), angle, far, yw / 40);
          // On screen, sideways only ever towards the bow's side.
          const xs = pts.map((p) => p.x * size(p.z) ** 0.3);
          const steady = xs.every((x, i) => !i || x >= xs[i - 1] - 0.01);
          const ends = pts.map((p) => screenX(p.x, p.z, inward));
          if ((steady && Math.min(...ends) >= margin && Math.max(...ends) <= W - margin) || angle >= 1.25) return pts;
          angle += 0.1;
        }
      };
      const inPts = fit(true);
      const outPts = fit(false);
      const el = make('egg-yacht moving' + (dir < 0 ? ' left' : ''), { left: px(ax - yw / 2), top: px(ay - yh * 0.86), width: px(yw), height: px(yh) });
      const hull = document.createElement('b'), img = document.createElement('i');
      img.append(document.createElement('s'));
      // The 3D model, shown instead of the picture while the yacht lies at
      // an angle (the picture, with its ladder and details, side on).
      const model = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      model.setAttribute('viewBox', '0 0 160 60');
      model.setAttribute('class', 'yacht-model');
      hull.append(img, model);
      el.append(hull);
      fx.querySelector('.fx-glitter').after(pin(fx, el));
      const me = { el, img, dir, yw, yh, anchored: false, jumping: false };
      yacht = me;
      // Gone (the scene changed orientation): stop here.
      const off = () => yacht !== me;
      // Sails a course (points from the anchor outwards): from the far end
      // in (inward) or from the anchor out, by distance sailed after
      // ease(fraction of the time). Position, size, heading and the drawing
      // are set together on every frame.
      const sail = (pts, inward, ease, ms) => new Promise((resolve) => {
        const n = pts.length - 1, t0 = performance.now();
        const tick = (now) => {
          if (off() || !el.isConnected) return resolve();
          const t = Math.min(1, (now - t0) / ms), c = ease(t);
          const f = (inward ? 1 - c : c) * n, j = Math.min(n - 1, Math.floor(f)), u = f - j;
          const p = { x: pts[j].x + (pts[j + 1].x - pts[j].x) * u, z: pts[j].z + (pts[j + 1].z - pts[j].z) * u, h: pts[j].h + (pts[j + 1].h - pts[j].h) * u };
          const k = size(p.z), lift = (hy - ay) * (1 - k);
          el.style.transform = `translate(${pct(screenX(p.x, p.z, inward) - ax, yw)},${pct(lift, yh)}) scale(${k.toFixed(4)})`;
          el.style.opacity = Math.min(1, (1 - Math.min(1, p.z / far)) / 0.05).toFixed(3);
          // Bow towards the viewer on the way in, away from them on the way out.
          const deg = (p.h * 180) / Math.PI, yaw = inward ? deg : -deg;
          // Side on (heading under 1.5 degrees): the picture; else the model.
          const side = deg < 1.5;
          img.style.opacity = side ? '' : '0';
          model.style.opacity = side ? '0' : '1';
          if (!side) drawYacht(model, yaw, 16 * Math.sin(p.h), el.classList.contains('moving'));
          if (t < 1) requestAnimationFrame(tick);
          else resolve();
        };
        requestAnimationFrame(tick);
      });
      const inMs = 24000;
      setTimeout(() => el.classList.remove('moving'), inMs * 0.82);
      await sail(inPts, true, arrive, inMs);
      if (off()) return done();
      // Drops anchor at the bow: the chain runs into the water.
      // The chain hangs from the bow (in the picture's own frame, so it bobs
      // and turns with the hull).
      const chain = make('egg-chain', { left: '87%' });
      img.append(chain);
      await chain.animate([{ height: '0%' }, { height: '26%' }], { duration: 900, easing: 'cubic-bezier(.5,0,1,.6)', fill: 'forwards' }).finished;
      if (off()) return done();
      me.anchored = true;
      await wait(40000 + Math.random() * 25000);
      if (off()) return done();
      // Nobody is left in the water.
      while (me.jumping && !off()) await wait(1000);
      if (off()) return done();
      me.anchored = false;
      await chain.animate([{ height: '26%' }, { height: '0%' }], { duration: 1600, easing: 'ease-in-out', fill: 'forwards' }).finished;
      chain.remove();
      el.classList.add('moving');
      await sail(outPts, false, leave, 22000);
      el.remove();
      if (!off()) yacht = null;
      done();
    }

    // Someone comes out of the cabin, jumps off the stern, comes up, swims
    // back to the ladder, climbs aboard and goes back into the cabin.
    function jump(fx) {
      if (!yacht || !yacht.anchored || yacht.jumping) return;
      yacht.jumping = true;
      const { el, dir } = yacht, r = el.getBoundingClientRect(), s = scene(fx);
      const h = r.height * 0.42, w = h / 2;
      const ladder = dir > 0 ? r.left + r.width * 0.1 : r.right - r.width * 0.1;
      const deck = r.top + r.height * 0.633, water = r.top + r.height * 0.88, dx = -dir * r.width * 0.22;
      // Out of the cabin door, along the deck to the stern, and off.
      const door = dir > 0 ? r.left + r.width * 0.27 : r.right - r.width * 0.27;
      // The figure is drawn facing right; its inner picture is mirrored to
      // face the other way (the outer element carries the movement).
      const person = (cls, x, y, flip) => {
        const p = make('egg-person ' + cls, { left: px(x - w / 2), top: px(y), width: px(w), height: px(h) });
        p.append(document.createElement('i'));
        p.firstChild.style.scale = flip ? '-1 1' : '1 1';
        el.after(p);
        return p;
      };
      const jumper = person('walk', ladder, deck - h, door > ladder);
      const fall = water - deck - h * 0.35 + h;
      // Off the deck in one flight: a parabola under gravity (apex a little
      // above the deck), turning head first on the way down.
      const T = 0.95, apex = h * 0.55, drop = fall + h * 0.5;
      const sg = (Math.SQRT2 * (Math.sqrt(apex) + Math.sqrt(apex + drop))) / T, g = sg * sg, v0 = Math.sqrt(2 * g * apex);
      const flight = [];
      for (let i = 0; i <= 30; i++) {
        const q = i / 30, tt = q * T, yy = -v0 * tt + (g * tt * tt) / 2;
        flight.push({ offset: q, transform: `translate(${px(dx * q)},${px(yy)}) rotate(${(-dir * 185 * q ** 1.3).toFixed(1)}deg)`,
          opacity: q < 0.9 ? 1 : 1 - (q - 0.9) / 0.1 });
      }
      jumper.animate([{ transform: `translateX(${px(door - ladder)})`, opacity: 0 }, { offset: 0.15, opacity: 1 }, { transform: 'translateX(0)', opacity: 1 }],
        { duration: 1400, easing: 'cubic-bezier(.3,0,.9,.9)' }).finished.then(() => (jumper.className = 'egg egg-person dive', jumper.animate(flight
      , { duration: T * 1000, easing: 'linear', fill: 'forwards' }).finished)).then(async () => {
        jumper.remove();
        const sx = ladder + dx, d = Math.max(2.5, 4 * s.u);
        for (let i = 0; i < 10; i++) {
          const drop = make('egg-splash', { left: px(sx - d / 2), top: px(water - d / 2), width: px(d), height: px(d) });
          el.after(drop);
          const vx = (Math.random() - 0.5) * h * 1.6, vy = h * (0.5 + Math.random() * 0.9);
          drop.animate([
            { transform: 'translate(0,0)', easing: 'cubic-bezier(.2,.7,.4,1)' },
            { offset: 0.45, transform: `translate(${px(vx * 0.55)},${px(-vy)})`, easing: 'cubic-bezier(.6,0,1,.5)' },
            { transform: `translate(${px(vx)},${px(d)})`, opacity: 0.2 },
          ], { duration: 650 + Math.random() * 250 }).finished.then(() => drop.remove());
        }
        const ring = make('egg-ring', { left: px(sx - h * 0.5), top: px(water - h * 0.12), width: px(h), height: px(h * 0.24) });
        el.after(ring);
        ring.animate([{ transform: 'scale(.2)', opacity: 1 }, { transform: 'scale(1.8)', opacity: 0 }], { duration: 1100, easing: 'ease-out' })
          .finished.then(() => ring.remove());
        // The head comes up, bobs, then swims back to the ladder.
        const hd = Math.max(3, h * 0.22);
        const head = make('egg-head', { left: px(sx - hd / 2), top: px(water - hd * 0.7), width: px(hd), height: px(hd) });
        el.after(head);
        await head.animate([{ transform: 'translate(0,40%)', opacity: 0 }, { offset: 0.2, transform: 'translate(0,-10%)', opacity: 1 },
          { offset: 0.5, transform: 'translate(0,12%)' }, { offset: 0.8, transform: 'translate(0,-8%)' }, { transform: 'translate(0,0)', opacity: 1 }],
          { duration: 1800, delay: 700, fill: 'both', easing: 'ease-in-out' }).finished;
        const back = ladder - sx;
        await head.animate([{ transform: 'translate(0,0)' }, { offset: 0.25, transform: `translate(${px(back * 0.25)},-12%)` },
          { offset: 0.5, transform: `translate(${px(back * 0.5)},8%)` }, { offset: 0.75, transform: `translate(${px(back * 0.75)},-12%)` },
          { transform: `translate(${px(back)},0)` }], { duration: 2400, easing: 'linear', fill: 'forwards' }).finished;
        head.remove();
        // Up the ladder in one smooth climb until the feet are on deck.
        // Facing the hull while climbing, facing the door while walking.
        const climber = person('climb', ladder, water - h * 0.45, door < ladder);
        await climber.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${px(deck - h - (water - h * 0.45))})` }],
          { duration: 1900, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'forwards' }).finished;
        // Over the rail, along the deck and in through the cabin door.
        climber.className = 'egg egg-person walk';
        climber.firstChild.style.scale = door < ladder ? '-1 1' : '1 1';
        await climber.animate([{ transform: `translate(0,${px(deck - h - (water - h * 0.45))})`, opacity: 1 },
          { offset: 0.85, transform: `translate(${px(door - ladder)},${px(deck - h - (water - h * 0.45))})`, opacity: 1 },
          { transform: `translate(${px(door - ladder)},${px(deck - h - (water - h * 0.45))})`, opacity: 0 }],
          { duration: 1700, easing: 'ease-in-out', fill: 'forwards' }).finished;
        climber.remove();
        if (yacht) yacht.jumping = false;
      });
    }

    // Plane and yacht come on their own, at random intervals, only while the
    // neon scene is shown.
    const eligible = () => document.documentElement.dataset.theme === 'neon' && eggsOn('neon') && !still.matches && !document.hidden;
    const every = (fn, first, min, max) => {
      const run = () => {
        const fx = document.querySelector('.scene-fx');
        if (fx && eligible()) fn(fx, () => setTimeout(run, min + Math.random() * (max - min)));
        else setTimeout(run, 15000);
      };
      setTimeout(run, first);
    };
    every(flyPlane, 20000 + Math.random() * 25000, 70000, 150000);
    every(sailYacht, 35000 + Math.random() * 40000, 80000, 180000);
    // The scene changed orientation: a different picture, so positions are
    // carried over by meaning: across the width in proportion, in the sky
    // relative to the horizon, on the sea between horizon and shore. What
    // belongs to a palm's foot (coconut, a monkey running off) goes, as the
    // palms stand elsewhere now; the plane and the yacht stay.
    addEventListener('webcon-scene-orientation', () => {
      const fx = document.querySelector('.scene-fx');
      if (!fx) return;
      const s2 = scene(fx), s1 = lastScene || s2;
      lastScene = s2;
      const h1 = s1.y(s1.horizon), sh1 = s1.y(s1.shore), h2 = s2.y(s2.horizon), sh2 = s2.y(s2.shore);
      const mapY = (y) => (y <= h1 ? (y / h1) * h2 : h2 + ((y - h1) / (sh1 - h1)) * (sh2 - h2));
      const mapX = (x) => (x / s1.W) * s2.W, k = s2.u / s1.u;
      for (const el of [...pinned]) {
        pinned.delete(el);
        if (!el.isConnected) continue;
        if (el.matches('.egg-nut, .egg-monkey')) { el.remove(); continue; }
        const r = (n) => parseFloat(el.style[n]), w = r('width') * k, h = r('height') * k;
        const cx = mapX(r('left') + r('width') / 2), by = mapY(r('top') + r('height'));
        Object.assign(el.style, { left: px(cx - w / 2), top: px(by - h), width: px(w), height: px(h) });
        pin(fx, el);
      }
      if (plane) plane.remap = { mapX, mapY };
    });
    window.webconTheme.scene = {
      plane: () => flyPlane(document.querySelector('.scene-fx'), () => {}),
      yacht: () => sailYacht(document.querySelector('.scene-fx'), () => {}),
      drawYacht,
    };

    // Holding the mouse button (or a finger) on the open scene flies the
    // plane towards the pointer, with the plane's own limits (turn radius,
    // speed lost climbing and gained diving, the sea as the floor). If no
    // plane is in the air, holding calls one in.
    let hold = null, held = false, steerAt = null;
    document.addEventListener('pointerdown', (e) => {
      if (document.documentElement.dataset.theme !== 'neon' || !eggsOn('neon') || still.matches || e.button !== 0 || !onBackdrop(e.target)) return;
      const fx = document.querySelector('.scene-fx');
      if (!fx) return;
      held = false;
      steerAt = { x: e.clientX, y: e.clientY };
      hold = setTimeout(() => {
        held = true;
        if (!plane) flyPlane(fx, () => {}, steerAt.x);
        if (plane) plane.steer = steerAt;
      }, 260);
    });
    document.addEventListener('pointermove', (e) => {
      if (!steerAt) return;
      steerAt = { x: e.clientX, y: e.clientY };
      if (held && plane) { plane.steer = steerAt; e.preventDefault(); }
    }, { passive: false });
    const release = () => {
      clearTimeout(hold);
      if (plane) plane.steer = null;
      steerAt = null;
    };
    document.addEventListener('pointerup', release);
    document.addEventListener('pointercancel', () => { release(); held = false; });

    const tricks = { coconut, startle, monkey };
    document.addEventListener('click', (e) => {
      // The end of a held press (flying the plane) is no click.
      if (held) { held = false; return; }
      if (document.documentElement.dataset.theme !== 'neon' || !eggsOn('neon') || still.matches || e.button !== 0 || e.defaultPrevented) return;
      if (String(getSelection()).trim() || !onBackdrop(e.target)) return;
      const fx = document.querySelector('.scene-fx');
      if (!fx) return;
      const x = e.clientX, y = e.clientY;
      if (plane && !(plane.loop > 0) && (near(plane.el, x, y, 10) || near(plane.banner, x, y, 6))) { plane.loop = Math.PI * 2; return; }
      if (yacht && yacht.anchored && near(yacht.el, x, y, 4)) return jump(fx);
      const bird = [...fx.querySelectorAll('.fx-birds > i')].find((b) => near(b, x, y, 10));
      if (bird) return poop(fx, bird);
      const palms = [...fx.querySelectorAll('[class^="fx-palm-"]')].filter((p) => p.getClientRects().length).reverse();
      const palm = palms.find((p) => inCrown(p, x, y));
      if (!palm || performance.now() - (palm._egg || 0) < 900) return;
      palm._egg = performance.now();
      shake(palm);
      // By turns, never the same trick twice in a row on one palm, and one
      // monkey per palm at a time.
      const options = Object.keys(tricks).filter((n) => n !== palm._last && !(n === 'monkey' && palm.dataset.monkey));
      const pick = options[Math.floor(Math.random() * options.length)];
      palm._last = pick;
      setTimeout(() => tricks[pick](fx, palm), 180);
    });
  }

  // Matrix: the screen of an old green monitor. When a page loads (and when
  // the theme is chosen), the newest builds run by as a boot log, then the
  // headings in view are typed. The text stays in the page all the time (the
  // part not typed yet is only transparent), so nothing moves and screen
  // readers get it whole. With reduced motion none of this happens.
  function matrixScreen() {
    const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
    const active = () => root.dataset.theme === 'matrix';
    // The build list of the navigation (newest first), loaded once.
    let buildList = null;
    const navBuilds = () =>
      (buildList ||= fetch(new URL('../nav-builds.json', SCRIPT || location.href))
        .then((r) => (r.ok ? r.json() : []))
        .then((list) => (Array.isArray(list) ? list : []))
        .catch(() => []));

    let typing = [];
    // Types one heading within ms milliseconds.
    function type(heading, ms) {
      const parts = [];
      const walker = document.createTreeWalker(heading, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) if (n.data.trim()) parts.push(n);
      const total = parts.reduce((sum, n) => sum + n.data.length, 0);
      if (!total || total > 240) return;
      heading.classList.add('mx-typing');
      const caret = document.createElement('span');
      caret.className = 'mx-caret';
      caret.setAttribute('aria-hidden', 'true');
      // Each text node gets a span of its own around it first: in a flex
      // container (the pills of an entry) the typed part and the rest stay
      // one item, so nothing gets wider or wraps while typing.
      const segs = parts.map((node) => {
        const wrap = document.createElement('span');
        node.before(wrap);
        wrap.append(node);
        const rest = document.createElement('span');
        rest.className = 'mx-rest';
        wrap.append(rest);
        return { node, wrap, rest, full: node.data };
      });
      const show = (k) => {
        let left = k;
        for (const seg of segs) {
          const n = Math.max(0, Math.min(seg.full.length, left));
          seg.node.data = seg.full.slice(0, n);
          seg.rest.textContent = seg.full.slice(n);
          if (left >= 0 && left < seg.full.length) seg.rest.before(caret);
          left -= seg.full.length;
        }
      };
      const job = { stop: null };
      const finish = () => {
        cancelAnimationFrame(job.frame);
        caret.remove();
        for (const seg of segs) {
          seg.node.data = seg.full;
          seg.rest.remove();
          seg.wrap.replaceWith(seg.node);
        }
        heading.classList.remove('mx-typing');
        typing = typing.filter((j) => j !== job);
      };
      job.stop = finish;
      typing.push(job);
      show(0);
      const t0 = performance.now();
      const step = (now) => {
        const k = Math.floor((total * (now - t0)) / ms);
        if (k >= total) return finish();
        show(k);
        job.frame = requestAnimationFrame(step);
      };
      job.frame = requestAnimationFrame(step);
    }
    function typeHeadings(which = 'body > header h1, main.deco :is(h1, h2), .entry-panel :is(h1, h2)') {
      if (!active() || still()) return;
      const seen = new Set();
      for (const h of document.querySelectorAll(which)) {
        const r = h.getBoundingClientRect();
        if (seen.size >= 3 || !r.height || r.top > innerHeight || r.bottom < 0) continue;
        seen.add(h);
        type(h, Math.min(750, 160 + h.textContent.length * 18));
      }
    }

    // The boot log: the newest builds from the build list of the navigation.
    let booting = null;
    function boot(done) {
      const el = document.createElement('div');
      el.className = 'mx-boot';
      el.setAttribute('aria-hidden', 'true');
      document.body.append(el);
      root.classList.remove('mx-booting');
      try {
        sessionStorage.setItem(BOOT_KEY, '1');
      } catch (e) {}
      const site = document.querySelector('meta[property="og:site_name"]');
      const name = site ? site.content : 'Changelog Explorer';
      const dots = (label, value) => label + ' ' + '.'.repeat(Math.max(3, 24 - label.length)) + ' ' + value;
      const plural = (n, one, many) => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
      const data = navBuilds();
      const timeout = new Promise((resolve) => setTimeout(() => resolve([]), 700));
      const queue = [[name, 'b'], [''], [dots('phosphor', 'warm')], [dots('tube', 'ok')]];
      let timer = 0, ended = false;
      const line = (text, bold) => {
        const row = document.createElement(bold ? 'b' : 'span');
        row.textContent = text + '\n';
        el.append(row);
        // Keep the newest lines in view.
        while (el.scrollHeight > el.clientHeight && el.childElementCount > 1) el.firstChild.remove();
      };
      const end = () => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) removeEventListener(type, end, true);
        el.classList.add('done');
        setTimeout(() => {
          el.remove();
          booting = null;
          done();
        }, 260);
      };
      for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart']) addEventListener(type, end, { capture: true, passive: true });
      let builds = null;
      Promise.race([data, timeout]).then((list) => {
        builds = Array.isArray(list) ? list : [];
      });
      const run = () => {
        if (ended) return;
        if (queue.length) {
          const [text, bold] = queue.shift();
          line(text, bold);
          timer = setTimeout(run, queue.length && queue[0][2] ? 34 : 85);
          return;
        }
        if (builds === null) return (timer = setTimeout(run, 40));
        if (builds) {
          const list = builds;
          builds = false;
          if (list.length) {
            const entries = list.reduce((sum, b) => sum + (b.n || 0), 0);
            queue.push([dots('changelog index', plural(entries, 'entry', 'entries'))], [dots('builds', list.length.toLocaleString('en-US'))], ['']);
            const wide = innerWidth >= 560, shown = list.slice(0, 14);
            for (const b of shown) {
              const n = b.n || 0;
              queue.push(['  ' + String(b.b).padEnd(14) + (wide ? String(b.d || '').padEnd(12) : '') + plural(n, 'entry', 'entries').padStart(12) + '   [ OK ]', '', 1]);
            }
            if (list.length > shown.length) queue.push(['  \u2026 ' + plural(list.length - shown.length, 'more build', 'more builds'), '', 1]);
          }
          queue.push([''], ['ready.']);
          return run();
        }
        timer = setTimeout(end, 380);
      };
      run();
      return { end };
    }

    function start(withBoot) {
      typing.forEach((j) => j.stop());
      if (booting) booting.end();
      if (!active() || still()) return root.classList.remove('mx-booting');
      if (withBoot && bootLog()) booting = boot(typeHeadings);
      else typeHeadings();
    }
    start(root.classList.contains('mx-booting'));
    // Another entry in this page (webcon-turn.js): its headings are typed too
    // (not on a turning page), the page title stays as it is.
    addEventListener('webcon-page-leave', () => typing.forEach((j) => j.stop()));
    addEventListener('webcon-page', (e) => e.detail.turn || typeHeadings('.entry-panel :is(h1, h2)'));
    matrixEggs({ still, active, navBuilds, typeHeadings });
    // Chosen in the theme menu: boot as well.
    let last = root.dataset.theme;
    new MutationObserver(() => {
      const now = root.dataset.theme;
      if (now === last) return;
      last = now;
      if (now === 'matrix') start(true);
      else start(false);
    }).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  }

  // Matrix easter eggs. Nothing hints at them, and with reduced motion they
  // stay off.
  // - Typing "help" anywhere on the page (outside form fields) opens a small
  //   console; in the Matrix break it fills the open screen. Its commands
  //   answer from the build list of the site (whoami, ls builds, cat, open,
  //   stats, date, uptime, clear, exit, shutdown, and a few unlisted ones).
  // - A click on the blinking cursor after the page title: a short glitch,
  //   the screen inverted once.
  // - shutdown: the picture collapses to a line, then to a point of light
  //   that fades; a click or key switches the screen back on.
  function matrixEggs({ still, active, navBuilds, typeHeadings }) {
    const on = () => active() && eggsOn('matrix') && !still();
    const base = new URL('../', SCRIPT || location.href);
    const plural = (n, one, many) => n.toLocaleString('en-US') + ' ' + (n === 1 ? one : many);
    const editable = (el) => el && el.closest && el.closest('input, textarea, select, [contenteditable]');

    // The console.
    const box = document.createElement('div');
    box.className = 'mx-console';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Console');
    box.hidden = true;
    const out = document.createElement('div');
    out.className = 'mx-out';
    out.setAttribute('aria-live', 'polite');
    const form = document.createElement('form');
    form.className = 'mx-line';
    const ps = document.createElement('span');
    ps.textContent = 'guest@changelog:~$';
    ps.setAttribute('aria-hidden', 'true');
    const input = document.createElement('input');
    Object.assign(input, { type: 'text', autocomplete: 'off', spellcheck: false });
    input.setAttribute('autocapitalize', 'off');
    input.setAttribute('autocorrect', 'off');
    input.setAttribute('aria-label', 'Command');
    input.setAttribute('enterkeyhint', 'send');
    form.append(ps, input);
    box.append(out, form);
    document.body.append(box);
    let mode = null, greeted = false;
    const history = [];
    let back = 0;

    const print = (...parts) => {
      const line = document.createElement('div');
      for (const part of parts) line.append(typeof part === 'string' ? document.createTextNode(part) : part);
      out.append(line);
      out.scrollTop = out.scrollHeight;
    };
    const link = (text, href) => {
      const a = document.createElement('a');
      a.href = href;
      a.textContent = text;
      return a;
    };
    // The part of the window that is visible: an on-screen keyboard covers
    // the rest, and the page does not scroll while the console is open, so
    // the console must fit into it with its input line.
    const visible = () => {
      const vv = window.visualViewport;
      return vv ? { top: vv.offsetTop, bottom: vv.offsetTop + vv.height } : { top: 0, bottom: innerHeight };
    };
    const docked = () => {
      // The Matrix break: the screen below the rolled-up panel, above the bar.
      const panel = document.querySelector('main.deco.playground');
      if (!panel) return;
      const r = panel.getBoundingClientRect(), strip = panel.querySelector('.playground-frame');
      const lift = parseFloat(getComputedStyle(root).getPropertyValue('--scene-lift')) || 0;
      const v = visible();
      const top = Math.max((strip ? strip.getBoundingClientRect().bottom : r.top + 60) + 16, v.top + 8);
      const bottom = Math.min(innerHeight - lift - 16, v.bottom - 8);
      Object.assign(box.style, { left: r.left + 'px', width: r.width + 'px', top: top + 'px', bottom: 'auto',
        height: Math.max(96, bottom - top) + 'px' });
    };
    const floating = () => {
      // Above the bottom bar, or above the keyboard while it is open.
      const v = visible(), gap = innerHeight - v.bottom;
      if (gap > 40) Object.assign(box.style, { bottom: gap + 8 + 'px', height: Math.max(96, Math.min(420, v.bottom - v.top - 16)) + 'px' });
      else Object.assign(box.style, { bottom: '', height: '' });
    };
    const place = () => (mode === 'docked' ? docked() : mode === 'float' ? floating() : null);
    if (window.visualViewport) {
      visualViewport.addEventListener('resize', place);
      visualViewport.addEventListener('scroll', place);
    }
    function open(how) {
      mode = how;
      box.classList.toggle('docked', how === 'docked');
      box.style.cssText = '';
      box.hidden = false;
      place();
      input.value = '';
      if (!greeted) {
        greeted = true;
        const site = document.querySelector('meta[property="og:site_name"]');
        print((site ? site.content : 'Changelog Explorer') + ' console');
        print('');
      }
      input.focus({ preventScroll: true });
    }
    function close() {
      if (!mode) return;
      mode = null;
      box.hidden = true;
      input.blur();
    }
    addEventListener('resize', place);

    // A build by its number or the start of it (unique).
    const find = (list, arg) => {
      const exact = list.find((b) => b.b === arg);
      if (exact) return exact;
      const some = list.filter((b) => b.b.startsWith(arg));
      return some.length === 1 ? some[0] : null;
    };
    const years = (list) => [...new Set(list.map((b) => b.y))];
    const day = (d) => { const [dd, mm, yy] = String(d || '').split('.').map(Number); return yy ? new Date(yy, mm - 1, dd) : null; };
    const COMMANDS = {
      help() {
        print('commands:');
        for (const [c, t] of [['whoami', 'who is at this terminal'], ['ls builds [year]', 'list the builds'], ['cat <build>', 'details of a build'],
          ['open <build>', 'go to a build'], ['stats', 'builds and entries per year'], ['date', 'date and the newest build'],
          ['uptime', 'how long the changelog runs'], ['clear', 'clear the screen'], ['shutdown', 'switch the screen off'], ['exit', 'close the console']])
          print('  ' + c.padEnd(18) + t);
      },
      async whoami() {
        const h = document.querySelector('body > header h1');
        print('guest');
        print('terminal: matrix, reading: ' + (h ? h.textContent.trim() : document.title));
      },
      async ls(args) {
        if (args[0] !== 'builds') return print(args.length ? `ls: cannot access '${args[0]}': No such file or directory` : 'builds');
        const list = await navBuilds();
        const only = args[1];
        if (only && !list.some((b) => b.y === only)) return print(`ls: no builds in '${only}'`);
        for (const y of years(list)) {
          if (only && y !== only) continue;
          const of = list.filter((b) => b.y === y);
          print(y + '  ' + plural(of.length, 'build', 'builds'));
          print('  ' + of.map((b) => b.b).join('  '));
        }
      },
      async cat(args) {
        if (!args[0]) return print('usage: cat <build>');
        const b = find(await navBuilds(), args[0]);
        if (!b) return print(`cat: ${args[0]}: No such build`);
        print('build     ', b.b);
        print('year      ', String(b.y));
        print('released  ', b.d || 'unknown');
        print('entries   ', plural(b.n || 0, 'entry', 'entries'));
        print('overview  ', link(b.b + '/', new URL(b.b + '/', base).href));
        if (b.f) print('first     ', link(b.f, new URL(b.f, base).href));
      },
      async open(args) {
        if (!args[0]) return print('usage: open <build>');
        const b = find(await navBuilds(), args[0]);
        if (!b) return print(`open: ${args[0]}: No such build`);
        print('opening ' + b.b + ' ...');
        location.href = new URL(b.b + '/', base).href;
      },
      async stats() {
        const list = await navBuilds();
        for (const y of years(list)) {
          const of = list.filter((b) => b.y === y), n = of.reduce((sum, b) => sum + (b.n || 0), 0);
          print(y + '  ' + plural(of.length, 'build', 'builds').padStart(10) + '  ' + plural(n, 'entry', 'entries').padStart(14));
        }
        const all = list.reduce((sum, b) => sum + (b.n || 0), 0);
        print('total ' + plural(list.length, 'build', 'builds').padStart(10) + '  ' + plural(all, 'entry', 'entries').padStart(14));
      },
      async date() {
        print(new Date().toLocaleString('en-GB', { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }));
        const list = await navBuilds();
        if (list[0]) print('newest build ' + list[0].b + ', released ' + (list[0].d || 'unknown'));
      },
      async uptime() {
        const list = await navBuilds();
        // Since the earliest release date (the build list is sorted by number).
        const dated = list.filter((b) => day(b.d)).sort((x, y) => day(x.d) - day(y.d));
        const first = dated[0], since = first && day(first.d);
        if (!since) return print('up, no builds yet');
        const days = Math.floor((Date.now() - since) / 86400000);
        const all = list.reduce((sum, b) => sum + (b.n || 0), 0);
        print(`up ${plural(days, 'day', 'days')} since ${first.b} (${first.d}), ${plural(list.length, 'build', 'builds')}, ${plural(all, 'entry', 'entries')}`);
      },
      clear() {
        out.replaceChildren();
      },
      exit() {
        if (mode === 'docked' && window.webconTheme.playground) window.webconTheme.playground.toggle();
        else close();
      },
      shutdown() {
        COMMANDS.exit();
        powerOff();
      },
      sudo(args) {
        if (args.join(' ') === 'make coffee') {
          for (const row of ['    ( (', '     ) )', '  ........', '  |      |]', '  \\      /', "   `----'"]) print(row);
          print('coffee ready.');
        } else print('guest is not in the sudoers file. This incident will be reported.');
      },
      echo(args) {
        print(args.join(' '));
      },
    };
    COMMANDS.poweroff = COMMANDS.shutdown;
    COMMANDS.logout = COMMANDS.exit;
    const LISTED = ['help', 'whoami', 'ls', 'cat', 'open', 'stats', 'date', 'uptime', 'clear', 'shutdown', 'exit'];

    async function run(line) {
      print(ps.textContent + ' ' + line);
      const [cmd, ...args] = line.trim().split(/\s+/);
      if (!cmd) return;
      history.push(line);
      back = history.length;
      const fn = Object.prototype.hasOwnProperty.call(COMMANDS, cmd.toLowerCase()) && COMMANDS[cmd.toLowerCase()];
      if (!fn) return print(cmd + ': command not found');
      await fn(args);
    }
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const line = input.value;
      input.value = '';
      run(line);
    });
    input.addEventListener('keydown', async (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        COMMANDS.exit();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        back = Math.max(0, Math.min(history.length, back + (e.key === 'ArrowUp' ? -1 : 1)));
        input.value = history[back] || '';
      } else if (e.key === 'Tab') {
        // Completes a command, or the build after cat / open.
        e.preventDefault();
        const words = input.value.split(' ');
        const last = words[words.length - 1];
        const pool = words.length === 1 ? LISTED : ['cat', 'open'].includes(words[0]) ? (await navBuilds()).map((b) => b.b) : [];
        const hits = pool.filter((w) => w.startsWith(last));
        if (hits.length === 1) words[words.length - 1] = hits[0] + (words.length === 1 ? ' ' : '');
        else if (hits.length > 1) {
          let common = hits[0];
          for (const h of hits) while (!h.startsWith(common)) common = common.slice(0, -1);
          words[words.length - 1] = common;
          if (common === last) print(hits.join('  '));
        }
        input.value = words.join(' ');
      }
    });
    // A click elsewhere closes the floating console.
    document.addEventListener('pointerdown', (e) => {
      if (mode === 'float' && !box.contains(e.target)) close();
    });

    // "help" typed anywhere opens the console with the command list.
    let typed = '';
    document.addEventListener('keydown', (e) => {
      if (!on() || e.ctrlKey || e.metaKey || e.altKey || editable(e.target) || e.key.length !== 1) return;
      typed = (typed + e.key.toLowerCase()).slice(-4);
      if (typed !== 'help') return;
      typed = '';
      // The last letter must not land in the console's field.
      e.preventDefault();
      if (!mode) open('float');
      setTimeout(() => run('help'));
    });

    // The Matrix break opens the console on the free screen.
    new MutationObserver(() => {
      const view = root.classList.contains('scene-view');
      if (view && on() && mode !== 'docked') requestAnimationFrame(() => requestAnimationFrame(() => open('docked')));
      else if (!view && mode === 'docked') close();
      if (!active() && mode) close();
    }).observe(root, { attributes: true, attributeFilter: ['class', 'data-theme'] });
    // The rolled-up panel settles after its animation: place the console again.
    document.addEventListener('animationend', () => mode === 'docked' && docked(), true);
    setInterval(() => mode === 'docked' && docked(), 600);

    // A click on the cursor after the page title: a short glitch.
    document.addEventListener('click', (e) => {
      if (!on()) return;
      const h = e.target.closest && e.target.closest('body > header h1');
      if (!h || e.target.closest('a')) return;
      const range = document.createRange();
      range.selectNodeContents(h);
      const rects = range.getClientRects(), last = rects[rects.length - 1];
      if (!last || e.clientX < last.right || e.clientY < last.top - 4 || e.clientY > last.bottom + 4) return;
      glitch();
    });
    let glitching = false;
    function glitch() {
      if (glitching) return;
      glitching = true;
      root.classList.add('mx-glitch');
      setTimeout(() => {
        root.classList.remove('mx-glitch');
        root.classList.add('mx-jitter');
      }, 90);
      setTimeout(() => {
        root.classList.remove('mx-jitter');
        glitching = false;
      }, 380);
    }

    // shutdown: the picture collapses into a point of light.
    function powerOff() {
      if (document.querySelector('.mx-off')) return;
      const off = document.createElement('div');
      off.className = 'mx-off';
      off.setAttribute('aria-hidden', 'true');
      const beam = document.createElement('i');
      off.append(beam);
      document.body.append(off);
      off.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 120, fill: 'forwards' });
      beam.animate([
        { transform: 'scale(1, 1)', opacity: 0.85 },
        { offset: 0.4, transform: 'scale(1, 0.004)', opacity: 1 },
        { offset: 0.7, transform: 'scale(0.006, 0.004)', opacity: 1 },
        { transform: 'scale(0.006, 0.004)', opacity: 0 },
      ], { duration: 1600, easing: 'cubic-bezier(.5,0,.6,1)', fill: 'forwards' });
      let ready = false;
      setTimeout(() => (ready = true), 700);
      const wake = (e) => {
        if (!ready) return;
        if (e) e.preventDefault();
        removeEventListener('pointerdown', wake, true);
        removeEventListener('keydown', wake, true);
        beam.getAnimations().forEach((a) => a.cancel());
        beam.animate([
          { transform: 'scale(0.006, 0.004)', opacity: 1 },
          { offset: 0.35, transform: 'scale(1, 0.004)', opacity: 1 },
          { transform: 'scale(1, 1)', opacity: 0 },
        ], { duration: 520, easing: 'ease-out', fill: 'forwards' });
        off.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, delay: 260, fill: 'forwards' }).finished.then(() => {
          off.remove();
          typeHeadings();
        });
      };
      addEventListener('pointerdown', wake, true);
      addEventListener('keydown', wake, true);
    }
    window.webconTheme.matrix = { run: (line) => (mode || open('float'), run(line)), glitch, powerOff };
  }


  function whatsNew() {
    const tools = document.querySelector('body > header .header-tools');
    if (!NEWS || !SCRIPT || !tools) return;
    let seen = null;
    try {
      seen = JSON.parse(localStorage.getItem(NEWS_KEY));
    } catch (e) {}
    const store = () => {
      try {
        localStorage.setItem(NEWS_KEY, JSON.stringify(NEWS));
      } catch (e) {}
    };
    const here = document.body.dataset.page === 'whats-new';
    if (here && seen && seen.date) {
      // On the page: what is newer than the last visit gets a "New" label.
      document.querySelectorAll('.news-item[data-date]').forEach((item) => {
        item.classList.toggle('is-new', item.dataset.date > seen.date);
      });
    }
    if (here || !seen) store();
    const unseen = !here && !!seen && seen.id !== NEWS.id && NEWS.date >= String(seen.date || '');
    root.classList.toggle('news-unseen', unseen);
    const box = document.createElement('div');
    box.className = 'webcon-news';
    const link = document.createElement('a');
    link.href = new URL('../whats-new/', SCRIPT).href;
    link.title = "What's new";
    link.setAttribute('aria-label', unseen ? "What's new, with news since your last visit" : "What's new");
    if (here) link.setAttribute('aria-current', 'page');
    link.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/>' +
      '<path d="M18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/></svg><span class="news-dot" aria-hidden="true"></span>';
    box.append(link);
    tools.insertBefore(box, tools.firstChild);
  }

  // Phones: one menu button in the header instead of its row of buttons
  // (notifications, RSS, theme), so no title wraps because of them. The
  // button opens a panel from the right edge, below the header, with every
  // control in it, open as a list. The controls are moved, not copied, so
  // they keep working; above 640px they go back into the header.
  function sidePanel() {
    const tools = document.querySelector('body > header .header-tools');
    if (!tools) return;
    const phone = matchMedia('(max-width: 640px)');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'menu-toggle';
    toggle.setAttribute('aria-label', 'Menu');
    toggle.setAttribute('title', 'Menu');
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'webcon-side');
    toggle.innerHTML =
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="bar1" d="M4 7h16"/><path class="bar2" d="M4 12h16"/><path class="bar3" d="M4 17h16"/></svg>';
    tools.append(toggle);
    const scrim = document.createElement('div');
    scrim.className = 'side-scrim';
    scrim.hidden = true;
    const panel = document.createElement('aside');
    panel.id = 'webcon-side';
    panel.className = 'side-panel';
    panel.setAttribute('aria-label', 'Menu');
    panel.hidden = true;
    document.body.append(scrim, panel);

    // Sections in the order of the panel; each control returns to its place.
    const parts = [
      ['.webcon-news', () => 'This site'],
      ['.webcon-push', () => 'Release notifications'],
      ['[data-theme-slot]', () => 'Colour theme'],
      ['.webcon-rss', (el) => (el.querySelector('.webcon-rss-menu') ? 'RSS feeds' : 'RSS feed')],
    ];
    const moved = [];
    const place = (inPanel) => {
      if (inPanel && !moved.length) {
        for (const [selector, heading] of parts) {
          const el = tools.querySelector(':scope > ' + selector);
          if (!el) continue;
          const mark = document.createComment('side-panel');
          el.before(mark);
          const section = document.createElement('section');
          section.className = 'side-section';
          const title = document.createElement('h2');
          title.textContent = heading(el);
          // A single feed link: its description as the link text.
          const link = el.querySelector(':scope > a');
          if (link) {
            const label = document.createElement('span');
            label.className = 'side-label';
            label.textContent = link.title || link.getAttribute('aria-label') || 'RSS';
            link.append(label);
          }
          section.append(title, el);
          panel.append(section);
          moved.push([mark, el]);
        }
      } else if (!inPanel && moved.length) {
        for (const [mark, el] of moved.splice(0)) {
          el.querySelectorAll('.side-label').forEach((label) => label.remove());
          mark.replaceWith(el);
        }
        panel.replaceChildren();
      }
    };

    let open = false;
    let timer = 0;
    const show = (on, { swiped = false } = {}) => {
      if (on === open) return;
      open = on;
      clearTimeout(timer);
      toggle.setAttribute('aria-expanded', String(on));
      if (on) {
        // The controls show the current state (theme choice, subscription).
        panel.querySelectorAll('.theme-switcher, .webcon-push').forEach((el) => el.dispatchEvent(new Event('webcon-sync')));
        panel.hidden = scrim.hidden = false;
        panel.style.transform = '';
        // One frame in place first, so the slide-in is animated.
        requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('side-open')));
        return;
      }
      root.classList.remove('side-open');
      const done = () => {
        if (open) return;
        panel.hidden = scrim.hidden = true;
        panel.style.transform = panel.style.transition = '';
      };
      if (swiped || still.matches) done();
      else timer = setTimeout(done, 300);
    };
    toggle.addEventListener('click', () => show(!open));
    scrim.addEventListener('click', () => show(false));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && open && !panel.querySelector('[aria-expanded="true"]')) {
        show(false);
        toggle.focus();
      }
    });
    // A chosen theme shows on the page, and a break (scene themes) shows the
    // whole scene: the panel steps aside.
    panel.addEventListener('click', (e) => {
      if (e.target.closest('.theme-menu [data-theme], .theme-break, a[href]')) show(false);
    });
    const layout = () => {
      if (!phone.matches) show(false, { swiped: true });
      place(phone.matches);
    };
    layout();
    phone.addEventListener('change', layout);

    // Pulled to the right, the panel follows the finger, like the bottom
    // sheets; far or fast enough, it closes. Vertical drags scroll the list.
    let start = null;
    let dx = 0;
    let glide = 0;
    const move = (x) => (panel.style.transform = x ? `translateX(${x}px)` : '');
    panel.addEventListener(
      'touchstart',
      (e) => {
        start = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY, t: e.timeStamp } : null;
        dx = 0;
      },
      { passive: true },
    );
    panel.addEventListener(
      'touchmove',
      (e) => {
        if (!start) return;
        const x = e.touches[0].clientX - start.x;
        const y = e.touches[0].clientY - start.y;
        if (!dx && Math.abs(y) > Math.abs(x)) {
          start = null;
          return;
        }
        dx = Math.max(0, x);
        if (dx < 4) return;
        e.preventDefault();
        cancelAnimationFrame(glide);
        panel.style.transition = 'none';
        move(dx);
      },
      { passive: false },
    );
    const end = (e) => {
      if (!start) return;
      const fast = dx > 30 && dx / Math.max(1, e.timeStamp - start.t) > 0.5;
      start = null;
      if (!dx) return;
      const from = dx;
      const to = dx > panel.offsetWidth * 0.35 || fast ? panel.offsetWidth : 0;
      if (still.matches) {
        move(0);
        panel.style.transition = '';
        if (to) show(false, { swiped: true });
        return;
      }
      const ease = to ? (x) => x * x * x : (x) => 1 - Math.pow(1 - x, 3);
      const t0 = performance.now();
      const tick = (now) => {
        const k = Math.min(1, (now - t0) / (to ? 200 : 220));
        move(from + (to - from) * ease(k));
        if (k < 1) glide = requestAnimationFrame(tick);
        else if (to) show(false, { swiped: true });
        else panel.style.transition = '';
      };
      glide = requestAnimationFrame(tick);
    };
    panel.addEventListener('touchend', end);
    panel.addEventListener('touchcancel', end);
  }

  // The tab icon of a theme ("favicon" in config/themes.json); the site's own
  // icons (webcon_render.py, icon_links) come back with every other theme.
  function tabIcon() {
    const links = [...document.querySelectorAll('link[rel="icon"]')].map((el) => ({ el, href: el.href, type: el.type }));
    const update = () => {
      const file = settings(root.dataset.theme).favicon;
      const own = file && SCRIPT && new URL(file + new URL(SCRIPT).search, SCRIPT).href;
      for (const { el, href, type } of links) {
        const next = own || href;
        if (el.href === next) continue;
        el.type = own ? 'image/svg+xml' : type;
        el.href = next;
      }
    };
    new MutationObserver(update).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
    update();
  }

  document.addEventListener('DOMContentLoaded', () => {
    tabIcon();
    backToTop();
    swipeToClose();
    guardOutsideTaps();
    cleanStart();
    listBackButton();
    document.querySelectorAll('[data-theme-slot]').forEach(build);
    whatsNew();
    sidePanel();
    trackFooter();
    trackHeader();
    fitLines();
    addSceneEffects();
    addSurfScene();
    surfSession();
    surfEggs();
    sceneEggs();
    sceneView();
    lockScrollUnderPanels();
    matrixScreen();
  });

  // The free room for menus, panels and tooltips: below the fixed page header
  // (the topmost layer at the top edge, see the layer rule in
  // webcon-theme.css), above the bottom bar and a phone's keyboard, inside
  // the window. Everything that pops up places itself in it (place) and
  // scrolls inside it when it is too tall, so it is never cut off.
  function room(margin = 8) {
    const vv = window.visualViewport;
    let top = vv ? vv.offsetTop : 0,
      bottom = vv ? vv.offsetTop + vv.height : innerHeight;
    const header = root.classList.contains('header-fixed') && document.querySelector('body > header');
    if (header) top = Math.max(top, header.getBoundingClientRect().bottom);
    const bar = document.querySelector('nav.pager, .webcon-nav');
    if (bar && bar.getClientRects().length) bottom = Math.min(bottom, bar.getBoundingClientRect().top);
    return { top: top + margin, bottom: bottom - margin, left: margin, right: innerWidth - margin };
  }
  // A popup (position: fixed) next to its anchor: below it, or above when
  // there is more room there; inside the room, scrolling when too tall.
  // align: 'end' (right edges together), 'start' or 'center'. Returns
  // whether it opened upwards.
  function place(box, anchor, { gap = 6, align = 'end', min = 120 } = {}) {
    const r = anchor.getBoundingClientRect(),
      free = room();
    box.style.maxHeight = '';
    const w = box.offsetWidth,
      h = box.offsetHeight;
    const below = free.bottom - r.bottom - gap,
      above = r.top - gap - free.top;
    const up = h > below && above > below;
    const x = align === 'start' ? r.left : align === 'center' ? r.left + r.width / 2 - w / 2 : r.right - w;
    box.style.left = Math.max(free.left, Math.min(x, free.right - w)) + 'px';
    const max = Math.max(min, up ? above : below);
    box.style.maxHeight = max + 'px';
    const shown = Math.min(h, max);
    box.style.top = (up ? Math.max(free.top, r.top - gap - shown) : Math.min(r.bottom + gap, free.bottom - shown)) + 'px';
    box.classList.toggle('up', up);
    return up;
  }
  window.webconRoom = room;
  window.webconPlace = place;

  // Exposed for tests.
  window.webconTheme = { firstAdvent, easter, seasonal, themes: () => available().map((t) => t.id), breaks: BREAKS };
})();
