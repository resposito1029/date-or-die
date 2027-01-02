// Door check-in: find the guest, compare the selfie, ask about photos. One tap stores the answer and checks them in.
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
  const search = h('input', { type: 'search', id: 'search', autocomplete: 'off', oninput: () => draw() });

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
      h('p', { class: 'hint' }, `In at ${time(g.checked_in_at)}`),
      h('p', { class: g.photo_ok ? 'yes' : 'no' }, g.photo_ok ? 'Photos OK. Give them the photo lanyard.' : 'No photos. No lanyard.'),
      h('div', { class: 'actions' }, button(g.photo_ok ? 'Change to no photos' : 'Change to photos OK', null, () => save(g, !g.photo_ok)),
        button('Undo check-in', null, () => save(g, null)))]));

  const draw = () => {
    const paid = guests.filter((g) => g.paid);
    count.textContent = `${paid.filter((g) => g.checked_in_at).length} of ${paid.length} paid guests are in.`;
    tabs.replaceChildren(...Object.entries(filters).filter(([k]) => k !== 'no' || guests[0]?.for_organiser).map(([k, [name, test]]) =>
      h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'view', checked: k === view, onchange: () => { view = k; draw(); } }),
        h('span', {}, `${name} (${guests.filter(test).length})`))));
    const q = plain(search.value.trim());
    const found = guests.filter((g) => filters[view][1](g) && (plain(g.first_name).includes(q) || plain(g.email).includes(q)));
    list.replaceChildren(...(found.length ? found.map(card) : [h('p', { class: 'intro' }, 'Nobody found.')]));
  };
  const refresh = async () => { guests = await api.doorGuests(); draw(); };

  refresh().then(() => {
    main.replaceChildren(h('div', { class: 'screen wide' }, h('h1', {}, 'Check-in'), count,
      h('div', { class: 'field' }, h('label', { for: 'search' }, 'Search by name'), search), tabs, error, list));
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
