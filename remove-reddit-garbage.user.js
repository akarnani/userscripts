// ==UserScript==
// @name         Remove Reddit Garbage
// @namespace    https://github.com/akarnani/userscripts
// @version      1.0.0
// @description  Removes Reddit's nag popovers on mobile web: the Google "Sign in with Google" One Tap prompt and the "Get the Reddit app" sheet.
// @author       akarnani
// @match        *://reddit.com/*
// @match        *://*.reddit.com/*
// @run-at       document-start
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/akarnani/userscripts/main/remove-reddit-garbage.user.js
// @updateURL    https://raw.githubusercontent.com/akarnani/userscripts/main/remove-reddit-garbage.user.js
// ==/UserScript==

(function () {
  'use strict';

  // Each entry: elements to hide and remove, and whether removing them
  // should release the page's scroll lock.
  const GARBAGE = [
    {
      // Google One Tap. The regular "Sign in with Google" button uses a
      // different iframe (/gsi/button), so it is left alone and you can
      // still log in with Google on purpose.
      name: 'google-one-tap',
      selectors: [
        '#credential_picker_container',
        '#credential_picker_iframe',
        'iframe[src*="accounts.google.com/gsi/iframe/select"]',
        'iframe[src*="accounts.google.com/gsi/select"]',
      ],
      unlocksScroll: false,
    },
    {
      // "Get the Reddit app to keep exploring" bottom sheet:
      // <div class="rpl-bottom-sheet configured-xpromo ...">
      name: 'app-promo',
      selectors: ['.configured-xpromo', 'configured-xpromo-modal'],
      unlocksScroll: true,
    },
  ];

  const ALL = GARBAGE.flatMap((g) => g.selectors).join(',');
  const UNLOCKING = GARBAGE.filter((g) => g.unlocksScroll)
    .flatMap((g) => g.selectors)
    .join(',');
  const SCROLL_LOCK = 'rpl-scroll-lock';

  // Hide everything the instant it appears, before any JS runs. At
  // document-start the page may not have an <html> element yet, so
  // (re)attach the style whenever possible.
  const style = document.createElement('style');
  style.textContent =
    ALL + ' { display: none !important; visibility: hidden !important; pointer-events: none !important; }';
  function ensureStyle() {
    const root = document.head || document.documentElement;
    if (root && !style.isConnected) root.appendChild(style);
  }

  // Stop Google's library from showing One Tap at all by turning
  // google.accounts.id.prompt() into a no-op once it has loaded.
  function patchGooglePrompt() {
    const id = window.google && window.google.accounts && window.google.accounts.id;
    if (id && typeof id.prompt === 'function' && !id.prompt.__removed) {
      const noop = function () {};
      noop.__removed = true;
      try {
        id.prompt = noop;
      } catch (_) {
        /* ignore */
      }
    }
  }

  // Reddit also uses the scroll lock for menus and dialogs you open
  // yourself, so only release it for a short time after removing a promo.
  let unlockUntil = 0;

  function clean() {
    ensureStyle();
    patchGooglePrompt();

    if (document.querySelector(UNLOCKING)) unlockUntil = Date.now() + 3000;
    document.querySelectorAll(ALL).forEach((el) => el.remove());

    const body = document.body;
    if (Date.now() < unlockUntil && body && body.classList.contains(SCROLL_LOCK)) {
      body.classList.remove(SCROLL_LOCK);
    }
  }

  new MutationObserver(clean).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  });

  clean();
})();
