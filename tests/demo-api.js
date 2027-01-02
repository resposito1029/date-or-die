// In-memory stand-in for js/api.js, for the browser tests. Nothing is stored or sent.
(() => {
  const price = { tier: 'early', price_cents: 2500 };
  let account = {}; // email and password
  let me = null, selfie = null, ticket = null, profile = null;
  const url = (b) => (b ? URL.createObjectURL(b) : null);
  window.DOD_API = {
    async sendCode() {},
    async verifyCode(email) { me = { email }; },
    async signIn(email, password) {
      if (email !== account.email || password !== account.password) throw new Error('Invalid login credentials');
      me = { email };
    },
    async setPassword(password) { account = { email: me.email, password }; },
    async signOut() { me = null; },
    async loadMe() { return me && { email: me.email, profile, ticket, price: ticket && price, selfieUrl: url(selfie), fits: !window.DEMO_NO_FITS }; },
    async saveProfile(patch) {
      profile = { open_to: [], answers: {}, strikes: {}, ...profile, ...patch };
      if (!profile.matching_consent_at) { Object.assign(profile, { open_to: [], answers: {}, strikes: {} }); if (ticket?.status === 'reserved') ticket = null; }
      return structuredClone(profile);
    },
    async uploadSelfie(blob) { selfie = blob; return url(blob); },
    async completeSignup() { ticket ??= { tier: null, price_cents: null, status: 'reserved' }; return { ticket, price, fits: !window.DEMO_NO_FITS }; },
    async deleteAccount() { me = profile = ticket = selfie = null; },
    async organiserGuests() { return window.DEMO_GUESTS ?? []; },
    async organiserSetPaid(id, paid) { Object.assign(window.DEMO_GUESTS.find((g) => g.ticket_id === id), paid ? { status: 'paid', price_cents: 2500 } : { status: 'reserved', price_cents: null }); },
    async organiserSelfie(id) { return window.DEMO_SELFIES?.[id] ?? null; },
    async organiserFits() { return (window.DEMO_GUESTS ?? []).filter((g) => g.status).map((g) => ({ user_id: g.user_id, fits: 5, fits_paid: 2 })); },
    async organiserMatches() { return window.DEMO_MATCHES ?? []; },
    async doorGuests() { if (!window.DEMO_DOOR) throw new Error('door_only'); return structuredClone(window.DEMO_DOOR); },
    async doorCheckIn(id, photos) {
      const g = window.DEMO_DOOR.find((x) => x.ticket_id === id);
      g.number ??= 1 + Math.max(0, ...window.DEMO_DOOR.map((x) => x.number ?? 0));
      Object.assign(g, { photo_ok: photos, checked_in_at: photos === null ? null : '2027-02-14T15:05:00Z' });
      return g.number;
    },
    ...window.DEMO_NIGHT,
  };
})();
