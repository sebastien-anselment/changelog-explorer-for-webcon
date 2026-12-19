// Release notifications: the bell in the page header (overview pages).
//
// Turning them on asks for permission, registers sw.js (site root), subscribes
// with the push Worker's public VAPID key and stores the subscription there
// (data-push, the push Worker's address). Nothing is registered or stored
// until someone turns them on. On iPhone and iPad, Web Push only works for
// the site added to the Home Screen (iOS 16.4 or later); the menu says how.
(() => {
  'use strict';
  const script = document.currentScript;
  const api = script && script.dataset.push;
  const tools = document.querySelector('.header-tools');
  if (!api || !tools || document.getElementById('webcon-push')) return;
  // sw.js knows the push Worker's address from its URL (pushsubscriptionchange).
  const swUrl = new URL(script.dataset.sw || 'sw.js', location.href);
  swUrl.search = '?push=' + encodeURIComponent(api);
  const scope = new URL('./', swUrl).href;
  const supported = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

  // Version years to choose from (config/years.json, newest first). "All
  // years" also covers years added later.
  const YEARS = (script.dataset.years || '').split(',').filter((y) => /^\d{4}$/.test(y));
  const STORE = 'webconPushYears';
  // What's new on the site (whats-new/): off unless chosen.
  const NEWS_STORE = 'webconPushNews';
  const BELL =
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/>' +
    '<path d="M10 20.5a2 2 0 0 0 4 0"/></svg>';
  const TEXT = {
    off: 'Get a notification on this device as soon as a new WEBCON build is published, and if you like, when this site gets new features.',
    on: 'Notifications are on. You get one for what you chose below.',
    blocked: 'Notifications are blocked for this site. Allow them in your browser settings to turn them on.',
    ios:
      'On iPhone and iPad, notifications work once this site is on your Home Screen: tap Share, ' +
      'then Add to Home Screen, open it from there and turn notifications on here.',
    unsupported: 'This browser does not support notifications. The RSS feeds work everywhere.',
    error: 'Notifications could not be changed. Please try again later.',
  };

  const root = document.createElement('div');
  root.className = 'webcon-push';
  root.id = 'webcon-push';
  root.innerHTML =
    '<button type="button" aria-label="Release notifications" title="Release notifications" ' +
    'aria-expanded="false" aria-controls="webcon-push-menu">' +
    BELL +
    '</button><div class="webcon-rss-menu webcon-push-menu" id="webcon-push-menu" hidden>' +
    '<p class="push-text" aria-live="polite"></p>' +
    '<fieldset class="push-years" hidden><legend>Version years</legend>' +
    '<label class="push-all"><input type="checkbox" value="all"> All years</label><div class="push-year-list">' +
    YEARS.map((y) => `<label><input type="checkbox" value="${y}"> ${y}</label>`).join('') +
    '</div></fieldset><fieldset class="push-years push-news" hidden><legend>This site</legend>' +
    '<label><input type="checkbox" value="news"> What\'s new on this site</label></fieldset>' +
    '<button type="button" class="push-action" hidden></button>' +
    '<p class="push-note" aria-live="polite"></p></div>';
  tools.insertBefore(root, tools.firstChild);
  const bell = root.querySelector('button');
  const menu = root.querySelector('.webcon-push-menu');
  const text = menu.querySelector('.push-text');
  const action = menu.querySelector('.push-action');
  const note = menu.querySelector('.push-note');
  const fieldset = menu.querySelector('.push-years');
  const all = fieldset.querySelector('.push-all input');
  const boxes = [...fieldset.querySelectorAll('.push-year-list input')];
  const newsSet = menu.querySelector('.push-news');
  const newsBox = newsSet.querySelector('input');
  let current = 'off';

  // The choice: 'all' or a list of years; kept on this device, so the menu
  // shows what the push Worker has.
  function stored() {
    try {
      const value = JSON.parse(localStorage.getItem(STORE));
      return Array.isArray(value) ? value.map(String) : 'all';
    } catch (e) {
      return 'all';
    }
  }
  function setBoxes(choice) {
    all.checked = choice === 'all';
    boxes.forEach((box) => (box.checked = choice === 'all' || choice.includes(box.value)));
  }
  function chosen() {
    if (all.checked) return 'all';
    return boxes.filter((box) => box.checked).map((box) => Number(box.value));
  }
  // Nothing to notify about: no year and not What's new.
  const nothing = () => chosen().length === 0 && !newsBox.checked;
  setBoxes(stored());
  try {
    newsBox.checked = localStorage.getItem(NEWS_STORE) === 'on';
  } catch (e) {}

  async function subscription() {
    const registration = await navigator.serviceWorker.getRegistration(scope);
    return registration ? registration.pushManager.getSubscription() : null;
  }

  async function state() {
    if (!supported) return ios && !standalone ? 'ios' : 'unsupported';
    if (Notification.permission === 'denied') return 'blocked';
    try {
      return (await subscription()) ? 'on' : 'off';
    } catch (e) {
      return 'off';
    }
  }

  function show(next, message) {
    current = next;
    root.classList.toggle('is-on', next === 'on');
    text.textContent = message || TEXT[next];
    action.hidden = next !== 'on' && next !== 'off';
    fieldset.hidden = action.hidden || !YEARS.length;
    newsSet.hidden = action.hidden;
    action.disabled = nothing();
    note.textContent = '';
    action.textContent = next === 'on' ? 'Turn off' : 'Turn on';
  }

  function key(value) {
    const raw = atob(value.replace(/-/g, '+').replace(/_/g, '/'));
    return Uint8Array.from(raw, (c) => c.charCodeAt(0));
  }

  // JSON as text/plain: a simple request, no CORS preflight.
  async function post(path, body) {
    const response = await fetch(api + path, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain' },
      body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error('HTTP ' + response.status);
  }

  async function turnOn() {
    // Asked first, straight from the click: Safari only asks during a user gesture.
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') return show(permission === 'denied' ? 'blocked' : 'off');
    const response = await fetch(api + '/');
    if (!response.ok) throw new Error('HTTP ' + response.status);
    const { publicKey } = await response.json();
    const registration = await navigator.serviceWorker.register(swUrl.href, { scope });
    await navigator.serviceWorker.ready;
    const sub = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: key(publicKey),
    });
    try {
      await post('/subscribe', choice(sub));
    } catch (e) {
      await sub.unsubscribe();
      throw e;
    }
    remember();
    show('on');
  }

  function choice(sub) {
    return { subscription: sub.toJSON(), years: chosen(), news: newsBox.checked };
  }

  function remember() {
    try {
      localStorage.setItem(STORE, JSON.stringify(chosen()));
      localStorage.setItem(NEWS_STORE, newsBox.checked ? 'on' : 'off');
    } catch (e) {}
  }

  // A changed choice: "All years" sets every year; while notifications are
  // on, the choice is saved with the push Worker right away (shortly after
  // the last click). No year with What's new: only What's new.
  let saving = 0;
  const changed = (e) => {
    if (e.target === all) boxes.forEach((box) => (box.checked = all.checked));
    else if (e.target !== newsBox) all.checked = boxes.every((box) => box.checked);
    const none = nothing();
    action.disabled = none;
    note.textContent = none ? "Choose at least one year or What's new." : '';
    if (current !== 'on' || none) return;
    clearTimeout(saving);
    saving = setTimeout(async () => {
      try {
        const sub = await subscription();
        if (!sub) return show('off');
        await post('/subscribe', choice(sub));
        remember();
        note.textContent = 'Saved.';
      } catch (err) {
        note.textContent = TEXT.error;
      }
    }, 500);
  };
  fieldset.addEventListener('change', changed);
  newsSet.addEventListener('change', changed);

  async function turnOff() {
    const sub = await subscription();
    if (sub) {
      await post('/unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
      await sub.unsubscribe();
    }
    show('off');
  }

  action.addEventListener('click', () => {
    action.disabled = true;
    (current === 'on' ? turnOff() : turnOn()).catch(() => show(current, TEXT.error));
  });

  function close() {
    menu.hidden = true;
    bell.setAttribute('aria-expanded', 'false');
  }
  bell.addEventListener('click', () => {
    const opening = menu.hidden;
    if (opening) state().then((s) => show(s));
    menu.hidden = !opening;
    bell.setAttribute('aria-expanded', String(opening));
  });
  document.addEventListener('pointerdown', (e) => {
    if (!root.contains(e.target)) close();
  });
  // The side panel (phones) shows the menu permanently and asks for the
  // current state whenever it opens.
  root.addEventListener('webcon-sync', () => state().then((s) => show(s)));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) {
      close();
      bell.focus();
    }
  });
  state().then((s) => show(s));
})();
