// The screen in the hut: the rules, and the time until the next bell. Open it on a laptop that is logged in, press F for full screen.
(() => {
  const { DOD_API: api, DOD_CLOCK: clock, DOD_CONFIG: cfg, h } = window;
  const main = document.querySelector('main');
  const rules = ['Your phone shows numbers that fit you. Find them in the garden.', 'Talk to anyone, as long as you like. Tap yes, maybe or no in private.',
    'Two yeses: you’re a couple, and your numbers are crossed out for everyone else.', 'After each date you answer alone. One no and you both die.', 'The dead get a shot and a dance floor.'];
  const says = {
    wait: ['The intro starts in', cfg.introAt], intro: ['The garden opens soon'], hunt1: ['First hunt, the bell rings in'], result: ['Second chance starts in'],
    hunt2: ['Second hunt, the bell rings in'], over: ['Welcome to the Dead Pool'],
  };
  let shown = '';
  const look = async () => {
    const c = (await api.nightClock()) ?? { stage: 'wait' };
    clock.sync(c.now);
    const [title, at] = says[c.stage], ends = c.ends_at ?? (at && new Date(at) > new Date() && new Date(at) - Date.now() < 5400e3 ? at : null);
    const key = c.stage + ends;
    if (key === shown) return;
    shown = key;
    main.replaceChildren(h('div', { class: 'hut' }, h('h1', { class: 'title' }, 'Date or Die'),
      h('p', { class: 'lede' }, c.stage === 'wait' && !ends ? 'The intro starts at 16:35' : title), ends && clock.countdown(ends, 'clock big'),
      ['wait', 'intro'].includes(c.stage) && h('ol', { class: 'points' }, rules.map((r) => h('li', {}, r)))));
  };
  document.addEventListener('keydown', (e) => { if (e.key === 'f') document.documentElement.requestFullscreen?.(); });
  look().catch(() => main.replaceChildren(h('div', { class: 'screen' }, h('h1', {}, 'Log in first'), h('a', { class: 'primary', href: './#login' }, 'Log in'))));
  setInterval(() => look().catch(() => {}), 5000);
})();
