// ==UserScript==
// @name         Reddit: Hide Google Sign-In Popover
// @namespace    https://github.com/akarnani/userscripts
// @version      1.0.1
// @description  Hides and suppresses the "Sign in with Google" One Tap popover on Reddit (built for mobile Safari).
// @author       akarnani
// @match        *://reddit.com/*
// @match        *://*.reddit.com/*
// @run-at       document-start
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/akarnani/userscripts/main/reddit-hide-google-one-tap.user.js
// @updateURL    https://raw.githubusercontent.com/akarnani/userscripts/main/reddit-hide-google-one-tap.user.js
// ==/UserScript==

(function () {
  'use strict';

  // Google One Tap renders into these containers. The regular
  // "Sign in with Google" button uses a different iframe (/gsi/button),
  // so it is left alone and you can still log in with Google on purpose.
  const SELECTORS = [
    '#credential_picker_container',
    '#credential_picker_iframe',
    'iframe[src*="accounts.google.com/gsi/iframe/select"]',
    'iframe[src*="accounts.google.com/gsi/select"]',
  ];

  // 1. CSS: hide it the instant it appears, before any JS runs.
  const style = document.createElement('style');
  style.textContent =
    SELECTORS.join(',\n') +
    ' { display: none !important; visibility: hidden !important; pointer-events: none !important; }';
  // At document-start the page may not have an <html> element yet, so
  // (re)attach the style whenever possible.
  function ensureStyle() {
    const root = document.head || document.documentElement;
    if (root && !style.isConnected) root.appendChild(style);
  }
  ensureStyle();

  // 2. Stop Google's library from showing One Tap at all by turning
  //    google.accounts.id.prompt() into a no-op once the library loads.
  function patchPrompt() {
    const id = window.google && window.google.accounts && window.google.accounts.id;
    if (id && typeof id.prompt === 'function' && !id.prompt.__hidden) {
      const noop = function () {};
      noop.__hidden = true;
      try {
        id.prompt = noop;
      } catch (_) {
        /* ignore */
      }
    }
  }

  // 3. Remove the container from the DOM.
  function removePopover() {
    ensureStyle();
    patchPrompt();
    for (const el of document.querySelectorAll(SELECTORS.join(','))) {
      el.remove();
    }
  }

  new MutationObserver(removePopover).observe(document, {
    childList: true,
    subtree: true,
  });

  // The GSI client script may load late; patch as soon as it does.
  document.addEventListener(
    'load',
    (e) => {
      const t = e.target;
      if (t && t.tagName === 'SCRIPT' && /accounts\.google\.com\/gsi\/client/.test(t.src)) {
        patchPrompt();
      }
    },
    true
  );

  removePopover();
})();
