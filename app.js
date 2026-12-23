/* WTC 40K Pairing Matrix - 11th Edition
 * Vanilla JS, no dependencies. Data persisted to localStorage.
 */
(() => {
  'use strict';

  // -------------------- Constants --------------------
  const STORAGE_KEY = 'wtc40k_pairing_matrix_v1';
  const LAST_TEAM_KEY = 'wtc40k_last_team_v1';

  const DEFAULT_FACTIONS = [
    'Adepta Sororitas',
    'Adeptus Custodes',
    'Adeptus Mechanicus',
    'Aeldari',
    'Agents of the Imperium',
    'Astra Militarum',
    'Black Templars',
    'Blood Angels',
    'Chaos Daemons',
    'Chaos Knights',
    'Chaos Space Marines',
    'Dark Angels',
    'Death Guard',
    'Deathwatch',
    'Drukhari',
    'Emperor\'s Children',
    'Genestealer Cults',
    'Grey Knights',
    'Imperial Knights',
    'Leagues of Votann',
    'Necrons',
    'Orks',
    'Space Marines',
    'Space Wolves',
    'T\'au Empire',
    'Thousand Sons',
    'Tyranids',
    'World Eaters'
  ];

  const DEFAULT_SCALE = [
    { id: 'booyah',   label: 'Booyah (extremely favorable)', score: 3,  className: 'booyah' },
    { id: 'good',     label: 'Favorable',                    score: 2,  className: 'good' },
    { id: 'draw',     label: 'Drawish',                      score: 0,  className: 'draw' },
    { id: 'volatile', label: 'Volatile',                     score: 0,  className: 'volatile' },
    { id: 'bad',      label: 'Bad',                          score: -2, className: 'bad' }
  ];

  // Game tracker: points out of 20 predicted for our player, keyed by rating id
  const DEFAULT_PREDICTED = { booyah: 18, good: 13, draw: 10, volatile: 0, bad: 4 };
  const TURNS = 5; // battle rounds per game

  function defaultTracker() {
    return { rounds: [], activeRound: '', winDiff: { 5: 6, 8: 12 }, predicted: Object.assign({}, DEFAULT_PREDICTED), unrated: 10, trendPts: 0.5 };
  }

  function normalizeTracker(t) {
    const d = defaultTracker();
    if (!t || typeof t !== 'object') return d;
    const num = (v, lo, hi, fallback) => { const n = Number(v); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback; };
    const out = defaultTracker();
    out.activeRound = String(t.activeRound || '');
    out.winDiff[5] = num(t.winDiff && t.winDiff[5], 1, 100, d.winDiff[5]);
    out.winDiff[8] = num(t.winDiff && t.winDiff[8], 1, 160, d.winDiff[8]);
    out.unrated = num(t.unrated, 0, 20, d.unrated);
    const tp = Number(t.trendPts);
    out.trendPts = Number.isFinite(tp) ? Math.min(10, Math.max(0, Math.round(tp * 2) / 2)) : d.trendPts;
    if (t.predicted && typeof t.predicted === 'object') {
      Object.keys(t.predicted).forEach(k => { out.predicted[k] = num(t.predicted[k], 0, 20, d.predicted[k] !== undefined ? d.predicted[k] : 10); });
    }
    if (Array.isArray(t.rounds)) {
      out.rounds = t.rounds.slice(0, 50).filter(r => r && typeof r === 'object').map((r, ri) => ({
        id: String(r.id || ('r' + ri + Math.random().toString(36).slice(2, 6))),
        name: String(r.name || ('Round ' + (ri + 1))).slice(0, 40),
        opponent: String(r.opponent || '').slice(0, 60),
        games: (Array.isArray(r.games) ? r.games : []).slice(0, 8).map((g, i) => {
          g = (g && typeof g === 'object') ? g : {};
          const sc = v => (v !== null && v !== undefined && v !== '' && typeof v !== 'object' && Number.isFinite(Number(v)))
            ? Math.min(20, Math.max(0, Math.round(Number(v)))) : null;
          const tr = v => (Number(v) > 0 ? 1 : (Number(v) < 0 ? -1 : 0));
          const turns = [];
          for (let k = 0; k < TURNS; k++) {
            turns.push(sc(Array.isArray(g.turns) ? g.turns[k] : null)); // older victory-point entries are dropped
          }
          return {
            slot: (Number.isInteger(g.slot) && g.slot >= 0) ? g.slot : i,
            oppArmy: String(g.oppArmy || ''),
            oppPlayer: String(g.oppPlayer || '').slice(0, 60),
            points: (g.points !== null && g.points !== undefined && g.points !== '' && Number.isFinite(Number(g.points)))
              ? Math.min(20, Math.max(0, Math.round(Number(g.points)))) : null,
            turns,
            turn: (Number.isInteger(g.turn) && g.turn >= 0 && g.turn <= TURNS) ? g.turn : 0,
            trendUs: tr(g.trendUs),
            ts: (Number.isFinite(Number(g.ts)) && Number(g.ts) > 0) ? Math.round(Number(g.ts)) : 0
          };
        })
      }));
    }
    return out;
  }

  function defaultTeam(prefix, n) {
    const arr = [];
    for (let i = 0; i < n; i++) {
      arr.push({
        name: `Player ${prefix}${i + 1}`,
        army: DEFAULT_FACTIONS[i % DEFAULT_FACTIONS.length]
      });
    }
    return arr;
  }

  function defaultOpponent(n) {
    // A plausible opposing roster
    const picks = ['Necrons', 'Aeldari', 'Grey Knights', "T'au Empire", 'Adeptus Custodes', 'Chaos Space Marines', 'World Eaters', 'Tyranids'];
    const arr = [];
    for (let i = 0; i < n; i++) {
      arr.push({ name: `Opponent ${i + 1}`, army: picks[i % picks.length] });
    }
    return arr;
  }

  function defaultState() {
    return {
      version: 1,
      format: 5,
      factions: [...DEFAULT_FACTIONS],
      myTeam: defaultTeam('A', 5),
      oppTeam: defaultOpponent(5),
      // matrices[slotIndex][factionName] = { rating: id|null, notes: string }
      matrices: {},
      scale: JSON.parse(JSON.stringify(DEFAULT_SCALE)),
      activePlayerSlot: 0,
      tracker: defaultTracker()
    };
  }

  // -------------------- State --------------------
  let state = loadState();
  let saveTimer = null;

  // Captain matrix fullscreen + hidden rows/columns (session only, never saved)
  const captainFs = { on: false, rows: new Set(), cols: new Set() };

  // Live shared mode (Supabase). Off unless a team code and config are present.
  const shared = {
    enabled: false,
    teamCode: '',
    role: 'local',        // 'captain' | 'player' | 'local'
    playerKey: '',
    ready: false,
    message: '',
    messageIsError: false,
    suppressWrites: false,
    pollTimer: null,
    writeTimer: null,
    publishTimer: null,
    lastPlayersHash: '',
    lastPlayerHash: '',
    lastTeamHash: '',
    lastOthersHash: '',
    dirty: {},          // slot -> edit counter; a slot stays here until its write succeeds
    writing: false,
    retryTimer: null
  };
  const SUPABASE = (window.WTC_SHARED_CONFIG && typeof window.WTC_SHARED_CONFIG === 'object')
    ? window.WTC_SHARED_CONFIG
    : {};
  const ADMIN_PASSWORD = 'admin';

  function supabaseKey() {
    return String(SUPABASE.supabasePublishableKey || SUPABASE.supabaseAnonKey || '');
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const parsed = JSON.parse(raw);
      return migrateState(parsed);
    } catch (e) {
      console.warn('Failed to load state, using defaults', e);
      return defaultState();
    }
  }

  function migrateState(s) {
    const d = defaultState();
    if (!s || typeof s !== 'object') return d;
    s.version = 1;
    s.format = (s.format === 8 ? 8 : 5);
    if (!Array.isArray(s.factions) || s.factions.length === 0) s.factions = [...DEFAULT_FACTIONS];
    s.factions = s.factions.map(x => String(x).trim()).filter(Boolean);
    s.myTeam = normalizeTeam(s.myTeam, s.format, 'A');
    s.oppTeam = normalizeTeam(s.oppTeam, s.format, 'B', true);
    if (!s.matrices || typeof s.matrices !== 'object') s.matrices = {};
    s.scale = normalizeScale(s.scale);
    s.tracker = normalizeTracker(s.tracker);
    if (typeof s.activePlayerSlot !== 'number' || s.activePlayerSlot < 0 || s.activePlayerSlot >= s.format) s.activePlayerSlot = 0;
    return s;
  }

  function normalizeTeam(team, n, prefix, isOpp) {
    const out = Array.isArray(team) ? team.slice(0, n).map((p, i) => ({
      name: (p && typeof p.name === 'string' && p.name.trim()) ? p.name : (isOpp ? `Opponent ${i+1}` : `Player ${prefix}${i+1}`),
      army: (p && typeof p.army === 'string' && p.army.trim()) ? p.army : DEFAULT_FACTIONS[i % DEFAULT_FACTIONS.length]
    })) : [];
    while (out.length < n) {
      const i = out.length;
      out.push({
        name: isOpp ? `Opponent ${i+1}` : `Player ${prefix}${i+1}`,
        army: (isOpp ? defaultOpponent(n) : defaultTeam(prefix, n))[i].army
      });
    }
    return out;
  }

  function normalizeScale(scale) {
    if (!Array.isArray(scale) || scale.length === 0) return JSON.parse(JSON.stringify(DEFAULT_SCALE));
    // keep known ids, allow custom ones
    return scale.map((r, i) => ({
      id: String(r.id || ('r' + i)),
      label: String(r.label || 'Rating'),
      score: Number.isFinite(Number(r.score)) ? Number(r.score) : 0,
      className: String(r.className || 'draw')
    }));
  }

  function persist() {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); showSaved(); }
      catch (e) { console.warn('Save failed', e); }
    }, 150);
  }

  function showSaved() {
    const el = document.getElementById('save-indicator');
    el.classList.remove('saving');
    el.querySelector('.save-text').textContent = 'Saved locally';
  }
  function showSaving() {
    const el = document.getElementById('save-indicator');
    el.classList.add('saving');
    el.querySelector('.save-text').textContent = 'Saving...';
  }
  function touch(slot) {
    if (typeof slot === 'number') markSlotDirty(slot);
    showSaving(); persist(); queueSharedWrite(); queueSharedPublish();
  }

  // -------------------- Helpers --------------------
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
  }
  function uid() { return 'r' + Math.random().toString(36).slice(2, 8); }

  // -------------------- Shared database (Supabase REST) --------------------
  function supabaseConfigured() {
    return !!(SUPABASE.supabaseUrl && supabaseKey());
  }

  function sbFetch(path, opts) {
    opts = opts || {};
    const key = supabaseKey();
    const headers = {
      apikey: key,
      'Content-Type': 'application/json'
    };
    // Legacy anon keys are JWTs and are typically sent in both headers.
    // New sb_publishable_ keys are not JWTs, so only put them in apikey.
    if (/^eyJ/.test(key)) headers.Authorization = 'Bearer ' + key;
    if (opts.prefer) headers.Prefer = opts.prefer;
    if (opts.headers) Object.assign(headers, opts.headers);
    const base = String(SUPABASE.supabaseUrl).replace(/\/+$/, '');
    return fetch(base + '/rest/v1/' + path, {
      method: opts.method || 'GET',
      headers: headers,
      body: opts.body,
      keepalive: !!opts.keepalive
    }).then(res => {
      return res.text().then(text => {
        if (!res.ok) {
          throw new Error('Supabase ' + res.status + ': ' + String(text).slice(0, 200));
        }
        // PostgREST returns 201 with an empty body for `return=minimal`.
        if (!text) return null;
        try {
          return JSON.parse(text);
        } catch (e) {
          throw new Error('Supabase returned invalid JSON: ' + String(text).slice(0, 200));
        }
      });
    });
  }

  function slotFromPlayerKey(key) {
    const m = /^p(\d+)$/i.exec(String(key || ''));
    return m ? Math.max(0, Number(m[1]) - 1) : 0;
  }
  function playerKeyForSlot(slot) { return 'p' + (Number(slot) + 1); }

  function sanitizeMatrix(matrix) {
    const out = {};
    if (!matrix || typeof matrix !== 'object') return out;
    Object.entries(matrix).forEach(pair => {
      const faction = String(pair[0] || '').trim();
      if (!faction) return;
      const e = pair[1];
      out[faction] = {
        rating: e && typeof e.rating === 'string' ? e.rating : '',
        notes: e && typeof e.notes === 'string' ? e.notes : ''
      };
    });
    return out;
  }

  // Stable stringify (sorted keys) so a row echoed back by Postgres jsonb compares equal
  // to what we sent, even though jsonb reorders keys.
  function canon(v) {
    if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
    if (v && typeof v === 'object') {
      return '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
    }
    return JSON.stringify(v === undefined ? null : v);
  }
  function sharedHash(value) {
    try { return canon(value); }
    catch (e) { return String(value); }
  }
  // Postgres returns timestamps as "...+00:00", we send "...Z": compare as numbers.
  function tsKey(t) { const n = Date.parse(t); return Number.isFinite(n) ? n : String(t || ''); }

  function markSlotDirty(slot) {
    const k = String(Number(slot));
    shared.dirty[k] = (shared.dirty[k] || 0) + 1;
  }
  function hasPendingWrites() { return Object.keys(shared.dirty).length > 0; }
  function isSlotPending(slot) { return Object.prototype.hasOwnProperty.call(shared.dirty, String(slot)); }
  // True while a text box is focused, so a background refresh doesn't rebuild the page under the cursor.
  function userIsEditing() {
    const el = document.activeElement;
    if (!el) return false;
    if (el.tagName === 'TEXTAREA') return true;
    return el.tagName === 'INPUT' && /^(text|search|number|)$/i.test(el.getAttribute('type') || '');
  }

  function setSharedStatus(msg, isError) {
    const el = $('shared-status');
    if (!el) return;
    el.textContent = msg;
    el.className = 'shared-status' + (isError ? ' error' : (msg === 'Connected' || msg.indexOf('Synced') === 0 ? ' ok' : ''));
  }

  function setSharedMessage(msg, isError) {
    shared.message = msg || '';
    shared.messageIsError = !!isError;
    const el = $('shared-message');
    if (!el) return;
    el.textContent = shared.message;
    el.className = 'data-note ' + (isError ? 'error' : 'success');
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).catch(() => fallbackCopy(text));
    } else {
      fallbackCopy(text);
    }
  }
  function fallbackCopy(text) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand('copy'); } catch (e) { /* clipboard unavailable */ }
    ta.remove();
  }

  function teamBaseUrl() {
    return location.href.split('?')[0].split('#')[0];
  }

  function normalizeTeamCode(input) {
    return String(input || '').trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/(^-|-$)/g, '');
  }

  function getLastTeamCode() {
    try { return normalizeTeamCode(localStorage.getItem(LAST_TEAM_KEY) || ''); }
    catch (e) { return ''; }
  }
  function setLastTeamCode(code) {
    try {
      const clean = normalizeTeamCode(code);
      if (clean) localStorage.setItem(LAST_TEAM_KEY, clean);
    } catch (e) { /* ignore */ }
  }

  function landingSetStatus(msg, isError) {
    const el = $('landing-status');
    if (!el) return;
    el.textContent = msg || '';
    el.className = 'data-note ' + (isError ? 'error' : (msg ? 'success' : ''));
  }

  function openLandingModal() {
    const modal = $('landing-modal');
    if (!modal) return;
    const input = $('landing-team-code');
    if (input && !input.value) input.value = getLastTeamCode();
    modal.classList.add('open');
    modal.setAttribute('aria-hidden', 'false');
    landingSetStatus('', false);
    $('landing-members').hidden = true;
    $('landing-member-list').innerHTML = '';
  }

  function closeLandingModal() {
    const modal = $('landing-modal');
    if (!modal) return;
    modal.classList.remove('open');
    modal.setAttribute('aria-hidden', 'true');
  }

  async function fetchTeamRow(teamCode) {
    const rows = await sbFetch('teams?select=*&team_code=eq.' + encodeURIComponent(teamCode) + '&limit=1');
    return rows && rows[0] ? rows[0] : null;
  }

  function renderLandingMembers(teamRow) {
    const wrap = $('landing-member-list');
    const box = $('landing-members');
    if (!wrap || !box) return;
    const fmt = teamRow && teamRow.format === 8 ? 8 : (teamRow && teamRow.format === 5 ? 5 : state.format);
    const team = normalizeTeam(teamRow && teamRow.my_team, fmt, 'A');
    let html = '';
    html += '<div class="landing-member">' +
      '<div><div class="landing-member-name">Captain</div><div class="landing-member-meta">Manage rosters, see all matrices, run pairing simulator</div></div>' +
      '<span></span>' +
      '<button class="btn btn-primary btn-small" type="button" data-landing-role="captain">Open as captain</button>' +
      '</div>';
    for (let i = 0; i < fmt; i++) {
      const p = team[i] || {};
      const name = p.name || ('Player ' + (i + 1));
      const army = p.army || 'No army selected';
      html += '<div class="landing-member">' +
        '<div><div class="landing-member-name">' + esc(name) + '</div><div class="landing-member-meta">Slot ' + (i + 1) + ' • ' + esc(army) + '</div></div>' +
        '<span class="landing-member-meta">' + esc(playerKeyForSlot(i)) + '</span>' +
        '<button class="btn btn-secondary btn-small" type="button" data-landing-role="player" data-landing-player="' + esc(playerKeyForSlot(i)) + '">I am this player</button>' +
        '</div>';
    }
    wrap.innerHTML = html;
    box.hidden = false;
  }

  async function connectSharedTeam(teamCode, role, playerKey) {
    if (!supabaseConfigured()) {
      throw new Error('Supabase is not configured. Add your URL and publishable key to config.js.');
    }
    teamCode = normalizeTeamCode(teamCode);
    setLastTeamCode(teamCode);
    shared.teamCode = teamCode;
    shared.enabled = true;
    shared.role = role;
    shared.playerKey = role === 'player' ? (playerKey || 'p1') : '';
    shared.ready = false;
    shared.lastPlayersHash = '';
    shared.lastPlayerHash = '';
    shared.lastOthersHash = '';
    shared.lastTeamHash = '';
    if (shared.role === 'player') state.activePlayerSlot = slotFromPlayerKey(shared.playerKey);
    try {
      const url = new URL(location.href);
      url.searchParams.set('team', teamCode);
      if (role === 'captain') {
        url.searchParams.set('role', 'captain');
        url.searchParams.delete('player');
      } else {
        url.searchParams.set('player', shared.playerKey);
        url.searchParams.delete('role');
      }
      history.replaceState(null, '', url.toString());
    } catch (e) { /* ignore */ }

    const codeInput = $('landing-team-code');
    if (codeInput) codeInput.value = teamCode;

    renderSharedPanel();
    await loadSharedTeam(false);
    if (shared.role === 'captain') {
      await refreshSharedPlayers(false);
    } else {
      await loadSharedPlayer(false);
    }
    shared.ready = true;
    setSharedStatus('Connected');
    startSharedPolling();
    renderAll();
    renderSharedPanel();
    closeLandingModal();
    showView(shared.role === 'captain' ? 'captain-view' : 'player-view');
  }

  async function handleLandingOpenTeam() {
    landingSetStatus('', false);
    const code = normalizeTeamCode($('landing-team-code').value);
    $('landing-team-code').value = code;
    if (!code) { landingSetStatus('Enter a team name.', true); return; }
    if (!supabaseConfigured()) { landingSetStatus('Supabase is not configured. Add your URL and publishable key to config.js.', true); return; }
    landingSetStatus('Checking team...', false);
    try {
      const row = await fetchTeamRow(code);
      if (!row) {
        landingSetStatus('Team "' + code + '" was not found. Check the name, or create it with the admin password.', true);
        $('landing-members').hidden = true;
        return;
      }
      landingSetStatus('Team found. Select who you are.', false);
      renderLandingMembers(row);
    } catch (e) {
      landingSetStatus(e.message || 'Could not check team.', true);
    }
  }

  async function handleLandingCreateTeam() {
    landingSetStatus('', false);
    const code = normalizeTeamCode($('landing-team-code').value);
    $('landing-team-code').value = code;
    const password = String(($('landing-admin-password').value || ''));
    if (!code) { landingSetStatus('Enter a team name.', true); return; }
    if (password !== ADMIN_PASSWORD) { landingSetStatus('Admin password is required to create a team.', true); return; }
    if (!supabaseConfigured()) { landingSetStatus('Supabase is not configured. Add your URL and publishable key to config.js.', true); return; }
    landingSetStatus('Creating team...', false);
    try {
      const existing = await fetchTeamRow(code);
      if (existing) {
        landingSetStatus('That team already exists. Use "Open team" instead.', true);
        renderLandingMembers(existing);
        return;
      }
      shared.teamCode = code;
      shared.enabled = true;
      shared.role = 'captain';
      shared.playerKey = '';
      const payload = {
        team_code: code,
        format: state.format,
        factions: [...state.factions],
        scale: JSON.parse(JSON.stringify(state.scale)),
        my_team: JSON.parse(JSON.stringify(state.myTeam)),
        opp_team: JSON.parse(JSON.stringify(state.oppTeam)),
        updated_at: new Date().toISOString()
      };
      await sbFetch('teams', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: JSON.stringify(payload)
      });
      shared.lastTeamHash = sharedHash([payload.format, payload.factions, payload.scale, payload.my_team, payload.opp_team, tsKey(payload.updated_at)]);
      const row = await fetchTeamRow(code);
      landingSetStatus('Team created. Select who you are.', false);
      renderLandingMembers(row || { team_code: code, format: state.format, my_team: state.myTeam });
      renderSharedPanel();
    } catch (e) {
      // reset partial shared state on failure
      if (!shared.ready) {
        shared.enabled = false;
        shared.teamCode = '';
        shared.role = 'local';
        shared.playerKey = '';
      }
      landingSetStatus(e.message || 'Could not create team.', true);
    }
  }

  function bindLandingEvents() {
    const openBtn = $('landing-open-btn');
    if (!openBtn) return;
    openBtn.addEventListener('click', () => { handleLandingOpenTeam(); });
    $('landing-create-btn').addEventListener('click', () => {
      const panel = $('landing-create-panel');
      panel.hidden = !panel.hidden;
      if (!panel.hidden) $('landing-admin-password').focus();
    });
    $('landing-create-confirm-btn').addEventListener('click', () => { handleLandingCreateTeam(); });
    $('landing-local-btn').addEventListener('click', () => {
      closeLandingModal();
      showView('player-view');
    });
    $('landing-team-code').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); handleLandingOpenTeam(); }
    });
    $('landing-admin-password').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); handleLandingCreateTeam(); }
    });
    $('landing-member-list').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-landing-role]');
      if (!btn) return;
      const role = btn.getAttribute('data-landing-role');
      const playerKey = btn.getAttribute('data-landing-player') || '';
      const code = normalizeTeamCode($('landing-team-code').value);
      if (!code) { landingSetStatus('Enter a team name first.', true); return; }
      landingSetStatus('Opening...', false);
      try {
        await connectSharedTeam(code, role === 'captain' ? 'captain' : 'player', playerKey);
      } catch (err) {
        landingSetStatus(err.message || 'Could not open team.', true);
      }
    });
  }

  function readSharedParams() {
    const params = new URLSearchParams(location.search);
    shared.teamCode = normalizeTeamCode(params.get('team') || SUPABASE.teamCode || getLastTeamCode());
    if (!shared.teamCode) {
      shared.enabled = false;
      shared.role = 'local';
      return;
    }
    // Only auto-connect when URL/config explicitly provided a team.
    const explicitTeam = normalizeTeamCode(params.get('team') || SUPABASE.teamCode || '');
    if (!explicitTeam) {
      shared.teamCode = getLastTeamCode();
      shared.enabled = false;
      shared.role = 'local';
      return;
    }
    setLastTeamCode(shared.teamCode);
    if (!supabaseConfigured()) {
      shared.enabled = false;
      shared.role = 'local';
      setSharedMessage('A team link was opened, but Supabase is not configured. Add your URL and anon key to config.js.', true);
      return;
    }
    shared.enabled = true;
    shared.playerKey = (params.get('player') || '').trim();
    shared.role = (!shared.playerKey || params.get('role') === 'captain') ? 'captain' : 'player';
    if (shared.role === 'player') {
      state.activePlayerSlot = slotFromPlayerKey(shared.playerKey);
    }
  }

  function applyTeamRow(row) {
    if (!row) return;
    shared.suppressWrites = true;
    state.format = row.format === 8 ? 8 : 5;
    if (Array.isArray(row.factions) && row.factions.length > 0) {
      state.factions = row.factions.map(f => String(f || '').trim()).filter(Boolean);
    }
    state.scale = normalizeScale(row.scale);
    state.myTeam = normalizeTeam(row.my_team, state.format, 'A');
    state.oppTeam = normalizeTeam(row.opp_team, state.format, 'B', true);
    clampSlot();
    if (shared.role === 'player') state.activePlayerSlot = slotFromPlayerKey(shared.playerKey);
    touch();
    shared.suppressWrites = false;
  }

  async function loadSharedTeam(silent) {
    if (!shared.enabled) return;
    try {
      const rows = await sbFetch('teams?select=*&team_code=eq.' + encodeURIComponent(shared.teamCode));
      const row = rows && rows[0];
      if (!row) {
        if (shared.role === 'captain') await publishSharedTeam(true);
        return;
      }
      const h = sharedHash([row.format, row.factions, row.scale, row.my_team, row.opp_team, tsKey(row.updated_at)]);
      if (h === shared.lastTeamHash) return;
      if (userIsEditing()) return;
      shared.lastTeamHash = h;
      applyTeamRow(row);
      if (!silent) setSharedStatus('Team loaded');
      renderAll();
    } catch (e) {
      if (!silent) setSharedStatus('Load failed', true);
      console.warn('Shared team load failed', e);
    }
  }

  // Players load their own row (read/write) and every teammate's row (read-only),
  // so the Team matrix tab can show the whole team.
  async function loadSharedPlayer(silent) {
    if (!shared.enabled || shared.role !== 'player') return;
    try {
      const rows = await sbFetch('player_matrices?select=*&team_code=eq.' + encodeURIComponent(shared.teamCode));
      const ownKey = shared.playerKey;
      const own = (rows || []).find(r => r.player_key === ownKey);
      const others = (rows || []).filter(r => r.player_key !== ownKey);
      const ownSlot = slotFromPlayerKey(ownKey);
      let changed = false;

      if (own) {
        const h = sharedHash([own.player_name, own.army, own.matrix, tsKey(own.updated_at)]);
        // Never overwrite edits that haven't reached the database yet; try again next poll.
        if (h !== shared.lastPlayerHash && !hasPendingWrites() && !userIsEditing()) {
          shared.lastPlayerHash = h;
          shared.suppressWrites = true;
          if (own.player_name) state.myTeam[ownSlot].name = own.player_name;
          if (own.army) state.myTeam[ownSlot].army = own.army;
          state.matrices[ownSlot] = sanitizeMatrix(own.matrix);
          changed = true;
        }
      }

      const oh = sharedHash(others);
      if (oh !== shared.lastOthersHash && !userIsEditing()) {
        shared.lastOthersHash = oh;
        shared.suppressWrites = true;
        others.forEach(row => {
          const slot = slotFromPlayerKey(row.player_key);
          if (slot < 0 || slot >= state.myTeam.length || slot === ownSlot) return;
          if (row.player_name) state.myTeam[slot].name = row.player_name;
          if (row.army) state.myTeam[slot].army = row.army;
          state.matrices[slot] = sanitizeMatrix(row.matrix);
        });
        changed = true;
      }

      if (changed) {
        touch();
        shared.suppressWrites = false;
        renderAll();
        if (!silent) setSharedStatus('Matrix loaded');
      }
    } catch (e) {
      if (!silent) setSharedStatus('Load failed', true);
      console.warn('Shared player load failed', e);
    } finally {
      shared.suppressWrites = false;
    }
  }

  async function refreshSharedPlayers(silent) {
    if (!shared.enabled || shared.role !== 'captain') return;
    try {
      const rows = await sbFetch('player_matrices?select=*&team_code=eq.' + encodeURIComponent(shared.teamCode));
      const h = sharedHash(rows || []);
      if (h === shared.lastPlayersHash) return;
      if (userIsEditing()) return;
      shared.lastPlayersHash = h;
      shared.suppressWrites = true;
      (rows || []).forEach(row => {
        const slot = slotFromPlayerKey(row.player_key);
        if (slot < 0 || slot >= state.format) return;
        if (isSlotPending(slot)) return; // local edit not saved yet: keep it
        if (row.player_name) state.myTeam[slot].name = row.player_name;
        if (row.army) state.myTeam[slot].army = row.army;
        state.matrices[slot] = sanitizeMatrix(row.matrix);
      });
      touch();
      shared.suppressWrites = false;
      renderAll();
      if (!silent) setSharedStatus('Updated ' + new Date().toLocaleTimeString());
    } catch (e) {
      if (!silent) setSharedStatus('Sync failed', true);
      console.warn('Shared players refresh failed', e);
    } finally {
      shared.suppressWrites = false;
    }
  }

  async function upsertSharedPlayerSlot(slot, silent, keepalive) {
    if (!shared.enabled) return;
    const key = playerKeyForSlot(slot);
    const p = state.myTeam[slot] || {};
    const payload = {
      team_code: shared.teamCode,
      player_key: key,
      player_name: p.name || '',
      army: p.army || '',
      matrix: sanitizeMatrix(getMatrix(slot)),
      updated_at: new Date().toISOString()
    };
    await sbFetch('player_matrices', {
      method: 'POST',
      prefer: 'resolution=merge-duplicates,return=minimal',
      body: JSON.stringify(payload),
      keepalive: !!keepalive
    });
    if (shared.role === 'player' && key === (shared.playerKey || playerKeyForSlot(state.activePlayerSlot))) {
      shared.lastPlayerHash = sharedHash([payload.player_name, payload.army, payload.matrix, tsKey(payload.updated_at)]);
    }
    if (!silent) setSharedStatus('Synced ' + new Date().toLocaleTimeString());
  }

  // Sends every edited slot to the database. A slot stays "dirty" until its write succeeds,
  // so failed writes are retried and background refreshes can't overwrite unsaved edits.
  async function flushSharedWrites(opts) {
    if (shared.writing) return;
    clearTimeout(shared.writeTimer); shared.writeTimer = null;
    clearTimeout(shared.retryTimer); shared.retryTimer = null;
    if (!shared.enabled || !hasPendingWrites()) return;
    shared.writing = true;
    let failed = false;
    try {
      let rounds = 0;
      while (hasPendingWrites() && !failed && rounds++ < 5) {
        const snapshot = Object.assign({}, shared.dirty);
        for (const key of Object.keys(snapshot)) {
          const slot = Number(key);
          if (!(slot >= 0 && slot < state.myTeam.length)) { delete shared.dirty[key]; continue; }
          try {
            await upsertSharedPlayerSlot(slot, true, opts && opts.keepalive);
            if (shared.dirty[key] === snapshot[key]) delete shared.dirty[key];
          } catch (e) {
            failed = true;
            console.warn('Shared write failed', e);
            break;
          }
        }
      }
    } finally {
      shared.writing = false;
    }
    if (failed) {
      setSharedStatus('Sync failed, retrying', true);
      shared.retryTimer = setTimeout(flushSharedWrites, 5000);
    } else if (hasPendingWrites()) {
      shared.writeTimer = setTimeout(flushSharedWrites, 300);
    } else {
      setSharedStatus('Synced ' + new Date().toLocaleTimeString());
    }
  }

  function flushPendingNow() {
    if (shared.enabled && hasPendingWrites() && !shared.writing) flushSharedWrites({ keepalive: true });
    if (shared.enabled && Object.keys(trackerSync.dirty).length && !trackerSync.writing) flushTrackerGames({ keepalive: true });
  }

  async function publishSharedTeam(silent) {
    if (!shared.enabled) return;
    const payload = {
      team_code: shared.teamCode,
      format: state.format,
      factions: [...state.factions],
      scale: JSON.parse(JSON.stringify(state.scale)),
      my_team: JSON.parse(JSON.stringify(state.myTeam)),
      opp_team: JSON.parse(JSON.stringify(state.oppTeam)),
      updated_at: new Date().toISOString()
    };
    try {
      await sbFetch('teams', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: JSON.stringify(payload)
      });
      shared.lastTeamHash = sharedHash([payload.format, payload.factions, payload.scale, payload.my_team, payload.opp_team, tsKey(payload.updated_at)]);
      if (!silent) {
        setSharedStatus('Published');
        setSharedMessage('Rosters published. Send a player link from the list below.', false);
        renderSharedPanel();
      }
    } catch (e) {
      if (!silent) {
        setSharedStatus('Publish failed', true);
        setSharedMessage(e.message, true);
      }
      console.warn('Shared team publish failed', e);
    }
  }

  async function uploadSharedMatrices(silent) {
    if (!shared.enabled || shared.role !== 'captain') return;
    let uploaded = 0;
    for (let i = 0; i < state.myTeam.length; i++) {
      const m = getMatrix(i);
      const hasRatings = Object.values(m).some(v => v && (v.rating || (v.notes && v.notes.trim())));
      if (!hasRatings) continue;
      await upsertSharedPlayerSlot(i, true);
      uploaded++;
    }
    if (!silent) {
      setSharedStatus('Matrices uploaded');
      setSharedMessage(uploaded > 0
        ? 'Uploaded ' + uploaded + ' player matrix/matrices to the shared team.'
        : 'No filled player matrices found to upload.', uploaded === 0);
      renderSharedPanel();
    }
    return uploaded;
  }

  function startSharedPolling() {
    if (!shared.enabled) return;
    clearInterval(shared.pollTimer);
    shared.pollTimer = setInterval(() => {
      if (hasPendingWrites() && !shared.writing) flushSharedWrites();
      if (Object.keys(trackerSync.dirty).length && !trackerSync.writing) flushTrackerGames();
      if (document.hidden) return;
      if (shared.role === 'captain') { refreshSharedPlayers(true); pullTrackerCaptain(); }
      else { loadSharedTeam(true); loadSharedPlayer(true); pullTrackerPlayer(); }
    }, 6000);
    if (shared.role === 'captain') { queueTrackerSync(); pullTrackerCaptain(); }
    else pullTrackerPlayer();
  }

  function queueSharedWrite() {
    if (!shared.enabled || shared.suppressWrites) return;
    if (shared.role === 'player') markSlotDirty(slotFromPlayerKey(shared.playerKey));
    else if (shared.role !== 'captain') return;
    if (!hasPendingWrites()) return;
    clearTimeout(shared.writeTimer);
    setSharedStatus('Saving...');
    shared.writeTimer = setTimeout(flushSharedWrites, 500);
  }

  function queueSharedPublish() {
    if (!shared.enabled || shared.role !== 'captain' || shared.suppressWrites) return;
    clearTimeout(shared.publishTimer);
    shared.publishTimer = setTimeout(() => publishSharedTeam(true), 700);
  }

  function sharedLinksHtml() {
    if (!shared.enabled) return '<p class="data-note">Enter a team code and connect to generate player links.</p>';
    const base = teamBaseUrl();
    const params = 'team=' + encodeURIComponent(shared.teamCode);
    const captainUrl = base + '?' + params + '&role=captain';
    let html = '<div class="shared-link"><span class="shared-link-name">Captain</span><code>' + esc(captainUrl) + '</code>' +
      '<button class="btn btn-ghost btn-small" type="button" data-copy-link="' + esc(captainUrl) + '">Copy</button></div>';
    for (let i = 0; i < state.format; i++) {
      const key = playerKeyForSlot(i);
      const url = base + '?' + params + '&player=' + encodeURIComponent(key);
      const p = state.myTeam[i] || {};
      const name = p.name || ('Player ' + (i + 1));
      html += '<div class="shared-link"><span class="shared-link-name">' + esc(name) + ' (Slot ' + (i + 1) + ')</span><code>' + esc(url) + '</code>' +
        '<button class="btn btn-ghost btn-small" type="button" data-copy-link="' + esc(url) + '">Copy</button></div>';
    }
    return html;
  }

  function renderSharedPanel() {
    const codeInput = $('shared-team-code');
    if (!codeInput) return;
    if (!codeInput.value) codeInput.value = shared.teamCode;
    const status = shared.enabled ? (shared.ready ? 'Connected' : 'Connecting...') : 'Local browser only';
    setSharedStatus(status, shared.messageIsError);
    const el = $('shared-message');
    if (el) {
      el.textContent = shared.message || (shared.enabled
        ? (shared.role === 'captain'
            ? 'Captain mode: player matrices sync into this browser automatically.'
            : 'Player mode: ' + shared.playerKey + '. Your ratings sync automatically.')
        : 'Add Supabase settings to config.js, then choose a team code and connect.');
      el.className = 'data-note ' + (shared.messageIsError ? 'error' : 'success');
    }
    $('shared-links').innerHTML = sharedLinksHtml();
    $('shared-publish-btn').disabled = !shared.enabled || shared.role !== 'captain';
    const uploadBtn = $('shared-upload-matrices-btn');
    if (uploadBtn) uploadBtn.disabled = !shared.enabled || shared.role !== 'captain';
    $('shared-connect-btn').textContent = shared.enabled ? 'Reconnect' : 'Connect / open team';
  }

  function bindSharedEvents() {
    const connect = $('shared-connect-btn');
    if (!connect) return;
    connect.addEventListener('click', () => {
      const code = ($('shared-team-code').value || '').trim().toLowerCase().replace(/[^a-z0-9-_]+/g, '-');
      if (!code) { setSharedMessage('Enter a team code.', true); return; }
      if (!supabaseConfigured()) {
        setSharedMessage('Add supabaseUrl and supabaseAnonKey to config.js first.', true);
        return;
      }
      shared.teamCode = code;
      shared.enabled = true;
      shared.role = 'captain';
      shared.playerKey = '';
      shared.ready = false;
      shared.lastPlayersHash = '';
      shared.lastPlayerHash = '';
    shared.lastOthersHash = '';
      shared.lastTeamHash = '';
      setSharedMessage('', false);
      try {
        const url = new URL(location.href);
        url.searchParams.set('team', code);
        url.searchParams.set('role', 'captain');
        url.searchParams.delete('player');
        history.replaceState(null, '', url.toString());
      } catch (e) { /* file URLs may disallow history changes */ }
      renderSharedPanel();
      (async () => {
        await loadSharedTeam(false);
        await publishSharedTeam(false);
        await refreshSharedPlayers(false);
        shared.ready = true;
        startSharedPolling();
        setSharedStatus('Connected');
        renderAll();
        renderSharedPanel();
      })();
    });

    $('shared-publish-btn').addEventListener('click', () => publishSharedTeam(false));
    $('shared-upload-matrices-btn').addEventListener('click', () => uploadSharedMatrices(false).catch(e => {
      setSharedStatus('Upload failed', true);
      setSharedMessage(e.message, true);
    }));
    $('shared-links').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-copy-link]');
      if (!btn) return;
      copyText(btn.getAttribute('data-copy-link'));
      setSharedMessage('Link copied.', false);
    });
  }

  function getScaleById(id) { return state.scale.find(r => r.id === id) || null; }
  function scoreForRating(id) {
    if (!id) return 0;
    const r = getScaleById(id);
    return r ? r.score : 0;
  }
  function ratingLabel(id) {
    const r = getScaleById(id);
    return r ? r.label : 'Unrated';
  }
  function ratingClass(id) {
    const r = getScaleById(id);
    return r ? r.className : 'unknown';
  }

  function getMatrix(slot) {
    if (!state.matrices[slot]) state.matrices[slot] = {};
    return state.matrices[slot];
  }
  function getMatrixEntry(slot, faction) {
    const m = getMatrix(slot);
    if (!m[faction]) m[faction] = { rating: '', notes: '' };
    return m[faction];
  }
  function countRated(slot) {
    const m = getMatrix(slot);
    let n = 0;
    for (const f of state.factions) { if (m[f] && m[f].rating) n++; }
    return n;
  }

  function ensureFactionInAllMatrices(faction) {
    // no-op: we lazily create entries
  }

  function clampSlot() {
    if (state.activePlayerSlot < 0) state.activePlayerSlot = 0;
    if (state.activePlayerSlot >= state.format) state.activePlayerSlot = state.format - 1;
  }

  function setFormat(n) {
    const newN = (n === 8 ? 8 : 5);
    if (newN === state.format) return;
    const old = state.format;
    state.format = newN;
    state.myTeam = normalizeTeam(state.myTeam, newN, 'A');
    state.oppTeam = normalizeTeam(state.oppTeam, newN, 'B', true);
    clampSlot();
    // matrices for extra slots just remain (harmless) / missing ones created lazily
    resetSimulator();
    touch();
    renderAll();
  }
  // -------------------- Navigation --------------------
  const VIEW_META = {
    'player-view': {
      kicker: 'Player view',
      title: 'Your matchup matrix',
      subtitle: 'Rate how your army fares into the field. Your captain uses this for pairings.'
    },
    'captain-view': {
      kicker: 'Captain view',
      title: 'Team dashboard',
      subtitle: 'See every player\'s matrix against the opposing roster and spot gaps before pairings.'
    },
    'tracker-view': {
      kicker: 'Captain tool',
      title: 'Game tracker',
      subtitle: 'Track each round\'s games out of 20, starting from your matrix predictions, and see where the match is heading.'
    },
    'simulator-view': {
      kicker: 'Captain tool',
      title: 'Pairing simulator',
      subtitle: 'Practice WTC-style defender/attacker pairings using your team\'s matrix scores.'
    },
    'setup-view': {
      kicker: 'Setup',
      title: 'Teams and format',
      subtitle: 'Configure 5-man or 8-man rosters, factions, and import/export data.'
    }
  };

  const MY_GAME_META = {
    kicker: 'Live game',
    title: 'My game',
    subtitle: 'Track your game turn by turn. Your captain sees every update live.'
  };

  const TEAM_MATRIX_META = {
    kicker: 'Team view',
    title: 'Team matrix',
    subtitle: 'See every teammate\'s matrix against the opposing roster or the full faction list.'
  };

  // Players see the captain dashboard as a read-only "Team matrix" tab (no overview cards).
  function isTeamViewer() { return !!(shared.enabled && shared.role === 'player'); }
  function applyRoleUI() {
    const viewer = isTeamViewer();
    const cv = $('captain-view');
    if (cv) cv.classList.toggle('role-player', viewer);
    const lab = document.querySelector('.nav-item[data-view="captain-view"] .nav-label');
    const desc = document.querySelector('.nav-item[data-view="captain-view"] .nav-desc');
    if (lab) lab.textContent = viewer ? 'Team matrix' : 'Captain dashboard';
    if (desc) desc.textContent = viewer ? 'Whole team vs opponents' : 'Team overview';
    const tn = document.querySelector('.nav-item[data-view="tracker-view"]');
    const tl = tn && tn.querySelector('.nav-label'), td = tn && tn.querySelector('.nav-desc');
    if (tl) tl.textContent = viewer ? 'My game' : 'Game tracker';
    if (td) td.textContent = viewer ? 'Live, shared with captain' : 'Round results';
    const tv = $('tracker-view');
    if (tv) tv.classList.toggle('role-player', viewer);
  }

  function showView(viewId) {
    if (viewId !== 'captain-view' && captainFs.on) setCaptainFullscreen(false);
    applyRoleUI();
    document.querySelectorAll('.view').forEach(v => v.classList.toggle('active', v.id === viewId));
    document.querySelectorAll('.nav-item').forEach(btn => btn.classList.toggle('active', btn.dataset.view === viewId));
    const meta = (viewId === 'captain-view' && isTeamViewer()) ? TEAM_MATRIX_META
      : (viewId === 'tracker-view' && isTeamViewer()) ? MY_GAME_META
      : (VIEW_META[viewId] || VIEW_META['player-view']);
    $('page-kicker').textContent = meta.kicker;
    $('page-title').textContent = meta.title;
    $('page-subtitle').textContent = meta.subtitle;
    // render on demand
    if (viewId === 'captain-view') renderCaptain();
    if (viewId === 'tracker-view') renderTracker();
    if (viewId === 'simulator-view') { renderSimulator(); renderOptimizerEmpty(); }
    if (viewId === 'setup-view') renderSetup();
    if (viewId === 'player-view') renderPlayer();
  }

  // -------------------- Player view --------------------
  function renderPlayer() {
    clampSlot();
    renderPlayerIdentity();
    renderLegend();
    renderPlayerMatrix();
  }

  function renderPlayerIdentity() {
    const slotSel = $('player-slot-select');
    slotSel.disabled = shared.enabled && shared.role === 'player';
    slotSel.innerHTML = '';
    for (let i = 0; i < state.format; i++) {
      const p = state.myTeam[i];
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = `Slot ${i + 1}: ${p.name || ('Player ' + (i+1))}`;
      if (i === state.activePlayerSlot) opt.selected = true;
      slotSel.appendChild(opt);
    }

    const p = state.myTeam[state.activePlayerSlot];
    $('player-name-input').value = p.name || '';
    renderArmySelect($('player-army-select'), p.army, true);
    $('matrix-owner-label').textContent = `— ${p.name || ('Player ' + (state.activePlayerSlot+1))}`;
  }

  function renderArmySelect(selectEl, value, includeBlank) {
    const current = value || '';
    selectEl.innerHTML = '';
    if (includeBlank) {
      const o = document.createElement('option');
      o.value = '';
      o.textContent = 'Select an army...';
      selectEl.appendChild(o);
    }
    // Ensure current value exists as an option even if not in faction list
    const factions = [...state.factions];
    if (current && !factions.includes(current)) factions.unshift(current);
    for (const f of factions) {
      const o = document.createElement('option');
      o.value = f;
      o.textContent = f;
      if (f === current) o.selected = true;
      selectEl.appendChild(o);
    }
  }

  function renderLegend() {
    const el = $('legend-display');
    el.innerHTML = state.scale.map(r => {
      const scoreStr = (r.score > 0 ? '+' : '') + r.score;
      return `
        <div class="legend-item">
          <span class="legend-swatch" style="background:${swatchColor(r.className)}; border-color:${swatchBorder(r.className)}"></span>
          <span class="legend-name">${esc(r.label)}</span>
          <span class="legend-score">${esc(scoreStr)}</span>
        </div>`;
    }).join('');
  }

  function swatchColor(cls) {
    const map = { booyah: 'var(--r-booyah-bg)', good:'var(--r-good-bg)', draw:'var(--r-draw-bg)', bad:'var(--r-bad-bg)', volatile:'var(--r-volatile-bg)' };
    return map[cls] || '#eee';
  }
  function swatchBorder(cls) {
    const map = { booyah: 'var(--r-booyah-border)', good:'var(--r-good-border)', draw:'var(--r-draw-border)', bad:'var(--r-bad-border)', volatile:'var(--r-volatile-border)' };
    return map[cls] || '#ccc';
  }

  function renderPlayerMatrix() {
    const slot = state.activePlayerSlot;
    const filter = ($('matrix-filter').value || '').trim().toLowerCase();
    const tbody = $('player-matrix-body');
    const unratedOnly = !!($('matrix-unrated-only') && $('matrix-unrated-only').checked);
    const m = getMatrix(slot);
    const factions = state.factions.filter(f =>
      (!filter || f.toLowerCase().includes(filter)) &&
      (!unratedOnly || !(m[f] && m[f].rating))
    );

    tbody.innerHTML = factions.map(faction => {
      const entry = m[faction] || { rating: '', notes: '' };
      const rating = entry.rating || '';
      const score = rating ? scoreForRating(rating) : '';
      const scoreStr = score === '' ? '—' : ((score > 0 ? '+' : '') + score);
      const scoreClass = score === '' ? '' : (score > 0 ? 'pos' : (score < 0 ? 'neg' : ''));
      const selClass = rating ? 'rating-' + ratingClass(rating) : '';

      const options = ['<option value="">— Unrated —</option>'].concat(
        state.scale.map(r => `<option value="${esc(r.id)}" ${r.id === rating ? 'selected' : ''}>${esc(r.label)}</option>`)
      ).join('');

      return `
        <tr data-faction="${esc(faction)}">
          <td class="col-army">
            <div class="army-name">${esc(faction)}</div>
          </td>
          <td class="col-rating">
            <select class="rating-select ${selClass}" data-action="rating" data-faction="${esc(faction)}">
              ${options}
            </select>
          </td>
          <td class="col-score"><span class="score-cell ${scoreClass}" data-score-for="${esc(faction)}">${esc(scoreStr)}</span></td>
          <td class="col-notes">
            <input class="note-input" data-action="note" data-faction="${esc(faction)}" type="text" placeholder="Add note..." value="${esc(entry.notes || '')}" />
          </td>
        </tr>`;
    }).join('');

    if (factions.length === 0) {
      const msg = unratedOnly
        ? (filter ? `No unrated factions match "${filter}".` : 'Every army is rated for this player.')
        : `No factions match "${filter}".`;
      tbody.innerHTML = `<tr><td colspan="4" class="empty-state">${esc(msg)}</td></tr>`;
    }
    updateMatrixProgress();
  }

  function updateMatrixProgress() {
    const countEl = $('matrix-progress-count');
    const fillEl = $('matrix-progress-fill');
    if (!countEl || !fillEl) return;
    const total = state.factions.length;
    const rated = countRated(state.activePlayerSlot);
    const pct = total === 0 ? 0 : Math.round((rated / total) * 100);
    countEl.textContent = rated + ' of ' + total + ' rated';
    fillEl.style.width = pct + '%';
  }
  // -------------------- Player events --------------------
  function bindPlayerEvents() {
    $('player-slot-select').addEventListener('change', (e) => {
      state.activePlayerSlot = Number(e.target.value) || 0;
      touch();
      renderPlayer();
    });

    $('player-name-input').addEventListener('input', (e) => {
      const p = state.myTeam[state.activePlayerSlot];
      p.name = e.target.value;
      // update slot label without full re-render
      const opt = $('player-slot-select').options[state.activePlayerSlot];
      if (opt) opt.textContent = `Slot ${state.activePlayerSlot + 1}: ${p.name || ('Player ' + (state.activePlayerSlot+1))}`;
      $('matrix-owner-label').textContent = `— ${p.name || ('Player ' + (state.activePlayerSlot+1))}`;
      touch(state.activePlayerSlot);
    });

    $('player-army-select').addEventListener('change', (e) => {
      const p = state.myTeam[state.activePlayerSlot];
      p.army = e.target.value;
      touch(state.activePlayerSlot);
      // captain/sim use armies
    });

    $('matrix-filter').addEventListener('input', () => renderPlayerMatrix());
    $('matrix-unrated-only').addEventListener('change', () => renderPlayerMatrix());

    $('clear-matrix-btn').addEventListener('click', () => {
      const slot = state.activePlayerSlot;
      if (!confirm('Clear all ratings and notes for this player slot?')) return;
      state.matrices[slot] = {};
      touch(slot);
      renderPlayerMatrix();
    });
    const exportPlayerBtn = document.getElementById('export-player-btn');
    if (exportPlayerBtn) exportPlayerBtn.addEventListener('click', exportCurrentPlayer);


    $('player-matrix-body').addEventListener('change', (e) => {
      const t = e.target;
      const faction = t.getAttribute('data-faction');
      if (!faction) return;
      const slot = state.activePlayerSlot;
      const entry = getMatrixEntry(slot, faction);
      if (t.getAttribute('data-action') === 'rating') {
        entry.rating = t.value;
        // update row styling/score
        const row = t.closest('tr');
        t.className = 'rating-select ' + (entry.rating ? 'rating-' + ratingClass(entry.rating) : '');
        const scoreCell = row.querySelector('[data-score-for]');
        const score = entry.rating ? scoreForRating(entry.rating) : '';
        scoreCell.textContent = score === '' ? '—' : ((score > 0 ? '+' : '') + score);
        scoreCell.className = 'score-cell ' + (score === '' ? '' : (score > 0 ? 'pos' : (score < 0 ? 'neg' : '')));
        updateMatrixProgress();
        touch(slot);
      }
    });

    $('player-matrix-body').addEventListener('input', (e) => {
      const t = e.target;
      const faction = t.getAttribute('data-faction');
      if (!faction) return;
      if (t.getAttribute('data-action') === 'note') {
        const entry = getMatrixEntry(state.activePlayerSlot, faction);
        entry.notes = t.value;
        touch(state.activePlayerSlot);
      }
    });
  }
  // -------------------- Captain view --------------------
  function renderCaptain() {
    renderCaptainCards();
    renderCaptainMatrix();
    if ($('player-detail-modal').classList.contains('open')) renderPlayerDetail();
  }

  function renderCaptainCards() {
    const wrap = $('captain-team-cards');
    const total = state.factions.length;
    wrap.innerHTML = state.myTeam.map((p, i) => {
      const rated = countRated(i);
      const pct = total === 0 ? 0 : Math.round((rated / total) * 100);
      return `
        <div class="team-card" data-slot="${i}" role="button" tabindex="0" aria-label="View ${esc(p.name || ('Player ' + (i+1)))} matrix">
          <div class="team-card-header">
            <div>
              <p class="team-card-slot">Slot ${i + 1}</p>
              <p class="team-card-name">${esc(p.name || ('Player ' + (i+1)))}</p>
              <p class="team-card-army">${esc(p.army || 'No army selected')}</p>
            </div>
            <div class="team-card-count">${rated}/${total}</div>
          </div>
          <div class="coverage-bar"><div class="coverage-bar-fill" style="width:${pct}%"></div></div>
          <p class="team-card-meta">${pct}% of factions rated</p>
          <p class="team-card-hint">View matrix ›</p>
        </div>`;
    }).join('');
  }

  function renderCaptainMatrix() {
    const table = $('captain-matrix-table');
    const mode = $('captain-opponent-team').value;
    const oppArmies = mode === 'all'
      ? [...state.factions]
      : getOpponentArmies();

    const titleEl = $('captain-matrix-title');
    if (titleEl) titleEl.textContent = mode === 'all' ? 'Team matrix vs. all factions' : 'Team matrix vs. opponent roster';
    const visibleCols = oppArmies.filter(a => !captainFs.cols.has(a));
    const visibleRows = state.myTeam.map((p, i) => i).filter(i => !captainFs.rows.has(i));
    const tip = (text) => captainFs.on ? ` title="${text}"` : '';

    // Header
    let thead = '<thead><tr><th class="row-head">Player</th>';
    for (const a of visibleCols) {
      thead += `<th data-hide-col="${esc(a)}"${tip('Tap to hide this army')}>${esc(a)}</th>`;
    }
    thead += '</tr></thead>';

    // Body
    let tbody = '<tbody>';
    for (const i of visibleRows) {
      const p = state.myTeam[i];
      tbody += `<tr>`;
      tbody += `<td class="row-head" data-hide-row="${i}"${tip('Tap to hide this player')}>${esc(p.name || ('Player ' + (i+1)))}<span class="row-sub">${esc(p.army || 'No army')}</span></td>`;
      const m = getMatrix(i);
      for (const a of visibleCols) {
        const entry = m[a];
        const rating = entry ? entry.rating : '';
        if (!rating) {
          tbody += `<td><span class="cell-pill cell-unknown">—</span></td>`;
        } else {
          const cls = ratingClass(rating);
          const label = shortLabel(rating);
          tbody += `<td><span class="cell-pill cell-${esc(cls)}" title="${esc(ratingLabel(rating))}">${esc(label)}</span></td>`;
        }
      }
      tbody += `</tr>`;
    }
    if (visibleRows.length === 0 || visibleCols.length === 0) {
      tbody += `<tr><td class="empty-state" colspan="${visibleCols.length + 1}">Everything in this view is hidden. Use Show all above.</td></tr>`;
    }
    tbody += '</tbody>';

    table.innerHTML = thead + tbody;
    renderCaptainHideBar();
  }

  function renderCaptainHideBar() {
    const bar = $('captain-hide-bar');
    if (!bar) return;
    if (!captainFs.on) { bar.hidden = true; bar.innerHTML = ''; return; }
    const rows = [...captainFs.rows].sort((a, b) => a - b);
    const cols = [...captainFs.cols];
    let html = '<span class="hide-hint">Tap a player or army name to hide its row or column.</span>';
    for (const i of rows) {
      const p = state.myTeam[i] || {};
      const name = p.name || ('Player ' + (i + 1));
      html += `<button type="button" class="hide-chip" data-unhide-row="${i}" aria-label="Show ${esc(name)}">${esc(name)} <span aria-hidden="true">×</span></button>`;
    }
    for (const a of cols) {
      html += `<button type="button" class="hide-chip" data-unhide-col="${esc(a)}" aria-label="Show ${esc(a)}">${esc(a)} <span aria-hidden="true">×</span></button>`;
    }
    if (rows.length || cols.length) {
      html += '<button type="button" class="btn btn-ghost btn-small" data-unhide-all>Show all</button>';
    }
    bar.innerHTML = html;
    bar.hidden = false;
  }

  function setCaptainFullscreen(on) {
    captainFs.on = !!on;
    if (!captainFs.on) { captainFs.rows.clear(); captainFs.cols.clear(); }
    const panel = $('captain-matrix-panel');
    const btn = $('captain-fullscreen-btn');
    if (panel) panel.classList.toggle('is-fullscreen', captainFs.on);
    document.body.classList.toggle('has-fullscreen-panel', captainFs.on);
    if (btn) {
      btn.textContent = captainFs.on ? 'Exit fullscreen' : 'Fullscreen';
      btn.setAttribute('aria-pressed', captainFs.on ? 'true' : 'false');
    }
    renderCaptainMatrix();
    if (panel) {
      const wrap = panel.querySelector('.matrix-table-wrap');
      if (wrap) { wrap.scrollTop = 0; wrap.scrollLeft = 0; }
    }
  }

  function bindCaptainFullscreen() {
    const btn = $('captain-fullscreen-btn');
    const panel = $('captain-matrix-panel');
    if (!btn || !panel) return;
    btn.addEventListener('click', () => setCaptainFullscreen(!captainFs.on));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && captainFs.on) setCaptainFullscreen(false);
    });
    panel.addEventListener('click', (e) => {
      if (!captainFs.on) return;
      if (e.target.closest('[data-unhide-all]')) {
        captainFs.rows.clear(); captainFs.cols.clear();
        renderCaptainMatrix(); return;
      }
      const ur = e.target.closest('[data-unhide-row]');
      if (ur) { captainFs.rows.delete(Number(ur.getAttribute('data-unhide-row'))); renderCaptainMatrix(); return; }
      const uc = e.target.closest('[data-unhide-col]');
      if (uc) { captainFs.cols.delete(uc.getAttribute('data-unhide-col')); renderCaptainMatrix(); return; }
      const hr = e.target.closest('[data-hide-row]');
      if (hr) { captainFs.rows.add(Number(hr.getAttribute('data-hide-row'))); renderCaptainMatrix(); return; }
      const hc = e.target.closest('[data-hide-col]');
      if (hc) { captainFs.cols.add(hc.getAttribute('data-hide-col')); renderCaptainMatrix(); }
    });
  }

  function shortLabel(ratingId) {
    const r = getScaleById(ratingId);
    if (!r) return '—';
    // Shorten common labels
    const map = { booyah: 'Booyah', good: 'Favorable', draw: 'Drawish', bad: 'Bad', volatile: 'Volatile' };
    return map[r.id] || r.label;
  }

  function getOpponentArmies() {
    // Unique armies in opponent roster, preserving order
    const seen = new Set();
    const out = [];
    for (const p of state.oppTeam) {
      const a = (p.army || '').trim();
      if (!a) continue;
      if (!seen.has(a)) { seen.add(a); out.push(a); }
    }
    // if empty, fall back to factions
    return out.length > 0 ? out : state.factions.slice(0, state.format);
  }
  // -------------------- Simulator --------------------
  // sim state (in-memory, not persisted except through matrices)
  const sim = {
    round: 1,
    pairings: [], // { round, aIndex, bIndex, aName,aArmy,bName,bArmy, rating, score }
    aAvailable: [],
    bAvailable: [],
    mode: 'practice',        // 'practice' = you play Team A, AI plays Team B; 'manual' = two captains
    stage: 'defender',       // practice mode step: defender -> offers -> accept
    ai: { defender: null, offers: [], accept: null }
  };

  function roundsForFormat(fmt) { return fmt === 8 ? 3 : 2; } // 5-man: 2 rounds + 1 auto; 8-man: 3 rounds + 2 auto

  function resetSimulator() {
    sim.round = 1;
    sim.pairings = [];
    sim.aAvailable = state.myTeam.map((_, i) => i);
    sim.bAvailable = state.oppTeam.map((_, i) => i);
    sim.stage = 'defender';
    sim.ai = { defender: null, offers: [], accept: null };
    clearSimSelections();
    renderSimulator();
  }
  function resetSimulatorFull() {
    resetSimulator();
  }

  function resetSimRound() {
    sim.stage = 'defender';
    sim.ai = { defender: null, offers: [], accept: null };
    clearSimSelections();
    $('sim-error').textContent = '';
    renderSimulator();
  }

  // AI helpers: scores are always from your (Team A) matrix perspective.
  // Positive = good for you. The AI plays adversarially to minimise your best outcome.
  function aiScore(aIndex, bIndex) {
    const bArmy = (state.oppTeam[bIndex] || {}).army || '';
    const entry = getMatrix(aIndex)[bArmy];
    return entry && entry.rating ? scoreForRating(entry.rating) : 0;
  }

  function pickAiDefender(aAvail, bAvail) {
    // Choose the defender where your best available attacker has the lowest score.
    let best = null, bestVal = Infinity;
    for (const j of bAvail) {
      let worstForAi = -Infinity;
      for (const i of aAvail) worstForAi = Math.max(worstForAi, aiScore(i, j));
      // small random tie-break keeps practice varied
      const val = worstForAi + Math.random() * 0.001;
      if (val < bestVal) { bestVal = val; best = j; }
    }
    return best === null ? bAvail[0] : best;
  }

  function pickAiOffers(aDef, bAvail) {
    // Offer the two attackers that give your defender the lowest scores.
    const ranked = bAvail.slice().sort((x, y) => (aiScore(aDef, x) - aiScore(aDef, y)) + (Math.random() - 0.5) * 0.001);
    return ranked.slice(0, 2);
  }

  function pickAiAccept(aOffers, bDef) {
    // Accept the attacker that is worst for you.
    let best = null, bestVal = Infinity;
    for (const i of aOffers) {
      const val = aiScore(i, bDef) + Math.random() * 0.001;
      if (val < bestVal) { bestVal = val; best = i; }
    }
    return best === null ? aOffers[0] : best;
  }

  function renderSimulator() {
    // keep availability in sync with roster size
    syncSimAvailability();

    $('sim-round-num').textContent = String(sim.round);
    $('sim-round-total').textContent = String(roundsForFormat(state.format));

    renderSimRosters();
    renderSimControls();
    renderPairings();
  }

  function syncSimAvailability() {
    const validA = new Set(state.myTeam.map((_, i) => i));
    const validB = new Set(state.oppTeam.map((_, i) => i));
    sim.aAvailable = sim.aAvailable.filter(i => validA.has(i));
    sim.bAvailable = sim.bAvailable.filter(i => validB.has(i));
    // add any missing (not paired, not available)
    const pairedA = new Set(sim.pairings.map(p => p.aIndex));
    const pairedB = new Set(sim.pairings.map(p => p.bIndex));
    for (let i = 0; i < state.myTeam.length; i++) {
      if (!pairedA.has(i) && !sim.aAvailable.includes(i)) sim.aAvailable.push(i);
    }
    for (let i = 0; i < state.oppTeam.length; i++) {
      if (!pairedB.has(i) && !sim.bAvailable.includes(i)) sim.bAvailable.push(i);
    }
    // if everyone paired, reset
    if (sim.aAvailable.length === 0 && sim.bAvailable.length === 0 && sim.pairings.length === 0) {
      sim.aAvailable = state.myTeam.map((_, i) => i);
      sim.bAvailable = state.oppTeam.map((_, i) => i);
    }
    // recompute round from completed defender rounds (2 pairings each)
    const maxRounds = roundsForFormat(state.format);
    const roundPairs = sim.pairings.filter(p => String(p.roundLabel).startsWith('Round')).length;
    sim.round = Math.min(maxRounds, Math.floor(roundPairs / 2) + 1);
    if (sim.aAvailable.length === 0 && sim.bAvailable.length === 0 && sim.pairings.length > 0) sim.round = maxRounds;
  }

  function renderSimRosters() {
    const pairedA = new Set(sim.pairings.map(p => p.aIndex));
    const pairedB = new Set(sim.pairings.map(p => p.bIndex));
    const defA = $('sim-a-defender').value;
    const defB = $('sim-b-defender').value;

    $('sim-team-a').innerHTML = state.myTeam.map((p, i) => {
      const paired = pairedA.has(i);
      const isDef = String(i) === defA && !paired;
      const status = paired ? 'Paired' : (isDef ? 'Defender' : 'Available');
      return `<div class="sim-player ${paired ? 'is-paired' : ''} ${isDef ? 'is-defender' : ''}">
        <div><span class="sim-player-name">${esc(p.name || ('Player A'+(i+1)))}</span><span class="sim-player-army">${esc(p.army || 'No army')}</span></div>
        <span class="sim-player-status">${status}</span>
      </div>`;
    }).join('');

    $('sim-team-b').innerHTML = state.oppTeam.map((p, i) => {
      const paired = pairedB.has(i);
      const isDef = String(i) === defB && !paired;
      const status = paired ? 'Paired' : (isDef ? 'Defender' : 'Available');
      return `<div class="sim-player ${paired ? 'is-paired' : ''} ${isDef ? 'is-defender' : ''}">
        <div><span class="sim-player-name">${esc(p.name || ('Opponent '+(i+1)))}</span><span class="sim-player-army">${esc(p.army || 'No army')}</span></div>
        <span class="sim-player-status">${status}</span>
      </div>`;
    }).join('');
  }

  function setFieldState(fieldId, hidden, locked) {
    const el = $(fieldId);
    if (!el) return;
    el.style.display = hidden ? 'none' : '';
    el.classList.toggle('ai-locked', !!locked);
    el.querySelectorAll('select, input').forEach(s => { s.disabled = !!locked; });
  }

  function renderSimControls() {
    const aAvail = sim.aAvailable.slice();
    const bAvail = sim.bAvailable.slice();
    const aDef = $('sim-a-defender').value;
    const bDef = $('sim-b-defender').value;
    const practice = sim.mode === 'practice';
    const done = sim.aAvailable.length === 0 && sim.bAvailable.length === 0;
    const lastPair = sim.aAvailable.length === 1 && sim.bAvailable.length === 1;

    // Defenders
    fillSelect($('sim-a-defender'), aAvail, state.myTeam, 'Select defender...', aDef);
    fillSelect($('sim-b-defender'), bAvail, state.oppTeam, 'Select defender...', bDef);

    // Attackers (available minus defender)
    const aAttackers = aAvail.filter(i => String(i) !== $('sim-a-defender').value);
    const bAttackers = bAvail.filter(i => String(i) !== $('sim-b-defender').value);

    // A offers into B defender (A attackers)
    fillSelect($('sim-a-offer-1'), aAttackers, state.myTeam, 'Offer 1...', $('sim-a-offer-1').value);
    fillSelect($('sim-a-offer-2'), aAttackers, state.myTeam, 'Offer 2...', $('sim-a-offer-2').value);

    // B offers into A defender (B attackers)
    fillSelect($('sim-b-offer-1'), bAttackers, state.oppTeam, 'Offer 1...', $('sim-b-offer-1').value);
    fillSelect($('sim-b-offer-2'), bAttackers, state.oppTeam, 'Offer 2...', $('sim-b-offer-2').value);

    // Accept: must be one of the two offers
    const aOfferVals = [$('sim-a-offer-1').value, $('sim-a-offer-2').value].filter(v => v !== '');
    const bOfferVals = [$('sim-b-offer-1').value, $('sim-b-offer-2').value].filter(v => v !== '');
    fillSelectFromValues($('sim-b-accept'), aOfferVals, state.myTeam, 'They accept...', $('sim-b-accept').value); // B accepts from A's offers
    fillSelectFromValues($('sim-a-accept'), bOfferVals, state.oppTeam, 'You accept...', $('sim-a-accept').value); // A accepts from B's offers

    // Field visibility / locking depends on mode and step.
    let stageLabel = 'Manual';
    let instruction = '';
    let buttonLabel = 'Lock round & pair';

    if (done) {
      stageLabel = 'Complete';
      instruction = 'All pairings are locked. Reset to practice again.';
      buttonLabel = 'Round complete';
      ['sim-a-defender-field','sim-b-defender-field','sim-a-offers-field','sim-b-offers-field','sim-a-accept-field','sim-b-accept-field'].forEach(id => setFieldState(id, false, true));
    } else if (lastPair) {
      stageLabel = 'Final pair';
      instruction = 'Only one player remains on each side. Lock to auto-pair the final matchup.';
      buttonLabel = 'Auto-pair final';
      ['sim-a-defender-field','sim-b-defender-field','sim-a-offers-field','sim-b-offers-field','sim-a-accept-field','sim-b-accept-field'].forEach(id => setFieldState(id, true, true));
    } else if (!practice) {
      stageLabel = 'Manual';
      instruction = 'Pick one defender from each team (revealed simultaneously in real play). Then choose two attacker offers per side and which attacker each side accepts.';
      ['sim-a-defender-field','sim-b-defender-field','sim-a-offers-field','sim-b-offers-field','sim-a-accept-field','sim-b-accept-field'].forEach(id => setFieldState(id, false, false));
    } else if (sim.stage === 'defender') {
      stageLabel = 'Step 1 of 3';
      instruction = 'You are Team A. Choose your defender. The AI chooses its defender at the same time and reveals it after you commit.';
      buttonLabel = 'Reveal defenders';
      setFieldState('sim-a-defender-field', false, false);
      setFieldState('sim-b-defender-field', true, true);
      setFieldState('sim-a-offers-field', true, true);
      setFieldState('sim-b-offers-field', true, true);
      setFieldState('sim-a-accept-field', true, true);
      setFieldState('sim-b-accept-field', true, true);
    } else if (sim.stage === 'offers') {
      stageLabel = 'Step 2 of 3';
      instruction = 'Defenders are revealed. Choose your two attackers to offer into the AI defender. The AI is choosing its two offers into your defender now.';
      buttonLabel = 'Send offers';
      setFieldState('sim-a-defender-field', false, true);
      setFieldState('sim-b-defender-field', false, true);
      setFieldState('sim-a-offers-field', false, false);
      setFieldState('sim-b-offers-field', true, true);
      setFieldState('sim-a-accept-field', true, true);
      setFieldState('sim-b-accept-field', true, true);
    } else { // accept
      stageLabel = 'Step 3 of 3';
      instruction = 'The AI reveals its two offers. Choose which one you accept into your defender. The AI is deciding which of your offers to accept.';
      buttonLabel = 'Lock round & pair';
      setFieldState('sim-a-defender-field', false, true);
      setFieldState('sim-b-defender-field', false, true);
      setFieldState('sim-a-offers-field', false, true);
      setFieldState('sim-b-offers-field', false, true);
      setFieldState('sim-a-accept-field', false, false);
      setFieldState('sim-b-accept-field', true, true);
    }

    $('sim-stage-badge').textContent = stageLabel;
    $('sim-instruction').textContent = instruction;
    $('sim-lock-btn').textContent = buttonLabel;
    $('sim-lock-btn').disabled = done;

    // AI tags reflect whether a choice is still hidden or already revealed.
    const tagD = $('ai-tag-defender');
    const tagO = $('ai-tag-offers');
    if (tagD) tagD.textContent = (!practice || sim.stage !== 'defender') ? 'AI set' : 'AI hidden';
    if (tagO) tagO.textContent = (practice && sim.stage === 'accept') ? 'AI set' : (practice ? 'AI hidden' : '');
  }

  function fillSelect(sel, indices, team, placeholder, currentValue) {
    const cur = currentValue || '';
    sel.innerHTML = `<option value="">${esc(placeholder)}</option>`;
    for (const i of indices) {
      const p = team[i];
      const label = `${p.name || ('Player '+(i+1))} — ${p.army || 'No army'}`;
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = label;
      if (String(i) === cur) opt.selected = true;
      sel.appendChild(opt);
    }
    // if current no longer valid, clear
    if (cur !== '' && !indices.map(String).includes(cur)) sel.value = '';
  }
  function fillSelectFromValues(sel, values, team, placeholder, currentValue) {
    const cur = currentValue || '';
    sel.innerHTML = `<option value="">${esc(placeholder)}</option>`;
    for (const v of values) {
      const i = Number(v);
      const p = team[i];
      if (!p) continue;
      const label = `${p.name || ('Player '+(i+1))} — ${p.army || 'No army'}`;
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = label;
      if (String(i) === cur) opt.selected = true;
      sel.appendChild(opt);
    }
    if (cur !== '' && !values.includes(cur)) sel.value = '';
  }
  function bindSimulatorEvents() {
    // Re-render controls when defender changes (affects attacker lists)
    ['sim-a-defender','sim-b-defender','sim-a-offer-1','sim-a-offer-2','sim-b-offer-1','sim-b-offer-2','sim-a-accept','sim-b-accept'].forEach(id => {
      $(id).addEventListener('change', () => {
        renderSimControls();
        renderSimRosters(); // update defender highlighting
      });
    });

    $('sim-lock-btn').addEventListener('click', handleSimAction);

    $('sim-mode-toggle').addEventListener('click', (e) => {
      const btn = e.target.closest('.sim-mode-btn');
      if (!btn) return;
      sim.mode = btn.dataset.mode === 'manual' ? 'manual' : 'practice';
      document.querySelectorAll('.sim-mode-btn').forEach(b => b.classList.toggle('active', b === btn));
      resetSimRound();
    });

    $('sim-reset-btn').addEventListener('click', resetSimRound);
    $('sim-reset-all-btn').addEventListener('click', () => {
      ['sim-a-defender','sim-b-defender','sim-a-offer-1','sim-a-offer-2','sim-b-offer-1','sim-b-offer-2','sim-a-accept','sim-b-accept'].forEach(id => { $(id).value = ''; });
      $('sim-error').textContent = '';
      resetSimulatorFull();
    });

    $('run-optimizer-btn').addEventListener('click', renderOptimizer);
  }

  function handleSimAction() {
    $('sim-error').textContent = '';
    syncSimAvailability();

    // Final leftover pair does not need any decisions from either side.
    if (sim.aAvailable.length === 1 && sim.bAvailable.length === 1) {
      lockRound();
      sim.stage = 'defender';
      sim.ai = { defender: null, offers: [], accept: null };
      renderSimulator();
      return;
    }

    if (sim.mode !== 'practice') { lockRound(); return; }

    if (sim.aAvailable.length < 2 || sim.bAvailable.length < 2) {
      $('sim-error').textContent = 'Not enough available players to run a round.';
      return;
    }

    if (sim.stage === 'defender') {
      const aDef = valNum('sim-a-defender');
      if (aDef === null || !sim.aAvailable.includes(aDef)) {
        $('sim-error').textContent = 'Choose one of your available players as defender.';
        return;
      }
      sim.ai.defender = pickAiDefender(sim.aAvailable.filter(i => i !== aDef), sim.bAvailable);
      $('sim-b-defender').value = String(sim.ai.defender);
      sim.stage = 'offers';
      renderSimulator();
      return;
    }

    if (sim.stage === 'offers') {
      const aDef = valNum('sim-a-defender');
      const a1 = valNum('sim-a-offer-1');
      const a2 = valNum('sim-a-offer-2');
      if (a1 === null || a2 === null || a1 === a2) {
        $('sim-error').textContent = 'Choose two different available attackers to offer.';
        return;
      }
      for (const v of [a1, a2]) {
        if (!sim.aAvailable.includes(v) || v === aDef) {
          $('sim-error').textContent = 'Offers must be available non-defender players.';
          return;
        }
      }
      sim.ai.offers = pickAiOffers(aDef, sim.bAvailable.filter(i => i !== sim.ai.defender));
      if (sim.ai.offers.length < 2) {
        $('sim-error').textContent = 'Not enough available players for the AI to make two offers.';
        return;
      }
      $('sim-b-offer-1').value = String(sim.ai.offers[0]);
      $('sim-b-offer-2').value = String(sim.ai.offers[1]);
      sim.stage = 'accept';
      renderSimulator();
      return;
    }

    // accept stage
    const aDef = valNum('sim-a-defender');
    const bDef = valNum('sim-b-defender');
    const a1 = valNum('sim-a-offer-1');
    const a2 = valNum('sim-a-offer-2');
    const b1 = valNum('sim-b-offer-1');
    const b2 = valNum('sim-b-offer-2');
    const aAccept = valNum('sim-a-accept');
    if (aAccept === null || (aAccept !== b1 && aAccept !== b2)) {
      $('sim-error').textContent = 'Choose which of the AI attackers you accept.';
      return;
    }
    const bAccept = pickAiAccept([a1, a2], bDef);
    sim.stage = 'defender';
    sim.ai = { defender: null, offers: [], accept: null };
    resolveRound({ aDef, bDef, aOffer1: a1, aOffer2: a2, bOffer1: b1, bOffer2: b2, aAccept, bAccept });
  }

  function lockRound() {
    $('sim-error').textContent = '';
    syncSimAvailability();

    // Final auto-pair case
    if (sim.aAvailable.length === 1 && sim.bAvailable.length === 1) {
      const aIndex = sim.aAvailable[0];
      const bIndex = sim.bAvailable[0];
      addPairing(aIndex, bIndex, 'Auto');
      sim.aAvailable = [];
      sim.bAvailable = [];
      sim.round = roundsForFormat(state.format);
      clearSimSelections();
      renderSimulator();
      return;
    }

    if (sim.aAvailable.length < 2 || sim.bAvailable.length < 2) {
      $('sim-error').textContent = 'Not enough available players to run a round.';
      return;
    }

    const aDef = valNum('sim-a-defender');
    const bDef = valNum('sim-b-defender');
    const aOffer1 = valNum('sim-a-offer-1');
    const aOffer2 = valNum('sim-a-offer-2');
    const bOffer1 = valNum('sim-b-offer-1');
    const bOffer2 = valNum('sim-b-offer-2');
    const aAccept = valNum('sim-a-accept'); // A accepts from B offers (goes into A defender)
    const bAccept = valNum('sim-b-accept'); // B accepts from A offers (goes into B defender)

    // Validation
    if ([aDef,bDef,aOffer1,aOffer2,bOffer1,bOffer2,aAccept,bAccept].some(v => v === null)) {
      $('sim-error').textContent = 'Complete all defender, offer, and selection fields before locking the round.';
      return;
    }
    if (!sim.aAvailable.includes(aDef) || !sim.bAvailable.includes(bDef)) {
      $('sim-error').textContent = 'Selected defenders must be available.';
      return;
    }
    if (aOffer1 === aOffer2) { $('sim-error').textContent = 'Your two attacker offers must be different players.'; return; }
    if (bOffer1 === bOffer2) { $('sim-error').textContent = 'Opponent\'s two attacker offers must be different players.'; return; }
    // offers must be available attackers (not defenders)
    for (const v of [aOffer1,aOffer2]) {
      if (!sim.aAvailable.includes(v) || v === aDef) { $('sim-error').textContent = 'Your offers must be available non-defender players.'; return; }
    }
    for (const v of [bOffer1,bOffer2]) {
      if (!sim.bAvailable.includes(v) || v === bDef) { $('sim-error').textContent = 'Opponent offers must be available non-defender players.'; return; }
    }
    // accept must be one of the offers
    if (!(bAccept === aOffer1 || bAccept === aOffer2)) { $('sim-error').textContent = 'Opponent\'s accepted attacker must be one of your two offers.'; return; }
    if (!(aAccept === bOffer1 || aAccept === bOffer2)) { $('sim-error').textContent = 'Your accepted attacker must be one of the opponent\'s two offers.'; return; }

    resolveRound({ aDef, bDef, aOffer1, aOffer2, bOffer1, bOffer2, aAccept, bAccept });
  }

  function resolveRound(v) {
    const { aDef, bDef, aOffer1, aOffer2, bOffer1, bOffer2, aAccept, bAccept } = v;

    // WTC rule: each defender receives one of the two offered attackers; the rejected offer returns to the pool.
    // Pairing 1: B defender vs the A attacker B accepted.
    addPairing(bAccept, bDef, `Round ${sim.round}`);
    // Pairing 2: A defender vs the B attacker A accepted.
    addPairing(aDef, aAccept, `Round ${sim.round}`);

    // Only the defenders and accepted attackers are used up. Rejected offers remain available.
    sim.aAvailable = sim.aAvailable.filter(i => i !== aDef && i !== bAccept);
    sim.bAvailable = sim.bAvailable.filter(i => i !== bDef && i !== aAccept);

    // Leftover leftovers are auto-paired.
    if (sim.aAvailable.length === 1 && sim.bAvailable.length === 1) {
      addPairing(sim.aAvailable[0], sim.bAvailable[0], 'Auto (refused)');
      sim.aAvailable = [];
      sim.bAvailable = [];
    }

    // 8-man: after 3 rounds, 2 remain on each side; pair them off.
    if (sim.aAvailable.length === 2 && sim.bAvailable.length === 2) {
      const a1 = sim.aAvailable[0], a2 = sim.aAvailable[1];
      const b1 = sim.bAvailable[0], b2 = sim.bAvailable[1];
      addPairing(a1, b1, 'Final');
      addPairing(a2, b2, 'Final');
      sim.aAvailable = [];
      sim.bAvailable = [];
    }

    const maxRounds = roundsForFormat(state.format);
    sim.round = Math.min(maxRounds, sim.pairings.filter(p => String(p.roundLabel).startsWith('Round')).length / 2 + 1);
    if (sim.aAvailable.length === 0) sim.round = maxRounds;

    clearSimSelections();
    renderSimulator();
  }

  function valNum(id) {
    const v = $(id).value;
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }

  function clearSimSelections() {
    ['sim-a-defender','sim-b-defender','sim-a-offer-1','sim-a-offer-2','sim-b-offer-1','sim-b-offer-2','sim-a-accept','sim-b-accept'].forEach(id => { const el=$(id); if(el) el.value=''; });
  }

  function addPairing(aIndex, bIndex, roundLabel) {
    const a = state.myTeam[aIndex] || {};
    const b = state.oppTeam[bIndex] || {};
    // score from A player's matrix vs B army
    const bArmy = b.army || '';
    const entry = getMatrix(aIndex)[bArmy];
    const rating = entry ? entry.rating : '';
    const score = rating ? scoreForRating(rating) : 0;
    sim.pairings.push({
      roundLabel,
      aIndex, bIndex,
      aName: a.name || `Player A${aIndex+1}`,
      aArmy: a.army || 'No army',
      bName: b.name || `Opponent ${bIndex+1}`,
      bArmy: b.army || 'No army',
      rating: rating || '',
      score
    });
  }

  function renderPairings() {
    const wrap = $('pairings-list');
    if (sim.pairings.length === 0) {
      wrap.innerHTML = '<p class="empty-state">No pairings locked yet. Complete a round to see results.</p>';
      $('sim-total-score').innerHTML = 'Projected: <strong>—</strong>';
      return;
    }
    let total = 0;
    wrap.innerHTML = sim.pairings.map(p => {
      total += (p.rating ? p.score : 0);
      const pill = p.rating
        ? `<span class="cell-pill cell-${esc(ratingClass(p.rating))}">${esc(shortLabel(p.rating))}</span>`
        : `<span class="cell-pill cell-unknown">Unrated</span>`;
      const scoreStr = p.rating ? ((p.score > 0 ? '+' : '') + p.score) : '—';
      return `
        <div class="pairing-row">
          <div class="pairing-round">${esc(p.roundLabel)}</div>
          <div class="pairing-player">
            <div class="pairing-player-name">${esc(p.aName)}</div>
            <div class="pairing-player-army">${esc(p.aArmy)}</div>
          </div>
          <div class="pairing-vs">VS</div>
          <div class="pairing-player">
            <div class="pairing-player-name">${esc(p.bName)}</div>
            <div class="pairing-player-army">${esc(p.bArmy)}</div>
          </div>
          <div class="pairing-rating">${pill}</div>
          <div class="pairing-score">${esc(scoreStr)}</div>
        </div>`;
    }).join('');

    const ratedCount = sim.pairings.filter(p => p.rating).length;
    const totalStr = (total > 0 ? '+' : '') + total;
    $('sim-total-score').innerHTML = `Projected: <strong>${esc(totalStr)}</strong> <span class="muted">(${ratedCount}/${sim.pairings.length} rated)</span>`;
  }
  // -------------------- Optimizer --------------------
  function renderOptimizerEmpty() {
    // keep previous result if any; no-op
  }

  function renderOptimizer() {
    const wrap = $('optimizer-result');
    const n = state.format;
    const a = state.myTeam.slice(0, n);
    const b = state.oppTeam.slice(0, n);

    // Build score matrix: score[i][j] = score of A_i vs B_j's army
    const scoreMatrix = [];
    for (let i = 0; i < n; i++) {
      const row = [];
      const m = getMatrix(i);
      for (let j = 0; j < n; j++) {
        const bArmy = b[j].army || '';
        const entry = m[bArmy];
        row.push(entry && entry.rating ? scoreForRating(entry.rating) : 0);
      }
      scoreMatrix.push(row);
    }

    // Brute force permutations (n <= 8 => 40320 max, trivial)
    const indices = b.map((_, j) => j);
    let best = null;
    let bestPerm = null;
    let count = 0;

    function permute(arr, l) {
      if (l === arr.length - 1) {
        count++;
        let sum = 0;
        for (let i = 0; i < arr.length; i++) sum += scoreMatrix[i][arr[i]];
        if (best === null || sum > best) { best = sum; bestPerm = arr.slice(); }
        return;
      }
      for (let i = l; i < arr.length; i++) {
        [arr[l], arr[i]] = [arr[i], arr[l]];
        permute(arr, l + 1);
        [arr[l], arr[i]] = [arr[i], arr[l]];
      }
    }
    permute(indices.slice(), 0);

    if (bestPerm === null) {
      wrap.innerHTML = '<p class="empty-state">No pairings to calculate.</p>';
      return;
    }

    // Build result rows
    let ratedCount = 0;
    const rows = bestPerm.map((j, i) => {
      const bArmy = b[j].army || '';
      const entry = getMatrix(i)[bArmy];
      const rating = entry && entry.rating ? entry.rating : '';
      const score = rating ? scoreForRating(rating) : 0;
      if (rating) ratedCount++;
      return { a: a[i], b: b[j], bArmy, rating, score };
    });

    const avg = (best / n);
    const avgStr = (avg > 0 ? '+' : '') + avg.toFixed(2);
    const totalStr = (best > 0 ? '+' : '') + best;

    const rowsHtml = rows.map(r => {
      const pill = r.rating
        ? `<span class="cell-pill cell-${esc(ratingClass(r.rating))}">${esc(shortLabel(r.rating))}</span>`
        : `<span class="cell-pill cell-unknown">Unrated</span>`;
      const scoreStr = r.rating ? ((r.score > 0 ? '+' : '') + r.score) : '0';
      return `<tr>
        <td><strong>${esc(r.a.name || '')}</strong><div class="army-meta">${esc(r.a.army || 'No army')}</div></td>
        <td><strong>${esc(r.b.name || '')}</strong><div class="army-meta">${esc(r.b.army || 'No army')}</div></td>
        <td>${pill}</td>
        <td style="font-family: 'IBM Plex Mono', ui-monospace, monospace;">${esc(scoreStr)}</td>
      </tr>`;
    }).join('');

    wrap.innerHTML = `
      <div class="optimizer-summary">
        <div class="optimizer-stat">
          <span class="optimizer-stat-label">Best total score</span>
          <span class="optimizer-stat-value">${esc(totalStr)}</span>
        </div>
        <div class="optimizer-stat">
          <span class="optimizer-stat-label">Average per game</span>
          <span class="optimizer-stat-value">${esc(avgStr)}</span>
        </div>
        <div class="optimizer-stat">
          <span class="optimizer-stat-label">Rated matchups</span>
          <span class="optimizer-stat-value">${ratedCount}/${n}</span>
        </div>
        <div class="optimizer-stat">
          <span class="optimizer-stat-label">Assignments tested</span>
          <span class="optimizer-stat-value">${count.toLocaleString()}</span>
        </div>
      </div>
      <div class="matrix-table-wrap">
        <table class="optimizer-table">
          <thead><tr><th>Your player</th><th>Opponent</th><th>Rating</th><th>Score</th></tr></thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      <p class="data-note" style="margin-top:14px;">Optimizer uses each player's matrix rating for the opponent's <em>army</em>. Unrated matchups count as 0. This is an aggregate heuristic, not a full WTC defender/attacker sequence prediction.</p>
    `;
  }
  // -------------------- Setup view --------------------
  function renderSetup() {
    renderFormatToggle();
    renderRosterEditors();
    renderFactionList();
    renderSharedPanel();
  }

  function renderFormatToggle() {
    document.querySelectorAll('.format-option').forEach(btn => {
      const fmt = Number(btn.dataset.format);
      btn.classList.toggle('active', fmt === state.format);
    });
    $('pill-format').textContent = state.format + '-man';
  }

  function renderRosterEditors() {
    renderRosterEditor('my-team-roster', state.myTeam, 'A', false);
    renderRosterEditor('opponent-team-roster', state.oppTeam, 'B', true);
  }

  function renderRosterEditor(containerId, team, prefix, isOpp) {
    const wrap = $(containerId);
    wrap.innerHTML = team.map((p, i) => `
      <div class="roster-row" data-team="${isOpp ? 'opp' : 'my'}" data-index="${i}">
        <div class="roster-slot">${isOpp ? 'B' : 'A'}${i+1}</div>
        <input class="input" type="text" data-field="name" value="${esc(p.name || '')}" placeholder="${isOpp ? 'Opponent ' + (i+1) : 'Player name'}" />
        <select class="input" data-field="army">
          ${buildFactionOptions(p.army)}
        </select>
      </div>
    `).join('');
  }

  function buildFactionOptions(current) {
    const factions = [...state.factions];
    if (current && !factions.includes(current)) factions.unshift(current);
    let html = `<option value="">Select army...</option>`;
    for (const f of factions) {
      html += `<option value="${esc(f)}" ${f === current ? 'selected' : ''}>${esc(f)}</option>`;
    }
    return html;
  }

  function renderFactionList() {
    const wrap = $('faction-list');
    wrap.innerHTML = state.factions.map(f => `
      <span class="faction-chip">
        <span>${esc(f)}</span>
        <button type="button" data-remove-faction="${esc(f)}" aria-label="Remove ${esc(f)}" title="Remove">&times;</button>
      </span>
    `).join('');
  }

  function bindSetupEvents() {
    // Format toggle
    $('format-toggle').addEventListener('click', (e) => {
      const btn = e.target.closest('.format-option');
      if (!btn) return;
      setFormat(Number(btn.dataset.format));
    });

    // Roster edits (delegated)
    document.addEventListener('input', (e) => {
      const row = e.target.closest('.roster-row');
      if (!row) return;
      const teamKey = row.dataset.team;
      const idx = Number(row.dataset.index);
      const field = e.target.getAttribute('data-field');
      if (!field) return;
      const team = teamKey === 'opp' ? state.oppTeam : state.myTeam;
      if (!team[idx]) return;
      team[idx][field] = e.target.value;
      touch();
      // if name/army changed for my team, keep player view in sync
      if (teamKey === 'my' && idx === state.activePlayerSlot) {
        renderPlayerIdentity();
      }
    });
    document.addEventListener('change', (e) => {
      const row = e.target.closest('.roster-row');
      if (!row) return;
      const teamKey = row.dataset.team;
      const idx = Number(row.dataset.index);
      const field = e.target.getAttribute('data-field');
      if (!field) return;
      const team = teamKey === 'opp' ? state.oppTeam : state.myTeam;
      if (!team[idx]) return;
      team[idx][field] = e.target.value;
      touch();
      if (teamKey === 'my' && idx === state.activePlayerSlot) {
        renderPlayerIdentity();
      }
    });

    // Add faction
    $('add-faction-btn').addEventListener('click', addFactionFromInput);
    $('new-faction-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); addFactionFromInput(); }
    });

    // Remove faction
    $('faction-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-faction]');
      if (!btn) return;
      const name = btn.getAttribute('data-remove-faction');
      state.factions = state.factions.filter(f => f !== name);
      touch();
      renderFactionList();
      // also refresh player matrix / selects if visible
      renderPlayer();
      renderCaptain();
    });

    $('restore-factions-btn').addEventListener('click', () => {
      if (!confirm('Restore the default 11th Edition faction list? Custom factions will be removed (existing ratings remain).')) return;
      state.factions = [...DEFAULT_FACTIONS];
      touch();
      renderSetup();
      renderPlayer();
      renderCaptain();
    });

    // Export / import / reset
    $('export-btn').addEventListener('click', exportData);
    $('import-input').addEventListener('change', importData);
    $('reset-data-btn').addEventListener('click', () => {
      if (!confirm('Reset all data to defaults? This will erase saved rosters and matrices in this browser.')) return;
      state = defaultState();
      touch();
      renderAll();
      showImportStatus('Reset to defaults.', false);
    });
  }

  function addFactionFromInput() {
    const input = $('new-faction-input');
    const name = (input.value || '').trim();
    if (!name) return;
    if (state.factions.includes(name)) {
      showImportStatus('That faction already exists.', true);
      return;
    }
    state.factions.push(name);
    state.factions.sort((a,b) => a.localeCompare(b));
    input.value = '';
    touch();
    renderFactionList();
    renderPlayer();
    showImportStatus(`Added "${name}".`, false);
  }

  function showImportStatus(msg, isError) {
    const el = $('import-status');
    el.textContent = msg;
    el.className = 'data-note ' + (isError ? 'error' : 'success');
    setTimeout(() => { if (el.textContent === msg) { el.textContent = ''; el.className = 'data-note'; } }, 4000);
  }

  function exportData() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0,10);
    a.href = url;
    a.download = 'wtc-pairing-matrix-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showImportStatus('Exported team JSON file.', false);
  }

  function exportDataCurrentPlayer() {
    clampSlot();
    const slot = state.activePlayerSlot;
    const player = state.myTeam[slot] || {};
    const payload = {
      type: 'wtc-player-matrix',
      version: 1,
      exportedAt: new Date().toISOString(),
      format: state.format,
      player: {
        name: player.name || ('Player ' + (slot + 1)),
        army: player.army || ''
      },
      // matrix for this player: { faction: { rating, notes } }
      matrix: JSON.parse(JSON.stringify(getMatrix(slot))),
      // include scale/factions so captain can interpret if needed
      scale: JSON.parse(JSON.stringify(state.scale)),
      factions: [...state.factions]
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0,10);
    const safeName = (player.name || ('player-' + (slot+1))).toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/(^-|-$)/g,'') || ('player-' + (slot+1));
    a.href = url;
    a.download = 'wtc-player-' + safeName + '-' + stamp + '.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showImportStatus('Exported player JSON. Send this file to your captain.', false);
  }

  function exportCurrentPlayer() {
    exportDataCurrentPlayer();
  }

  function importData(e) {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result));
        const handled = importPlayerPayload(parsed);
        if (handled) {
          touch();
          renderAll();
          showImportStatus(handled, false);
        } else {
          state = migrateState(parsed);
          touch();
          renderAll();
          showImportStatus('Imported team JSON successfully.', false);
        }
      } catch (err) {
        console.error(err);
        showImportStatus(err && err.message ? err.message : 'Could not import that file. Make sure it is a valid export.', true);
      } finally {
        e.target.value = '';
      }
    };
    reader.readAsText(file);
  }

  function importPlayerPayload(payload) {
    // Returns a status string if handled as a player import, null if not a player payload, throws on invalid player payload.
    if (!payload || typeof payload !== 'object') return null;
    const isPlayer = payload.type === 'wtc-player-matrix' || (payload.player && payload.matrix && !payload.myTeam && !payload.oppTeam);
    if (!isPlayer) return null;

    const incoming = payload.player || {};
    const name = String(incoming.name || '').trim();
    const army = String(incoming.army || '').trim();
    const matrix = (payload.matrix && typeof payload.matrix === 'object') ? payload.matrix : null;
    if (!matrix) throw new Error('Player import is missing matrix data.');

    // Optionally merge factions/scale additions (non-destructive).
    if (Array.isArray(payload.factions)) {
      for (const f of payload.factions) {
        const ff = String(f || '').trim();
        if (ff && !state.factions.includes(ff)) state.factions.push(ff);
      }
      state.factions.sort((a,b) => a.localeCompare(b));
    }

    // Find target slot: match by name+army, then name, then army, then prompt fallback to active/empty slot.
    let slot = -1;
    if (name) {
      slot = state.myTeam.findIndex(p => p.name && p.name.toLowerCase() === name.toLowerCase() && (!army || p.army === army));
      if (slot === -1) slot = state.myTeam.findIndex(p => p.name && p.name.toLowerCase() === name.toLowerCase());
    }
    if (slot === -1 && army) {
      slot = state.myTeam.findIndex(p => p.army === army && (!name || !p.name || p.name.toLowerCase().startsWith('player')));
    }
    if (slot === -1) {
      // prefer active slot; if it has data and names don't match, use first empty-ish slot
      const empty = state.myTeam.findIndex((p, i) => {
        const m = state.matrices[i];
        const hasRatings = m && Object.values(m).some(v => v && v.rating);
        return !hasRatings && (!p.name || /^Player\s/i.test(p.name));
      });
      slot = empty !== -1 ? empty : state.activePlayerSlot;
    }
    if (slot < 0 || slot >= state.myTeam.length) slot = 0;

    // Apply player identity
    if (name) state.myTeam[slot].name = name;
    if (army) state.myTeam[slot].army = army;

    // Merge matrix (overwrite ratings/notes provided)
    const target = getMatrix(slot);
    for (const [faction, entry] of Object.entries(matrix)) {
      if (!faction) continue;
      if (!state.factions.includes(faction)) state.factions.push(faction);
      const clean = {
        rating: entry && typeof entry.rating === 'string' ? entry.rating : '',
        notes: entry && typeof entry.notes === 'string' ? entry.notes : ''
      };
      target[faction] = clean;
    }
    // Ensure factions sorted after possible additions
    state.factions = Array.from(new Set(state.factions)).sort((a,b) => a.localeCompare(b));

    state.activePlayerSlot = slot;
    const who = state.myTeam[slot].name || ('Slot ' + (slot + 1));
    // In shared captain mode, also push the imported slot to the database.
    if (shared.enabled && shared.role === 'captain') {
      upsertSharedPlayerSlot(slot, true).then(() => {
        setSharedStatus('Imported + synced');
      }).catch((e) => {
        console.warn('Shared import push failed', e);
        setSharedStatus('Imported locally (sync failed)', true);
      });
    }
    return 'Imported player matrix for ' + who + ' (slot ' + (slot + 1) + ').';
  }
  // -------------------- Game tracker (captain) --------------------
  const GAME_POINTS = 20;
  const RESULT_TEXT = { win: 'Win', draw: 'Draw', loss: 'Loss' };

  function blankTurns() {
    const a = [];
    for (let i = 0; i < TURNS; i++) a.push(null);
    return a;
  }
  function blankGame(i) { return { slot: i, oppArmy: '', oppPlayer: '', points: null, turns: blankTurns(), turn: 0, trendUs: 0, ts: 0 }; }

  function newTrackerRound(num) {
    const games = [];
    for (let i = 0; i < state.format; i++) games.push(blankGame(i));
    return { id: uid() + Math.random().toString(36).slice(2, 5), name: 'Round ' + num, opponent: '', games };
  }

  function trackerSave() { showSaving(); persist(); queueTrackerSync(); }

  // ---- Live tracker sync (table: tracker_sync, see SUPABASE_TRACKER.sql) ----
  // kind 'round' / round_id 'active': pairings + scoring settings, published by the captain.
  // kind 'game'  / round_id <id> / player_key: one game's progress, written by that player or the captain.
  // Each game carries a logical timestamp; the newest edit wins.
  const trackerSync = {
    unavailable: false, live: false, activeId: '', maxTs: 0,
    dirty: {}, seeded: {}, writing: false, pulling: false,
    timer: null, retryTimer: null, lastPubHash: ''
  };

  function tsNow() {
    const n = Math.max(Date.now(), trackerSync.maxTs + 1);
    trackerSync.maxTs = n;
    return n;
  }
  function setTrackerNote(msg, isError) {
    const el = $('tracker-sync-note');
    if (!el) return;
    el.textContent = msg || '';
    el.classList.toggle('is-error', !!isError);
  }
  function renderTrackerIfVisible() {
    const v = $('tracker-view');
    if (v && v.classList.contains('active')) renderTracker();
  }
  function handleTrackerError(e) {
    const msg = String((e && e.message) || e);
    console.warn('Tracker sync failed', e);
    if (/Supabase 404|PGRST205|42P01|does not exist/i.test(msg)) {
      trackerSync.unavailable = true;
      setTrackerNote('Live tracker sync isn’t set up yet. Run SUPABASE_TRACKER.sql in the Supabase SQL editor, then reload.', true);
      renderTrackerIfVisible();
    } else {
      setTrackerNote('Live sync hiccup, retrying…', true);
    }
  }

  function trackerIndices(round) {
    if (isTeamViewer()) return [ownGameIndex(round)];
    const a = [];
    for (let i = 0; i < state.format; i++) a.push(i);
    return a;
  }
  function ownGameIndex(round) {
    const slot = slotFromPlayerKey(shared.playerKey);
    const i = round.games.findIndex((g, k) => slotFor(g, k) === slot);
    return i >= 0 ? i : Math.min(Math.max(slot, 0), state.format - 1);
  }
  function gameHasProgress(g) {
    return Number.isFinite(g.points) || (g.turn || 0) > 0 || (g.trendUs || 0) !== 0 ||
      (Array.isArray(g.turns) && g.turns.some(v => Number.isFinite(v)));
  }
  function gameProgress(g) {
    return { ts: g.ts || 0, turns: g.turns, turn: g.turn || 0, trendUs: g.trendUs || 0, points: Number.isFinite(g.points) ? g.points : null };
  }

  // Called whenever a game is edited here: stamp it and queue it for upload.
  function markGameDirty(round, i, keepTs) {
    const g = round.games[i];
    if (!g) return;
    const slot = slotFor(g, i);
    if (isTeamViewer() && slot !== slotFromPlayerKey(shared.playerKey)) return;
    if (!keepTs || !g.ts) g.ts = tsNow();
    const key = round.id + '|' + slot;
    trackerSync.dirty[key] = (trackerSync.dirty[key] || 0) + 1;
  }

  function queueTrackerSync() {
    if (!shared.enabled || trackerSync.unavailable) return;
    clearTimeout(trackerSync.timer);
    trackerSync.timer = setTimeout(runTrackerSync, 500);
  }
  async function runTrackerSync(opts) {
    trackerSync.timer = null;
    if (!shared.enabled || trackerSync.unavailable) return;
    if (shared.role === 'captain') await publishTrackerRound();
    await flushTrackerGames(opts);
  }

  function trackerRoundPayload(round) {
    const t = state.tracker;
    return {
      id: round.id, name: round.name || '', opponent: round.opponent || '', format: state.format,
      games: round.games.slice(0, state.format).map((g, i) => ({ slot: slotFor(g, i), oppArmy: g.oppArmy || '', oppPlayer: g.oppPlayer || '' })),
      settings: { predicted: t.predicted, unrated: t.unrated, trendPts: t.trendPts },
      ts: Date.now()
    };
  }
  async function publishTrackerRound() {
    if (!shared.enabled || shared.role !== 'captain' || trackerSync.unavailable) return;
    const round = ensureTrackerRound();
    const data = trackerRoundPayload(round);
    const h = sharedHash(Object.assign({}, data, { ts: 0 }));
    if (h === trackerSync.lastPubHash) return;
    try {
      await sbFetch('tracker_sync', {
        method: 'POST',
        prefer: 'resolution=merge-duplicates,return=minimal',
        body: JSON.stringify({ team_code: shared.teamCode, kind: 'round', round_id: 'active', player_key: '', data, updated_at: new Date().toISOString() })
      });
      trackerSync.lastPubHash = h;
      setTrackerNote('Live · players can see this round');
    } catch (e) { handleTrackerError(e); }
  }

  async function flushTrackerGames(opts) {
    if (!shared.enabled || trackerSync.unavailable || trackerSync.writing) return;
    const keys = Object.keys(trackerSync.dirty);
    if (!keys.length) return;
    clearTimeout(trackerSync.retryTimer); trackerSync.retryTimer = null;
    trackerSync.writing = true;
    let failed = false;
    try {
      for (const key of keys) {
        const cut = key.lastIndexOf('|');
        const roundId = key.slice(0, cut), slot = Number(key.slice(cut + 1));
        const round = state.tracker.rounds.find(r => r.id === roundId);
        const idx = round ? round.games.findIndex((g, i) => slotFor(g, i) === slot) : -1;
        if (idx < 0) { delete trackerSync.dirty[key]; continue; }
        const v = trackerSync.dirty[key];
        try {
          await sbFetch('tracker_sync', {
            method: 'POST',
            prefer: 'resolution=merge-duplicates,return=minimal',
            keepalive: !!(opts && opts.keepalive),
            body: JSON.stringify({ team_code: shared.teamCode, kind: 'game', round_id: roundId, player_key: playerKeyForSlot(slot), data: gameProgress(round.games[idx]), updated_at: new Date().toISOString() })
          });
          if (trackerSync.dirty[key] === v) delete trackerSync.dirty[key];
        } catch (e) { failed = true; handleTrackerError(e); break; }
      }
    } finally { trackerSync.writing = false; }
    if (failed) {
      if (!trackerSync.unavailable) trackerSync.retryTimer = setTimeout(flushTrackerGames, 5000);
    } else if (Object.keys(trackerSync.dirty).length) {
      trackerSync.timer = setTimeout(runTrackerSync, 300);
    } else {
      setTrackerNote('Live · synced ' + new Date().toLocaleTimeString());
    }
  }

  // Apply a remote game row if it is newer than ours and we have no unsent edits for it.
  function applyRemoteGame(round, slot, data) {
    const idx = round.games.findIndex((g, i) => slotFor(g, i) === slot);
    if (idx < 0) return false;
    if (trackerSync.dirty[round.id + '|' + slot]) return false;
    const g = round.games[idx];
    const rts = Number(data.ts) || 0;
    trackerSync.maxTs = Math.max(trackerSync.maxTs, rts);
    if (rts <= (g.ts || 0)) return false;
    const n = normalizeTracker({ rounds: [{ id: 'x', games: [Object.assign({}, data, { slot })] }] }).rounds[0].games[0];
    g.turns = n.turns; g.turn = n.turn; g.trendUs = n.trendUs; g.points = n.points; g.ts = rts;
    return true;
  }

  // Players: adopt the captain's active round (pairings + scoring settings).
  function applyTrackerRound(d) {
    const t = state.tracker;
    let changed = false;
    let round = t.rounds.find(r => r.id === d.id);
    if (!round) { round = { id: String(d.id), name: '', opponent: '', games: [] }; t.rounds.push(round); changed = true; }
    while (round.games.length < state.format) round.games.push(blankGame(round.games.length));
    const name = String(d.name || '').slice(0, 40), opp = String(d.opponent || '').slice(0, 60);
    if (round.name !== name || round.opponent !== opp) { round.name = name; round.opponent = opp; changed = true; }
    (Array.isArray(d.games) ? d.games : []).slice(0, 8).forEach((pg, i) => {
      const g = round.games[i] || (round.games[i] = blankGame(i));
      const slot = (pg && Number.isInteger(pg.slot) && pg.slot >= 0) ? pg.slot : i;
      const army = String((pg && pg.oppArmy) || ''), op = String((pg && pg.oppPlayer) || '').slice(0, 60);
      if (g.slot !== slot || g.oppArmy !== army || g.oppPlayer !== op) { g.slot = slot; g.oppArmy = army; g.oppPlayer = op; changed = true; }
    });
    if (d.settings && typeof d.settings === 'object') {
      const s = normalizeTracker({ predicted: d.settings.predicted, unrated: d.settings.unrated, trendPts: d.settings.trendPts });
      if (JSON.stringify([s.predicted, s.unrated, s.trendPts]) !== JSON.stringify([t.predicted, t.unrated, t.trendPts])) {
        t.predicted = s.predicted; t.unrated = s.unrated; t.trendPts = s.trendPts; changed = true;
      }
    }
    if (t.activeRound !== round.id) { t.activeRound = round.id; changed = true; }
    trackerSync.activeId = round.id;
    return changed;
  }

  async function pullTrackerPlayer() {
    if (!shared.enabled || shared.role !== 'player' || trackerSync.unavailable || trackerSync.pulling) return;
    trackerSync.pulling = true;
    try {
      const team = encodeURIComponent(shared.teamCode);
      const rr = await sbFetch('tracker_sync?select=data&team_code=eq.' + team + '&kind=eq.round&round_id=eq.active');
      const rdata = rr && rr[0] && rr[0].data;
      trackerSync.live = true;
      if (!rdata || !rdata.id) { setTrackerNote('Waiting for your captain to start a round'); renderTrackerIfVisible(); return; }
      let gdata = null;
      const gr = await sbFetch('tracker_sync?select=data&team_code=eq.' + team + '&kind=eq.game&round_id=eq.' + encodeURIComponent(rdata.id) + '&player_key=eq.' + encodeURIComponent(shared.playerKey));
      if (gr && gr[0] && gr[0].data) gdata = gr[0].data;
      if (userIsEditing()) return;
      let changed = applyTrackerRound(rdata);
      const round = state.tracker.rounds.find(r => r.id === rdata.id);
      if (gdata && round && applyRemoteGame(round, slotFromPlayerKey(shared.playerKey), gdata)) changed = true;
      setTrackerNote('Live · updated ' + new Date().toLocaleTimeString());
      if (changed) { persist(); renderTrackerIfVisible(); }
    } catch (e) { handleTrackerError(e); }
    finally { trackerSync.pulling = false; }
  }

  // Captain: pull every player's progress for the active round.
  async function pullTrackerCaptain() {
    if (!shared.enabled || shared.role !== 'captain' || trackerSync.unavailable || trackerSync.pulling) return;
    trackerSync.pulling = true;
    try {
      const round = ensureTrackerRound();
      const rows = await sbFetch('tracker_sync?select=player_key,data&team_code=eq.' + encodeURIComponent(shared.teamCode) + '&kind=eq.game&round_id=eq.' + encodeURIComponent(round.id));
      trackerSync.live = true;
      if (userIsEditing()) return;
      let changed = false;
      const have = new Set();
      (rows || []).forEach(r => {
        const slot = slotFromPlayerKey(r.player_key);
        have.add(slot);
        if (applyRemoteGame(round, slot, r.data || {})) changed = true;
      });
      // First contact: upload progress the captain already logged that the server doesn't have yet.
      round.games.forEach((g, i) => {
        const slot = slotFor(g, i);
        const k = round.id + '|' + slot;
        if (!have.has(slot) && gameHasProgress(g) && !trackerSync.seeded[k]) { trackerSync.seeded[k] = true; markGameDirty(round, i, true); }
      });
      if (Object.keys(trackerSync.dirty).length) queueTrackerSync();
      setTrackerNote('Live · updated ' + new Date().toLocaleTimeString());
      if (changed) { persist(); renderTrackerIfVisible(); }
    } catch (e) { handleTrackerError(e); }
    finally { trackerSync.pulling = false; }
  }

  function trackerWinDiff() {
    const v = state.tracker.winDiff[state.format];
    return Number.isFinite(v) && v >= 1 ? v : (state.format === 8 ? 12 : 6);
  }

  function predictedPointsFor(id) {
    const v = state.tracker.predicted[id];
    if (Number.isFinite(v)) return v;
    return DEFAULT_PREDICTED[id] !== undefined ? DEFAULT_PREDICTED[id] : 10;
  }

  function ensureTrackerRound() {
    const t = state.tracker;
    if (isTeamViewer()) {
      // Players only ever see the round their captain has published.
      const pr = t.rounds.find(x => x.id === trackerSync.activeId);
      if (pr) { while (pr.games.length < state.format) pr.games.push(blankGame(pr.games.length)); return pr; }
      const games = [];
      for (let i = 0; i < state.format; i++) games.push(blankGame(i));
      return { id: '', name: '', opponent: '', games };
    }
    if (t.rounds.length === 0) {
      const r = newTrackerRound(1);
      t.rounds.push(r);
      t.activeRound = r.id;
    }
    let r = t.rounds.find(x => x.id === t.activeRound);
    if (!r) { r = t.rounds[0]; t.activeRound = r.id; }
    while (r.games.length < state.format) r.games.push(blankGame(r.games.length));
    return r;
  }

  // Predicted points for our player (slot) vs an opponent army, from the matrix rating
  function predictionFor(slot, army) {
    const e = army ? (getMatrix(slot)[army] || null) : null;
    const id = e && e.rating;
    if (!id) return { id: '', rated: false, points: state.tracker.unrated };
    return { id, rated: true, points: predictedPointsFor(id) };
  }

  function slotFor(g, i) {
    return (Number.isInteger(g.slot) && g.slot >= 0 && g.slot < state.myTeam.length) ? g.slot : i;
  }

  // Each turn box holds our running score for the game (out of 20) after that turn.
  function turnScores(g) {
    const turns = Array.isArray(g.turns) ? g.turns : [];
    let logged = 0;
    for (let i = 0; i < TURNS; i++) if (Number.isFinite(turns[i])) logged = i + 1;
    return { logged, complete: Number.isFinite(turns[TURNS - 1]) };
  }

  // Score as of turn t: the latest turn score at or before t, otherwise the matrix prediction.
  function scoreAtTurn(g, pr, t) {
    const turns = Array.isArray(g.turns) ? g.turns : [];
    for (let i = Math.min(t, TURNS) - 1; i >= 0; i--) if (Number.isFinite(turns[i])) return turns[i];
    return pr.points;
  }

  // Current projected final score: the latest turn score (or the matrix prediction before turn 1),
  // nudged by the trend arrow for every turn still to come after the current turn.
  function projectedPoints(g, pr) {
    const ts = turnScores(g);
    const base = scoreAtTurn(g, pr, TURNS);
    const elapsed = Math.max(ts.logged, (g.turn || 0) - 1);
    const adj = (g.trendUs || 0) * state.tracker.trendPts * (TURNS - elapsed);
    return Math.min(GAME_POINTS, Math.max(0, Math.round(base + adj)));
  }

  function gameResult(g, i) {
    const slot = slotFor(g, i);
    const pr = predictionFor(slot, g.oppArmy);
    const ts = turnScores(g);
    const proj = projectedPoints(g, pr);
    const typed = Number.isFinite(g.points);
    const turn = Math.max(ts.logged, g.turn || 0);
    let source;
    if (typed) source = 'score';
    else if (ts.complete) source = 'turns';
    else if (turn > 0) source = 'projected';
    else source = (g.trendUs || 0) !== 0 ? 'trend' : 'matrix';
    const us = typed ? Math.min(GAME_POINTS, Math.max(0, g.points)) : proj;
    const last = ts.logged > 0 ? g.turns[ts.logged - 1] : null;
    return { slot, pr, final: typed || ts.complete, source, us, them: GAME_POINTS - us, proj, turn, k: ts.logged, last };
  }

  function gameStatusText(r) {
    if (r.source === 'score') return 'Final';
    if (r.source === 'turns') return 'Final (turns)';
    if (r.source === 'projected') return 'Turn ' + r.turn;
    if (r.source === 'trend') return 'Trend adjusted';
    return 'Predicted';
  }

  function turnButtonText(g) {
    const t = g.turn || 0;
    return t === 0 ? 'Turn: not started' : 'Turn ' + t + ' of ' + TURNS;
  }

  function roundTotals(round) {
    const idxs = trackerIndices(round);
    const n = idxs.length;
    let us = 0, them = 0, finals = 0, cur = 0;
    for (const i of idxs) {
      const r = gameResult(round.games[i] || blankGame(i), i);
      us += r.us; them += r.them; if (r.final) finals++;
      if (r.turn > cur) cur = r.turn;
    }
    const total = n * GAME_POINTS;
    const wd = n === 1 ? 1 : trackerWinDiff(); // a single game is simply won, drawn or lost
    const diff = us - them;
    const result = diff >= wd ? 'win' : (diff <= -wd ? 'loss' : 'draw');
    const winLine = Math.ceil((total + wd) / 2);
    return { us, them, diff, finals, n, total, wd, result, winLine, lossLine: total - winLine, allFinal: finals === n, cur };
  }

  function resultFor(usTotal, t) {
    const d = 2 * usTotal - t.total;
    return d >= t.wd ? 'win' : (d <= -t.wd ? 'loss' : 'draw');
  }

  // Projected team total after each turn (turn 0 = matrix only). The last point is the live total.
  function trackerTurnHistory(round, t) {
    const pts = [];
    for (let turn = 0; turn <= t.cur; turn++) {
      if (turn === t.cur) { pts.push(t.us); continue; }
      let us = 0;
      for (const i of trackerIndices(round)) {
        const g = round.games[i] || blankGame(i);
        us += scoreAtTurn(g, predictionFor(slotFor(g, i), g.oppArmy), turn);
      }
      pts.push(us);
    }
    return pts;
  }

  function trackerTurnChartSvg(hist, t) {
    const W = 440, H = 256, L = 44, R = 78, T = 20, B = 40;
    const pw = W - L - R, ph = H - T - B;
    const pad = t.total * 0.08;
    let lo = Math.max(0, Math.floor(Math.min(t.lossLine, ...hist) - pad));
    let hi = Math.min(t.total, Math.ceil(Math.max(t.winLine, ...hist) + pad));
    if (hi - lo < 12) { lo = Math.max(0, lo - 6); hi = Math.min(t.total, hi + 6); }
    const y = v => T + ph * (1 - (v - lo) / (hi - lo));
    const x = i => L + pw * (i / TURNS);
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Projected team total by turn. Latest projection ${hist[hist.length - 1]} of ${t.total}. Win line ${t.winLine}.">`;
    for (let j = 0; j <= 4; j++) {
      const v = Math.round(lo + (hi - lo) * j / 4);
      s += `<line class="tc-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`;
      s += `<text class="tc-axis" x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>`;
    }
    s += `<rect class="tc-band" x="${L}" y="${y(t.winLine)}" width="${pw}" height="${Math.max(0, y(t.lossLine) - y(t.winLine))}"/>`;
    s += `<line class="tc-line-win" x1="${L}" x2="${W - R}" y1="${y(t.winLine)}" y2="${y(t.winLine)}"/>`;
    s += `<line class="tc-line-loss" x1="${L}" x2="${W - R}" y1="${y(t.lossLine)}" y2="${y(t.lossLine)}"/>`;
    const close = (y(t.lossLine) - y(t.winLine)) < 12;
    s += `<text class="tc-line-label-win" x="${W - R + 6}" y="${y(t.winLine) + (close ? -1 : 3)}">Win ${t.winLine}+</text>`;
    s += `<text class="tc-line-label-loss" x="${W - R + 6}" y="${y(t.lossLine) + (close ? 10 : 3)}">Loss ${t.lossLine}−</text>`;
    if (hist.length > 1) s += `<polyline class="tc-path" points="${hist.map((v, i) => x(i) + ',' + y(v)).join(' ')}"/>`;
    hist.forEach((v, i) => {
      s += `<circle class="tc-dot-${resultFor(v, t)}" cx="${x(i)}" cy="${y(v)}" r="5"/>`;
      s += `<text class="tc-pt" x="${x(i)}" y="${y(v) - 10}" text-anchor="middle">${v}</text>`;
    });
    for (let i = 0; i <= TURNS; i++) {
      s += `<text class="tc-axis${i > t.cur ? ' tc-axis-faint' : ''}" x="${x(i)}" y="${H - 16}" text-anchor="middle">${i === 0 ? 'Start' : 'T' + i}</text>`;
    }
    s += '</svg>';
    return s;
  }

  function trackerChartSvg(t) {
    const W = 440, H = 296, L = 44, R = 78, T = 16, B = 62;
    const pw = W - L - R, ph = H - T - B;
    const y = v => T + ph * (1 - v / t.total);
    const bw = 96;
    const xUs = L + pw * 0.25 - bw / 2;
    const xThem = L + pw * 0.75 - bw / 2;
    let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Team points: your team ${t.us}, opponent ${t.them}. Win line ${t.winLine} of ${t.total}.">`;
    [0, 0.25, 0.5, 0.75, 1].forEach(f => {
      const v = Math.round(t.total * f);
      s += `<line class="tc-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/>`;
      s += `<text class="tc-axis" x="${L - 6}" y="${y(v) + 3}" text-anchor="end">${v}</text>`;
    });
    s += `<rect class="tc-band" x="${L}" y="${y(t.winLine)}" width="${pw}" height="${Math.max(0, y(t.lossLine) - y(t.winLine))}"/>`;
    const barH = v => Math.max(0, y(0) - y(v));
    s += `<rect class="tc-bar-${t.result}" x="${xUs}" y="${y(t.us)}" width="${bw}" height="${barH(t.us)}" rx="3"/>`;
    s += `<rect class="tc-bar-opp" x="${xThem}" y="${y(t.them)}" width="${bw}" height="${barH(t.them)}" rx="3"/>`;
    s += `<line class="tc-line-win" x1="${L}" x2="${W - R}" y1="${y(t.winLine)}" y2="${y(t.winLine)}"/>`;
    s += `<line class="tc-line-loss" x1="${L}" x2="${W - R}" y1="${y(t.lossLine)}" y2="${y(t.lossLine)}"/>`;
    const close = (y(t.lossLine) - y(t.winLine)) < 12;
    s += `<text class="tc-line-label-win" x="${W - R + 6}" y="${y(t.winLine) + (close ? -1 : 3)}">Win ${t.winLine}+</text>`;
    s += `<text class="tc-line-label-loss" x="${W - R + 6}" y="${y(t.lossLine) + (close ? 10 : 3)}">Loss ${t.lossLine}−</text>`;
    s += `<text class="tc-label" x="${xUs + bw / 2}" y="${H - 34}" text-anchor="middle">${t.n === 1 ? 'You' : 'Your team'}</text>`;
    s += `<text class="tc-label" x="${xThem + bw / 2}" y="${H - 34}" text-anchor="middle">Opponent</text>`;
    s += `<text class="tc-value" x="${xUs + bw / 2}" y="${H - 11}" text-anchor="middle">${t.us}</text>`;
    s += `<text class="tc-value" x="${xThem + bw / 2}" y="${H - 11}" text-anchor="middle">${t.them}</text>`;
    s += '</svg>';
    return s;
  }

  function renderTrackerTabs(active) {
    $('tracker-round-tabs').innerHTML = state.tracker.rounds.map(r => {
      const t = roundTotals(r);
      const chip = `<span class="round-chip r-${t.result}${t.allFinal ? '' : ' is-pred'}" title="${t.allFinal ? 'Final' : 'Predicted'}">${RESULT_TEXT[t.result][0]}</span>`;
      return `<button type="button" class="round-tab${r.id === active.id ? ' active' : ''}" data-round-id="${esc(r.id)}">${esc(r.name || 'Round')}${chip}</button>`;
    }).join('');
  }

  function trendGroup(side, name, val) {
    const btn = (dir, label, cls, word) =>
      `<button type="button" class="trend-btn ${cls}${val === dir ? ' on' : ''}" data-act="trend" data-side="${side}" data-dir="${dir}" aria-pressed="${val === dir}" aria-label="${esc(name)} trending ${word}">${label}</button>`;
    return `<div class="trend-group"><span class="trend-name">${esc(name)} trend</span>${btn(-1, '−', 'trend-down', 'down')}${btn(1, '+', 'trend-up', 'up')}</div>`;
  }

  function scoreSummaryText(r) {
    if (r.k === 0) return 'No turn scores yet';
    return `After turn ${r.k}: ${r.last} – ${GAME_POINTS - r.last}`;
  }

  function renderTrackerGames(round) {
    const slotOpts = state.myTeam.map((p, k) =>
      `<option value="${k}">${esc(p.name || ('Player ' + (k + 1)))} (${esc(p.army || 'no army')})</option>`).join('');
    const wrap = $('tracker-games');
    let html = '';
    const viewer = isTeamViewer();
    for (const i of trackerIndices(round)) {
      const g = round.games[i];
      const r = gameResult(g, i);
      const armies = state.factions.includes(g.oppArmy) || !g.oppArmy ? state.factions : [g.oppArmy, ...state.factions];
      const armyOpts = '<option value="">Choose opponent army…</option>' +
        armies.map(a => `<option value="${esc(a)}"${a === g.oppArmy ? ' selected' : ''}>${esc(a)}</option>`).join('');
      let pred;
      if (!g.oppArmy) pred = `<span>Pick an opponent army to see the matrix prediction</span>`;
      else if (r.pr.rated) pred = `<span class="cell-pill cell-${esc(ratingClass(r.pr.id))}">${esc(ratingLabel(r.pr.id))}</span><span>predicts ${r.pr.points} points</span>`;
      else pred = `<span class="cell-pill cell-unknown">No rating</span><span>defaults to ${r.pr.points} points</span>`;
      const ourName = (state.myTeam[r.slot] && state.myTeam[r.slot].name) || ('Player ' + (r.slot + 1));
      const staticFields = `<div class="tg-static">
            <div><span class="field-label">You</span><strong>${esc(ourName)}</strong> <span class="muted">${esc((state.myTeam[r.slot] && state.myTeam[r.slot].army) || '')}</span></div>
            <div><span class="field-label">Opponent</span><strong>${esc(g.oppArmy || 'Not set yet')}</strong>${g.oppPlayer ? ` <span class="muted">${esc(g.oppPlayer)}</span>` : ''}</div>
          </div>`;
      let grid = '<span></span>' + g.turns.map((_, k) => `<span class="tg-turn-h${(g.turn || 0) === k + 1 ? ' is-current-turn' : ''}" data-t="${k}">T${k + 1}</span>`).join('');
      grid += '<span class="tg-side">Score</span>' + g.turns.map((v, k) =>
        `<input class="input${(g.turn || 0) === k + 1 ? ' is-current-turn' : ''}" type="number" inputmode="numeric" min="0" max="20" step="1" data-f="turn" data-t="${k}" aria-label="Turn ${k + 1} score out of 20" value="${Number.isFinite(v) ? v : ''}" />`).join('');
      html += `
        <div class="tracker-game" data-idx="${i}">
          <div class="tg-head">
            <div class="tg-head-left">
              <span class="tg-num">Game ${i + 1}</span>
              <span class="tg-status${r.final ? ' is-final' : (r.source === 'matrix' ? '' : ' is-proj')}">${gameStatusText(r)}</span>
            </div>
            <div class="tg-head-actions">
              <button type="button" class="btn btn-small tg-turn-btn${(g.turn || 0) > 0 ? ' is-live' : ''}" data-act="cycle-turn" aria-label="Current turn: ${(g.turn || 0) === 0 ? 'not started' : g.turn + ' of ' + TURNS}. Tap for the next turn.">${turnButtonText(g)}</button>
              <button type="button" class="btn btn-ghost btn-small" data-act="fill-projection">Fill ${r.proj} – ${GAME_POINTS - r.proj}</button>
            </div>
          </div>
          ${viewer ? staticFields : `<div class="tg-fields">
            <label class="field"><span class="field-label">Your player</span>
              <select class="input" data-f="slot">${slotOpts.replace(`value="${r.slot}"`, `value="${r.slot}" selected`)}</select></label>
            <label class="field"><span class="field-label">Opponent army</span>
              <select class="input" data-f="oppArmy">${armyOpts}</select></label>
            <label class="field"><span class="field-label">Opponent player</span>
              <input class="input" type="text" data-f="oppPlayer" maxlength="60" placeholder="Optional" value="${esc(g.oppPlayer || '')}" /></label>
          </div>`}
          <div class="tg-score-row">
            <div class="tg-pred">${pred}</div>
            <label class="field"><span class="field-label">Final points (0–20)</span>
              <input class="input" type="number" inputmode="numeric" min="0" max="20" step="1" data-f="points"
                placeholder="${r.us}" value="${Number.isFinite(g.points) ? g.points : ''}" /></label>
            <div class="tg-split-wrap"><div class="tg-split"><strong>${r.us}</strong> – ${r.them}</div>
              <div class="tg-bar"><div class="tg-bar-fill" style="width:${(r.us / GAME_POINTS) * 100}%"></div></div></div>
            <button type="button" class="btn btn-ghost btn-small" data-act="reset-game">Use projection</button>
          </div>
          <div class="tg-turns">
            <div class="tg-turns-head">
              <span class="tg-sub">Score after each turn</span>
              <span class="tg-vp">${scoreSummaryText(r)}</span>
              <button type="button" class="btn btn-ghost btn-small" data-act="clear-turns">Clear turns</button>
            </div>
            <div class="tg-turn-grid">${grid}</div>
            <div class="tg-trends">
              ${trendGroup('us', ourName, g.trendUs || 0)}
            </div>
          </div>
        </div>`;
    }
    wrap.innerHTML = html;
  }

  function renderTrackerSummary(active) {
    const rounds = state.tracker.rounds;
    let html = '<thead><tr><th>Round</th><th>Opponent</th><th>Score</th><th>Diff</th><th>Result</th></tr></thead><tbody>';
    let w = 0, d = 0, l = 0, pf = 0, pa = 0, done = 0;
    for (const r of rounds) {
      const t = roundTotals(r);
      if (t.allFinal) { done++; pf += t.us; pa += t.them; if (t.result === 'win') w++; else if (t.result === 'loss') l++; else d++; }
      html += `<tr data-round-id="${esc(r.id)}"${r.id === active.id ? ' class="is-active"' : ''}>
        <td><span class="army-name">${esc(r.name || 'Round')}</span></td>
        <td>${esc(r.opponent || '—')}</td>
        <td>${t.us} – ${t.them}</td>
        <td class="score-cell ${t.diff > 0 ? 'pos' : (t.diff < 0 ? 'neg' : '')}">${t.diff > 0 ? '+' : ''}${t.diff}</td>
        <td><span class="round-chip r-${t.result}${t.allFinal ? '' : ' is-pred'}">${RESULT_TEXT[t.result]}${t.allFinal ? '' : ' (pred.)'}</span></td>
      </tr>`;
    }
    html += '</tbody>';
    $('tracker-summary-table').innerHTML = html;
    $('tracker-record').textContent = done === 0
      ? 'No finished rounds yet. A round counts once all of its games have a final score.'
      : `Finished rounds: ${w}W ${d}D ${l}L · points for ${pf} · points against ${pa}`;
  }

  function renderTrackerSettings() {
    const t = state.tracker;
    const n = state.format, total = n * GAME_POINTS, wd = trackerWinDiff();
    const winLine = Math.ceil((total + wd) / 2);
    let html = `<p class="settings-note">A round is won when a team finishes at least ${wd} points ahead, which means ${winLine}+ of ${total} points (${total - winLine} or fewer is a loss). Anything closer is a draw.</p>
      <div class="settings-grid">
        <label class="field"><span class="field-label">Win differential (${n}-man)</span>
          <input class="input" type="number" min="1" max="${total}" step="1" data-setting="winDiff" value="${wd}" /></label>
      </div>
      <p class="settings-heading">Predicted points per matrix rating</p>
      <div class="settings-grid">`;
    for (const s of state.scale) {
      html += `<label class="field"><span class="field-label">${esc(s.label)}</span>
        <input class="input" type="number" min="0" max="20" step="1" data-setting="pred" data-id="${esc(s.id)}" value="${predictedPointsFor(s.id)}" /></label>`;
    }
    html += `<label class="field"><span class="field-label">No rating yet</span>
        <input class="input" type="number" min="0" max="20" step="1" data-setting="unrated" value="${t.unrated}" /></label>
      </div>
      <p class="settings-heading">Turn tracking</p>
      <p class="settings-note">Each turn box holds your running score for the game out of 20 (the opponent gets the rest). The projection is the latest turn score, or the matrix prediction before turn 1. The trend arrow adds or subtracts the amount below for every turn still to come after the current turn. Fill banks the current projection into the current turn's box, moves on to the next turn and clears the arrow. A game is final once its turn 5 box has a score.</p>
      <div class="settings-grid">
        <label class="field"><span class="field-label">Trend effect (points per remaining turn)</span>
          <input class="input" type="number" min="0" max="10" step="0.5" data-setting="trendPts" value="${t.trendPts}" /></label>
      </div>
      <button type="button" class="btn btn-ghost btn-small" data-setting="reset">Reset scoring defaults</button>`;
    $('tracker-settings-body').innerHTML = html;
  }

  // Cheap refresh used while typing scores: keeps input focus
  function renderTrackerDerived(round) {
    round = round || ensureTrackerRound();
    const t = roundTotals(round);
    $('tracker-chart').innerHTML = trackerChartSvg(t);
    const hist = trackerTurnHistory(round, t);
    $('tracker-turn-chart').innerHTML = trackerTurnChartSvg(hist, t);
    $('tracker-turn-note').textContent = t.cur === 0
      ? 'Log turn scores in the games below and this line will move with the match.'
      : 'Latest point includes trend arrows and any typed final scores; earlier points use matrix and turn scores only.';
    const sign = t.diff > 0 ? '+' : '';
    const label = t.allFinal ? ('Final result: ' + RESULT_TEXT[t.result]) : ('Predicting ' + t.result);
    const v = $('tracker-verdict');
    v.className = 'tracker-verdict verdict-' + t.result;
    const turnText = t.cur > 0 ? `furthest game on turn ${t.cur}` : 'no turns started';
    v.innerHTML = `<span class="verdict-label">${label}</span>
      <span class="verdict-sub">${t.us} – ${t.them} · differential ${sign}${t.diff} · win or loss needs ±${t.wd} (${t.winLine}+ of ${t.total}) · ${t.n === 1 ? (t.finals ? 'game final' : 'game in progress') : t.finals + ' of ' + t.n + ' games final'} · ${turnText}</span>`;
    for (const i of trackerIndices(round)) {
      const row = document.querySelector(`.tracker-game[data-idx="${i}"]`);
      if (!row) continue;
      const g = round.games[i];
      const r = gameResult(g, i);
      const st = row.querySelector('.tg-status');
      st.textContent = gameStatusText(r);
      st.classList.toggle('is-final', r.final);
      st.classList.toggle('is-proj', !r.final && r.source !== 'matrix');
      const tb = row.querySelector('[data-act="cycle-turn"]');
      tb.textContent = turnButtonText(g);
      tb.classList.toggle('is-live', (g.turn || 0) > 0);
      tb.setAttribute('aria-label', 'Current turn: ' + ((g.turn || 0) === 0 ? 'not started' : g.turn + ' of ' + TURNS) + '. Tap for the next turn.');
      row.querySelector('[data-act="fill-projection"]').textContent = `Fill ${r.proj} – ${GAME_POINTS - r.proj}`;
      row.querySelectorAll('[data-t]').forEach(el => {
        el.classList.toggle('is-current-turn', Number(el.getAttribute('data-t')) + 1 === (g.turn || 0));
      });
      row.querySelector('.tg-split').innerHTML = `<strong>${r.us}</strong> – ${r.them}`;
      row.querySelector('.tg-bar-fill').style.width = ((r.us / GAME_POINTS) * 100) + '%';
      row.querySelector('.tg-vp').textContent = scoreSummaryText(r);
      const pts = row.querySelector('input[data-f="points"]');
      if (pts) pts.placeholder = String(r.us);
      row.querySelectorAll('.trend-btn').forEach(b => {
        const val = g.trendUs || 0;
        const on = val === Number(b.getAttribute('data-dir'));
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    if (!isTeamViewer()) {
      renderTrackerTabs(round);
      renderTrackerSummary(round);
    }
  }

  // Player screen: only their own game from the captain's active round.
  function renderTrackerViewer() {
    const round = state.tracker.rounds.find(r => r.id === trackerSync.activeId);
    const wait = $('tracker-wait-panel'), banner = $('tracker-viewer-banner');
    const live = document.querySelectorAll('#tracker-view .tracker-live-panel');
    if (!round) {
      wait.hidden = false; banner.hidden = true;
      live.forEach(p => { p.hidden = true; });
      $('tracker-wait-text').textContent = trackerSync.unavailable
        ? 'Live tracking isn’t set up for this team yet. Ask your captain to run SUPABASE_TRACKER.sql in Supabase.'
        : (trackerSync.live ? 'Waiting for your captain to start a round…' : 'Connecting to your captain…');
      return;
    }
    wait.hidden = true; banner.hidden = false;
    live.forEach(p => { p.hidden = false; });
    while (round.games.length < state.format) round.games.push(blankGame(round.games.length));
    const idx = ownGameIndex(round);
    banner.textContent = (round.name || 'Round') + (round.opponent ? ' · vs ' + round.opponent : '') + ' · Game ' + (idx + 1);
    renderTrackerGames(round);
    renderTrackerDerived(round);
  }

  function renderTracker() {
    if (isTeamViewer()) { renderTrackerViewer(); return; }
    const round = ensureTrackerRound();
    const nameEl = $('tracker-round-name'), oppEl = $('tracker-round-opp');
    if (document.activeElement !== nameEl) nameEl.value = round.name;
    if (document.activeElement !== oppEl) oppEl.value = round.opponent;
    renderTrackerGames(round);
    renderTrackerSettings();
    renderTrackerDerived(round);
  }

  function twoStep(btn, armedLabel, action) {
    if (btn._armed) { clearTimeout(btn._t); btn._armed = false; btn.textContent = btn._label; action(); return; }
    btn._label = btn.textContent;
    btn._armed = true;
    btn.textContent = armedLabel;
    btn._t = setTimeout(() => { btn._armed = false; btn.textContent = btn._label; }, 4000);
  }

  function bindTracker() {
    const t = () => state.tracker;
    const activeRound = () => ensureTrackerRound();

    $('tracker-add-round').addEventListener('click', () => {
      const r = newTrackerRound(t().rounds.length + 1);
      t().rounds.push(r);
      t().activeRound = r.id;
      trackerSave();
      renderTracker();
    });

    const pickRound = (e) => {
      const el = e.target.closest('[data-round-id]');
      if (!el) return;
      t().activeRound = el.getAttribute('data-round-id');
      trackerSave();
      renderTracker();
    };
    $('tracker-round-tabs').addEventListener('click', pickRound);
    $('tracker-summary-table').addEventListener('click', pickRound);

    $('tracker-round-name').addEventListener('input', (e) => {
      const r = activeRound(); r.name = e.target.value.slice(0, 40); trackerSave();
      renderTrackerTabs(r); renderTrackerSummary(r);
    });
    $('tracker-round-opp').addEventListener('input', (e) => {
      const r = activeRound(); r.opponent = e.target.value.slice(0, 60); trackerSave();
      renderTrackerSummary(r);
    });

    $('tracker-fill-opp').addEventListener('click', () => {
      const r = activeRound();
      for (let i = 0; i < state.format; i++) {
        const o = state.oppTeam[i] || {};
        r.games[i].oppArmy = o.army || '';
        r.games[i].oppPlayer = o.name || '';
      }
      trackerSave();
      renderTracker();
    });

    $('tracker-reset-round').addEventListener('click', (e) => {
      twoStep(e.currentTarget, 'Click again to clear everything', () => {
        const rd = activeRound();
        rd.games.forEach((g, i) => { g.points = null; g.turns = blankTurns(); g.turn = 0; g.trendUs = 0; markGameDirty(rd, i); });
        trackerSave();
        renderTracker();
      });
    });

    $('tracker-delete-round').addEventListener('click', (e) => {
      twoStep(e.currentTarget, 'Click again to delete', () => {
        const r = activeRound();
        const idx = t().rounds.indexOf(r);
        t().rounds.splice(idx, 1);
        t().activeRound = t().rounds.length ? t().rounds[Math.max(0, idx - 1)].id : '';
        trackerSave();
        renderTracker();
      });
    });

    const games = $('tracker-games');
    const gameOf = (el) => {
      const i = Number(el.closest('.tracker-game').getAttribute('data-idx'));
      const round = activeRound();
      const g = round.games[i];
      if (!Array.isArray(g.turns)) g.turns = blankTurns();
      markGameDirty(round, i); // stamps the edit so the newest change wins when syncing
      return g;
    };
    games.addEventListener('change', (e) => {
      const el = e.target.closest('[data-f]');
      if (!el) return;
      const g = gameOf(el);
      const f = el.getAttribute('data-f');
      if (f === 'turn') { trackerSave(); return; }
      if (f === 'slot') g.slot = Number(el.value);
      else if (f === 'oppArmy') g.oppArmy = el.value;
      else if (f === 'points') {
        g.points = el.value === '' ? null : Math.min(20, Math.max(0, Math.round(Number(el.value) || 0)));
      }
      trackerSave();
      if (f !== 'oppPlayer') renderTracker();
    });
    games.addEventListener('input', (e) => {
      const el = e.target.closest('[data-f]');
      if (!el) return;
      const g = gameOf(el);
      const f = el.getAttribute('data-f');
      if (f === 'oppPlayer') { g.oppPlayer = el.value.slice(0, 60); trackerSave(); }
      else if (f === 'points') {
        if (el.value === '') g.points = null;
        else { const n = Number(el.value); g.points = Number.isFinite(n) ? Math.min(20, Math.max(0, Math.round(n))) : null; }
        trackerSave();
        renderTrackerDerived();
      } else if (f === 'turn') {
        const k = Number(el.getAttribute('data-t'));
        const n = Number(el.value);
        g.turns[k] = (el.value === '' || !Number.isFinite(n)) ? null : Math.min(GAME_POINTS, Math.max(0, Math.round(n)));
        const logged = turnScores(g).logged;
        if ((g.turn || 0) < logged) g.turn = logged; // scoring turn 3 means the game is at least on turn 3
        trackerSave();
        renderTrackerDerived();
      }
    });
    games.addEventListener('click', (e) => {
      const b = e.target.closest('[data-act]');
      if (!b) return;
      const act = b.getAttribute('data-act');
      const i = Number(b.closest('.tracker-game').getAttribute('data-idx'));
      const g = gameOf(b);
      if (act === 'reset-game') { g.points = null; trackerSave(); renderTracker(); }
      else if (act === 'clear-turns') { g.turns = blankTurns(); g.turn = 0; g.trendUs = 0; trackerSave(); renderTracker(); }
      else if (act === 'cycle-turn') {
        g.turn = ((g.turn || 0) + 1) % (TURNS + 1);
        trackerSave();
        renderTrackerDerived();
      } else if (act === 'fill-projection') {
        // Drop the current projection into the current turn's box (turn 1 if the game hasn't started),
        // then move on to the next turn. The game only becomes final once the turn 5 box is filled.
        const proj = gameResult(g, i).proj;
        if (!(g.turn > 0)) g.turn = 1;
        g.turns[g.turn - 1] = proj;
        if (g.turn < TURNS) g.turn += 1;
        g.trendUs = 0; // the trend is now part of the score, so don't count it twice
        trackerSave();
        renderTracker();
      } else if (act === 'trend') {
        const dir = Number(b.getAttribute('data-dir'));
        g.trendUs = g.trendUs === dir ? 0 : dir;
        trackerSave();
        renderTrackerDerived();
      }
    });

    const settings = $('tracker-settings-body');
    settings.addEventListener('change', (e) => {
      const el = e.target.closest('[data-setting]');
      if (!el || el.tagName === 'BUTTON') return;
      const kind = el.getAttribute('data-setting');
      const n = Number(el.value);
      if (!Number.isFinite(n)) { renderTracker(); return; }
      if (kind === 'winDiff') t().winDiff[state.format] = Math.min(state.format * GAME_POINTS, Math.max(1, Math.round(n)));
      else if (kind === 'unrated') t().unrated = Math.min(20, Math.max(0, Math.round(n)));
      else if (kind === 'trendPts') t().trendPts = Math.min(10, Math.max(0, Math.round(n * 2) / 2));
      else if (kind === 'pred') t().predicted[el.getAttribute('data-id')] = Math.min(20, Math.max(0, Math.round(n)));
      trackerSave();
      renderTracker();
    });
    settings.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-setting="reset"]');
      if (!b) return;
      const d = defaultTracker();
      t().winDiff = d.winDiff; t().predicted = d.predicted; t().unrated = d.unrated; t().trendPts = d.trendPts;
      trackerSave();
      renderTracker();
    });
  }

  // -------------------- Player detail (captain) --------------------
  const playerDetail = { slot: -1 };

  function bindPlayerDetail() {
    const wrap = $('captain-team-cards');
    wrap.addEventListener('click', (e) => {
      const card = e.target.closest('[data-slot]');
      if (card) openPlayerDetail(Number(card.getAttribute('data-slot')));
    });
    wrap.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      const card = e.target.closest('[data-slot]');
      if (!card) return;
      e.preventDefault();
      openPlayerDetail(Number(card.getAttribute('data-slot')));
    });
    $('player-detail-close').addEventListener('click', closePlayerDetail);
    $('player-detail-done').addEventListener('click', closePlayerDetail);
    $('player-detail-modal').addEventListener('click', (e) => {
      if (e.target === $('player-detail-modal')) closePlayerDetail();
    });
    $('player-detail-filter').addEventListener('change', renderPlayerDetail);
    $('player-detail-edit').addEventListener('click', () => {
      const slot = playerDetail.slot;
      if (slot < 0) return;
      state.activePlayerSlot = slot;
      persist();
      closePlayerDetail();
      showView('player-view');
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('player-detail-modal').classList.contains('open')) closePlayerDetail();
    });
  }

  function openPlayerDetail(slot) {
    if (!(slot >= 0 && slot < state.myTeam.length)) return;
    playerDetail.slot = slot;
    $('player-detail-filter').value = 'rated';
    renderPlayerDetail();
    $('player-detail-modal').classList.add('open');
    $('player-detail-modal').setAttribute('aria-hidden', 'false');
  }

  function closePlayerDetail() {
    playerDetail.slot = -1;
    $('player-detail-modal').classList.remove('open');
    $('player-detail-modal').setAttribute('aria-hidden', 'true');
  }

  function renderPlayerDetail() {
    const slot = playerDetail.slot;
    const p = state.myTeam[slot];
    if (!p) { closePlayerDetail(); return; }
    const m = getMatrix(slot);
    const total = state.factions.length;
    const rated = countRated(slot);
    $('player-detail-kicker').textContent = 'Slot ' + (slot + 1);
    $('player-detail-title').textContent = p.name || ('Player ' + (slot + 1));
    $('player-detail-sub').textContent = (p.army || 'No army selected') + ' · ' + rated + ' of ' + total + ' factions rated';
    $('player-detail-edit').hidden = isTeamViewer();

    // Summary chips: how many factions sit at each rating
    const counts = {};
    for (const f of state.factions) { const r = m[f] && m[f].rating; if (r) counts[r] = (counts[r] || 0) + 1; }
    $('player-detail-summary').innerHTML = state.scale
      .filter(s => counts[s.id])
      .map(s => `<span class="cell-pill cell-${esc(s.className)}">${esc(shortLabel(s.id))} · ${counts[s.id]}</span>`)
      .join('') || '<span class="detail-empty">No ratings yet.</span>';

    const filter = $('player-detail-filter').value;
    let list;
    if (filter === 'opponent') list = getOpponentArmies();
    else if (filter === 'all') list = [...state.factions];
    else list = state.factions.filter(f => m[f] && m[f].rating);
    list.sort((a, b) => {
      const ra = m[a] && m[a].rating, rb = m[b] && m[b].rating;
      if (!!ra !== !!rb) return ra ? -1 : 1;
      const d = scoreForRating(rb) - scoreForRating(ra);
      return d || a.localeCompare(b);
    });

    let html = '<thead><tr><th>Faction</th><th>Rating</th><th>Score</th></tr></thead><tbody>';
    for (const f of list) {
      const e = m[f] || {};
      const hasRating = !!e.rating;
      const score = scoreForRating(e.rating);
      const scoreText = hasRating ? (score > 0 ? '+' + score : String(score)) : '';
      const pill = hasRating
        ? `<span class="cell-pill cell-${esc(ratingClass(e.rating))}">${esc(ratingLabel(e.rating))}</span>`
        : '<span class="cell-pill cell-unknown">—</span>';
      const note = e.notes ? `<span class="detail-note">${esc(e.notes)}</span>` : '';
      html += `<tr><td><span class="army-name">${esc(f)}</span>${note}</td><td>${pill}</td><td class="score-cell ${score > 0 ? 'pos' : (score < 0 ? 'neg' : '')}">${scoreText}</td></tr>`;
    }
    if (list.length === 0) {
      const msg = filter === 'opponent' ? 'No opponent armies are set yet.' : 'No rated factions yet.';
      html += `<tr><td colspan="3" class="empty-state">${msg}</td></tr>`;
    }
    html += '</tbody>';
    $('player-detail-table').innerHTML = html;
  }

  // -------------------- Scale modal --------------------
  function bindScaleModal() {
    $('edit-scale-btn').addEventListener('click', openScaleModal);
    $('scale-modal-close').addEventListener('click', closeScaleModal);
    $('scale-modal').addEventListener('click', (e) => {
      if (e.target === $('scale-modal')) closeScaleModal();
    });
    $('scale-reset-btn').addEventListener('click', () => {
      state.scale = JSON.parse(JSON.stringify(DEFAULT_SCALE));
      renderScaleEditor();
    });
    $('scale-save-btn').addEventListener('click', saveScale);
  }

  function openScaleModal() {
    renderScaleEditor();
    $('scale-modal').classList.add('open');
    $('scale-modal').setAttribute('aria-hidden', 'false');
  }
  function closeScaleModal() {
    $('scale-modal').classList.remove('open');
    $('scale-modal').setAttribute('aria-hidden', 'true');
  }

  function renderScaleEditor() {
    const wrap = $('scale-editor');
    wrap.innerHTML = `
      <div class="scale-row" style="font-size:10px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ink-faint);padding:0 4px;">
        <span></span><span>Label</span><span>Score</span><span>Color key</span>
      </div>
    ` + state.scale.map((r, idx) => `
      <div class="scale-row" data-scale-idx="${idx}">
        <div class="scale-swatch-wrap"><span class="legend-swatch" style="background:${swatchColor(r.className)};border-color:${swatchBorder(r.className)}"></span></div>
        <input class="input" data-scale-field="label" value="${esc(r.label)}" />
        <input class="input" data-scale-field="score" type="number" step="1" value="${esc(r.score)}" />
        <select class="input" data-scale-field="className">
          ${['booyah','good','draw','volatile','bad'].map(c => `<option value="${c}" ${r.className===c?'selected':''}>${c}</option>`).join('')}
        </select>
      </div>
    `).join('');
  }

  function saveScale() {
    const rows = $('scale-editor').querySelectorAll('.scale-row[data-scale-idx]');
    const next = [];
    rows.forEach(row => {
      const idx = Number(row.getAttribute('data-scale-idx'));
      const base = state.scale[idx];
      if (!base) return;
      const label = row.querySelector('[data-scale-field="label"]').value.trim() || base.label;
      const score = Number(row.querySelector('[data-scale-field="score"]').value);
      const className = row.querySelector('[data-scale-field="className"]').value || base.className;
      next.push({ ...base, label, score: Number.isFinite(score) ? score : base.score, className });
    });
    if (next.length > 0) state.scale = next;
    touch();
    closeScaleModal();
    renderLegend();
    renderPlayerMatrix();
    renderCaptain();
    renderPairings();
  }
  // -------------------- Wiring / init --------------------
  function bindNav() {
    document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
      btn.addEventListener('click', () => showView(btn.dataset.view));
    });
    $('captain-opponent-team').addEventListener('change', () => renderCaptainMatrix());
  }

  function renderAll() {
    clampSlot();
    $('pill-format').textContent = state.format + '-man';
    renderPlayer();
    renderCaptain();
    renderSimulator();
    renderSetup();
    // keep current view
    const active = document.querySelector('.view.active');
    if (active) showView(active.id);
    else showView('player-view');
  }

  function init() {
    readSharedParams();
    bindNav();
    document.addEventListener('visibilitychange', () => { if (document.hidden) flushPendingNow(); });
    window.addEventListener('pagehide', flushPendingNow);
    bindCaptainFullscreen();
    bindPlayerDetail();
    bindTracker();
    bindPlayerEvents();
    bindSimulatorEvents();
    bindSetupEvents();
    bindScaleModal();
    bindSharedEvents();
    bindLandingEvents();
    // initial render
    $('pill-format').textContent = state.format + '-man';
    renderPlayer();
    renderCaptain();
    renderSetup();
    resetSimulator();
    showView('player-view');

    if (shared.enabled) {
      renderSharedPanel();
      closeLandingModal();
      (async () => {
        await loadSharedTeam(false);
        if (shared.role === 'captain') {
          await refreshSharedPlayers(false);
        } else {
          await loadSharedPlayer(false);
        }
        shared.ready = true;
        setSharedStatus('Connected');
        startSharedPolling();
        renderAll();
        renderSharedPanel();
        showView(shared.role === 'captain' ? 'captain-view' : 'player-view');
      })();
    } else {
      // Show team login/create gate on first open unless local mode is explicitly requested.
      const params = new URLSearchParams(location.search);
      const localOnly = params.get('local') === '1';
      if (!localOnly) openLandingModal();
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();


