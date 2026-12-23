// Paging between entry pages without loading a page (window.webconPage).
//
// A link from one entry to another (arrows, keys, swipe, outline, build
// panel, "Also in") fetches the page behind it and puts its content into the
// open one: the text, the bottom bar, the title in the header and what
// describes the page in <head>. Everything else stays, above all the scene of
// a theme, which simply goes on. Addresses, Back and Forward work as with
// real pages, and whenever something is unusual (no connection, a page that
// is not an entry, a newer version of the site) the browser loads the page as
// before.
//
// The scripts of an entry page run again for each entry. They bind listeners
// outside their own elements (document, window) with { signal:
// webconPage.signal }, which ends them when the entry is left. Before that
// the window gets "webcon-page-leave", after the change "webcon-page"
// (webcon-theme.js wires up what it needs of the new elements).
//
// Reading a list (?read=1) turns the page like a sheet of paper round its left
// edge, a jump over several entries three sheets in quick succession; not with
// reduced motion. The next step cuts a turn short, so quick paging riffles and
// the last step is always seen in full.
(() => {
  'use strict';
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const KEEP = 24; // pages kept in memory
  const FRESH = 10 * 60 * 1000; // for this long
  const SLOW = 12000; // then the browser loads the page itself
  const FLIP = 360; // one sheet
  const SHEETS = 3; // for a jump, each starting a little after the one before
  const GAP = 120;
  const GROW = 260; // the height alone, where no page turns
  const SCROLL_KEY = 'webconScroll';

  let page = new AbortController();
  // The entry on screen; the address may already be another one (Back).
  let shown = location.pathname;
  let pending = null;

  // ------------------------------------------------------------------------
  // Which links, and the pages behind them
  // ------------------------------------------------------------------------

  // Entry pages of this site: <root><build>/entries/<key>/content.html. The
  // preview is a site of its own below the live one, so it does not match.
  const root = new URL('../../../', location.href).pathname;
  const isEntry = (url) =>
    url.origin === location.origin &&
    url.pathname.startsWith(root) &&
    /^[^/]+\/entries\/[^/]+\/(content\.html)?$/.test(url.pathname.slice(root.length));

  const pages = new Map();
  function load(path, priority) {
    const known = pages.get(path);
    if (known && Date.now() - known.at < FRESH) return known.text;
    const text = fetch(path, { priority, signal: AbortSignal.timeout?.(SLOW) }).then((response) => {
      if (!response.ok) throw new Error('HTTP ' + response.status);
      return response.text();
    });
    pages.delete(path);
    pages.set(path, { at: Date.now(), text });
    text.catch(() => pages.get(path)?.text === text && pages.delete(path));
    for (const old of pages.keys()) {
      if (pages.size <= KEEP) break;
      pages.delete(old);
    }
    return text;
  }
  const prefetch = (href) => load(new URL(href, location.href).pathname, 'low').then(() => {});

  // The version of scripts and styles (?v=): a page of a newer one needs them.
  const version = (doc) =>
    doc.querySelector('script[src*="assets/webcon-turn.js"]')?.getAttribute('src').split('?')[1];

  // ------------------------------------------------------------------------
  // Scroll positions, for Back and Forward
  // ------------------------------------------------------------------------

  // Each entry in the history has a number (history.state.webconAt).
  const positions = () => {
    try {
      return JSON.parse(sessionStorage.getItem(SCROLL_KEY)) || {};
    } catch (e) {
      return {};
    }
  };
  let at = history.state?.webconAt;
  function keepScroll() {
    if (!at) return;
    const all = Object.entries({ ...positions(), [at]: Math.round(scrollY) })
      .sort(([a], [b]) => b - a)
      .slice(0, 100);
    try {
      sessionStorage.setItem(SCROLL_KEY, JSON.stringify(Object.fromEntries(all)));
    } catch (e) {}
  }
  const scrollBack = () => scrollTo({ top: positions()[at] || 0, behavior: 'instant' });
  addEventListener('pagehide', keepScroll);

  // ------------------------------------------------------------------------
  // Going to an entry
  // ------------------------------------------------------------------------

  // Follows a link: without loading when it leads to an entry.
  function go(href) {
    const url = new URL(href, location.href);
    if (!document.body.classList.contains('entry') || !isEntry(url) || url.hash) {
      location.href = url.href;
      return;
    }
    if (pending?.href !== url.href) open(url, false);
    // › pressed again while its page is still on the way: a step more then.
    else if (steps().some((el) => el.href === url.href)) pending.more++;
  }

  // The arrows ‹ and › (the outer ones change their meaning on the way).
  const row = (nav) =>
    [...nav.querySelectorAll('.nav-pager > *')].filter((el) => el.style.display !== 'none');
  const steps = () => [1, 3].map((i) => row(document.querySelector('.webcon-nav'))[i] || {});

  async function open(url, back, more = 0) {
    const mine = (pending = { href: url.href, more });
    const step = steps().findIndex((el) => el.href === url.href);
    // Usually the page is there at once; otherwise the pointer says so.
    const slow = setTimeout(() => document.documentElement.classList.add('page-loading'), 200);
    const leave = () => (back ? location.reload() : (location.href = url.href));
    try {
      const doc = new DOMParser().parseFromString(await load(url.pathname, 'high'), 'text/html');
      if (pending !== mine) return;
      const whole = [
        'nav.webcon-nav',
        'main.entry-panel',
        '#entry-data',
        '#webcon-lightbox',
        'body > header h1',
      ].every((s) => doc.querySelector(s));
      if (!whole || version(doc) !== version(document)) return leave();
      // The address first, relative links in the new content follow it.
      const turn = turnOf(url, back);
      show(doc, url, back, turn);
      const next = mine.more && steps()[step]?.href;
      if (next) open(new URL(next), false, mine.more - 1);
    } catch (error) {
      if (pending !== mine) return;
      console.warn('Loading the page instead:', error);
      leave();
    } finally {
      clearTimeout(slow);
      if (pending === mine) {
        pending = null;
        document.documentElement.classList.remove('page-loading');
      }
    }
  }

  // How many entries on (or back, negative) in the list being read; 0: the
  // page does not turn.
  function turnOf(url, back) {
    if (back || reduced() || document.hidden) return 0;
    if (![location, url].every((x) => new URLSearchParams(x.search).get('read') === '1')) return 0;
    const paths = window.WebconShare?.loadHits()?.paths || [];
    const from = paths.indexOf(shown),
      to = paths.indexOf(url.pathname);
    return from < 0 || to < 0 ? 0 : to - from;
  }

  // ------------------------------------------------------------------------
  // The change
  // ------------------------------------------------------------------------

  // What describes the page in <head>; icons, styles and scripts stay.
  const HEAD =
    'meta[name="description"], meta[property], meta[name^="twitter:"], link[rel="canonical"], link[rel="alternate"], script[type="application/ld+json"]';

  function show(doc, url, back, turn) {
    const cut = finishFlip();
    dispatchEvent(new Event('webcon-page-leave'));
    keepScroll();
    page.abort();
    page = new AbortController();
    for (const name of ['__webconHits', '__webconOutlineMake', '__webconOrderChanged']) window[name] = null;
    window.WebconShare?.closeMenu();
    document.querySelectorAll('.hit-hint, .note-pop, .share-toast.has-action').forEach((el) => {
      if (el.matches('.share-toast')) el.classList.remove('show');
      else el.remove();
    });

    const nav = document.querySelector('.webcon-nav'),
      main = document.querySelector('main.entry-panel');
    const focus = focusIn(nav);
    const before = { rect: main.getBoundingClientRect(), nodes: document.createDocumentFragment() };
    // A turn cut short leaves the panel at the height it had reached.
    before.bottom = cut ?? before.rect.bottom;
    before.nodes.append(...main.childNodes);

    if (!back) {
      history.scrollRestoration = 'manual';
      const same = url.pathname + url.search === location.pathname + location.search;
      if (!at) {
        at = Date.now();
        history.replaceState({ ...history.state, webconAt: at }, '');
        keepScroll();
      }
      if (!same) {
        at = Math.max(Date.now(), at + 1);
        history.pushState({ webconAt: at }, '', url.href);
      }
    } else at = history.state?.webconAt;
    shown = url.pathname;

    document.title = doc.title;
    document.head.querySelectorAll(HEAD).forEach((el) => el.remove());
    document.head.append(...[...doc.head.querySelectorAll(HEAD)].map((el) => document.importNode(el, true)));
    header(doc);

    // The scripts of the page run once everything is in place, in their order.
    const scripts = [...doc.querySelectorAll('nav.webcon-nav ~ script:not([type]):not([src])')].map(
      (el) => el.textContent,
    );
    doc.querySelectorAll('noscript').forEach((el) => el.remove());
    const take = (el) => document.importNode(el, true);
    nav.className = doc.querySelector('.webcon-nav').className;
    nav.removeAttribute('style');
    nav.replaceChildren(...take(doc.querySelector('.webcon-nav')).childNodes);
    main.getAnimations().forEach((animation) => animation.cancel());
    main.className = doc.querySelector('main.entry-panel').className;
    main.removeAttribute('style');
    main.replaceChildren(...take(doc.querySelector('main.entry-panel')).childNodes);
    for (const id of ['webcon-lightbox', 'entry-data'])
      document.getElementById(id).replaceWith(take(doc.getElementById(id)));
    for (const text of scripts) {
      const script = document.createElement('script');
      script.textContent = text;
      document.body.append(script);
      script.remove();
    }
    window.WebconShare?.entryPage();
    dispatchEvent(new CustomEvent('webcon-page', { detail: { turn } }));

    // To the top; on touch screens 1px short of it when scrolled, so that the
    // toolbar of Safari does not jump (backToTop, webcon-theme.js).
    if (back) scrollBack();
    else
      scrollTo({
        top: Math.min(scrollY, matchMedia('(pointer: coarse)').matches ? 1 : 0),
        behavior: 'instant',
      });
    focus(nav);
    announce(document.title);
    if (!back && !reduced() && !document.hidden) flip(main, before, turn);
  }

  // Build, release date and feed; the buttons of the header stay.
  function header(doc) {
    const now = document.querySelector('body > header'),
      next = doc.querySelector('body > header');
    const title = now.querySelector('h1'),
      name = next.querySelector('h1');
    if (title.innerHTML !== name.innerHTML) title.innerHTML = name.innerHTML;
    now.querySelector(':scope > p')?.remove();
    const date = next.querySelector(':scope > p');
    if (date) title.after(document.importNode(date, true));
    // On phones the feed link is in the side panel, with its title as text.
    const feed = document.querySelector('.webcon-rss > a'),
      other = next.querySelector('.webcon-rss > a');
    if (!feed || !other) return;
    for (const name of ['href', 'title', 'aria-label']) feed.setAttribute(name, other.getAttribute(name));
    const label = feed.querySelector('.side-label');
    if (label) label.textContent = feed.title;
  }

  // A key press on an arrow goes on from the arrow in its place.
  function focusIn(nav) {
    const el = document.activeElement;
    if (!el || !nav.contains(el)) return () => {};
    const place = row(nav).indexOf(el);
    const button = [...el.classList].find((name) => /^hit-/.test(name));
    return (n) => {
      const same = place >= 0 ? row(n)[place] : button && n.querySelector('.' + button);
      (same?.matches('a, button') ? same : document.getElementById('nav-outline-toggle'))?.focus({
        preventScroll: true,
      });
    };
  }

  // Screen readers hear the new title, as after loading a page.
  let live = null;
  function announce(text) {
    if (!live) {
      live = document.createElement('p');
      live.className = 'page-live';
      live.setAttribute('aria-live', 'polite');
      document.body.append(live);
    }
    live.textContent = text;
  }

  // ------------------------------------------------------------------------
  // Turning the page
  // ------------------------------------------------------------------------

  let endFlip = null;
  // Returns where the panel ended just then, when one was running.
  const finishFlip = () => endFlip?.();

  const PAD = 30; // room for the badge and glow of a panel
  // A copy of the visible part of the panel, exactly where it is: as high as
  // the window at most, however long the entry is.
  // low: how far down its lower edge gets.
  function sheet(panel, nodes, rect, low) {
    const top = Math.max(0, rect.top - PAD),
      bottom = Math.min(innerHeight, low + PAD);
    const box = document.createElement('div');
    box.className = 'page-sheet';
    box.setAttribute('aria-hidden', 'true');
    box.inert = true;
    Object.assign(box.style, {
      top: top + 'px',
      height: Math.max(0, bottom - top) + 'px',
      left: rect.left - PAD + 'px',
      width: rect.width + 2 * PAD + 'px',
    });
    const copy = panel.cloneNode(false);
    copy.append(nodes);
    copy.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    for (const [name, value] of Object.entries({
      position: 'absolute',
      top: rect.top - top + 'px',
      left: PAD + 'px',
      width: rect.width + 'px',
      height: rect.height + 'px',
      margin: '0',
      'max-width': 'none',
      'box-sizing': 'border-box',
      visibility: 'visible',
    }))
      copy.style.setProperty(name, value, 'important');
    // Without a panel of its own (Light, Dark) the sheet is the page.
    if (/^(transparent|rgba\(.*, 0\))$/.test(getComputedStyle(panel).backgroundColor))
      copy.classList.add('page-plain');
    box.append(copy);
    return box;
  }

  // Forward the old page turns away and uncovers the new one; back the
  // earlier page comes over from the left, the same run the other way. A jump
  // has empty sheets between the two. The panels of the scenes are not quite
  // opaque, so each sheet shows only beside the one in front of it. Meanwhile
  // the panel, and every sheet with it, grows or shrinks to the height of the
  // new page; without turning (turn 0) that is all. Everything is set together
  // in one style change per frame, not as CSS animations: iOS runs those apart
  // from each other.
  function flip(main, before, turn) {
    const now = main.getBoundingClientRect();
    // The lower edge, as far as it can be seen.
    const seen = (y) => Math.min(y, innerHeight + PAD),
      from = seen(before.bottom),
      to = seen(now.bottom),
      grows = Math.abs(to - from) >= 1;
    if (!turn && !grows) return;
    const low = Math.max(from, to);
    // Parts whose height follows: top and own height, where content is cut off.
    const parts = [];
    const add = (nodes, rect) => {
      const box = sheet(main, nodes, rect, low);
      parts.push({ el: box.firstChild, top: rect.top, full: nodes ? rect.bottom : 0 });
      return box;
    };
    const old = turn ? add(before.nodes, before.rect) : null;
    let first = old,
      below = main,
      pad = 0,
      rect = before.rect;
    if (turn < 0) {
      rect = now;
      const nodes = document.createDocumentFragment();
      nodes.append(...main.cloneNode(true).childNodes);
      const notes = main.querySelectorAll('textarea');
      nodes.querySelectorAll('textarea').forEach((el, i) => (el.value = notes[i].value));
      first = add(nodes, rect);
      below = old;
      pad = PAD;
    }
    // From the front to the back.
    const leaves = turn ? [first] : [];
    while (Math.abs(turn) > 1 && leaves.length < SHEETS) leaves.push(add('', rect));
    const shades = leaves.map((leaf) => {
      const shade = document.createElement('i');
      shade.className = 'page-shade';
      leaf.firstChild.append(shade);
      leaf.classList.add('page-leaf');
      leaf.style.transformOrigin = PAD + 'px 50%';
      return shade;
    });
    if (turn < 0) {
      main.style.visibility = 'hidden';
      document.body.append(old);
    }
    document.body.append(...[...leaves].reverse());

    const width = rect.width,
      depth = Math.max(1600, width * 4),
      total = turn ? FLIP + GAP * (leaves.length - 1) : GROW,
      style = getComputedStyle(main),
      margin = parseFloat(style.marginBottom) || 0;
    // Its padding and borders, where the height of the panel leaves them out.
    const extra =
      style.boxSizing === 'border-box'
        ? 0
        : ['paddingTop', 'paddingBottom', 'borderTopWidth', 'borderBottomWidth'].reduce(
            (sum, name) => sum + parseFloat(style[name]),
            0,
          );
    const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - 2 * (1 - x) * (1 - x));
    let bottom = from;
    const set = (elapsed) => {
      const time = turn < 0 ? total - elapsed : elapsed;
      bottom = from + (to - from) * ease(elapsed / total);
      for (const { el, top, full } of parts) {
        el.style.setProperty('height', Math.max(0, bottom - top) + 'px', 'important');
        el.style.clipPath = full > bottom + 1 ? `inset(-${PAD}px -${PAD}px 0 -${PAD}px)` : '';
      }
      // The margin takes up the difference: the page keeps its length, so
      // scrolling goes on undisturbed.
      if (grows && below === main) {
        main.style.height = Math.max(0, bottom - now.top - extra) + 'px';
        main.style.setProperty(
          'margin-bottom',
          margin + now.bottom - Math.max(now.top, bottom) + 'px',
          'important',
        );
      }
      // Where the sheet in front ends on the screen, from the left edge.
      let edge = 0;
      leaves.forEach((leaf, i) => {
        const x = Math.max(0, Math.min(1, (time - i * GAP) / FLIP));
        const angle = (ease(x) * Math.PI) / 2,
          cos = Math.cos(angle),
          sin = Math.sin(angle);
        leaf.style.transform = `perspective(${depth}px) rotateY(${-angle}rad)`;
        shades[i].style.opacity = sin;
        // The same place on this sheet, which is turned less.
        if (i) leaf.style.clipPath = `inset(0 0 0 ${PAD + (edge * depth) / (depth * cos + edge * sin)}px)`;
        edge = Math.max(0, (width * cos * depth) / (depth - width * sin));
      });
      const under = below === main && now.bottom > bottom + 1 ? 0 : -PAD;
      below.style.clipPath = `inset(-${PAD}px -${PAD}px ${under}px ${leaves.length ? pad + edge : -PAD}px)`;
    };
    let frame = 0,
      start = 0;
    const end = () => {
      if (endFlip !== end) return undefined;
      endFlip = null;
      cancelAnimationFrame(frame);
      clearTimeout(late);
      removeEventListener('resize', end);
      [old, ...leaves].forEach((el) => el?.remove());
      for (const name of ['clip-path', 'visibility', 'height', 'margin-bottom'])
        main.style.removeProperty(name);
      return bottom;
    };
    const step = (stamp) => {
      start ||= stamp;
      const time = stamp - start;
      if (time >= total) end();
      else {
        set(time);
        frame = requestAnimationFrame(step);
      }
    };
    // No frames in a tab in the background: then it ends all the same.
    const late = setTimeout(() => end(), total * 4);
    endFlip = end;
    addEventListener('resize', end);
    set(0);
    frame = requestAnimationFrame(step);
  }

  // ------------------------------------------------------------------------

  document.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    const link = event.target.closest?.('a[href]');
    if (!link || link.hasAttribute('download') || (link.target && link.target !== '_self')) return;
    const url = new URL(link.href, location.href);
    if (!document.body.classList.contains('entry') || !isEntry(url) || url.hash) return;
    event.preventDefault();
    go(url.href);
  });
  addEventListener('popstate', () => {
    pending = null;
    open(new URL(location.href), true);
  });
  // Come back to from another page, or loaded again.
  if (at && history.scrollRestoration === 'manual') {
    document.addEventListener('DOMContentLoaded', scrollBack, { once: true });
  }

  window.webconPage = {
    get signal() {
      return page.signal;
    },
    go,
    prefetch,
  };
})();
