/* Recruitify Assistant — scroll-triggered reveal for the editorial landing page. */
(() => {
  "use strict";

  const root = document.documentElement;
  const targets = Array.from(document.querySelectorAll("[data-reveal]"));
  if (!targets.length) return;

  const reduceMotion = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (reduceMotion || typeof IntersectionObserver !== "function") {
    targets.forEach((element) => element.classList.add("is-visible"));
    return;
  }

  root.classList.add("has-reveal");

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      });
    },
    { threshold: 0.12, rootMargin: "0px 0px -6% 0px" }
  );

  targets.forEach((element) => observer.observe(element));
})();
