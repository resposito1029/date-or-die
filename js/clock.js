// Countdown that follows the server's clock, so a phone with the wrong time still ends with everyone else.
window.DOD_CLOCK = (() => {
  let offset = 0;
  const left = (endsAt) => {
    const s = Math.max(0, Math.round((new Date(endsAt) - Date.now() - offset) / 1000));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  };
  return {
    sync(now) { if (now) offset = new Date(now) - Date.now(); },
    countdown(endsAt, cls = 'clock') {
      const el = window.h('p', { class: cls, role: 'timer' }, left(endsAt));
      const t = setInterval(() => { if (el.isConnected) el.textContent = left(endsAt); else clearInterval(t); }, 1000);
      return el;
    },
  };
})();
