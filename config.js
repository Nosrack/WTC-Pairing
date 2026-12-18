/* Supabase settings for live shared team mode.
 *
 * 1. Create a free project at https://supabase.com
 * 2. Run the SQL from SUPABASE_SETUP.md in the Supabase SQL editor.
 * 3. Paste your Project URL and Publishable key below.
 * 4. Publish index.html/styles.css/app.js/config.js to GitHub Pages.
 *
 * Use the Publishable key (starts with sb_publishable_) from the project's
 * Connect dialog or Settings → API Keys. The legacy anon key (eyJ...) also
 * works in the supabaseAnonKey field, but Supabase is deprecating it.
 * Never put a secret key (sb_secret_...) or service_role key here.
 *
 * Publishable keys are safe to expose in a static site. Access is controlled
 * by the Row Level Security policies in SUPABASE_SETUP.md.
 */
window.WTC_SHARED_CONFIG = {
  supabaseUrl: 'https://diumhmwaiqtjyngvlcfm.supabase.co',

  // Preferred: sb_publishable_... (safe for browsers)
  supabasePublishableKey: 'sb_publishable_R7nmhjY0m7Ycu36f7thCwA_pi-siF4X',

  // Legacy fallback: eyJ... anon key. Leave blank if using the key above.
  supabaseAnonKey: '',

  // Optional fallback team code. Individual links can override it with ?team=...
  teamCode: ''
};
