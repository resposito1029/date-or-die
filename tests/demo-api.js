// In-memory stand-in for js/api.js, for the clickable preview and browser tests. Nothing is stored or sent.
(() => {
  let me = null, selfie = null, ticket = null, profile = null;
  const url = (b) => (b ? URL.createObjectURL(b) : null);
  window.DOD_API = {
    async sendCode() {},
    async verifyCode(email) { me = { email }; },
    async signOut() { me = null; },
    async loadMe() { return me && { email: me.email, profile, ticket, selfieUrl: url(selfie) }; },
    async saveProfile(patch) {
      profile = { open_to: [], answers: {}, strikes: {}, ...profile, ...patch };
      if (!profile.matching_consent_at) { Object.assign(profile, { open_to: [], answers: {}, strikes: {} }); if (ticket?.status === 'reserved') ticket = null; }
      return structuredClone(profile);
    },
    async uploadSelfie(blob) { selfie = blob; return url(blob); },
    async completeSignup() { return (ticket ??= { tier: 'early', price_cents: 2500, status: 'reserved' }); },
    async deleteAccount() { me = profile = ticket = selfie = null; },
    async organiserGuests() { return window.DEMO_GUESTS ?? []; },
    async organiserSetPaid(id, paid) { window.DEMO_GUESTS.find((g) => g.ticket_id === id).status = paid ? 'paid' : 'reserved'; },
    async organiserSelfie() { return null; },
  };
})();
