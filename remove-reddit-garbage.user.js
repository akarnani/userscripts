// ==UserScript==
// @name         Remove Reddit Garbage
// @namespace    https://github.com/akarnani/userscripts
// @version      1.4.1
// @description  Removes Reddit's nag popovers on mobile web (the "Sign in with Google" prompt and the "Get the Reddit app" sheet, and the app-only cover on mature media), answers Reddit's over-18 prompt and auto-reveals mature media (18+ only), and restores infinite scroll when Reddit cuts the feed off.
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

  // Wrappers that put an app-only prompt over real content. These are
  // unwrapped (their contents kept) rather than removed. Currently:
  //   <xpromo-nsfw-blocking-container>
  //     <shreddit-blurred-container reason="nsfw">   <- Reddit's normal web blur,
  //                                                     with its own "View NSFW content" button
  // The blocking container draws "use the app to verify..." over it, so hiding
  // it would hide the media too. Unwrapping leaves Reddit's web control in place.
  const UNWRAP = 'xpromo-nsfw-blocking-container';
  const APP_BUTTONS = 'a.viewInApp[slot="view-in-app-button"]';

  // ---------------------------------------------------------------------
  // Mature media. Reddit wraps it in <shreddit-blurred-container reason="nsfw">,
  // whose "View NSFW content" button just sets `blurred = false`. Two problems:
  //
  // 1. When the app cover reports itself shown, the container sets
  //    isNsfwAllowed = false (hiding that button) and deletes the real media
  //    (div[slot="revealed"]). We keep a copy and put it back.
  // 2. With the `over18=true` cookie (which this script sets, below), reveal
  //    mature media automatically instead of making you tap each post.
  //    Spoilers are never revealed.
  // ---------------------------------------------------------------------
  const BLUR = 'shreddit-blurred-container';
  const revealedCopies = new WeakMap(); // container -> clone of its revealed slot

  function confirmedOver18() {
    return /(?:^|;\s*)over18=(?:true|1)(?:;|$)/.test(document.cookie);
  }

  // Answer Reddit's "Are you over 18?" prompt for you: installing this script
  // is your confirmation (see the README). This sets the same cookie Reddit's
  // own "Yes, I'm Over 18" button sets. The first mature page you open was
  // already rendered without it, so reload that page once; a short cooldown
  // stops a reload loop if Reddit ignores the cookie (e.g. when logged in,
  // where Reddit uses an account setting instead).
  const OVER18_RELOAD_KEY = 'rrg-over18-reload';
  if (!confirmedOver18()) {
    document.cookie = 'over18=true; domain=.reddit.com; path=/; max-age=31536000; samesite=lax; secure';
  }
  function skipOver18Prompt() {
    if (!document.querySelector('guard-community-modal #nsfw-action-button')) return;
    let last = 0;
    try {
      last = Number(sessionStorage.getItem(OVER18_RELOAD_KEY)) || 0;
    } catch (_) {}
    if (Date.now() - last < 5 * 60 * 1000) return;
    try {
      sessionStorage.setItem(OVER18_RELOAD_KEY, String(Date.now()));
    } catch (_) {
      return; // can't record the attempt, so don't risk a loop
    }
    location.reload();
  }

  // Tampermonkey on Safari can run this script in an isolated JavaScript
  // world: it shares the page's elements and attributes, but not Reddit's
  // JS objects (custom element properties, `customElements`). So only use
  // the DOM here: `:defined` to see whether Reddit has set the element up,
  // and the reflected `blurred` attribute to reveal it.
  let blurRetry = null;
  let blurRetriesLeft = 40; // ~10s of retries while Reddit's code loads

  function fixBlur(c) {
    const revealed = c.querySelector(':scope > [slot="revealed"]');
    if (revealed && !revealedCopies.has(c)) revealedCopies.set(c, revealed.cloneNode(true));
    if (!revealed && revealedCopies.has(c)) c.append(revealedCopies.get(c).cloneNode(true));

    try {
      if (c.isNsfwAllowed === false) c.isNsfwAllowed = true; // only reachable from the page's world
    } catch (_) {}

    const wantReveal =
      c.getAttribute('reason') === 'nsfw' && c.hasAttribute('blurred') && !c.dataset.rrgRevealed && confirmedOver18();
    if (!wantReveal) return;
    if (!c.matches(':defined')) {
      // Removing the attribute before Reddit sets the element up would be undone
      // by its constructor, so try again shortly.
      if (!blurRetry && blurRetriesLeft-- > 0) {
        blurRetry = setTimeout(() => {
          blurRetry = null;
          document.querySelectorAll(BLUR).forEach(fixBlur);
        }, 250);
      }
      return;
    }
    c.dataset.rrgRevealed = '1'; // only once, so you can re-blur it yourself
    c.removeAttribute('blurred');
  }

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
    document.querySelectorAll(UNWRAP).forEach((el) => {
      el.querySelectorAll(APP_BUTTONS).forEach((a) => a.remove());
      el.replaceWith(...el.childNodes);
    });
    document.querySelectorAll(BLUR).forEach(fixBlur);
    skipOver18Prompt();

    const body = document.body;
    if (Date.now() < unlockUntil && body && body.classList.contains(SCROLL_LOCK)) {
      body.classList.remove(SCROLL_LOCK);
    }

    // Wait until the page has finished parsing, so Reddit's own loader (if
    // any) is already in the feed before we decide whether to take over.
    if (document.readyState !== 'loading') setupFeeds();
  }

  // ---------------------------------------------------------------------
  // Infinite scroll. On mobile, logged-out visitors get only the first few
  // posts: Reddit leaves out the loader that fetches the next page. The feed
  // still names the endpoint it would use (`reload-url`), so fetch the next
  // page from it ourselves when you near the bottom and append the posts.
  // ---------------------------------------------------------------------
  const feeds = new WeakMap(); // shreddit-feed -> state

  function redditHasOwnLoader(feed) {
    return !!feed.querySelector('faceplate-partial[src*="after="], faceplate-partial[loading="lazy"][src*="more-posts"]');
  }

  function setupFeed(feed) {
    if (feeds.has(feed) || !feed.getAttribute('reload-url') || redditHasOwnLoader(feed)) return;

    const state = {
      loading: false,
      done: false,
      seen: new Set(),
      after: null, // id of the last post loaded; Reddit prunes off-screen posts, so don't read it from the DOM
      emptyPages: 0,
      sentinel: document.createElement('div'),
    };
    feeds.set(feed, state);
    for (const a of feed.querySelectorAll('article[data-post-id]')) {
      state.seen.add(a.dataset.postId);
      state.after = a.dataset.postId;
    }
    if (!state.after) {
      feeds.delete(feed);
      return;
    }

    state.sentinel.style.cssText = 'padding:24px 16px;text-align:center;opacity:.6;font-size:14px;';
    feed.after(state.sentinel);

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) loadMore(feed, state, io);
      },
      { rootMargin: '1500px 0px' }
    );
    io.observe(state.sentinel);
    state.sentinel.addEventListener('click', () => loadMore(feed, state, io));
  }

  async function loadMore(feed, state, io) {
    if (state.loading || state.done || !feed.isConnected) return;
    state.loading = true;
    state.sentinel.textContent = 'Loading more posts…';
    let ok = false;
    try {
      const url = new URL(feed.getAttribute('reload-url'), location.origin);
      url.searchParams.set('after', btoa(state.after));
      const res = await fetch(url, { credentials: 'include' });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const doc = new DOMParser().parseFromString(await res.text(), 'text/html');

      const page = [...doc.querySelectorAll('article[data-post-id]')];
      if (page.length) state.after = page[page.length - 1].dataset.postId;

      let added = 0;
      for (const article of page) {
        const id = article.dataset.postId;
        if (state.seen.has(id)) continue;
        state.seen.add(id);
        const hr = document.createElement('hr');
        hr.className = 'border-0 border-b-sm border-solid border-b-neutral-border-weak';
        feed.append(document.adoptNode(article), hr);
        added++;
      }

      // A page of only repeats can happen when posts shift around; skip ahead
      // a couple of times before deciding the feed has really ended.
      state.emptyPages = added ? 0 : state.emptyPages + 1;
      if (!page.length || state.emptyPages >= 3) {
        state.done = true;
        state.sentinel.textContent = 'No more posts.';
        io.disconnect();
      } else {
        state.sentinel.textContent = '';
      }
      ok = true;
    } catch (err) {
      state.sentinel.textContent = 'Couldn’t load more posts. Tap to retry.';
    } finally {
      state.loading = false;
    }

    // If the new posts didn't fill the screen, keep going (but after an
    // error, wait for a tap instead of retrying in a loop).
    if (ok && !state.done && state.sentinel.getBoundingClientRect().top < innerHeight + 1500) {
      setTimeout(() => loadMore(feed, state, io), 0);
    }
  }

  function setupFeeds() {
    document.querySelectorAll('shreddit-feed').forEach(setupFeed);
  }

  new MutationObserver(clean).observe(document, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class'],
  });

  document.addEventListener('DOMContentLoaded', clean);
  clean();
})();
