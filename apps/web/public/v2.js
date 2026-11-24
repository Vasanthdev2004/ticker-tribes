/* Motion for the second design (lib/site/shell2.ts loads it on every site page).
   Smooth wheel scrolling (Lenis, /vendor/lenis.min.js), the home page's entrance, reveals as blocks come into
   view, figures that count up to their real value, a statement that lights word by word, marks that drift with
   the pointer and the scroll, and a light that follows the pointer on the blue band.
   Nothing here changes content: with reduced motion, or without this file, every page reads the same. */
(() => {
  const root = document.documentElement;
  window.__v2 = true; // the head's fallback timer shows everything if this file never ran
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));

  // the nav gains a hairline once the page has moved
  const nav = $(".v2-nav");
  const onScrollNav = () => nav && nav.classList.toggle("is-scrolled", scrollY > 8);
  addEventListener("scroll", onScrollNav, { passive: true });
  onScrollNav();

  if (still) {
    root.classList.add("v2-safe");
    return;
  }

  // ── smooth scrolling ────────────────────────────────────────────────────────────────────────────
  let lenis = null;
  if (window.Lenis && matchMedia("(pointer: fine)").matches) {
    $$(".tt-panel--feed, [data-scroll-own]").forEach((el) => el.setAttribute("data-lenis-prevent", ""));
    lenis = new window.Lenis({ lerp: 0.11, wheelMultiplier: 1, anchors: { offset: -84 } });
    const raf = (t) => {
      lenis.raf(t);
      requestAnimationFrame(raf);
    };
    requestAnimationFrame(raf);
  }

  // ── split helpers ───────────────────────────────────────────────────────────────────────────────
  /** Wraps each word of an element's text in spans (keeps <br>), for the headline rise and the statement. */
  function words(el, cls) {
    const out = [];
    [...el.childNodes].forEach((node) => {
      if (node.nodeType !== 3) return;
      const frag = document.createDocumentFragment();
      node.textContent.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) return frag.appendChild(document.createTextNode(" "));
        const outer = document.createElement("span");
        outer.className = cls;
        const inner = document.createElement("span");
        inner.textContent = part;
        outer.appendChild(inner);
        frag.appendChild(outer);
        out.push(outer);
      });
      node.replaceWith(frag);
    });
    return out;
  }

  // ── the home page's entrance ────────────────────────────────────────────────────────────────────
  const h1 = $(".v2-hero h1");
  if (h1) {
    h1.setAttribute("aria-label", h1.textContent.trim());
    words(h1, "v2-word").forEach((w, i) => w.style.setProperty("--i", i));
    $$(".v2-window__rows li").forEach((li, i) => li.style.setProperty("--i", i));
    requestAnimationFrame(() => root.classList.add("v2-in"));
  }

  // ── reveal blocks as they come into view ────────────────────────────────────────────────────────
  const targets = [
    ".v2-orbit__words > *", ".v2-head > *", ".v2-armies > li", ".v2-cell", ".v2-faq > div:first-child", ".v2-faq__list details", ".v2-cta", ".v2-footer__cols > *",
    ".tt-phero__text > *", ".tt-phero__side", ".tt-glass > div", ".tt-podium__item", ".tt-panel", ".tt-rule", ".tt-rankcard", ".app-figs > div", ".tt-ladder-grid > *",
  ];
  const seen = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add("is-in");
        seen.unobserve(e.target);
      });
    },
    { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
  );
  $$(targets.join(",")).forEach((el) => {
    if (el.closest(".v2-hero")) return;
    const sibs = [...el.parentElement.children].filter((c) => c.matches(targets.join(",")));
    el.style.setProperty("--rv-d", `${Math.min(sibs.indexOf(el), 9) * 70}ms`);
    el.setAttribute("data-rv", "");
    seen.observe(el);
  });
  root.classList.add("v2-js");

  // ── figures count up to their value ─────────────────────────────────────────────────────────────
  const FIG = /^(\s*[+−\-±$#]?\s*)(\d[\d,]*)(\.\d+)?(.*)$/s;
  function countUp(el) {
    const node = [...el.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    if (!node) return;
    const m = node.textContent.match(FIG);
    if (!m) return;
    const end = parseFloat((m[2] + (m[3] || "")).replace(/,/g, ""));
    if (!isFinite(end) || end === 0) return;
    const decimals = m[3] ? m[3].length - 1 : 0;
    const full = node.textContent;
    const t0 = performance.now();
    const dur = 900;
    const step = (t) => {
      // the War Room refreshes its figures in place: stop if the node was replaced meanwhile
      if (!node.isConnected) return;
      const p = clamp((t - t0) / dur);
      const v = end * (1 - Math.pow(1 - p, 3));
      node.textContent = p >= 1 ? full : `${m[1]}${v.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}${m[4]}`;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  const counted = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        counted.unobserve(e.target);
        const leaf = e.target.querySelector("[data-war-part]") || e.target;
        countUp(leaf);
      });
    },
    { threshold: 0.6 },
  );
  $$(".tt-glass dd, .v2-rules dd, .tt-rule b, .tt-podium__big, .tt-warline b, .app-figs dd").forEach((el) => {
    if (el.querySelector("time, [data-until], [data-war-until], .tt-podium__addr")) return;
    counted.observe(el);
  });

  // ── charts draw themselves ──────────────────────────────────────────────────────────────────────
  const drawn = new IntersectionObserver(
    (entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return;
        drawn.unobserve(e.target);
        e.target.classList.add("is-drawn");
      });
    },
    { threshold: 0.35 },
  );
  $$(".v2-chart").forEach((svg) => {
    $$("polyline", svg).forEach((line, i) => {
      line.setAttribute("pathLength", "1");
      line.style.setProperty("--i", i);
    });
    drawn.observe(svg);
  });

  // ── scroll-linked pieces: the statement, the orbit, the footer word ─────────────────────────────
  const statement = $(".v2-statement p");
  const lit = statement ? words(statement, "v2-lit") : [];
  const stage = $(".v2-orbit__stage");
  const cards = $$(".v2-orbit__card");
  cards.forEach((c, i) => c.style.setProperty("--depth", String(0.5 + ((i * 7) % 10) / 10)));
  const word = $(".v2-footer__word");

  let ticking = false;
  function frame() {
    ticking = false;
    const vh = innerHeight;
    if (statement) {
      const r = statement.getBoundingClientRect();
      const p = clamp((vh * 0.82 - r.top) / (vh * 0.5 + r.height));
      lit.forEach((w, i) => w.classList.toggle("is-lit", i / lit.length < p));
    }
    if (stage) {
      const r = stage.getBoundingClientRect();
      if (r.bottom > 0 && r.top < vh) {
        const p = clamp((vh - r.top) / (vh + r.height));
        stage.style.setProperty("--p", (p - 0.5).toFixed(4));
      }
    }
    if (word) {
      const r = word.getBoundingClientRect();
      if (r.top < vh) word.style.setProperty("--rise", `${(clamp((vh - r.top) / (r.height * 1.4)) * 100).toFixed(1)}%`);
    }
  }
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(frame);
  };
  addEventListener("scroll", onScroll, { passive: true });
  addEventListener("resize", onScroll, { passive: true });
  frame();

  // ── pointer: the marks lean toward it, the blue band keeps a light under it ─────────────────────
  if (matchMedia("(pointer: fine)").matches) {
    if (stage) {
      stage.addEventListener("pointermove", (e) => {
        const r = stage.getBoundingClientRect();
        stage.style.setProperty("--mx", ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
        stage.style.setProperty("--my", ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
      });
      stage.addEventListener("pointerleave", () => {
        stage.style.setProperty("--mx", "0");
        stage.style.setProperty("--my", "0");
      });
    }
    $$(".v2-band, .v2-cta, .tt-podium__item.is-1 .tt-podium__card").forEach((band) => {
      band.addEventListener("pointermove", (e) => {
        const r = band.getBoundingClientRect();
        band.style.setProperty("--gx", `${(e.clientX - r.left).toFixed(0)}px`);
        band.style.setProperty("--gy", `${(e.clientY - r.top).toFixed(0)}px`);
        band.classList.add("has-light");
      });
      band.addEventListener("pointerleave", () => band.classList.remove("has-light"));
    });
  }
})();
