(() => {
  const { DOD_API: api, DOD_GENDERS: genders, h, euros } = window;
  const main = document.querySelector('main');
  const shown = (g) => (g.gender === 'self_describe' ? g.gender_text || 'Self-describe' : genders[g.gender] ?? '');
  const wants = (g) => g.open_to.map((x) => genders[x]).join(', ');
  const state = (g) => (g.status ? (g.status === 'paid' ? `Paid ${euros(g.price_cents)}` : 'Unpaid') : 'Not finished');

  // A leading = + - @ would run as a formula in Excel or Sheets.
  const cell = (v) => `"${String(v ?? '').replace(/^[=+\-@\t\r]/, "'$&").replaceAll('"', '""')}"`;
  const exportCsv = (guests) => {
    const rows = [['Name', 'Email', 'Age', 'Gender', 'Open to', 'Age from', 'Age to', 'Status', 'Joined'],
      ...guests.map((g) => [g.first_name, g.email, g.age, shown(g), wants(g), g.age_min, g.age_max, state(g), g.joined_at])];
    const file = new Blob(['\ufeff' + rows.map((r) => r.map(cell).join(',')).join('\r\n')], { type: 'text/csv' });
    const a = h('a', { href: URL.createObjectURL(file), download: 'date-or-die-guests.csv' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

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

  const draw = async () => {
    const guests = await api.organiserGuests();
    const error = h('p', { class: 'error', role: 'alert' });
    const done = guests.filter((g) => g.status);
    main.replaceChildren(h('div', { class: 'screen wide' },
      h('h1', {}, 'Guests'),
      h('p', { class: 'intro' }, `${done.length} signed up, ${done.filter((g) => g.status === 'paid').length} paid, ${guests.length - done.length} not finished.`),
      h('a', { class: 'secondary', href: 'checkin.html' }, 'Open check-in'),
      h('h2', {}, 'Pool sizes'), pools(guests),
      h('h2', {}, 'Everyone'), error,
      h('div', { class: 'scroll' }, h('table', {},
        h('thead', {}, h('tr', {}, ['Name', 'Age', 'Gender', 'Open to', 'Email', 'Status', ''].map((t) => h('th', {}, t)))),
        h('tbody', {}, guests.map((g) => h('tr', {},
          h('td', {}, g.first_name ?? '–'), h('td', {}, String(g.age ?? '')), h('td', {}, shown(g)),
          h('td', {}, g.open_to.length ? `${wants(g)}, ${g.age_min} to ${g.age_max}` : ''), h('td', {}, g.email), h('td', {}, state(g)),
          h('td', { class: 'actions' },
            h('button', { type: 'button', onclick: async (e) => {
              const url = await api.organiserSelfie(g.user_id);
              e.target.replaceWith(url ? h('img', { class: 'thumb', src: url, alt: `Selfie of ${g.first_name}` }) : 'No selfie');
            } }, 'Selfie'),
            g.ticket_id && h('button', { type: 'button', onclick: async () => {
              try { await api.organiserSetPaid(g.ticket_id, g.status !== 'paid'); await draw(); } catch { error.textContent = 'That didn’t save. Try again.'; }
            } }, g.status === 'paid' ? 'Undo paid' : 'Mark paid'))))))),
      h('button', { type: 'button', class: 'secondary', onclick: () => exportCsv(guests) }, 'Export as CSV')));
  };

  draw().catch((err) => {
    console.error(err);
    main.replaceChildren(h('div', { class: 'screen' }, h('h1', {}, 'Organisers only'),
      h('p', { class: 'intro' }, 'Log in with an organiser account first, then come back to this page.'),
      h('a', { class: 'primary', href: './#login' }, 'Log in')));
  });
})();
