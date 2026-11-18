(function () {
  "use strict";

  /* Sticky header: transparent over the hero, solid white once scrolled
     past it. Toggled directly on scroll — no rAF debounce gate, since a
     stuck boolean flag (e.g. a dropped frame while the tab is backgrounded)
     would permanently block every future update. A classList.toggle plus
     two offsetHeight reads is cheap enough to run on every scroll tick. */
  var header = document.querySelector(".site-header");
  /* Any dark full-bleed opening section the header is meant to float over —
     the home page's line-graphic banner, or the careers page's maroon
     block. Pages that open on white (articles, the policies) have none of
     these and carry .site-header--static-solid in the markup instead. */
  var hero = document.querySelector(".hero, .careers-hero");
  var footer = document.querySelector(".site-footer");
  var slopSection = document.querySelector(".slop-video");
  if (header && hero) {
    var applyHeaderState = function () {
      var threshold = hero.offsetHeight - header.offsetHeight;
      header.classList.toggle("site-header--solid", window.scrollY > threshold);

      /* Hide the sticky header while scrolling through the GenAI slop video
         section (so it doesn't obstruct the video or its headline) and once
         the footer scrolls into view. */
      var hideForVideo = false;
      if (slopSection) {
        var vRect = slopSection.getBoundingClientRect();
        hideForVideo = vRect.top <= window.innerHeight * 0.35 && vRect.bottom > header.offsetHeight;
      }
      var hideForFooter = false;
      if (footer) {
        var fRect = footer.getBoundingClientRect();
        hideForFooter = fRect.top < window.innerHeight && fRect.bottom > 0;
      }
      header.classList.toggle("site-header--hidden", hideForVideo || hideForFooter);
    };
    window.addEventListener("scroll", applyHeaderState, { passive: true });
    window.addEventListener("resize", applyHeaderState, { passive: true });
    /* Defer the initial check past first paint — reading window.scrollY
       synchronously here can race the browser's own scroll-restoration on
       reload (it can momentarily report a stale non-zero value before
       snapping back to 0, with no scroll event to re-trigger this check
       and correct it), which would wrongly latch the header solid. */
    window.addEventListener("pageshow", applyHeaderState);
    requestAnimationFrame(function () { requestAnimationFrame(applyHeaderState); });
  } else if (header && footer && "IntersectionObserver" in window) {
    var footerIo = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          header.classList.toggle("site-header--hidden", entry.isIntersecting);
        });
      },
      { threshold: 0 }
    );
    footerIo.observe(footer);
  }

  /* Hero line animation runs only while the hero is actually on screen.
     Two reasons: it restarts from the beginning when the visitor scrolls
     back up, rather than having looped unwatched the whole time they were
     down the page; and an infinite animation over 68 stroked paths costs
     nothing while parked.

     Removing the class strips the animation and drops each element to its
     resting state (fully drawn — see .hero-line in main.css), so a hero
     that's off screen is never blank. Re-adding it starts a fresh run,
     because the animation was genuinely absent in between. */
  if (hero && "IntersectionObserver" in window) {
    var heroIo = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          hero.classList.toggle("is-replaying", entry.isIntersecting);
        });
      },
      { threshold: 0 }
    );
    heroIo.observe(hero);
  }

  /* Mobile nav toggle */
  var toggle = document.querySelector(".nav-toggle");
  var links = document.querySelector(".site-nav__links");
  if (toggle && links) {
    var setNavOpen = function (open) {
      toggle.setAttribute("aria-expanded", String(open));
      links.classList.toggle("is-open", open);
      /* The panel covers the whole viewport below the bar, so lock page
         scroll behind it. Its own class rather than the contact modal's
         .has-modal-open: the nav's CTA opens that modal, and sharing one
         class would let whichever closed first unlock scroll for both. */
      document.body.classList.toggle("has-nav-open", open);
    };

    toggle.addEventListener("click", function () {
      setNavOpen(toggle.getAttribute("aria-expanded") !== "true");
    });

    /* Close on any link tap. Matters most for the same-page fragment
       links (#offerings, #engineered-by-veterans …): those scroll without
       a navigation, so a full-height panel would otherwise stay parked
       over the section it just jumped to. */
    links.addEventListener("click", function (event) {
      if (event.target.closest("a")) setNavOpen(false);
    });
  }

  /* Contact modal: every .js-open-contact button (nav, hero, offerings,
     closing CTA) keeps a real href — #contact or mailto: — as a no-JS
     fallback; here we intercept the click and open this instead. While
     open: focus moves into the dialog and is trapped there (Tab/Shift+Tab
     wrap at its first/last focusable element rather than escaping to the
     page behind it), Escape or clicking the backdrop/close button
     dismiss it, and focus returns to whichever button opened it. Body
     scroll is locked for the duration via .has-modal-open (see main.css)
     so the page behind the dialog can't be scrolled inadvertently. */
  var contactModal = document.getElementById("contact-modal");
  var contactForm = document.getElementById("contact-form");
  if (contactModal && contactForm) {
    var contactDialog = contactModal.querySelector(".contact-modal__dialog");
    var contactFields = contactForm.querySelector(".contact-form__fields");
    var contactSuccess = contactForm.querySelector(".contact-form__success");
    var contactError = contactForm.querySelector(".contact-form__error");
    var contactSubmit = contactForm.querySelector(".contact-form__submit");
    /* Read once at init, not per submit: the label is overwritten with
       "Sending…" while a submit is in flight, so re-reading it later would
       latch that placeholder in as the "original" and never recover. */
    var contactSubmitLabel = contactSubmit ? contactSubmit.textContent : "";
    var resetContactSubmit = function () {
      if (!contactSubmit) return;
      contactSubmit.disabled = false;
      contactSubmit.textContent = contactSubmitLabel;
    };
    var reduceMotionModal = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var lastFocusedBeforeModal = null;

    var getFocusableInDialog = function () {
      var nodes = contactDialog.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      );
      return Array.prototype.filter.call(nodes, function (el) { return el.offsetParent !== null; });
    };

    var onContactModalKeydown = function (e) {
      if (e.key === "Escape") {
        closeContactModal();
        return;
      }
      if (e.key !== "Tab") return;
      var focusables = getFocusableInDialog();
      if (!focusables.length) return;
      var first = focusables[0];
      var last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };

    var openContactModal = function (trigger) {
      lastFocusedBeforeModal = trigger || document.activeElement;
      if (trigger && trigger.dataset && trigger.dataset.engagement) {
        var engSelect = contactForm.querySelector("#cf-engagement");
        if (engSelect) {
          engSelect.value = trigger.dataset.engagement;
        }
      }
      contactModal.hidden = false;
      document.body.classList.add("has-modal-open");
      document.addEventListener("keydown", onContactModalKeydown);
      var focusFirst = function () {
        var focusables = getFocusableInDialog();
        (focusables[0] || contactDialog).focus();
      };
      if (reduceMotionModal) {
        contactModal.classList.add("is-open");
        focusFirst();
      } else {
        /* Same reasoning as the Card 6 draw-in fix elsewhere in this file:
           clearing [hidden] and adding the class that drives the
           opacity/transform transition in the same tick can skip the
           animation entirely, so the class add is deferred a frame. */
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            contactModal.classList.add("is-open");
          });
        });
        focusFirst();
      }
    };

    var closeContactModal = function () {
      contactModal.classList.remove("is-open");
      document.body.classList.remove("has-modal-open");
      document.removeEventListener("keydown", onContactModalKeydown);
      var finish = function () {
        contactModal.hidden = true;
        contactForm.reset();
        /* The button and the error note live outside .contact-form__fields, so
           form.reset() doesn't touch them — without this a modal reopened after
           a submit shows a blank form with a dead "Sending…" button. */
        resetContactSubmit();
        contactFields.hidden = false;
        contactSuccess.hidden = true;
        if (contactError) contactError.hidden = true;
        if (lastFocusedBeforeModal) lastFocusedBeforeModal.focus();
      };
      if (reduceMotionModal) {
        finish();
      } else {
        contactDialog.addEventListener("transitionend", finish, { once: true });
      }
    };

    document.querySelectorAll(".js-open-contact").forEach(function (btn) {
      btn.addEventListener("click", function (e) {
        e.preventDefault();
        openContactModal(btn);
      });
    });

    contactModal.querySelectorAll("[data-modal-dismiss]").forEach(function (el) {
      el.addEventListener("click", closeContactModal);
    });

    /* GitHub Pages can't run server-side code, so submissions go to a Google
       Apps Script Web App, whose doPost() appends a row to the enquiries
       spreadsheet and emails the team. Paste the /exec URL here (Deploy >
       New deployment > Web app, "Execute as: Me", "Who has access:
       Anyone" — /exec, not the /dev one, which only the signed-in author
       can reach).

       Posting via fetch rather than a plain form submit keeps the visitor in
       the modal instead of bouncing them to the script's own response page. */
    var CONTACT_ENDPOINT = "https://script.google.com/macros/s/AKfycbz8d4ph2hDD5kAxK5cgaIAU2esIs6CCnmE0NpG8iQD7sc3Tt1AxlCv2YjO23pL6TQg34A/exec";

    /* Which site a submission came from, so test entries are distinguishable
       from real enquiries in the sheet. Derived from the hostname rather
       than a build flag: this is a static site with no build step, so the
       identical main.js is served everywhere and the host is the only thing
       that actually differs between them. */
    var currentEnvironment = function () {
      var host = window.location.hostname;
      /* Empty hostname means the file:// protocol — the page was opened
         straight off disk rather than through a server. */
      if (!host || host === "localhost" || host === "127.0.0.1" || host === "::1" || /\.local$/.test(host)) {
        return "local";
      }
      if (host === "serifo.ai" || host === "www.serifo.ai") return "production";
      /* Anything else — the raw github.io host, a branch preview, a domain
         that shouldn't be serving this — is reported by name instead of
         being guessed at, so the sheet records what it actually was rather
         than mislabelling it as production. */
      return host;
    };

    contactForm.addEventListener("submit", function (e) {
      e.preventDefault();
      if (!contactForm.checkValidity()) {
        contactForm.reportValidity();
        return;
      }

      if (contactError) contactError.hidden = true;
      if (contactSubmit) {
        contactSubmit.disabled = true;
        contactSubmit.textContent = "Sending…";
      }

      var payload = {};
      new FormData(contactForm).forEach(function (value, key) {
        payload[key] = value;
      });

      var showSuccess = function () {
        /* resetContactSubmit even though the fields (and the button with
           them) are about to be hidden — closing the modal un-hides them
           again. */
        resetContactSubmit();
        /* Clear the answers as well as hiding them. closeContactModal()
           already resets on the way out, but that only runs if the visitor
           actually closes the dialog — this way the submitted values are
           gone the moment the send succeeds, rather than sitting in a
           hidden container waiting to be re-submitted. */
        contactForm.reset();
        contactFields.hidden = true;
        contactSuccess.hidden = false;
      };

      /* Honeypot: a filled botcheck means something invisible to people was
         completed, so the submission is dropped without being sent. The bot
         is shown the ordinary success state rather than an error, which
         gives it nothing to adapt to. */
      if (payload.botcheck) {
        showSuccess();
        return;
      }

      fetch(CONTACT_ENDPOINT, {
        method: "POST",
        /* Required, not stylistic. Apps Script answers a POST with a
           redirect to script.googleusercontent.com, and that hop sends no
           CORS headers, so an ordinary cross-origin request fails there.

           The consequence is an opaque response: this resolves the same way
           whether doPost() wrote the row or threw, so a genuine server-side
           failure can't be told apart from a success. .catch below still
           fires for network-level failures (offline, DNS, a blocked
           request), which is the case worth reporting to the visitor
           anyway; anything past that is a silent trust in the script. Watch
           the deployment's executions log for the rest.

           No Content-Type header for the same reason: no-cors permits only
           a handful of values and application/json isn't among them, so the
           browser would drop it. Apps Script reads the raw body through
           e.postData.contents regardless. */
        mode: "no-cors",
        /* Keys are the form's own field names; doPost() maps them onto the
           sheet's column order. botcheck is left out — it's the honeypot,
           handled above — and so are the old Web3Forms hidden fields, which
           no longer exist in the markup. */
        body: JSON.stringify({
          firstName: payload.firstName,
          lastName: payload.lastName,
          companyEmail: payload.companyEmail,
          companyName: payload.companyName,
          jobTitle: payload.jobTitle,
          engagementType: payload.engagementType,
          message: payload.message,
          environment: currentEnvironment()
        })
      })
        .then(showSuccess)
        .catch(function () {
          resetContactSubmit();
          if (!contactError) return;
          contactError.textContent =
            "Sorry — that didn't send. Please try again, or email us at hello@serifo.ai.";
          contactError.hidden = false;
        });
    });
  }

  /* "Copy link" (article page): copies the current page URL and shows a
     brief "Link Copied" tooltip (see .copy-tooltip in pages.css) next to
     the button rather than navigating the "#" href. navigator.clipboard
     is unavailable in some contexts (e.g. non-HTTPS), so it falls back
     to a temporary offscreen <textarea> + execCommand("copy"). */
  document.querySelectorAll(".js-copy-link").forEach(function (link) {
    var tooltip = link.querySelector(".copy-tooltip");
    var hideTimer = null;
    var showTooltip = function () {
      if (!tooltip) return;
      tooltip.classList.add("is-visible");
      if (hideTimer) clearTimeout(hideTimer);
      hideTimer = setTimeout(function () { tooltip.classList.remove("is-visible"); }, 1600);
    };
    var copyText = function (text) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        return navigator.clipboard.writeText(text);
      }
      var temp = document.createElement("textarea");
      temp.value = text;
      temp.style.position = "fixed";
      temp.style.opacity = "0";
      document.body.appendChild(temp);
      temp.select();
      try { document.execCommand("copy"); } catch (e) { /* best-effort fallback */ }
      document.body.removeChild(temp);
      return Promise.resolve();
    };
    link.addEventListener("click", function (e) {
      e.preventDefault();
      copyText(window.location.href).then(showTooltip);
    });
  });

  /* Quality-checks ticker (Figma node 65:6641): 8 rows of horizontally
     scrolling checklist terms, alternating scroll direction per row.
     Each row's track is duplicated once for a seamless 50% loop.

     Highlight logic: on every cycle, gather every .qc-check across all
     rows whose bounding box is currently fully inside the ticker
     container (getBoundingClientRect against the container's rect —
     the ticker loops endlessly, so there's no static "frame" to hand-
     author this against; it has to be measured live), grouped by row.
     Pick exactly 3 rows at random, with a minimum gap of 1 empty row
     between any two chosen rows (e.g. rows 1/3/5, never 1/2/anything),
     then pick one visible check within each chosen row. Exactly 3 are
     lit at a time — the previous set is cleared before the new one is
     chosen.

     Autoplays with no control of its own. prefers-reduced-motion is the
     only thing that holds it still, checked once at init. */
  var reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  (function setupQualityTicker() {
    var wrap = document.getElementById("quality-ticker");
    if (!wrap) return;
    var rows = Array.prototype.slice.call(wrap.querySelectorAll(".qc-row"));
    rows.forEach(function (row) {
      var track = row.querySelector(".qc-track");
      if (track) track.innerHTML += track.innerHTML;
    });

    /* Set once at init and never toggled: the ticker autoplays, and the
       only thing that stops it is the visitor's own reduced-motion setting.
       data-paused on the wrapper is what the CSS animations key off. */
    var paused = reduceMotion;
    var intervalId = null;
    var highlightCount = 3;
    var minRowGap = 2; // difference between row indices; 2 = at least 1 empty row between
    var cycleMs = 2200;

    if (paused) wrap.setAttribute("data-paused", "true");

    // Map of rowIndex -> array of fully-visible .qc-check elements in
    // that row right now.
    function visibleChecksByRow() {
      var containerRect = wrap.getBoundingClientRect();
      var byRow = {};
      rows.forEach(function (row, rowIndex) {
        var track = row.querySelector(".qc-track");
        if (!track) return;
        var checks = track.querySelectorAll(".qc-check");
        checks.forEach(function (el) {
          var r = el.getBoundingClientRect();
          if (r.left >= containerRect.left && r.right <= containerRect.right) {
            if (!byRow[rowIndex]) byRow[rowIndex] = [];
            byRow[rowIndex].push(el);
          }
        });
      });
      return byRow;
    }

    function shuffle(arr) {
      for (var i = arr.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
      }
      return arr;
    }

    function pickRowSpread(byRow, count) {
      var candidateRows = shuffle(Object.keys(byRow).map(Number));
      var chosenRows = [];
      candidateRows.forEach(function (rowIndex) {
        if (chosenRows.length >= count) return;
        var ok = chosenRows.every(function (r) { return Math.abs(r - rowIndex) >= minRowGap; });
        if (ok) chosenRows.push(rowIndex);
      });
      return chosenRows.map(function (rowIndex) {
        var options = byRow[rowIndex];
        return options[Math.floor(Math.random() * options.length)];
      });
    }

    function tick() {
      wrap.querySelectorAll(".qc-check.is-active").forEach(function (el) {
        el.classList.remove("is-active");
      });
      var byRow = visibleChecksByRow();
      var chosen = pickRowSpread(byRow, highlightCount);
      chosen.forEach(function (el) { el.classList.add("is-active"); });
    }

    function start() {
      if (intervalId) return;
      tick();
      intervalId = setInterval(tick, cycleMs);
    }
    if (!paused) start();
  })();

  /* Parallax drift for the stats section's decorative illustration: as
     the .stats section scrolls through the viewport, .stats__deco drifts
     from +40px to -40px — tied directly to scroll progress (not a
     one-shot transition), so it's moving for as long as the section is
     being scrolled past, not just on the way in. progress 0 = section
     top just entering at the viewport's bottom edge; progress 1 =
     section bottom just leaving at the viewport's top edge. */
  var statsSection = document.querySelector(".stats");
  var statsDeco = document.querySelector(".stats__deco");
  if (statsSection && statsDeco && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    var DRIFT_PX = 40;
    var tickScheduled = false;
    var applyParallax = function () {
      tickScheduled = false;
      var rect = statsSection.getBoundingClientRect();
      var vh = window.innerHeight;
      var progress = (vh - rect.top) / (rect.height + vh);
      progress = Math.min(1, Math.max(0, progress));
      var offset = DRIFT_PX - progress * (DRIFT_PX * 2);
      statsDeco.style.transform = "translateY(" + offset.toFixed(1) + "px)";
    };
    var onScroll = function () {
      if (!tickScheduled) {
        tickScheduled = true;
        requestAnimationFrame(applyParallax);
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    applyParallax();
  }

  /* Metric count-up for the stats section (99.9% / 80+ / 100%): fires
     every time .stats__row scrolls into view, not just once. Each number
     counts from 50% of its own target up to the target (not from 0),
     over a flat 1500ms with an ease-out curve, and reformats itself with
     its original prefix/suffix and decimal precision every frame so the
     "%"/"+" and e.g. "99.9"'s one decimal place never drop out mid-count.

     Each element's target/prefix/suffix/decimals is parsed ONCE up front
     into statInfos and reused on every later trigger — re-parsing from
     the live textContent on a repeat trigger would instead read back
     whatever number a run left behind if the user scrolled away before
     it finished, permanently corrupting the "target" to that
     interrupted mid-count value. runToken guards against that same
     interrupt-and-retrigger case a different way: if a new count-up
     starts for an element while an old one's rAF loop is still ticking,
     the old loop's stale closure would otherwise keep overwriting
     textContent alongside the new one. */
  var statsRow = document.querySelector(".stats__row");
  var statValues = document.querySelectorAll(".stat__value");
  if (statsRow && statValues.length && "IntersectionObserver" in window) {
    var parseStatValue = function (text) {
      var match = text.trim().match(/^([^\d]*)([\d.]+)([^\d]*)$/);
      if (!match) return null;
      var decimals = (match[2].split(".")[1] || "").length;
      return { prefix: match[1], target: parseFloat(match[2]), suffix: match[3], decimals: decimals };
    };
    var statInfos = Array.prototype.map
      .call(statValues, function (el) { return { el: el, info: parseStatValue(el.textContent) }; })
      .filter(function (item) { return item.info; });
    var easeOutCubic = function (t) { return 1 - Math.pow(1 - t, 3); };
    var animateCountUp = function (el, info) {
      var COUNT_DURATION_MS = 1500;
      var startValue = info.target * 0.5;
      var startTime = null;
      var runToken = {};
      el.__countUpToken = runToken;
      var tick = function (now) {
        if (el.__countUpToken !== runToken) return;
        if (startTime === null) startTime = now;
        var t = Math.min(1, (now - startTime) / COUNT_DURATION_MS);
        var value = startValue + (info.target - startValue) * easeOutCubic(t);
        el.textContent = info.prefix + value.toFixed(info.decimals) + info.suffix;
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    };
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      var countUpIo = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            if (entry.isIntersecting) {
              statInfos.forEach(function (item) { animateCountUp(item.el, item.info); });
            }
          });
        },
        { threshold: 0.2 }
      );
      countUpIo.observe(statsRow);
    }
  }

  /* Card 6 "cube line-by-line draw-in": each isometric cube is 9
     separate one-segment <path>s (6 outline edges + 3 spokes to center —
     see .hex-draw-path in index.html) rather than one compound path, so
     each individual line can draw in on its own instead of the whole
     cube revealing as a single continuous stroke. The dashoffset
     animation needs each path's own real length, which only the browser
     can measure (getTotalLength()), so this has to be JS-driven rather
     than a pure CSS transition. Setup runs immediately: dasharray is set
     to that length and dashoffset is set to the SAME length, which hides
     the whole stroke (nothing to show — the dash is exactly as long as
     the gap needed to hide it). revealHexDrawIn() — called from the
     row-trigger below once tile--cx's row centers — plays the actual
     draw-in via Element.animate() (the Web Animations API), not a CSS
     transition: a transition needs the property+value change to land in
     a later frame than the one that first enables it, which is easy to
     get wrong (an earlier version here set .style.transition and
     .style.strokeDashoffset in the same tick, so the browser had no
     "before" frame to animate from and just jumped straight to the end
     state with no visible draw-in). animate() has no such gotcha — it
     always plays the keyframes you give it regardless of prior state.

     Paths are in DOM order 9-per-cube, so index i maps to
     cubeIndex = floor(i/9), lineIndex = i%9 — each cube starts
     CUBE_DELAY_STEP after the previous one, and within a cube each line
     starts LINE_DELAY_STEP after the last, tracing the hexagon outline
     first and then the 3 internal spokes. A small base delay keeps the
     draw from running while the card is still near opacity:0, where it
     would be finished by the time anyone could see it (the same reason
     Card 1's arcs and Card 3's diamonds hold off briefly). The per-line
     stagger + duration is sized so the LAST line of the LAST cube
     finishes well inside the time the card is actually on screen — see
     the constants below for the arithmetic and why they shrank.
     cubic-bezier(0.16,1,0.3,1) (the same ease-out curve
     as Card 5's atom-spin) so each line decelerates into its stop rather
     than cutting off abruptly. */
  var hexDrawPaths = document.querySelectorAll(".hex-draw-path");
  var revealHexDrawIn = function () {};
  var resetHexDrawIn = function () {};
  if (hexDrawPaths.length && hexDrawPaths[0].getTotalLength) {
    var reduceMotionHexDraw = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var hexPathLengths = [];
    hexDrawPaths.forEach(function (path, i) {
      var length = path.getTotalLength();
      hexPathLengths[i] = length;
      path.style.strokeDasharray = length;
      path.style.strokeDashoffset = length;
    });
    /* Retimed from 3800ms total to 1320ms. The old numbers were sized to a
       "~3s draw budget" borrowed from the tile fade back when that fade was
       3s with a 0.4s stagger. The fade was cut to 0.7s with no stagger
       because scrolling at any normal speed left cards animating well after
       they had arrived — the same argument applies here and was never
       carried over. On a phone the card is 300px of a ~660px viewport and
       leaves in about a second, and the observer resets the draw on exit, so
       a 3.8s sequence never once reached its end: the cubes read as
       permanently half-drawn.

       BASE_DELAY drops 800 -> 150. Its old value was explicitly matched to
       tile--cx's transition-delay from .tile:nth-child(6), and that
       nth-child stagger no longer exists (see the note by .tile in
       main.css) — so it was 800ms of dead air over a card that had already
       finished fading in at 700ms. 150 just lets the fade get underway
       first.

       Last line now lands at 150 + 2*180 + 8*45 + 450 = 1320ms. */
    var HEX_LINES_PER_CUBE = 9;
    var HEX_CUBE_DELAY_STEP = 180;
    var HEX_LINE_DELAY_STEP = 45;
    var HEX_LINE_DURATION = 450;
    var HEX_BASE_DELAY = 150;
    var HEX_EASING = "cubic-bezier(0.16, 1, 0.3, 1)";
    if (reduceMotionHexDraw) {
      revealHexDrawIn = function () {
        hexDrawPaths.forEach(function (path) { path.style.strokeDashoffset = "0"; });
      };
    } else {
      revealHexDrawIn = function () {
        hexDrawPaths.forEach(function (path, i) {
          var cubeIndex = Math.floor(i / HEX_LINES_PER_CUBE);
          var lineIndex = i % HEX_LINES_PER_CUBE;
          var delay = HEX_BASE_DELAY + cubeIndex * HEX_CUBE_DELAY_STEP + lineIndex * HEX_LINE_DELAY_STEP;
          path.animate(
            [{ strokeDashoffset: hexPathLengths[i] }, { strokeDashoffset: 0 }],
            { duration: HEX_LINE_DURATION, delay: delay, easing: HEX_EASING, fill: "forwards" }
          );
        });
      };
    }
    /* Called from the row-trigger below when tile--cx's row leaves the
       centered band, so a later re-entry starts from fully hidden again
       instead of the finished (fully drawn) state Element.animate()'s
       fill:forwards left behind. Cancelling first is required — a
       finished animation's fill:forwards keeps overriding the element's
       own style.strokeDashoffset until the animation is actually
       cancelled, not just superseded by a later assignment. */
    resetHexDrawIn = function () {
      hexDrawPaths.forEach(function (path, i) {
        if (path.getAnimations) path.getAnimations().forEach(function (anim) { anim.cancel(); });
        path.style.strokeDashoffset = hexPathLengths[i];
      });
    };
  }

  /* Card 4 "ellipse draw-in": 12 real SVG <ellipse> elements sharing a
     center (see .orb-ellipse in index.html for the cx/cy/rx/ry values).
     Same getTotalLength()/Element.animate() technique as Card 6's cube
     lines just above — each ellipse's own measured perimeter becomes its
     stroke-dasharray, and dashoffset animates from that length to 0.

     Draw order is outer→inner rather than DOM order: ORB_TIER_BY_INDEX
     maps each ellipse's DOM index to a tier 0 (the two largest, ry=273.6
     & the biggest rx among that tied group) through 5 (the two
     smallest), so the four ellipses tied on ry=273.6 still resolve to a
     single consistent order (by rx, widest first) instead of an
     arbitrary DOM-order tiebreak. Starting the biggest arcs first and
     working inward is what makes the reveal read as "flowing inward
     toward the convergence point" rather than every ellipse appearing at
     once.

     No base delay here (unlike Card 6 above): no tile carries a
     transition-delay any more, and this card's draw reads fine starting
     with the fade rather than just after it. Tier delay step and duration
     are sized so the innermost tier (tier 5) finishes inside the time the
     card is actually on screen — see the constants below — and
     cubic-bezier(0.16,1,0.3,1) (Card 5's atom-spin curve) decelerates each
     ellipse into its stop instead of an abrupt cut. */
  var orbEllipses = document.querySelectorAll(".orb-ellipse");
  var revealOrbDrawIn = function () {};
  var resetOrbDrawIn = function () {};
  if (orbEllipses.length && orbEllipses[0].getTotalLength) {
    var reduceMotionOrbDraw = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var orbLengths = [];
    orbEllipses.forEach(function (ellipse, i) {
      var length = ellipse.getTotalLength();
      orbLengths[i] = length;
      ellipse.style.strokeDasharray = length;
      ellipse.style.strokeDashoffset = length;
    });
    var ORB_TIER_BY_INDEX = [5, 5, 4, 4, 3, 3, 0, 0, 1, 1, 2, 2];
    /* Retimed from 3000ms total to 1350ms, for the reason given at
       HEX_CUBE_DELAY_STEP above: this card shares the same stale ~3s budget
       and the same scroll-past problem on a phone. Last tier now lands at
       5*150 + 600 = 1350ms, alongside Card 6's 1320ms. */
    var ORB_TIER_DELAY_STEP = 150;
    var ORB_DURATION = 600;
    var ORB_EASING = "cubic-bezier(0.16, 1, 0.3, 1)";
    if (reduceMotionOrbDraw) {
      revealOrbDrawIn = function () {
        orbEllipses.forEach(function (ellipse) { ellipse.style.strokeDashoffset = "0"; });
      };
    } else {
      revealOrbDrawIn = function () {
        orbEllipses.forEach(function (ellipse, i) {
          var delay = ORB_TIER_BY_INDEX[i] * ORB_TIER_DELAY_STEP;
          ellipse.animate(
            [{ strokeDashoffset: orbLengths[i] }, { strokeDashoffset: 0 }],
            { duration: ORB_DURATION, delay: delay, easing: ORB_EASING, fill: "forwards" }
          );
        });
      };
    }
    /* Same reasoning as resetHexDrawIn above: cancel the finished
       Element.animate() call (its fill:forwards otherwise keeps holding
       dashoffset:0) and put each ellipse's dashoffset back to its full
       length so the next row-centered entry draws in from hidden again. */
    resetOrbDrawIn = function () {
      orbEllipses.forEach(function (ellipse, i) {
        if (ellipse.getAnimations) ellipse.getAnimations().forEach(function (anim) { anim.cancel(); });
        ellipse.style.strokeDashoffset = orbLengths[i];
      });
    };
  }

  /* Card 7 "cross mark segment draw-in": 9 cross/plus marks (.cross-mark),
     each composed of 4 individual line-segment <path>s (.cross-draw-path,
     36 segments total). Sized and measured via getTotalLength() and animated
     with Element.animate() in the same pattern as Card 6's cubes and Card 4's
     ellipses. Marks are staggered in DOM order matching their rotation delay,
     with each mark's 4 segments drawing in rapid succession. */
  var crossDrawPaths = document.querySelectorAll(".cross-draw-path");
  var revealCrossDrawIn = function () {};
  var resetCrossDrawIn = function () {};
  if (crossDrawPaths.length && crossDrawPaths[0].getTotalLength) {
    var reduceMotionCrossDraw = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var crossPathLengths = [];
    crossDrawPaths.forEach(function (path, i) {
      var length = path.getTotalLength();
      crossPathLengths[i] = length;
      path.style.strokeDasharray = length;
      path.style.strokeDashoffset = length;
    });
    var CROSS_SEGMENTS_PER_MARK = 4;
    var CROSS_MARK_DELAY_STEP = 180;
    var CROSS_SEG_DELAY_STEP = 40;
    var CROSS_SEG_DURATION = 450;
    var CROSS_BASE_DELAY = 150;
    var CROSS_EASING = "cubic-bezier(0.16, 1, 0.3, 1)";
    if (reduceMotionCrossDraw) {
      revealCrossDrawIn = function () {
        crossDrawPaths.forEach(function (path) { path.style.strokeDashoffset = "0"; });
      };
    } else {
      revealCrossDrawIn = function () {
        crossDrawPaths.forEach(function (path, i) {
          var markIndex = Math.floor(i / CROSS_SEGMENTS_PER_MARK);
          var segIndex = i % CROSS_SEGMENTS_PER_MARK;
          var delay = CROSS_BASE_DELAY + markIndex * CROSS_MARK_DELAY_STEP + segIndex * CROSS_SEG_DELAY_STEP;
          path.animate(
            [{ strokeDashoffset: crossPathLengths[i] }, { strokeDashoffset: 0 }],
            { duration: CROSS_SEG_DURATION, delay: delay, easing: CROSS_EASING, fill: "forwards" }
          );
        });
      };
    }
    resetCrossDrawIn = function () {
      crossDrawPaths.forEach(function (path, i) {
        if (path.getAnimations) path.getAnimations().forEach(function (anim) { anim.cancel(); });
        path.style.strokeDashoffset = crossPathLengths[i];
      });
    };
  }

  /* Per-tile reveal. Each card is observed on its own and reveals when it
     personally scrolls into view, which is what makes this follow the
     layout for free: stacked, cards arrive one at a time; two-up, the pair
     sharing a row crosses the threshold together; three-up, the three do.

     It used to observe hardcoded rows of three and reveal all of them the
     moment any one intersected. That was written when the grid was always
     3-across, and stopped being true once it became 1 / 2 / 3 columns by
     breakpoint — at 768px, two cards were on screen and a third revealed
     with them, off-screen.

     Repeatable, not one-shot: the observer is never unobserved, and
     .is-visible is removed again once a card leaves. Removing that class
     is enough to reset the CSS-driven cards (1, 2, 3, 5, 8, 9, and the tile's
     own fade/slide) since their revealed look exists only via a
     `.tile.is-visible …` rule — but Cards 4, 6, and 7 draw in via
     Element.animate() outside CSS entirely, so their finished
     fill:forwards animations need an explicit reset (see
     resetHexDrawIn/resetOrbDrawIn/resetCrossDrawIn above) or a later
     re-entry would find them already drawn instead of hidden. */
  var playTileDrawIn = function (tile) {
    if (tile.classList.contains("tile--cx")) revealHexDrawIn();
    if (tile.classList.contains("tile--social")) revealOrbDrawIn();
    if (tile.classList.contains("tile--competitive")) revealCrossDrawIn();
  };
  var resetTileDrawIn = function (tile) {
    if (tile.classList.contains("tile--cx")) resetHexDrawIn();
    if (tile.classList.contains("tile--social")) resetOrbDrawIn();
    if (tile.classList.contains("tile--competitive")) resetCrossDrawIn();
  };
  var allTiles = Array.prototype.slice.call(document.querySelectorAll(".tile"));
  if (allTiles.length) {
    if ("IntersectionObserver" in window) {
      var tileIo = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            var tile = entry.target;
            if (entry.isIntersecting && !tile.classList.contains("is-visible")) {
              tile.classList.add("is-visible");
              playTileDrawIn(tile);
            } else if (!entry.isIntersecting && tile.classList.contains("is-visible")) {
              tile.classList.remove("is-visible");
              resetTileDrawIn(tile);
            }
          });
        },
        /* Trim 12% off the bottom, so a card triggers as its top edge
           clears the lower eighth of the viewport — essentially as it
           scrolls in. This was "-40% 0px -40% 0px", shrinking the root to
           the middle 20%, which meant a card had to travel almost to the
           centre of the screen first: at any normal scroll speed it was on
           screen and still blank for most of a second. Nothing off the top,
           so a card stays revealed until it has fully left upward. */
        { rootMargin: "0px 0px -12% 0px", threshold: 0 }
      );
      allTiles.forEach(function (tile) { tileIo.observe(tile); });
    } else {
      allTiles.forEach(function (tile) {
        tile.classList.add("is-visible");
        playTileDrawIn(tile);
      });
    }
  }

  /* Scroll reveal for .pre-reveal elements — fires as soon as any part of
     the element is visible (unlike the row-centered reveal above), and
     fades/slides the element itself directly. Repeatable like the row
     reveal above: .is-visible toggles on and off with entry.isIntersecting
     directly (each element is observed independently here, so there's no
     multi-tile "row" state to reconcile the way the tile rows need). */
  var revealTargets = document.querySelectorAll(".pre-reveal");
  if ("IntersectionObserver" in window && revealTargets.length) {
    var io = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          entry.target.classList.toggle("is-visible", entry.isIntersecting);
        });
      },
      { threshold: 0.2 }
    );
    revealTargets.forEach(function (el) { io.observe(el); });
  } else {
    revealTargets.forEach(function (el) { el.classList.add("is-visible"); });
  }

  /* Veterans / Team bio toggle (mobile "Read more" / "Read less") */
  var bioToggles = document.querySelectorAll(".veterans__bio-toggle");
  bioToggles.forEach(function (btn) {
    btn.addEventListener("click", function () {
      var copy = btn.closest(".veterans__copy");
      if (!copy) return;
      var isExpanded = copy.classList.toggle("is-expanded");
      btn.setAttribute("aria-expanded", String(isExpanded));
      var textEl = btn.querySelector(".veterans__bio-toggle-text");
      if (textEl) {
        textEl.textContent = isExpanded ? "Read less" : "Read more";
      }
    });
  });

  /* Articles carousel (desktop horizontal scroll navigation) */
  var articlesList = document.querySelector(".articles__list");
  var articlesWrap = document.querySelector(".articles__carousel-wrap");
  if (articlesList && articlesWrap) {
    var nextBtn = articlesWrap.querySelector(".articles__nav-btn--next");
    var prevBtn = articlesWrap.querySelector(".articles__nav-btn--prev");
    var rightFade = articlesWrap.querySelector(".articles__fade--right");
    var leftFade = articlesWrap.querySelector(".articles__fade--left");

    var updateCarouselState = function () {
      var scrollLeft = articlesList.scrollLeft;
      var maxScroll = articlesList.scrollWidth - articlesList.clientWidth;
      var threshold = 15;

      var canScrollPrev = scrollLeft > threshold;
      var canScrollNext = scrollLeft < maxScroll - threshold;

      if (prevBtn) {
        prevBtn.classList.toggle("is-visible", canScrollPrev);
        prevBtn.setAttribute("aria-hidden", String(!canScrollPrev));
        if (canScrollPrev) {
          prevBtn.removeAttribute("tabindex");
        } else {
          prevBtn.setAttribute("tabindex", "-1");
        }
      }

      if (leftFade) {
        leftFade.classList.toggle("is-visible", canScrollPrev);
      }

      if (nextBtn) {
        nextBtn.classList.toggle("is-hidden", !canScrollNext);
        nextBtn.setAttribute("aria-hidden", String(!canScrollNext));
        if (canScrollNext) {
          nextBtn.removeAttribute("tabindex");
        } else {
          nextBtn.setAttribute("tabindex", "-1");
        }
      }

      if (rightFade) {
        rightFade.classList.toggle("is-hidden", !canScrollNext);
      }
    };

    var getScrollStep = function (direction) {
      var cards = articlesList.querySelectorAll(".article-card");
      if (cards.length < 2) return 350;
      var current = articlesList.scrollLeft;
      var threshold = 8;
      if (direction === "next") {
        for (var i = 0; i < cards.length; i++) {
          if (cards[i].offsetLeft > current + threshold) {
            return cards[i].offsetLeft - current;
          }
        }
      } else if (direction === "prev") {
        for (var j = cards.length - 1; j >= 0; j--) {
          if (cards[j].offsetLeft < current - threshold) {
            return current - cards[j].offsetLeft;
          }
        }
      }
      return cards[1].offsetLeft - cards[0].offsetLeft;
    };

    if (nextBtn) {
      nextBtn.addEventListener("click", function () {
        articlesList.scrollBy({ left: getScrollStep("next"), behavior: "smooth" });
      });
    }

    if (prevBtn) {
      prevBtn.addEventListener("click", function () {
        articlesList.scrollBy({ left: -getScrollStep("prev"), behavior: "smooth" });
      });
    }

    articlesList.addEventListener("scroll", updateCarouselState, { passive: true });
    window.addEventListener("resize", updateCarouselState, { passive: true });
    window.addEventListener("pageshow", updateCarouselState);
    requestAnimationFrame(updateCarouselState);
  }

  /* -------------------------------------------------------------------- */
  /* GenAI Slop inline video showcase (Figma node 1693:3288)              */
  /* Video file starts directly at 00:00:02:08 (after Serifo logo card).  */
  /* Auto-plays muted when scrolled into view, pauses when out of view,   */
  /* and clicking anywhere plays the full clip from start with sound.     */
  /* -------------------------------------------------------------------- */
  var slopStage = document.querySelector('[data-component="slop-video"]');
  if (slopStage) {
    var slopVideo = slopStage.querySelector(".slop-video__media");
    var slopOverlay = slopStage.querySelector(".slop-video__overlay");
    var isFullMode = false;
    var isInView = false;
    var hoverTimer = null;

    var showHoverOverlay = function () {
      if (!isFullMode) return;
      slopStage.classList.add("is-controls-visible");
      if (hoverTimer) clearTimeout(hoverTimer);
      if (slopVideo && !slopVideo.paused) {
        hoverTimer = setTimeout(function () {
          slopStage.classList.remove("is-controls-visible");
        }, 2500);
      }
    };

    var hideHoverOverlay = function () {
      if (hoverTimer) clearTimeout(hoverTimer);
      if (slopVideo && slopVideo.paused && isFullMode) {
        slopStage.classList.add("is-controls-visible");
      } else {
        slopStage.classList.remove("is-controls-visible");
      }
    };

    slopStage.addEventListener("mouseenter", showHoverOverlay);
    slopStage.addEventListener("mousemove", showHoverOverlay);
    slopStage.addEventListener("mouseleave", hideHoverOverlay);

    slopStage.addEventListener("contextmenu", function (event) {
      event.preventDefault();
    });

    var tryPlayPreview = function () {
      if (!slopVideo || isFullMode || !isInView) return;
      slopVideo.muted = true;
      slopVideo.defaultMuted = true;
      slopVideo.setAttribute("muted", "");
      var playPromise = slopVideo.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(function () {});
      }
    };

    if (slopVideo) {
      slopVideo.addEventListener("canplay", function () {
        if (!isFullMode && isInView && slopVideo.paused) {
          tryPlayPreview();
        }
      });

      slopVideo.addEventListener("pause", function () {
        if (isFullMode) {
          if (hoverTimer) clearTimeout(hoverTimer);
          slopStage.classList.add("is-controls-visible");
        }
      });

      slopVideo.addEventListener("play", function () {
        if (isFullMode) {
          showHoverOverlay();
        }
      });

      slopVideo.addEventListener("ended", function () {
        if (isFullMode) {
          isFullMode = false;
          if (hoverTimer) clearTimeout(hoverTimer);
          slopStage.classList.remove("is-playing", "is-controls-visible");
          slopVideo.controls = false;
          slopVideo.loop = true;
          slopVideo.muted = true;
          try {
            slopVideo.currentTime = 0;
          } catch (e) {}
          if (isInView) {
            tryPlayPreview();
          }
        }
      });
    }

    var startFullPlayback = function (event) {
      if (event) event.preventDefault();
      if (!slopVideo || isFullMode) return;
      isFullMode = true;
      slopStage.classList.add("is-playing");
      slopVideo.loop = false;
      slopVideo.muted = false;
      slopVideo.volume = 1;
      slopVideo.controls = true;
      try {
        slopVideo.currentTime = 0;
      } catch (e) {}
      var playPromise = slopVideo.play();
      if (playPromise && typeof playPromise.catch === "function") {
        playPromise.catch(function () {});
      }
    };

    if (slopOverlay) {
      slopOverlay.addEventListener("click", startFullPlayback);
      slopOverlay.addEventListener("keydown", function (event) {
        if (event.key === "Enter" || event.key === " ") {
          startFullPlayback(event);
        }
      });
    }

    if (slopVideo && "IntersectionObserver" in window) {
      var slopIo = new IntersectionObserver(
        function (entries) {
          entries.forEach(function (entry) {
            isInView = entry.isIntersecting;
            if (entry.isIntersecting) {
              if (!isFullMode) {
                tryPlayPreview();
              }
            } else {
              /* Pause whenever scrolled out of frame (both preview & full mode) */
              slopVideo.pause();
            }
          });
        },
        { threshold: 0.15 }
      );
      slopIo.observe(slopStage);
    }
  }
})();
