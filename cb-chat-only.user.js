// ==UserScript==
// @name         CB Chat Only
// @namespace    cb-chat-only
// @homepageURL  https://github.com/nue-ax/cb-chat-only-userscript
// @supportURL   https://github.com/nue-ax/cb-chat-only-userscript/issues
// @updateURL    https://raw.githubusercontent.com/nue-ax/cb-chat-only-userscript/main/cb-chat-only.user.js
// @downloadURL  https://raw.githubusercontent.com/nue-ax/cb-chat-only-userscript/main/cb-chat-only.user.js
// @license      MIT
// @version      1.27
// @description  Chat-only app for Chaturbate: a Following list, full-screen chat, no video or pictures, nicknames, profile editing and a settings page.
// @match        https://chaturbate.com/*
// @match        https://*.chaturbate.com/*
// @run-at       document-start
// @noframes
// @connect      chaturbate.com
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM.getValue
// @grant        GM.setValue
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// ==/UserScript==

(function () {
  'use strict';

  const VERSION = '1.27';

  // ---------- storage (works in Violentmonkey, Tampermonkey and the iOS "Userscripts" app) ----------
  const store = {
    async get(key, fallback) {
      try {
        if (typeof GM !== 'undefined' && GM.getValue) {
          const v = await GM.getValue(key);
          if (v !== undefined) return JSON.parse(v);
        } else if (typeof GM_getValue === 'function') {
          const v = GM_getValue(key);
          if (v !== undefined) return JSON.parse(v);
        }
      } catch (e) { /* fall through to localStorage */ }
      try {
        const v = localStorage.getItem('cbc:' + key);
        if (v != null) return JSON.parse(v);
      } catch (e) { /* ignore */ }
      return fallback;
    },
    async set(key, value) {
      const s = JSON.stringify(value);
      try {
        if (typeof GM !== 'undefined' && GM.setValue) await GM.setValue(key, s);
        else if (typeof GM_setValue === 'function') GM_setValue(key, s);
      } catch (e) { /* ignore */ }
      try { localStorage.setItem('cbc:' + key, s); } catch (e) { /* ignore */ }
    },
  };

  const DEFAULTS = {
    privacy: true, appMode: true, followingHome: true, showEmotes: false, safeTitle: true,
    followSort: 'name', showOffline: true, chatFont: 15, msgMode: true, homeTab: 'following', notifyOn: false, notifyDms: false, dmStyle: true, roomStyle: true, hideChatImages: true, hideNotices: false, theme: 'midnight', hideTips: false, customDm: true,
    quickHide: true, shakeHide: false, hidePreviews: false, pinHash: '', lockAfter: 5,
    quickReplies: ['Hey! How are you?', 'Brb 🙂', 'Talk later 👋'], translateTo: '',
    quietOn: false, quietFrom: '23:00', quietTo: '08:00', roomFilter: false, recentEmoji: [], discreetLogin: true, keepSignedIn: true, sidebar: true, sideSlim: false, publicMode: true, pmLines: true, pmTabs: true, pmMoney: true, pmMask: true, pmWords: true, videoTapHide: true, siteVideoControls: false, peekBlur: false, peekAfter: 10, swipeReply: true, newLine: true, hideOnLeave: true, plainNotify: false,
  };
  let settings = { ...DEFAULTS };
  let armVeil = () => {}; // set by setupVeil
  let nicks = {}; // lowercase username -> nickname
  // Video shown for one room only, while you're on that page. Never remembered: every room
  // (and every reload) opens with the video off; the Video button in the room shows it.
  // A short log of what Video/Listen did, kept across the one reload, for "Copy troubleshooting snapshot".
  const vlog = (msg) => {
    try {
      const l = JSON.parse(sessionStorage.getItem('cbc:vlog') || '[]');
      l.push(new Date().toISOString().slice(11, 19) + ' ' + msg);
      sessionStorage.setItem('cbc:vlog', JSON.stringify(l.slice(-30)));
    } catch (e) { /* ignore */ }
  };
  let watching = '';
  // One page load only: set when Show video had to reload the room to get the site's player going.
  let triedReload = '';
  try {
    sessionStorage.removeItem('cbc:watch');
    watching = sessionStorage.getItem('cbc:watchOnce') || '';
    triedReload = sessionStorage.getItem('cbc:triedReload') || '';
    sessionStorage.removeItem('cbc:watchOnce');
    sessionStorage.removeItem('cbc:triedReload');
  } catch (e) { /* ignore */ }
  const setWatching = (name) => { watching = name || ''; };
  // Audio only ("Listen"): the room's sound plays, the video stays hidden. One room at a time, like Watch.
  // Only carried to the next page when you tap Listen on someone (carry); never remembered after that,
  // so reopening or reloading a room starts silent.
  let listening = '';
  try { listening = sessionStorage.getItem('cbc:listen') || ''; sessionStorage.removeItem('cbc:listen'); } catch (e) { /* ignore */ }
  const setListening = (name, carry) => {
    listening = name || '';
    try { if (carry && listening) sessionStorage.setItem('cbc:listen', listening); else sessionStorage.removeItem('cbc:listen'); } catch (e) { /* ignore */ }
  };

  const root = document.documentElement;
  // Silent until you choose Video or Listen in a room (applyMode keeps this class up to date).
  // Not when this page was opened to watch or listen, so the site's player starts normally.
  {
    let videoEverywhere = false;
    try { videoEverywhere = (JSON.parse(localStorage.getItem('cbc:settings') || '{}') || {}).privacy === false; } catch (e) { /* first run */ }
    if (!watching && !listening && !videoEverywhere) root.classList.add('cbc-mute');
  }
  // Sounds the site plays without a visible player (tip sounds, alerts, Web Audio) can't be reached
  // from here, so a tiny helper runs inside the page: while <html> has the class "cbc-mute",
  // anything that starts playing starts muted and Web Audio stays paused.
  (function injectMuteHelper() {
    const code = `(() => {
      if (window.__cbcMute) return; window.__cbcMute = 1;
      const root = document.documentElement, muted = () => root.classList.contains('cbc-mute');
      root.setAttribute('data-cbc-helper', '1');
      const ours = new Set(), ctxs = new Set(); // sounds we muted (not on the page), audio contexts
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (muted() && !this.muted) { try { this.muted = true; if (!this.isConnected) ours.add(this); } catch (e) {} }
        return play.apply(this, arguments);
      };
      const realResume = new Map(); // audio context class -> its own resume()
      for (const k of ['AudioContext', 'webkitAudioContext']) {
        const C = window[k];
        if (!C || realResume.has(C)) continue;
        const resume = C.prototype.resume;
        realResume.set(C, resume);
        C.prototype.resume = function () { return muted() ? Promise.resolve() : resume.apply(this, arguments); };
        const W = function (...a) { const c = new C(...a); ctxs.add(c); if (muted()) c.suspend().catch(() => {}); return c; };
        W.prototype = C.prototype;
        try { Object.setPrototypeOf(W, C); } catch (e) {}
        window[k] = W;
      }
      let was = muted();
      new MutationObserver(() => {
        const now = muted();
        if (now === was) return;
        was = now;
        if (now) {
          ctxs.forEach((c) => c.suspend().catch(() => {}));
        } else {
          ours.forEach((m) => { try { m.muted = false; } catch (e) {} });
          ours.clear();
          ctxs.forEach((c) => { for (const [C, r] of realResume) if (c instanceof C) { r.call(c).catch(() => {}); break; } });
        }
      }).observe(root, { attributes: true, attributeFilter: ['class'] });
    })();`;
    try {
      const sc = document.createElement('script');
      sc.textContent = code;
      (document.head || document.documentElement).append(sc);
      sc.remove();
    } catch (e) { /* the site may block it; the room video is still silenced below */ }
  })();
  const timing = { start: Math.round(performance.now()) }; // for the troubleshooting snapshot
  let viewportMeta = null; // phone-width tag we added or changed (see setPhoneViewport)
  let viewportOriginal; // undefined = untouched, null = there was no tag, string = original content
  // Hide video/pictures immediately, before settings load, so nothing flashes on screen.
  root.classList.add('cbc-privacy');
  // Payment, account and login pages may use embedded frames for their forms; never hide those.
  if (/^\/(tipping|accounts|auth|roomlogin|supporter|billing|security)\//.test(location.pathname)) root.classList.add('cbc-forms');
  // On pages we take over (home, rooms, messages), hide the whole site — including its grey
  // loading skeleton — from the very first moment, and show our own skeleton until we're ready.
  (function cloakEarly() {
    let quick = {};
    try { quick = JSON.parse(localStorage.getItem('cbc:settings') || '{}') || {}; } catch (e) { /* first run */ }
    const p = location.pathname;
    const dm = /[?&]messaging(=|&|$)/.test(location.search); // phones open DMs as ?messaging= on any page
    const home = quick.followingHome !== false && !dm && /^\/(followed-cams\/(offline\/)?|for[-_]?you\/?)?$/i.test(p); // the site's "For You" start page counts as home too
    const msgs = quick.msgMode !== false && (dm || /^\/messages(\/[a-z0-9_]+)?\/?$/i.test(p));
    const room = quick.appMode !== false && /^\/(b\/)?[a-z0-9_]+\/?$/i.test(p) && !/^\/(tags|discover|merch|supporter|affiliates|contest|jobs|security|terms|privacy|billing|accounts|auth|p|apps|v2apps|emoticons|support|feedback|sitemap|tipping|photo_videos|my_collection|statsapi|settings|messages|foryou|for_you)\/?$/i.test(p);
    const prefersLight = window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches;
    const earlyTheme = quick.theme === 'auto' ? (prefersLight ? 'light' : 'midnight') : quick.theme;
    root.classList.add('cbc-theme-' + (/^(midnight|ocean|graphite|light)$/.test(earlyTheme) ? earlyTheme : 'midnight'));
    if (quick.hideTips === true) root.classList.add('cbc-notips');
    if (quick.pinHash) {
      let last = 0;
      try { last = Number(localStorage.getItem('cbc:lastActive')) || 0; } catch (e) { /* ignore */ }
      const after = Number(quick.lockAfter ?? 5);
      if (after === 0 || Date.now() - last > after * 60000) root.classList.add('cbc-locked');
    }
    if (quick.dmStyle !== false) root.classList.add('cbc-dmstyle');
    if (quick.roomStyle !== false) root.classList.add('cbc-roomstyle');
    if (quick.hideChatImages !== false) root.classList.add('cbc-nochatimg');
    if (quick.hideNotices === true) root.classList.add('cbc-nonotices');
    if (quick.publicMode !== false) {
      root.classList.add('cbc-public');
      for (const k of ['Lines', 'Tabs', 'Money']) if (quick['pm' + k] !== false) root.classList.add('cbc-pm-' + k.toLowerCase());
    }
    // The login page: our own plain sign-in card instead of the site's page (see setupLogin).
    // Password reset, signed-out and other /auth/ pages get the same plain card.
    const loginPage = quick.discreetLogin !== false && /^\/(auth|roomlogin)\//.test(p); // roomlogin: a room that asks for a password
    if (loginPage) {
      root.classList.add('cbc-login');
      // If the card can't be built (the site changed), show the site's page rather than nothing.
      setTimeout(() => { if (!document.getElementById('cbc-login')) root.classList.remove('cbc-login'); }, 8000);
    }
    // My Collection lists: our own plain list (see setupCollection).
    const coll = quick.discreetLogin !== false && /^\/my_collection\/(photo_videos|private_shows)\/?$/.test(p) && !/[?&]cbc=site/.test(location.search);
    if (coll) {
      root.classList.add('cbc-coll');
      setTimeout(() => { if (!document.getElementById('cbc-coll')) root.classList.remove('cbc-coll'); }, 8000);
    }
    // Every page starts behind our loading screen. Pages we don't redesign (tipping, billing…)
    // are uncovered as soon as they've finished loading, so the site's grey skeleton never shows.
    {
      root.classList.add('cbc-cloak');
      if (msgs) root.classList.add('cbc-cloak-dm');
      if (!(home || msgs || room || loginPage || coll)) {
        const reveal = () => setTimeout(() => { if (!document.getElementById('cbc-login')) uncloak(); }, 250);
        if (document.readyState === 'complete') reveal(); else window.addEventListener('load', reveal, { once: true });
        setTimeout(() => { if (!document.getElementById('cbc-login')) uncloak(); }, 4000);
      }
      // Use the phone's width for our skeleton too, as soon as the page's <head> exists.
      const tryViewport = () => { setPhoneViewport(true); if (viewportOriginal === undefined && !document.querySelector('meta[name="viewport"][content*="device-width"]') && document.readyState === 'loading') requestAnimationFrame(tryViewport); };
      if (home || msgs || room || loginPage) tryViewport();
      setTimeout(uncloak, 8000); // never leave you stuck on a blank screen
    }
  })();
  function uncloak() { root.classList.remove('cbc-cloak', 'cbc-cloak-dm'); }

  // Phones: some Chaturbate pages have no "viewport" tag, so the phone lays them out 980px wide
  // and shrinks everything. While our view is on we make sure the page uses the phone's width,
  // and we put the original back when you switch to the normal site.
  function setPhoneViewport(on) {
    const head = document.head || document.querySelector('head');
    if (on) {
      if (viewportOriginal !== undefined) return;
      const existing = document.querySelector('meta[name="viewport"]');
      if (existing && /width\s*=\s*device-width/i.test(existing.content)) return; // already fine
      if (!head) return; // tried again once the page's head exists
      viewportMeta = existing || Object.assign(document.createElement('meta'), { name: 'viewport' });
      viewportOriginal = existing ? existing.content : null;
      viewportMeta.content = 'width=device-width, initial-scale=1';
      if (!existing) head.append(viewportMeta);
    } else if (viewportOriginal !== undefined) {
      if (viewportOriginal === null) viewportMeta.remove(); else viewportMeta.content = viewportOriginal;
      viewportOriginal = undefined;
      viewportMeta = null;
    }
  }

  // ---------- styles ----------
  const CSS = `
  /* Themes. Midnight is the default; none of them use Chaturbate's orange. */
  :root { --cbc-bg:#0f1020; --cbc-bg2:#181a2e; --cbc-bg3:#24263d; --cbc-line:#2c2f4a; --cbc-fg:#eceefe; --cbc-dim:#9a9cc0; --cbc-acc:#7c5cff; --cbc-acc2:#b45cff;
    --cbc-input:#0a0b18; --cbc-border:#34375a; --cbc-me:linear-gradient(135deg, var(--cbc-acc), var(--cbc-acc2)); color-scheme:dark;
    --cbc-ok:#2ecc71; --cbc-bad:#ff6b6b; --cbc-bar:52px; --cbc-chat-font:15px; --cbc-vh:min(42vh, 56.25vw); --cbc-tabs:50px; }
  html.cbc-theme-ocean { --cbc-bg:#0b1418; --cbc-bg2:#11202a; --cbc-bg3:#1a2e3a; --cbc-line:#22394a; --cbc-fg:#e6f2f7; --cbc-dim:#8fb0bf; --cbc-acc:#14a8c9; --cbc-acc2:#3a7bff;
    --cbc-input:#081014; --cbc-border:#2a4556; }
  html.cbc-theme-graphite { --cbc-bg:#111113; --cbc-bg2:#1c1c1e; --cbc-bg3:#2c2c2e; --cbc-line:#333336; --cbc-fg:#f2f2f7; --cbc-dim:#98989f; --cbc-acc:#0a84ff; --cbc-acc2:#0a84ff;
    --cbc-input:#000; --cbc-border:#3a3a3c; }
  html.cbc-theme-light { --cbc-bg:#f5f6fb; --cbc-bg2:#ffffff; --cbc-bg3:#eceef6; --cbc-line:#e1e4ef; --cbc-fg:#15172a; --cbc-dim:#666a82; --cbc-acc:#5b5bf0; --cbc-acc2:#8a5cf6;
    --cbc-input:#ffffff; --cbc-border:#d5d9e6; color-scheme:light; }

  /* Our skeleton while the page loads; the site (and its own skeleton) stays hidden */
  html.cbc-cloak { background-color:var(--cbc-bg) !important;
    background-image:linear-gradient(var(--cbc-bg2),var(--cbc-bg2)), linear-gradient(var(--cbc-bg2),var(--cbc-bg2)),
      repeating-linear-gradient(var(--cbc-bg) 0 14px, var(--cbc-bg2) 14px 54px, var(--cbc-bg) 54px 68px) !important;
    background-size:100% 52px, 100% 50px, calc(100% - 32px) calc(100% - 130px) !important;
    background-position:0 0, 0 53px, 16px 120px !important; background-repeat:no-repeat !important; }
  html.cbc-cloak body { visibility:hidden !important; background:transparent !important; }
  html.cbc-cloak #cbc-bar, html.cbc-cloak #cbc-home, html.cbc-cloak #cbc-tabs, html.cbc-cloak #cbc-settings, html.cbc-cloak #cbc-dialog-wrap, html.cbc-cloak #cbc-toast { visibility:visible !important; }

  html.cbc-cloak::after { content:"Loading…"; position:fixed; left:0; right:0; top:46%; text-align:center; color:var(--cbc-dim); font:15px system-ui,-apple-system,sans-serif; z-index:2147483647; }
  html.cbc-cloak.cbc-cloak-dm::after { content:"Loading messages…"; }

  /* Login page: everything of the site's is hidden; only our card (holding the site's real form)
     and the robot check, when it pops up, are shown. */
  html.cbc-login, html.cbc-login body, html.cbc-coll, html.cbc-coll body { background:var(--cbc-bg) !important; overflow:hidden !important; }
  html.cbc-login body > :not([id^="cbc-"]), html.cbc-coll body > :not([id^="cbc-"]) { visibility:hidden; }
  html.cbc-login body > :not([id^="cbc-"]):not(:has(iframe[src*="recaptcha"])), html.cbc-coll body > :not([id^="cbc-"]):not(:has(iframe[src*="recaptcha"])) { display:none !important; }
  html.cbc-login #cbc-fab, html.cbc-coll #cbc-fab { display:none !important; }

  /* My Collection: a plain list, no pictures; titles only when you ask */
  #cbc-coll { position:fixed; inset:0; z-index:1000000; overflow:auto; background:var(--cbc-bg); color:var(--cbc-fg); font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  #cbc-coll .cbc-cwrap { max-width:640px; margin:0 auto; padding:0 0 calc(24px + env(safe-area-inset-bottom)); }
  #cbc-coll .cbc-chead { position:sticky; top:0; display:flex; align-items:center; gap:8px; height:52px; padding:0 10px; background:var(--cbc-bg2); border-bottom:1px solid var(--cbc-line); z-index:1; }
  #cbc-coll .cbc-chead h1 { flex:1; margin:0; font:600 17px system-ui,sans-serif; color:var(--cbc-fg) !important; background:none !important; text-transform:none !important; }
  #cbc-coll .cbc-chead button { background:none; border:0; color:var(--cbc-acc); font:500 15px system-ui,sans-serif; padding:8px; cursor:pointer; }
  #cbc-coll .cbc-ctabs { display:flex; gap:6px; padding:12px 14px 6px; }
  #cbc-coll .cbc-ctabs a { flex:1; text-align:center; padding:9px 6px; border-radius:10px; background:var(--cbc-bg3); color:var(--cbc-fg); text-decoration:none; font-size:14px; }
  #cbc-coll .cbc-ctabs a.cbc-on { background:var(--cbc-acc); color:#fff; }
  #cbc-coll form { display:flex; gap:8px; padding:8px 14px; }
  #cbc-coll form input { flex:1; min-width:0; padding:10px 12px; border-radius:10px; border:1px solid var(--cbc-border); background:var(--cbc-input); color:var(--cbc-fg); font-size:16px; }
  #cbc-coll .cbc-crow { display:flex; align-items:center; gap:12px; width:100%; padding:12px 16px; background:none; border:0; border-bottom:1px solid var(--cbc-line); color:var(--cbc-fg); text-align:left; cursor:pointer; font:inherit; }
  #cbc-coll .cbc-cicon { width:40px; height:40px; flex:none; border-radius:12px; background:var(--cbc-bg3); display:flex; align-items:center; justify-content:center; font-size:19px; }
  #cbc-coll .cbc-cname { font-weight:600; }
  #cbc-coll .cbc-csub, #cbc-coll .cbc-ctitle { color:var(--cbc-dim); font-size:13px; }
  #cbc-coll .cbc-ctitle { color:var(--cbc-fg); margin-top:2px; }
  #cbc-coll .cbc-cnote { padding:14px 16px; color:var(--cbc-dim); font-size:13px; text-align:center; }
  #cbc-coll .cbc-cnote a, #cbc-coll .cbc-cnote button { color:var(--cbc-acc); background:none; border:0; font:inherit; cursor:pointer; text-decoration:none; padding:0; }
  #cbc-login .cbc-lbtn { display:block; margin-top:18px; padding:14px; border-radius:12px; background:var(--cbc-me); color:#fff; text-align:center; text-decoration:none; font-weight:600; }
  #cbc-login ul.errorlist { list-style:none !important; margin:6px 0 0 !important; padding:0 !important; color:var(--cbc-bad) !important; font-size:13px !important; }
  #cbc-login .cbc-lsub + .cbc-lsub { margin-top:-10px; }

  /* Leaving the app (app switcher, another tab): the preview shows nothing */
  html.cbc-away { background:var(--cbc-bg) !important; }
  html.cbc-away body, html.cbc-away body * { visibility:hidden !important; }
  /* The site's 18+ question is asked in our own dialog instead */
  .cbc-gate { visibility:hidden !important; }
  #cbc-home .cbc-draft { color:var(--cbc-acc); font-weight:600; }
  #cbc-home .cbc-deep-status { padding:10px 16px; color:var(--cbc-dim); font-size:13px; }
  #cbc-login { position:fixed; inset:0; z-index:1000000; overflow:auto; display:flex; align-items:center; justify-content:center; box-sizing:border-box;
    padding:24px 16px calc(24px + env(safe-area-inset-bottom)); background:var(--cbc-bg); color:var(--cbc-fg); font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  #cbc-login .cbc-lcard { width:100%; max-width:380px; margin:auto; background:var(--cbc-bg2); border:1px solid var(--cbc-line); border-radius:20px; padding:26px 22px 20px; box-sizing:border-box; }
  #cbc-login .cbc-llogo { width:52px; height:52px; border-radius:16px; margin:0 auto 12px; background:var(--cbc-me); display:flex; align-items:center; justify-content:center; color:#fff; font-size:26px; }
  #cbc-login h1 { margin:0; text-align:center; font:600 22px system-ui,-apple-system,sans-serif; color:var(--cbc-fg) !important; background:none !important; text-transform:none !important; }
  #cbc-login .cbc-lsub { margin:4px 0 18px; text-align:center; color:var(--cbc-dim); font-size:14px; }
  #cbc-login .cbc-laccts { display:flex; flex-wrap:wrap; gap:8px; justify-content:center; margin:0 0 16px; }
  #cbc-login .cbc-laccts button { display:flex; align-items:center; gap:6px; background:var(--cbc-bg3); color:var(--cbc-fg); border:0; border-radius:999px; padding:7px 12px; font:500 13px system-ui,sans-serif; cursor:pointer; }
  #cbc-login .cbc-laccts .cbc-acct-dot { width:9px; height:9px; border-radius:50%; flex:none; }
  #cbc-login form, #cbc-login form * { font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif !important; box-sizing:border-box; }
  #cbc-login form { width:100% !important; margin:0 !important; padding:0 !important; background:none !important; float:none !important; }
  #cbc-login form fieldset, #cbc-login form table, #cbc-login form tbody, #cbc-login form tr, #cbc-login form th, #cbc-login form td,
  #cbc-login form .standardform, #cbc-login form .field-wrapper, #cbc-login form .button-wrapper { display:block !important; width:100% !important;
    margin:0 !important; padding:0 !important; border:0 !important; background:none !important; float:none !important; height:auto !important; text-align:left !important; }
  #cbc-login form [style*="display: none"], #cbc-login form [style*="display:none"] { display:none !important; }
  #cbc-login form label::before, #cbc-login form label::after, #cbc-login form th::before, #cbc-login form th::after { content:none !important; display:none !important; }
  #cbc-login form label { display:block !important; margin:12px 0 6px !important; color:var(--cbc-dim) !important; font-size:13px !important; font-weight:500 !important; text-align:left !important; }
  #cbc-login form input[type="text"], #cbc-login form input[type="password"], #cbc-login form input[type="email"] { display:block !important; width:100% !important; height:auto !important;
    margin:0 !important; padding:13px 14px !important; background:var(--cbc-input) !important; color:var(--cbc-fg) !important; border:1px solid var(--cbc-border) !important;
    border-radius:12px !important; font-size:16px !important; outline:none !important; box-shadow:none !important; }
  #cbc-login form input:focus { border-color:var(--cbc-acc) !important; }
  #cbc-login form .cbc-lremember { display:flex !important; align-items:center; gap:10px; margin-top:16px !important; }
  #cbc-login form .cbc-lremember > *, #cbc-login form .cbc-lremember > div { width:auto !important; display:block !important; }
  #cbc-login form .cbc-lremember > th { order:2; }
  #cbc-login form .cbc-lremember label { margin:0 !important; color:var(--cbc-fg) !important; font-size:14px !important; }
  #cbc-login form input[type="checkbox"] { display:block !important; width:20px !important; height:20px !important; margin:0 !important; accent-color:var(--cbc-acc); }
  #cbc-login form [type="submit"], #cbc-login form button.login-button { display:block !important; width:100% !important; margin:20px 0 0 !important; padding:14px !important; border:0 !important;
    border-radius:12px !important; background:var(--cbc-me) !important; color:#fff !important; font:600 16px system-ui,sans-serif !important; text-transform:none !important; letter-spacing:0 !important; cursor:pointer; height:auto !important; text-shadow:none !important; box-shadow:none !important; }
  #cbc-login form .formvalidate_spinner, #cbc-login form #username_assist_row, #cbc-login form img, #cbc-login form a,
  #cbc-login form .mobile, #cbc-login form .or_separator, #cbc-login form [class*="sso"], #cbc-login form .g-recaptcha, #cbc-login form div[style*="337px"] { display:none !important; }
  #cbc-login #error_notice { margin:0 0 6px !important; padding:10px 12px !important; border-radius:12px !important; background:rgba(255,107,107,.12) !important; color:var(--cbc-bad) !important; border:0 !important; font-size:14px !important; }
  #cbc-login #error_notice.formvalidate_hidden { display:none !important; }
  #cbc-login #error_notice p { display:none !important; }
  #cbc-login #error_notice ul { margin:0 !important; padding:0 !important; list-style:none !important; }
  #cbc-login .error_msg, #cbc-login .error-msg { color:var(--cbc-bad) !important; font-size:13px !important; padding:4px 0 0 !important; background:none !important; }
  #cbc-login .cbc-lerr { margin:0 0 10px; padding:10px 12px; border-radius:12px; background:rgba(255,107,107,.12); color:var(--cbc-bad); font-size:14px; }
  #cbc-login .cbc-llinks { display:flex; justify-content:center; margin-top:16px; }
  #cbc-login .cbc-llinks a { color:var(--cbc-acc); text-decoration:none; font-size:14px; }
  #cbc-login .cbc-lnote { margin:14px 0 0; text-align:center; color:var(--cbc-dim); font-size:12px; }

  /* Our DM design (Messages page, phone DMs and the private-message tab in rooms). The site's chat
     still does all the work; this only changes how it looks. Uses the site's stable data-testid labels. */
  html.cbc-dmstyle #messaging-container, html.cbc-dmstyle #messaging-container * { font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif !important; }
  html.cbc-dmstyle #messaging-container, html.cbc-dmstyle #messaging-container [data-testid^="message-list-id"],
  html.cbc-dmstyle #messaging-container [data-testid="inbox"] { background:var(--cbc-bg) !important; color:var(--cbc-fg) !important; }
  html.cbc-dmstyle #messaging-container [data-testid^="message-list-id"] > div > div:first-child { background:var(--cbc-bg2) !important; border-bottom:1px solid var(--cbc-line) !important; }
  html.cbc-dmstyle #messaging-container [data-testid="username"] { color:var(--cbc-fg) !important; font-weight:600 !important; }
  html.cbc-dmstyle #messaging-container [data-testid="letter-avatar"] { background:var(--cbc-acc) !important; color:#fff !important; border-radius:50% !important; font-weight:700 !important; }
  html.cbc-dmstyle #messaging-container [data-testid="follow-button"] { background:var(--cbc-acc) !important; color:#fff !important; border:0 !important; border-radius:999px !important; }
  html.cbc-dmstyle #messaging-container .msg-icon-button, html.cbc-dmstyle #messaging-container [data-testid="close-button"] { color:var(--cbc-fg) !important; }
  /* The site draws its own bubble around each message; remove it so only ours shows (same overall size) */
  html.cbc-dmstyle #messaging-container [data-testid="sent-message"], html.cbc-dmstyle #messaging-container [data-testid="received-message"],
  html.cbc-dmstyle #messaging-container [data-testid="sent-message"] > div, html.cbc-dmstyle #messaging-container [data-testid="received-message"] > div {
    background:transparent !important; box-shadow:none !important; border:0 !important; }
  html.cbc-dmstyle #messaging-container [data-testid="sent-message"], html.cbc-dmstyle #messaging-container [data-testid="received-message"] { padding-top:3px !important; padding-bottom:3px !important; }
  html.cbc-dmstyle #messaging-container [data-testid="message-contents"] { font-size:var(--cbc-chat-font) !important; line-height:1.4 !important; padding:8px 12px !important; box-shadow:none !important; border:0 !important; word-break:break-word !important; }
  html.cbc-dmstyle #messaging-container [data-testid="sent-message"] [data-testid="message-contents"] { background:var(--cbc-me) !important; color:#fff !important; border-radius:18px 18px 4px 18px !important; }
  html.cbc-dmstyle #messaging-container [data-testid="received-message"] [data-testid="message-contents"] { background:var(--cbc-bg3) !important; color:var(--cbc-fg) !important; border-radius:18px 18px 18px 4px !important; }
  html.cbc-dmstyle #messaging-container [data-testid="message-contents"] * { color:inherit !important; }
  html.cbc-dmstyle #messaging-container [data-testid="message-contents"] a { text-decoration:underline !important; }
  html.cbc-dmstyle #messaging-container [data-testid^="message-timestamp"] { color:var(--cbc-dim) !important; font-size:11px !important; }
  html.cbc-dmstyle #messaging-container [data-testid="paid-messaging-menu-and-inputs"] { background:var(--cbc-bg2) !important; border-top:1px solid var(--cbc-line) !important; }
  html.cbc-dmstyle #messaging-container [data-testid="paid-messaging-menu-and-inputs"] div { background-color:transparent !important; border-color:transparent !important; }
  html.cbc-dmstyle #messaging-container [data-testid="dm-input"] { background:var(--cbc-input) !important; color:var(--cbc-fg) !important; border:1px solid var(--cbc-border) !important; border-radius:20px !important;
    padding:10px 14px !important; font-size:16px !important; box-sizing:border-box !important; }
  html.cbc-dmstyle #messaging-container [data-testid="dm-input"]::placeholder { color:var(--cbc-dim) !important; }
  html.cbc-dmstyle #messaging-container [data-testid="tokens-btn"], html.cbc-dmstyle #messaging-container [data-testid="gallery-btn"] { color:var(--cbc-acc) !important; background:transparent !important; }
  html.cbc-dmstyle #messaging-container [data-testid="conversation-list-item"] { border-radius:12px !important; }
  html.cbc-dmstyle #messaging-container [data-testid="conversation-list-item"] [data-testid="username"] { font-size:15px !important; }
  html.cbc-dmstyle #messaging-container [data-testid="message-preview"], html.cbc-dmstyle #messaging-container [data-testid="message-preview"] * { color:var(--cbc-dim) !important; font-size:13px !important; }
  html.cbc-dmstyle #messaging-container [data-testid="message-timestamp"] { color:var(--cbc-dim) !important; font-size:12px !important; }
  html.cbc-dmstyle #messaging-container input[type="text"], html.cbc-dmstyle #messaging-container input[type="search"], html.cbc-dmstyle #messaging-container input:not([type]) {
    background:var(--cbc-bg2) !important; color:var(--cbc-fg) !important; border:1px solid var(--cbc-border) !important; border-radius:12px !important; font-size:16px !important; }
  @media (hover:hover) { html.cbc-dmstyle #messaging-container [data-testid="conversation-list-item"]:hover { background:var(--cbc-bg2) !important; } }

  /* Our room chat design (computer and phone rooms, with or without video). The site's chat still
     does everything; this only restyles it using the site's data-testid labels. */
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root), html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) * { font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-msg-scroll-wrapper], html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) .msg-list-wrapper-split, html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-base"], html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) .message-list,
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="message-list"], html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) .BaseRoomTab, html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) #ChatTabContents { background:var(--cbc-bg) !important; color:var(--cbc-fg) !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"] { padding:5px 12px !important; margin:0 !important; background:transparent !important; color:var(--cbc-fg) !important; line-height:1.45 !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message-username"], html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"] .username { font-weight:700 !important; margin-right:4px !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message-text"] { color:var(--cbc-fg) !important; }
  /* the site's name colours are made for light backgrounds: brighten them on dark themes */
  html.cbc-roomstyle.cbc-app:not(.cbc-theme-light) :is(#ChatTabContainer, #mobile-room-root) :is([data-testid="chat-message-username"], [data-testid="chat-message"] .username) { filter:brightness(1.7) saturate(1.2); }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="room-notice"] { background:var(--cbc-bg2) !important; border:0 !important; border-left:3px solid var(--cbc-acc) !important; border-radius:10px !important;
    margin:3px 0 !important; padding:6px 10px !important; font-size:calc(var(--cbc-chat-font) - 2px) !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="room-notice"] *:not(img) { color:var(--cbc-dim) !important; background:transparent !important; font-weight:400 !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) .roomNotice__arrowDiv svg { fill:var(--cbc-dim) !important; }
  @media (hover:hover) { html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"]:hover { background:var(--cbc-bg2) !important; } }
  /* tabs: computer (CHAT / MESSAGE / USERS) and phone (Chat / Private / Tokens / Bio / More Rooms) */
  html.cbc-roomstyle.cbc-app #ChatTabContainer > :first-child, html.cbc-roomstyle.cbc-app #mobile-room-root #tab-room-header { background:var(--cbc-bg2) !important; border-bottom:1px solid var(--cbc-line) !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) .chat-tab-handle, html.cbc-roomstyle.cbc-app #mobile-room-root #tab-room-header li { background:transparent !important; color:var(--cbc-dim) !important; border:0 !important; border-radius:0 !important; font-weight:600 !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) .chat-tab-handle.active, html.cbc-roomstyle.cbc-app #mobile-room-root #tab-room-header li.activeTab { color:var(--cbc-fg) !important; box-shadow:inset 0 -2px 0 var(--cbc-acc) !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) .chat-tab-handle *, html.cbc-roomstyle.cbc-app #mobile-room-root #tab-room-header li * { color:inherit !important; }
  /* message box and buttons */
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) [data-testid="send-button"] { background:var(--cbc-acc) !important; color:#fff !important; border:0 !important; border-radius:10px !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root [data-testid="chat-input"] { background:var(--cbc-input) !important; color:var(--cbc-fg) !important; border:1px solid var(--cbc-border) !important; border-radius:20px !important; padding-left:12px !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root [data-testid="send-tip-button"] { background:var(--cbc-bg3) !important; color:var(--cbc-fg) !important; border-radius:12px !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root form, html.cbc-roomstyle.cbc-app #mobile-room-root .bottomBar { background:var(--cbc-bg2) !important; }
  html.cbc-app.cbc-watch [data-cbc-video] { border-bottom:1px solid var(--cbc-line) !important; }

  /* Public mode: rooms read like an ordinary group chat. Nothing is removed from the app; this only changes
     what's on screen, and switching it off (Settings → Privacy, or ☰ in a room) shows everything again. */
  /* the site's own lines: room rules, "running these apps", the room subject, tip lines, tip menus and bots */
  html.cbc-pm-lines :is(#ChatTabContainer, #mobile-room-root) [data-testid="room-notice"],
  html.cbc-pm-lines :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"]:not(:has([data-testid="chat-message-username"], .username)):not(:has([data-testid="new-line-text"])) { display:none !important; }
  html.cbc-pm-lines :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"]:has([data-testid="room-notice"]) { display:none !important; }
  /* Private: no show prices or site warnings, just the conversation */
  html.cbc-pm-money #mobile-room-root .PrivateContainer, html.cbc-pm-money :is(#ChatTabContainer, #mobile-room-root) #messaging-container :is([data-testid="caution-message"], .message-row-notice, [data-testid="tokens-btn"]) { display:none !important; }
  /* goal boards and app panels pinned at the top of the chat */
  html.cbc-pm-lines :is(#ChatTabContainer, #mobile-room-root) [data-testid="message-list"] > div:not([data-testid="chat-message"]):not(:has([data-testid="chat-message"])) { display:none !important; }
  /* phone rooms: only Chat, Private and the ••• menu; Tip moves to ☰ */
  html.cbc-pm-tabs #mobile-room-root #tab-room-header li:has(:is([data-testid="tokens-tab"], [data-testid="bio-tab"], [data-testid="more-rooms-tab"])) { display:none !important; }
  html.cbc-pm-tabs #mobile-room-root .inputDiv :is([data-testid="send-tip-button"], .sendTipButton) { display:none !important; }
  html.cbc-pm-tabs #mobile-room-root #tab-room-header { justify-content:flex-start !important; }
  /* explicit words: masked; tap the message to see it as written */
  .cbc-masked { cursor:pointer; }
  /* Hide pictures & GIFs in chat (custom emoticons, animated GIFs, app banners). Regular emoji stay. */
  html.cbc-nochatimg :is(#ChatTabContainer, #mobile-room-root) :is([data-testid="chat-message"], [data-testid="room-notice"]) img:not(.emojiChat):not(.cbc-reveal),
  html.cbc-nochatimg #messaging-container [data-testid="emoticonImg"] { display:none !important; }
  html.cbc-nochatimg :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"] * { background-image:none !important; }
  /* Hide tip and token buttons */
  html.cbc-notips :is([data-testid="tokens-btn"], [data-testid="send-tip-button"], [data-testid="tokens-tab"]) { display:none !important; }
  html.cbc-notips #mobile-room-root #tab-room-header li:has([data-testid="tokens-tab"]) { display:none !important; }
  /* Hide app notices (tip menus, goal boards, bots) */
  html.cbc-nonotices :is(#ChatTabContainer, #mobile-room-root) [data-testid="room-notice"] { display:none !important; }
  /* separate rule: browsers without :has() drop only this line */
  html.cbc-nonotices :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"]:has([data-testid="room-notice"]) { display:none !important; }

  /* Our own DM screen: drawn by this script; the site's DM stays hidden underneath as a fallback */
  html.cbc-customdm.cbc-msgs body #messaging-container, html.cbc-customdm.cbc-msgs body #messaging-container * { visibility:hidden !important; }
  #cbc-dm { display:none; position:fixed; top:var(--cbc-bar); left:0; right:0; bottom:var(--cbc-kb, 0px); z-index:2147482980; flex-direction:column;
    background:var(--cbc-bg); color:var(--cbc-fg); font:15px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; }
  html.cbc-customdm #cbc-dm { display:flex; }
  #cbc-dm .cbc-dm-list { flex:1; overflow-y:auto; -webkit-overflow-scrolling:touch; padding:12px 12px 6px; display:flex; flex-direction:column; gap:3px; }
  #cbc-dm .cbc-dm-day { align-self:center; margin:12px 0 6px; padding:3px 10px; border-radius:999px; background:var(--cbc-bg2); color:var(--cbc-dim); font-size:12px; }
  #cbc-dm .cbc-dm-row { display:flex; }
  #cbc-dm .cbc-dm-row.cbc-me { justify-content:flex-end; }
  #cbc-dm .cbc-dm-bubble { max-width:78%; padding:8px 12px; border-radius:18px 18px 18px 4px; background:var(--cbc-bg3); color:var(--cbc-fg);
    font-size:var(--cbc-chat-font); white-space:pre-wrap; word-break:break-word; }
  #cbc-dm .cbc-me .cbc-dm-bubble { background:var(--cbc-me); color:#fff; border-radius:18px 18px 4px 18px; }
  #cbc-dm .cbc-dm-bubble.cbc-pending { opacity:.6; }
  #cbc-dm .cbc-dm-bubble.cbc-failed { outline:2px solid var(--cbc-bad); }
  #cbc-dm .cbc-dm-note { font-size:12px; opacity:.8; margin-top:3px; }
  #cbc-dm .cbc-dm-time { font-size:11px; color:var(--cbc-dim); margin:2px 6px 6px; }
  #cbc-dm .cbc-me + .cbc-dm-time { text-align:right; }
  #cbc-dm .cbc-dm-more { align-self:center; margin:4px 0 10px; }
  #cbc-dm .cbc-dm-empty { margin:auto; color:var(--cbc-dim); text-align:center; padding:20px; }
  #cbc-dm .cbc-dm-compose { display:flex; gap:8px; align-items:flex-end; padding:8px 10px calc(8px + env(safe-area-inset-bottom)); background:var(--cbc-bg2); border-top:1px solid var(--cbc-line); }
  #cbc-dm .cbc-dm-compose textarea { flex:1; resize:none; max-height:120px; min-height:40px; box-sizing:border-box; padding:9px 14px; border-radius:20px;
    border:1px solid var(--cbc-border); background:var(--cbc-input); color:var(--cbc-fg); font:16px/1.35 system-ui,-apple-system,sans-serif; outline:none; }
  #cbc-dm .cbc-dm-send { flex:none; height:40px; padding:0 16px; border:0; border-radius:20px; background:var(--cbc-me); color:#fff; font:600 15px system-ui,sans-serif; cursor:pointer; }
  #cbc-dm .cbc-dm-send[disabled] { opacity:.5; }
  #cbc-dm .cbc-dm-error { padding:6px 12px; color:var(--cbc-bad); font-size:13px; }
  #cbc-dm .cbc-dm-tools { display:none; align-items:center; gap:6px; padding:6px 10px; background:var(--cbc-bg2); border-bottom:1px solid var(--cbc-line); }
  #cbc-dm.cbc-searching .cbc-dm-tools { display:flex; }
  #cbc-dm .cbc-dm-search { flex:1; display:none; }
  #cbc-dm.cbc-searching .cbc-dm-search { display:block; }
  #cbc-dm .cbc-dm-search input { width:100%; box-sizing:border-box; padding:7px 12px; border-radius:16px; border:1px solid var(--cbc-border); background:var(--cbc-input); color:var(--cbc-fg); font:16px system-ui,sans-serif; outline:none; }
  #cbc-dm .cbc-dm-tools .cbc-grow { flex:1; color:var(--cbc-dim); font-size:13px; }
  #cbc-dm.cbc-searching .cbc-dm-tools .cbc-grow { display:none; }
  #cbc-dm .cbc-icon { flex:none; width:38px; height:38px; border-radius:50%; border:0; background:transparent; color:var(--cbc-fg); font-size:18px; cursor:pointer; }
  #cbc-dm .cbc-icon:active { background:var(--cbc-bg3); }
  #cbc-dm .cbc-dm-qr { display:none; gap:6px; overflow-x:auto; padding:8px 10px 0; background:var(--cbc-bg2); }
  #cbc-dm.cbc-qr-open .cbc-dm-qr { display:flex; }
  #cbc-dm .cbc-qr-chip { flex:none; padding:7px 12px; border-radius:999px; border:1px solid var(--cbc-border); background:var(--cbc-bg3); color:var(--cbc-fg); font:14px system-ui,sans-serif; cursor:pointer; white-space:nowrap; }
  #cbc-dm .cbc-dm-photo { display:block; margin:2px 0; padding:10px 12px; border-radius:12px; border:1px dashed var(--cbc-border); background:transparent; color:inherit; font:14px system-ui,sans-serif; cursor:pointer; }
  .cbc-gif-btn { display:inline-block; margin:2px 0; padding:5px 10px; border-radius:10px; border:1px dashed var(--cbc-border) !important; background:transparent !important; color:inherit !important; font:500 13px system-ui,sans-serif !important; cursor:pointer; white-space:nowrap; touch-action:manipulation; }
  img.cbc-gif { display:block; max-width:min(260px, 100%); max-height:320px; border-radius:12px; margin:2px 0; cursor:pointer; visibility:visible !important; }
  #cbc-dm img.cbc-reveal { display:block; max-width:min(260px, 100%); max-height:320px; border-radius:12px; margin:2px 0; }
  #cbc-dm .cbc-dm-tr { margin-top:5px; padding-top:5px; border-top:1px solid rgba(127,127,127,.3); font-size:calc(var(--cbc-chat-font) - 1px); opacity:.9; }
  #cbc-dm .cbc-dm-new { align-self:stretch; display:flex; align-items:center; gap:10px; margin:10px 0 4px; color:var(--cbc-acc); font-size:12px; font-weight:600; }
  #cbc-dm .cbc-dm-new::before, #cbc-dm .cbc-dm-new::after { content:""; flex:1; height:1px; background:var(--cbc-acc); opacity:.5; }
  #cbc-dm .cbc-dm-bubble { -webkit-touch-callout:none; -webkit-user-select:none; user-select:none; }
  #cbc-dm .cbc-dm-bubble.cbc-pressed { filter:brightness(1.15); }
  #cbc-dm .cbc-dm-emoji { display:none; grid-template-columns:repeat(8, 1fr); gap:2px; padding:8px 10px 0; max-height:180px; overflow-y:auto; background:var(--cbc-bg2); }
  #cbc-dm.cbc-emoji-open .cbc-dm-emoji { display:grid; }
  #cbc-dm .cbc-dm-emoji button { border:0; background:transparent; font-size:24px; padding:6px 0; border-radius:8px; cursor:pointer; }
  #cbc-dm .cbc-dm-emoji button:active { background:var(--cbc-bg3); }
  #cbc-dialog { max-height:86vh; overflow-y:auto; }
  #cbc-dm mark { background:rgba(255,213,0,.45); color:inherit; border-radius:3px; }

  /* Quick hide (decoy clock screen) and app lock */
  html.cbc-locked body, html.cbc-decoyed body { visibility:hidden !important; }
  html.cbc-locked #cbc-lock, html.cbc-decoyed #cbc-decoy, html.cbc-locked #cbc-dialog-wrap { visibility:visible !important; }
  html.cbc-locked #cbc-dialog-wrap { z-index:2147483647; }
  html.cbc-locked, html.cbc-decoyed { background:#000 !important; }
  #cbc-decoy, #cbc-lock { position:fixed; inset:0; z-index:2147483647; display:none; flex-direction:column; align-items:center; justify-content:center;
    font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; -webkit-user-select:none; user-select:none; touch-action:manipulation; }
  html.cbc-decoyed #cbc-decoy { display:flex; background:#000; color:#f2f2f2; }

  /* Privacy blur: covers the screen after a few seconds without a touch; one tap clears it */
  #cbc-veil { position:fixed; inset:0; z-index:2147483640; display:none; align-items:flex-end; justify-content:center; padding-bottom:18vh; box-sizing:border-box;
    background:color-mix(in srgb, var(--cbc-bg, #0f1020) 45%, transparent); -webkit-backdrop-filter:blur(16px); backdrop-filter:blur(16px);
    color:var(--cbc-dim, #999); font:13px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; touch-action:none; -webkit-user-select:none; user-select:none; cursor:pointer; }
  html.cbc-veiled #cbc-veil { display:flex; }
  html.cbc-locked #cbc-veil, html.cbc-decoyed #cbc-veil { display:none !important; }
  /* Swipe or ↩ to reply */
  #cbc-reply { position:fixed; z-index:2147482990; display:none; width:28px; height:28px; border-radius:50%; border:1px solid var(--cbc-border); padding:0;
    background:var(--cbc-bg2); color:var(--cbc-fg); font-size:15px; line-height:26px; text-align:center; cursor:pointer; box-shadow:0 2px 8px rgba(0,0,0,.3); }
  #cbc-reply:hover { background:var(--cbc-acc); color:#fff; border-color:var(--cbc-acc); }
  :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"].cbc-swiping { transition:none !important; }
  :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"].cbc-swipe-back { transition:transform .18s ease !important; }
  :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"].cbc-replied { background:color-mix(in srgb, var(--cbc-acc) 22%, transparent) !important; }
  /* The site's "New" line and "new messages" button, in our colours */
  html.cbc-newline :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"]:has([data-testid="new-line-text"]) { opacity:1 !important; padding:8px 12px !important; line-height:1 !important; }
  html.cbc-newline :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"]:has([data-testid="new-line-text"]) .brandColor { color:var(--cbc-acc) !important; border-color:var(--cbc-acc) !important; }
  html.cbc-newline :is(#ChatTabContainer, #mobile-room-root) [data-testid="new-line-text"] { font-size:12px !important; font-weight:600 !important; text-transform:none !important; font-family:inherit !important; white-space:nowrap !important; }
  html.cbc-newline :is(#ChatTabContainer, #mobile-room-root) [data-testid="new-line-text"]::after { content:" messages"; }
  html.cbc-newline :is(#ChatTabContainer, #mobile-room-root) .scrollDownButtonWrapper { left:0 !important; right:0 !important; margin:0 auto !important; width:max-content !important; max-width:90% !important; z-index:5 !important; }
  html.cbc-newline :is(#ChatTabContainer, #mobile-room-root) .scrollDownButton { display:flex !important; align-items:center !important; gap:6px !important; background:var(--cbc-acc) !important; color:#fff !important;
    border:0 !important; border-radius:18px !important; padding:7px 14px !important; box-shadow:0 3px 12px rgba(0,0,0,.35) !important; font:600 13px system-ui,-apple-system,"Segoe UI",Roboto,sans-serif !important; cursor:pointer !important; }
  html.cbc-newline :is(#ChatTabContainer, #mobile-room-root) .scrollDownButton :is(span, .scrollDownText) { color:#fff !important; font:inherit !important; max-width:none !important; overflow:visible !important; text-overflow:clip !important; white-space:nowrap !important; }
  html.cbc-newline :is(#ChatTabContainer, #mobile-room-root) .scrollDownButton { max-width:none !important; width:auto !important; overflow:visible !important; }
  #cbc-decoy .cbc-clock { font-size:min(22vw,120px); font-weight:200; letter-spacing:-2px; line-height:1.1; }
  #cbc-decoy .cbc-date { font-size:20px; line-height:1.4; color:#a0a0a0; margin-top:6px; }
  #cbc-decoy .cbc-alarm { margin-top:40px; color:#707070; font-size:15px; line-height:1.4; }
  html.cbc-locked #cbc-lock { display:flex; background:var(--cbc-bg); color:var(--cbc-fg); }
  #cbc-lock h2 { font-weight:600; font-size:20px; margin:0 0 18px; }
  .cbc-dots { display:flex; gap:16px; margin-bottom:28px; }
  .cbc-dots span { width:14px; height:14px; border-radius:50%; border:2px solid var(--cbc-dim); }
  .cbc-dots span.cbc-on { background:var(--cbc-acc); border-color:var(--cbc-acc); }
  .cbc-dots.cbc-wrong { animation:cbc-shake .35s; }
  @keyframes cbc-shake { 25% { transform:translateX(-10px); } 75% { transform:translateX(10px); } }
  .cbc-keypad { display:grid; grid-template-columns:repeat(3, 72px); gap:14px; }
  .cbc-keypad button { width:72px; height:72px; border-radius:50%; border:0; background:var(--cbc-bg3); color:var(--cbc-fg); font:500 26px system-ui,sans-serif; cursor:pointer; }
  .cbc-keypad button:active { background:var(--cbc-border); }
  .cbc-keypad .cbc-blank { visibility:hidden; }
  .cbc-lock-link { margin-top:22px; background:none; border:0; color:var(--cbc-dim); font:14px system-ui,sans-serif; text-decoration:underline; cursor:pointer; }

  /* Room chat: messages that mention you, and messages from favourites */
  :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"].cbc-hl-me { background:color-mix(in srgb, var(--cbc-acc) 16%, transparent) !important; box-shadow:inset 3px 0 0 var(--cbc-acc) !important; }
  :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"].cbc-hl-fav { box-shadow:inset 3px 0 0 #f5c542 !important; }
  :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"].cbc-hl-me.cbc-hl-fav { box-shadow:inset 3px 0 0 #f5c542, inset 6px 0 0 var(--cbc-acc) !important; }
  html.cbc-roomfilter :is(#ChatTabContainer, #mobile-room-root) [data-testid="chat-message"]:not(.cbc-hl-me):not(.cbc-hl-fav):not(:has([data-testid="new-line-text"])) { display:none !important; }

  /* Privacy: video and pictures */
  html.cbc-privacy video, html.cbc-privacy .video-js, html.cbc-privacy #player > *,
  html.cbc-privacy [data-testid="preview-video-panel"], html.cbc-privacy:not(.cbc-forms) iframe:not([src*="recaptcha"]) { visibility:hidden !important; }
  html.cbc-privacy #player { background:#000 !important; position:relative; }
  html.cbc-privacy #player::before { content:"Video hidden"; position:absolute; inset:0; display:flex; align-items:center; justify-content:center; color:#777; font:14px system-ui,sans-serif; visibility:visible; }
  html.cbc-privacy img:not(.emojiChat):not([id^="cbc-"]):not(.cbc-reveal), html.cbc-privacy picture { filter:blur(24px) grayscale(1) !important; opacity:.25 !important; }
  html.cbc-privacy.cbc-emotes [data-testid="emoticonImg"], html.cbc-privacy.cbc-emotes img.emoticon,
  html.cbc-privacy.cbc-emotes [data-testid="chat-message"] img { filter:none !important; opacity:1 !important; }

  /* App view: the chat panel fills the screen, everything else is hidden */
  html.cbc-app, html.cbc-app body { overflow:hidden !important; min-width:0 !important; }
  html.cbc-app #base { min-width:0 !important; visibility:hidden !important; }
  html.cbc-app body > :not([id^="cbc-"]):not([id^="portal"]):not(#global-modals):not(#popup-host-root):not(#overlay-toast):not(#global-toast),
  html.cbc-msgs body > :not([id^="cbc-"]):not([id^="portal"]):not(#global-modals):not(#popup-host-root):not(#overlay-toast):not(#global-toast),
  html.cbc-home body > :not([id^="cbc-"]):not([id^="portal"]):not(#global-modals):not(#popup-host-root):not(#overlay-toast):not(#global-toast) { visibility:hidden !important; }
  html.cbc-app, html.cbc-msgs, html.cbc-home, html.cbc-app body, html.cbc-msgs body, html.cbc-home body { background:var(--cbc-bg) !important; }
  /* Phone rooms: the site's own phone room (video strip + tabs + chat + message box) is moved up under
     our top bar as one piece. Nothing inside is resized: the site positions those parts in exact pixels. */
  html.cbc-app #mobile-room-root { visibility:visible !important; top:var(--cbc-bar) !important; height:calc(100% - var(--cbc-bar) - var(--cbc-kb, 0px)) !important;
    min-height:0 !important; z-index:1000 !important; }
  /* The video controls layer is pinned to the video strip; move it with the room so it can't cover the tabs */
  html.cbc-app #mobile-room-root #mobileVideoControls { top:var(--cbc-bar) !important; }
  html.cbc-app.cbc-privacy #mobile-room-root #mobileVideoControls { pointer-events:none !important; }
  /* Phone room as a column: video strip (or nothing while video is hidden), tabs, then the chat
     filling the rest down to the bottom. The site leaves room for its own header, which we hide,
     so without this a black band shows at the bottom. */
  html.cbc-app #mobile-room-root > #portrait-contents { bottom:0 !important; height:auto !important; }
  html.cbc-app #mobile-room-root #portrait-contents > div:not(#tab-room-header) { background:var(--cbc-bg) !important; }
  html.cbc-app #mobile-room-root #chatContents { display:flex !important; flex-direction:column !important; }
  /* When the keyboard opens the site pins the message list and the player in place (fixed, measured from the bottom).
     With our automatic height that list grew to its full length and covered the screen, so both stay in our layout. */
  html.cbc-app #mobile-room-root #chatContents > .mobile-msg-list-wrapper { flex:1 1 auto !important; height:auto !important; min-height:0 !important; position:relative !important; top:auto !important; bottom:auto !important; }
  html.cbc-app #mobile-room-root > #basePlayer { position:absolute !important; bottom:auto !important; }
  html.cbc-app #mobile-room-root #chatContents > .inputDiv { flex:none !important; position:relative !important; top:auto !important; bottom:auto !important; }
  /* Video hidden: no empty video box. The chat moves up over the player, which keeps its size
     (if it were shrunk, the site would resize its player to nothing and Show video would stay blank).
     It stays in the page so Listen can still play the sound. */
  html.cbc-app.cbc-privacy #mobile-room-root > #basePlayer { visibility:hidden !important; }
  html.cbc-app.cbc-privacy #mobile-room-root > #portrait-contents { top:0 !important; z-index:2 !important; background:var(--cbc-bg) !important; }
  /* Video shown: give it a fixed space at the top whatever sizes the site has set, chat below. */
  html.cbc-app.cbc-watch #mobile-room-root > #basePlayer { visibility:visible !important; height:var(--cbc-vh) !important; min-height:120px !important; top:0 !important; }
  html.cbc-app.cbc-watch #mobile-room-root > #basePlayer [data-testid="video-container"],
  html.cbc-app.cbc-watch #mobile-room-root > #basePlayer .video-js,
  html.cbc-app.cbc-watch #mobile-room-root > #basePlayer video { height:100% !important; width:100% !important; visibility:visible !important; }
  html.cbc-app.cbc-watch #mobile-room-root > #portrait-contents { top:max(var(--cbc-vh), 120px) !important; }
  /* The site's own control bar sat over the bottom of the picture; the app has its own buttons (sound, full screen, hide). */
  html.cbc-app.cbc-watch:not(.cbc-sitectl) #mobile-room-root #mobileVideoControls { display:none !important; }
  html.cbc-app.cbc-watch.cbc-sitectl #mobile-room-root #mobileVideoControls { height:max(var(--cbc-vh), 120px) !important; }
  /* When you scroll, the site shrinks its player and crops the picture's sides (clip-path). The app keeps the video
     full size, so that crop must go too, or the picture shows as a narrow, cut-off strip. */
  html.cbc-app.cbc-watch :is(#mobile-room-root, [data-cbc-video]) :is(video, .video-js, [data-testid="video-container"]) { clip-path:none !important; }
  html.cbc-app.cbc-watch #mobile-room-root [data-testid="video-container"] { width:100% !important; min-width:0 !important; }
  html.cbc-app.cbc-privacy #mobile-room-root #mobileVideoControls { display:none !important; }
  /* Phone message bar: one rounded box with a round send button, then a small Tip button */
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv { display:flex !important; align-items:center !important; gap:8px !important; width:auto !important; margin:0 !important;
    padding:8px 10px calc(8px + env(safe-area-inset-bottom)) !important; background:var(--cbc-bg2) !important; border:0 !important; border-top:1px solid var(--cbc-line) !important; border-radius:0 !important; box-sizing:border-box !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root [data-testid="customize-show-button"] { display:none !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv form.inputForm { flex:1 1 auto !important; min-width:0 !important; width:auto !important; height:auto !important; display:flex !important; align-items:center !important;
    margin:0 !important; padding:4px 4px 4px 14px !important; background:var(--cbc-input) !important; border:1px solid var(--cbc-border) !important; border-radius:22px !important; box-sizing:border-box !important; position:relative !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv [data-testid="chat-input"] { flex:1 1 auto !important; min-width:0 !important; width:auto !important; background:transparent !important; border:0 !important;
    border-radius:0 !important; padding:0 !important; margin:0 !important; box-shadow:none !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv .placeholder { left:14px !important; color:var(--cbc-dim) !important; font-size:15px !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv form > span:last-child { position:static !important; width:auto !important; height:auto !important; flex:none !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv [data-testid="send-button"] { width:34px !important; height:34px !important; min-height:34px !important; padding:0 !important; margin:0 !important;
    border-radius:50% !important; background:var(--cbc-acc) !important; background-image:none !important; display:flex !important; align-items:center !important; justify-content:center !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv [data-testid="send-button"]::before { content:"➤"; color:#fff; font-size:15px; line-height:1; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv .inputControlsWrapper, html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv .actionButtonsContainer { width:auto !important; height:auto !important; flex:none !important; margin:0 !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .sendTipButton { width:auto !important; height:auto !important; min-width:0 !important; padding:0 !important; margin:0 !important; border:0 !important;
    background:transparent !important; box-shadow:none !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv [data-testid="send-tip-button"] { display:flex !important; align-items:center !important; height:38px !important; padding:0 12px !important; white-space:nowrap !important;
    background:var(--cbc-bg3) !important; color:var(--cbc-fg) !important; border-radius:19px !important; font-size:14px !important; font-weight:500 !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .inputDiv .tipIcon { display:none !important; }
  /* Other phone tabs and panels in our colours */
  html.cbc-roomstyle.cbc-app #mobile-room-root .PrivateContainer, html.cbc-roomstyle.cbc-app #mobile-room-root .TokensTab, html.cbc-roomstyle.cbc-app #mobile-room-root .BioContent,
  html.cbc-roomstyle.cbc-app #mobile-room-root .MenuComponent { background:var(--cbc-bg) !important; color:var(--cbc-fg) !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .PrivateContainer { background:var(--cbc-bg2) !important; border-bottom:1px solid var(--cbc-line) !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root .PrivateContainer *:not(button):not(button *) { color:var(--cbc-fg) !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root :is(.privateShowButton, .TokensTab .sendTipButton) { background:var(--cbc-acc) !important; color:#fff !important; border:0 !important; border-radius:12px !important; box-shadow:none !important; }
  html.cbc-roomstyle.cbc-app #mobile-room-root :is(.privateShowButton, .TokensTab .sendTipButton) * { background:transparent !important; color:#fff !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) .noticeList { background:transparent !important; }
  /* Tables that room apps post in chat (tip goals and so on) */
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) :is([data-testid="message-list-wrapper"], [data-testid="message-list"]) :is(table, tbody, tr, td, th) {
    background:var(--cbc-bg2) !important; color:var(--cbc-fg) !important; border-color:var(--cbc-line) !important; }
  html.cbc-roomstyle.cbc-app :is(#ChatTabContainer, #mobile-room-root) :is([data-testid="message-list-wrapper"], [data-testid="message-list"]) :is(td, th) * { color:inherit !important; }
  /* Every other phone room panel (Private, Tokens, Bio, More Rooms, the ••• menu with Users, Satisfied,
     Report Room and Chat Settings) and the site's side menu. The site draws these with fixed light colours,
     many of them inline. Anything without its own rule above takes the theme; :where keeps this weaker than those rules.
     Name colours, colour swatches and switches keep their own colours. */
  html.cbc-roomstyle :where(#portrait-contents, #pushmenu-container, html.cbc-app #ChatTabContainer) :where(div, section, nav, ul, ol, li, p, span, b, strong, em, small, h1, h2, h3, h4, h5, h6, form, label, table, tbody, thead, tr, td, th, dl, dt, dd, a):where(:not(.username, .username *, .colorSwatch, .toggleButton, .checkboxComponent, .bubble, .bubble *, .slider, .slider *)) {
    background-color:transparent !important; color:var(--cbc-fg) !important; border-color:var(--cbc-line) !important; box-shadow:none !important; text-shadow:none !important; }
  html.cbc-roomstyle #portrait-contents :is(.MenuComponent, .ReportAbuse, .MobileSatisfactionComment, .MoreRoomsTabWrapper, .BioContent, .BioTab) { background-color:var(--cbc-bg) !important; color:var(--cbc-fg) !important; }
  /* Things that pop up over the chat need a solid background */
  html.cbc-roomstyle #mobile-room-root :is(.autocompleteModal, .TipCallout, .dropdown, [class*="Dropdown"], [class*="Popover"], [class*="Tooltip"]) { background-color:var(--cbc-bg2) !important; color:var(--cbc-fg) !important; border-color:var(--cbc-line) !important; }
  html.cbc-roomstyle #mobile-room-root .autocompleteModal .selectedEmoticon { background-color:var(--cbc-acc) !important; color:#fff !important; }
  html.cbc-roomstyle #portrait-contents, html.cbc-roomstyle #portrait-contents * { font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif !important; }
  /* tab strip */
  html.cbc-roomstyle #tab-room-header { scrollbar-width:none; }
  html.cbc-roomstyle #tab-room-header li.activeTab::after { background:var(--cbc-acc) !important; border-color:var(--cbc-acc) !important; }
  html.cbc-roomstyle #tab-room-header .bubble { background:var(--cbc-acc) !important; color:#fff !important; }
  html.cbc-roomstyle #tab-room-header .bubble * { color:#fff !important; }
  html.cbc-roomstyle #tab-room-header .bubble:has(.numUnread:empty) { display:none !important; }
  html.cbc-roomstyle #tab-room-header .roomMenuIcon { color:inherit !important; }
  html.cbc-roomstyle #tab-room-header .tipIcon { display:none !important; }
  /* links and secondary text */
  html.cbc-roomstyle #portrait-contents :is(a, a *, .link, .UserList__refreshDiv) { color:var(--cbc-acc) !important; }
  html.cbc-roomstyle #portrait-contents :is(.TokensTab__youHave, .UserList__anonUsersDiv, .MobileChatSettings__subheader, [data-testid="caution-message"], [data-testid="up-votes-count"], [data-testid="down-votes-count"]) { color:var(--cbc-dim) !important; }
  /* Private tab: everything that isn't a message bubble is dim on the theme's background */
  html.cbc-roomstyle #portrait-contents #messaging-container [data-testid="anonymous-message-view"], html.cbc-roomstyle #portrait-contents #messaging-container [data-testid="anonymous-message-view"] * { background-color:transparent !important; color:var(--cbc-dim) !important; }
  html.cbc-roomstyle #portrait-contents #messaging-container [data-testid="anonymous-message-view"] a { color:var(--cbc-acc) !important; }
  html.cbc-roomstyle #portrait-contents #messaging-container div:has(> [data-testid="dm-input"]), html.cbc-roomstyle #portrait-contents #messaging-container [data-testid="paid-messaging-menu-and-inputs"] { background-color:var(--cbc-bg2) !important; }
  html.cbc-roomstyle #portrait-contents #messaging-container [data-testid="notices"], html.cbc-roomstyle #portrait-contents #messaging-container [data-testid="notices"] * { font-size:13px !important; line-height:1.4 !important; height:auto !important; max-height:none !important; overflow:visible !important; }
  /* Buttons */
  html.cbc-roomstyle #portrait-contents :is(.fanclubButton, .upgradeButton, .ReportAbuse__cancelBtn, .MobileSatisfactionComment__cancelBtn, .ButtonV2--secondary), html.cbc-roomstyle #portrait-contents :is(.fanclubButton, .upgradeButton, .ReportAbuse__cancelBtn, .MobileSatisfactionComment__cancelBtn) * {
    background:var(--cbc-bg3) !important; color:var(--cbc-fg) !important; border-color:transparent !important; box-shadow:none !important; }
  html.cbc-roomstyle #portrait-contents :is(.fanclubButton, .upgradeButton, .ReportAbuse__cancelBtn, .MobileSatisfactionComment__cancelBtn) { border-radius:12px !important; }
  html.cbc-roomstyle #portrait-contents :is(.ReportAbuse__submitBtn, .MobileSatisfactionComment__submitBtn), html.cbc-roomstyle #portrait-contents :is(.ReportAbuse__submitBtn, .MobileSatisfactionComment__submitBtn) * {
    background:var(--cbc-acc) !important; color:#fff !important; border-color:transparent !important; box-shadow:none !important; }
  html.cbc-roomstyle #portrait-contents :is(.ReportAbuse__submitBtn, .MobileSatisfactionComment__submitBtn) { border-radius:12px !important; }
  /* Form fields: report, satisfaction comment, chat settings */
  html.cbc-roomstyle #portrait-contents :is(select, textarea, input[type="text"], input[type="number"], input:not([type]), .chat-settings-input:not(.toggle, .slider, .colorSwatch), .ReportAbuse__textBox, .ReportAbuse__categorySelect, .MobileSatisfactionComment__textBox) {
    background-color:var(--cbc-input) !important; color:var(--cbc-fg) !important; border:1px solid var(--cbc-border) !important; border-radius:10px !important; box-shadow:none !important; font-size:16px !important; }
  html.cbc-roomstyle #portrait-contents option { background:var(--cbc-bg2) !important; color:var(--cbc-fg) !important; }
  html.cbc-roomstyle #portrait-contents [data-testid="chat-input"] { background:transparent !important; border:0 !important; border-radius:0 !important; font-size:16px !important; }
  html.cbc-roomstyle #portrait-contents :is(.ReportAbuse__categoryRequiredMsg, .ReportAbuse__commentsRequiredMsg) { color:var(--cbc-bad) !important; }
  html.cbc-roomstyle #portrait-contents .MobileChatSettings__header { color:var(--cbc-fg) !important; font-weight:600 !important; }
  /* Switches and sliders */
  html.cbc-roomstyle #portrait-contents .checkboxComponent.toggle { background-color:var(--cbc-border) !important; border-color:transparent !important; }
  html.cbc-roomstyle #portrait-contents .checkboxComponent.toggle.checked { background-color:var(--cbc-acc) !important; }
  html.cbc-roomstyle #portrait-contents [style*="rgb(246, 115, 0)"] { background-color:var(--cbc-acc) !important; }
  /* Computer room tabs: Users, the gear (chat settings) and Message, in the theme like the phone panels */
  html.cbc-roomstyle.cbc-app #ChatTabContainer :is(a, .link, label.link) { color:var(--cbc-acc) !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer [data-testid="room-notice"] a { color:var(--cbc-dim) !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer :is(.chat-settings-subheader, [data-testid$="-settings-subheader"]) { color:var(--cbc-dim) !important; }
  html.cbc-roomstyle.cbc-app #SplitModeChatSettingsTab { background:var(--cbc-bg) !important; color:var(--cbc-fg) !important; }
  html.cbc-roomstyle.cbc-app #SplitModeChatSettingsTab form { max-width:520px !important; margin:0 auto 40px !important; }
  html.cbc-roomstyle.cbc-app #SplitModeChatSettingsTab :is([data-testid$="-settings-header"], form > [data-testid$="-settings"] > div:first-child) { font-size:12px !important; font-weight:600 !important; text-transform:uppercase !important; letter-spacing:.06em !important; color:var(--cbc-dim) !important; margin:22px 0 8px !important; }
  html.cbc-roomstyle.cbc-app #SplitModeChatSettingsTab :is(label, .chat-settings-subheader) { font-size:14px !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer :is(select, textarea, input[type="text"], input[type="number"], input:not([type]), select.chat-settings-input) {
    height:auto !important; padding:8px 10px !important; background-color:var(--cbc-input) !important; color:var(--cbc-fg) !important; border:1px solid var(--cbc-border) !important; border-radius:10px !important; font-size:14px !important; box-shadow:none !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer option { background:var(--cbc-bg2) !important; color:var(--cbc-fg) !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer .checkboxComponent.toggle { background-color:var(--cbc-border) !important; border-color:transparent !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer .checkboxComponent.toggle.checked { background-color:var(--cbc-acc) !important; }
  html.cbc-roomstyle.cbc-app #SplitModeChatSettingsTab :is([style*="background-color: rgb(246, 115, 0)"], [style*="background-color: rgb(244, 115, 33)"], [style*="background: rgb(246, 115, 0)"]) { background-color:var(--cbc-acc) !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer input[type="range"] { accent-color:var(--cbc-acc); }
  html.cbc-roomstyle.cbc-app #UserListTab { background:var(--cbc-bg) !important; font-size:14px !important; }
  html.cbc-roomstyle.cbc-app #UserListTab .username.broadcaster { color:var(--cbc-acc2) !important; }
  html.cbc-roomstyle.cbc-app:not(.cbc-theme-light) #UserListTab .username:not(.broadcaster) { filter:brightness(1.5) saturate(1.1); }
  html.cbc-roomstyle.cbc-app #UserListTab img { display:none !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer :is(.autocompleteModal, .dropdown, [class*="Dropdown"], [class*="Popover"]) { background-color:var(--cbc-bg2) !important; color:var(--cbc-fg) !important; border-color:var(--cbc-line) !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer .autocompleteModal .selectedEmoticon { background-color:var(--cbc-acc) !important; color:#fff !important; }
  /* Computer tabs and message bar: same feel as the phone */
  html.cbc-roomstyle.cbc-app #ChatTabContainer .chat-tab-handle { text-transform:none !important; letter-spacing:0 !important; font-size:14px !important; padding:9px 14px !important; margin:0 !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer .chat-tab-handle svg { fill:currentColor !important; }
  /* the site writes the tab names in capitals: show them as "Chat", "Users (3)" */
  html.cbc-roomstyle.cbc-app #ChatTabContainer .chat-tab-handle > span { display:inline-block !important; text-transform:lowercase !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer .chat-tab-handle > span::first-letter { text-transform:uppercase !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer :is(.inputDiv form, .chat-input-form) { min-width:0 !important; width:100% !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer .chat-input-form [data-testid="chat-input"] { flex:1 1 auto !important; width:100% !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer > :first-child { height:44px !important; padding:0 6px !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer > :last-child { height:calc(100% - 44px) !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer .chat-row-div { padding:10px 12px !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer .inputDiv { min-height:44px !important; padding:4px 4px 4px 16px !important; border-radius:22px !important; column-gap:8px !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer [data-testid="chat-input"]::before, html.cbc-roomstyle.cbc-app #ChatTabContainer .inputFieldChatPlaceholder::before { color:var(--cbc-dim) !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer [data-testid="send-button"]::first-letter { text-transform:uppercase !important; }
  /* the gear tab is only settings: no message box there */
  html.cbc-roomstyle.cbc-app #SplitModeChatSettingsTab .inputDiv { display:none !important; }
  /* the site's "Video hidden" label belongs to its own page, which the app covers */
  html.cbc-app #player::before { display:none !important; }
  html.cbc-roomstyle.cbc-app #ChatTabContainer [data-testid="send-button"] { display:inline-block !important; height:36px !important; line-height:36px !important; text-transform:lowercase !important; letter-spacing:0 !important; font-weight:600 !important; border-radius:18px !important; min-height:36px !important; padding:0 18px !important; }
  /* Computer, wide screens: a chat app with two panes. Your Following / DMs list stays docked on the left,
     and the room, conversation or settings open on the right. */
  html.cbc-side { --cbc-side:clamp(300px, 26vw, 380px); }
  html.cbc-side #cbc-tabs { display:flex; right:auto; width:var(--cbc-side); padding:7px 10px; border-right:1px solid var(--cbc-line); }
  html.cbc-side #cbc-tabs button:nth-child(3) { display:none; }
  html.cbc-side #cbc-home { display:block; right:auto; width:var(--cbc-side); border-right:1px solid var(--cbc-line); background:var(--cbc-bg); }
  html.cbc-side #cbc-home .cbc-wrap { max-width:none; }
  html.cbc-side #cbc-home .cbc-acct { padding-top:12px; }
  html.cbc-side #cbc-home .cbc-acct .cbc-btn { padding:6px 10px; }
  /* Log out is in Settings; the narrow list keeps room for your name */
  html.cbc-side #cbc-home .cbc-acct .cbc-btn:last-child { display:none; }
  html.cbc-side #cbc-back { display:none; }
  html.cbc-side #cbc-bar .cbc-title { padding-left:calc(var(--cbc-side) - 10px); }
  html.cbc-side #cbc-bar::before { content:"💬 Chat"; position:absolute; left:14px; top:50%; transform:translateY(-50%); color:var(--cbc-fg); font:700 16px system-ui,sans-serif; pointer-events:none; }
  html.cbc-side #cbc-bar::after { content:""; position:absolute; left:var(--cbc-side); top:0; bottom:0; border-left:1px solid var(--cbc-line); pointer-events:none; }
  /* The list as a slim strip of pictures: always while a room's video is on (so the video gets the space),
     or whenever you collapse it with the ⇤ button. Hover a picture for the name. */
  #cbc-side-btn { display:none; }
  html.cbc-side #cbc-side-btn { display:block; position:absolute; left:calc(var(--cbc-side) - 46px); top:50%; transform:translateY(-50%); padding:6px 10px; font-size:15px; line-height:1; }
  html.cbc-side.cbc-rail { --cbc-side:72px; }
  html.cbc-side { --cbc-vleft:var(--cbc-side); }
  html.cbc-side.cbc-rail #cbc-side-btn { left:16px; }
  html.cbc-side.cbc-rail #cbc-bar::before { content:none; }
  html.cbc-side.cbc-rail #cbc-tabs { display:none; }
  html.cbc-side.cbc-rail #cbc-home { top:var(--cbc-bar); scrollbar-width:none; }
  html.cbc-side.cbc-rail #cbc-home :is(.cbc-acct, .cbc-search, .cbc-sec, .cbc-info, .cbc-more, .cbc-watchnow, .cbc-empty, .cbc-warn, .cbc-deep-status, .cbc-ptr) { display:none !important; }
  html.cbc-side.cbc-rail #cbc-home .cbc-person { justify-content:center; padding:8px 0; }
  html.cbc-side.cbc-rail #cbc-home .cbc-list > div { justify-content:center; }
  html.cbc-side.cbc-rail #cbc-home .cbc-list { padding-top:8px; }
  html.cbc-side.cbc-rail #cbc-home .cbc-unread .cbc-av { box-shadow:0 0 0 2px var(--cbc-bg), 0 0 0 4px var(--cbc-acc); }
  /* ▶ next to people online (computer, two panes) */
  .cbc-watchnow { display:none; }
  html.cbc-side #cbc-home .cbc-watchnow { display:block; flex:none; width:32px; height:32px; border-radius:50%; border:0; background:var(--cbc-bg3); color:var(--cbc-acc); font-size:12px; cursor:pointer; padding:0 0 0 2px; }
  @media (hover:hover) { html.cbc-side #cbc-home .cbc-watchnow:hover { background:var(--cbc-acc); color:#fff; } }
  /* Full screen video button, only while the video is on */
  html:not(.cbc-watch) #cbc-fs-btn { display:none; }
  #cbc-fs-btn { padding:7px 10px; font-size:16px; line-height:1; }
  /* Full screen: the video covers everything; one click closes it */
  html.cbc-full.cbc-app.cbc-watch body [data-cbc-video] { position:fixed !important; inset:0 !important; top:0 !important; left:0 !important; right:0 !important; bottom:0 !important;
    width:100vw !important; height:100vh !important; z-index:2147483640 !important; border:0 !important; cursor:pointer; }
  html.cbc-app.cbc-watch.cbc-taphide body [data-cbc-video], html.cbc-app.cbc-watch.cbc-taphide #mobile-room-root > #basePlayer { cursor:pointer; }
  html.cbc-full.cbc-app.cbc-watch body [data-cbc-video] :is(video, .video-js, [data-testid="video-container"]) { width:100% !important; height:100% !important; }
  html.cbc-full.cbc-app #mobile-room-root { top:0 !important; height:100% !important; z-index:2147483640 !important; cursor:pointer; }
  html.cbc-full.cbc-app.cbc-watch #mobile-room-root > #basePlayer { height:100% !important; }
  html.cbc-full.cbc-app #mobile-room-root > #portrait-contents, html.cbc-full #mobileVideoControls { display:none !important; }
  html.cbc-full::after { content:"Click anywhere to hide the video"; position:fixed; left:50%; top:18px; transform:translateX(-50%); z-index:2147483647; padding:8px 14px; border-radius:999px;
    background:rgba(0,0,0,.6); color:#fff; font:13px system-ui,sans-serif; pointer-events:none; white-space:nowrap; animation:cbc-fade 3s forwards; }
  @keyframes cbc-fade { 0%, 70% { opacity:1; } 100% { opacity:0; } }
  /* the person you're with is highlighted in the list */
  html.cbc-side #cbc-home .cbc-current { background:var(--cbc-bg2); box-shadow:inset 3px 0 0 var(--cbc-acc); }
  /* the right-hand pane */
  html.cbc-side.cbc-app body #ChatTabContainer, html.cbc-side.cbc-app body [data-cbc-panel], html.cbc-side.cbc-app body [data-cbc-video] { left:var(--cbc-side) !important; }
  html.cbc-side.cbc-app:not(.cbc-watch) body #ChatTabContainer, html.cbc-side.cbc-app:not(.cbc-watch) body [data-cbc-panel] { border-left:0 !important; max-width:1180px !important; }
  html.cbc-side.cbc-msgs body #messaging-container, html.cbc-side #cbc-dm { left:var(--cbc-side) !important; }
  html.cbc-side #cbc-settings { left:var(--cbc-side); border-left:1px solid var(--cbc-line); }
  html.cbc-side #cbc-settings.cbc-in-tab { top:0; }
  html.cbc-side #cbc-settings.cbc-in-tab.cbc-at-main .cbc-s-head { display:flex; }
  #cbc-pane { display:none; }
  html.cbc-side.cbc-home #cbc-pane { display:flex; position:fixed; top:var(--cbc-bar); left:var(--cbc-side); right:0; bottom:0; z-index:2147482990; flex-direction:column; align-items:center; justify-content:center; gap:10px;
    background:var(--cbc-bg); color:var(--cbc-dim); font:15px/1.5 system-ui,-apple-system,sans-serif; text-align:center; padding:24px; box-sizing:border-box; }
  #cbc-pane .cbc-pane-icon { width:72px; height:72px; border-radius:22px; background:var(--cbc-me); display:flex; align-items:center; justify-content:center; font-size:34px; margin-bottom:6px; }
  #cbc-pane h2 { margin:0; color:var(--cbc-fg); font:600 20px system-ui,sans-serif; }
  #cbc-pane .cbc-pane-stats { display:flex; gap:10px; margin-top:12px; flex-wrap:wrap; justify-content:center; }
  #cbc-pane .cbc-pane-stats button { background:var(--cbc-bg2); border:1px solid var(--cbc-line); border-radius:14px; padding:12px 18px; min-width:130px; color:var(--cbc-fg); font:inherit; cursor:pointer; }
  #cbc-pane .cbc-pane-stats b { display:block; font-size:24px; color:var(--cbc-fg); }
  #cbc-pane .cbc-pane-tip { margin-top:18px; font-size:13px; }
  /* Wide screens. Without video: the room is a centred column, so lines stay easy to read.
     With video: the video on the left, the chat in a column on the right (like a desktop app). */
  @media (min-width:1000px) {
    html.cbc-app:not(.cbc-watch) body #ChatTabContainer, html.cbc-app:not(.cbc-watch) body [data-cbc-panel] { max-width:960px !important; margin:0 auto !important;
      border-left:1px solid var(--cbc-line) !important; border-right:1px solid var(--cbc-line) !important; }
    /* the video keeps its own 16:9 shape at the top of its side, instead of floating in a tall black box */
    html.cbc-app.cbc-watch body [data-cbc-video] { right:min(420px, 36vw) !important; bottom:auto !important; border-bottom:0 !important; border-right:1px solid var(--cbc-line) !important;
      height:min(calc(100vh - var(--cbc-bar)), calc((100vw - var(--cbc-vleft, 0px) - min(420px, 36vw)) * 0.5625)) !important; }
    html.cbc-app.cbc-watch body #ChatTabContainer, html.cbc-app.cbc-watch body [data-cbc-panel] { top:var(--cbc-bar) !important; left:auto !important; width:min(420px, 36vw) !important; }
    /* Our DM screen: the conversation in a centred column too */
    #cbc-dm :is(.cbc-dm-list, .cbc-dm-compose, .cbc-dm-tools, .cbc-dm-qr, .cbc-dm-emoji) { padding-left:max(12px, calc((100% - 820px) / 2)) !important; padding-right:max(12px, calc((100% - 820px) / 2)) !important; }
    #cbc-dm .cbc-dm-bubble { max-width:min(78%, 560px); }
    /* Home, Settings and Viewers: a little wider on big screens */
    #cbc-home .cbc-wrap, #cbc-settings .cbc-s-wrap { max-width:720px; }
    #cbc-tabs { padding-left:max(10px, calc((100% - 720px) / 2)); padding-right:max(10px, calc((100% - 720px) / 2)); }
    #cbc-tabs button { max-width:none; }
  }
  html.cbc-roomstyle #portrait-contents input[type="range"], html.cbc-roomstyle #portrait-contents input[type="checkbox"] { accent-color:var(--cbc-acc); }
  /* ••• menu rows */
  html.cbc-roomstyle #portrait-contents .MenuLabel-container { background-color:transparent !important; border:0 !important; border-bottom:1px solid var(--cbc-line) !important; }
  html.cbc-roomstyle #portrait-contents .MenuLabel-span { color:var(--cbc-fg) !important; }
  html.cbc-roomstyle #portrait-contents :is([data-testid="report-room-button"], .MenuLabel-container__reportAbuse .MenuLabel-span, [data-testid="report-menu-item"]) { color:var(--cbc-bad) !important; }
  html.cbc-roomstyle.cbc-theme-light #portrait-contents .MenuLabel.chevron::before { filter:invert(1) !important; }
  html.cbc-roomstyle #portrait-contents [data-testid="percent-score"] { color:var(--cbc-ok) !important; }
  html.cbc-roomstyle #portrait-contents .RoomSatisfactionCard { background-color:var(--cbc-bg2) !important; border:0 !important; border-radius:14px !important; }
  /* Users: name colours readable on the theme; no little gender pictures. The broadcaster isn't the site's orange. */
  html.cbc-roomstyle #portrait-contents .UserList img { display:none !important; }
  html.cbc-roomstyle #portrait-contents .UserList__wrapper { top:45px !important; }
  html.cbc-roomstyle #portrait-contents .username.broadcaster { color:var(--cbc-acc2) !important; }
  html.cbc-roomstyle:not(.cbc-theme-light) #portrait-contents .UserList .username:not(.broadcaster) { filter:brightness(1.5) saturate(1.1); }
  /* Icons in the menus are the site's own dark drawings: visible, not blurred like pictures */
  html.cbc-roomstyle.cbc-privacy #portrait-contents :is(.MenuLabel-container, .MobileSatisfactionScore, .RoomSatisfactionCard, .MobileChatSettings) img { filter:none !important; opacity:1 !important; }
  html.cbc-roomstyle:not(.cbc-theme-light) #portrait-contents :is(.MobileSatisfactionScore, .RoomSatisfactionCard) img { filter:brightness(0) invert(1) !important; opacity:.75 !important; }
  /* Tip-goal table on the Tokens tab */
  html.cbc-roomstyle #portrait-contents .TokensTab :is(table, tbody, tr, td, th) { background-color:var(--cbc-bg2) !important; color:var(--cbc-fg) !important; border-color:var(--cbc-line) !important; }
  html.cbc-roomstyle #portrait-contents .TokensTab__tokenBar { background-color:var(--cbc-bg2) !important; border-top:1px solid var(--cbc-line) !important; }
  html.cbc-roomstyle #portrait-contents .TokensTab__tokenBar .tokencount { color:var(--cbc-fg) !important; }
  html.cbc-roomstyle #portrait-contents .genderSelectionDiv { background-color:var(--cbc-bg2) !important; border-color:var(--cbc-line) !important; }
  html.cbc-roomstyle #portrait-contents .genderSelectionDiv img { filter:brightness(0) invert(1) !important; opacity:.8 !important; }
  /* The room-list cards under More Rooms */
  html.cbc-roomstyle #portrait-contents :is(.MobileMoreRoomsList li, .RoomCardGrid li, .MobileMoreRoomsLikeThis__header) { border-color:var(--cbc-line) !important; }
  /* The site's logo on the video */
  html.cbc-app #mobile-room-root #basePlayer .cbLogo { display:none !important; }
  /* The site's side menu and phone header, on pages we don't redesign */
  html.cbc-roomstyle #pushmenu-container nav.pushmenu, html.cbc-roomstyle #pushmenu-container .pushmenu, html.cbc-roomstyle #pushmenu-container .language-selector-panel { background:var(--cbc-bg2) !important; color:var(--cbc-fg) !important; }
  html.cbc-roomstyle #pushmenu-container .pushmenu-link { background:transparent !important; border:0 !important; border-bottom:1px solid var(--cbc-line) !important; }
  html.cbc-roomstyle #pushmenu-container a { color:var(--cbc-fg) !important; background:transparent !important; }
  html.cbc-roomstyle #pushmenu-container .bottom-box a[href*="login"], html.cbc-roomstyle #pushmenu-container .bottom-box a[href*="signup"] { display:block !important; background:var(--cbc-bg3) !important; border-radius:12px !important; }
  html.cbc-roomstyle #pushmenu-container :is(.darkmode-toggle-container, #mobile-social-media-icons, .bottom-link, [data-testid="copyright-text"]) { display:none !important; }
  html.cbc-roomstyle #pushmenu-container img { filter:none !important; opacity:.8 !important; }
  html.cbc-roomstyle:not(.cbc-theme-light) #pushmenu-container img { filter:brightness(0) invert(1) !important; }
  html.cbc-roomstyle #static-header { background:var(--cbc-bg2) !important; color:var(--cbc-fg) !important; border-bottom:1px solid var(--cbc-line) !important; }
  html.cbc-roomstyle #static-header #mheader-logo { visibility:hidden !important; }
  html.cbc-app #ChatTabContainer, html.cbc-app [data-cbc-panel] {
    visibility:visible !important; position:fixed !important; top:var(--cbc-bar) !important; left:0 !important; right:0 !important; bottom:0 !important;
    width:auto !important; height:auto !important; min-height:0 !important; max-width:none !important; margin:0 !important; z-index:1000 !important;
    background:var(--cbc-bg) !important; border-radius:0 !important; overflow:hidden !important;
    padding-bottom:env(safe-area-inset-bottom) !important; box-sizing:border-box !important;
  }
  /* Video on in a room: video pinned on top, chat underneath */
  html.cbc-app.cbc-watch [data-cbc-video] { visibility:visible !important; position:fixed !important; top:var(--cbc-bar) !important; left:0 !important; right:0 !important;
    width:auto !important; height:var(--cbc-vh) !important; margin:0 !important; z-index:1001 !important; background:#000 !important; }
  html.cbc-app.cbc-watch #ChatTabContainer, html.cbc-app.cbc-watch [data-cbc-panel] { top:calc(var(--cbc-bar) + var(--cbc-vh)) !important; }
  /* Phones: lift full-screen views above the on-screen keyboard */
  html.cbc-app body #ChatTabContainer, html.cbc-app body [data-cbc-panel], html.cbc-msgs body #messaging-container { bottom:var(--cbc-kb, 0px) !important; }
  html body #cbc-home, html body #cbc-settings { bottom:var(--cbc-kb, 0px); }
  html.cbc-app #ChatTabContainer > :first-child { height:38px !important; display:flex !important; align-items:flex-end !important; box-sizing:border-box !important; }
  html.cbc-app #ChatTabContainer > :last-child { height:calc(100% - 38px) !important; }
  html.cbc-app .chat-tab-handle { font-size:13px !important; padding:8px 12px !important; height:auto !important; }
  html.cbc-app [data-testid="chat-message"] { font-size:var(--cbc-chat-font) !important; line-height:1.45 !important; }
  html.cbc-app [data-testid="message-contents"] { font-size:var(--cbc-chat-font) !important; }
  /* 16px inputs stop iPhones from zooming in when you tap the message box */
  html.cbc-app [data-testid="chat-input"] { font-size:16px !important; line-height:22px !important; height:22px !important; color:var(--cbc-fg) !important; }
  html.cbc-app [data-testid="dm-input"] { font-size:16px !important; line-height:22px !important; min-height:40px !important; padding:8px 12px !important;
    background:var(--cbc-input) !important; color:var(--cbc-fg) !important; border:1px solid var(--cbc-border) !important; border-radius:12px !important; box-sizing:border-box !important; }
  html.cbc-app .chat-row-div { height:auto !important; padding:8px !important; background:var(--cbc-bg2) !important; border-top:1px solid var(--cbc-line) !important; }
  html.cbc-app .inputDiv { height:auto !important; min-height:42px !important; align-items:center !important; background:var(--cbc-input) !important;
    border:1px solid var(--cbc-border) !important; border-radius:12px !important; }
  html.cbc-app [data-testid="send-button"] { min-height:34px !important; padding:0 14px !important; border-radius:10px !important; font-size:14px !important; }

  /* Top bar */
  #cbc-bar { position:fixed; top:0; left:0; right:0; height:var(--cbc-bar); z-index:2147483000; display:none; align-items:center; gap:8px;
    padding:0 10px; padding-top:env(safe-area-inset-top); background:var(--cbc-bg2); color:var(--cbc-fg); font:600 16px system-ui,-apple-system,sans-serif;
    border-bottom:1px solid var(--cbc-line); box-sizing:border-box; }
  html.cbc-app #cbc-bar, html.cbc-home #cbc-bar, html.cbc-msgs #cbc-bar { display:flex; }
  #cbc-viewers .cbc-vcount { color:var(--cbc-dim); font-size:13px; margin-bottom:10px; }
  #cbc-viewers .cbc-row-btns .cbc-input { flex:1; min-width:0; }
  #cbc-viewers .cbc-vrow { width:100%; text-align:left; gap:12px; }
  #cbc-viewers .cbc-vdot { width:10px; height:10px; border-radius:50%; flex:none; }
  #cbc-viewers .cbc-vreal { color:var(--cbc-dim); font-size:12px; }
  #cbc-viewers .cbc-vg { color:var(--cbc-dim); font-size:15px; width:18px; text-align:center; }
  #cbc-viewers-btn { padding:7px 9px; font-size:16px; line-height:1; }
  #cbc-sound-btn { white-space:nowrap; }
  /* Narrow phones with the video on: the name needs the room more than Listen does */
  @media (max-width:430px) { html.cbc-watch #cbc-listen-btn { display:none; } #cbc-bar { gap:6px; } }
  html:not(.cbc-app) #cbc-viewers-btn, html:not(.cbc-app) #cbc-video-btn, html:not(.cbc-app) #cbc-listen-btn, html:not(.cbc-needsound) #cbc-sound-btn, html.cbc-home #cbc-back, html:not(.cbc-home) #cbc-refresh { display:none; }
  html:not(.cbc-dm-user) #cbc-watch-btn { display:none; }
  #cbc-bar .cbc-title { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; background:none; border:0; color:inherit; font:inherit; text-align:left; padding:0; }
  html.cbc-app #cbc-bar .cbc-title { cursor:pointer; }
  .cbc-acct-dot { display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:7px; vertical-align:1px; }
  .cbc-kbd { display:inline-block; min-width:22px; padding:2px 7px; border:1px solid var(--cbc-border); border-bottom-width:2px; border-radius:6px; font:600 13px ui-monospace,monospace; text-align:center; background:var(--cbc-bg3); }
  #cbc-bar .cbc-title small { color:var(--cbc-dim); font-weight:400; margin-left:6px; }
  #cbc-listen-btn { padding:7px 10px; font-size:17px; line-height:1; }
  html.cbc-listening #cbc-listen-btn { background:var(--cbc-acc); color:#fff; }
  #cbc-sound-btn { background:var(--cbc-acc); color:#fff; animation:cbc-pulse 1.4s ease-in-out infinite; }
  @keyframes cbc-pulse { 50% { opacity:.6; } }
  #cbc-refresh { font-size:18px; line-height:1; padding:7px 11px; }
  #cbc-refresh.cbc-spin { animation:cbc-spin .8s linear infinite; pointer-events:none; opacity:.7; }
  @keyframes cbc-spin { to { transform:rotate(360deg); } }
  .cbc-btn { background:var(--cbc-bg3); color:var(--cbc-fg); border:0; border-radius:10px; padding:8px 12px; font:500 14px system-ui,sans-serif; cursor:pointer; }
  .cbc-btn:active { opacity:.7; }
  .cbc-btn.cbc-acc { background:var(--cbc-acc); color:#fff; }
  .cbc-btn.cbc-danger { background:rgba(255,107,107,.14); color:var(--cbc-bad); }
  .cbc-btn[disabled] { opacity:.5; cursor:default; }
  #cbc-fab { position:fixed; right:14px; bottom:calc(14px + env(safe-area-inset-bottom)); z-index:2147483000; width:48px; height:48px; border-radius:50%;
    background:var(--cbc-acc); color:#fff; border:0; font:22px system-ui,sans-serif; box-shadow:0 4px 14px rgba(0,0,0,.4); cursor:pointer; }
  html.cbc-app #cbc-fab, html.cbc-home #cbc-fab, html.cbc-msgs #cbc-fab { display:none; }
  html.cbc-msgs .cbc-title, html.cbc-app .cbc-title { cursor:pointer; }

  /* Messages page: inbox and conversation fill the screen */
  html.cbc-msgs, html.cbc-msgs body { overflow:hidden !important; min-width:0 !important; }
  html.cbc-msgs #base { min-width:0 !important; visibility:hidden !important; }
  html.cbc-msgs #messaging-container { visibility:visible !important; position:fixed !important; top:var(--cbc-bar) !important; left:0 !important; right:0 !important;
    bottom:0 !important; width:auto !important; height:auto !important; min-height:0 !important; max-width:none !important; max-height:none !important; margin:0 !important;
    z-index:1000 !important; background:var(--cbc-bg) !important; padding-bottom:env(safe-area-inset-bottom) !important; box-sizing:border-box !important; }
  html.cbc-msgs #messaging-container > div { height:100% !important; max-height:none !important; }
  /* Phones size the open conversation to the full screen; fit it below our bar so the message box stays visible */
  html.cbc-msgs #messaging-container [data-testid^="message-list-id"],
  html.cbc-msgs #messaging-container [data-testid^="message-list-id"] > div { height:100% !important; max-height:100% !important; min-height:0 !important; }
  html.cbc-msgs [data-testid="message-contents"] { font-size:var(--cbc-chat-font) !important; }
  html.cbc-msgs [data-testid="dm-input"] { font-size:16px !important; }
  /* Opening someone shows only your conversation with them, like the PM view in a room */
  html.cbc-msgs.cbc-dm-user [data-testid="inbox"] { display:none !important; }
  html.cbc-msgs.cbc-dm-user [data-testid="inbox"] ~ *:not(:last-child) { display:none !important; }
  html.cbc-msgs.cbc-dm-user [data-testid="inbox"] ~ *:last-child { flex:1 1 auto !important; width:100% !important; max-width:100% !important; min-width:0 !important; }
  /* Never wider than the screen (phone rows hide swipe buttons that would otherwise stretch the list) */
  html.cbc-msgs #messaging-container, html.cbc-msgs #messaging-container [data-testid="inbox"] { max-width:100vw !important; overflow-x:hidden !important; }
  html.cbc-msgs [data-testid="merge-pm-dm-alert"] { display:none !important; }
  /* Phones on the inbox page: just the list */
  @media (max-width:700px) {
    html.cbc-msgs:not(.cbc-dm-user) [data-testid="inbox"] ~ * { display:none !important; }
    html.cbc-msgs:not(.cbc-dm-user) [data-testid="inbox"] { flex:1 1 auto !important; width:100% !important; max-width:100% !important; min-width:0 !important; }
  }

  #cbc-toast { position:fixed; left:50%; bottom:calc(20px + env(safe-area-inset-bottom)); transform:translateX(-50%); z-index:2147483647; max-width:90vw;
    background:var(--cbc-bg3); color:var(--cbc-fg); padding:10px 14px; border-radius:12px; font:14px/1.35 system-ui,sans-serif; box-shadow:0 6px 20px rgba(0,0,0,.4); }

  /* Following screen */
  html.cbc-home, html.cbc-home body { overflow:hidden !important; min-width:0 !important; }
  html.cbc-home #base { min-width:0 !important; visibility:hidden !important; }
  #cbc-home { display:none; position:fixed; top:calc(var(--cbc-bar) + var(--cbc-tabs)); left:0; right:0; bottom:0; overflow:auto; -webkit-overflow-scrolling:touch; z-index:2147482990;
    background:var(--cbc-bg); color:var(--cbc-fg); font:15px/1.35 system-ui,-apple-system,sans-serif; padding:0 0 calc(16px + env(safe-area-inset-bottom)); box-sizing:border-box; }
  html.cbc-home #cbc-home { display:block; }
  #cbc-tabs { display:none; position:fixed; top:var(--cbc-bar); left:0; right:0; height:var(--cbc-tabs); z-index:2147483605; gap:6px; padding:7px 10px;
    background:var(--cbc-bg2); border-bottom:1px solid var(--cbc-line); box-sizing:border-box; justify-content:center; font-family:system-ui,-apple-system,sans-serif; }
  html.cbc-home #cbc-tabs { display:flex; }
  #cbc-tabs button { flex:1; max-width:220px; background:none; border:0; border-radius:10px; color:var(--cbc-dim); font:600 15px system-ui,sans-serif; cursor:pointer; }
  #cbc-tabs button.cbc-on { background:var(--cbc-bg3); color:var(--cbc-fg); }
  .cbc-badge { display:inline-block; min-width:18px; height:18px; line-height:18px; padding:0 5px; margin-left:6px; border-radius:9px; background:var(--cbc-acc);
    color:#fff; font:700 11px system-ui,sans-serif; text-align:center; box-sizing:border-box; vertical-align:1px; }
  #cbc-home .cbc-time { flex:none; color:var(--cbc-dim); font-size:12px; margin-left:8px; }
  #cbc-home .cbc-unread .cbc-name { color:var(--cbc-fg); }
  #cbc-home .cbc-unread .cbc-sub { color:var(--cbc-fg); font-weight:600; }
  #cbc-settings.cbc-in-tab { top:calc(var(--cbc-bar) + var(--cbc-tabs)); z-index:2147482995; }
  #cbc-settings.cbc-in-tab.cbc-at-main .cbc-s-head { display:none; }
  #cbc-dialog .cbc-choices { display:flex; flex-direction:column; gap:8px; margin-top:14px; }
  #cbc-dialog .cbc-choices .cbc-btn { padding:12px; font-size:15px; text-align:left; }
  #cbc-dialog .cbc-choices .cbc-btn small { display:block; font-weight:400; font-size:12px; opacity:.75; margin-top:2px; }
  #cbc-home .cbc-wrap { max-width:640px; margin:0 auto; }
  #cbc-home, #cbc-dm .cbc-dm-list, #cbc-settings .cbc-s-body { overscroll-behavior-y:contain; }
  #cbc-home .cbc-ptr { height:0; overflow:hidden; display:flex; align-items:flex-end; justify-content:center; color:var(--cbc-dim); font-size:13px; transition:height .15s; }
  #cbc-home .cbc-ptr.cbc-pulling { transition:none; }
  #cbc-home .cbc-acct { display:flex; align-items:center; gap:10px; padding:10px 14px 0; color:var(--cbc-dim); font-size:13px; }
  #cbc-home .cbc-acct b { color:var(--cbc-fg); font-weight:600; }
  #cbc-home .cbc-acct .cbc-grow { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #cbc-home .cbc-acct .cbc-btn { padding:6px 12px; min-height:34px; font-size:13px; }
  #cbc-home .cbc-search { position:sticky; top:0; z-index:1; padding:10px 12px; background:var(--cbc-bg); }
  #cbc-home .cbc-filters { display:flex; gap:6px; overflow-x:auto; padding:8px 0 0; scrollbar-width:none; }
  #cbc-home .cbc-filters:empty { display:none; }
  #cbc-home .cbc-filters button { flex:none; padding:6px 12px; border-radius:999px; border:1px solid var(--cbc-border); background:transparent; color:var(--cbc-dim); font:600 13px system-ui,sans-serif; cursor:pointer; white-space:nowrap; }
  #cbc-home .cbc-filters button.cbc-on { background:var(--cbc-acc); border-color:var(--cbc-acc); color:#fff; }
  .cbc-log-row { display:flex; gap:10px; padding:8px 14px; border-bottom:1px solid var(--cbc-line); font-size:14px; }
  .cbc-log-row:last-child { border-bottom:0; }
  .cbc-log-row .cbc-t { flex:none; width:70px; color:var(--cbc-dim); }
  #cbc-home .cbc-search input { width:100%; box-sizing:border-box; background:var(--cbc-bg2); color:var(--cbc-fg); border:1px solid var(--cbc-border); border-radius:12px;
    padding:10px 12px; font:16px system-ui,sans-serif; outline:none; }
  #cbc-home .cbc-sec { display:flex; justify-content:space-between; align-items:center; padding:14px 16px 6px; color:var(--cbc-dim); font-size:12px;
    text-transform:uppercase; letter-spacing:.06em; cursor:pointer; user-select:none; }
  #cbc-home .cbc-person { display:flex; align-items:center; gap:12px; flex:1; min-width:0; padding:10px 16px; background:none; border:0; color:inherit; text-align:left;
    font:inherit; cursor:pointer; box-sizing:border-box; }
  #cbc-home .cbc-person:active { background:var(--cbc-bg2); }
  @media (hover:hover) { #cbc-home .cbc-person:hover { background:var(--cbc-bg2); } }
  /* Touch: no double-tap zoom delay, no grey tap flash, no long-press text selection on controls */
  #cbc-bar button, #cbc-tabs button, #cbc-home button, #cbc-settings button, #cbc-settings label.cbc-item, #cbc-dialog button, #cbc-fab {
    touch-action:manipulation; -webkit-tap-highlight-color:transparent; -webkit-touch-callout:none; -webkit-user-select:none; user-select:none; }
  #cbc-bar .cbc-title { min-height:40px; }
  .cbc-av { position:relative; flex:none; width:42px; height:42px; border-radius:50%; display:flex; align-items:center; justify-content:center;
    font-weight:700; font-size:17px; color:#fff; }
  .cbc-dot { position:absolute; right:0; bottom:0; width:12px; height:12px; border-radius:50%; background:var(--cbc-ok); border:2px solid var(--cbc-bg); }
  #cbc-home .cbc-off .cbc-av { opacity:.45; }
  #cbc-home .cbc-off .cbc-dot { display:none; }
  #cbc-home .cbc-info { flex:1; min-width:0; }
  #cbc-home .cbc-name { font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #cbc-home .cbc-sub { color:var(--cbc-dim); font-size:13px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #cbc-home .cbc-more { flex:none; background:none; border:0; color:var(--cbc-dim); font-size:20px; padding:8px 14px; cursor:pointer; }
  .cbc-empty { padding:40px 24px; text-align:center; color:var(--cbc-dim); }
  .cbc-empty .cbc-btn { margin-top:14px; }
  .cbc-warn { margin:6px 12px; padding:10px 12px; border-radius:10px; background:rgba(255,193,7,.14); color:var(--cbc-fg); border:1px solid rgba(255,193,7,.35); font-size:13px; }

  /* Settings page */
  #cbc-settings { position:fixed; inset:0; z-index:2147483620; background:var(--cbc-bg); color:var(--cbc-fg); display:flex; flex-direction:column;
    font:15px/1.4 system-ui,-apple-system,sans-serif; }
  #cbc-settings .cbc-s-head { flex:none; height:var(--cbc-bar); display:flex; align-items:center; gap:8px; padding:0 10px; padding-top:env(safe-area-inset-top);
    background:var(--cbc-bg2); border-bottom:1px solid var(--cbc-line); box-sizing:content-box; font-weight:600; font-size:16px; }
  #cbc-settings .cbc-s-head .cbc-grow { flex:1; min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
  #cbc-settings .cbc-s-body { flex:1; overflow:auto; -webkit-overflow-scrolling:touch; padding:12px 12px calc(28px + env(safe-area-inset-bottom)); }
  #cbc-settings .cbc-s-wrap { max-width:640px; margin:0 auto; }
  .cbc-gtitle { font-size:12px; text-transform:uppercase; letter-spacing:.06em; color:var(--cbc-dim); margin:20px 8px 6px; }
  .cbc-gnote { font-size:12px; color:var(--cbc-dim); margin:6px 8px 0; }
  .cbc-group { background:var(--cbc-bg2); border-radius:14px; overflow:hidden; }
  .cbc-item { display:flex; align-items:center; gap:12px; width:100%; min-height:50px; padding:11px 14px; box-sizing:border-box; background:none; border:0;
    border-bottom:1px solid var(--cbc-line); color:inherit; font:inherit; text-align:left; cursor:pointer; }
  .cbc-item:last-child { border-bottom:0; }
  .cbc-item:active { background:var(--cbc-bg3); }
  .cbc-item.cbc-static { cursor:default; }
  .cbc-item .cbc-grow { flex:1; min-width:0; }
  .cbc-item .cbc-desc { color:var(--cbc-dim); font-size:12px; margin-top:2px; }
  .cbc-item .cbc-val { color:var(--cbc-dim); font-size:14px; }
  .cbc-item .cbc-chev { color:var(--cbc-dim); font-size:20px; line-height:1; }
  .cbc-item.cbc-red { color:var(--cbc-bad); }
  .cbc-switch { -webkit-appearance:none; appearance:none; flex:none; position:relative; width:48px; height:28px; border-radius:14px; background:var(--cbc-border); cursor:pointer;
    transition:background .15s; margin:0; }
  .cbc-switch::after { content:""; position:absolute; top:3px; left:3px; width:22px; height:22px; border-radius:50%; background:#fff; transition:left .15s; }
  .cbc-switch:checked { background:var(--cbc-acc); }
  .cbc-switch:checked::after { left:23px; }
  .cbc-seg { display:inline-flex; background:var(--cbc-bg3); border-radius:10px; padding:2px; flex:none; }
  .cbc-seg button { background:none; border:0; color:var(--cbc-dim); padding:6px 10px; border-radius:8px; font:500 13px system-ui,sans-serif; cursor:pointer; }
  .cbc-seg button.cbc-on { background:var(--cbc-acc); color:#fff; }
  .cbc-themes { display:grid; grid-template-columns:repeat(5, 1fr); gap:6px; padding:12px; }
  .cbc-theme { display:flex; flex-direction:column; align-items:center; gap:8px; padding:10px 4px; background:none; border:2px solid transparent; border-radius:12px;
    color:var(--cbc-fg); font:600 13px system-ui,sans-serif; cursor:pointer; }
  .cbc-theme.cbc-on { border-color:var(--cbc-acc); background:var(--cbc-bg3); }
  .cbc-swatch { width:34px; height:34px; border-radius:50%; }
  .cbc-account { display:flex; align-items:center; gap:14px; padding:16px 14px; }
  .cbc-account .cbc-av { width:52px; height:52px; font-size:21px; }
  .cbc-account .cbc-who { font-weight:700; font-size:17px; }
  .cbc-actions { display:flex; gap:8px; flex-wrap:wrap; padding:0 14px 14px; }
  .cbc-actions .cbc-btn { flex:1; min-width:110px; padding:10px; }
  .cbc-field { padding:10px 14px; border-bottom:1px solid var(--cbc-line); }
  .cbc-field:last-child { border-bottom:0; }
  .cbc-field > label { display:block; font-size:13px; color:var(--cbc-dim); margin-bottom:6px; }
  .cbc-field input[type=text], .cbc-field input[type=email], .cbc-field input[type=number], .cbc-field textarea, .cbc-field select, .cbc-input {
    width:100%; box-sizing:border-box; background:var(--cbc-input); color:var(--cbc-fg); border:1px solid var(--cbc-border); border-radius:10px; padding:10px 12px; font:16px system-ui,sans-serif; }
  .cbc-field textarea { min-height:96px; resize:vertical; }
  .cbc-field .cbc-help { font-size:12px; color:var(--cbc-dim); margin-top:4px; }
  .cbc-field .cbc-err { font-size:13px; color:var(--cbc-bad); margin-top:4px; }
  .cbc-checks { display:flex; flex-wrap:wrap; gap:6px; }
  .cbc-checks label { display:flex; align-items:center; gap:6px; background:var(--cbc-bg3); padding:6px 10px; border-radius:999px; font-size:14px; cursor:pointer; }
  .cbc-kv { display:flex; gap:12px; padding:10px 14px; border-bottom:1px solid var(--cbc-line); }
  .cbc-kv:last-child { border-bottom:0; }
  .cbc-kv .cbc-k { flex:none; width:38%; color:var(--cbc-dim); font-size:14px; }
  .cbc-kv .cbc-v { flex:1; min-width:0; white-space:pre-wrap; word-break:break-word; }
  .cbc-msg { margin:12px 4px; padding:10px 12px; border-radius:10px; font-size:14px; }
  .cbc-msg.cbc-good { background:rgba(46,204,113,.14); color:var(--cbc-fg); border:1px solid rgba(46,204,113,.35); }
  .cbc-msg.cbc-bad { background:rgba(255,107,107,.14); color:var(--cbc-fg); border:1px solid rgba(255,107,107,.35); }
  .cbc-chips { display:flex; flex-wrap:wrap; gap:6px; padding:12px 14px; }
  .cbc-chip { background:var(--cbc-bg3); border:0; color:var(--cbc-fg); border-radius:999px; padding:7px 11px; font:13px system-ui,sans-serif; cursor:pointer; }
  .cbc-pad { padding:12px 14px; }
  .cbc-row-btns { display:flex; gap:8px; margin-top:10px; }
  .cbc-mono { font:12px ui-monospace,monospace !important; min-height:110px; }
  @media (pointer:coarse) { .cbc-mono { font-size:16px !important; } }

  /* Small dialogs */
  #cbc-dialog-wrap { position:fixed; inset:0; z-index:2147483646; background:rgba(0,0,0,.6); display:flex; align-items:center; justify-content:center; padding:20px; }
  #cbc-dialog { width:100%; max-width:360px; background:var(--cbc-bg2); color:var(--cbc-fg); border-radius:16px; padding:18px; font:15px/1.4 system-ui,sans-serif; box-sizing:border-box; }
  #cbc-dialog h3 { margin:0 0 8px; font-size:17px; }
  #cbc-dialog .cbc-row-btns { justify-content:flex-end; margin-top:16px; }

  /* ---------- 1.26 polish: softer surfaces, gentle motion, clearer focus ---------- */
  /* Avatars: a soft light from the top-left and a thin ring, instead of a flat disc */
  .cbc-av { background-image:linear-gradient(140deg, rgba(255,255,255,.22), rgba(255,255,255,0) 55%, rgba(0,0,0,.18)) !important; box-shadow:inset 0 0 0 1px rgba(255,255,255,.10); text-shadow:0 1px 1px rgba(0,0,0,.25); }
  .cbc-dot { box-shadow:0 0 0 0 rgba(46,204,113,.45); animation:cbc-pulse 2.6s ease-out infinite; }
  @keyframes cbc-pulse { 0% { box-shadow:0 0 0 0 rgba(46,204,113,.45); } 70%, 100% { box-shadow:0 0 0 6px rgba(46,204,113,0); } }
  /* Lists: rows are rounded cards that light up under your finger or mouse */
  html:not(.cbc-rail) #cbc-home .cbc-list > div { margin:1px 8px; border-radius:14px; transition:background-color .15s ease; }
  html:not(.cbc-rail) #cbc-home .cbc-list > div.cbc-sec, html:not(.cbc-rail) #cbc-home .cbc-list > div.cbc-empty { margin:0; border-radius:0; }
  html:not(.cbc-rail) #cbc-home .cbc-person { padding:9px 8px; border-radius:14px; transition:background-color .15s ease, transform .1s ease; }
  html:not(.cbc-rail) #cbc-home .cbc-person:active { transform:scale(.985); }
  html:not(.cbc-rail) #cbc-home .cbc-unread { background:color-mix(in srgb, var(--cbc-acc) 9%, transparent); }
  #cbc-home .cbc-more { border-radius:50%; transition:background-color .15s ease, color .15s ease; }
  @media (hover:hover) { #cbc-home .cbc-more:hover { background:var(--cbc-bg3); color:var(--cbc-fg); } }
  #cbc-home .cbc-sec { font-weight:700; font-size:11px; letter-spacing:.09em; padding-top:18px; }
  #cbc-home .cbc-name { letter-spacing:-.005em; }
  /* Tabs: one pill that holds the three choices, the chosen one raised */
  #cbc-tabs button { transition:background-color .18s ease, color .18s ease, box-shadow .18s ease; }
  #cbc-tabs button.cbc-on { box-shadow:0 1px 0 rgba(255,255,255,.06) inset, 0 2px 8px rgba(0,0,0,.22); }
  .cbc-badge { background:var(--cbc-me); box-shadow:0 1px 4px rgba(0,0,0,.25); }
  /* Search and other text boxes: the edge lights up in your theme colour while you type */
  #cbc-home .cbc-search input, .cbc-input, #cbc-dm .cbc-dm-compose textarea { transition:border-color .15s ease, box-shadow .15s ease; }
  #cbc-home .cbc-search input:focus, .cbc-input:focus, #cbc-dm .cbc-dm-compose textarea:focus { border-color:var(--cbc-acc); box-shadow:0 0 0 3px color-mix(in srgb, var(--cbc-acc) 28%, transparent); }
  /* Buttons: a small press, and a clear ring when you move with the keyboard */
  .cbc-btn, #cbc-dm .cbc-dm-send, #cbc-home .cbc-filters button { transition:background-color .15s ease, transform .1s ease, filter .15s ease; }
  .cbc-btn:active, #cbc-dm .cbc-dm-send:active { transform:scale(.96); }
  @media (hover:hover) { .cbc-btn:hover { filter:brightness(1.12); } }
  :is(#cbc-bar, #cbc-tabs, #cbc-home, #cbc-settings, #cbc-dialog, #cbc-dm, #cbc-login, #cbc-coll) :is(button, a, input, textarea, select, label.cbc-item):focus-visible { outline:2px solid var(--cbc-acc); outline-offset:2px; }
  /* Conversations: bubbles get a little depth and arrive softly */
  #cbc-dm .cbc-dm-bubble { box-shadow:0 1px 2px rgba(0,0,0,.18); }
  #cbc-dm .cbc-me .cbc-dm-bubble { box-shadow:0 2px 10px color-mix(in srgb, var(--cbc-acc) 30%, transparent); }
  #cbc-dm .cbc-dm-row.cbc-new-in { animation:cbc-rise .22s ease-out; }
  @keyframes cbc-rise { from { opacity:0; transform:translateY(6px); } to { opacity:1; transform:none; } }
  /* Dialogs and the little notes at the bottom: fade and settle instead of popping */
  #cbc-dialog-wrap { animation:cbc-fade .16s ease-out; -webkit-backdrop-filter:blur(6px); backdrop-filter:blur(6px); }
  #cbc-dialog { animation:cbc-pop .2s cubic-bezier(.2,.9,.3,1.1); box-shadow:0 18px 50px rgba(0,0,0,.45), 0 0 0 1px var(--cbc-line); border-radius:20px; padding:20px; }
  #cbc-toast { animation:cbc-toast .22s ease-out; border-radius:14px; box-shadow:0 8px 28px rgba(0,0,0,.45), 0 0 0 1px var(--cbc-line); }
  @keyframes cbc-fade { from { opacity:0; } to { opacity:1; } }
  @keyframes cbc-pop { from { opacity:0; transform:translateY(10px) scale(.97); } to { opacity:1; transform:none; } }
  @keyframes cbc-toast { from { opacity:0; transform:translate(-50%, 10px); } to { opacity:1; transform:translate(-50%, 0); } }
  /* If your device is set to reduce motion, nothing moves */
  @media (prefers-reduced-motion: reduce) {
    #cbc-dialog-wrap, #cbc-dialog, #cbc-toast, .cbc-dot, #cbc-dm .cbc-dm-row.cbc-new-in { animation:none !important; }
    #cbc-home .cbc-person, .cbc-btn, #cbc-dm .cbc-dm-send, #cbc-tabs button { transition:none !important; transform:none !important; }
  }
  `;

  function injectStyle() {
    const style = document.createElement('style');
    style.id = 'cbc-style';
    style.textContent = CSS;
    (document.head || document.documentElement).appendChild(style);
  }
  injectStyle();

  // ---------- helpers ----------
  const USER_RE = /^@?([a-z0-9_]{2,60}):?$/i;
  const OUR_UI = '#cbc-bar, #cbc-fab, #cbc-home, #cbc-settings, #cbc-dialog-wrap, #cbc-dm, #cbc-tabs, #cbc-toast, #cbc-decoy, #cbc-lock, #cbc-veil, #cbc-reply';
  const isOurs = (node) => {
    const e = node.nodeType === 1 ? node : node.parentElement;
    return !!(e && e.closest && e.closest(OUR_UI));
  };
  const isEditable = (e) => !!(e && e.closest && e.closest('input, textarea, select, [contenteditable="true"], script, style'));
  const el = (tag, props = {}, ...kids) => {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null) continue;
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (k in n) n[k] = v;
      else n.setAttribute(k, v);
    }
    for (const kid of kids.flat()) if (kid != null && kid !== false) n.append(kid);
    return n;
  };
  // Usernames are letters, digits and underscores only, so paths like /followed-cams/ never count as rooms.
  const NOT_ROOMS = new Set(['tags', 'discover', 'merch', 'supporter', 'affiliates', 'contest', 'jobs', 'security', 'terms', 'privacy', 'billing',
    'accounts', 'auth', 'p', 'apps', 'v2apps', 'emoticons', 'support', 'feedback', 'sitemap', 'tipping', 'photo_videos', 'my_collection', 'statsapi',
    'settings', 'messages', 'foryou', 'for_you']);
  const roomName = () => {
    const parts = location.pathname.split('/').filter(Boolean);
    if (parts[0] === 'b' && parts[1]) return parts[1];
    return parts.length === 1 && /^[a-z0-9_]+$/i.test(parts[0]) && !NOT_ROOMS.has(parts[0].toLowerCase()) && !new URLSearchParams(location.search).has('messaging') ? parts[0] : '';
  };
  // Phones open DMs as ?messaging= (or ?messaging=name) on any page, e.g. chaturbate.com/?messaging=
  const hasDmParam = () => new URLSearchParams(location.search).has('messaging');
  // Home: the site's start page, its Following pages, and its "For You" page (where it now sends you first).
  const isHomePath = () => !hasDmParam() && /^\/(followed-cams\/(offline\/)?|for[-_]?you\/?)?$/i.test(location.pathname);
  const isMessagesPath = () => hasDmParam() || /^\/messages(\/[a-z0-9_]+)?\/?$/i.test(location.pathname);
  // Who you're messaging: /messages/name, or the mobile form ?messaging=name.
  const msgUser = () => (location.pathname.match(/^\/messages\/([a-z0-9_]+)/i) || [])[1]
    || ((new URLSearchParams(location.search).get('messaging') || '').match(/^[a-z0-9_]+$/i) || [])[0] || '';
  // Conversation address in the form the site uses on phones too.
  // Is this Chaturbate's phone version? Every page says so in its built-in data (is_mobile: true).
  let phoneSite = null;
  function isPhoneSite() {
    if (phoneSite !== null) return phoneSite;
    for (const t of siteScripts()) {
      const m = t.match(/\bis_mobile\s*:\s*(true|false)\b/);
      if (m) return (phoneSite = m[1] === 'true');
    }
    if (document.getElementById('mobile-room-root') || document.querySelector('[data-testid="mobile-header"]')) return (phoneSite = true);
    return document.readyState === 'loading' ? false : (phoneSite = false);
  }
  // Conversation address: the phone version opens DMs as ?messaging=name on the Following page;
  // the computer version has its own Messages page at /messages/name.
  const inboxUrl = () => (isPhoneSite() ? '/followed-cams/?messaging=' : '/messages/');
  const dmUrl = (name) => (!isUsername(name) ? '' : isPhoneSite() ? `/followed-cams/?messaging=${encodeURIComponent(name)}` : `/messages/${name}`);
  const audioOn = () => !!listening && listening.toLowerCase() === roomName().toLowerCase();
  // A purchased photo set or video you chose to open from the Collection list (asked first).
  const mediaPageOn = () => { try { return sessionStorage.getItem('cbc:showMedia') === location.pathname; } catch (e) { return false; } };
  const videoOn = () => !settings.privacy || (!!watching && watching.toLowerCase() === roomName().toLowerCase()) || mediaPageOn();
  function toast(text) {
    const old = document.getElementById('cbc-toast');
    if (old) old.remove();
    const t = el('div', { id: 'cbc-toast' }, text);
    document.body.append(t);
    setTimeout(() => t.remove(), 5000);
  }
  // Public mode: explicit words show as f***. Whole words in messages; inside usernames too (a nickname you set is shown as is).
  const RUDE = /\b(?:fuck\w*|cum(?:s|ming|shot|show|slut)?|cock(?!tail|pit|ney|atoo|erel|roach)\w*|dick(?!ens|son|inson|erson)\w*|puss(?:y|ies)|tit(?:s|ty|ties)|boob\w*|ass(?:hole|holes|es)?|anal|sex(?!t(?:et|ant|on|uple))\w*|porn\w*|horny|nudes?|naked|slut\w*|whore\w*|squirt\w*|milf\w*|bdsm|fetish\w*|blow ?jobs?|hand ?jobs?|dildo\w*|orgasm\w*|nipples?|penis|vagina\w*|clit\w*|cunt\w*|creampie\w*|deepthroat\w*|lovense(?: lush)?|striptease|twerk\w*|kinky|spank\w*|bondage|bukkake|gangbang\w*|threesome)\b/gi;
  const RUDE_IN_NAMES = /fuck|cum|cock|dick|puss|tits|titt|boob|anal|sex|porn|horny|nude|naked|slut|whore|squirt|milf|dildo|orgasm|nipple|penis|vagina|clit|cunt|creampie|deepthroat|kinky|spank|bondage|gangbang|booty|thicc/gi;
  const starOut = (w) => w.charAt(0) + '*'.repeat(Math.max(2, w.length - 1));
  const publicOn = () => settings.publicMode !== false;
  // Each part of Public mode has its own switch (Settings → Privacy → Public mode).
  const pmOn = (part) => publicOn() && settings['pm' + part] !== false;
  const maskWords = (t) => (pmOn('Mask') ? String(t).replace(RUDE, starOut) : String(t));
  // Ordinary words that happen to contain one of those (document, cucumber, Essex, canal, Dickson, peacock…) are left alone.
  const NAME_OK = /document|cucumber|circum|accum|incumb|cumul|cumbr|(?:es|sus|wes|middle|uni)sex|canal|banal|anal(?:y|og)|dick(?:son|ens|inson|erson)|cock(?:tail|pit|ney|atoo)|(?:pea|han|hitch|bab|wood|shuttle|al)cock/gi;
  const maskName = (n) => {
    const s = String(n);
    if (!pmOn('Mask')) return s;
    const ok = [...s.matchAll(NAME_OK)].map((m) => [m.index, m.index + m[0].length]);
    return s.replace(RUDE_IN_NAMES, (w, at) => (ok.some(([a, b]) => at >= a && at + w.length <= b) ? w : starOut(w)));
  };
  const showName = (u) => nicks[(u || '').toLowerCase()] || maskName(u || '');
  const avatarColor = (name) => {
    let h = 0;
    for (const c of name || '?') h = (h * 31 + c.charCodeAt(0)) % 360;
    return `hsl(${h}, 45%, 38%)`;
  };
  const avatar = (name, online) => el('span', { class: 'cbc-av', style: `background:${avatarColor(name)}` },
    (showName(name) || '?').charAt(0).toUpperCase(), online ? el('span', { class: 'cbc-dot' }) : null);
  const getCookie = (name) => {
    const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
    return m ? decodeURIComponent(m[1]) : '';
  };
  // Only ever navigate within the site (a name like "/evil.com" must not become "//evil.com").
  const go = (path) => { if (typeof path === 'string' && /^\/(?![\/\\])/.test(path)) location.href = path; };
  // Opening a room or DM from our screens: remember it, so the first Back press on that page can
  // show our Following/DMs screen instantly instead of loading (and flashing) the previous page.
  const goApp = (path) => {
    try { sessionStorage.setItem('cbc:fromApp', path); sessionStorage.setItem('cbc:fromTab', typeof homeTab === 'string' ? homeTab : 'following'); } catch (e) { /* ignore */ }
    go(path);
  };
  const isUsername = (n) => /^[a-z0-9_]{1,60}$/i.test(String(n || ''));

  // ---------- talking to the site ----------
  // Normal fetch first. If the answer looks like it came without your login, retry through the
  // userscript manager, which always sends the browser's cookies.
  function gmRequest(method, url, body, headers) {
    const fn = (typeof GM !== 'undefined' && GM.xmlHttpRequest) || (typeof GM_xmlhttpRequest === 'function' ? GM_xmlhttpRequest : null);
    if (!fn) return Promise.reject(new Error('no GM request'));
    return new Promise((resolve, reject) => {
      fn({
        method, url: new URL(url, location.origin).href, data: body, headers, anonymous: false,
        onload: (r) => resolve({ ok: r.status >= 200 && r.status < 300, status: r.status, text: r.responseText }),
        onerror: () => reject(new Error('network')), ontimeout: () => reject(new Error('timeout')),
      });
    });
  }
  async function request(method, url, { body, viaGM = false, json } = {}) {
    const headers = { 'X-Requested-With': 'XMLHttpRequest', Accept: 'application/json' };
    if (json !== undefined) { body = JSON.stringify(json); headers['Content-Type'] = 'application/json'; }
    if (method !== 'GET') headers['X-CSRFToken'] = getCookie('csrftoken');
    if (viaGM) return gmRequest(method, url, body, headers);
    // In Firefox, content.fetch runs as the page, so saves carry the page's Origin/Referer.
    const doFetch = method !== 'GET' && typeof content !== 'undefined' && content && typeof content.fetch === 'function' ? content.fetch.bind(content) : fetch;
    // Never wait forever: give up after 20 s so nothing stays stuck on "Loading…" or "Sending…".
    // (The page's own fetch in Firefox can't take a signal from this script, so a timer race is used too.)
    const ctl = doFetch === fetch && typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timer;
    const timeout = new Promise((_, reject) => { timer = setTimeout(() => { if (ctl) ctl.abort(); reject(new Error('timeout')); }, 20000); });
    try {
      const res = await Promise.race([doFetch(url, { method, body, credentials: 'include', headers, signal: ctl ? ctl.signal : undefined }), timeout]);
      return { ok: res.ok, status: res.status, text: await Promise.race([res.text(), timeout]) };
    } finally { clearTimeout(timer); }
  }
  async function getJSON(url, opts) {
    const r = await request('GET', url, opts);
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    return JSON.parse(r.text);
  }

  // ---------- account ----------
  // The site's own inline scripts. Skips this script itself: some userscript managers insert it into
  // the page as an inline <script>, and its notes mention the same words we search for.
  function* siteScripts() {
    for (const sc of document.scripts) {
      const t = sc.textContent;
      if (t && t.indexOf('cbc-cloak') < 0) yield t;
    }
  }
  // auth: true / false / null (unknown). checked: the login check has finished (or failed).
  const account = { name: '', auth: null, checked: false, checkFailed: false };
  function readAccountFromPage() {
    if (account.name) return account.name;
    if (account.auth === false) return ''; // the page or the login check already said you're logged out
    // 1. Every page embeds your account: window.$reactAppContext = { logged_in_user: {"username": "…"} }
    for (const t of siteScripts()) {
      if (t.indexOf('logged_in_user') < 0) continue;
      const m = t.match(/logged_in_user\s*:\s*JSON\.parse\(\s*'\{\s*(?:\\u0022|")username(?:\\u0022|")\s*:\s*(?:\\u0022|")([a-z0-9_]+)/i);
      if (m) { account.name = m[1]; account.auth = true; return account.name; }
      if (/logged_in_user\s*:\s*(?:null|undefined|JSON\.parse\(\s*'null'\s*\))/.test(t)) { account.auth = false; return ''; }
    }
    // 2. The profile icon in the header ("User profile for name")
    const icon = document.querySelector('[data-testid="user-profile-icon"]');
    const m2 = icon && (icon.getAttribute('aria-label') || '').match(/for\s+([a-z0-9_]+)/i);
    if (m2) { account.name = m2[1]; account.auth = true; return account.name; }
    // 3. The header's Broadcast link (/b/name)
    const link = document.querySelector('[data-testid="user-header-menu"] a[href*="/b/"], a.HeaderBroadcastLink[href*="/b/"]');
    const m3 = link && link.getAttribute('href').match(/\/b\/([a-z0-9_]+)/i);
    if (m3) { account.name = m3[1]; account.auth = true; }
    return account.name;
  }
  // A short record of login changes (no names) for the troubleshooting snapshot.
  function loginLog(msg) {
    try {
      const l = JSON.parse(localStorage.getItem('cbc:loginLog') || '[]');
      l.push(new Date().toISOString().slice(0, 16).replace('T', ' ') + ' ' + msg);
      localStorage.setItem('cbc:loginLog', JSON.stringify(l.slice(-20)));
    } catch (e) { /* ignore */ }
  }
  function noteLoginState() {
    if (account.auth === null) return;
    const now = account.auth ? 'in' : 'out';
    let last = '';
    try { last = localStorage.getItem('cbc:loginState') || ''; localStorage.setItem('cbc:loginState', now); } catch (e) { return; }
    if (last !== now) loginLog(`now logged ${now} (${location.pathname.split('/')[1] === 'auth' ? 'login page' : 'site'})`);
  }
  let sessionCheck = null;
  function checkSession() {
    if (!sessionCheck) sessionCheck = doCheckSession().finally(() => { sessionCheck = null; });
    return sessionCheck;
  }
  async function doCheckSession() {
    try {
      const data = await getJSON('/accounts/ajax_check_session_authenticated');
      if (account.auth === true && !data.authenticated) loginLog('login check said logged out while the page said logged in');
      account.auth = !!data.authenticated;
      if (!account.auth) account.name = '';
      account.checkFailed = false;
    } catch (e) {
      account.checkFailed = account.auth === null; // only matters if the page didn't tell us either
    }
    account.checked = true;
    if (account.auth) readAccountFromPage(); // the login check wins over anything left on the page
    if (account.auth && account.name) rememberAccount(account.name);
    if (account.auth === false) continueSwitch();
    if (account.auth === false) forgetLists();
    noteLoginState();
    renderAccountLine();
    return account;
  }
  // Saved lists (and DM previews) never outlive your login, and never show for another account.
  function forgetLists() {
    store.set('cache:following', null);
    store.set('cache:dms', null);
    if (typeof following !== 'undefined') Object.assign(following, { online: [], offline: [], loaded: false, at: 0 });
    if (typeof dms !== 'undefined') Object.assign(dms, { threads: [], loaded: false, at: 0 });
  }
  const login = () => go('/auth/login/?next=' + encodeURIComponent(isHomePath() ? '/followed-cams/' : location.pathname));
  function logout() {
    confirmDialog('Log out?', account.name ? `You'll be logged out of ${account.name} in this browser.` : "You'll be logged out in this browser.", 'Log out', () => {
      forgetLists();
      const token = getCookie('csrftoken');
      if (!token) { go('/auth/logout/'); return; } // the site's own logout page asks and logs you out
      // Same request the site's own menu sends.
      const form = el('form', { method: 'post', action: '/auth/logout/', style: 'display:none' },
        el('input', { type: 'hidden', name: 'csrfmiddlewaretoken', value: token }));
      document.body.append(form);
      form.submit();
    });
  }

  // ---------- video silencing ----------
  function silence(v) {
    try { v.muted = true; v.volume = 0; v.pause(); } catch (e) { /* ignore */ }
  }
  ['play', 'playing', 'volumechange'].forEach((type) =>
    document.addEventListener(type, (e) => {
      if (!videoOn() && !audioOn() && e.target instanceof HTMLMediaElement && !(e.target.paused && e.target.muted)) silence(e.target);
    }, true)
  );

  // ---------- nicknames ----------
  const original = new WeakMap(); // text node -> { text, shown }
  const seen = new Map(); // lowercase -> real username, for the "people on this page" list

  function remember(name) {
    const m = (name || '').trim().match(USER_RE);
    if (!m) return;
    const key = m[1].toLowerCase();
    seen.delete(key);
    seen.set(key, m[1]);
    if (seen.size > 40) seen.delete(seen.keys().next().value);
  }

  // Matches any nicknamed username as a whole word, e.g. "sweetchloe0118" in "1. sweetchloe0118 (56 tks)".
  let nickRe = null;
  function buildNickRe() {
    const keys = Object.keys(nicks).filter((k) => /^[a-z0-9_]+$/.test(k)).sort((a, b) => b.length - a.length);
    nickRe = keys.length ? new RegExp('(^|[^a-z0-9_])(' + keys.join('|') + ')(?![a-z0-9_])', 'gi') : null;
    // For word masking in the site's chat: usernames you gave a nickname, and the nicknames themselves, are left as they are.
    const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const keep = [...keys, ...Object.values(nicks).filter((n) => typeof n === 'string' && n.trim()).map((n) => esc(n.trim()))].sort((a, b) => b.length - a.length);
    keepRe = keep.length ? new RegExp(keep.join('|'), 'gi') : null;
  }
  let keepRe = null;
  // Masks text with fn, except whole-word usernames-with-nicknames and nicknames inside it.
  function maskKeeping(v, fn) {
    if (!keepRe) return fn(v);
    let out = '';
    let at = 0;
    for (const m of v.matchAll(keepRe)) {
      const end = m.index + m[0].length;
      if (m.index < at || /[a-z0-9_]/i.test(v.charAt(m.index - 1)) || /[a-z0-9_]/i.test(v.charAt(end))) continue; // part of a longer word
      out += fn(v.slice(at, m.index)) + m[0];
      at = end;
    }
    return out + fn(v.slice(at));
  }

  function nickTextNode(node) {
    const parent = node.parentElement;
    if (!parent || isOurs(node) || isEditable(parent)) return;
    let rec = original.get(node);
    const cur = node.nodeValue;
    if (rec && cur !== rec.shown) { original.delete(node); rec = null; } // the site changed the text itself
    const base = rec ? rec.text : cur;
    const shown = nickRe ? base.replace(nickRe, (all, pre, name) => pre + nicks[name.toLowerCase()]) : base;
    if (shown === base) {
      if (rec) { node.nodeValue = base; original.delete(node); }
      return;
    }
    if (cur !== shown) node.nodeValue = shown;
    nicksEverShown = true;
    original.set(node, { text: base, shown });
    const whole = base.trim().match(USER_RE);
    if (whole && !parent.title) parent.title = whole[1];
  }

  let nicksEverShown = false;
  function scanNicks(rootNode) {
    if (!rootNode || (!nickRe && !nicksEverShown)) return; // nothing to replace or restore
    if (rootNode.nodeType === 3) { nickTextNode(rootNode); return; }
    if (rootNode.nodeType !== 1 && rootNode.nodeType !== 9) return;
    const walker = document.createTreeWalker(rootNode, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      if (n.nodeValue.length <= 4000) nickTextNode(n);
    }
  }

  function collectNames(rootNode) {
    if (!rootNode || rootNode.nodeType !== 1 || isOurs(rootNode)) return;
    const q = (sel) => (rootNode.matches && rootNode.matches(sel) ? [rootNode] : []).concat([...rootNode.querySelectorAll(sel)]);
    q('[data-testid="username"], [data-nick], [data-username], [class*="username" i]').forEach((e) => {
      if (isOurs(e)) return;
      const rec = [...e.childNodes].map((c) => original.get(c)).find(Boolean);
      remember(e.getAttribute('data-nick') || e.getAttribute('data-username') || (rec ? rec.text : e.textContent));
    });
    // In room chat, the first short word of a message is usually the sender's name.
    q('[data-testid="chat-message"]').forEach((msg) => {
      const walker = document.createTreeWalker(msg, NodeFilter.SHOW_TEXT);
      const first = walker.nextNode();
      if (first) {
        const rec = original.get(first);
        const text = rec ? rec.text : first.nodeValue;
        if (/^\s*@?[a-z0-9_]{2,60}\s*:?\s*$/i.test(text) && !/^notice:?$/i.test(text.trim())) remember(text);
      }
    });
  }

  async function saveNicks() {
    await store.set('nicknames', nicks);
    buildNickRe();
    scanNicks(document.body);
    refreshBar();
    applyTitle();
    renderFollowing();
  }
  async function setNick(user, nick) {
    const u = (user || '').trim().replace(/^@/, '').replace(/:$/, '').toLowerCase();
    if (!USER_RE.test(u)) return false;
    if (nick && nick.trim()) nicks[u] = nick.trim(); else delete nicks[u];
    await saveNicks();
    return true;
  }

  // ---------- app view ----------
  function findPanel() {
    const known = document.getElementById('ChatTabContainer') || document.getElementById('mobile-room-root');
    if (known) return known;
    const marked = document.querySelector('[data-cbc-panel]');
    if (marked) return marked;
    // Fallback for other layouts (e.g. mobile): the closest box holding both the message list and the input.
    const inputs = [...document.querySelectorAll('[data-testid="chat-input"]')];
    const input = inputs.find((i) => i.offsetParent !== null) || inputs[0]; // the visible one (phones keep a hidden copy)
    if (!input) return null;
    let box = input.parentElement;
    while (box && box !== document.body) {
      if (box.querySelector('[data-testid="chat-message"], .message-list, [data-msg-scroll-wrapper]')) {
        box.setAttribute('data-cbc-panel', '');
        return box;
      }
      box = box.parentElement;
    }
    return null;
  }

  let bar, fab;
  let titleTapTimer = null;
  function buildBar() {
    if (bar || !document.body) return;
    bar = el('div', { id: 'cbc-bar' },
      el('button', { class: 'cbc-btn', id: 'cbc-back', title: 'Back' }, '‹ Following'),
      el('button', { class: 'cbc-btn', id: 'cbc-side-btn', onclick: () => { updateSettings({ sideSlim: !settings.sideSlim }); } }),
      el('button', { class: 'cbc-title', title: 'Profile', onclick: () => {
        const r = currentPerson();
        if (!r) return;
        clearTimeout(titleTapTimer);
        titleTapTimer = setTimeout(() => { if (!root.classList.contains('cbc-decoyed')) openSettings('profile', r); }, settings.quickHide ? 360 : 0);
      } }),
      el('button', { class: 'cbc-btn', id: 'cbc-refresh', title: 'Refresh', onclick: () => (settings.homeTab === 'dms' ? loadDms(true) : loadFollowing(true)) }, '⟳'),
      el('button', { class: 'cbc-btn', id: 'cbc-sound-btn', title: 'Turn sound on', onclick: () => startListening(true) }, '🔊 Sound'),
      el('button', { class: 'cbc-btn', id: 'cbc-viewers-btn', title: 'Viewers', onclick: () => { const r = roomName(); if (r) openSettings('viewers', r); } }, '👥'),
      el('button', { class: 'cbc-btn', id: 'cbc-listen-btn', title: 'Listen (audio only)', onclick: toggleListen }, '🎧'),
      el('button', { class: 'cbc-btn', id: 'cbc-video-btn', onclick: toggleRoomVideo }),
      el('button', { class: 'cbc-btn', id: 'cbc-fs-btn', title: 'Full screen (one click anywhere closes it and hides the video)', onclick: fullScreenVideo }, '⛶'),
      el('button', { class: 'cbc-btn', id: 'cbc-watch-btn', title: 'Watch their video', onclick: () => watchRoom(msgUser()) }, 'Watch'),
      el('button', { class: 'cbc-btn cbc-acc', onclick: () => (root.classList.contains('cbc-home') && !root.classList.contains('cbc-side') ? setTab('settings') : openSettings()), title: 'Settings' }, '☰'));
    fab = el('button', { id: 'cbc-fab', onclick: () => openSettings(), title: 'Settings' }, '☰');
    // Quick hide: double-tap the top bar (its empty space or the title).
    onDoubleTap(bar, () => { if (settings.quickHide) { clearTimeout(titleTapTimer); showDecoy(); } }, (e) => !e.target.closest('button') || e.target.closest('.cbc-title'));
    document.body.append(bar, fab);
    refreshBar();
  }

  // The person this screen is about: the room you're in, or who you're messaging.
  const currentPerson = () => (root.classList.contains('cbc-app') ? roomName() : root.classList.contains('cbc-msgs') ? msgUser() : '');

  function refreshBar() {
    if (!bar) return;
    const room = currentPerson();
    const title = bar.querySelector('.cbc-title');
    title.textContent = room ? showName(room) : root.classList.contains('cbc-home') ? ({ following: 'Following', dms: 'DMs', settings: 'Settings' })[homeTab] || 'Chat' : root.classList.contains('cbc-msgs') ? 'Messages' : 'Chat';
    if (room && nicks[room.toLowerCase()]) title.append(el('small', {}, room));
    if (accounts.length > 1 && account.name) title.prepend(el('span', { class: 'cbc-acct-dot', title: account.name, style: `background:${accountColor(account.name)}` }));
    // Narrow phones: shorter buttons so the name has room.
    const narrow = window.innerWidth < 430 && root.classList.contains('cbc-app');
    bar.querySelector('#cbc-video-btn').textContent = videoOn() ? (narrow ? 'Hide' : 'Hide video') : (narrow ? 'Video' : 'Show video');
    bar.querySelector('#cbc-sound-btn').textContent = narrow ? '🔊' : '🔊 Sound';
    bar.querySelector('#cbc-listen-btn').title = audioOn() ? 'Stop listening' : 'Listen (audio only)';
    bar.querySelector('#cbc-back').onclick = () => goHome();
    bar.querySelector('#cbc-back').textContent = narrow ? '‹' : '‹ Following';
    bar.querySelector('#cbc-refresh').style.display = homeTab === 'settings' ? 'none' : '';
    const sideBtn = bar.querySelector('#cbc-side-btn');
    const forced = root.classList.contains('cbc-watch') && !settings.sideSlim;
    sideBtn.textContent = root.classList.contains('cbc-rail') ? '⇥' : '⇤';
    sideBtn.title = forced ? 'The list is slim while the video is on' : root.classList.contains('cbc-rail') ? 'Show the list' : 'Make the list slim';
    sideBtn.disabled = forced;
  }

  // If the full-screen view comes out empty on some layout, go back to the normal page
  // (video and pictures stay hidden) instead of leaving a blank screen.
  let fellBack = '';
  function checkNotBlank() {
    // With our own DM screen showing, the site's DM is hidden on purpose: check our screen instead.
    if (root.classList.contains('cbc-customdm')) return;
    const box = root.classList.contains('cbc-app') ? findPanel() : root.classList.contains('cbc-msgs') ? document.getElementById('messaging-container') : null;
    if (!box) return;
    const r = box.getBoundingClientRect();
    const hasUi = box.querySelector('[data-testid="chat-input"], [data-testid="dm-input"], .chat-tab-handle, [data-testid="inbox"], [data-testid="conversation-list-item"]');
    const visibleText = (box.innerText || '').trim().length;
    if (r.height < 120 || r.width < 120 || !hasUi || !visibleText) {
      fellBack = location.pathname + location.search;
      uncloak();
      applyMode();
      toast("The chat-only view didn't fit this page, so it's shown normally. Video and pictures are still hidden.");
    }
  }

  function applyMode() {
    root.classList.toggle('cbc-privacy', !videoOn());
    root.classList.toggle('cbc-emotes', settings.showEmotes);
    const theme = effectiveTheme();
    for (const t of ['midnight', 'ocean', 'graphite', 'light']) root.classList.toggle('cbc-theme-' + t, theme === t);
    root.classList.toggle('cbc-notips', settings.hideTips === true);
    root.classList.toggle('cbc-dmstyle', settings.dmStyle !== false);
    root.classList.toggle('cbc-roomstyle', settings.roomStyle !== false);
    root.classList.toggle('cbc-nochatimg', settings.hideChatImages !== false);
    root.classList.toggle('cbc-nonotices', settings.hideNotices === true);
    root.classList.toggle('cbc-public', publicOn());
    for (const k of ['Lines', 'Tabs', 'Money']) root.classList.toggle('cbc-pm-' + k.toLowerCase(), pmOn(k));
    root.classList.toggle('cbc-taphide', settings.videoTapHide !== false);
    root.classList.toggle('cbc-newline', settings.newLine !== false);
    if (!settings.peekBlur) root.classList.remove('cbc-veiled');
    armVeil();
    root.classList.toggle('cbc-sitectl', settings.siteVideoControls === true);
    if (pmOn('Mask') !== root.classList.contains('cbc-pm-mask')) { root.classList.toggle('cbc-pm-mask', pmOn('Mask')); if (pmOn('Mask')) maskSite(document.body); else unmaskSite(); }
    root.classList.toggle('cbc-roomfilter', settings.roomFilter === true);
    root.style.setProperty('--cbc-chat-font', (Number(settings.chatFont) || 15) + 'px');
    const wasApp = root.classList.contains('cbc-app');
    const wasMsgs = root.classList.contains('cbc-msgs');
    const skip = fellBack === location.pathname + location.search;
    root.classList.toggle('cbc-app', !!(!skip && settings.appMode && roomName() && findPanel()));
    root.classList.toggle('cbc-msgs', !!(!skip && settings.msgMode && isMessagesPath() && document.getElementById('messaging-container')));
    const isApp = root.classList.contains('cbc-app');
    const isMsgs = root.classList.contains('cbc-msgs');
    root.classList.toggle('cbc-dm-user', isMsgs && !!msgUser());
    // Our own DM screen in a conversation (unless it failed to load, or it's switched off)
    const customDm = isMsgs && !!msgUser() && settings.customDm !== false && !(dm.failed && dm.user === msgUser());
    root.classList.toggle('cbc-customdm', customDm);
    if (customDm) { if (dm.user !== msgUser() || !dm.timer) openDmScreen(msgUser()); } else if (dm.timer || dm.siteWatch) closeDmScreen();
    // The inbox page shows our DMs tab instead of the site's inbox
    if (isMsgs && !msgUser() && settings.customDm !== false && settings.followingHome && document.body) { setTimeout(() => { if (isMessagesPath() && !msgUser()) goHome('dms', { replace: true }); }, 0); }
    // The site sizes its message lists with JavaScript; tell it the layout changed.
    if (wasApp !== isApp || wasMsgs !== isMsgs) setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    if ((isApp && !wasApp) || (isMsgs && !wasMsgs)) setTimeout(checkNotBlank, 2500);
    const home = !!(settings.followingHome && isHomePath());
    root.classList.toggle('cbc-forms', /^\/(tipping|accounts|auth|roomlogin|supporter|billing|security)\//.test(location.pathname));
    if (isCollectionPath()) setupCollection();
    else if (root.classList.contains('cbc-coll')) { root.classList.remove('cbc-coll'); const c = document.getElementById('cbc-coll'); if (c) c.remove(); }
    if (isLoginPath()) setupLogin();
    else if (isPlainPath() || isErrorPage()) setupPlainPage();
    else if (root.classList.contains('cbc-login')) { root.classList.remove('cbc-login'); const c = document.getElementById('cbc-login'); if (c) c.remove(); }
    applyIcons();
    checkAgeGate();
    if (!home && settingsEl && settingsEl.classList.contains('cbc-in-tab')) closeSettings(true);
    if (home !== root.classList.contains('cbc-home')) {
      root.classList.toggle('cbc-home', home);
      if (home) showFollowing();
    }
    // Computer, wide screen: the list stays docked on the left of rooms and conversations too.
    const side = sideWanted() && (home || isApp || isMsgs);
    root.classList.toggle('cbc-side', side);
    if (side && !homeEl) showFollowing();
    if (side) { renderHome(); renderPane(); }
    const wasWatch = root.classList.contains('cbc-watch');
    root.classList.toggle('cbc-mute', !videoOn() && !audioOn());
    if (!videoOn() && !audioOn()) document.querySelectorAll('video, audio').forEach(silence);
    root.classList.toggle('cbc-listening', audioOn() && !videoOn());
    if (audioOn() && !videoOn()) startListening();
    placeVideo();
    if (wasWatch !== root.classList.contains('cbc-watch')) setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    // Two panes: the list becomes a slim strip while the video is on, or when you collapsed it.
    const rail = root.classList.contains('cbc-side') && (root.classList.contains('cbc-watch') || !!settings.sideSlim);
    if (rail !== root.classList.contains('cbc-rail')) { root.classList.toggle('cbc-rail', rail); setTimeout(() => window.dispatchEvent(new Event('resize')), 50); }
    applyTitle();
    refreshBar();
    const ours = ['cbc-home', 'cbc-app', 'cbc-msgs'].some((c) => root.classList.contains(c));
    if (ours && !timing.view) timing.view = Math.round(performance.now());
    setPhoneViewport(ours || root.classList.contains('cbc-cloak'));
    if (ours) setTimeout(uncloak, 150); // let our view paint first
  }

  // The two-pane layout: computer version, a wide window, and not switched off in Settings.
  const sideWanted = () => settings.sidebar !== false && !isPhoneSite() && window.innerWidth >= 1100;
  // Home on a wide screen: the right-hand pane says what's going on until you pick someone.
  let paneEl = null;
  function renderPane() {
    if (!document.body) return;
    if (!paneEl) { paneEl = el('div', { id: 'cbc-pane' }); document.body.append(paneEl); }
    const online = following.online.length;
    const unread = dms.threads.filter((t) => t.unread).length;
    paneEl.textContent = '';
    paneEl.append(el('div', { class: 'cbc-pane-icon', 'aria-hidden': 'true' }, '💬'),
      el('h2', {}, 'Pick someone to chat with'),
      el('div', {}, 'Rooms and conversations open here. Your list stays on the left.'),
      el('div', { class: 'cbc-pane-stats' },
        el('button', { onclick: () => setTab('following') }, el('b', {}, following.loaded ? String(online) : '…'), 'online now'),
        el('button', { onclick: () => setTab('dms') }, el('b', {}, dms.loaded ? String(unread) : '…'), unread === 1 ? 'unread chat' : 'unread chats')),
      el('div', { class: 'cbc-pane-tip' }, 'Double-click the top bar, or press Esc twice, to hide the screen quickly.'));
  }

  // Turning video and pictures back on always asks first; hiding them is instant.
  function setPrivacy(hide, onCancel) {
    if (hide) { updateSettings({ privacy: true }); return; }
    confirmDialog('Show video?', 'Video, sound and pictures will be visible on your screen. Make sure nobody around can see it.', 'Show video',
      () => { updateSettings({ privacy: false }); renderSettings(); }, onCancel);
  }

  // ▶ on someone: their room opens with the video already showing (asks first, like the Video button).
  function watchWithVideo(name) {
    if (!isUsername(name)) return;
    if (roomName().toLowerCase() === name.toLowerCase()) { if (!videoOn()) toggleRoomVideo(); return; }
    confirmDialog('Show video?', `${showName(name)}'s room opens with the video showing. Make sure nobody around can see it.`, 'Show video', () => {
      setListening('');
      try { sessionStorage.setItem('cbc:watchOnce', name); } catch (e) { /* ignore */ }
      goApp(`/${name}/`);
    });
  }

  // Full screen video: the video fills the whole window (and the screen too, where the browser allows it).
  // One click (or tap) anywhere, or Esc, closes full screen and hides the video too: straight back to chat only.
  const fullEl = () => document.fullscreenElement || document.webkitFullscreenElement || null;
  function fullScreenVideo() {
    if (!root.classList.contains('cbc-watch')) return;
    root.classList.add('cbc-full');
    const req = root.requestFullscreen || root.webkitRequestFullscreen;
    try { if (req) Promise.resolve(req.call(root)).catch(() => { /* the window is still filled */ }); } catch (e) { /* the window is still filled */ }
    setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
  }
  // Hide right now: the video goes off, and the sound with it (Listen too). Nothing comes back by itself.
  function hideRoomVideo() {
    const was = videoOn() || audioOn();
    if (root.classList.contains('cbc-full')) {
      root.classList.remove('cbc-full');
      if (fullEl()) { try { (document.exitFullscreen || document.webkitExitFullscreen).call(document); } catch (e) { /* ignore */ } }
    }
    if (!was) return false;
    if (!settings.privacy) updateSettings({ privacy: true });
    setWatching('');
    setListening('');
    root.classList.remove('cbc-needsound');
    applyMode();
    document.querySelectorAll('video, audio').forEach(silence);
    setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    return true;
  }
  const closeFullScreen = () => { if (root.classList.contains('cbc-full')) hideRoomVideo(); };
  // One click or tap: anywhere while it's full screen, or on the video itself, hides it.
  document.addEventListener('click', (e) => {
    const onVideo = root.classList.contains('cbc-watch') && settings.videoTapHide !== false && e.target.closest
      && e.target.closest(settings.siteVideoControls ? '[data-cbc-video], #mobile-room-root > #basePlayer' : '[data-cbc-video], #mobile-room-root > #basePlayer, #mobileVideoControls');
    if (!root.classList.contains('cbc-full') && !onVideo) return;
    e.preventDefault();
    e.stopPropagation();
    hideRoomVideo();
  }, true);
  for (const ev of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(ev, () => { if (!fullEl() && root.classList.contains('cbc-full')) closeFullScreen(); });

  // From a conversation: confirm, then open their room with the video showing.
  function watchRoom(name) {
    if (!name) return;
    // The room opens with the video off; its Video button shows it (and asks first).
    setListening('');
    goApp(`/${name}/`);
  }

  // Top-bar button in a room: show the video just for this room (asks first), or hide it again.
  // ---------- Listen (audio only) ----------
  function roomVideoEl() {
    const phone = document.getElementById('mobile-room-root');
    const scope = phone || document.querySelector('[data-testid="video-container"]') || document;
    const vids = [...scope.querySelectorAll('video')];
    return vids.find((v) => v.offsetParent !== null || v.currentSrc) || vids[0] || null;
  }
  // fromTap: called from a tap, when the browser allows sound to start.
  function startListening(fromTap) {
    const v = roomVideoEl();
    if (!v) return;
    try {
      v.muted = false; v.volume = 1;
      const p = v.play();
      if (p && p.catch) p.then(() => root.classList.remove('cbc-needsound')).catch(() => { if (audioOn() || videoOn()) root.classList.add('cbc-needsound'); });
      if (fromTap) root.classList.remove('cbc-needsound');
    } catch (e) { root.classList.add('cbc-needsound'); }
    // Lock screen / notification shows only "Chat", not the site.
    try { if ('mediaSession' in navigator && typeof MediaMetadata !== 'undefined') navigator.mediaSession.metadata = new MediaMetadata({ title: 'Chat', artist: showName(roomName()) }); } catch (e) { /* ignore */ }
  }
  function toggleListen() {
    const room = roomName();
    if (!room) return;
    if (audioOn() && !videoOn()) {
      setListening('');
      root.classList.remove('cbc-needsound');
      applyMode();
      toast('Sound off.');
      return;
    }
    if (videoOn()) { setWatching(''); if (!settings.privacy) updateSettings({ privacy: true }); }
    setListening(room);
    applyMode();
    startListening(true);
    makeSurePlaying('listen');
    toast('Listening: sound on, video hidden. Tap 🎧 to stop.');
  }

  function toggleRoomVideo() {
    const room = roomName();
    vlog(`Video button: room=${room ? 'yes' : 'none'} videoOn=${videoOn()} privacySetting=${settings.privacy}`);
    if (videoOn()) {
      if (!settings.privacy) updateSettings({ privacy: true });
      setWatching('');
      root.classList.remove('cbc-needsound');
      applyMode();
      return;
    }
    confirmDialog('Show video?', 'Video, sound and pictures will be visible in this room until you leave it. Make sure nobody around can see it.', 'Show video',
      () => { vlog('Show video confirmed'); setListening(''); setWatching(room); applyMode(); makeSurePlaying('watch'); });
  }

  // While video is hidden the room's player is paused, and the site then treats it as stopped:
  // starting it again from here doesn't always work. So if it's still not playing shortly after
  // you chose Video or Listen, the room reloads once with that already on, and the site starts its
  // own player as usual. (Only once: if that doesn't help either, the player's own play button is left to you.)
  function makeSurePlaying(kind) {
    const room = roomName();
    setTimeout(() => {
      if (roomName() !== room || !(kind === 'watch' ? videoOn() : audioOn())) return;
      const v = roomVideoEl();
      vlog(`after 1.5s (${kind}): ${v ? `paused=${v.paused} muted=${v.muted} ready=${v.readyState} net=${v.networkState} src=${!!(v.currentSrc || v.src)} size=${v.videoWidth}x${v.videoHeight}` : 'no video element'}`);
      if (!v || !v.paused) return;
      if (triedReload === room) { toast(kind === 'watch' ? 'If the video doesn\'t start, tap it.' : 'If there\'s no sound, tap 🔊.'); return; }
      try {
        sessionStorage.setItem('cbc:triedReload', room);
        if (kind === 'watch') sessionStorage.setItem('cbc:watchOnce', room); else sessionStorage.setItem('cbc:listen', room);
      } catch (e) { return; }
      vlog('reloading once with ' + kind + ' on');
      root.classList.add('cbc-cloak');
      location.reload();
    }, 1500);
  }

  // Pins the room's video box on top of the chat while video is on.
  function placeVideo() {
    const watch = root.classList.contains('cbc-app') && videoOn();
    const started = watch && !root.classList.contains('cbc-watch');
    root.classList.toggle('cbc-watch', watch);
    if (!watch) return;
    const phoneRoom = document.getElementById('mobile-room-root');
    let box = phoneRoom ? phoneRoom.querySelector('[data-testid="video-container"]') || phoneRoom : document.querySelector('[data-cbc-video]');
    if (!box) {
      const videos = [...document.querySelectorAll('video')];
      const v = videos.find((x) => x.offsetParent !== null) || videos[0];
      box = document.querySelector('[data-testid="video-container"]') || (v && (v.closest('.video-js') || v.parentElement)) || document.getElementById('player');
      if (box && !phoneRoom) box.setAttribute('data-cbc-video', '');
    }
    // Start the room's own video once (sound on if the browser allows); after that, leave the
    // player alone so muting or volume you set in it sticks.
    const v = box && (box.matches('video') ? box : box.querySelector('video'));
    vlog(`placeVideo: started=${started} box=${box ? box.tagName + (box.id ? '#' + box.id : '') : 'none'} video=${!!v}${watching ? ' (opened to watch)' : ''}`);
    if (started) toast(settings.videoTapHide === false ? (matchMedia('(hover:hover)').matches ? 'Press Esc to hide the video instantly. Esc twice: clock screen.' : 'Tap Hide at the top to hide the video.')
      : matchMedia('(hover:hover)').matches ? 'Click the video or press Esc to hide it instantly. Esc twice: clock screen.' : 'Tap the video to hide it instantly.');
    if (started && v) {
      // Browsers only allow sound after a tap: if it's refused, play without sound and offer "Tap for sound".
      try {
        v.muted = false; v.volume = 1;
        v.play().then(() => { vlog('play with sound: ok'); root.classList.remove('cbc-needsound'); })
          .catch((err) => { vlog('play with sound refused: ' + (err && err.name)); v.muted = true; v.play().then(() => vlog('play muted: ok'), (e2) => vlog('play muted refused: ' + (e2 && e2.name))); root.classList.add('cbc-needsound'); });
      } catch (e) { vlog('play threw: ' + e.name); }
    }
  }

  // Auto theme: Light when the phone is in light mode, Midnight when it's in dark mode.
  function effectiveTheme() {
    const t = settings.theme || 'midnight';
    if (t !== 'auto') return t;
    return window.matchMedia && matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'midnight';
  }

  // Saving a setting: this tab's copy changes at once; the saved copy is read again first and only
  // the switches changed here are written on top, so an older tab can't undo what another tab changed.
  let settingsPatch = {};
  let settingsSave = Promise.resolve();
  function patchSettings(patch) {
    settings = { ...settings, ...patch };
    settingsPatch = { ...settingsPatch, ...patch };
    settingsSave = settingsSave.then(async () => {
      const mine = settingsPatch;
      if (!Object.keys(mine).length) return;
      settingsPatch = {};
      const saved = await store.get('settings', {});
      settings = { ...DEFAULTS, ...(saved && typeof saved === 'object' ? saved : {}), ...mine, ...settingsPatch };
      await store.set('settings', settings);
    }).catch(() => { /* keep going */ });
    return settingsSave;
  }
  async function updateSettings(patch) {
    await patchSettings(patch);
    applyMode();
    renderFollowing();
  }

  // ---------- Following screen ----------
  const following = { online: [], offline: [], loaded: false, loading: false, error: '', at: 0, note: '', debug: {} };
  let homeEl = null;
  let homeQuery = '';

  const SITE_STATUS = { public: 'Live', private: 'In a private show', group: 'In a group show', away: 'Away', hidden: 'Hidden show', password: 'Password protected' };
  const PLAIN_STATUS = { public: 'Active', private: 'Busy', group: 'Busy', away: 'Away', hidden: 'Busy', password: 'Busy' };
  const STATUS = new Proxy({}, { get: (o, k) => (pmOn('Words') ? PLAIN_STATUS : SITE_STATUS)[k] });
  const viewersText = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1) + 'k' : String(n)) + (pmOn('Words') ? ' in chat' : ' watching');

  // Returns only rooms the site marks as followed. If the site ignored the "followed" filter
  // (for example because the request went out without your login), `unfiltered` is true.
  async function fetchRooms(params, viaGM) {
    const url = (offset) => `/api/ts/roomlist/room-list/?${params}&limit=90&offset=${offset}`;
    // The first page says how many there are; the rest are fetched all at once.
    const first = await getJSON(url(0), { viaGM });
    const total = first.total_count || 0;
    const isUnfiltered = (page) => (page || []).some((r) => r.is_following === false);
    const offsets = [];
    for (let o = 90; o < Math.min(total, 1800); o += 90) offsets.push(o);
    // If the site ignored the "followed" filter, don't crawl its whole room list: 5 pages max.
    const todo = isUnfiltered(first.rooms) ? offsets.slice(0, 4) : offsets;
    // At most 5 requests at a time. If any page fails, the whole load fails and the previous
    // list stays (otherwise people on the missing page would look offline, then "newly online").
    const rest = new Array(todo.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(5, todo.length) }, async () => {
      while (next < todo.length) { const i = next++; rest[i] = await getJSON(url(todo[i]), { viaGM }); }
    }));
    const pages = [first, ...rest].map((d) => d.rooms || []);
    const unfiltered = pages.some(isUnfiltered);
    const rooms = pages.flat().filter((r) => r.is_following !== false);
    const seenNames = new Set();
    const list = rooms.map((r) => ({
      name: String(r.username || r.room || ''),
      status: String(r.current_show || r.label || '').toLowerCase(),
      viewers: Number(r.num_users ?? r.viewers ?? 0) || 0,
    })).filter((r) => isUsername(r.name) && !seenNames.has(r.name.toLowerCase()) && seenNames.add(r.name.toLowerCase()));
    return { list, unfiltered, total };
  }

  function setBusy() {
    const btn = document.getElementById('cbc-refresh');
    if (btn) btn.classList.toggle('cbc-spin', following.loading || dms.loading);
  }

  async function loadFollowing(force) {
    if (following.loading || (!force && following.loaded && Date.now() - following.at < 60000)) return;
    following.loading = true;
    setBusy();
    if (!following.loaded) renderFollowing();
    try {
      // The offline list is long and hardly changes, so it's only fetched every 10 minutes (or when you
      // tap ⟳). In between, whoever just went offline is moved over from the online list.
      const wantOffline = force || !following.offAt || Date.now() - following.offAt > 600000;
      const both = (viaGM) => Promise.all([fetchRooms('follow=true', viaGM), wantOffline ? fetchRooms('follow=true&offline=true', viaGM) : null]);
      const session = checkSession(); // runs alongside the lists instead of before them
      // Always the page's own request first. The manager's requests run outside the page, and their
      // answers can change the site's cookies, so they're only for when the page's answer looks logged out.
      let via = 'page';
      let [on, off] = await both(false);
      if (on.unfiltered || (off && off.unfiltered)) {
        try { [on, off] = await both(true); via = 'manager'; } catch (e) { /* keep the filtered first answer */ }
      }
      await session;
      if (account.auth === false) throw new Error('login');
      const onlineNames = new Set(on.list.map((r) => r.name.toLowerCase()));
      checkOnlineAlerts(on.list.map((r) => r.name));
      const unfiltered = on.unfiltered || !!(off && off.unfiltered);
      const offNames = new Set();
      const offline = (off ? off.list : [...following.offline, ...following.online.map((r) => ({ name: r.name, status: 'offline', viewers: 0 }))])
        .filter((r) => !onlineNames.has(r.name.toLowerCase()) && !offNames.has(r.name.toLowerCase()) && offNames.add(r.name.toLowerCase()));
      following.online = on.list;
      following.offline = offline;
      if (off) { following.offAt = Date.now(); following.offNote = unfiltered; }
      following.note = unfiltered || following.offNote
        ? "The site didn't filter this list to people you follow, so only rooms it marks as followed are shown. Tell me if anyone's missing." : '';
      following.debug = { via, onlineTotal: on.total, offlineTotal: off ? off.total : 'not refreshed this time', online: following.online.length, offline: following.offline.length, unfiltered };
      following.error = '';
      following.loaded = true;
      following.at = Date.now();
      store.set('cache:following', { user: account.name, online: following.online, offline: following.offline, note: following.note, at: following.at });
    } catch (e) {
      const loggedOut = e.message === 'login' || e.status === 401 || e.status === 403;
      following.error = loggedOut ? 'login' : "Couldn't load your list. Check your connection and tap ⟳.";
      if (loggedOut) following.loaded = false;
      following.debug = { error: String(e.message || e) };
    }
    following.loading = false;
    setBusy();
    renderFollowing();
  }

  function personRow(r, online) {
    const nick = nicks[r.name.toLowerCase()];
    const sub = [nick ? maskName(r.name) : null, online ? (STATUS[r.status] || 'Online') + (r.status === 'public' && r.viewers ? ' · ' + viewersText(r.viewers) : '') : null]
      .filter(Boolean).join(' · ');
    const current = (currentPerson() || '').toLowerCase() === r.name.toLowerCase();
    return el('div', { class: current ? 'cbc-current' : '', style: 'display:flex; align-items:center' },
      el('button', { class: 'cbc-person' + (online ? '' : ' cbc-off'), title: showName(r.name) + (online ? '' : ' (offline)'), onclick: () => personChoices(r.name, online) },
        avatar(r.name, true),
        el('span', { class: 'cbc-info' }, el('div', { class: 'cbc-name' }, showName(r.name)), sub ? el('div', { class: 'cbc-sub' }, sub) : null)),
      online ? el('button', { class: 'cbc-watchnow', title: 'Watch with video', onclick: () => watchWithVideo(r.name) }, '▶') : null,
      el('button', { class: 'cbc-more', title: 'More', onclick: () => moreMenu(r.name) }, '⋯'));
  }

  function renderAccountLine() {
    if (!homeEl) return;
    const line = homeEl.querySelector('.cbc-acct');
    line.textContent = '';
    if (account.auth) {
      line.append(avatar(account.name || '?'), el('span', { class: 'cbc-grow' }, account.name ? [el('span', { class: 'cbc-acct-dot', style: `background:${accountColor(account.name)}` }), 'Logged in as ', el('b', {}, showName(account.name))] : 'Logged in'),
        el('button', { class: 'cbc-btn', onclick: accountMenu }, 'Switch'),
        el('button', { class: 'cbc-btn', onclick: logout }, 'Log out'));
      line.firstChild.style.cssText += 'width:28px;height:28px;font-size:13px';
    } else if (account.auth === false) {
      line.append(el('span', { class: 'cbc-grow' }, 'Not logged in'), el('button', { class: 'cbc-btn cbc-acc', onclick: login }, 'Log in'));
    }
  }

  // ---------- account switcher ----------
  // Remembers which accounts you use (names and a colour only; never passwords). Switching logs you
  // out and opens Chaturbate's login page with the other username filled in.
  const ACCOUNT_COLORS = ['#7c5cff', '#14a8c9', '#f5c542', '#2ecc71', '#ff6b6b', '#ff8fd2'];
  let accounts = []; // [{ name, color }]
  const accountColor = (n) => (accounts.find((a) => a.name.toLowerCase() === String(n).toLowerCase()) || {}).color || 'var(--cbc-dim)';
  async function rememberAccount(n) {
    if (!n || accounts.some((a) => a.name.toLowerCase() === n.toLowerCase())) return;
    accounts.push({ name: n, color: ACCOUNT_COLORS[accounts.length % ACCOUNT_COLORS.length] });
    await store.set('accounts', accounts);
  }
  function switchAccount(to) {
    try { sessionStorage.setItem('cbc:switchTo', to || ''); } catch (e) { /* ignore */ }
    if (!account.auth) { go('/auth/login/?next=/followed-cams/'); return; }
    forgetLists();
    const token = getCookie('csrftoken');
    if (!token) { go('/auth/logout/'); return; }
    const form = el('form', { method: 'post', action: '/auth/logout/', style: 'display:none' }, el('input', { type: 'hidden', name: 'csrfmiddlewaretoken', value: token }));
    document.body.append(form); form.submit();
  }
  function accountMenu() {
    const close = () => wrap.remove();
    const current = (account.name || '').toLowerCase();
    const rows = accounts.map((a) => {
      const isCur = a.name.toLowerCase() === current;
      return el('button', { class: 'cbc-btn', onclick: () => { if (isCur) { close(); return; } close();
        confirmDialog(`Switch to ${showName(a.name)}?`, "You'll be logged out of this account and taken to the login page with that username filled in. Just enter the password.", 'Switch', () => switchAccount(a.name)); } },
        el('span', { class: 'cbc-acct-dot', style: `background:${a.color}` }), showName(a.name), el('small', {}, isCur ? 'Using now ✓' : 'Tap to switch'));
    });
    const wrap = el('div', { id: 'cbc-dialog-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
      el('div', { id: 'cbc-dialog' }, el('h3', {}, 'Accounts'),
        el('div', { class: 'cbc-choices' }, rows,
          el('button', { class: 'cbc-btn', onclick: () => { close(); confirmDialog('Add another account?', "You'll be logged out and taken to the login page.", 'Continue', () => switchAccount('')); } }, '＋ Add another account', el('small', {}, 'Log in with a different account')),
          el('button', { class: 'cbc-btn', 'data-cbc-cancel': '', onclick: close }, 'Cancel'))));
    openDialog(wrap);
  }
  // ---------- discreet login page ----------
  // The site's real login form (so passwords, "keep me logged in", password managers and the robot
  // check all work as normal) moved into our own plain card. Nothing of the site's page is shown.
  const isLoginPath = () => settings.discreetLogin !== false && /^\/auth\/login\/?$/.test(location.pathname);
  let loginTries = 0;
  function setupLogin() {
    if (document.getElementById('cbc-login') || !document.body) return;
    const form = document.querySelector('form[action*="/auth/login"]');
    const user = form && form.querySelector('#id_username, input[name="username"]');
    if (!form || !user) {
      // The form can appear a little after the page; give up after ~8s and show the site's page.
      if (++loginTries < 32) setTimeout(() => { if (isLoginPath()) setupLogin(); }, 250);
      else { root.classList.remove('cbc-login'); uncloak(); }
      return;
    }
    // Plain wording, no site name
    form.querySelectorAll('label').forEach((l) => {
      const f = l.htmlFor;
      if (f === 'id_username') l.textContent = 'Username';
      else if (f === 'id_password') l.textContent = 'Password';
      else if (f === 'id_rememberme') l.textContent = 'Keep me signed in';
    });
    const remember = form.querySelector('#id_rememberme');
    if (remember) {
      const row = remember.closest('tr, .field-wrapper');
      if (row) row.classList.add('cbc-lremember');
      // Unticked, the login ends when the browser closes (phones close it all the time). On unless you turn it off.
      remember.checked = settings.keepSignedIn !== false;
      remember.addEventListener('change', () => updateSettings({ keepSignedIn: remember.checked }));
      form.addEventListener('submit', () => loginLog(`sign in sent, keep signed in: ${remember.checked ? 'yes' : 'no'}`));
    }
    const submit = form.querySelector('[type="submit"], button.login-button, [data-testid="login-button"]');
    if (submit) { if (submit.tagName === 'INPUT') submit.value = 'Sign in'; else submit.textContent = 'Sign in'; }
    const pass = form.querySelector('#id_password, input[type="password"]');
    if (pass) pass.setAttribute('autocomplete', 'current-password');
    // Errors the page shows outside the form (rare) are copied into the card.
    const outsideErrors = [...document.querySelectorAll('.errorlist li, .error_msg, .errornote')]
      .filter((e) => !form.contains(e)).map((e) => e.textContent.trim()).filter(Boolean);
    const reset = document.querySelector('a[href*="password_reset"]');
    const pickAccount = (name) => {
      user.value = name;
      user.dispatchEvent(new Event('input', { bubbles: true }));
      user.dispatchEvent(new Event('change', { bubbles: true }));
      (pass || user).focus();
    };
    const card = el('div', { id: 'cbc-login' },
      el('div', { class: 'cbc-lcard' },
        el('div', { class: 'cbc-llogo', 'aria-hidden': 'true' }, '💬'),
        el('h1', {}, 'Sign in'),
        el('p', { class: 'cbc-lsub' }, 'to continue to Chat'),
        accounts.length ? el('div', { class: 'cbc-laccts' }, accounts.map((a) =>
          el('button', { type: 'button', onclick: () => pickAccount(a.name) }, el('span', { class: 'cbc-acct-dot', style: `background:${a.color}` }), showName(a.name)))) : null,
        [...new Set(outsideErrors)].slice(0, 3).map((t) => el('div', { class: 'cbc-lerr' }, t)),
        form,
        el('div', { class: 'cbc-llinks' }, el('a', { href: reset ? reset.href : '/auth/password_reset/' }, 'Forgot password?')),
        el('p', { class: 'cbc-lnote' }, 'Your password goes straight to the site. This app never saves it.')));
    document.body.append(card);
    root.classList.add('cbc-login');
    uncloak();
  }

  // ---------- plain pages: password reset, signed out, page not found ----------
  const isPlainPath = () => settings.discreetLogin !== false && /^\/(auth\/(?!login)|roomlogin\/)/.test(location.pathname);
  // A room that asks for a password: /roomlogin/<name>/. Its password form goes into the same plain card.
  const roomLoginName = () => { const m = /^\/roomlogin\/([a-z0-9_]+)\/?$/i.exec(location.pathname); return m ? m[1] : ''; };
  let roomLoginTries = 0;
  let siteTitle = '';
  function isErrorPage() {
    if (!/^(\(\d+\) )?(Chat|Messages)( · .*)?$/.test(document.title)) siteTitle = document.title;
    if (settings.discreetLogin === false || !document.body || document.readyState === 'loading') return false;
    if (['cbc-home', 'cbc-app', 'cbc-msgs'].some((c) => root.classList.contains(c))) return false;
    // The site's "not found" page keeps a normal title; its heading says HTTP 404.
    const heading = document.querySelector('#base_content_block > h1, .content > h1, main h1');
    return /\b(404|500|page not found|not found|server error)\b/i.test(siteTitle) || !!(heading && /\bHTTP (404|500)\b|page not found/i.test(heading.textContent));
  }
  function setupPlainPage() {
    if (document.getElementById('cbc-login') || !document.body) return;
    const p = location.pathname;
    const error = !isPlainPath();
    const roomPw = error ? '' : roomLoginName();
    const clean = (t) => String(t || '').replace(/chaturbate(\.com)?/gi, 'the site').replace(/\s+/g, ' ').trim();
    const form = error ? null : [...document.querySelectorAll('form')].find((f) => !/set_language|search/.test(f.getAttribute('action') || '')
      && !f.closest('header, #header, [id*="header" i], [class*="Header"]') && f.querySelector('input:not([type="hidden"]), button, [type="submit"]'));
    if (roomPw && !(form && form.querySelector('input[type="password"], input[name="password"]'))) {
      // The password form can appear a little after the page; give up after ~8s and show the site's page rather than a card you can't use.
      if (++roomLoginTries < 32) setTimeout(() => { if (roomLoginName()) setupPlainPage(); }, 250);
      else { root.classList.remove('cbc-login'); uncloak(); }
      return;
    }
    const scope = (form && form.closest('.content_body, .content, main, #main')) || document.querySelector('.content_body, main, #main, .content');
    const heading = scope && scope.querySelector('h1, h2');
    const fallback = error ? (/500|server error/i.test(siteTitle) ? 'Something went wrong' : 'Page not found')
      : /logout/.test(p) ? 'Signed out' : /done|complete/.test(p) ? 'Check your email' : /password_change/.test(p) ? 'Change password' : /reset/.test(p) ? 'Reset password' : 'Chat';
    let title = clean(heading && heading.textContent);
    if (error || !title || /the site/i.test(title) || title.length > 60) title = fallback;
    if (roomPw) title = 'Room password';
    const paras = roomPw ? [`${showName(roomPw)}’s room needs a password.`] : error ? ["This page isn't available. The link may be wrong, or the room no longer exists."]
      : scope ? [...scope.querySelectorAll('p')].filter((x) => !(form && form.contains(x)) && !x.closest('header, footer, nav'))
        .map((x) => clean(x.textContent)).filter((t) => t && t.length < 300).slice(0, 3) : [];
    if (form) {
      form.querySelectorAll('label').forEach((l) => { if (!l.querySelector('input, select, textarea')) l.textContent = clean(l.textContent).replace(/:\s*$/, ''); });
      form.querySelectorAll('[type="submit"], button').forEach((b) => { if (b.tagName === 'INPUT') b.value = clean(b.value); else if (!b.children.length) b.textContent = clean(b.textContent); });
    }
    const signedOut = /logout/.test(p) && !form;
    let roomErrors = [];
    if (roomPw) {
      const pw = form.querySelector('input[type="password"], input[name="password"]');
      pw.setAttribute('autocomplete', 'off'); // a room's password, not your account's: nothing to save
      form.querySelectorAll('label').forEach((l) => { if (!l.querySelector('input, select, textarea')) l.textContent = 'Password'; });
      const go2 = form.querySelector('[type="submit"], button');
      if (go2) { if (go2.tagName === 'INPUT') go2.value = 'Enter room'; else go2.textContent = 'Enter room'; }
      // A "wrong password" message the page shows outside the form is copied into the card.
      roomErrors = [...new Set([...document.querySelectorAll('.errorlist li, .error_msg, .errornote')].filter((e) => !form.contains(e)).map((e) => clean(e.textContent)).filter(Boolean))].slice(0, 3);
      setTimeout(() => { try { pw.focus(); } catch (e) { /* ignore */ } }, 50);
    }
    const card = el('div', { id: 'cbc-login' },
      el('div', { class: 'cbc-lcard' },
        el('div', { class: 'cbc-llogo', 'aria-hidden': 'true' }, error ? '🧭' : '💬'),
        el('h1', {}, title),
        paras.map((t) => el('p', { class: 'cbc-lsub' }, t)),
        roomErrors.map((t) => el('div', { class: 'cbc-lerr' }, t)),
        form,
        signedOut ? el('a', { class: 'cbc-lbtn', href: '/auth/login/' }, 'Sign in') : null,
        el('div', { class: 'cbc-llinks' }, el('a', { href: '/followed-cams/' }, 'Back to Chat'))));
    document.body.append(card);
    root.classList.add('cbc-login');
    uncloak();
  }

  // ---------- My Collection (purchased photos, videos and recorded shows) ----------
  // A plain list in our design: who, what kind, how long and when. No pictures, and titles only
  // when you tap "Show titles". Opening one asks first, then shows that item with pictures on.
  const isCollectionPath = () => settings.discreetLogin !== false && /^\/my_collection\/(photo_videos|private_shows)\/?$/.test(location.pathname) && !/[?&]cbc=site/.test(location.search);
  let collTitles = false;
  let collTries = 0;
  function readCollection() {
    const table = document.getElementById('my_collection_list');
    if (!table) return null;
    const isDate = (t) => /\b(19|20)\d\d\b/.test(t) && /\d:\d\d/.test(t);
    return [...table.querySelectorAll('tr.row[id^="purchase_"]')].filter((r) => r.style.display !== 'none').map((r) => {
      const nameEl = r.querySelector('a.username, .username a, [data-testid="username"]');
      const links = [...r.querySelectorAll('a[href]')].filter((a) => !/javascript:/.test(a.getAttribute('href')) && a !== nameEl);
      const titleEl = r.querySelector('[data-testid="title"], .preview_link_container a, .title_cell a.user_upload_preview') || links.find((a) => !a.querySelector('img') && a.textContent.trim());
      const href = (titleEl || links[0] || {}).href || '';
      const bits = [...r.querySelectorAll('.date_cell, .points, [data-testid="length"], [data-testid="purchase-date"]')].map((e) => e.textContent.trim()).filter(Boolean);
      const date = bits.find(isDate) || '';
      const size = bits.find((t) => !isDate(t)) || '';
      const video = /minute|second|hour|video/i.test(size) || !!r.querySelector('img[src*="video"]') || /private_shows/.test(location.pathname);
      return { name: nameEl ? nameEl.textContent.trim() : '', title: titleEl ? titleEl.textContent.trim() : '', href, date: date.replace(/\s+\d{1,2}:\d\d\s*[AP]M$/i, ''), size, video };
    }).filter((x) => x.href);
  }
  function setupCollection(force) {
    const old = document.getElementById('cbc-coll');
    if ((old && !force) || !document.body) return;
    const items = readCollection();
    if (!items) {
      if (++collTries < 32) setTimeout(() => { if (isCollectionPath()) setupCollection(); }, 250);
      else { root.classList.remove('cbc-coll'); uncloak(); }
      return;
    }
    const shows = /private_shows/.test(location.pathname);
    const q = new URLSearchParams(location.search).get('search_term') || '';
    const open = (it) => confirmDialog(it.video ? 'Play this video?' : 'Open these photos?', 'Pictures and video will be visible on your screen. Make sure nobody around can see it.', 'Open', () => {
      const u = new URL(it.href, location.href);
      if (u.origin !== location.origin) return;
      try { sessionStorage.setItem('cbc:showMedia', u.pathname); } catch (e) { /* ignore */ }
      go(u.pathname + u.search);
    });
    const search = el('input', { type: 'search', name: 'search_term', value: q, placeholder: 'Search by name or title', autocomplete: 'off' });
    const page = el('div', { id: 'cbc-coll' }, el('div', { class: 'cbc-cwrap' },
      el('div', { class: 'cbc-chead' },
        el('button', { onclick: () => go('/followed-cams/') }, '‹ Chat'),
        el('h1', {}, 'Collection'),
        el('button', { onclick: () => { collTitles = !collTitles; setupCollection(true); } }, collTitles ? 'Hide titles' : 'Show titles')),
      el('div', { class: 'cbc-ctabs' },
        el('a', { href: '/my_collection/photo_videos/', class: shows ? '' : 'cbc-on' }, 'Photos & videos'),
        el('a', { href: '/my_collection/private_shows/', class: shows ? 'cbc-on' : '' }, 'Recorded shows')),
      el('form', { method: 'get', action: location.pathname }, search, el('button', { type: 'submit', class: 'cbc-btn' }, 'Search')),
      items.length ? items.map((it) => el('button', { class: 'cbc-crow', onclick: () => open(it) },
        el('span', { class: 'cbc-cicon', 'aria-hidden': 'true' }, it.video ? '🎬' : '🖼'),
        el('span', { style: 'flex:1; min-width:0' },
          el('div', { class: 'cbc-cname' }, it.name ? showName(it.name) : (it.video ? 'Video' : 'Photos')),
          el('div', { class: 'cbc-csub' }, [it.video ? 'Video' : 'Photos', it.size, it.date].filter(Boolean).join(' · ')),
          collTitles && it.title ? el('div', { class: 'cbc-ctitle' }, it.title) : null)))
        : el('div', { class: 'cbc-cnote' }, q ? 'Nothing matches that search.' : 'Nothing here yet.'),
      el('div', { class: 'cbc-cnote' }, 'To remove items, ', el('a', { href: location.pathname + '?cbc=site' }, 'open the normal page'), ' (pictures stay hidden).')));
    if (old) old.replaceWith(page); else document.body.append(page);
    root.classList.add('cbc-coll');
    uncloak();
  }

  // ---------- the site's 18+ question ----------
  // Asked in our own plain dialog; your tap answers the site's real question.
  let gateAsked = false;
  function checkAgeGate() {
    if (gateAsked || !document.body) return;
    const gate = document.querySelector('#entrance_terms_overlay, #entrance_terms, [data-testid*="entrance" i], [class*="EntranceTerms"], [id*="entrance_terms"]');
    // Our screens hide the site's page, so also go by what the site set ("visibility: visible").
    if (!gate || !(gate.style.visibility === 'visible' || (gate.getClientRects().length && gate.style.visibility !== 'hidden'))) return;
    const label = (b) => `${b.textContent} ${b.value || ''} ${b.id || ''} ${b.getAttribute('data-testid') || ''}`;
    const agree = [...gate.querySelectorAll('#close_entrance_terms, [data-testid*="agree" i], button, a, input[type="submit"], input[type="button"]')]
      .find((b) => /agree|18|enter|continue|accept|yes/i.test(label(b)) && !/exit|leave|\bno\b|decline|under/i.test(`${b.textContent} ${b.value || ''}`));
    if (!agree) return;
    gateAsked = true;
    gate.classList.add('cbc-gate');
    confirmDialog('Before you continue', 'This site is for adults only. Confirm you are 18 or older.', "I'm 18 or older",
      () => { gate.classList.remove('cbc-gate'); agree.click(); },
      () => { gateAsked = false; }); // asked again next time
  }

  // ---------- discreet tab and home-screen icon ----------
  // A chat bubble instead of the site's logo in the tab, and "Chat" with the same icon when you
  // add it to your home screen. Follows the "Discreet tab title" setting.
  const ICON_COLORS = { midnight: ['#7c5cff', '#b45cff'], ocean: ['#14a8c9', '#3a7bff'], graphite: ['#0a84ff', '#0a84ff'], light: ['#5b5bf0', '#8a5cf6'] };
  const siteIcons = [];
  let iconKey = '';
  function applyIcons() {
    const head = document.head;
    if (!head) return;
    const on = settings.safeTitle !== false;
    if (on) {
      head.querySelectorAll('link[rel~="icon"], link[rel^="apple-touch-icon"], link[rel="manifest"], link[rel="mask-icon"], meta[name="theme-color"], meta[name="apple-mobile-web-app-title"], meta[name="application-name"]')
        .forEach((n) => { if (n.hasAttribute('data-cbc-icon')) return; siteIcons.push(n); n.remove(); });
    }
    const key = on ? effectiveTheme() : '';
    if (key === iconKey) return;
    iconKey = key;
    head.querySelectorAll('[data-cbc-icon]').forEach((n) => n.remove());
    if (!on) { siteIcons.splice(0).forEach((n) => head.append(n)); return; }
    const [a, b] = ICON_COLORS[key] || ICON_COLORS.midnight;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="192" height="192" viewBox="0 0 64 64"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>`
      + '<rect width="64" height="64" rx="15" fill="url(#g)"/><path d="M19 18h26a7 7 0 0 1 7 7v12a7 7 0 0 1-7 7H31l-9 7v-7h-3a7 7 0 0 1-7-7V25a7 7 0 0 1 7-7z" fill="#fff"/></svg>';
    const svgUrl = 'data:image/svg+xml,' + encodeURIComponent(svg);
    const bg = getComputedStyle(root).getPropertyValue('--cbc-bg').trim() || '#0f1020';
    head.append(el('link', { rel: 'icon', type: 'image/svg+xml', href: svgUrl, 'data-cbc-icon': '' }),
      el('meta', { name: 'theme-color', content: bg, 'data-cbc-icon': '' }),
      el('meta', { name: 'apple-mobile-web-app-title', content: 'Chat', 'data-cbc-icon': '' }),
      el('meta', { name: 'application-name', content: 'Chat', 'data-cbc-icon': '' }));
    // Home screens want a picture, not a drawing: make one from the same icon.
    const img = new Image();
    img.onload = () => {
      if (iconKey !== key) return;
      const c = document.createElement('canvas');
      c.width = c.height = 192;
      let png = '';
      try { c.getContext('2d').drawImage(img, 0, 0, 192, 192); png = c.toDataURL('image/png'); } catch (e) { return; }
      const manifest = { name: 'Chat', short_name: 'Chat', start_url: location.origin + '/followed-cams/', scope: location.origin + '/', display: 'standalone',
        background_color: bg, theme_color: bg, icons: [{ src: png, sizes: '192x192', type: 'image/png' }] };
      head.append(el('link', { rel: 'apple-touch-icon', href: png, 'data-cbc-icon': '' }),
        el('link', { rel: 'icon', type: 'image/png', sizes: '192x192', href: png, 'data-cbc-icon': '' }),
        el('link', { rel: 'manifest', href: 'data:application/manifest+json,' + encodeURIComponent(JSON.stringify(manifest)), 'data-cbc-icon': '' }));
    };
    img.src = svgUrl;
  }

  // ---------- hide in the app switcher ----------
  // The moment you leave (home button, recent apps, another tab) the screen goes blank, so the
  // preview of the app shows nothing. It comes back as soon as you return.
  function setAway(on) { root.classList.toggle('cbc-away', !!on && settings.hideOnLeave !== false); }
  function setupAway() {
    document.addEventListener('visibilitychange', () => { if (document.hidden) setAway(true); else setAway(false); });
    window.addEventListener('pagehide', () => setAway(true));
    window.addEventListener('pageshow', () => setAway(false));
    // Phones: blank it as soon as the browser loses focus, before the app switcher takes its picture.
    if (window.matchMedia && matchMedia('(pointer:coarse)').matches) {
      window.addEventListener('blur', () => setTimeout(() => {
        const a = document.activeElement;
        if (!document.hasFocus() && !(a && a.tagName === 'IFRAME')) setAway(true);
      }, 0));
      window.addEventListener('focus', () => setAway(false));
    }
  }

  // After a switch: on the logged-out page go to login; on the login page fill in the username.
  function continueSwitch() {
    let to = null;
    try { to = sessionStorage.getItem('cbc:switchTo'); } catch (e) { return; }
    if (to === null) return;
    if (/^\/auth\/login/.test(location.pathname)) {
      try { sessionStorage.removeItem('cbc:switchTo'); } catch (e) { /* ignore */ }
      const tryFill = (n = 0) => {
        const user = document.querySelector('input[name="username"], #id_username, input[autocomplete="username"]');
        if (!user) { if (n < 20) setTimeout(() => tryFill(n + 1), 250); return; }
        if (to) { user.value = to; user.dispatchEvent(new Event('input', { bubbles: true })); user.dispatchEvent(new Event('change', { bubbles: true })); }
        const pass = document.querySelector('input[type="password"]');
        (to && pass ? pass : user).focus();
      };
      tryFill();
    } else if (account.auth === false) {
      go('/auth/login/?next=/followed-cams/');
    }
  }

  // ---------- DMs ----------
  const dms = { threads: [], loaded: false, loading: false, error: '', at: 0 };

  async function loadDms(force) {
    if (dms.loading || (!force && dms.loaded && Date.now() - dms.at < 30000)) return;
    dms.loading = true;
    setBusy();
    if (!dms.loaded) renderHome();
    try {
      // Everything (up to 300 chats) the first time, when you tap ⟳, and every 10 minutes. In between,
      // only the newest 50 are fetched, since anything that changed is at the top; the rest are kept.
      const full = force || !dms.loaded || !dms.fullAt || Date.now() - dms.fullAt > 600000;
      const threads = [];
      for (let offset = 0; offset < 300; offset += 50) {
        const data = await getJSON(`/api/messaging/threads/?offset=${offset}&limit=50`);
        const page = data.threads || [];
        threads.push(...page);
        if (page.length < 50 || !full) break;
      }
      const me = (account.name || '').toLowerCase();
      const seenNames = new Set();
      const kept = full ? [] : dms.threads;
      if (full) dms.fullAt = Date.now();
      dms.threads = threads.map((t) => {
        const other = t.other_user || {};
        return {
          name: String(other.username || other.user || ''),
          text: String(t.m ?? ''),
          unread: Number(t.num_unread) || 0,
          time: (Number(t.created_at) || 0) * 1000,
          fromMe: !!me && String(t.from_user || '').toLowerCase() === me,
          media: !!t.has_media,
          tip: t.tip_amount,
        };
      }).concat(kept).filter((t) => isUsername(t.name) && !seenNames.has(t.name.toLowerCase()) && seenNames.add(t.name.toLowerCase()))
        .sort((a, b) => b.time - a.time);
      dms.error = '';
      dms.loaded = true;
      dms.at = Date.now();
      store.set('cache:dms', { user: account.name, threads: dms.threads, at: dms.at });
    } catch (e) {
      dms.error = e.status === 401 || e.status === 403 ? 'login' : "Couldn't load your messages. Check your connection and tap ⟳.";
      if (dms.error === 'login') dms.loaded = false;
    }
    dms.loading = false;
    applyTitle();
    setBusy();
    renderHome();
  }

  function timeLabel(ms) {
    if (!ms) return '';
    const d = new Date(ms);
    const now = new Date();
    const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (ms >= startOfDay) return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    if (ms >= startOfDay - 86400000) return 'Yesterday';
    if (ms >= startOfDay - 6 * 86400000) return d.toLocaleDateString([], { weekday: 'short' });
    return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
  }

  function dmRow(t) {
    const nick = nicks[t.name.toLowerCase()];
    const draft = (dm.drafts[t.name.toLowerCase()] || '').trim();
    const preview = settings.hidePreviews ? (t.unread ? 'New message' : 'Message') : t.tip ? `Tip · ${t.tip} tokens${t.text ? ' · ' + t.text : ''}` : t.media && !t.text ? 'Photo or video' : maskWords(gifPreview(plainText(t.text)));
    const current = (currentPerson() || '').toLowerCase() === t.name.toLowerCase();
    return el('div', { class: (t.unread ? 'cbc-unread' : '') + (current ? ' cbc-current' : ''), style: 'display:flex; align-items:center' },
      el('button', { class: 'cbc-person', title: showName(t.name) + (t.unread ? ` · ${t.unread} new` : ''), onclick: () => goApp(dmUrl(t.name)) },
        avatar(t.name, following.online.some((r) => r.name.toLowerCase() === t.name.toLowerCase())),
        el('span', { class: 'cbc-info' },
          el('div', { style: 'display:flex; align-items:baseline' }, el('div', { class: 'cbc-name', style: 'flex:1' }, showName(t.name) + (dmPref(t.name).muted ? ' 🔇' : '')), el('span', { class: 'cbc-time' }, timeLabel(t.time))),
          el('div', { style: 'display:flex; align-items:center' },
            el('div', { class: 'cbc-sub', style: 'flex:1' }, draft && !t.unread ? [el('span', { class: 'cbc-draft' }, 'Draft'), settings.hidePreviews ? '' : ': ' + draft]
              : (t.fromMe ? 'You: ' : '') + (preview || '…')),
            t.unread ? el('span', { class: 'cbc-badge' }, String(t.unread)) : null))),
      el('button', { class: 'cbc-more', title: 'More', onclick: () => moreMenu(t.name) }, '⋯'));
  }

  function renderDmList(list, match) {
    if (dms.error === 'login') {
      list.append(el('div', { class: 'cbc-empty' }, 'Log in to see your messages.', el('br'), el('button', { class: 'cbc-btn cbc-acc', onclick: login }, 'Log in')));
      return;
    }
    if (dms.error) list.append(el('div', { class: 'cbc-empty' }, dms.error));
    if (!dms.loaded) {
      if (!dms.error) list.append(el('div', { class: 'cbc-empty' }, 'Loading…'));
      return;
    }
    const rows = dms.threads.filter(match);
    if (!dms.threads.length) { list.append(el('div', { class: 'cbc-empty' }, 'No messages yet.')); return; }
    if (!rows.length) { list.append(el('div', { class: 'cbc-empty' }, 'No matches.')); return; }
    const active = rows.filter((t) => !isArchived(t));
    const archived = rows.filter(isArchived);
    const pinned = active.filter((t) => dmPref(t.name).pinnedAt).sort((a, b) => dmPref(b.name).pinnedAt - dmPref(a.name).pinnedAt);
    const rest = active.filter((t) => !dmPref(t.name).pinnedAt);
    const favDms = rest.filter((t) => isFav(t.name));
    if (pinned.length) {
      list.append(el('div', { class: 'cbc-sec' }, el('span', {}, `📌 Pinned · ${pinned.length}`)));
      pinned.forEach((t) => list.append(dmRow(t)));
    }
    if (favDms.length) {
      list.append(el('div', { class: 'cbc-sec' }, el('span', {}, `★ Favourites · ${favDms.length}`)));
      favDms.forEach((t) => list.append(dmRow(t)));
    }
    if (pinned.length || favDms.length) list.append(el('div', { class: 'cbc-sec' }, el('span', {}, 'All messages')));
    rest.filter((t) => !isFav(t.name)).forEach((t) => list.append(dmRow(t)));
    if (archived.length) {
      list.append(el('div', { class: 'cbc-sec', onclick: () => { showArchived = !showArchived; renderHome(); } },
        el('span', {}, `Archived · ${archived.length}`), el('span', {}, showArchived ? 'Hide' : 'Show')));
      if (showArchived) archived.forEach((t) => list.append(dmRow(t)));
    }
  }

  // ---------- home: Following | DMs | Settings ----------
  let homeTab = 'following';
  let tabsEl = null;

  function renderTabs() {
    if (!tabsEl) return;
    tabsEl.textContent = '';
    const unread = dms.threads.reduce((n, t) => n + (t.unread ? 1 : 0), 0);
    for (const [key, label] of [['following', 'Following'], ['dms', 'DMs'], ['settings', 'Settings']]) {
      tabsEl.append(el('button', { class: homeTab === key ? 'cbc-on' : '', onclick: () => setTab(key) },
        label, key === 'dms' && unread ? el('span', { class: 'cbc-badge' }, String(unread)) : null));
    }
  }

  function setTab(key) {
    homeTab = key;
    if (key === 'settings') {
      openSettings('main', undefined, true);
    } else {
      if (settingsEl) closeSettings(true);
      if (settings.homeTab !== key) patchSettings({ homeTab: key });
      if (key === 'dms') loadDms(false); else loadFollowing(false);
      if (homeEl) homeEl.scrollTop = 0;
    }
    renderHome();
    refreshBar();
  }

  function renderFollowingList(list, match) {
    const byName = (a, b) => showName(a.name).localeCompare(showName(b.name), undefined, { sensitivity: 'base' });
    const byViewers = (a, b) => b.viewers - a.viewers || byName(a, b);
    if (following.error === 'login') {
      list.append(el('div', { class: 'cbc-empty' }, 'Log in to see the people you follow.', el('br'),
        el('button', { class: 'cbc-btn cbc-acc', onclick: login }, 'Log in')));
      return;
    }
    if (following.error) list.append(el('div', { class: 'cbc-empty' }, following.error));
    if (!following.loaded) {
      if (!following.error) list.append(el('div', { class: 'cbc-empty' }, 'Loading…'));
      return;
    }
    if (following.note) list.append(el('div', { class: 'cbc-warn' }, following.note));
    const online = following.online.filter(match).sort(settings.followSort === 'viewers' ? byViewers : byName);
    const offline = following.offline.filter(match).sort(byName);
    if (!following.online.length && !following.offline.length) {
      list.append(el('div', { class: 'cbc-empty' }, "You're not following anyone yet."));
      return;
    }
    const favRows = [...online.filter((r) => isFav(r.name)).map((r) => [r, true]), ...offline.filter((r) => isFav(r.name)).map((r) => [r, false])];
    if (favRows.length) {
      list.append(el('div', { class: 'cbc-sec' }, el('span', {}, `★ Favourites · ${favRows.length}`)));
      favRows.forEach(([r, on]) => list.append(personRow(r, on)));
    }
    list.append(el('div', { class: 'cbc-sec' }, el('span', {}, `Online · ${online.length}`)));
    if (!online.length) list.append(el('div', { class: 'cbc-empty', style: 'padding:12px 16px; text-align:left' }, homeQuery.trim() ? 'No matches.' : 'Nobody you follow is online.'));
    online.forEach((r) => list.append(personRow(r, true)));
    list.append(el('div', { class: 'cbc-sec', onclick: () => updateSettings({ showOffline: !settings.showOffline }) },
      el('span', {}, `Offline · ${offline.length}`), el('span', {}, settings.showOffline ? 'Hide' : 'Show')));
    if (settings.showOffline) offline.forEach((r) => list.append(personRow(r, false)));
  }

  function renderHome() {
    renderTabs();
    if (!homeEl) return;
    renderAccountLine();
    const search = homeEl.querySelector('.cbc-search input');
    search.placeholder = homeTab === 'dms' ? 'Search messages' : 'Search people you follow';
    const chips = homeEl.querySelector('.cbc-filters');
    chips.textContent = '';
    const names = Object.keys(groups).sort();
    if (Object.keys(favs).length || names.length) {
      if (homeFilter !== 'all' && homeFilter !== 'fav' && !groups[homeFilter.slice(2)]) homeFilter = 'all';
      for (const [key, label] of [['all', 'All'], ['fav', '★ Favourites'], ...names.map((g) => ['g:' + g, g])]) {
        chips.append(el('button', { class: homeFilter === key ? 'cbc-on' : '', onclick: () => { homeFilter = key; renderHome(); } }, label));
      }
    }
    const list = homeEl.querySelector('.cbc-list');
    list.textContent = '';
    const q = homeQuery.trim().toLowerCase();
    const match = (r) => passesFilter(r.name) && !(homeTab === 'dms' && isBlocked(r.name)) && (!q || r.name.toLowerCase().includes(q) || (nicks[r.name.toLowerCase()] || '').toLowerCase().includes(q)
      || (homeTab === 'dms' && (r.text || '').toLowerCase().includes(q)));
    if (homeTab === 'dms') { renderDmList(list, match); renderDeepSearch(list, q); } else renderFollowingList(list, match);
    if (paneEl && root.classList.contains('cbc-side')) renderPane();
  }
  // ---------- search inside all chats ----------
  // The DMs search box matches names and last messages; this looks through each chat's recent history too.
  const deep = { q: '', running: '', done: 0, total: 0, results: [], cache: new Map() };
  async function searchAllChats(q) {
    if (!q || deep.running === q) return;
    Object.assign(deep, { q, running: q, done: 0, results: [] });
    const threads = dms.threads.filter((t) => !isBlocked(t.name)).slice(0, 60);
    deep.total = threads.length;
    renderHome();
    let next = 0;
    const worker = async () => {
      while (next < threads.length && deep.q === q) {
        const t = threads[next++];
        const key = t.name.toLowerCase();
        let c = deep.cache.get(key);
        if (!c || c.time !== t.time) {
          try {
            const data = await getJSON(`/api/messaging/history/${encodeURIComponent(t.name)}/`);
            c = { time: t.time, msgs: (Array.isArray(data.messages) ? data.messages : []).map((raw) => ({ text: String(raw.m ?? raw.message ?? ''), time: (Number(raw.created_at) || 0) * 1000 })) };
            deep.cache.set(key, c);
          } catch (e) { c = { time: -1, msgs: [] }; }
        }
        if (deep.q !== q) return;
        for (const m of c.msgs) if (m.text.toLowerCase().includes(q)) deep.results.push({ name: t.name, text: plainText(m.text), time: m.time });
        deep.done++;
        if (homeTab === 'dms' && (deep.done % 5 === 0 || deep.done === deep.total)) renderHome();
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);
    if (deep.running === q) { deep.running = ''; renderHome(); }
  }
  function renderDeepSearch(list, q) {
    if (q.length < 2 || !dms.loaded || !dms.threads.length) return;
    list.append(el('div', { class: 'cbc-sec' }, el('span', {}, 'Inside chats')));
    if (deep.q !== q) {
      list.append(el('div', { class: 'cbc-deep-status' }, el('button', { class: 'cbc-btn cbc-acc cbc-deep-go', onclick: () => searchAllChats(q) }, `Search all chats for “${q}”`)));
      return;
    }
    const found = [...deep.results].sort((a, b) => b.time - a.time).slice(0, 60);
    const online = (n) => following.online.some((r) => r.name.toLowerCase() === n.toLowerCase());
    found.forEach((r) => {
      const i = r.text.toLowerCase().indexOf(q);
      const snip = (i > 30 ? '…' + r.text.slice(i - 25) : r.text).slice(0, 120);
      list.append(el('div', { class: 'cbc-deep-hit', style: 'display:flex; align-items:center' },
        el('button', { class: 'cbc-person', onclick: () => { try { sessionStorage.setItem('cbc:chatQuery', q); } catch (e) { /* ignore */ } goApp(dmUrl(r.name)); } },
          avatar(r.name, online(r.name)),
          el('span', { class: 'cbc-info' },
            el('div', { style: 'display:flex; align-items:baseline' }, el('div', { class: 'cbc-name', style: 'flex:1' }, showName(r.name)), el('span', { class: 'cbc-time' }, timeLabel(r.time))),
            el('div', { class: 'cbc-sub' }, snip)))));
    });
    list.append(el('div', { class: 'cbc-deep-status' }, deep.running === q ? `Searching… ${deep.done} of ${deep.total} chats`
      : found.length ? `Found in ${new Set(found.map((r) => r.name)).size} chat${new Set(found.map((r) => r.name)).size === 1 ? '' : 's'} (recent messages of ${deep.total} chats).` : `Not found in the recent messages of ${deep.total} chats.`));
  }

  // Older callers (nicknames, settings) refresh the list through this name.
  const renderFollowing = () => renderHome();

  function showFollowing() {
    if (!document.body) return;
    if (!homeEl) {
      const search = el('input', { type: 'search', autocomplete: 'off', autocapitalize: 'off', spellcheck: false,
        oninput: (e) => { homeQuery = e.target.value; renderHome(); } });
      homeEl = el('div', { id: 'cbc-home' }, el('div', { class: 'cbc-wrap' },
        el('div', { class: 'cbc-ptr' }), el('div', { class: 'cbc-acct' }), el('div', { class: 'cbc-search' }, search, el('div', { class: 'cbc-filters' })), el('div', { class: 'cbc-list' })));
      onPullToRefresh(homeEl, homeEl.querySelector('.cbc-ptr'), () => (homeTab === 'dms' ? loadDms(true) : loadFollowing(true)));
      tabsEl = el('div', { id: 'cbc-tabs' });
      document.body.append(homeEl, tabsEl);
      // Keep lists fresh while they're on screen.
      let tick = 0;
      setInterval(() => {
        if (!['cbc-home', 'cbc-side'].some((c) => root.classList.contains(c)) || document.hidden) return;
        tick++;
        if (homeTab === 'following') loadFollowing(false); // refreshes at most once a minute
        if (homeTab === 'dms' || tick % 2 === 0) loadDms(false); // keeps the unread badge current
      }, 30000);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden || !['cbc-home', 'cbc-side'].some((c) => root.classList.contains(c))) return;
        if (homeTab === 'dms') loadDms(false); else loadFollowing(false);
      });
    }
    homeTab = settings.homeTab === 'dms' ? 'dms' : 'following';
    renderHome();
    // Saved lists show instantly; these only hit the network if the copy is older than a minute.
    loadFollowing(false);
    loadDms(false); // also fills the unread badge on the DMs tab
    loadBlocked().then(() => renderHome()); // keeps blocked people out of DMs
  }

  // Following is for watching: tapping someone offers the ways to open them.
  function personChoices(name, online) {
    const close = () => wrap.remove();
    const choice = (label, sub, cls, fn) => el('button', { class: 'cbc-btn ' + cls, onclick: () => { close(); fn(); } }, label, el('small', {}, sub));
    const wrap = el('div', { id: 'cbc-dialog-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
      el('div', { id: 'cbc-dialog' }, el('h3', {}, showName(name)),
        el('div', { style: 'color:var(--cbc-dim); font-size:14px' }, online ? 'Online now' : 'Offline'),
        el('div', { class: 'cbc-choices' },
          choice('Watch', 'Opens their room with the video off. Tap Video at the top when you want to see it.', 'cbc-acc', () => { setListening(''); goApp(`/${name}/`); }),
          online ? choice('▶ Watch with video', 'Opens their room with the video showing.', '', () => watchWithVideo(name)) : null,
          choice('🎧 Listen', 'Their room with sound only. The video stays hidden.', '', () => { setWatching(''); setListening(name, true); goApp(`/${name}/`); }),
          choice('Message', 'Private conversation, like the DMs tab.', '', () => goApp(dmUrl(name))),
          el('button', { class: 'cbc-btn', 'data-cbc-cancel': '', onclick: close }, 'Cancel'))));
    openDialog(wrap);
  }

  // ---------- our own DM conversation screen ----------
  // Loads the conversation from the site (api/messaging/history/<name>/) and sends through the same
  // endpoint the site uses (api/messaging/publish/). New messages: the site's own (hidden) DM gets live
  // updates, so a change there triggers a refresh; a gentle poll (4 s, slowing to 30 s when quiet) backs
  // it up. If loading fails, the screen steps aside and the site's own DM shows instead.
  const dm = {
    user: '', messages: new Map(), drafts: {}, el: null, box: null, timer: null, delay: 4000, seq: 0, inFlight: 0, loaded: false,
    failed: false, olderDone: false, sig: '', siteWatch: null, reloadAgain: false, query: '', revealed: new Set(), unmasked: new Set(), translate: false, tr: {},
  };

  // Unsent text per chat, kept on the device so it survives closing the app.
  // now: save straight away (used when a message is sent, so a sent message can never come back as a draft).
  let draftTimer = null;
  const saveDrafts = () => { clearTimeout(draftTimer); draftTimer = null; store.set('drafts', dm.drafts); };
  function setDraft(text, now) {
    const k = (dm.user || '').toLowerCase();
    if (!k) return;
    if ((dm.drafts[k] || '') !== (text.trim() ? text : '')) {
      if (text.trim()) dm.drafts[k] = text; else delete dm.drafts[k];
      clearTimeout(draftTimer);
      draftTimer = setTimeout(saveDrafts, 400);
    }
    if (now) saveDrafts();
  }
  // Closing the browser or leaving the tab right after typing: save what's pending first.
  const flushDrafts = () => { if (draftTimer) saveDrafts(); };
  window.addEventListener('pagehide', flushDrafts);
  document.addEventListener('visibilitychange', () => { if (document.hidden) flushDrafts(); });
  const realMessages = () => [...dm.messages.values()].filter((m) => !m.temp);
  function dmMessageKey(m) { return m.id ? 'id:' + m.id : `t:${m.time}|${m.fromMe}|${m.text}`; }
  function parseDm(raw) {
    let from = raw.from_user;
    if (typeof from === 'string') { try { from = JSON.parse(from); } catch (e) { from = { username: from }; } }
    const fromName = String((from && (from.username || from.user)) || '').toLowerCase();
    const me = (account.name || '').toLowerCase();
    const other = String(raw.other_user || dm.user || '').toLowerCase();
    // Who sent it: compare with you if your name is known, otherwise with the other person.
    const fromMe = fromName ? (me ? fromName === me : fromName !== other) : false;
    return { id: String(raw.i || raw.id || ''), text: String(raw.m ?? raw.message ?? ''), time: (Number(raw.created_at) || 0) * 1000,
      fromMe, media: Array.isArray(raw.media) ? raw.media.length : 0, tip: raw.tip_amount,
      mediaItems: Array.isArray(raw.media) ? raw.media.map((x) => ({ url: x.media_url || x.url || '', thumb: x.media_thumbnail_url || x.thumbnail_url || '' })) : [] };
  }

  // A sent message that's now in the real history replaces its temporary copy.
  function reconcileTemps() {
    const real = realMessages().filter((m) => m.fromMe);
    for (const [k, t] of dm.messages) {
      if (!t.temp) continue;
      // "Now in the history" means a message of yours that wasn't there when you pressed Send. (Going by
      // the clock instead left both copies on screen when the phone's clock was a few minutes off.)
      if (real.some((m) => (t.text ? m.text === t.text : m.media > 0) && (t.known ? !t.known.has(dmMessageKey(m)) : m.time >= t.time - 120000))) dm.messages.delete(k);
    }
  }

  async function loadDmHistory(older) {
    const user = dm.user;
    if (!user) return false;
    if (dm.inFlight && !older) { dm.reloadAgain = true; return false; } // run once more when the current one ends
    const seq = ++dm.seq;
    dm.inFlight++;
    let changed = false;
    try {
      const offset = older ? realMessages().length : 0;
      const data = await getJSON(`/api/messaging/history/${encodeURIComponent(user)}/` + (older ? `?offset=${offset}` : ''));
      if (user !== dm.user) return false; // switched conversation meanwhile
      const list = Array.isArray(data.messages) ? data.messages : null;
      if (!list) throw new Error('unexpected answer');
      const before = realMessages().length;
      for (const raw of list) { const m = parseDm(raw); dm.messages.set(dmMessageKey(m), m); }
      reconcileTemps();
      if (older && realMessages().length === before) dm.olderDone = true;
      changed = realMessages().length !== before;
      const firstLoad = !dm.loaded;
      if (firstLoad) dm.unreadAtOpen = Number(data.num_unread) || (dms.threads.find((t) => t.name.toLowerCase() === user.toLowerCase()) || {}).unread || 0;
      dm.failed = false;
      dm.loaded = true;
      // A saved draft that is word for word your latest message here was already sent: drop it,
      // so it isn't sitting in the box waiting to be sent a second time.
      if (firstLoad && dm.draftRestored && dm.box && dm.box.value === dm.draftRestored) {
        const mineSent = realMessages().filter((m) => m.fromMe).sort((a, b) => b.time - a.time)[0];
        if (mineSent && mineSent.text.trim() === dm.draftRestored.trim()) { dm.box.value = ''; setDraft('', true); dm.box.dispatchEvent(new Event('input')); }
      }
      dm.draftRestored = '';
      renderDm(firstLoad ? 'bottom' : older ? 'keep' : 'auto');
      if (dm.translate && changed) translateDm();
    } catch (e) {
      if (user === dm.user && !dm.loaded && seq === dm.seq) { dm.failed = true; applyMode(); } // step aside: show the site's DM
    } finally {
      dm.inFlight--;
      if (dm.reloadAgain && !dm.inFlight) { dm.reloadAgain = false; setTimeout(() => loadDmHistory(false), 0); }
    }
    return changed;
  }

  // Polling that slows down when nothing happens and speeds up again on activity.
  function scheduleDmPoll(reset) {
    clearTimeout(dm.timer);
    if (reset) dm.delay = 4000;
    dm.timer = setTimeout(async () => {
      if (!root.classList.contains('cbc-customdm')) { dm.timer = null; return; }
      const changed = document.hidden ? false : await loadDmHistory(false);
      dm.delay = changed ? 4000 : Math.min(dm.delay * 2, 30000);
      scheduleDmPoll(false);
    }, dm.delay);
  }

  // Photos: uploaded first (api/ts/chatmessages/media/upload/), then sent as part of the message.
  async function uploadPhoto(file) {
    if (file.size > 50 * 1024 * 1024) throw new Error('That file is too big (50 MB max).');
    const form = new FormData();
    form.append('media', file);
    form.append('csrfmiddlewaretoken', getCookie('csrftoken'));
    const r = await request('POST', '/api/ts/chatmessages/media/upload/', { body: form });
    let id = null;
    try { const j = JSON.parse(r.text); id = (j.payload && j.payload.media_id) ?? null; } catch (e) { /* not JSON */ }
    if (!r.ok || id === null) throw new Error("Couldn't upload the photo.");
    return id;
  }

  async function sendDm(text, files) {
    text = (text || '').trim();
    files = files || [];
    if ((!text && !files.length) || !dm.user) return;
    if (!account.name) readAccountFromPage();
    const to = dm.user;
    const temp = { id: '', key: 'tmp' + Date.now() + Math.random(), temp: true, text, time: Date.now(), fromMe: true, media: files.length, pending: true, files,
      known: new Set(realMessages().filter((m) => m.fromMe).map(dmMessageKey)) };
    dm.messages.set(temp.key, temp);
    renderDm('bottom');
    let mediaIds = [];
    try { mediaIds = await Promise.all(files.map(uploadPhoto)); }
    catch (e) { temp.pending = false; temp.failed = true; temp.error = (e.message || "Couldn't upload the photo.") + ' Tap to try again.'; renderDm('auto'); return; }
    dm.messages.set(temp.key, temp);
    renderDm('bottom');
    const form = new FormData();
    form.append('room', '');
    form.append('to_user', to);
    form.append('from_user', account.name || '');
    form.append('message', JSON.stringify(mediaIds.length ? { m: text, media_id: mediaIds } : { m: text }));
    form.append('originating_room', '');
    form.append('csrfmiddlewaretoken', getCookie('csrftoken'));
    try {
      const r = await request('POST', '/api/messaging/publish/', { body: form });
      let ok = r.ok;
      let err = '';
      try {
        const j = JSON.parse(r.text);
        if (j.status && !/^(ok|success)$/i.test(String(j.status))) ok = false;
        err = [j.error, j.message, j.detail].find((x) => typeof x === 'string') || '';
      } catch (e) { /* not JSON */ }
      if (!ok) throw new Error(err || 'HTTP ' + r.status);
      temp.pending = false; // keep it showing until the real copy arrives in the history
      if (to === dm.user) { await loadDmHistory(false); scheduleDmPoll(true); }
    } catch (e) {
      temp.pending = false;
      temp.failed = true;
      temp.error = (e && e.message && !/^HTTP|abort|Failed to fetch|NetworkError/i.test(e.message) ? e.message + ' ' : '') + 'Not sent. Tap to try again.';
      if (to === dm.user) renderDm('auto');
    }
  }

  function revealPhoto(key) {
    const show = () => { dm.revealed.add(key); renderDm('keep'); };
    if (videoOn()) { show(); return; }
    confirmDialog('Show photo?', 'The photo will be visible on your screen. Make sure nobody around can see it.', 'Show', show);
  }

  // Translation through the site's own translator (api/messaging/message-translation/), 10 at a time.
  async function translateDm() {
    const lang = (settings.translateTo || navigator.language || 'en').slice(0, 2).toLowerCase();
    const todo = [...dm.messages.values()].filter((m) => !m.fromMe && m.id && m.text && !dm.tr[m.id] && !/%%%\[emoticon/.test(m.text));
    for (let i = 0; i < todo.length; i += 10) {
      const batch = todo.slice(i, i + 10);
      const form = new FormData();
      form.append('messages', JSON.stringify(batch.map((m) => ({ message_id: m.id, message_text: m.text }))));
      form.append('translate_to', JSON.stringify([lang]));
      form.append('source', 'public');
      form.append('csrfmiddlewaretoken', getCookie('csrftoken'));
      try {
        const r = await request('POST', '/api/messaging/message-translation/', { body: form });
        const j = JSON.parse(r.text);
        for (const x of j.messages || []) { const t = x.translations && x.translations[lang]; if (t && t !== x.message_text) dm.tr[x.message_id] = t; }
      } catch (e) { toast("Couldn't translate right now."); break; }
      renderDm('keep');
    }
  }

  // Export: loads the whole conversation (up to a limit) and saves it as a text file.
  async function exportDm() {
    toast('Preparing the chat…');
    for (let n = 0; n < 40 && !dm.olderDone; n++) { await loadDmHistory(true); }
    const me = showName(account.name || 'Me');
    const them = showName(dm.user);
    const lines = [...dm.messages.values()].filter((m) => !m.temp).sort((a, b) => a.time - b.time).map((m) => {
      const when = m.time ? new Date(m.time).toLocaleString() : '';
      const extra = [m.tip ? `[tip ${m.tip} tokens]` : '', m.media ? `[${m.media} photo${m.media > 1 ? 's' : ''}]` : ''].filter(Boolean).join(' ');
      return `${when} — ${m.fromMe ? me : them}: ${[extra, m.text].filter(Boolean).join(' ')}`;
    });
    const text = `Chat with ${them} (${dm.user})\nExported ${new Date().toLocaleString()}\n\n` + lines.join('\n') + '\n';
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const a = el('a', { href: URL.createObjectURL(blob), download: `chat-${dm.user}-${new Date().toISOString().slice(0, 10)}.txt`, style: 'display:none' });
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    toast('Saved as a file.'); // only the file: a whole private chat is never put on the clipboard
  }

  function dayLabel(ms) {
    const d = new Date(ms); const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    if (ms >= start) return 'Today';
    if (ms >= start - 86400000) return 'Yesterday';
    return d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
  }

  // scroll: 'bottom' (first load / your own send), 'keep' (after loading earlier), 'auto' (stay put
  // unless you were already at the bottom). Only redraws when something actually changed.
  function renderDm(scroll) {
    if (!dm.el) return;
    const list = dm.el.querySelector('.cbc-dm-list');
    const q = dm.query.trim().toLowerCase();
    const msgs = [...dm.messages.values()].sort((a, b) => a.time - b.time).filter((m) => m.text || m.media || m.tip || m.temp).filter((m) => !q || (m.text || '').toLowerCase().includes(q) || (dm.tr[m.id] || '').toLowerCase().includes(q));
    const sig = [dm.user, dm.loaded, dm.olderDone, q, dm.revealed.size, Object.keys(dm.tr).length, dm.translate, ...msgs.map((m) => (m.id || m.key) + (m.pending ? 'p' : '') + (m.failed ? 'f' : ''))].join(',');
    if (sig === dm.sig && scroll !== 'bottom') return;
    dm.sig = sig;
    const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 80;
    const prevTop = list.scrollTop;
    const prevHeight = list.scrollHeight;
    const frag = document.createDocumentFragment();
    if (q) frag.append(el('div', { class: 'cbc-dm-day' }, msgs.length ? `${msgs.length} matching message${msgs.length === 1 ? '' : 's'}` : 'No matches in loaded messages'));
    if (!q && !dm.olderDone && msgs.length >= 10) frag.append(el('button', { class: 'cbc-btn cbc-dm-more', onclick: () => loadDmHistory(true) }, 'Load earlier messages'));
    if (!msgs.length && !q) frag.append(el('div', { class: 'cbc-dm-empty' }, dm.loaded ? `Say hi to ${showName(dm.user)} 👋` : 'Loading…'));
    // "New messages" line before the first unread message (the last N messages from them).
    let newFrom = -1;
    if (dm.unreadAtOpen && !q) { let n = 0; for (let j = msgs.length - 1; j >= 0; j--) { if (!msgs[j].fromMe) { n++; if (n === dm.unreadAtOpen) { newFrom = j; break; } } } }
    let newLine = null;
    let lastDay = '';
    const shownBefore = dm.shownKeys; // messages already on screen: only new arrivals get the soft entrance
    const shownNow = new Set();
    msgs.forEach((m, i) => {
      if (i === newFrom) { newLine = el('div', { class: 'cbc-dm-new' }, 'New messages'); frag.append(newLine); }
      const day = m.time ? dayLabel(m.time) : '';
      if (day && day !== lastDay) { frag.append(el('div', { class: 'cbc-dm-day' }, day)); lastDay = day; }
      const content = [];
      if (m.tip) content.push(el('div', { class: 'cbc-dm-note' }, `Tip · ${m.tip} tokens`));
      const key = m.id || m.key;
      if (m.temp && m.files && m.files.length) content.push(el('div', { class: 'cbc-dm-note' }, m.pending ? '📷 Sending photo…' : '📷 Photo'));
      else if (m.media) {
        if (dm.revealed.has(key) && m.mediaItems && m.mediaItems.some((x) => x.thumb || x.url)) {
          m.mediaItems.forEach((x) => { if (x.thumb || x.url) content.push(el('img', { class: 'cbc-reveal', src: x.thumb || x.url, alt: 'Photo', loading: 'lazy',
            onclick: (e) => { e.stopPropagation(); if (x.url) window.open(x.url, '_blank', 'noopener'); } })); });
        } else {
          content.push(el('button', { class: 'cbc-dm-photo', onclick: (e) => { e.stopPropagation(); revealPhoto(key); } }, m.media > 1 ? `📷 ${m.media} photos · tap to show` : '📷 Photo · tap to show'));
        }
      }
      if (m.text) {
        if (q && m.text.toLowerCase().indexOf(q) < 0) content.push(document.createTextNode(m.text)); // the match is in the translation below
        else if (q) { const i = m.text.toLowerCase().indexOf(q); content.push(document.createTextNode(m.text.slice(0, i)), el('mark', {}, m.text.slice(i, i + q.length)), document.createTextNode(m.text.slice(i + q.length))); }
        else content.push(...gifPieces(dm.unmasked.has(key) ? m.text : maskWords(m.text), key));
      }
      if (dm.translate && !m.fromMe && dm.tr[m.id]) content.push(el('div', { class: 'cbc-dm-tr' }, '🌐 ' + dm.tr[m.id]));
      if (m.failed) content.push(el('div', { class: 'cbc-dm-note' }, m.error));
      const masked = !!m.text && !dm.unmasked.has(key) && maskWords(m.text) !== m.text;
      const bubble = el('div', { class: 'cbc-dm-bubble' + (m.pending ? ' cbc-pending' : '') + (m.failed ? ' cbc-failed' : '') + (masked ? ' cbc-masked' : ''),
        title: masked ? 'Tap to show as written' : null,
        onclick: m.failed ? () => { dm.messages.delete(m.key); sendDm(m.text, m.files); } : masked ? () => { dm.unmasked.add(key); dm.sig = ''; renderDm('keep'); } : null }, content);
      if (m.text) attachLongPress(bubble, () => messageMenu(m));
      shownNow.add(key);
      const arrived = !!shownBefore && !shownBefore.has(key) && (!m.fromMe || m.temp);
      frag.append(el('div', { class: 'cbc-dm-row' + (m.fromMe ? ' cbc-me' : '') + (arrived ? ' cbc-new-in' : '') }, bubble));
      const next = msgs[i + 1];
      const endOfRun = !next || next.fromMe !== m.fromMe || next.time - m.time > 10 * 60000;
      if (endOfRun && m.time) frag.append(el('div', { class: 'cbc-dm-time' }, m.pending ? 'Sending…' : new Date(m.time).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })));
    });
    if (dm.loaded && !q) dm.shownKeys = shownNow;
    list.textContent = '';
    list.append(frag);
    if (newLine && scroll === 'bottom' && !dm.jumpedToNew) { dm.jumpedToNew = true; list.scrollTop = Math.max(0, newLine.offsetTop - 60); return; }
    if (scroll === 'bottom' || (scroll === 'auto' && nearBottom)) list.scrollTop = list.scrollHeight;
    else if (scroll === 'keep') list.scrollTop = prevTop + (list.scrollHeight - prevHeight); // stay on the same message
    else list.scrollTop = prevTop;
  }

  // ---------- GIFs sent as links ----------
  // A GIF link shows as a small button instead of the long address; tapping it shows the GIF.
  const GIF_URL = /https?:\/\/[^\s<>"']*?(?:\.gif(?:[?#][^\s<>"']*)?|(?:giphy\.com|gph\.is|tenor\.com)\/[^\s<>"']*)(?=$|[\s<>"'])/gi;
  const gifSrc = (url) => {
    const g = url.match(/giphy\.com\/(?:gifs|media|embed)\/(?:[^\s/?#]*-)?([a-z0-9]+)(?:[/?#]|$)/i);
    if (g && !/\.gif([?#]|$)/i.test(url)) return `https://media.giphy.com/media/${g[1]}/giphy.gif`;
    // Shown in place only from the well-known GIF services. A ".gif" address on any other server could
    // belong to whoever sent it, and loading it would tell them your IP address: those open as links.
    return /\.gif([?#]|$)/i.test(url) && GIF_HOSTS.test(gifHost(url)) ? url : ''; // tenor pages and short links have no direct picture address
  };
  const GIF_HOSTS = /(^|\.)(giphy\.com|tenor\.com|tenor\.googleapis\.com)$/i;
  const gifHost = (url) => { try { return new URL(url).hostname; } catch (e) { return ''; } };
  const safeLink = (url) => (/^https?:\/\//i.test(url) ? url : '');
  const gifPreview = (text) => String(text || '').replace(GIF_URL, 'GIF');
  function showGif(url, btn, stored) {
    const src = gifSrc(url);
    const open = () => { if (safeLink(url)) window.open(url, '_blank', 'noopener,noreferrer'); };
    if (!src) { // no picture to show here: it's a link to another site, so say where it goes first
      if (!safeLink(url)) return;
      confirmDialog('Open this link?', `It opens ${gifHost(url) || 'another site'} in a new tab. That site isn't part of this app: it will see your IP address, and whatever it shows will be on your screen.`, 'Open link', open);
      return;
    }
    const show = () => {
      if (stored) stored();
      const img = el('img', { class: 'cbc-reveal cbc-gif', src, alt: 'GIF', referrerPolicy: 'no-referrer', onclick: (e) => { e.stopPropagation(); open(); }, onerror: () => { img.replaceWith(el('button', { class: 'cbc-gif-btn', type: 'button', onclick: (e) => { e.stopPropagation(); open(); } }, "GIF · couldn't show it here, open link")); } });
      if (btn.isConnected) btn.replaceWith(img);
    };
    if (videoOn()) show();
    else confirmDialog('Show GIF?', 'The GIF will be visible on your screen. Make sure nobody around can see it.', 'Show', show);
  }
  const gifButton = (url, stored) => {
    const btn = el('button', { class: 'cbc-gif-btn', type: 'button', onclick: (e) => { e.preventDefault(); e.stopPropagation(); showGif(url, btn, stored); } }, gifSrc(url) ? '🎞 GIF · tap to show' : '🔗 GIF link · tap to open');
    return btn;
  };
  // Message text as pieces: plain text, with a button for each GIF link (a shown one stays shown in this chat).
  function gifPieces(text, key) {
    const out = [];
    let at = 0;
    let n = 0;
    for (const m of String(text).matchAll(GIF_URL)) {
      if (m.index > at) out.push(document.createTextNode(text.slice(at, m.index)));
      const id = `${key}:gif${n++}`;
      const src = gifSrc(m[0]);
      if (dm.revealed.has(id) && src) out.push(el('img', { class: 'cbc-reveal cbc-gif', src, alt: 'GIF', referrerPolicy: 'no-referrer', onclick: (e) => { e.stopPropagation(); if (safeLink(m[0])) window.open(m[0], '_blank', 'noopener,noreferrer'); } }));
      else out.push(gifButton(m[0], () => { dm.revealed.add(id); }));
      at = m.index + m[0].length;
    }
    if (at < text.length) out.push(document.createTextNode(text.slice(at)));
    return out;
  }
  // Public mode in the site's own chat lines and user lists. The text is masked in place (the original is
  // kept, so tapping the message, or switching Public mode off, puts it back exactly).
  const maskedNodes = new Map(); // text node -> original text
  const MASK_SCOPE = '[data-testid="chat-message"], [data-testid="message-contents"], .UserList, #UserListTab, [data-testid="message-preview"]';
  function maskSite(node) {
    if (!pmOn('Mask')) return;
    const scope = node && node.nodeType === 1 ? node : node && node.parentElement;
    if (!scope || !scope.querySelectorAll || !(roomName() || isMessagesPath())) return;
    const tops = scope.closest && scope.closest(MASK_SCOPE) ? [scope.closest(MASK_SCOPE)] : scope.querySelectorAll(MASK_SCOPE);
    for (const top of tops) {
      if (top.closest(OUR_UI) || top.closest('[data-cbc-shown]')) continue;
      const walker = document.createTreeWalker(top, NodeFilter.SHOW_TEXT);
      while (walker.nextNode()) {
        const t = walker.currentNode;
        const v = t.nodeValue;
        if (!v || !v.trim()) continue;
        const isName = !!t.parentElement.closest('.username, [data-testid="chat-message-username"], [data-testid="username"]');
        const out = maskKeeping(v, isName ? maskName : maskWords);
        if (out !== v) {
          if (!maskedNodes.has(t)) maskedNodes.set(t, v);
          t.nodeValue = out;
          const line = t.parentElement.closest('[data-testid="chat-message"], [data-testid="message-contents"]');
          if (line) { line.classList.add('cbc-masked'); line.title = 'Tap to show as written'; }
        }
      }
    }
    if (maskedNodes.size > 3000) for (const n of maskedNodes.keys()) if (!n.isConnected) maskedNodes.delete(n);
  }
  function unmaskSite(scope) {
    for (const [n, v] of maskedNodes) {
      if (!scope || scope.contains(n)) { if (n.isConnected) n.nodeValue = v; maskedNodes.delete(n); }
    }
    (scope || document).querySelectorAll('.cbc-masked').forEach((x) => { x.classList.remove('cbc-masked'); x.removeAttribute('title'); });
  }
  // Tap a masked line: shown as written (it stays that way).
  document.addEventListener('click', (e) => {
    const line = e.target.closest && e.target.closest('.cbc-masked');
    if (!line || line.closest(OUR_UI)) return;
    e.preventDefault();
    e.stopPropagation();
    line.setAttribute('data-cbc-shown', '');
    unmaskSite(line);
  }, true);

  // The same in the site's own chat lines (room chat and the room's Private tab). Its text stays in
  // place, just without the address, so the site can still update or remove the line.
  function markGifs(node) {
    const scope = node && node.nodeType === 1 ? node : node && node.parentElement;
    if (!scope || !scope.closest || !roomName() && !isMessagesPath()) return;
    const lines = scope.matches('[data-testid="chat-message-text"], [data-testid="message-contents"]') ? [scope]
      : scope.closest('[data-testid="chat-message-text"], [data-testid="message-contents"]') ? [scope.closest('[data-testid="chat-message-text"], [data-testid="message-contents"]')]
        : scope.querySelectorAll('[data-testid="chat-message-text"], [data-testid="message-contents"]');
    for (const line of lines) {
      if (line.closest(OUR_UI)) continue;
      for (const a of line.querySelectorAll('a[href]')) {
        GIF_URL.lastIndex = 0;
        if (a.dataset.cbcGif || !GIF_URL.test(a.href)) continue;
        a.dataset.cbcGif = '1';
        a.style.setProperty('display', 'none', 'important');
        a.after(gifButton(a.href));
      }
      const walker = document.createTreeWalker(line, NodeFilter.SHOW_TEXT);
      const texts = [];
      while (walker.nextNode()) if (!walker.currentNode.parentElement.closest('a, .cbc-gif-btn')) texts.push(walker.currentNode);
      for (const t of texts) {
        const urls = t.nodeValue.match(GIF_URL);
        if (!urls) continue;
        t.nodeValue = t.nodeValue.replace(GIF_URL, '').replace(/\s+$/, '');
        let after = t;
        for (const u of urls) { const b = gifButton(u); after.parentNode.insertBefore(b, after.nextSibling); after = b; }
      }
    }
  }

  // Long-press (or right-click) a message: copy it or quote it in your reply.
  function attachLongPress(target, fn) {
    let timer = null; let sx = 0; let sy = 0;
    const cancel = () => { clearTimeout(timer); timer = null; target.classList.remove('cbc-pressed'); };
    target.addEventListener('pointerdown', (e) => { sx = e.clientX; sy = e.clientY; timer = setTimeout(() => { timer = null; target.classList.remove('cbc-pressed'); if (navigator.vibrate) navigator.vibrate(15); fn(); }, 500); target.classList.add('cbc-pressed'); });
    target.addEventListener('pointermove', (e) => { if (timer && (Math.abs(e.clientX - sx) > 10 || Math.abs(e.clientY - sy) > 10)) cancel(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((t) => target.addEventListener(t, cancel));
    target.addEventListener('contextmenu', (e) => { e.preventDefault(); cancel(); fn(); });
  }
  function messageMenu(m) {
    const close = () => wrap.remove();
    const choice = (label, fn) => el('button', { class: 'cbc-btn', onclick: () => { close(); fn(); } }, label);
    const wrap = el('div', { id: 'cbc-dialog-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
      el('div', { id: 'cbc-dialog' }, el('div', { style: 'color:var(--cbc-dim); font-size:14px; max-height:4.2em; overflow:hidden' }, m.text),
        el('div', { class: 'cbc-choices' },
          choice('📋 Copy', async () => { try { await navigator.clipboard.writeText(m.text); toast('Copied.'); } catch (e) { toast("Couldn't copy here."); } }),
          choice('↩︎ Quote in reply', () => { const box = dm.box; const quote = '> ' + m.text.split('\n').join('\n> ') + '\n'; box.value = quote + box.value; box.dispatchEvent(new Event('input')); box.focus(); box.setSelectionRange(box.value.length, box.value.length); }),
          el('button', { class: 'cbc-btn', 'data-cbc-cancel': '', onclick: close }, 'Cancel'))));
    openDialog(wrap);
  }

  const EMOJI = ['😀', '😂', '🥰', '😍', '😘', '😊', '😉', '😎', '🤔', '😅', '😭', '😡', '😴', '🙄', '😏', '🥺', '👍', '👎', '👏', '🙏', '💪', '🤝', '👋', '✌️',
    '❤️', '💕', '💔', '🔥', '✨', '🎉', '💯', '😈', '🌹', '💋', '🍷', '☕', '🌙', '⭐', '🎁', '💸'];
  function insertEmoji(e) {
    const box = dm.box;
    const a = box.selectionStart ?? box.value.length; const b = box.selectionEnd ?? box.value.length;
    box.value = box.value.slice(0, a) + e + box.value.slice(b);
    box.dispatchEvent(new Event('input'));
    box.setSelectionRange(a + e.length, a + e.length);
    const recent = [e, ...(settings.recentEmoji || []).filter((x) => x !== e)].slice(0, 8);
    patchSettings({ recentEmoji: recent });
  }

  function openDmScreen(user) {
    if (!dm.el) {
      const coarse = window.matchMedia && matchMedia('(pointer:coarse)').matches;
      const box = el('textarea', { rows: 1, placeholder: 'Message…', enterKeyHint: coarse ? 'enter' : 'send',
        oncompositionstart: () => { composing = true; }, oncompositionend: () => { composing = false; },
        oninput: (e) => {
          // Phone keyboards can put the word they were still suggesting back into the box just after Send.
          // (Only the keyboard's own word-in-progress counts, so fast typing of the next message is never eaten.)
          const fromKeyboardWord = !!e && (e.isComposing || e.inputType === 'insertCompositionText');
          if (fromKeyboardWord && box.value.trim().length > 1 && Date.now() - sent.at < 400 && sent.text.endsWith(box.value.trim())) box.value = '';
          box.style.height = 'auto'; box.style.height = Math.min(box.scrollHeight, 120) + 'px'; sendBtn.disabled = !box.value.trim(); setDraft(box.value);
        },
        // Computer: Enter sends, Shift+Enter is a new line. Phone: the keyboard's Enter is a new line; use Send.
        onkeydown: (e) => { if (e.key === 'Enter' && !e.isComposing && ((e.ctrlKey || e.metaKey) || (!e.shiftKey && !coarse))) { e.preventDefault(); doSend(); } } });
      const sendBtn = el('button', { class: 'cbc-dm-send', disabled: true, onclick: () => doSend(),
        onpointerdown: (e) => e.preventDefault() }, 'Send'); // keeps the keyboard open on phones
      let composing = false;
      const sent = { text: '', to: '', at: 0 };
      const doSend = () => {
        const t = box.value;
        if (!t.trim()) return;
        // The same text to the same person twice within 3 seconds is a double tap, not a second message.
        const again = sent.text === t.trim() && sent.to === dm.user && Date.now() - sent.at < 3000;
        if (composing) { box.blur(); composing = false; } // ends the keyboard's word-in-progress, so it can't come back
        box.value = ''; setDraft('', true); box.dispatchEvent(new Event('input'));
        if (!again) { Object.assign(sent, { text: t.trim(), to: dm.user, at: Date.now() }); sendDm(t); }
        box.focus();
      };
      dm.box = box;
      const fileIn = el('input', { type: 'file', accept: 'image/*', multiple: true, style: 'display:none',
        onchange: () => { const files = [...fileIn.files]; fileIn.value = ''; if (files.length) { const t = box.value; box.value = ''; setDraft(''); box.dispatchEvent(new Event('input')); sendDm(t, files); } } });
      const searchIn = el('input', { type: 'search', placeholder: 'Search this chat', autocomplete: 'off', oninput: () => { dm.query = searchIn.value; renderDm('auto'); } });
      dm.searchIn = searchIn;
      const toggleSearch = () => {
        const on = !dm.el.classList.contains('cbc-searching');
        dm.el.classList.toggle('cbc-searching', on);
        if (on) setTimeout(() => searchIn.focus(), 30); else { searchIn.value = ''; dm.query = ''; renderDm('bottom'); }
      };
      const emojiPanel = el('div', { class: 'cbc-dm-emoji' });
      const fillEmoji = () => { emojiPanel.textContent = ''; [...new Set([...(settings.recentEmoji || []), ...EMOJI])].forEach((e) => emojiPanel.append(el('button', { onpointerdown: (ev) => ev.preventDefault(), onclick: () => insertEmoji(e) }, e))); };
      const qrRow = el('div', { class: 'cbc-dm-qr' });
      const fillQr = () => { qrRow.textContent = ''; (settings.quickReplies || []).forEach((t) => qrRow.append(el('button', { class: 'cbc-qr-chip',
        onclick: () => { box.value = t; box.dispatchEvent(new Event('input')); box.focus(); dm.el.classList.remove('cbc-qr-open'); } }, t))); };
      dm.fillQr = fillQr;
      fillQr();
      dm.el = el('div', { id: 'cbc-dm' },
        el('div', { class: 'cbc-dm-tools' }, el('span', { class: 'cbc-grow' }, ''), el('div', { class: 'cbc-dm-search' }, searchIn),
          el('button', { class: 'cbc-icon cbc-dm-search-toggle', title: 'Close search', onclick: toggleSearch }, '✕')),
        el('div', { class: 'cbc-dm-list' }), qrRow, emojiPanel,
        el('div', { class: 'cbc-dm-compose' },
          el('button', { class: 'cbc-icon cbc-dm-photo-btn', title: 'Send a photo', onpointerdown: (e) => e.preventDefault(), onclick: () => fileIn.click() }, '📎'),
          el('button', { class: 'cbc-icon cbc-dm-emoji-toggle', title: 'Emoji', onpointerdown: (e) => e.preventDefault(), onclick: () => { fillEmoji(); dm.el.classList.toggle('cbc-emoji-open'); dm.el.classList.remove('cbc-qr-open'); } }, '😊'),
          el('button', { class: 'cbc-icon cbc-dm-qr-toggle', title: 'Quick replies', onpointerdown: (e) => e.preventDefault(), onclick: () => { fillQr(); dm.el.classList.toggle('cbc-qr-open'); dm.el.classList.remove('cbc-emoji-open'); } }, '⚡'),
          box, sendBtn, fileIn));
      document.body.append(dm.el);
      onSwipeRight(dm.el, () => goHome('dms'));
      document.addEventListener('visibilitychange', () => { if (!document.hidden && root.classList.contains('cbc-customdm')) { loadDmHistory(false); scheduleDmPoll(true); } });
    }
    if (dm.user !== user) {
      dm.user = user; dm.messages = new Map(); dm.failed = false; dm.loaded = false; dm.olderDone = false; dm.sig = ''; dm.query = ''; dm.revealed = new Set(); dm.tr = {}; dm.translate = false; dm.unreadAtOpen = 0; dm.jumpedToNew = false; dm.shownKeys = null;
      dm.el.classList.remove('cbc-searching', 'cbc-qr-open', 'cbc-emoji-open');
      // Opened from "Search all chats": start with this chat's search showing the same words.
      let cq = '';
      try { cq = sessionStorage.getItem('cbc:chatQuery') || ''; sessionStorage.removeItem('cbc:chatQuery'); } catch (e) { /* ignore */ }
      if (cq) { dm.query = cq; dm.searchIn.value = cq; dm.el.classList.add('cbc-searching'); }
      dm.box.value = dm.drafts[user.toLowerCase()] || ''; // each conversation keeps its own unsent text, saved on the device
      dm.draftRestored = dm.box.value;
      dm.box.dispatchEvent(new Event('input'));
      renderDm('bottom');
    }
    loadDmHistory(false);
    scheduleDmPoll(true);
    // The site's hidden DM receives live updates: when it changes, refresh ours.
    const site = document.getElementById('messaging-container');
    if (site && (!dm.siteWatch || dm.siteWatch.target !== site)) {
      if (dm.siteWatch) dm.siteWatch.obs.disconnect();
      let t = null;
      const obs = new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { if (root.classList.contains('cbc-customdm')) { loadDmHistory(false); scheduleDmPoll(true); } }, 600); });
      obs.observe(site, { childList: true, subtree: true });
      dm.siteWatch = { obs, target: site };
    }
  }
  function closeDmScreen() {
    clearTimeout(dm.timer); dm.timer = null;
    if (dm.siteWatch) { dm.siteWatch.obs.disconnect(); dm.siteWatch = null; }
  }

  // ---------- quick hide ----------
  // A plain clock screen covers everything instantly (video paused). Double-tap to come back.
  let decoyEl = null;
  let decoyTimer = null;
  let titleBeforeDecoy = '';
  function showDecoy() {
    if (!decoyEl) {
      decoyEl = el('div', { id: 'cbc-decoy' }, el('div', { class: 'cbc-clock' }), el('div', { class: 'cbc-date' }), el('div', { class: 'cbc-alarm' }, '⏰  No alarms'));
      onDoubleTap(decoyEl, hideDecoy);
      document.body.append(decoyEl);
    }
    const tick = () => {
      const d = new Date();
      decoyEl.querySelector('.cbc-clock').textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
      decoyEl.querySelector('.cbc-date').textContent = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    };
    tick();
    clearInterval(decoyTimer);
    decoyTimer = setInterval(tick, 15000);
    hideRoomVideo(); // off for good: coming back from the clock doesn't start it again
    document.querySelectorAll('video, audio').forEach((v) => { try { v.pause(); v.muted = true; } catch (e) { /* ignore */ } });
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // closes the keyboard
    titleBeforeDecoy = document.title;
    settingTitle = true; document.title = 'Clock'; settingTitle = false;
    root.classList.add('cbc-decoyed');
  }
  function hideDecoy() {
    root.classList.remove('cbc-decoyed');
    clearInterval(decoyTimer);
    applyTitle();
    if (videoOn()) placeVideo();
    else if (audioOn()) startListening(true); // the double-tap counts as a tap, so sound can resume
  }
  // Double-tap that works with both touch and mouse; single taps still do their normal job.
  function onDoubleTap(target, fn, filter) {
    let last = 0;
    target.addEventListener('pointerup', (e) => {
      if (filter && !filter(e)) return;
      const now = Date.now();
      if (now - last < 350) { last = 0; e.preventDefault(); fn(); } else last = now;
    });
  }
  function setupShake() {
    let lastShake = 0;
    let lastMag = null;
    window.addEventListener('devicemotion', (e) => {
      if (!settings.shakeHide || root.classList.contains('cbc-decoyed')) return;
      const a = e.accelerationIncludingGravity;
      if (!a) return;
      const mag = Math.abs(a.x || 0) + Math.abs(a.y || 0) + Math.abs(a.z || 0);
      if (lastMag !== null && Math.abs(mag - lastMag) > 30) {
        const now = Date.now();
        if (now - lastShake < 800) { lastShake = 0; showDecoy(); } else lastShake = now;
      }
      lastMag = mag;
    });
  }


  // ---------- privacy blur ----------
  // After a few seconds with no touch, key or scroll, the screen blurs. One tap (or key) clears it;
  // that tap doesn't press anything underneath.
  function setupVeil() {
    const veil = el('div', { id: 'cbc-veil' }, 'Tap to show');
    document.body.append(veil);
    let timer = 0;
    const arm = () => {
      clearTimeout(timer);
      if (!settings.peekBlur) return;
      timer = setTimeout(() => {
        if (settings.peekBlur && !document.hidden) root.classList.add('cbc-veiled');
      }, Math.max(3, Number(settings.peekAfter) || 10) * 1000);
    };
    const clear = (e) => {
      if (root.classList.contains('cbc-veiled')) {
        root.classList.remove('cbc-veiled');
        if (e && e.cancelable) { e.preventDefault(); e.stopPropagation(); }
      }
      arm();
    };
    const swallow = (e) => { if (e.target === veil) { e.preventDefault(); e.stopPropagation(); } };
    veil.addEventListener('pointerdown', swallow);
    veil.addEventListener('touchstart', swallow, { passive: false });
    veil.addEventListener('click', clear);
    veil.addEventListener('wheel', clear, { passive: false });
    for (const t of ['pointerdown', 'touchstart', 'input', 'scroll']) window.addEventListener(t, (e) => { if (e.target !== veil) arm(); }, { capture: true, passive: true });
    window.addEventListener('keydown', (e) => { if (root.classList.contains('cbc-veiled')) clear(e); else arm(); }, true);
    let lastMove = 0;
    window.addEventListener('mousemove', () => { const n = Date.now(); if (n - lastMove > 500 && !root.classList.contains('cbc-veiled')) { lastMove = n; arm(); } }, { passive: true });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) arm(); });
    armVeil = arm;
    arm();
  }

  // ---------- reply to a room message ----------
  // Puts "@name " at the start of the room's message box and opens the keyboard.
  function replyTo(name, msg) {
    const panel = findPanel();
    if (!panel || !name) return;
    const inputs = [...panel.querySelectorAll('[data-testid="chat-input"]')];
    const input = inputs.find((i) => i.offsetParent !== null) || inputs[0];
    if (!input) return;
    const tag = '@' + name + ' ';
    input.focus();
    const text = input.textContent || '';
    if (!text.startsWith(tag)) {
      const sel = getSelection();
      const r = document.createRange();
      const old = text.match(/^@[a-z0-9_]+ ?/i);
      const first = input.firstChild;
      if (old && first && first.nodeType === 3 && first.nodeValue.startsWith(old[0])) { r.setStart(first, 0); r.setEnd(first, old[0].length); }
      else { r.selectNodeContents(input); r.collapse(true); }
      sel.removeAllRanges(); sel.addRange(r);
      let ok = false;
      try { ok = document.execCommand('insertText', false, tag); } catch (e) { /* ignore */ }
      if (!ok || !(input.textContent || '').startsWith(tag)) {
        input.textContent = tag + text.replace(/^@[a-z0-9_]+ ?/i, '');
        input.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: tag }));
      }
    }
    const end = document.createRange();
    end.selectNodeContents(input); end.collapse(false);
    const s2 = getSelection(); s2.removeAllRanges(); s2.addRange(end);
    if (msg) { msg.classList.add('cbc-replied'); setTimeout(() => msg.classList.remove('cbc-replied'), 900); }
  }
  const replyTarget = (t) => {
    const m = t && t.closest && t.closest('[data-testid="chat-message"]');
    if (!m || !m.closest('#ChatTabContainer, #mobile-room-root') || m.closest('#messaging-container')) return null;
    if (!m.dataset.cbcFrom) highlightRoom(m);
    const from = m.dataset.cbcFrom;
    if (!from || from.toLowerCase() === (account.name || '').toLowerCase()) return null;
    return m;
  };
  function setupReply() {
    // Phones: swipe a message to the right.
    let start = null;
    window.addEventListener('touchstart', (e) => {
      start = null;
      if (settings.swipeReply === false || e.touches.length !== 1 || isEditable(e.target)) return;
      const m = replyTarget(e.target);
      if (m) start = { m, x: e.touches[0].clientX, y: e.touches[0].clientY, on: false, dx: 0 };
    }, { capture: true, passive: true });
    window.addEventListener('touchmove', (e) => {
      if (!start) return;
      const dx = e.touches[0].clientX - start.x, dy = e.touches[0].clientY - start.y;
      if (!start.on) {
        if (Math.abs(dy) > 14 || dx < -10) { start = null; return; }
        if (dx > 16 && Math.abs(dx) > Math.abs(dy) * 1.5) { start.on = true; start.m.classList.add('cbc-swiping'); }
        else return;
      }
      e.stopPropagation();
      if (e.cancelable) e.preventDefault();
      start.dx = Math.max(0, Math.min(dx, 90));
      start.m.style.transform = `translateX(${start.dx}px)`;
    }, { capture: true, passive: false });
    const end = () => {
      if (!start) return;
      const s = start; start = null;
      if (!s.on) return;
      s.m.classList.remove('cbc-swiping'); s.m.classList.add('cbc-swipe-back');
      s.m.style.transform = '';
      setTimeout(() => s.m.classList.remove('cbc-swipe-back'), 220);
      if (s.dx >= 60) { if (navigator.vibrate) try { navigator.vibrate(12); } catch (e) { /* ignore */ } replyTo(s.m.dataset.cbcFrom, s.m); }
    };
    window.addEventListener('touchend', end, true);
    window.addEventListener('touchcancel', end, true);
    // Computers: a ↩ button on the message under the mouse.
    const btn = el('button', { id: 'cbc-reply', type: 'button', title: 'Reply', 'aria-label': 'Reply' }, '↩');
    document.body.append(btn);
    let hovered = null;
    const hide = () => { btn.style.display = 'none'; hovered = null; };
    btn.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); if (hovered) replyTo(hovered.dataset.cbcFrom, hovered); hide(); });
    document.addEventListener('mouseover', (e) => {
      if (e.target === btn) return;
      if (settings.swipeReply === false || !matchMedia('(hover:hover)').matches) return hide();
      const m = replyTarget(e.target);
      if (!m) return hide();
      if (m === hovered) return;
      hovered = m;
      const r = m.getBoundingClientRect();
      btn.style.display = 'block';
      btn.style.top = Math.round(r.top + Math.min(r.height, 40) / 2 - 14) + 'px';
      btn.style.left = Math.round(r.right - 36) + 'px';
    }, true);
    window.addEventListener('scroll', hide, { capture: true, passive: true });
  }

  // ---------- app lock (PIN) ----------
  // Note: this keeps people from casually opening the app on your phone. It isn't strong security:
  // anyone who can turn off the userscript can see the site.
  async function hashPin(pin) {
    const text = 'cbc-pin:' + pin;
    try {
      const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
    } catch (e) {
      let h = 0; for (const c of text) h = (h * 31 + c.charCodeAt(0)) | 0; return 'x' + h;
    }
  }
  function markActive() { try { localStorage.setItem('cbc:lastActive', String(Date.now())); } catch (e) { /* ignore */ } }
  let lastMark = 0;
  ['pointerdown', 'keydown'].forEach((t) => document.addEventListener(t, () => { if (Date.now() - lastMark > 10000) { lastMark = Date.now(); markActive(); } }, true));
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { markActive(); return; }
    if (!settings.pinHash) return;
    let last = 0;
    try { last = Number(localStorage.getItem('cbc:lastActive')) || 0; } catch (e) { /* ignore */ }
    const after = Number(settings.lockAfter ?? 5);
    if (after === 0 || Date.now() - last > after * 60000) lockNow();
  });

  // A 4-digit keypad, used by the lock screen and when setting a PIN.
  function keypad(onDone) {
    let digits = '';
    const dots = el('div', { class: 'cbc-dots' }, [0, 1, 2, 3].map(() => el('span')));
    const show = () => [...dots.children].forEach((d, i) => d.classList.toggle('cbc-on', i < digits.length));
    const press = (k) => {
      if (k === 'del') digits = digits.slice(0, -1);
      else if (digits.length < 4) digits += k;
      show();
      if (digits.length === 4) { const d = digits; setTimeout(() => onDone(d, () => { digits = ''; show(); dots.classList.remove('cbc-wrong'); void dots.offsetWidth; dots.classList.add('cbc-wrong'); }), 120); }
    };
    const pad = el('div', { class: 'cbc-keypad' }, ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'].map((k) =>
      el('button', { class: k ? '' : 'cbc-blank', onclick: () => k && press(k), 'aria-label': k === 'del' ? 'Delete' : k }, k === 'del' ? '⌫' : k)));
    return { dots, pad, reset: () => { digits = ''; show(); } };
  }

  let lockEl = null;
  function lockNow() {
    if (!settings.pinHash) { root.classList.remove('cbc-locked'); return; }
    if (lockEl) lockEl.remove();
    // After 5 wrong tries there's a wait before the next one: 30 seconds, doubling each time, up to 15 minutes.
    const readFails = () => { try { const f = JSON.parse(localStorage.getItem('cbc:pinFails') || '{}'); return { n: Number(f.n) || 0, until: Number(f.until) || 0 }; } catch (e) { return { n: 0, until: 0 }; } };
    const hint = el('div', { class: 'cbc-lock-hint', style: 'min-height:20px; margin:12px 0 0; font-size:14px; color:var(--cbc-dim); text-align:center' });
    const waitText = (ms) => { const s = Math.ceil(ms / 1000); return `Too many wrong tries. Try again in ${s >= 60 ? Math.ceil(s / 60) + ' min' : s + ' s'}.`; };
    const k = keypad(async (pin, wrong) => {
      const f = readFails();
      if (Date.now() < f.until) { hint.textContent = waitText(f.until - Date.now()); wrong(); return; }
      if (await hashPin(pin) === settings.pinHash) {
        try { localStorage.removeItem('cbc:pinFails'); } catch (e) { /* ignore */ }
        root.classList.remove('cbc-locked'); markActive(); lockEl.remove(); lockEl = null;
        return;
      }
      f.n++;
      f.until = f.n >= 5 ? Date.now() + Math.min(30000 * 2 ** (f.n - 5), 900000) : 0;
      try { localStorage.setItem('cbc:pinFails', JSON.stringify(f)); } catch (e) { /* ignore */ }
      hint.textContent = f.until ? waitText(f.until - Date.now()) : 'Wrong PIN.';
      wrong();
    });
    { const f = readFails(); if (Date.now() < f.until) hint.textContent = waitText(f.until - Date.now()); }
    lockEl = el('div', { id: 'cbc-lock' }, el('h2', {}, 'Enter PIN'), k.dots, k.pad, hint,
      el('button', { class: 'cbc-lock-link', onclick: () => {
        confirmDialog('Forgot your PIN?', 'This turns off the app lock and logs you out of Chaturbate on this browser. You can set a new PIN after logging back in.', 'Reset and log out', async () => {
          await updateSettings({ pinHash: '' });
          root.classList.remove('cbc-locked');
          forgetLists();
          const token = getCookie('csrftoken');
          if (!token) { go('/auth/logout/'); return; }
          const form = el('form', { method: 'post', action: '/auth/logout/', style: 'display:none' }, el('input', { type: 'hidden', name: 'csrfmiddlewaretoken', value: token }));
          document.body.append(form); form.submit();
        });
      } }, 'Forgot PIN?'));
    document.body.append(lockEl);
    root.classList.add('cbc-locked');
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  }

  // ---------- gestures ----------
  // Swipe right (a quick horizontal swipe, not a scroll) to go back.
  function onSwipeRight(target, fn) {
    let sx = 0; let sy = 0; let st = 0; let ok = false;
    target.addEventListener('touchstart', (e) => {
      const t = e.touches[0];
      ok = e.touches.length === 1 && !(e.target.closest && e.target.closest('.cbc-dm-qr, .cbc-dm-emoji, input[type=range], .cbc-seg'));
      sx = t.clientX; sy = t.clientY; st = Date.now();
    }, { passive: true });
    target.addEventListener('touchend', (e) => {
      if (!ok) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx; const dy = Math.abs(t.clientY - sy);
      if (dx > 80 && dy < 50 && Date.now() - st < 700) fn();
    }, { passive: true });
  }
  // Pull down at the top of a list to refresh it.
  function onPullToRefresh(scroller, hint, fn) {
    let sy = 0; let pulling = false; let dist = 0;
    scroller.addEventListener('touchstart', (e) => { pulling = scroller.scrollTop <= 0 && e.touches.length === 1; sy = e.touches[0].clientY; dist = 0; }, { passive: true });
    scroller.addEventListener('touchmove', (e) => {
      if (!pulling) return;
      dist = Math.max(0, e.touches[0].clientY - sy);
      if (dist <= 0) return;
      hint.classList.add('cbc-pulling');
      hint.style.height = Math.min(70, dist / 2) + 'px';
      hint.textContent = dist > 120 ? '↻ Release to refresh' : '↓ Pull to refresh';
    }, { passive: true });
    scroller.addEventListener('touchend', () => {
      if (!pulling) return;
      pulling = false;
      hint.classList.remove('cbc-pulling');
      if (dist > 120) { hint.textContent = 'Refreshing…'; hint.style.height = '34px'; Promise.resolve(fn()).finally(() => { hint.style.height = '0'; }); }
      else hint.style.height = '0';
    }, { passive: true });
  }

  // ---------- instant back to Following / DMs ----------
  // Shows our home screen on top of the current page without loading a new one, so Chaturbate's
  // page (and its loading skeleton) never appears. The address becomes /followed-cams/ and the
  // browser's back button returns to where you were.
  function armBackTrap() {
    let from = null;
    try { from = sessionStorage.getItem('cbc:fromApp'); sessionStorage.removeItem('cbc:fromApp'); } catch (e) { return; }
    if (!from || !settings.followingHome) return;
    const here = location.pathname + location.search;
    if (from !== here && from !== location.pathname) return;
    if (!(roomName() || isMessagesPath())) return;
    // Give the site a moment to set up its own history first, then add one entry on top of it.
    setTimeout(() => {
      if (location.pathname + location.search !== here) return;
      try {
        history.replaceState(Object.assign({}, history.state, { cbcBase: true }), '');
        history.pushState({ cbcTop: true }, '', here);
      } catch (e) { /* ignore */ }
    }, 600);
  }

  function goHome(tab, opts = {}) {
    if (!settings.followingHome) { go('/followed-cams/'); return; }
    closeSettings(true);
    // On a room/DM opened from our screens, step back onto the entry that shows home (no extra history).
    if (history.state && history.state.cbcTop && !opts.replace) {
      try { sessionStorage.setItem('cbc:fromTab', tab || (typeof homeTab === 'string' ? homeTab : 'following')); } catch (e) { /* ignore */ }
      history.back();
      return;
    }
    if (location.pathname !== '/followed-cams/' || location.search) {
      // replace: used when the current page should not stay in history (the inbox redirect), so Back can't loop.
      try { history[opts.replace ? 'replaceState' : 'pushState']({ cbcHome: true }, '', '/followed-cams/'); } catch (e) { go('/followed-cams/'); return; }
    }
    if (tab === 'dms' || tab === 'following') patchSettings({ homeTab: tab });
    checkUrl();
    applyMode();
    if (tab && homeEl) setTab(tab);
  }

  // ---------- discreet tab title ----------
  let settingTitle = false;
  function applyTitle() {
    if (!settings.safeTitle || settingTitle || root.classList.contains('cbc-decoyed')) return; // the clock screen keeps its own title
    const person = currentPerson();
    const base = person ? 'Chat · ' + showName(person) : root.classList.contains('cbc-msgs') ? 'Messages' : 'Chat';
    const unread = (typeof dms !== 'undefined' && dms.threads) ? dms.threads.filter((t) => t.unread).length : 0;
    const want = (unread ? `(${unread}) ` : '') + base;
    if (document.title !== want) {
      settingTitle = true;
      document.title = want;
      settingTitle = false;
    }
  }

  // ---------- browser notifications ----------
  // Alerts for chosen people coming online, and optionally new DMs. They only run while a
  // Chaturbate tab is open, and say "Chat" plus the nickname, nothing explicit.
  let alertList = {}; // lowercase username -> true
  let alertState = { online: null, lastDm: 0 }; // who was online at the last check; newest DM already alerted
  const canNotify = () => typeof Notification !== 'undefined';
  const alertsReady = () => canNotify() && settings.notifyOn && Notification.permission === 'granted';

  async function enableNotifications() {
    if (!canNotify()) { toast("This browser doesn't support notifications here."); return false; }
    let perm = Notification.permission;
    if (perm === 'default') perm = await Notification.requestPermission();
    if (perm !== 'granted') {
      toast('Notifications are blocked for this site. Allow them in the browser\'s site settings, then try again.');
      await updateSettings({ notifyOn: false });
      return false;
    }
    // Android Chrome-based browsers allow the permission but can't show notifications from a page.
    try { new Notification('Chat', { body: 'Notifications are on.', tag: 'cbc-test', silent: true }); }
    catch (e) {
      toast("This browser can't show notifications from the site (common on Android Chrome, Brave and Edge). Try Firefox, or use a computer.");
      await updateSettings({ notifyOn: false });
      return false;
    }
    await updateSettings({ notifyOn: true });
    return true;
  }

  async function toggleAlert(name) {
    const key = name.toLowerCase();
    if (alertList[key]) delete alertList[key];
    else {
      if (!alertsReady() && !(await enableNotifications())) return;
      alertList[key] = true;
    }
    await store.set('alertList', alertList);
    toast(alertList[key] ? `You'll get a notification when ${showName(name)} comes online.` : `Notifications off for ${showName(name)}.`);
  }

  // Quiet hours: no notifications between two times (works across midnight, e.g. 23:00 → 08:00).
  function inQuietHours() {
    if (!settings.quietOn) return false;
    const toMin = (s) => { const [h, m] = String(s || '0:0').split(':').map(Number); return (h || 0) * 60 + (m || 0); };
    const now = new Date(); const cur = now.getHours() * 60 + now.getMinutes();
    const a = toMin(settings.quietFrom); const b = toMin(settings.quietTo);
    return a <= b ? cur >= a && cur < b : cur >= a || cur < b;
  }
  function notify(body, url, tag, plain) {
    if (!alertsReady() || inQuietHours()) return;
    try {
      const n = new Notification('Chat', { body: settings.plainNotify && plain ? plain : body, tag, silent: false });
      n.onclick = () => { window.focus(); go(url); n.close(); };
    } catch (e) { /* some browsers only allow notifications from a service worker */ }
  }

  async function checkOnlineAlerts(onlineNames) {
    const now = new Set(onlineNames.map((n) => n.toLowerCase()));
    // Only compare with a recent list. An old one (from yesterday, say) would make everyone who is
    // online now look like they just arrived: a burst of alerts and wrong times in Online history.
    const recent = !!alertState.online && Date.now() - (Number(alertState.at) || 0) < 15 * 60000;
    const before = recent ? new Set(alertState.online) : null;
    if (before && alertsReady()) {
      for (const name of onlineNames) {
        const key = name.toLowerCase();
        if (alertList[key] && !before.has(key)) notify(`${showName(name)} is online`, `/${name}/`, 'cbc-online-' + key, 'Someone is online');
      }
    }
    recordOnline(before, now);
    alertState.online = [...now];
    alertState.at = Date.now();
    await store.set('alertState', alertState);
  }

  async function alertTick() {
    if (!alertsReady()) return;
    try {
      // Re-read shared state so several open tabs don't repeat the same alert.
      alertState = { ...alertState, ...(await store.get('alertState', {})) };
      if (Object.keys(alertList).length && !root.classList.contains('cbc-home')) {
        let res = await fetchRooms('follow=true', false);
        if (res.unfiltered) { try { res = await fetchRooms('follow=true', true); } catch (e) { /* keep first */ } }
        await checkOnlineAlerts(res.list.map((r) => r.name));
      }
      if (settings.notifyDms) {
        const data = await getJSON('/api/messaging/threads/?offset=0&limit=20');
        const me = (account.name || '').toLowerCase();
        const fresh = (data.threads || []).map((t) => ({ name: (t.other_user || {}).username, time: (Number(t.created_at) || 0) * 1000, unread: Number(t.num_unread) || 0, from: String(t.from_user || '').toLowerCase() }))
          .filter((t) => t.name && t.unread && t.from !== me && t.time > alertState.lastDm);
        if (alertState.lastDm) fresh.filter((t) => !dmPref(t.name).muted).forEach((t) => notify(`New message from ${showName(t.name)}`, dmUrl(t.name), 'cbc-dm-' + t.name.toLowerCase(), 'New message'));
        const newest = Math.max(alertState.lastDm, ...(data.threads || []).map((t) => (Number(t.created_at) || 0) * 1000));
        if (newest !== alertState.lastDm) { alertState.lastDm = newest; await store.set('alertState', alertState); }
      }
    } catch (e) { /* try again next time */ }
  }

  // ---------- your own groups ----------
  let groups = {}; // group name -> [lowercase usernames]
  let homeFilter = 'all'; // 'all' | 'fav' | 'g:<name>'
  const inGroup = (g, n) => (groups[g] || []).includes(String(n).toLowerCase());
  async function saveGroups() { await store.set('groups', groups); renderHome(); }
  const passesFilter = (n) => homeFilter === 'all' || (homeFilter === 'fav' ? isFav(n) : inGroup(homeFilter.slice(2), n));

  // ---------- block / unblock (Chaturbate's ignore list) ----------
  let blocked = null; // Set of lowercase usernames, loaded on demand
  async function loadBlocked(force) {
    if (blocked && !force) return blocked;
    try { const d = await getJSON('/api/ts/chat/ignored-users/'); blocked = new Set((d.users || []).map((u) => String(u.username || u).toLowerCase())); }
    catch (e) { blocked = blocked || new Set(); }
    return blocked;
  }
  const isBlocked = (n) => !!(blocked && blocked.has(String(n).toLowerCase()));
  async function setBlocked(n, on) {
    try {
      let r;
      if (on) { const form = new FormData(); form.append('username', n); form.append('csrfmiddlewaretoken', getCookie('csrftoken')); r = await request('POST', '/api/ts/chat/ignored-users/', { body: form }); }
      else r = await request('DELETE', `/api/ts/chat/ignored-users/?username=${encodeURIComponent(n)}`);
      if (!r.ok) throw new Error('HTTP ' + r.status);
      await loadBlocked(true);
      if (on) blocked.add(n.toLowerCase()); else blocked.delete(n.toLowerCase());
      toast(on ? `${showName(n)} is blocked. You won't see their messages.` : `${showName(n)} is unblocked.`);
      renderHome();
      return true;
    } catch (e) { toast(on ? "Couldn't block right now." : "Couldn't unblock right now."); return false; }
  }

  // ---------- online history ----------
  // Recorded from what this app sees while it's open: who came online / went offline, and when.
  let onlineLog = []; // [{ u, on, t }]
  function recordOnline(before, now) {
    if (!before) return;
    const t = Date.now();
    for (const u of now) if (!before.has(u)) onlineLog.push({ u, on: true, t });
    for (const u of before) if (!now.has(u)) onlineLog.push({ u, on: false, t });
    const weekAgo = t - 7 * 86400000;
    onlineLog = onlineLog.filter((x) => x.t > weekAgo).slice(-600);
    store.set('onlineLog', onlineLog);
  }
  function lastSeenText(n) {
    const k = String(n).toLowerCase();
    const mine = onlineLog.filter((x) => x.u === k);
    if (!mine.length) return '';
    const last = mine[mine.length - 1];
    const when = (ms) => `${dayLabel(ms)} ${new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    if (last.on) return `Online since ${when(last.t)}`;
    const start = [...mine].reverse().find((x) => x.on && x.t < last.t);
    return start ? `Last online ${when(start.t)} – ${new Date(last.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : `Went offline ${when(last.t)}`;
  }

  // ---------- mute and archive conversations ----------
  let dmPrefs = {}; // lowercase username -> { muted, archivedAt }
  const dmPref = (n) => dmPrefs[String(n || '').toLowerCase()] || {};
  async function setDmPref(n, patch) {
    const k = String(n).toLowerCase();
    dmPrefs[k] = { ...dmPref(n), ...patch };
    if (!dmPrefs[k].muted && !dmPrefs[k].archivedAt && !dmPrefs[k].pinnedAt) delete dmPrefs[k];
    await store.set('dmPrefs', dmPrefs);
    renderHome();
  }
  // Archived chats come back when a newer message arrives.
  const isArchived = (t) => { const a = dmPref(t.name).archivedAt; return !!a && !(t.time > a); };
  let showArchived = false;

  // ---------- favourites (your friends group) ----------
  let favs = {}; // lowercase username -> true
  const isFav = (n) => !!favs[String(n || '').toLowerCase()];
  async function toggleFav(n) {
    const k = String(n).toLowerCase();
    if (favs[k]) delete favs[k]; else favs[k] = true;
    await store.set('favs', favs);
    renderHome();
    toast(favs[k] ? `${showName(n)} added to favourites.` : `${showName(n)} removed from favourites.`);
  }

  // ---------- private notes ----------
  // Saved to your Chaturbate notes (/api/notes/for_user/<name>/), with a copy on this device so
  // they still show if the site's notes can't be reached.
  let localNotes = {};
  const noteCache = {};
  async function getNote(n) {
    const k = String(n).toLowerCase();
    if (noteCache[k] !== undefined) return noteCache[k];
    try {
      const data = await getJSON(`/api/notes/for_user/${encodeURIComponent(n)}/`);
      noteCache[k] = typeof data.text === 'string' ? data.text : (localNotes[k] || '');
    } catch (e) { noteCache[k] = localNotes[k] || ''; }
    return noteCache[k];
  }
  async function saveNote(n, text) {
    const k = String(n).toLowerCase();
    text = text.trim();
    noteCache[k] = text;
    if (text) localNotes[k] = text; else delete localNotes[k];
    await store.set('notes', localNotes);
    let synced = false;
    try {
      let r = await request('POST', `/api/notes/for_user/${encodeURIComponent(n)}/`, { json: { text } });
      if (!r.ok) { const form = new FormData(); form.append('text', text); form.append('csrfmiddlewaretoken', getCookie('csrftoken')); r = await request('POST', `/api/notes/for_user/${encodeURIComponent(n)}/`, { body: form }); }
      synced = r.ok;
    } catch (e) { /* kept on this device */ }
    return synced;
  }

  // The ⋯ menu next to a person: nickname, favourite, notes, online alerts, profile.
  function moreMenu(name) {
    const close = () => wrap.remove();
    const choice = (label, sub, fn) => el('button', { class: 'cbc-btn', onclick: () => { close(); fn(); } }, label, sub ? el('small', {}, sub) : null);
    const on = !!alertList[name.toLowerCase()];
    const noteChoice = choice('📝 Notes', 'Loading…', () => openSettings('notes', name));
    const blockChoice = choice(isBlocked(name) ? '✅ Unblock' : '🚫 Block', isBlocked(name) ? 'Show their messages again.' : "Uses Chaturbate's ignore list.", () => {
      if (isBlocked(name)) setBlocked(name, false);
      else confirmDialog(`Block ${showName(name)}?`, "You won't see their messages or DMs. They aren't told. You can unblock them in Settings → Blocked people.", 'Block', () => setBlocked(name, true));
    });
    loadBlocked().then(() => { const b = blockChoice; if (isBlocked(name)) { b.firstChild.textContent = '✅ Unblock'; b.querySelector('small').textContent = 'Show their messages again.'; } });
    getNote(name).then((t) => { const sub = noteChoice.querySelector('small'); if (sub) sub.textContent = t ? (t.length > 70 ? t.slice(0, 70) + '…' : t) : 'Add a private note. Only you see it.'; });
    const wrap = el('div', { id: 'cbc-dialog-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
      el('div', { id: 'cbc-dialog' }, el('h3', {}, showName(name)), nicks[name.toLowerCase()] ? el('div', { style: 'color:var(--cbc-dim); font-size:14px' }, name) : null,
        el('div', { class: 'cbc-choices' },
          choice(nicks[name.toLowerCase()] ? 'Change nickname' : 'Set nickname', nicks[name.toLowerCase()] ? `Now: ${nicks[name.toLowerCase()]}` : 'Only you see it.', () => openSettings('nickEdit', name)),
          choice(isFav(name) ? '★ Remove from favourites' : '☆ Add to favourites', isFav(name) ? 'Shown at the top of Following and DMs.' : 'Pin them to the top of Following and DMs.', () => toggleFav(name)),
          noteChoice,
          choice(dmPref(name).muted ? '🔔 Unmute chat' : '🔇 Mute chat', dmPref(name).muted ? 'Notifications for their messages are off.' : 'No notifications for their messages.', () => setDmPref(name, { muted: !dmPref(name).muted })),
          choice(dmPref(name).pinnedAt ? '📌 Unpin chat' : '📌 Pin chat', dmPref(name).pinnedAt ? 'Stays at the top of DMs.' : 'Keep this chat at the top of DMs.', () => setDmPref(name, dmPref(name).pinnedAt ? { pinnedAt: 0 } : { pinnedAt: Date.now(), archivedAt: 0 })),
          choice(dmPref(name).archivedAt ? '📤 Unarchive chat' : '🗄 Archive chat', dmPref(name).archivedAt ? 'Back in your DMs list.' : 'Hide it from DMs until they message again.', () => setDmPref(name, { archivedAt: dmPref(name).archivedAt ? 0 : Date.now() })),
          choice(on ? '🔔 Notifications: On' : '🔕 Notifications: Off', on ? 'Tap to stop alerts when they come online.' : 'Get a browser notification when they come online.', () => toggleAlert(name)),
          choice('🏷 Groups', Object.keys(groups).filter((g) => inGroup(g, name)).join(', ') || 'Add them to your own groups.', () => openSettings('personGroups', name)),
          blockChoice,
          choice('Profile', lastSeenText(name) || null, () => openSettings('profile', name)),
          el('button', { class: 'cbc-btn', 'data-cbc-cancel': '', onclick: close }, 'Cancel'))));
    openDialog(wrap);
  }

  // ---------- dialogs ----------
  // Only one dialog at a time: a new one replaces any that's open.
  function openDialog(wrap, onCancel) {
    const old = document.getElementById('cbc-dialog-wrap');
    if (old) { if (old.cbcCancel) old.cbcCancel(); else old.remove(); }
    wrap.cbcCancel = onCancel || (() => wrap.remove());
    document.body.append(wrap);
  }
  function confirmDialog(title, text, okLabel, onOk, onCancel) {
    const close = () => wrap.remove();
    const cancel = () => { close(); if (onCancel) onCancel(); };
    const wrap = el('div', { id: 'cbc-dialog-wrap', onclick: (e) => { if (e.target === wrap) cancel(); } },
      el('div', { id: 'cbc-dialog' }, el('h3', {}, title), el('div', {}, text),
        el('div', { class: 'cbc-row-btns' },
          el('button', { class: 'cbc-btn', 'data-cbc-cancel': '', onclick: cancel }, 'Cancel'),
          el('button', { class: 'cbc-btn cbc-acc', onclick: () => { close(); onOk(); } }, okLabel))));
    openDialog(wrap, cancel);
  }

  // ---------- settings page ----------
  // One full-screen page with its own back stack: main → nicknames, backup, profile, edit profile…
  let settingsEl = null;
  let stack = [];

  // inTab: shown inside the home screen's Settings tab (tabs stay visible) instead of over everything.
  function openSettings(view = 'main', arg, inTab = false) {
    if (settingsEl && settingsEl.classList.contains('cbc-in-tab') !== inTab) closeSettings(true);
    if (!settingsEl) {
      settingsEl = el('div', { id: 'cbc-settings', class: inTab ? 'cbc-in-tab' : '' },
        el('div', { class: 'cbc-s-head' }), el('div', { class: 'cbc-s-body' }, el('div', { class: 'cbc-s-wrap' })));
      document.body.append(settingsEl);
      onSwipeRight(settingsEl, () => { if (stack.length > 1) popView(); else if (!settingsEl.classList.contains('cbc-in-tab')) closeSettings(); });
    }
    // A page opened directly (profile, nickname…) closes back to where you were.
    stack = [{ view, arg }];
    renderSettings();
  }
  function pushView(view, arg) { stack.push({ view, arg }); renderSettings(); }
  function popView() { stack.pop(); if (!stack.length) closeSettings(); else renderSettings(); }
  function closeSettings(force) {
    // In the Settings tab, "closing" a sub-page returns to the main settings list.
    if (!force && settingsEl && settingsEl.classList.contains('cbc-in-tab') && homeTab === 'settings' && root.classList.contains('cbc-home') && stack.length > 1) {
      stack = [stack[0]];
      renderSettings();
      return;
    }
    if (settingsEl) { settingsEl.remove(); settingsEl = null; stack = []; }
  }

  const VIEWS = {};
  function renderSettings() {
    if (!settingsEl) return;
    const { view, arg } = stack[stack.length - 1];
    const def = VIEWS[view];
    const head = settingsEl.querySelector('.cbc-s-head');
    const body = settingsEl.querySelector('.cbc-s-wrap');
    head.textContent = '';
    body.textContent = '';
    settingsEl.classList.toggle('cbc-at-main', stack.length === 1);
    head.append(...[
      el('button', { class: 'cbc-btn', onclick: stack.length > 1 ? () => popView() : () => closeSettings() }, stack.length > 1 ? '‹ Back' : '✕'),
      el('div', { class: 'cbc-grow' }, def.title(arg)),
      stack.length > 1 ? el('button', { class: 'cbc-btn', onclick: () => closeSettings() }, 'Done') : null].filter(Boolean));
    def.render(body, arg);
    settingsEl.querySelector('.cbc-s-body').scrollTop = 0;
  }

  const group = (title, ...items) => [title ? el('div', { class: 'cbc-gtitle' }, title) : null, el('div', { class: 'cbc-group' }, ...items)].filter(Boolean);
  const note = (text) => el('div', { class: 'cbc-gnote' }, text);
  const item = (label, { desc, value, onclick, red, right } = {}) =>
    el(onclick ? 'button' : 'div', { class: 'cbc-item' + (onclick ? '' : ' cbc-static') + (red ? ' cbc-red' : ''), onclick },
      el('div', { class: 'cbc-grow' }, label, desc ? el('div', { class: 'cbc-desc' }, desc) : null),
      value != null ? el('span', { class: 'cbc-val' }, value) : null,
      right || (onclick ? el('span', { class: 'cbc-chev' }, '›') : null));
  const toggleItem = (key, label, desc, invert) => {
    const input = el('input', { type: 'checkbox', class: 'cbc-switch', checked: invert ? !settings[key] : !!settings[key],
      onchange: (e) => {
        const value = invert ? !e.target.checked : e.target.checked;
        if (key === 'privacy') setPrivacy(value, () => { e.target.checked = !e.target.checked; });
        else updateSettings({ [key]: value });
      } });
    return el('label', { class: 'cbc-item' }, el('div', { class: 'cbc-grow' }, label, desc ? el('div', { class: 'cbc-desc' }, desc) : null), input);
  };
  const segItem = (key, label, options) => {
    const seg = el('div', { class: 'cbc-seg' });
    for (const [value, text] of options) {
      seg.append(el('button', { class: String(settings[key]) === String(value) ? 'cbc-on' : '',
        onclick: async () => { await updateSettings({ [key]: value }); renderSettings(); } }, text));
    }
    return el('div', { class: 'cbc-item cbc-static' }, el('div', { class: 'cbc-grow' }, label), seg);
  };

  VIEWS.main = {
    title: () => 'Settings',
    render(body) {
      readAccountFromPage();
      // Account card
      const card = el('div', { class: 'cbc-group' });
      const sub = (text) => el('div', { style: 'color:var(--cbc-dim);font-size:13px' }, text);
      if (account.auth) {
        // Logged in — even if the username couldn't be read, you get Log out, never Log in.
        const n = account.name;
        card.append(
          el('div', { class: 'cbc-account' }, avatar(n || '?'),
            el('div', {}, el('div', { class: 'cbc-who' }, n ? showName(n) : 'Logged in'), sub(n ? (nicks[n.toLowerCase()] ? n + ' · logged in' : 'Logged in') : 'Your account'))),
          el('div', { class: 'cbc-actions' },
            n ? el('button', { class: 'cbc-btn', onclick: () => pushView('profile', n) }, 'My profile') : null,
            el('button', { class: 'cbc-btn', onclick: () => pushView('editProfile') }, 'Edit profile'),
            el('button', { class: 'cbc-btn cbc-danger', onclick: logout }, 'Log out')));
      } else if (account.auth === false) {
        card.append(
          el('div', { class: 'cbc-account' }, el('span', { class: 'cbc-av', style: 'background:var(--cbc-border)' }, '?'),
            el('div', {}, el('div', { class: 'cbc-who' }, 'Not logged in'), sub("You log in on Chaturbate's own page. The script never sees your password."))),
          el('div', { class: 'cbc-actions' }, el('button', { class: 'cbc-btn cbc-acc', onclick: login }, 'Log in')));
      } else if (account.checked && account.checkFailed) {
        card.append(
          el('div', { class: 'cbc-account' }, el('span', { class: 'cbc-av', style: 'background:var(--cbc-border)' }, '!'),
            el('div', {}, el('div', { class: 'cbc-who' }, "Couldn't check your login"), sub('Check your connection, or log in again.'))),
          el('div', { class: 'cbc-actions' },
            el('button', { class: 'cbc-btn', onclick: async () => { account.checked = false; renderSettings(); await checkSession(); if (settingsEl) renderSettings(); } }, 'Try again'),
            el('button', { class: 'cbc-btn cbc-acc', onclick: login }, 'Log in')));
      } else {
        card.append(el('div', { class: 'cbc-account' }, el('span', { class: 'cbc-av', style: 'background:var(--cbc-border)' }, '…'),
          el('div', {}, el('div', { class: 'cbc-who' }, 'Checking your login…'))));
        checkSession().then(() => { if (settingsEl && stack.length === 1) renderSettings(); });
      }
      body.append(card);

      // Settings for the page you're on
      const room = root.classList.contains('cbc-app') ? roomName() : '';
      const dmUser = root.classList.contains('cbc-msgs') ? msgUser() : '';
      if (dmUser) {
        body.append(...group(`This conversation · ${showName(dmUser)}`,
          item(`${showName(dmUser)}'s profile`, { onclick: () => pushView('profile', dmUser) }),
          item('Nickname', { value: nicks[dmUser.toLowerCase()] || 'None', onclick: () => pushView('nickEdit', dmUser) }),
          segItem('chatFont', 'Text size', [[13, 'S'], [15, 'M'], [17, 'L'], [20, 'XL']]),
          item('Listen to their room', { desc: 'Opens their room with sound only, video hidden.', onclick: () => { closeSettings(); setWatching(''); setListening(dmUser, true); goApp(`/${dmUser}/`); } }),
          item('Open their room', { desc: 'Video starts off. Tap Video at the top to watch.', onclick: () => { closeSettings(); watchRoom(dmUser); } }),
          item('Search this chat', { onclick: () => { closeSettings(); dm.el && dm.el.querySelector('.cbc-dm-search-toggle').click(); } }),
          item(dm.translate ? 'Stop translating' : 'Translate this chat', { desc: 'Shows a translation under their messages.', onclick: () => { dm.translate = !dm.translate; closeSettings(); dm.sig = ''; renderDm('keep'); if (dm.translate) translateDm(); } }),
          item(dmPref(dmUser).muted ? 'Unmute chat' : 'Mute chat', { onclick: async () => { await setDmPref(dmUser, { muted: !dmPref(dmUser).muted }); renderSettings(); } }),
          item(dmPref(dmUser).pinnedAt ? 'Unpin chat' : 'Pin chat', { desc: 'Pinned chats stay at the top of DMs.', onclick: async () => { await setDmPref(dmUser, dmPref(dmUser).pinnedAt ? { pinnedAt: 0 } : { pinnedAt: Date.now(), archivedAt: 0 }); renderSettings(); } }),
          item('Export chat', { desc: 'Saves the whole conversation as a text file.', onclick: () => { closeSettings(); exportDm(); } }),
          item('Open their room chat', { onclick: () => go(`/${dmUser}/`) }),
          item('All messages', { onclick: () => go(inboxUrl()) })));
      } else if (root.classList.contains('cbc-msgs')) {
        body.append(...group('This page · Messages',
          segItem('chatFont', 'Text size', [[13, 'S'], [15, 'M'], [17, 'L'], [20, 'XL']]),
          item('Go to Following', { onclick: () => goHome('following') })));
      } else if (room) {
        const panelSettings = document.getElementById('settings-tab-default');
        body.append(...group(`This chat · ${showName(room)}`,
          item(`${showName(room)}'s profile`, { onclick: () => pushView('profile', room) }),
          item('👥 Viewers', { desc: 'Everyone in this room right now.', onclick: () => pushView('viewers', room) }),
          item('Nickname', { value: nicks[room.toLowerCase()] || 'None', onclick: () => pushView('nickEdit', room) }),
          segItem('chatFont', 'Text size', [[13, 'S'], [15, 'M'], [17, 'L'], [20, 'XL']]),
          item(audioOn() && !videoOn() ? '🎧 Stop listening' : '🎧 Listen (audio only)', { desc: 'Sound on, video hidden, for this room only.', onclick: () => { closeSettings(); toggleListen(); } }),
          toggleItem('roomFilter', 'Only mentions & friends', 'Hides everything except messages that mention you or come from favourites.'),
          toggleItem('peekBlur', 'Privacy blur', 'Blurs the screen after a few seconds without a touch. Tap to clear.'),
          toggleItem('hideChatImages', 'Hide pictures & GIFs in chat'),
          toggleItem('hideNotices', 'Hide app notices', 'Tip menus, goal boards, bots.'),
          toggleItem('publicMode', 'Public mode', 'Looks like an ordinary group chat. Turn off to see the room as it is.'),
          item('Choose what Public mode hides', { onclick: () => pushView('publicMode') }),
          document.querySelector('[data-testid="send-tip-button"]') ? item('Send a tip', { onclick: () => { closeSettings(); const b = document.querySelector('[data-testid="send-tip-button"]'); if (b) b.click(); } }) : null,
          toggleItem('privacy', 'Show video everywhere', 'Keeps video and pictures on across the site until you turn this off.', true),
          panelSettings ? item('Chat settings', { desc: "Chaturbate's own options: font, colors, emoticons, sounds, ignored users.",
            onclick: () => { closeSettings(); panelSettings.click(); } }) : null));
      } else if (root.classList.contains('cbc-home')) {
        body.append(...group('This page · Following',
          segItem('followSort', 'Sort online people', [['name', 'Name'], ['viewers', 'Most watched']]),
          toggleItem('showOffline', 'Show offline people'),
          item('Refresh lists', { onclick: () => { loadFollowing(true); loadDms(true); } })));
      } else {
        body.append(...group('This page',
          item('Go to Following', { onclick: () => goHome('following') })));
      }

      // Look: theme picker
      const swatches = el('div', { class: 'cbc-themes' });
      for (const [key, label, a, b, bg] of [['midnight', 'Midnight', '#7c5cff', '#b45cff', '#0f1020'], ['ocean', 'Ocean', '#14a8c9', '#3a7bff', '#0b1418'],
        ['graphite', 'Graphite', '#0a84ff', '#0a84ff', '#111113'], ['light', 'Light', '#5b5bf0', '#8a5cf6', '#f5f6fb'], ['auto', 'Auto', '#f5f6fb', '#0f1020', '#7c5cff']]) {
        swatches.append(el('button', { class: 'cbc-theme' + ((settings.theme || 'midnight') === key ? ' cbc-on' : ''), onclick: async () => { await updateSettings({ theme: key }); renderSettings(); } },
          el('span', { class: 'cbc-swatch', style: `background:linear-gradient(135deg, ${a}, ${b}); box-shadow:0 0 0 4px ${bg}` }), label));
      }
      body.append(...group('Look', swatches));

      // App settings
      body.append(...group('App',
        toggleItem('followingHome', 'Start on Following', 'The home page shows only the people you follow.'),
        toggleItem('msgMode', 'Full-screen Messages', 'The Messages page fills the screen.'),
        toggleItem('customDm', 'Our own DM screen', 'Conversations drawn by this app. Turn off to use Chaturbate\'s DM (in our colors).'),
        toggleItem('sidebar', 'Two panes on wide screens', 'On a computer, your Following and DMs list stays on the left while rooms and chats open on the right.'),
        toggleItem('dmStyle', 'Our DM design', 'Chat bubbles and colors in this app\'s style instead of Chaturbate\'s.'),
        toggleItem('roomStyle', 'Our room chat design', 'Room chat in this app\'s style instead of Chaturbate\'s.'),
        toggleItem('swipeReply', 'Swipe to reply', 'In rooms, swipe a message to the right (or press ↩ on a computer) to start your reply with @their name.'),
        toggleItem('newLine', 'New-messages line', 'When you\'ve scrolled up, shows where the new messages start and a button to jump down to them.'),
        toggleItem('hideChatImages', 'Hide pictures & GIFs in chat', 'Removes custom emoticons, GIFs and banners. Regular emoji stay.'),
        toggleItem('hideNotices', 'Hide app notices', 'Hides tip menus, goal boards and bot messages in rooms. Some room announcements use the same style and may be hidden too.'),
        toggleItem('hideTips', 'Hide tip and token buttons', 'Removes tip buttons in rooms and the token button in DMs.'),
        toggleItem('appMode', 'Chat-only rooms', 'Rooms open as a full-screen chat.'),
        toggleItem('privacy', 'Hide video & pictures'),
        toggleItem('showEmotes', 'Show emoticon pictures', 'Custom emoticons can be explicit.'),
        toggleItem('safeTitle', 'Discreet tab title & icon', 'The tab says "Chat" with a chat-bubble icon. "Add to Home screen" saves it as "Chat" too.'),
        toggleItem('discreetLogin', 'Plain pages', "Our own plain screens for sign in, password reset, signed out, page not found and My collection."),
        item('Nicknames', { value: String(Object.keys(nicks).length), onclick: () => pushView('nicknames') }),
        item('Accounts', { value: String(accounts.length), desc: 'Switch between your accounts.', onclick: () => { closeSettings(true); accountMenu(); } }),
        item('Keyboard shortcuts', { desc: 'On a computer.', onclick: showShortcuts }),
        item('Groups', { value: String(Object.keys(groups).length), onclick: () => pushView('groups') }),
        item('Blocked people', { onclick: () => pushView('blocked') }),
        item('Online history', { desc: 'Who came online and when (while this app was open).', onclick: () => pushView('history') }),
        item('Quick replies', { value: String((settings.quickReplies || []).length), onclick: () => pushView('quickReplies') }),
        item('Backup & move to another device', { onclick: () => pushView('backup') })));

      // Chaturbate account settings
      const loggedIn = !!account.auth;
      body.append(...group('Chaturbate account',
        item('Edit profile', { desc: 'About me, location, languages, wish list and more.', onclick: loggedIn ? () => pushView('editProfile') : login }),
        item('Change password', { onclick: () => go('/auth/password_change/') }),
        item('My collection', { desc: 'Photos, videos and shows you bought, as a plain list.', onclick: () => go('/my_collection/photo_videos/') }),
        item('Change email', { onclick: () => go('/accounts/change_email') }),
        item('Followers', { desc: 'People who follow you (opens the site page).', onclick: () => go('/accounts/followers/') }),
        loggedIn ? item('Log out', { red: true, onclick: logout, right: el('span') }) : item('Log in', { onclick: login })));
      body.append(note('Password, email and followers open on the normal site, with video and pictures still hidden.'));

      const alertNames = Object.keys(alertList).sort();
      const master = el('input', { type: 'checkbox', class: 'cbc-switch', checked: alertsReady(),
        onchange: async (e) => { if (e.target.checked) await enableNotifications(); else await updateSettings({ notifyOn: false }); renderSettings(); } });
      body.append(...group('Privacy',
        item('Public mode', { desc: 'Choose what rooms and lists show, so the app reads like an ordinary chat.', value: publicOn() ? 'On' : 'Off', onclick: () => pushView('publicMode') }),
        item('Video', { desc: 'How the video hides, and the site\'s own player buttons.', onclick: () => pushView('videoPrefs') }),
        toggleItem('quickHide', 'Quick hide', 'Double-tap the top bar to cover the screen with a clock. Double-tap again to come back.'),
        toggleItem('shakeHide', 'Shake to hide', 'Shake the phone to do the same.'),
        toggleItem('peekBlur', 'Privacy blur', 'Blurs the screen when you haven\'t touched it for a few seconds, so someone glancing over can\'t read it. Tap to clear.'),
        settings.peekBlur ? segItem('peekAfter', 'Blur after', [[5, '5 s'], [10, '10 s'], [30, '30 s'], [60, '1 min']]) : null,
        toggleItem('hidePreviews', 'Hide message previews', 'The DMs list shows "New message" instead of the text.'),
        toggleItem('hideOnLeave', 'Hide in app switcher', 'The screen goes blank when you leave, so the recent-apps preview shows nothing.'),
        item(settings.pinHash ? 'Change PIN' : 'App lock (PIN)', { desc: settings.pinHash ? 'App lock is on.' : 'Ask for a 4-digit PIN when the app opens.', onclick: () => pushView('pin') }),
        settings.pinHash ? segItem('lockAfter', 'Lock after', [[0, 'Always'], [1, '1 min'], [5, '5 min'], [15, '15 min']]) : null,
        settings.pinHash ? item('Turn off app lock', { red: true, right: el('span'), onclick: () => confirmDialog('Turn off app lock?', 'The app will open without a PIN.', 'Turn off', async () => { await updateSettings({ pinHash: '' }); renderSettings(); }) }) : null,
        item('Hide screen now', { onclick: () => { closeSettings(true); showDecoy(); } })));
      body.append(note('The PIN stops casual snooping on your phone. Anyone who can turn off the userscript can still see the site.'));

      body.append(...group('Notifications',
        el('label', { class: 'cbc-item' }, el('div', { class: 'cbc-grow' }, 'Browser notifications',
          el('div', { class: 'cbc-desc' }, canNotify() ? (Notification.permission === 'denied' ? 'Blocked in this browser. Allow notifications for chaturbate.com in site settings.' : 'Only while a Chaturbate tab is open.') : 'Not supported in this browser.')), master),
        toggleItem('notifyDms', 'New DMs', 'Notify when someone sends you a message.'),
        toggleItem('plainNotify', 'Plain notifications', 'Just "New message" or "Someone is online", with no names.'),
        toggleItem('quietOn', 'Quiet hours', 'No notifications during these hours.'),
        settings.quietOn ? el('div', { class: 'cbc-item cbc-static' }, el('div', { class: 'cbc-grow' }, 'From'),
          el('input', { type: 'time', class: 'cbc-input', style: 'width:auto', value: settings.quietFrom, onchange: (e) => updateSettings({ quietFrom: e.target.value }) }),
          el('span', { style: 'color:var(--cbc-dim)' }, 'to'),
          el('input', { type: 'time', class: 'cbc-input', style: 'width:auto', value: settings.quietTo, onchange: (e) => updateSettings({ quietTo: e.target.value }) })) : null,
        alertNames.length ? alertNames.map((u) => item(showName(u), { desc: nicks[u] ? u : 'Alerts when they come online', right: el('button', { class: 'cbc-btn', onclick: async (e) => { e.stopPropagation(); await toggleAlert(u); renderSettings(); } }, 'Remove') }))
          : el('div', { class: 'cbc-pad', style: 'color:var(--cbc-dim); font-size:14px' }, 'No one yet. Tap ⋯ next to someone in Following → Notifications.')));
      body.append(note('Notifications only say "Chat" and the nickname. They don\'t work on iPhone, or when the browser is closed.'));

      body.append(...group('About',
        item('Version', { value: VERSION }),
        item('Copy troubleshooting snapshot', { desc: 'Page layout and app state for troubleshooting. No messages, names or pictures.', onclick: () => pushView('snapshot') }),
        item('List diagnostics', { desc: 'Details to share if the Following list looks wrong.', onclick: () => pushView('debug') }),
        item('Use the normal site', { desc: 'Turns off Start on Following and chat-only rooms.', onclick: async () => {
          await updateSettings({ followingHome: false, appMode: false }); closeSettings(); } })));
    },
  };

  // Public mode, part by part. Off = the room exactly as the site shows it.
  VIEWS.publicMode = {
    title: () => 'Public mode',
    render(body) {
      const master = toggleItem('publicMode', 'Public mode', 'One switch for everything below. Off shows rooms exactly as the site does.');
      master.querySelector('input').addEventListener('change', () => setTimeout(renderSettings, 50)); // dims or undims the parts below
      body.append(...group('', master));
      const sub = (key, label, desc) => { const it = toggleItem(key, label, desc); if (!publicOn()) it.style.opacity = '.5'; return it; };
      body.append(...group('In rooms',
        sub('pmLines', 'Hide the site\'s own lines', 'Room rules, "running these apps", the room subject and its #tags, "tipped 25 tokens" lines, tip menus, goal boards and bots. People\'s messages always show.'),
        sub('pmMask', 'Mask explicit words', 'Shows them as f*** in chat, user lists and your DMs. Tap a message to see it as written. Nicknames you set are never masked.'),
        sub('pmTabs', 'Simple phone tabs', 'Only Chat, Private and •••. Hides Tokens, Bio and More Rooms, and moves Tip to ☰ → Send a tip.'),
        sub('pmMoney', 'Hide prices in Private', 'The private show price and Request button, "you must be a supporter" notes, the site\'s warnings and the token button.')));
      body.append(...group('In your lists',
        sub('pmWords', 'Plain wording', '"Active · 37 in chat" instead of "Live · 37 watching", and "Busy" instead of private or group show.')));
      body.append(note(publicOn() ? 'Changes apply straight away. Rooms you have open update as soon as you go back to them.' : 'Public mode is off, so none of these are hiding anything right now.'));
    },
  };
  VIEWS.videoPrefs = {
    title: () => 'Video',
    render(body) {
      body.append(...group('Hiding the video',
        toggleItem('videoTapHide', 'Tap the video to hide it', 'One tap or click on the video hides it and turns the sound off. Off: use Hide at the top, or Esc on a computer.')));
      body.append(...group('The site\'s player',
        toggleItem('siteVideoControls', 'Show the site\'s player buttons (phone)', 'Its own bar for pause, volume and quality, over the bottom of the video. Off: the whole picture shows, and the app\'s 🔊, ⛶ and Hide buttons do the job.')));
      body.append(note('Video always starts off in every room, and showing it always asks first. These switches don\'t change that.'));
    },
  };
  VIEWS.nicknames = {
    title: () => 'Nicknames',
    render(body) {
      collectNames(document.body);
      const userInput = el('input', { type: 'text', class: 'cbc-input', placeholder: 'username', autocapitalize: 'off', autocomplete: 'off', spellcheck: false });
      const nickInput = el('input', { type: 'text', class: 'cbc-input', placeholder: 'shows as…', autocomplete: 'off' });
      const add = async () => { if (await setNick(userInput.value, nickInput.value)) renderSettings(); else userInput.focus(); };
      body.append(...group('Add or change',
        el('div', { class: 'cbc-field' }, el('label', {}, 'Username'), userInput),
        el('div', { class: 'cbc-field' }, el('label', {}, 'Shows as'), nickInput,
          el('div', { class: 'cbc-row-btns' }, el('button', { class: 'cbc-btn cbc-acc', onclick: add }, 'Save')))));
      body.append(note('Only you see nicknames. They replace the name everywhere: lists, chat, notices and titles.'));

      const entries = Object.entries(nicks).sort((a, b) => a[1].localeCompare(b[1]));
      body.append(...group(`Your nicknames · ${entries.length}`,
        entries.length ? entries.map(([u, n]) => item(n, { desc: u, onclick: () => pushView('nickEdit', u) }))
          : el('div', { class: 'cbc-pad', style: 'color:var(--cbc-dim)' }, 'No nicknames yet.')));

      const people = [...seen.values()].reverse();
      if (people.length) {
        body.append(...group('People on this page', el('div', { class: 'cbc-chips' },
          people.map((u) => el('button', { class: 'cbc-chip', onclick: () => pushView('nickEdit', u) }, nicks[u.toLowerCase()] ? `${nicks[u.toLowerCase()]} (${u})` : u)))));
      }
    },
  };

  VIEWS.nickEdit = {
    title: (u) => `Nickname · ${u}`,
    render(body, u) {
      const input = el('input', { type: 'text', class: 'cbc-input', value: nicks[u.toLowerCase()] || '', placeholder: u, autocomplete: 'off' });
      const save = async () => { await setNick(u, input.value); popView(); };
      body.append(...group(null,
        el('div', { class: 'cbc-field' }, el('label', {}, `Show ${u} as`), input,
          el('div', { class: 'cbc-row-btns' },
            el('button', { class: 'cbc-btn cbc-acc', onclick: save }, 'Save'),
            nicks[u.toLowerCase()] ? el('button', { class: 'cbc-btn cbc-danger', onclick: async () => { await setNick(u, ''); popView(); } }, 'Remove') : null))));
      body.append(note('Only you see this.'));
      setTimeout(() => input.focus(), 50);
    },
  };

  VIEWS.backup = {
    title: () => 'Backup & move',
    render(body) {
      const box = el('textarea', { class: 'cbc-input cbc-mono', placeholder: 'Paste a backup here, then tap Import' });
      const msg = el('div');
      const show = (text, good) => { msg.textContent = ''; msg.append(el('div', { class: 'cbc-msg ' + (good ? 'cbc-good' : 'cbc-bad') }, text)); };
      // The sync code is the same backup as one line of letters, easy to paste into a chat with yourself.
      const doExport = async () => {
        const data = { nicknames: nicks, favourites: favs, groups, notes: localNotes, quickReplies: settings.quickReplies, dmPrefs, accounts, alertList, settings: { ...settings, pinHash: '' } };
        box.value = 'CHAT1:' + btoa(unescape(encodeURIComponent(JSON.stringify(data))));
        box.select();
        try { await navigator.clipboard.writeText(box.value); show('Sync code copied. On your other device open Backup & move and tap Paste & import.', true); }
        catch (e) { show('Select the code above and copy it.', true); }
      };
      const doPaste = async () => {
        try { box.value = await navigator.clipboard.readText(); }
        catch (e) { show('Paste the code into the box above, then tap Import.', false); return; }
        doImport();
      };
      const doImport = async () => {
        try {
          const raw = box.value.trim();
          const data = raw.startsWith('CHAT1:') ? JSON.parse(decodeURIComponent(escape(atob(raw.slice(6))))) : JSON.parse(raw);
          const incoming = data.nicknames || data;
          let count = 0;
          for (const [u, n] of Object.entries(incoming)) {
            if (USER_RE.test(u) && typeof n === 'string' && n.trim()) { nicks[u.toLowerCase()] = n.trim(); count++; }
          }
          await saveNicks();
          if (data.favourites && typeof data.favourites === 'object') { favs = { ...favs, ...data.favourites }; await store.set('favs', favs); }
          if (data.groups && typeof data.groups === 'object') { groups = { ...groups, ...data.groups }; await store.set('groups', groups); }
          if (data.notes && typeof data.notes === 'object') { localNotes = { ...localNotes, ...data.notes }; await store.set('notes', localNotes); }
          if (data.dmPrefs && typeof data.dmPrefs === 'object') { dmPrefs = { ...dmPrefs, ...data.dmPrefs }; await store.set('dmPrefs', dmPrefs); }
          if (data.alertList && typeof data.alertList === 'object') { alertList = { ...alertList, ...data.alertList }; await store.set('alertList', alertList); }
          if (Array.isArray(data.accounts)) for (const a of data.accounts) if (a && USER_RE.test(a.name || '')) await rememberAccount(a.name);
          if (data.settings && typeof data.settings === 'object') {
            const { privacy, notifyOn, pinHash, ...rest } = data.settings; // video and notifications are only turned on by you, with a prompt
            await updateSettings({ ...DEFAULTS, ...rest, privacy: settings.privacy, notifyOn: settings.notifyOn, pinHash: settings.pinHash });
          }
          show(`Imported ${count} nickname${count === 1 ? '' : 's'}.`, true);
        } catch (e) { show("That doesn't look like a backup. Copy the whole text from Export.", false); }
      };
      body.append(...group('Sync between devices',
        el('div', { class: 'cbc-pad' }, box, el('div', { class: 'cbc-row-btns' },
          el('button', { class: 'cbc-btn cbc-acc', onclick: doExport }, 'Copy sync code'),
          el('button', { class: 'cbc-btn', onclick: doPaste }, 'Paste & import'),
          el('button', { class: 'cbc-btn', onclick: doImport }, 'Import')))));
      body.append(msg, note('Moves nicknames, favourites, groups, notes, pinned/muted chats, notification picks, saved account names and settings. Never passwords, PIN or video settings. Copy on one device, then Paste & import on the other.'));
    },
  };

  // Troubleshooting snapshot: the page's structure, sizes and our state, with no messages,
  // usernames or pictures, so it can be pasted into a chat safely.
  function buildSnapshot() {
    const names = new Set([account.name, roomName(), msgUser(), ...seen.keys(), ...Object.keys(nicks)].filter(Boolean).map((n) => String(n).toLowerCase()));
    const scrub = (str) => String(str || '').replace(/[a-z0-9_]{3,60}/gi, (w) => (names.has(w.toLowerCase()) ? '<user>' : w));
    const rect = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e);
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), w: Math.round(r.width), h: Math.round(r.height), vis: cs.visibility, disp: cs.display, pos: cs.position, z: cs.zIndex }; };
    const keys = ['#cbc-bar', '#cbc-tabs', '#cbc-home', '#cbc-dm', '#cbc-settings', '#messaging-container', '[data-testid="inbox"]', '[data-testid="dm-input"]', '#ChatTabContainer',
      '#mobile-room-root', '#portrait-contents', '#basePlayer', '#mobileVideoControls', '[data-testid="chat-input"]', '[data-testid="send-button"]', '[data-testid="video-container"]', 'video',
      '#static-header', '#base', '#main', '[data-testid="virtual-list"]'];
    const elements = {};
    for (const k of keys) { const all = [...document.querySelectorAll(k)]; if (all.length) elements[k] = all.slice(0, 3).map(rect); }
    let count = 0;
    const semantic = (c) => c.length < 40 && !/^[A-Za-z0-9_-]{18,22}$/.test(c);
    const outline = (node, depth) => {
      if (count > 450 || depth > 8) return null;
      count++;
      const cs = getComputedStyle(node);
      const label = node.tagName.toLowerCase() + (node.id ? '#' + scrub(node.id) : '') + (node.dataset && node.dataset.testid ? '[' + scrub(node.dataset.testid) + ']' : '')
        + [...node.classList].filter(semantic).slice(0, 3).map((c) => '.' + c).join('')
        + (cs.position === 'fixed' || cs.position === 'absolute' ? ' {' + cs.position + '}' : '') + (cs.display === 'none' ? ' {hidden}' : '');
      const kids = [...node.children].filter((k) => !/^(SCRIPT|STYLE|LINK|META|svg|SVG|PATH|NOSCRIPT)$/.test(k.tagName)).map((k) => outline(k, depth + 1)).filter(Boolean);
      return kids.length ? { [label]: kids } : label;
    };
    const paints = (performance.getEntriesByType && performance.getEntriesByType('paint')) || [];
    const fcp = paints.find((p) => p.name === 'first-contentful-paint') || paints[0];
    return JSON.stringify({
      version: VERSION, when: new Date().toISOString(), browser: navigator.userAgent.replace(/\(([^)]*)\)/, (m, inner) => '(' + inner.split(';').slice(0, 2).join(';') + ')'),
      screen: { w: innerWidth, h: innerHeight, dpr: devicePixelRatio, keyboard: getComputedStyle(root).getPropertyValue('--cbc-kb').trim() },
      page: { path: scrub(location.pathname), params: [...new URLSearchParams(location.search).keys()], phoneSite: isPhoneSite(), title: document.title === 'Chat' || /^Chat · /.test(document.title) ? 'ours' : 'site' },
      app: { classes: [...root.classList].filter((c) => c.startsWith('cbc-')), loggedIn: account.auth, loginLog: (() => { try { return JSON.parse(localStorage.getItem('cbc:loginLog') || '[]'); } catch (e) { return []; } })(), dm: { open: !!dm.user, loaded: dm.loaded, failed: dm.failed, count: dm.messages.size },
        lists: { following: following.online.length + '/' + following.offline.length, dms: dms.threads.length }, // Nothing you wrote and nothing that could give away your PIN: those are only counted or marked as set.
        settings: { ...settings, pinHash: settings.pinHash ? 'set' : '', quickReplies: (settings.quickReplies || []).length, recentEmoji: (settings.recentEmoji || []).length } },
      timing: { scriptStartMs: timing.start, ourViewMs: timing.view || null, firstPaintMs: fcp ? Math.round(fcp.startTime) : null,
        startedLate: fcp ? timing.start > fcp.startTime : null },
      video: { watching: !!watching, listening: !!listening, triedReload: !!triedReload, helper: root.hasAttribute('data-cbc-helper'),
        players: [...document.querySelectorAll('video')].map((v) => ({ paused: v.paused, muted: v.muted, volume: v.volume, ready: v.readyState, net: v.networkState,
          src: !!(v.currentSrc || v.src), error: v.error ? v.error.code : null, size: v.videoWidth + 'x' + v.videoHeight, ...rect(v) })),
        log: (() => { try { return JSON.parse(sessionStorage.getItem('cbc:vlog') || '[]'); } catch (e) { return []; } })() },
      elements, outline: outline(document.body, 0),
    }, null, 1);
  }

  VIEWS.snapshot = {
    title: () => 'Troubleshooting snapshot',
    render(body) {
      const text = buildSnapshot();
      const box = el('textarea', { class: 'cbc-input cbc-mono', value: text, readOnly: true, style: 'min-height:240px' });
      const msg = el('div');
      const copy = async () => {
        box.select();
        try { await navigator.clipboard.writeText(text); } catch (e) { try { document.execCommand('copy'); } catch (err) { /* ignore */ } }
        msg.textContent = ''; msg.append(el('div', { class: 'cbc-msg cbc-good' }, 'Copied. Paste it wherever you report the problem.'));
      };
      body.append(...group('What happened on this page', el('div', { class: 'cbc-pad' }, box, el('div', { class: 'cbc-row-btns' }, el('button', { class: 'cbc-btn cbc-acc', onclick: copy }, 'Copy')))));
      body.append(msg, note('Open this on the page that looks wrong (☰ → About), then Copy. It contains layout and settings only: no messages, usernames or pictures.'));
    },
  };

  VIEWS.personGroups = {
    title: (u) => `Groups · ${showName(u)}`,
    render(body, u) {
      const names = Object.keys(groups).sort();
      const input = el('input', { type: 'text', class: 'cbc-input', placeholder: 'New group, e.g. Close friends', maxLength: 30 });
      const add = async () => { const g = input.value.trim(); if (!g) return; groups[g] = [...new Set([...(groups[g] || []), u.toLowerCase()])]; await saveGroups(); renderSettings(); };
      body.append(...group(`${showName(u)} is in`, names.length ? names.map((g) => {
        const cb = el('input', { type: 'checkbox', class: 'cbc-switch', checked: inGroup(g, u), onchange: async (e) => {
          const k = u.toLowerCase(); groups[g] = e.target.checked ? [...new Set([...(groups[g] || []), k])] : (groups[g] || []).filter((x) => x !== k); await saveGroups(); } });
        return el('label', { class: 'cbc-item' }, el('div', { class: 'cbc-grow' }, g, el('div', { class: 'cbc-desc' }, `${(groups[g] || []).length} people`)), cb);
      }) : el('div', { class: 'cbc-pad', style: 'color:var(--cbc-dim)' }, 'No groups yet. Create one below.')));
      body.append(...group('New group', el('div', { class: 'cbc-field' }, input, el('div', { class: 'cbc-row-btns' }, el('button', { class: 'cbc-btn cbc-acc', onclick: add }, `Create and add ${showName(u)}`)))));
    },
  };

  VIEWS.groups = {
    title: () => 'Groups',
    render(body) {
      const names = Object.keys(groups).sort();
      body.append(...group(`Your groups · ${names.length}`, names.length ? names.map((g) => item(g, {
        desc: (groups[g] || []).map(showName).join(', ') || 'Empty',
        right: el('button', { class: 'cbc-btn cbc-danger', onclick: (e) => { e.stopPropagation(); confirmDialog(`Delete "${g}"?`, 'The people stay; only the group is removed.', 'Delete', async () => { delete groups[g]; await saveGroups(); renderSettings(); }); } }, 'Delete') }))
        : el('div', { class: 'cbc-pad', style: 'color:var(--cbc-dim)' }, 'No groups yet.')));
      body.append(note('Add people to groups from the ⋯ menu next to their name. Groups show as filters at the top of Following and DMs.'));
    },
  };

  VIEWS.blocked = {
    title: () => 'Blocked people',
    render(body) {
      const holder = el('div', {}, el('div', { class: 'cbc-empty' }, 'Loading…'));
      body.append(holder, note("This is Chaturbate's ignore list: you don't see these people's messages, and they aren't told."));
      loadBlocked(true).then((set) => {
        holder.textContent = '';
        const list = [...set].sort();
        holder.append(...group(`Blocked · ${list.length}`, list.length ? list.map((u) => item(showName(u), { desc: nicks[u] ? u : null,
          right: el('button', { class: 'cbc-btn', onclick: async (e) => { e.stopPropagation(); if (await setBlocked(u, false)) renderSettings(); } }, 'Unblock') }))
          : el('div', { class: 'cbc-pad', style: 'color:var(--cbc-dim)' }, 'Nobody is blocked.')));
      });
    },
  };

  // ---------- viewers in a room ----------
  // The same list the site's "Users" menu shows (api/getchatuserlist), in our design: who's there,
  // grouped broadcaster → moderators → fan club → tippers → everyone else, with search.
  const VIEWER_GROUPS = { b: ['Broadcaster', '#f5c542'], m: ['Moderator', '#ff6b6b'], f: ['Fan club', '#2ecc71'], l: ['Big tipper', '#b45cff'],
    p: ['Tipper', '#8a6cff'], tr: ['Tipped recently', '#5b8cff'], t: ['Has tokens', '#14a8c9'], g: ['', 'var(--cbc-dim)'] };
  const VIEWER_ORDER = ['b', 'm', 'f', 'l', 'p', 'tr', 't', 'g'];
  const GENDER_MARK = { f: '♀', m: '♂', c: '⚤', s: '⚧', t: '⚧' };
  async function loadViewers(room) {
    const r = await request('GET', '/api/getchatuserlist/?' + new URLSearchParams({ roomname: room, private: 'false', sort_by: 'a', exclude_staff: 'true' }));
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    // "anonymous,name|group|gender|following,…" (some rooms add an extra number after the first)
    const parts = String(r.text || '').trim().split(',');
    const anon = Number(parts.shift()) || 0;
    if (parts.length && !parts[0].includes('|') && /^\d+$/.test(parts[0])) parts.shift();
    const users = parts.map((x) => { const [name, grp, gender, fol] = x.split('|'); return { name, grp: VIEWER_GROUPS[grp] ? grp : 'g', gender, following: fol === 't' }; })
      .filter((u) => isUsername(u.name));
    users.sort((a, b) => VIEWER_ORDER.indexOf(a.grp) - VIEWER_ORDER.indexOf(b.grp) || a.name.localeCompare(b.name));
    return { anon, users };
  }
  function viewerChoices(name) {
    const close = () => wrap.remove();
    const pick = (fn) => () => { close(); fn(); };
    const wrap = el('div', { id: 'cbc-dialog-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
      el('div', { id: 'cbc-dialog' }, el('h3', {}, showName(name)), nicks[name.toLowerCase()] ? el('div', { style: 'color:var(--cbc-dim); font-size:14px' }, name) : null,
        el('div', { class: 'cbc-choices' },
          el('button', { class: 'cbc-btn', onclick: pick(() => goApp(dmUrl(name))) }, '💬 Message', el('small', {}, 'Open a private chat with them.')),
          el('button', { class: 'cbc-btn', onclick: pick(() => pushView('profile', name)) }, 'Profile'),
          el('button', { class: 'cbc-btn', onclick: pick(() => moreMenu(name)) }, 'Nickname, notes & more'),
          el('button', { class: 'cbc-btn', 'data-cbc-cancel': '', onclick: close }, 'Cancel'))));
    openDialog(wrap);
  }
  VIEWS.viewers = {
    title: (room) => `Viewers · ${showName(room)}`,
    render(body, room) {
      const box = el('div', { id: 'cbc-viewers' });
      const count = el('div', { class: 'cbc-vcount' }, 'Loading…');
      const list = el('div', { class: 'cbc-group' });
      let data = null;
      let q = '';
      const search = el('input', { type: 'search', class: 'cbc-input', placeholder: 'Search viewers', autocomplete: 'off', autocapitalize: 'off',
        oninput: () => { q = search.value.trim().toLowerCase(); draw(); } });
      const draw = () => {
        list.textContent = '';
        if (!data) return;
        const rows = data.users.filter((u) => !q || u.name.toLowerCase().includes(q) || (nicks[u.name.toLowerCase()] || '').toLowerCase().includes(q));
        rows.slice(0, 500).forEach((u) => {
          const [label, color] = VIEWER_GROUPS[u.grp];
          list.append(el('button', { class: 'cbc-item cbc-vrow', onclick: () => viewerChoices(u.name) },
            el('span', { class: 'cbc-vdot', style: `background:${color}` }),
            el('div', { class: 'cbc-grow' }, el('div', {}, showName(u.name), nicks[u.name.toLowerCase()] ? el('span', { class: 'cbc-vreal' }, ' ' + u.name) : null),
              label || u.following ? el('div', { class: 'cbc-desc' }, [label, u.following ? 'Follows' : ''].filter(Boolean).join(' · ')) : null),
            el('span', { class: 'cbc-vg' }, GENDER_MARK[u.gender] || '')));
        });
        if (!rows.length) list.append(el('div', { class: 'cbc-pad', style: 'color:var(--cbc-dim)' }, q ? 'No one matches.' : 'No signed-in viewers right now.'));
        if (rows.length > 500) list.append(el('div', { class: 'cbc-pad', style: 'color:var(--cbc-dim)' }, `Showing 500 of ${rows.length}. Search to find someone.`));
      };
      const refresh = async () => {
        count.textContent = 'Loading…';
        try {
          data = await loadViewers(room);
          const total = data.anon + data.users.length;
          count.textContent = `${total.toLocaleString()} watching · ${data.users.length.toLocaleString()} signed in · ${data.anon.toLocaleString()} anonymous`;
        } catch (e) { data = null; count.textContent = e.status === 401 || e.status === 403 ? 'Log in to see the viewers.' : "Couldn't load the viewers. Tap Refresh to try again."; }
        draw();
      };
      box.append(el('div', { class: 'cbc-pad' }, count, el('div', { class: 'cbc-row-btns' }, search, el('button', { class: 'cbc-btn', onclick: refresh }, 'Refresh'))), list);
      body.append(box, note('Anonymous viewers aren\'t listed by the site. Big rooms only list part of their viewers.'));
      refresh();
    },
  };

  VIEWS.history = {
    title: () => 'Online history',
    render(body) {
      let onlyFav = false;
      const holder = el('div');
      const draw = () => {
        holder.textContent = '';
        const rows = [...onlineLog].reverse().filter((x) => !onlyFav || isFav(x.u));
        if (!rows.length) { holder.append(el('div', { class: 'cbc-empty' }, onlineLog.length ? 'Nothing for favourites yet.' : 'Nothing yet. It fills in while the app is open.')); return; }
        let day = '';
        let box = null;
        for (const x of rows.slice(0, 300)) {
          const d = dayLabel(x.t);
          if (d !== day) { day = d; box = el('div', { class: 'cbc-group' }); holder.append(el('div', { class: 'cbc-gtitle' }, d), box); }
          box.append(el('div', { class: 'cbc-log-row' }, el('span', { class: 'cbc-t' }, new Date(x.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })),
            el('span', {}, el('b', {}, showName(x.u)), x.on ? ' came online' : ' went offline')));
        }
      };
      const sw = el('input', { type: 'checkbox', class: 'cbc-switch', onchange: (e) => { onlyFav = e.target.checked; draw(); } });
      body.append(...group(null, el('label', { class: 'cbc-item' }, el('div', { class: 'cbc-grow' }, 'Only favourites'), sw)));
      body.append(holder, note('Recorded only while this app is open on one of your devices, from your Following list. Kept for 7 days.'));
      draw();
    },
  };

  VIEWS.notes = {
    title: (u) => `Notes · ${showName(u)}`,
    render(body, u) {
      const box = el('textarea', { class: 'cbc-input', placeholder: 'Write a private note… (only you see it)', style: 'min-height:200px; font-size:16px', maxLength: 2000 });
      box.disabled = true;
      const msg = el('div');
      const save = async () => {
        saveBtn.disabled = true; saveBtn.textContent = 'Saving…';
        const synced = await saveNote(u, box.value);
        saveBtn.disabled = false; saveBtn.textContent = 'Save';
        msg.textContent = '';
        msg.append(el('div', { class: 'cbc-msg ' + (synced ? 'cbc-good' : 'cbc-bad') }, synced ? 'Saved to your Chaturbate notes.' : "Saved on this device. Couldn't reach Chaturbate's notes right now."));
      };
      const saveBtn = el('button', { class: 'cbc-btn cbc-acc', onclick: save }, 'Save');
      body.append(...group(null, el('div', { class: 'cbc-pad' }, box,
        el('div', { class: 'cbc-row-btns' }, saveBtn, el('button', { class: 'cbc-btn', onclick: () => { box.value = ''; box.focus(); } }, 'Clear')))));
      body.append(msg, note('Notes are private. They are saved to your Chaturbate account notes, with a copy on this device.'));
      getNote(u).then((t) => { box.value = t; box.disabled = false; box.focus(); });
    },
  };

  VIEWS.quickReplies = {
    title: () => 'Quick replies',
    render(body) {
      const list = settings.quickReplies || [];
      const input = el('input', { type: 'text', class: 'cbc-input', placeholder: 'New quick reply', maxLength: 200 });
      const add = async () => { const t = input.value.trim(); if (!t) return; await updateSettings({ quickReplies: [...list, t] }); if (dm.fillQr) dm.fillQr(); renderSettings(); };
      body.append(...group('Add', el('div', { class: 'cbc-field' }, input, el('div', { class: 'cbc-row-btns' }, el('button', { class: 'cbc-btn cbc-acc', onclick: add }, 'Add')))));
      body.append(...group(`Your quick replies · ${list.length}`, list.length ? list.map((t, i) => item(t, { right: el('button', { class: 'cbc-btn',
        onclick: async (e) => { e.stopPropagation(); await updateSettings({ quickReplies: list.filter((_, j) => j !== i) }); if (dm.fillQr) dm.fillQr(); renderSettings(); } }, 'Remove') }))
        : el('div', { class: 'cbc-pad', style: 'color:var(--cbc-dim)' }, 'None yet.')));
      body.append(note('In a conversation, tap ⚡ to pick one. It fills the message box so you can edit before sending.'));
    },
  };

  VIEWS.pin = {
    title: () => (settings.pinHash ? 'Change PIN' : 'Set a PIN'),
    render(body) {
      let first = '';
      const label = el('div', { style: 'text-align:center; font-size:17px; font-weight:600; margin:14px 0 16px' }, 'Choose a 4-digit PIN');
      const k = keypad(async (pin, wrong) => {
        if (!first) { first = pin; label.textContent = 'Enter it again'; k.reset(); return; }
        if (pin !== first) { first = ''; label.textContent = "PINs didn't match. Choose a 4-digit PIN"; wrong(); return; }
        await updateSettings({ pinHash: await hashPin(pin) });
        markActive();
        toast('App lock is on.');
        popView();
      });
      body.append(el('div', { style: 'display:flex; flex-direction:column; align-items:center; padding:10px 0 20px' }, label, k.dots, k.pad));
    },
  };

  VIEWS.debug = {
    title: () => 'List diagnostics',
    render(body) {
      const d = { version: VERSION, account: account.name ? 'logged in' : String(account.auth), ...following.debug };
      body.append(...group(null, ...Object.entries(d).map(([k, v]) => el('div', { class: 'cbc-kv' }, el('div', { class: 'cbc-k' }, k), el('div', { class: 'cbc-v' }, String(v))))));
      body.append(note('No usernames are included here, so it is safe to share.'));
    },
  };

  // ---------- profiles ----------
  const PROFILE_SKIP = /(url|img|image|photo|video|thumb|avatar|_id$|^id$|uid|token|hash|csrf|html$|^is_|^can_|^has_|^show_|social|icon|pic)/i;
  const prettyKey = (k) => k.replace(/_/g, ' ').replace(/\b\w/, (c) => c.toUpperCase());
  const plainText = (v) => {
    if (Array.isArray(v)) return v.map(plainText).filter(Boolean).join(', ');
    if (v && typeof v === 'object') return '';
    const s = String(v ?? '').trim();
    if (!/[<&]/.test(s)) return s;
    return (new DOMParser().parseFromString(s, 'text/html').body.textContent || '').trim();
  };

  VIEWS.profile = {
    title: (u) => showName(u),
    render(body, u) {
      const isMe = account.name && u.toLowerCase() === account.name.toLowerCase();
      body.append(el('div', { class: 'cbc-group' },
        el('div', { class: 'cbc-account' }, avatar(u),
          el('div', {}, el('div', { class: 'cbc-who' }, showName(u)), lastSeenText(u) ? el('div', { style: 'color:var(--cbc-dim);font-size:13px' }, lastSeenText(u)) : null, nicks[u.toLowerCase()] ? el('div', { style: 'color:var(--cbc-dim);font-size:13px' }, u) : null)),
        el('div', { class: 'cbc-actions' },
          isMe ? el('button', { class: 'cbc-btn cbc-acc', onclick: () => pushView('editProfile') }, 'Edit profile')
            : el('button', { class: 'cbc-btn cbc-acc', onclick: () => goApp(dmUrl(u)) }, 'Message'),
          isMe ? null : el('button', { class: 'cbc-btn', onclick: () => goApp(`/${u}/`) }, 'Room chat'),
          el('button', { class: 'cbc-btn', onclick: () => pushView('nickEdit', u) }, 'Nickname'),
          isMe ? null : el('button', { class: 'cbc-btn', onclick: async () => { await toggleFav(u); renderSettings(); } }, isFav(u) ? '★ Favourite' : '☆ Favourite'),
          isMe ? null : el('button', { class: 'cbc-btn', onclick: () => pushView('notes', u) }, '📝 Notes'),
          isMe ? null : el('button', { class: 'cbc-btn', onclick: async () => { await toggleAlert(u); renderSettings(); } }, alertList[u.toLowerCase()] ? '🔔 On' : '🔕 Alerts'))));
      if (!isMe) {
        const noteBox = el('div');
        body.append(noteBox);
        getNote(u).then((t) => { if (t) noteBox.append(...group('Your note', el('button', { class: 'cbc-item', onclick: () => pushView('notes', u) }, el('div', { class: 'cbc-grow', style: 'white-space:pre-wrap' }, t.slice(0, 400)), el('span', { class: 'cbc-chev' }, '›')))); });
      }
      const holder = el('div', {}, el('div', { class: 'cbc-empty' }, 'Loading profile…'));
      body.append(holder);
      getJSON(`/api/biocontext/${encodeURIComponent(u)}/`).then((data) => {
        holder.textContent = '';
        const rows = [];
        let about = '';
        for (const [k, v] of Object.entries(data || {})) {
          if (PROFILE_SKIP.test(k) || typeof v === 'boolean') continue;
          const text = plainText(v);
          if (!text || text === 'null' || text === 'undefined') continue;
          if (/about_me|bio$/i.test(k)) { about = text; continue; }
          rows.push(el('div', { class: 'cbc-kv' }, el('div', { class: 'cbc-k' }, prettyKey(k)), el('div', { class: 'cbc-v' }, text.slice(0, 600))));
        }
        if (about) holder.append(...group('About', el('div', { class: 'cbc-pad', style: 'white-space:pre-wrap' }, about.slice(0, 3000))));
        holder.append(...group('Details', rows.length ? rows : el('div', { class: 'cbc-pad', style: 'color:var(--cbc-dim)' }, 'No details.')));
        holder.append(note('Pictures and videos from the profile are not shown.'));
      }).catch(() => {
        holder.textContent = '';
        holder.append(el('div', { class: 'cbc-empty' }, "Couldn't load this profile."));
      });
    },
  };

  // The edit form comes from the site as a list of fields; we draw our own version of it and send
  // back exactly the fields it asked for. If anything is wrong the site rejects the whole save.
  VIEWS.editProfile = {
    title: () => 'Edit profile',
    render(body) {
      const holder = el('div', {}, el('div', { class: 'cbc-empty' }, 'Loading your profile…'));
      body.append(holder);
      getJSON('/api/ts/accounts/editbio/').then((data) => buildProfileForm(holder, data)).catch((e) => {
        holder.textContent = '';
        holder.append(el('div', { class: 'cbc-empty' }, e.status === 401 || e.status === 403 ? 'Log in to edit your profile.' : "Couldn't load the profile editor.",
          el('br'), account.name ? el('button', { class: 'cbc-btn', onclick: () => go(`/b/${account.name}/`) }, 'Edit on the site instead') : null));
      });
    },
  };

  function choiceList(f) {
    return (f.choices || []).map((c) => (Array.isArray(c) ? { value: c[0], label: c[1] } : { value: c.value, label: c.label ?? c.value }));
  }

  function buildProfileForm(holder, data) {
    holder.textContent = '';
    const schema = (data && data.schema) || {};
    const fields = schema.fields || {};
    const order = (schema.field_order && schema.field_order.length ? schema.field_order
      : (schema.fieldsets || []).flatMap((fs) => fs.fields).concat(Object.keys(fields))).filter((n, i, a) => fields[n] && a.indexOf(n) === i);
    const initial = data.initial || {};
    const getters = []; // each returns [[name, value], …] to send
    const errorBoxes = {};
    const rows = [];
    let blocked = false;

    for (const name of order) {
      const f = { name, ...fields[name] };
      const label = f.labelText || f.label || prettyKey(name);
      const errBox = el('div', { class: 'cbc-err' });
      errorBoxes[name] = errBox;
      const help = f.helpText ? el('div', { class: 'cbc-help' }, plainText(f.helpText)) : null;
      const dv = initial[name] !== undefined ? initial[name] : f.defaultValue; // current value, wherever the site puts it
      let control;
      switch (f.fieldType) {
        case 'CharField':
        case 'EmailField':
        case 'IntegerField':
        case 'DecimalField': {
          const multi = f.fieldType === 'CharField' && f.maxLength === undefined;
          control = multi ? el('textarea', { value: dv ?? '' })
            : el('input', { type: f.fieldType === 'EmailField' ? 'email' : /Integer|Decimal/.test(f.fieldType) ? 'number' : 'text', value: dv ?? '', maxLength: f.maxLength || undefined });
          if (f.disabled) control.disabled = true;
          else getters.push(() => [[name, control.value]]);
          break;
        }
        case 'BooleanField':
        case 'NullBooleanField': {
          control = el('input', { type: 'checkbox', class: 'cbc-switch', checked: dv === true || /^true$/i.test(String(dv)) });
          if (f.disabled) control.disabled = true;
          else getters.push(() => (control.checked ? [[name, 'on']] : []));
          break;
        }
        case 'ChoiceField':
        case 'TypedChoiceField': {
          control = el('select', {}, choiceList(f).map((c) => el('option', { value: String(c.value), selected: String(c.value) === String(dv ?? '') }, plainText(c.label))));
          if (f.disabled) control.disabled = true;
          else getters.push(() => [[name, control.value]]);
          break;
        }
        case 'MultiSelectFormField':
        case 'TypedMultipleChoiceField': {
          const current = new Set((Array.isArray(dv) ? dv : String(dv ?? '').split(',')).map((v) => String(v).trim()).filter(Boolean));
          const boxes = choiceList(f).map((c) => {
            const cb = el('input', { type: 'checkbox', value: String(c.value), checked: current.has(String(c.value)), disabled: !!f.disabled });
            return [cb, el('label', {}, cb, plainText(c.label))];
          });
          control = el('div', { class: 'cbc-checks' }, boxes.map((b) => b[1]));
          if (!f.disabled) getters.push(() => boxes.filter(([cb]) => cb.checked).map(([cb]) => [name, cb.value]));
          break;
        }
        case 'DateField': {
          // Shown read-only; the current date is sent back unchanged.
          const parts = ['day', 'month', 'year'].map((p) => initial[`${name}__${p}`] ?? f[p]);
          control = el('div', { style: 'color:var(--cbc-dim)' }, parts.filter((p) => p != null).join(' / ') || 'Not set', ' (change it on the site)');
          getters.push(() => ['day', 'month', 'year'].map((p, i) => [`${name}__${p}`, parts[i] ?? '']));
          break;
        }
        case 'NoReCaptchaField':
          blocked = true;
          control = el('div', { style: 'color:var(--cbc-dim)' }, 'This form needs a CAPTCHA, so it has to be saved on the site.');
          break;
        default:
          // Unknown field type: keep its current value so saving never wipes it.
          control = el('div', { style: 'color:var(--cbc-dim)' }, plainText(dv) || '—');
          if (dv != null && !f.disabled) getters.push(() => [[name, String(dv)]]);
      }
      rows.push(el('div', { class: 'cbc-field' }, el('label', {}, plainText(label), f.required ? ' *' : ''), control, help, errBox));
    }

    if (!rows.length) {
      holder.append(el('div', { class: 'cbc-empty' }, "The site didn't send any editable fields.",
        el('br'), account.name ? el('button', { class: 'cbc-btn', onclick: () => go(`/b/${account.name}/`) }, 'Edit on the site instead') : null));
      return;
    }

    const msg = el('div');
    const saveBtn = el('button', { class: 'cbc-btn cbc-acc', style: 'width:100%; padding:12px; margin-top:14px', disabled: blocked });
    saveBtn.textContent = 'Save profile';
    saveBtn.addEventListener('click', async () => {
      msg.textContent = '';
      Object.values(errorBoxes).forEach((b) => { b.textContent = ''; });
      const form = new FormData();
      form.append('csrfmiddlewaretoken', getCookie('csrftoken'));
      for (const g of getters) for (const [k, v] of g()) form.append(k, v);
      saveBtn.disabled = true;
      saveBtn.textContent = 'Saving…';
      try {
        const r = await request('POST', '/api/ts/accounts/editbio/', { body: form });
        if (r.ok) {
          msg.append(el('div', { class: 'cbc-msg cbc-good' }, 'Saved.'));
        } else {
          let shown = false;
          try {
            const err = JSON.parse(r.text);
            if (err.throttle_error) { msg.append(el('div', { class: 'cbc-msg cbc-bad' }, plainText(err.throttle_error))); shown = true; }
            for (const [k, v] of Object.entries(err.errors || {})) {
              const text = plainText(Array.isArray(v) ? v.map((x) => (x && x.message) || x) : v);
              if (errorBoxes[k]) errorBoxes[k].textContent = text;
              else msg.append(el('div', { class: 'cbc-msg cbc-bad' }, text));
              shown = true;
            }
          } catch (e) { /* not JSON */ }
          if (!shown) msg.append(el('div', { class: 'cbc-msg cbc-bad' }, r.status === 403 ? "The site didn't accept the save from here (this happens in some browsers). Nothing was changed." : `Couldn't save (error ${r.status}). Nothing was changed.`,
            account.name ? el('div', { style: 'margin-top:8px' }, el('button', { class: 'cbc-btn', onclick: () => go(`/b/${account.name}/`) }, 'Edit on the site instead')) : null));
          else msg.prepend(el('div', { class: 'cbc-msg cbc-bad' }, 'Not saved. Fix the marked fields and try again.'));
        }
      } catch (e) {
        msg.append(el('div', { class: 'cbc-msg cbc-bad' }, "Couldn't reach the site. Nothing was changed."));
      }
      saveBtn.disabled = false;
      saveBtn.textContent = 'Save profile';
    });

    holder.append(el('div', { class: 'cbc-group' }, rows), saveBtn, msg,
      note('Pictures and videos are managed on the site.'));
  }

  document.addEventListener('click', (e) => {
    const back = e.target.closest && e.target.closest('#messaging-container [data-testid="close-button"]');
    if (!back || !root.classList.contains('cbc-msgs') || !settings.followingHome) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    goHome('dms');
  }, true);

  // ---------- keyboard shortcuts (computer) ----------
  function showShortcuts() {
    const row = (k, t) => el('div', { style: 'display:flex; justify-content:space-between; gap:12px; padding:6px 0' }, el('span', {}, t), el('span', {}, k.map((x) => el('span', { class: 'cbc-kbd', style: 'margin-left:4px' }, x))));
    const close = () => wrap.remove();
    const wrap = el('div', { id: 'cbc-dialog-wrap', onclick: (e) => { if (e.target === wrap) close(); } },
      el('div', { id: 'cbc-dialog' }, el('h3', {}, 'Keyboard shortcuts'),
        row(['/'], 'Search'), row(['1'], 'Following'), row(['2'], 'DMs'), row(['3'], 'Settings'), row(['Esc'], 'Hide the video (in a room) / close / go back'), row(['Esc', 'Esc'], 'Quick hide: the clock screen'),
        row(['Ctrl', 'Enter'], 'Send message'), row(['Enter'], 'Send (Shift+Enter: new line)'), row(['?'], 'This list'),
        el('div', { class: 'cbc-row-btns' }, el('button', { class: 'cbc-btn', 'data-cbc-cancel': '', onclick: close }, 'Close'))));
    openDialog(wrap);
  }
  let lastEsc = 0;
  document.addEventListener('keydown', (e) => {
    const typing = e.target.closest && e.target.closest('input, textarea, select, [contenteditable="true"]');
    if (e.key === 'Escape') {
      // Esc twice quickly: the clock screen (Quick hide), with the video and sound off.
      const now = Date.now();
      const twice = now - lastEsc < 600;
      lastEsc = now;
      if (twice && settings.quickHide && !root.classList.contains('cbc-decoyed') && !root.classList.contains('cbc-locked')) { showDecoy(); return; }
      // Esc with the video on (or full screen): hide it, and stay in the room.
      if (root.classList.contains('cbc-full') || root.classList.contains('cbc-watch') || root.classList.contains('cbc-listening')) { hideRoomVideo(); return; }
      const d = document.getElementById('cbc-dialog-wrap');
      if (d) { const c = d.querySelector('[data-cbc-cancel]'); if (c) c.click(); else d.remove(); return; }
      if (typing) { e.target.blur(); return; }
      if (root.classList.contains('cbc-decoyed')) return;
      if (settingsEl && !(settingsEl.classList.contains('cbc-in-tab') && stack.length === 1)) { popView(); return; }
      if (dm.el && dm.el.classList.contains('cbc-searching')) { dm.el.querySelector('.cbc-dm-search-toggle').click(); return; }
      if (root.classList.contains('cbc-dm-user') || root.classList.contains('cbc-app')) goHome(root.classList.contains('cbc-dm-user') ? 'dms' : undefined);
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || root.classList.contains('cbc-locked') || root.classList.contains('cbc-decoyed')) return;
    const home = root.classList.contains('cbc-home');
    if (e.key === '/') {
      e.preventDefault();
      if (home && homeTab !== 'settings') homeEl.querySelector('.cbc-search input').focus();
      else if (root.classList.contains('cbc-customdm') && dm.el && !dm.el.classList.contains('cbc-searching')) dm.el.querySelector('.cbc-dm-search-toggle').click();
    } else if (home && ['1', '2', '3'].includes(e.key)) setTab(['following', 'dms', 'settings'][Number(e.key) - 1]);
    else if (e.key === '?') showShortcuts();
  });

  // ---------- watch the page ----------
  // Marks room chat lines that mention you (cbc-hl-me) or come from a favourite (cbc-hl-fav).
  // Runs before nicknames are applied, so it sees the real names.
  function highlightRoom(node) {
    if (!node || node.nodeType !== 1 || !(roomName())) return;
    const me = (account.name || '').toLowerCase();
    const msgs = node.matches && node.matches('[data-testid="chat-message"]') ? [node] : node.querySelectorAll ? node.querySelectorAll('[data-testid="chat-message"]') : [];
    for (const m of msgs) {
      if (m.dataset.cbcHl || !m.closest('#ChatTabContainer, #mobile-room-root')) continue;
      m.dataset.cbcHl = '1';
      const nameEl = m.querySelector('[data-testid="chat-message-username"], .username');
      const sender = (m.getAttribute('data-nick') || (nameEl && nameEl.textContent) || '').replace(/[:\s]+$/, '').trim();
      if (nameEl && /^@?[a-z0-9_]{2,60}$/i.test(sender)) m.dataset.cbcFrom = sender.replace(/^@/, '');
      const textEl = m.querySelector('[data-testid="chat-message-text"]');
      const text = (textEl ? (textEl.getAttribute('data-original-message') || textEl.textContent) : m.textContent || '').toLowerCase();
      if (me && sender.toLowerCase() !== me && new RegExp('(^|[^a-z0-9_])@?' + me + '(?![a-z0-9_])').test(text)) m.classList.add('cbc-hl-me');
      if (sender && isFav(sender)) m.classList.add('cbc-hl-fav');
    }
  }
  let lastAccountRead = 0;
  // The site changes pages without reloading. Re-apply our view as soon as the address changes,
  // so leaving a room where you showed video hides it right away.
  let lastUrl = location.href;
  function checkUrl() {
    if (location.href === lastUrl) return false;
    lastUrl = location.href;
    if (watching && watching.toLowerCase() !== roomName().toLowerCase()) setWatching('');
    if (listening && listening.toLowerCase() !== roomName().toLowerCase()) setListening('');
    document.querySelectorAll('[data-cbc-video]').forEach((e) => e.removeAttribute('data-cbc-video'));
    applyMode();
    const ours = ['cbc-home', 'cbc-app', 'cbc-msgs'].some((c) => root.classList.contains(c));
    const shouldBeOurs = (settings.followingHome && isHomePath()) || (settings.msgMode && isMessagesPath()) || (settings.appMode && roomName());
    if (!ours && shouldBeOurs && fellBack !== location.pathname + location.search) {
      root.classList.add('cbc-cloak');
      setTimeout(() => { if (!['cbc-home', 'cbc-app', 'cbc-msgs'].some((c) => root.classList.contains(c))) uncloak(); }, isMessagesPath() ? 8000 : 3500);
    }
    return true;
  }
  const pending = new Set();
  let scheduled = false;
  function flush() {
    scheduled = false;
    checkUrl();
    const nodes = [...pending];
    pending.clear();
    for (const n of nodes) {
      if (!n.isConnected) continue;
      highlightRoom(n.nodeType === 1 ? n : null);
      markGifs(n);
      maskSite(n);
      scanNicks(n);
      if (!videoOn() && !audioOn() && n.nodeType === 1) {
        if (n instanceof HTMLVideoElement) silence(n);
        else n.querySelectorAll && n.querySelectorAll('video').forEach(silence);
      }
    }
    if (!account.name && account.auth !== false && Date.now() - lastAccountRead > 2000) { lastAccountRead = Date.now(); if (readAccountFromPage()) renderAccountLine(); }
    const canTakeOver = fellBack !== location.pathname + location.search;
    if (canTakeOver && settings.appMode && roomName() && !root.classList.contains('cbc-app') && findPanel()) applyMode();
    if (canTakeOver && settings.msgMode && isMessagesPath() && !root.classList.contains('cbc-msgs') && document.getElementById('messaging-container')) applyMode();
    if (root.classList.contains('cbc-watch') && !document.querySelector('[data-cbc-video]')) placeVideo();
    applyTitle();
  }
  const observer = new MutationObserver((muts) => {
    for (const m of muts) {
      if (isOurs(m.target)) continue;
      if (m.type === 'characterData') pending.add(m.target);
      else m.addedNodes.forEach((n) => pending.add(n));
    }
    if (pending.size && !scheduled) { scheduled = true; requestAnimationFrame(flush); }
  });

  // Several tabs: when another tab saves something, this tab picks it up straight away, so it
  // never works from (or saves back) an old copy of your settings, nicknames, favourites…
  let started = false;
  function setupTabSync() {
    window.addEventListener('storage', (e) => {
      if (!started || !e.key || e.key.indexOf('cbc:') !== 0 || e.newValue == null) return;
      let v;
      try { v = JSON.parse(e.newValue); } catch (err) { return; }
      if (!v || typeof v !== 'object') return;
      const obj = !Array.isArray(v);
      switch (e.key.slice(4)) {
        case 'settings':
          if (!obj) return;
          settings = { ...DEFAULTS, ...v, ...settingsPatch };
          if (!settings.pinHash) root.classList.remove('cbc-locked');
          applyMode(); renderHome();
          break;
        case 'nicknames': if (obj) { nicks = v; buildNickRe(); scanNicks(document.body); refreshBar(); applyTitle(); renderHome(); } break;
        case 'favs': if (obj) { favs = v; renderHome(); } break;
        case 'groups': if (obj) { groups = v; renderHome(); } break;
        case 'dmPrefs': if (obj) { dmPrefs = v; renderHome(); } break;
        case 'alertList': if (obj) alertList = v; break;
        case 'notes': if (obj) localNotes = v; break;
        case 'accounts': if (!obj) accounts = v; break;
        case 'drafts': if (obj) { const k = (dm.user || '').toLowerCase(); const mine = k && dm.drafts[k]; dm.drafts = v; if (mine && root.classList.contains('cbc-customdm')) dm.drafts[k] = mine; renderHome(); } break;
        default:
      }
    });
  }

  async function start() {
    setupTabSync();
    settings = { ...DEFAULTS, ...(await store.get('settings', {})) };
    if (watching && watching.toLowerCase() !== roomName().toLowerCase()) setWatching('');
    if (listening && listening.toLowerCase() !== roomName().toLowerCase()) setListening('');
    nicks = await store.get('nicknames', {});
    alertList = await store.get('alertList', {});
    favs = await store.get('favs', {});
    dmPrefs = await store.get('dmPrefs', {});
    dm.drafts = await store.get('drafts', {});
    groups = await store.get('groups', {});
    accounts = await store.get('accounts', []);
    onlineLog = await store.get('onlineLog', []);
    localNotes = await store.get('notes', {});
    alertState = { ...alertState, ...(await store.get('alertState', {})) };
    const [cf, cd] = await Promise.all([store.get('cache:following', null), store.get('cache:dms', null)]);
    // Use saved lists only if they belong to whoever this page says is logged in.
    readAccountFromPage();
    const mine = (c) => c && account.auth !== false && (!account.name || !c.user || c.user.toLowerCase() === account.name.toLowerCase());
    if (mine(cf) && Array.isArray(cf.online)) Object.assign(following, { online: cf.online, offline: cf.offline || [], note: cf.note || '', at: cf.at || 0, loaded: true });
    if (following.loaded) following.debug = { source: 'saved copy', savedAt: new Date(following.at).toLocaleString(), online: following.online.length, offline: following.offline.length };
    if (mine(cd) && Array.isArray(cd.threads)) Object.assign(dms, { threads: cd.threads, at: cd.at || 0, loaded: true });
    buildNickRe();
    started = true;
    const ready = () => {
      if (!document.getElementById('cbc-style')) injectStyle();
      readAccountFromPage();
      if (account.auth === false) forgetLists(); // the page says logged out: drop saved lists before showing anything
      noteLoginState();
      if (account.auth !== true) checkSession();
      buildBar();
      applyMode();
      highlightRoom(document.body);
      markGifs(document.body);
      maskSite(document.body);
      scanNicks(document.body);
      collectNames(document.body);
      observer.observe(root, { childList: true, subtree: true, characterData: true });
      window.addEventListener("resize", refreshBar);
      if (window.matchMedia) { const wide = matchMedia('(min-width:1100px)'); const onWide = () => applyMode(); if (wide.addEventListener) wide.addEventListener('change', onWide); else if (wide.addListener) wide.addListener(onWide); }
      // On-screen keyboard: how much of the bottom it covers, so views can sit above it.
      if (window.visualViewport) {
        const vv = window.visualViewport;
        const onVV = () => {
          const covered = Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop));
          root.style.setProperty('--cbc-kb', (covered > 80 ? covered : 0) + 'px');
        };
        vv.addEventListener('resize', onVV);
        vv.addEventListener('scroll', onVV);
      }
      // If our view hasn't taken over a few seconds after the page is ready, show the page normally.
      // DM pages can take a while to appear on phones, so they get longer.
      setTimeout(() => { if (!['cbc-home', 'cbc-app', 'cbc-msgs'].some((c) => root.classList.contains(c))) uncloak(); }, isMessagesPath() ? 8000 : 3500);
      // App lock: decided from the saved settings, not only from the quick copy read at the very start
      // (that copy is gone when the browser clears site data, and the app would open without the PIN).
      if (settings.pinHash && !root.classList.contains('cbc-locked')) {
        let last = 0;
        try { last = Number(localStorage.getItem('cbc:lastActive')) || 0; } catch (e) { /* ignore */ }
        const after = Number(settings.lockAfter ?? 5);
        if (after === 0 || Date.now() - last > after * 60000) root.classList.add('cbc-locked');
      }
      if (root.classList.contains('cbc-locked')) lockNow();
      if (/^\/auth\/login/.test(location.pathname)) continueSwitch();
      if (account.name) rememberAccount(account.name);
      setupShake();
      setupVeil();
      setupReply();
      setupAway();
      setTimeout(alertTick, 5000);
      setTimeout(() => { if (account.auth !== false) loadDms(false); }, 2500);
      setInterval(() => { if (!document.hidden && account.auth !== false && !root.classList.contains('cbc-home')) loadDms(false); }, 60000);
      if (window.matchMedia) { const mq = matchMedia('(prefers-color-scheme: light)'); const onTheme = () => { if (settings.theme === 'auto') applyMode(); }; if (mq.addEventListener) mq.addEventListener('change', onTheme); else if (mq.addListener) mq.addListener(onTheme); }
      setInterval(alertTick, 60000);
      setInterval(() => { if (!document.hidden) checkUrl(); }, 700);
      window.addEventListener('popstate', (e) => {
        // First Back on a room/DM opened from our screens: show our home right here, no page load.
        if (e.state && e.state.cbcBase && settings.followingHome) {
          let tab = 'following';
          try { tab = sessionStorage.getItem('cbc:fromTab') || 'following'; } catch (err) { /* ignore */ }
          try { history.replaceState({ cbcHome: true }, '', '/followed-cams/'); } catch (err) { /* ignore */ }
          checkUrl();
          applyMode();
          if (homeEl && (tab === 'dms' || tab === 'following')) setTab(tab);
          return;
        }
        setTimeout(checkUrl, 0);
      });
      armBackTrap();
    };
    if (document.body) ready();
    else document.addEventListener('DOMContentLoaded', ready, { once: true });
  }
  start();
})();
