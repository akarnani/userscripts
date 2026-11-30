// ==UserScript==
// @name         Reddit: Hide "Get the App" Popover
// @namespace    https://github.com/akarnani/userscripts
// @version      1.0.0
// @description  Removes Reddit's "Get the Reddit app to keep exploring" bottom sheet on mobile web and restores scrolling.
// @author       akarnani
// @match        *://reddit.com/*
// @match        *://*.reddit.com/*
// @run-at       document-start
// @grant        none
// @downloadURL  https://raw.githubusercontent.com/akarnani/userscripts/main/reddit-hide-app-promo.user.js
// @updateURL    https://raw.githubusercontent.com/akarnani/userscripts/main/reddit-hide-app-promo.user.js
// ==/UserScript==

(function () {
  'use strict';

  // Reddit renders the promo as
  //   <div class="rpl-bottom-sheet configured-xpromo configured-xpromo-bottom-sheet">
  // and adds `rpl-scroll-lock` to <body> so the page underneath can't scroll.
  const SELECTORS = ['.configured-xpromo', 'configured-xpromo-modal'];
  const SELECTOR = SELECTORS.join(',');
  const SCROLL_LOCK = 'rpl-scroll-lock';

  // Hide it the instant it appears, before any JS runs.
  const style = document.createElement('style');
  style.textContent = SELECTOR + ' { display: none !important; }';
  // At document-start the page may not have an <html> element yet, so
  // (re)attach the style whenever possible.
  function ensureStyle() {
    const root = document.head || document.documentElement;
    if (root && !style.isConnected) root.appendChild(style);
  }
  ensureStyle();

  // Reddit also uses the scroll lock for menus and dialogs you open yourself,
  // so only release it for a short time after removing the promo.
  let unlockUntil = 0;

  function clean() {
    ensureStyle();
    const promos = document.querySelectorAll(SELECTOR);
    if (promos.length) {
      promos.forEach((el) => el.remove());
      unlockUntil = Date.now() + 3000;
    }
    if (Date.now() < unlockUntil && document.body && document.body.classList.contains(SCROLL_LOCK)) {
      document.body.classList.remove(SCROLL_LOCK);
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
