// The guest's page on the night. The server decides what it says; this only draws it.
(() => {
  const { DOD_API: api, DOD_PROMPTS: prompts, DOD_CLOCK: clock, h } = window;
  const main = document.querySelector('main');
  const problem = h('p', { class: 'error', role: 'alert' });
  let shown = '', busy = false, leaving = false;

  const button = (text, cls, onclick) => h('button', { type: 'button', class: cls, onclick }, text);
  const act = (fn) => async () => {
    if (busy) return;
    busy = true; main.inert = true; problem.textContent = '';
    try { show(await fn()); } catch (err) {
      console.warn(err);
      // The bell rang between looking and tapping: the next look shows what happened.
      if (/hunt_closed|not_on_list|not_now|taken/.test(err.message)) await look().catch(() => {});
      else problem.textContent = 'That wasn’t saved. Check your connection and tap again.';
    } finally { busy = false; main.inert = false; }
  };

  const n = (x) => h('span', { class: 'n' }, String(x));
  const number = (v) => v.number && h('p', { class: 'me' }, 'You are ', h('strong', {}, String(v.number)));
  const prompt = (text) => h('blockquote', { class: 'prompt' }, h('p', { class: 'topic' }, 'To start with'), h('p', {}, text));
  const page = (v, title, text, ...body) => h('div', { class: 'screen' }, number(v), h('h1', {}, ...[title].flat()), text && h('p', { class: 'intro' }, text), ...body);
  const time = (v) => v.ends_at && clock.countdown(v.ends_at);

  const row = (g, strongest) => {
    const el = h('li', { class: g.taken ? 'taken' : g.tap === 'no' ? 'nope' : null }, h('span', { class: 'num' }, g.taken ? h('s', {}, String(g.number)) : String(g.number)),
      g.taken ? h('span', { class: 'found' }, 'Found someone')
        : h('div', { class: 'says' }, ['Yes', 'Maybe', 'No'].map((text) => { const say = text.toLowerCase();
          return h('button', { type: 'button', class: `say-${say}`, 'aria-pressed': String(g.tap === say), 'aria-label': `${text} to ${g.number}`,
            onclick: act(() => api.myTap(g.number, g.tap === say ? null : say)) }, text); })));
    // Strong matches are bright, weak ones fade, but always stay readable.
    el.style.setProperty('--fade', (0.5 + 0.5 * (g.score / strongest) ** 3).toFixed(2));
    return el;
  };

  const feedback = (v) => {
    if (!v.over || v.feedback) return v.feedback && h('p', { class: 'hint' }, 'Thank you for telling us how it was.');
    const words = h('textarea', { id: 'words', rows: 3, maxLength: 1000 });
    return h('form', { class: 'ticket', onsubmit: (e) => {
      e.preventDefault();
      const score = Number(e.target.elements.score.value);
      if (!score) { problem.textContent = 'Pick a number first.'; return; }
      act(() => api.myFeedback(score, words.value))();
    } },
    h('fieldset', {}, h('legend', {}, 'How was your night?'), h('div', { class: 'scores' }, [1, 2, 3, 4, 5].map((n) =>
      h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'score', value: n, 'aria-label': `${n} out of 5` }), h('span', {}, String(n)))))),
    h('div', { class: 'field' }, h('label', { htmlFor: 'words' }, 'What should we change? (Optional, no name attached)'), words),
    h('button', { type: 'submit', class: 'primary' }, 'Send'));
  };
  const party = (v) => [h('p', {}, 'Give your placards back at the hut door and take a drink token. It’s good for one Last Rites shot at the bar, with or without alcohol.'), feedback(v)];

  const views = {
    no_ticket: (v) => page(v, 'No ticket yet', 'This page opens once your ticket is paid.', h('a', { class: 'primary', href: './#me' }, 'My account')),
    ticket: (v) => page(v, 'Your ticket', 'Show this at the door, with your photo ID.', qr(v.ticket), h('p', { class: 'hint' }, 'Turn your screen brightness up. Keep this page: it runs your night.')),
    wait: (v) => page(v, 'You’re in', 'Put your placards on, get a drink and wait in the hut. The intro starts at 16:35.'),
    intro: (v) => page(v, 'Listen to Bobby', 'When the garden opens, your list appears here.'),
    hunt: (v) => {
      const strongest = Math.max(1, ...v.list.map((g) => g.score));
      const maybes = v.list.filter((g) => g.tap === 'maybe' && !g.taken);
      return page(v, v.hunt === 1 ? 'Find each other' : 'Second chance', null, time(v), prompt(prompts[`hunt${v.hunt}`]),
        h('p', { class: 'intro' }, v.hunt === 1 ? 'These numbers fit you, the strongest first. Talk to anyone, for as long as you like. The bell may ring early.' : 'These numbers are still in the garden. The bell may ring early.'),
        v.wider && h('p', { class: 'hint' }, 'Some people didn’t come, so your list is a little wider than your own settings.'),
        maybes.length > 0 && h('p', { class: 'maybes' }, 'Your maybes: ', h('strong', {}, maybes.map((g) => g.number).join(', '))),
        v.list.length ? h('ul', { class: 'numbers' }, v.list.map((g) => row(g, strongest)))
          : h('p', { class: 'warning' }, 'Nobody here fits your list tonight. Come and find Bobby.'),
        h('p', { class: 'hint' }, 'Nobody sees your taps. A maybe is a note to yourself. Two yeses make you a couple on the spot, so save your yes for someone you mean it with. A crossed-out number found someone.'));
    },
    paired: (v) => page(v, ['It’s ', n(v.partner)], `You both said yes, so nobody can take ${v.partner} from you now. Stay together. When the bell rings, you go to the temple.`, time(v), prompt(prompts[`hunt${v.hunt}`])),
    matched: (v) => page(v, ['It’s ', n(v.partner)], `You both said yes. Find ${v.partner} and go to the temple together.`, time(v), h('p', { class: 'hint' }, 'The gatekeeper is waiting just inside.')),
    second_chance: (v) => page(v, 'Second chance', 'No couple yet. Go to the large garden next to the hut, a new list is coming.', time(v)),
    date: (v) => page(v, v.round === 1 ? 'The temple' : 'The last date', `You and ${v.partner}. ${v.round === 1 ? 'The temple and the garden around it are yours' : 'Stay around the temple'}, inside or out.`, time(v), prompt(prompts[`date${v.round}`])),
    answer: (v) => page(v, ['Keep going with ', n(v.partner), '?'], v.outside ? 'Walk outside first, then answer alone.' : 'Stay where you are and answer alone.', time(v),
      h('div', { class: 'answers' }, ['Yes', 'No'].map((t) => { const yes = t === 'Yes'; return h('button', { type: 'button', class: v.yes === yes ? 'primary' : 'secondary', 'aria-pressed': String(v.yes === yes), onclick: act(() => api.myAnswer(yes)) }, t); })),
      h('p', { class: 'hint' }, v.yes == null ? 'No answer counts as a no.' : 'Saved. You can change it until the clock runs out.')),
    hold: (v) => page(v, 'Hold on', 'Stay where you are. You hear it in two minutes, like everyone who said yes.', time(v)),
    said_no: (v) => page(v, 'You died', 'You said no, and that’s fine. Walk to the hut now. Your date hears it in two minutes.', party(v)),
    no_answer: (v) => page(v, 'You died', 'You didn’t answer in time, and that counts as a no. Walk to the hut now.', party(v)),
    dead: (v) => page(v, 'You died', 'So did most people tonight. The party is in the hut.', party(v)),
    survived: (v) => page(v, 'You survived', `You and ${v.partner} made it through. Find each other and walk into the party together.`, party(v)),
    party: (v) => page(v, 'Straight to the party', 'The game started before you checked in. The hut is open all evening.'),
    left: (v) => page(v, 'You’re out of the game', 'No questions asked. The party is in the hut.', party(v)),
  };

  const qr = (ticket) => {
    const code = window.qrcode(0, 'M');
    code.addData(new URL(`checkin.html#t=${ticket}`, location.href).href); code.make();
    const n = code.getModuleCount(), px = 8, c = h('canvas', { class: 'qr', width: (n + 8) * px, height: (n + 8) * px, role: 'img', 'aria-label': 'Ticket code' });
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); ctx.fillStyle = '#000';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (code.isDark(y, x)) ctx.fillRect((x + 4) * px, (y + 4) * px, px, px);
    return c;
  };

  const inGame = new Set(['hunt', 'paired', 'matched', 'second_chance', 'date', 'answer', 'hold']);
  const show = (v) => {
    clock.sync(v.now);
    const key = JSON.stringify({ ...v, now: null });
    if (key === shown) return;
    const moved = JSON.parse(shown || '{}').state !== v.state;
    shown = key;
    if (moved) leaving = false;
    const view = views[v.state](v);
    view.append(problem);
    if (inGame.has(v.state)) {
      const out = button('Leave the game', 'quiet', () => {
        if (!leaving) { leaving = true; out.textContent = 'Sure? Tap again to leave the game'; return; }
        act(() => api.myLeave())();
      });
      view.append(h('p', { class: 'hint' }, 'Something feels off? Go to the safety host or the gatekeeper, at any time.'), out);
    }
    main.replaceChildren(view);
    if (moved) { window.scrollTo(0, 0); if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(200); }
  };
  const look = async () => show(await api.myNight());

  const loop = async () => {
    if (!busy && !document.hidden) {
      try { await look(); if (problem.textContent.startsWith('No connection')) problem.textContent = ''; }
      catch { problem.textContent = 'No connection. This page catches up by itself. The gatekeeper has your list too.'; }
    }
    setTimeout(loop, 4000 + Math.random() * 2000); // spread out, so 125 phones don't ask at once
  };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) look().catch(() => {}); });
  look().then(() => setTimeout(loop, 4000)).catch((err) => {
    console.warn(err);
    main.replaceChildren(h('div', { class: 'screen' }, h('h1', {}, 'Log in first'), h('p', { class: 'intro' }, 'Then open this page again from your account.'),
      h('a', { class: 'primary', href: './#login' }, 'Log in')));
  });
})();
