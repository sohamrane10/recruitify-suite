import { useEffect } from "react";
import { useLocation } from "react-router-dom";

const SELECTOR = "main section, main article, main .card, .card, [data-reveal]";

/**
 * Adds a scroll-triggered entrance to sections, cards and marked elements.
 * Elements stay visible when motion is reduced or IntersectionObserver is absent.
 */
export default function ScrollReveal() {
  const location = useLocation();

  useEffect(() => {
    const reduceMotion =
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduceMotion || typeof IntersectionObserver !== "function") return undefined;

    const seen = new WeakSet();
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -4% 0px" }
    );

    function scan(scope) {
      if (!scope) return;
      if (scope.nodeType === 1 && scope.matches(SELECTOR)) observe(scope);
      if (scope.querySelectorAll) scope.querySelectorAll(SELECTOR).forEach(observe);
    }

    function observe(element) {
      if (!element || seen.has(element)) return;
      seen.add(element);
      element.classList.add("reveal");
      observer.observe(element);
    }

    scan(document);

    const mutations = new MutationObserver((records) => {
      records.forEach((record) => {
        record.addedNodes.forEach((node) => {
          if (node.nodeType === 1) scan(node);
        });
      });
    });
    mutations.observe(document.body, { childList: true, subtree: true });

    return () => {
      observer.disconnect();
      mutations.disconnect();
    };
  }, [location.pathname]);

  return null;
}
