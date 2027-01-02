// Public values only. The publishable key is safe here: the database rules decide what it can reach.
// Never put a secret or service_role key in this repo.
window.DOD_CONFIG = {
  supabaseUrl: 'https://qgjnmcjdwlzvxmwdcfgf.supabase.co',
  supabaseKey: 'sb_publishable_A4J3h39uAoOzEDKBqdL_qg_1JbvpbPL',
  // Paste the two payment links here once the provider is chosen. Empty = "Payment opens soon".
  paymentLinks: { early: '', full: '' },
  // Change this whenever the terms or privacy text change.
  termsVersion: '2027-01-02-night3',
  // Shown on the front page and beside the pay button. Fill in before selling tickets: no-refund only holds for a set date.
  nightDate: '14 February 2027',
  // Time range only, for example '16:00 to 20:00'. The front page shows the start in big text. The exact schedule goes out by email in the week of the event.
  nightHours: '16:00 to 20:00',
  // The countdown on the screen in the hut.
  introAt: '2027-02-14T16:35:00+01:00',
};
