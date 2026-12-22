// In-memory stand-in for js/api.js, for the browser tests. Nothing is stored or sent.
(() => {
  const price = { tier: 'early', price_cents: 2500 };
  let me = null, selfie = null, ticket = null, profile = null;
  const url = (b) => (b ? URL.createObjectURL(b) : null);
  window.DOD_API = {
    async sendCode() {},
    async verifyCode(email) { me = { email }; },
    async signOut() { me = null; },
    async loadMe() { return me && { email: me.email, profile, ticket, price: ticket && price, selfieUrl: url(selfie) }; },
    async saveProfile(patch) {
      profile = { open_to: [], answers: {}, strikes: {}, ...profile, ...patch };
      if (!profile.matching_consent_at) { Object.assign(profile, { open_to: [], answers: {}, strikes: {} }); if (ticket?.status === 'reserved') ticket = null; }
      return structuredClone(profile);
    },
    async uploadSelfie(blob) { selfie = blob; return url(blob); },
    async completeSignup() { ticket ??= { tier: null, price_cents: null, status: 'reserved' }; return { ticket, price }; },
    async deleteAccount() { me = profile = ticket = selfie = null; },
    async organiserGuests() { return window.DEMO_GUESTS ?? []; },
    async organiserSetPaid(id, paid) { Object.assign(window.DEMO_GUESTS.find((g) => g.ticket_id === id), paid ? { status: 'paid', price_cents: 2500 } : { status: 'reserved', price_cents: null }); },
    async organiserSelfie() { return null; },
  };
})();
