(() => {
  const { DOD_API: api, DOD_GENDERS: genders, h, euros } = window;
  const main = document.querySelector('main');
  const shown = (g) => genders[g.gender] ?? '';
  const wants = (g) => g.open_to.map((x) => genders[x]).join(', ');
  const state = (g) => (g.status ? (g.status === 'paid' ? `Paid ${euros(g.price_cents)}` : 'Unpaid') : 'Not finished');

  // A leading = + - @ would run as a formula in Excel or Sheets.
  const cell = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const save = (name, type, text) => {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: `date-or-die-${name}` });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  const download = (name, rows) => {
    save(`${name}.csv`, 'text/csv', '\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
  };

  const exportCsv = (guests) => download('guests', [['Name', 'Email', 'Age', 'Gender', 'Open to', 'Age from', 'Age to', 'Status', 'Joined'],
    ...guests.map((g) => [g.first_name, g.email, g.age, shown(g), wants(g), g.age_min, g.age_max, state(g), g.joined_at])]);

  // Mailing lists carry only what a mail service needs: no age, gender or who someone dates.
  const lists = [
    ['news', 'News', 'ticked “Email me about future Date or Die nights”. The only list for promotion.', (g) => g.news_opt_in_at],
    ['unpaid', 'Signed up, not paid', 'for “tickets are on sale” and nothing else.', (g) => g.status === 'reserved'],
    ['paid', 'Ticket holders', 'for practical emails about the night.', (g) => g.status === 'paid'],
  ];
  const mailing = (guests) => lists.map(([name, title, use, test]) => {
    const on = guests.filter((g) => !g.banned && test(g));
    return h('div', { class: 'list' }, h('p', {}, h('strong', {}, `${title} (${on.length})`), `: ${use}`),
      h('button', { type: 'button', class: 'secondary', disabled: !on.length, onclick: () => download(`mail-${name}`,
        [['Email', 'First name', ...(name === 'news' ? ['Said yes on'] : [])],
          ...on.map((g) => [g.email, g.first_name, ...(name === 'news' ? [g.news_opt_in_at.slice(0, 10)] : [])])]) }, 'Export'));
  });

  const pools = (guests) => {
    const done = guests.filter((g) => g.status);
    const keys = Object.keys(genders);
    return h('div', { class: 'scroll' }, h('table', {},
      h('thead', {}, h('tr', {}, h('th', {}, 'Guest is'), keys.map((k) => h('th', {}, `Open to: ${genders[k]}`)), h('th', {}, 'Total'))),
      h('tbody', {}, keys.map((k) => {
        const own = done.filter((g) => g.gender === k);
        return h('tr', {}, h('th', {}, genders[k]),
          keys.map((o) => h('td', {}, String(own.filter((g) => g.open_to.includes(o)).length))), h('td', {}, String(own.length)));
      }))));
  };

  // ---- the backup: who is where, and everyone's matches, in case phones or signal fail on the night
  const states = { not_in: 'Not checked in', in: 'Checked in', party: 'Came in after the lists: party only', left: 'Left the game', hunting: 'Hunting', second_chance: 'Second chance, second hunt',
    dead: 'Died, no match', paired: 'Found each other, waiting for the bell', matched: 'To the temple together', temple: 'In the temple together', last_date: 'On their last date', survived: 'Survived together', out: 'Out after the temple' };
  const matchList = (guests, found) => {
    const names = new Map(guests.map((g) => [g.user_id, g.first_name]));
    const numbers = new Map(found.map((f) => [f.user_id, f.number]));
    const label = (id) => `${numbers.get(id) ? `${numbers.get(id)} ` : ''}${names.get(id) ?? '–'}`;
    return found.map((f) => ({ id: f.user_id, label: label(f.user_id), name: names.get(f.user_id) ?? '–', number: f.number,
      status: states[f.state] + (f.partner ? `: ${label(f.partner)}` : ''),
      matches: f.matches.map((m) => ({ text: label(m.user_id) + (m.wide ? ' (wider)' : ''), taken: m.taken })) }));
  };
  const names = (list) => list.flatMap((m, i) => [i ? ', ' : '', m.taken ? h('s', {}, m.text) : m.text]);
  const under = (n) => [h('p', {}, h('strong', {}, n.number ? `Number ${n.number}. ` : ''), n.status),
    n.matches.length > 6 ? h('details', {}, h('summary', {}, `${n.matches.length} matches, best: `, names(n.matches.slice(0, 3))), h('p', {}, names(n.matches)))
      : h('p', {}, n.matches.length ? ['Matches: ', ...names(n.matches)] : 'No matches')];

  // One file without scripts or links, so it opens with no signal and prints. First names, numbers and matches only.
  const saveCopy = (night) => {
    const at = new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Amsterdam' });
    const body = h('body', {}, h('h1', {}, 'Date or Die: everyone’s matches'),
      h('p', {}, `Saved ${at}. Best match first. Crossed out = already found someone. Delete this file within 30 days of the night.`),
      night.map((n) => h('section', {}, h('h2', {}, n.label), h('p', {}, h('strong', {}, n.status)), h('p', {}, n.matches.length ? names(n.matches) : 'No matches'))));
    const css = 'body{font:16px/1.45 sans-serif;max-width:720px;margin:0 auto;padding:16px;color:#000;background:#fff}h1{font-size:22px}h2{font-size:19px;margin:0}p{margin:2px 0}section{border-top:1px solid #999;padding:8px 0;break-inside:avoid}';
    save('matches.html', 'text/html', `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Matches, ${at}</title><style>${css}</style>${body.outerHTML}</html>`);
  };

  const draw = async () => {
    const [guests, counts, found] = await Promise.all([api.organiserGuests(), api.organiserFits(), api.organiserMatches().catch((err) => { console.warn(err); return null; })]);
    const night = matchList(guests, found ?? []);
    const nights = new Map(night.map((n) => [n.id, n])), people = [];
    const find = h('input', { id: 'find', type: 'search', autocomplete: 'off', oninput: () => {
      const q = find.value.trim().toLowerCase();
      for (const p of people) for (const r of p.rows) r.hidden = !(/^\d+$/.test(q) ? p.number === q : p.name.includes(q));
    } });
    const fits = new Map(counts.map((c) => [c.user_id, c]));
    const error = h('p', { class: 'error', role: 'alert' });
    if (!found) error.textContent = 'The matches didn’t load. Reload the page.';
    const done = guests.filter((g) => g.status);
    main.replaceChildren(h('div', { class: 'screen wide' },
      h('h1', {}, 'Guests'),
      h('p', { class: 'intro' }, `${done.length} signed up, ${done.filter((g) => g.status === 'paid').length} paid, ${guests.length - done.length} not finished.`),
      h('a', { class: 'secondary', href: 'checkin.html' }, 'Open check-in'),
      h('a', { class: 'secondary', href: 'crew.html' }, 'Open the night'),
      h('h2', {}, 'Pool sizes'), pools(guests),
      h('h2', {}, 'Everyone'), error,
      h('p', { class: 'hint' }, 'Each paid guest’s status and matches are under their name, best match first. Wider = only fits once someone’s limits are widened. In case the signal fails: save a copy when check-in closes and again when the hunt starts. It opens without internet.'),
      h('button', { type: 'button', class: 'secondary', disabled: !night.length, onclick: () => saveCopy(night) }, 'Save a copy of all matches'),
      h('div', { class: 'field' }, h('label', { htmlFor: 'find' }, 'Find a name or number'), find),
      h('p', { class: 'hint' }, `Fits = people who could date each other, and how many of those have paid. The pay button opens at 3. ${done.filter((g) => g.status === 'paid' && fits.get(g.user_id)?.fits_paid < 3).length} paid guests have fewer than 3 paid fits.`),
      h('div', { class: 'scroll' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Name', 'Age', 'Gender', 'Open to', 'Email', 'Status', 'Fits', ''].map((t) => h('th', {}, t)))),
        h('tbody', {}, guests.flatMap((g) => { const n = nights.get(g.user_id); const rows = [h('tr', { class: n ? 'with-matches' : null },
          h('td', {}, g.first_name ?? '–'), h('td', {}, String(g.age ?? '')), h('td', {}, shown(g)),
          h('td', {}, g.open_to.length ? `${wants(g)}, ${g.age_min} to ${g.age_max}` : ''), h('td', {}, g.email), h('td', {}, state(g)),
          h('td', {}, fits.has(g.user_id) ? `${fits.get(g.user_id).fits} (${fits.get(g.user_id).fits_paid} paid)` : ''),
          h('td', { class: 'actions' },
            h('button', { type: 'button', onclick: async (e) => {
              const url = await api.organiserSelfie(g.user_id);
              e.target.replaceWith(url ? h('img', { class: 'thumb', src: url, alt: `Selfie of ${g.first_name}` }) : 'No selfie');
            } }, 'Selfie'),
            g.ticket_id && h('button', { type: 'button', onclick: async () => {
              try { await api.organiserSetPaid(g.ticket_id, g.status !== 'paid'); await draw(); } catch { error.textContent = 'That didn’t save. Try again.'; }
            } }, g.status === 'paid' ? 'Undo paid' : 'Mark paid'))),
          n && h('tr', { class: 'matches' }, h('td', { colSpan: 8 }, under(n)))].filter(Boolean);
          people.push({ rows, name: (g.first_name ?? '').toLowerCase(), number: String(n?.number ?? '') }); return rows; })))),
      h('button', { type: 'button', class: 'secondary', onclick: () => exportCsv(guests) }, 'Export as CSV'),
      h('h2', {}, 'Mailing lists'),
      h('p', { class: 'hint' }, 'Export a fresh list before every mailing. People change their mind on the site, and an old file doesn’t know.'),
      mailing(guests)));
  };

  draw().catch((err) => {
    console.error(err);
    main.replaceChildren(h('div', { class: 'screen' }, h('h1', {}, 'Organisers only'),
      h('p', { class: 'intro' }, 'Log in with an organiser account first, then come back to this page.'),
      h('a', { class: 'primary', href: './#login' }, 'Log in')));
  });
})();
