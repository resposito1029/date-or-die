// Door check-in: scan the ticket or search the name, compare the selfie, one tap. The page gives the next free number.
(() => {
  const { DOD_API: api, h } = window;
  const main = document.querySelector('main');
  const plain = (s) => String(s ?? '').normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const time = (t) => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Amsterdam' });
  let guests = [], view = 'all';

  const filters = {
    all: ['Everyone', () => true],
    waiting: ['Not in yet', (g) => !g.checked_in_at],
    in: ['In', (g) => g.checked_in_at],
    // For removing faces afterwards, so only the organiser gets this list.
    no: ['No to photos', (g) => g.photo_ok === false],
  };

  // Selfies load when their card scrolls into view, and stay in memory while the page is open.
  const selfies = new Map();
  const load = new IntersectionObserver((seen) => seen.filter((s) => s.isIntersecting).forEach(async ({ target }) => {
    load.unobserve(target);
    const url = await api.organiserSelfie(target.dataset.id).catch(() => null);
    if (url) target.replaceChildren(h('img', { src: url, alt: `Selfie of ${target.dataset.name}` }));
    else { target.textContent = 'No selfie'; selfies.delete(target.dataset.id); }
  }), { rootMargin: '300px' });
  const selfie = (g) => {
    if (!selfies.has(g.user_id)) {
      const box = h('div', { class: 'face' });
      box.dataset.id = g.user_id; box.dataset.name = g.first_name;
      selfies.set(g.user_id, box); load.observe(box);
    }
    return selfies.get(g.user_id);
  };

  const count = h('p', { class: 'intro', role: 'status' });
  const error = h('p', { class: 'error', role: 'alert' });
  const list = h('div', { class: 'guests' });
  const tabs = h('div', { class: 'tabs', role: 'radiogroup', 'aria-label': 'Show' });
  const search = h('input', { type: 'search', id: 'search', autocomplete: 'off', oninput: () => { scanned = ''; draw(); } });

  const save = async (g, photos) => {
    list.inert = true;
    try { await api.doorCheckIn(g.ticket_id, photos); await refresh(); error.textContent = ''; }
    catch (err) { console.warn(err); error.textContent = `${g.first_name} was not saved. Check the connection and try again.`; }
    finally { list.inert = false; }
  };
  const button = (text, cls, onclick) => h('button', { type: 'button', class: cls, onclick }, text);

  const card = (g) => h('article', { class: 'guest' }, selfie(g), h('div', { class: 'who' },
    h('h2', {}, `${g.first_name}, ${g.age}`),
    g.email && h('p', { class: 'hint' }, g.email),
    !g.paid && h('p', { class: 'danger' }, 'Not paid. Call Bobby.'),
    g.paid && !g.checked_in_at && [
      g.photo_signup != null ? [
        h('p', { class: 'hint' }, `Paid. Photos: ${g.photo_signup ? 'yes' : 'no'}, answered at sign-up.`),
        button('Check in', 'primary', () => save(g, g.photo_signup))] : [
      h('p', { class: 'hint' }, 'Paid. Ask: “Can we photograph or film you tonight, for our website and social media?”'),
      h('div', { class: 'answers' }, button('Photos OK', 'primary', () => save(g, true)), button('No photos', 'secondary', () => save(g, false)))]].flat(),
    g.checked_in_at && [
      h('p', { class: 'num' }, `Number ${g.number}`),
      h('p', { class: 'hint' }, `In at ${time(g.checked_in_at)}`),
      h('p', { class: g.photo_ok ? 'yes' : 'no' }, g.photo_ok ? 'Photos OK.' : 'No photos. Put the coloured clip on the rope.'),
      h('div', { class: 'actions' }, button(g.photo_ok ? 'Change to no photos' : 'Change to photos OK', null, () => save(g, !g.photo_ok)),
        button('Undo check-in', null, () => save(g, null)))]));

  const draw = () => {
    const paid = guests.filter((g) => g.paid);
    count.textContent = `${paid.filter((g) => g.checked_in_at).length} of ${paid.length} paid guests are in.`;
    tabs.replaceChildren(...Object.entries(filters).filter(([k]) => k !== 'no' || guests[0]?.for_organiser).map(([k, [name, test]]) =>
      h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'view', checked: k === view, onchange: () => { view = k; draw(); } }),
        h('span', {}, `${name} (${guests.filter(test).length})`))));
    const q = plain(search.value.trim());
    const found = guests.filter((g) => filters[view][1](g) && (scanned ? g.ticket_id === scanned : plain(g.first_name).includes(q) || plain(g.email).includes(q) || (q && String(g.number) === q)));
    list.replaceChildren(...(found.length ? found.map(card) : [h('p', { class: 'intro' }, scanned ? 'This ticket isn’t on tonight’s list. Search the name.' : 'Nobody found.')]));
  };

  // A ticket code is this page's own address plus #t=…, so the phone's own camera app opens it too.
  let scanned = '';
  const fromLink = (text) => text.match(/#t=([\w-]+)$/)?.[1] ?? '';
  const open = (ticket) => { scanned = ticket; search.value = ''; view = 'all'; draw(); };
  const video = h('video', { class: 'viewer', muted: true, playsInline: true, hidden: true });
  let stream = null;
  const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; video.hidden = true; scan.textContent = 'Scan a ticket'; };
  const scan = h('button', { type: 'button', class: 'primary', onclick: async () => {
    if (stream) return stop();
    error.textContent = '';
    try {
      if (!window.jsQR) await new Promise((ok, no) => { document.head.append(h('script', { src: 'vendor/qr/jsQR.js', onload: ok, onerror: no })); });
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'environment' } });
    } catch (err) { console.warn(err); error.textContent = 'The camera won’t open. Search the name instead.'; return; }
    video.srcObject = stream; video.hidden = false; scan.textContent = 'Stop scanning'; await video.play();
    const canvas = h('canvas'), ctx = canvas.getContext('2d', { willReadFrequently: true });
    const read = () => {
      if (!stream) return;
      const k = Math.min(1, 640 / (video.videoWidth || 640));
      canvas.width = video.videoWidth * k; canvas.height = video.videoHeight * k;
      if (canvas.width) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const code = window.jsQR(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
        const ticket = code && fromLink(code.data);
        if (ticket) { stop(); return open(ticket); }
      }
      setTimeout(read, 120);
    };
    read();
  } }, 'Scan a ticket');
  const refresh = async () => { guests = await api.doorGuests(); draw(); };

  scanned = fromLink(location.hash);
  addEventListener('hashchange', () => open(fromLink(location.hash)));
  refresh().then(() => {
    main.replaceChildren(h('div', { class: 'screen wide' }, h('h1', {}, 'Check-in'), count, scan, video,
      h('div', { class: 'field' }, h('label', { for: 'search' }, 'Search by name or number'), search), tabs, error, list));
    // Keeps two phones at the door in step. Skipped while someone is using a card.
    setInterval(() => {
      if (document.hidden || list.inert || list.contains(document.activeElement)) return;
      refresh().catch(() => { error.textContent = 'No connection. This list may be out of date.'; });
    }, 20000);
  }).catch((err) => {
    console.warn(err);
    main.replaceChildren(h('div', { class: 'screen' }, h('h1', {}, 'Door staff only'),
      h('p', { class: 'intro' }, 'Log in with an account that has door access first, then come back to this page.'),
      h('a', { class: 'primary', href: './#login' }, 'Log in')));
  });
})();
