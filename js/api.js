// Everything that talks to Supabase. The pages only use window.DOD_API.
(() => {
  const cfg = window.DOD_CONFIG;
  const sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
    // Implicit flow, so a login link still works when the mail app opens it in another browser.
    auth: { flowType: 'implicit' },
  });
  const must = ({ data, error }) => { if (error) throw error; return data; };
  const user = async () => (await sb.auth.getSession()).data.session?.user ?? null;
  const selfiePath = (id) => `${id}/selfie.jpg`;
  // The photo itself, held in memory. A signed link would expire while someone is still answering.
  const selfie = async (id) => {
    const { data } = await sb.storage.from('selfies').download(selfiePath(id), { cacheNonce: String(Date.now()) });
    return data ? URL.createObjectURL(data) : null;
  };

  // What an unpaid guest would pay right now: early bird goes to the first who pay.
  const myPrice = async () => must(await sb.rpc('my_price').maybeSingle());

  window.DOD_API = {
    async sendCode(email) {
      must(await sb.auth.signInWithOtp({
        email, options: { emailRedirectTo: location.origin + location.pathname },
      }));
    },
    async verifyCode(email, token) {
      must(await sb.auth.verifyOtp({ email, token, type: 'email' }));
    },
    async signIn(email, password) { must(await sb.auth.signInWithPassword({ email, password })); },
    // Setting the password you already have is fine.
    async setPassword(password) {
      const { error } = await sb.auth.updateUser({ password });
      if (error && error.code !== 'same_password') throw error;
    },
    async signOut() { must(await sb.auth.signOut({ scope: 'local' })); },

    async loadMe() {
      const u = await user();
      if (!u) return null;
      const [profile, tickets, price, selfieUrl, fits] = await Promise.all([
        sb.from('profiles').select('*').eq('user_id', u.id).maybeSingle().then(must),
        sb.from('tickets').select('tier, price_cents, status, created_at, paid_at')
          .order('created_at', { ascending: false }).limit(1).then(must),
        myPrice(),
        selfie(u.id),
        sb.rpc('my_fits').then(must),
      ]);
      return { email: u.email, profile, ticket: tickets[0] ?? null, price, selfieUrl, fits };
    },
    async saveProfile(patch, exists) {
      const u = await user();
      const table = sb.from('profiles');
      return must(await (exists
        ? table.update(patch).eq('user_id', u.id)
        : table.insert({ ...patch, user_id: u.id })).select().single());
    },
    async uploadSelfie(blob) {
      const u = await user();
      must(await sb.storage.from('selfies').upload(selfiePath(u.id), blob, {
        contentType: 'image/jpeg', upsert: true, cacheControl: '0',
      }));
      return URL.createObjectURL(blob);
    },
    async completeSignup() {
      const ticket = must(await sb.rpc('complete_signup'));
      return { ticket, price: await myPrice(), fits: must(await sb.rpc('my_fits')) };
    },
    async deleteAccount() {
      const u = await user();
      must(await sb.storage.from('selfies').remove([selfiePath(u.id)]));
      must(await sb.rpc('delete_account'));
      await sb.auth.signOut({ scope: 'local' });
    },

    async organiserGuests() { return must(await sb.rpc('organiser_guests')); },
    async organiserSetPaid(ticket, paid) { must(await sb.rpc('organiser_set_paid', { ticket, paid })); },
    organiserSelfie: selfie,

    async doorGuests() { return must(await sb.rpc('door_guests')); },
    async doorCheckIn(ticket, photos) { return must(await sb.rpc('door_check_in', { ticket, photos })); },

    async organiserFits() { return must(await sb.rpc('organiser_fits')); },
    async organiserMatches() { return must(await sb.rpc('organiser_matches')); },
    async myNight() { return must(await sb.rpc('my_night')); },
    async myTap(other, say) { return must(await sb.rpc('my_tap', { other, say })); },
    async myAnswer(yes) { return must(await sb.rpc('my_answer', { yes })); },
    async myLeave() { return must(await sb.rpc('my_leave')); },
    async myFeedback(score, words) { return must(await sb.rpc('my_feedback', { score, words })); },
    async gameBoard() { return must(await sb.rpc('game_board')); },
    async gameNext(trk, from_stage) { return must(await sb.rpc('game_next', { trk, from_stage })); },
    async gameMore(trk, minutes) { return must(await sb.rpc('game_more', { trk, minutes })); },
    async gameReset(word) { return must(await sb.rpc('game_reset', { word })); },
    async crewGuest(n) { return must(await sb.rpc('crew_guest', { n })); },
    async crewTap(n, other, say) { return must(await sb.rpc('crew_tap', { n, other, say })); },
    async crewAnswer(n, yes) { return must(await sb.rpc('crew_answer', { n, yes })); },
    async crewLeave(n) { return must(await sb.rpc('crew_leave', { n })); },
    async nightClock() { return must(await sb.rpc('night_clock')); },
  };
})();
