// Bobby's bell and the gatekeeper's list. Gatekeepers see the same page without the buttons that move the night.
(() => {
  const { DOD_API: api, DOD_CLOCK: clock, h } = window;
  const main = document.querySelector('main');
  const error = h('p', { class: 'error', role: 'alert' });
  const top = h('div', { class: 'board' }), couples = h('div'), after = h('div', { class: 'board' });
  const guest = h('div', { class: 'board' });
  let shown = '', busy = false;

  const names = { wait: 'Doors', intro: 'Intro in the hut', hunt1: 'First hunt', result: 'Result, walk to the temple', hunt2: 'Second hunt', over: 'Hunts are over',
    walk: 'Walking to the temple', date1: 'Temple', answer1: 'Answering', hold1: 'Two-minute wait', date2: 'Last date', answer2: 'Answering', hold2: 'Two-minute wait', done: 'Finished' };
  const next = { wait: 'Start the intro', intro: 'Open the garden, start the hunt', hunt1: 'Ring the bell now', result: 'Start the second hunt now', hunt2: 'Ring the bell now',
    walk: 'Start temple time now', date1: 'Ring the bell now', date2: 'Ring the bell now' };
  const tracks = { hunt: 'Everyone', couples1: 'Couples from the first hunt', couples2: 'Couples from the second hunt' };

  const act = (fn) => async () => {
    if (busy) return;
    busy = true; error.textContent = '';
    try { draw(await fn()); } catch (err) { console.warn(err); error.textContent = 'That didn’t work. Check the connection and try again.'; } finally { busy = false; }
  };
  const button = (text, cls, onclick) => h('button', { type: 'button', class: cls, onclick }, text);

  const panel = (track, c, b) => h('section', { class: 'ticket' },
    h('h2', {}, tracks[track]), h('p', { class: 'stage' }, names[c.stage]), c.ends_at && clock.countdown(c.ends_at),
    track === 'hunt' && b.bell_at != null && h('p', {}, h('strong', {}, `${b.mutual} of ${b.bell_at}`), ' couples. The bell rings by itself at ', String(b.bell_at), '.'),
    c.ends_at && !next[c.stage]?.includes('bell') && h('p', { class: 'hint' }, 'Moves on by itself.'),
    b.organiser && next[c.stage] && button(next[c.stage], 'primary', act(() => api.gameNext(track, c.stage))),
    b.organiser && c.ends_at && next[c.stage] && button('5 more minutes', 'secondary', act(() => api.gameMore(track, 5))));

  const summary = (t) => `${t.players} of you came to play. ${t.couples1 + t.couples2} couples made it into the temple, ${t.past1} got a last date and ${t.survived} survived. The other ${t.players - 2 * t.survived} died and danced.`;

  const draw = (b) => {
    clock.sync(b.now);
    const key = JSON.stringify({ ...b, now: null });
    if (key === shown) return;
    shown = key;
    const clocks = { hunt: { stage: 'wait' }, ...b.clocks };
    top.replaceChildren(h('p', { class: 'intro' }, `${b.checked_in} of ${b.paid} paid guests are in.`, clocks.hunt.stage.startsWith('hunt') ? ` ${b.hunting} are hunting.` : ''),
      b.short ? h('p', { class: 'warning' }, `${b.short} ${b.short === 1 ? 'person has' : 'people have'} fewer than three names, even on a wider list.`) : '',
      ...Object.keys(tracks).filter((t) => clocks[t]).map((t) => panel(t, clocks[t], b)));
    couples.replaceChildren(...(b.couples.length ? [h('div', { class: 'scroll' }, h('table', {}, h('thead', {}, h('tr', {}, ['Couple', 'Hunt', 'Now'].map((t) => h('th', {}, t)))),
      h('tbody', {}, b.couples.map((c) => h('tr', { class: c.ended ? 'out' : null }, h('th', {}, `${c.a} + ${c.b}`), h('td', {}, String(c.hunt)),
        h('td', {}, c.ended ? 'Out' : clocks[`couples${c.hunt}`].stage === 'done' ? 'Survived' : c.round === 2 ? 'Last date' : 'Temple'))))))] : [h('p', { class: 'hint' }, 'No couples yet.')]));
    after.replaceChildren(...(b.totals ? [h('h2', {}, 'The night in numbers'), h('p', {}, summary(b.totals)),
      button('Copy for the mailing list', 'secondary', () => navigator.clipboard.writeText(summary(b.totals)))] : []),
    ...(b.feedback?.length ? [h('h2', {}, `Feedback: ${(b.feedback.reduce((s, f) => s + f.score, 0) / b.feedback.length).toFixed(1)} out of 5, from ${b.feedback.length}`),
      h('ul', { class: 'points' }, b.feedback.filter((f) => f.words).map((f) => h('li', {}, `${f.score}: ${f.words}`)))] : []));
    reset.hidden = !b.organiser;
  };

  // A guest with a dead phone: type their number, read it to them, tap what they say.
  const input = h('input', { id: 'number', name: 'number', inputMode: 'numeric', autocomplete: 'off' });
  const states = { wait: 'Waiting for the intro', intro: 'Waiting for the garden', second_chance: 'Second chance: large garden', dead: 'Died: to the hut', said_no: 'Out: to the hut',
    no_answer: 'Out, no answer: to the hut', party: 'Came in after the lists: party only', left: 'Left the game', ticket: 'Not checked in' };
  const line = (v) => states[v.state] ?? { paired: `Found ${v.partner}, waiting for the bell`, matched: `With ${v.partner}: to the temple`, date: `With ${v.partner}`, answer: `With ${v.partner}: needs an answer`,
    hold: `With ${v.partner}: two-minute wait`, survived: `Survived with ${v.partner}`, hunt: 'Hunting' }[v.state];
  const open = (v) => {
    const again = (fn) => async () => {
      guest.inert = true; error.textContent = '';
      try { open(await fn()); } catch (err) { console.warn(err); error.textContent = 'Not saved. Look the number up again.'; } finally { guest.inert = false; }
    };
    guest.replaceChildren(h('section', { class: 'ticket' }, h('h2', {}, `Number ${v.number}`), h('p', {}, line(v)),
      v.state === 'answer' && h('div', { class: 'answers' }, button('Says yes', 'secondary', again(() => api.crewAnswer(v.number, true))), button('Says no', 'secondary', again(() => api.crewAnswer(v.number, false)))),
      v.list && h('ul', { class: 'numbers' }, v.list.map((g) => h('li', {}, h('span', { class: 'num' }, g.taken ? h('s', {}, String(g.number)) : String(g.number)),
        g.taken ? h('span', { class: 'found' }, 'Found someone') : h('div', { class: 'says' }, ['yes', 'maybe', 'no'].map((say) =>
          button(say[0].toUpperCase() + say.slice(1), `say-${say}`, again(async () => { const r = await api.crewTap(v.number, g.number, say); said.textContent = `Saved: ${say} to ${g.number}.`; return r; }))))))),
      said, ['hunt', 'paired', 'matched', 'second_chance', 'date', 'answer', 'hold'].includes(v.state) && button('Take them out of the game', 'quiet', again(() => api.crewLeave(v.number))),
      button('Close', 'quiet', () => guest.replaceChildren())));
  };
  const said = h('p', { class: 'hint', role: 'status' });
  const find = h('form', { onsubmit: async (e) => {
    e.preventDefault(); said.textContent = ''; error.textContent = '';
    try { open(await api.crewGuest(Number(input.value))); } catch (err) { guest.replaceChildren(); error.textContent = /no_such/.test(err.message) ? 'Nobody has that number.' : 'That didn’t work. Try again.'; }
  } }, h('div', { class: 'field' }, h('label', { htmlFor: 'number' }, 'Guest without a phone: type their number'), input), h('button', { type: 'submit', class: 'secondary' }, 'Open their page'));

  const word = h('input', { id: 'word', autocomplete: 'off' });
  const reset = h('details', { hidden: true }, h('summary', {}, 'Clear a rehearsal'),
    h('p', { class: 'hint' }, 'Erases the whole game and checks everyone out. Payments stay. Never press this on the night.'),
    h('div', { class: 'field' }, h('label', { htmlFor: 'word' }, 'Type RESET'), word), button('Clear everything', 'secondary', act(async () => { const b = await api.gameReset(word.value); word.value = ''; return b; })));

  const look = async () => draw(await api.gameBoard());
  look().then(() => {
    main.replaceChildren(h('div', { class: 'screen' }, h('h1', {}, 'The night'), error, top, h('h2', {}, 'Couples'), couples, find, guest, after, reset));
    setInterval(() => { if (!document.hidden && !busy) look().then(() => { if (error.textContent.startsWith('No connection')) error.textContent = ''; }, () => { error.textContent = 'No connection. This page may be behind.'; }); }, 4000);
  }).catch((err) => {
    console.warn(err);
    main.replaceChildren(h('div', { class: 'screen' }, h('h1', {}, 'Crew only'), h('p', { class: 'intro' }, 'Log in with a crew account first, then come back to this page.'),
      h('a', { class: 'primary', href: './#login' }, 'Log in')));
  });
})();
