// Public values only. The publishable key is safe here: the database rules decide what it can reach.
// Never put a secret or service_role key in this repo.
window.DOD_CONFIG = {
  supabaseUrl: 'https://qgjnmcjdwlzvxmwdcfgf.supabase.co',
  supabaseKey: 'sb_publishable_A4J3h39uAoOzEDKBqdL_qg_1JbvpbPL',
  // Paste the two payment links here once the provider is chosen. Empty = "Payment opens soon".
  paymentLinks: { early: '', full: '' },
  // Change this whenever the terms or privacy text change.
  termsVersion: 'draft-2026-12-22-3',
};
