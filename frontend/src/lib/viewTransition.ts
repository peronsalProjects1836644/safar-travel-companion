import { useEffect } from "react";
import { flushSync } from "react-dom";
import { useNavigate } from "react-router-dom";

type Doc = Document & { startViewTransition?: (update: () => void | Promise<void>) => { finished: Promise<void> } };

/**
 * Cross-fades between routes with the View Transitions API. A card photo grows into the place page.
 * Browsers without the API, and people who ask for less motion, get the normal instant navigation.
 */
export function useViewTransitionLinks() {
  const navigate = useNavigate();
  useEffect(() => {
    const doc = document as Doc;
    if (!doc.startViewTransition) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)");
    const onClick = (e: MouseEvent) => {
      if (reduce.matches || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target || a.hasAttribute("download") || a.origin !== location.origin) return;
      const to = a.pathname + a.search + a.hash;
      if (to === location.pathname + location.search + location.hash) return;
      e.preventDefault();
      e.stopPropagation();
      const photo = a.pathname.startsWith("/places/") ? a.querySelector<HTMLElement>(".photo-wrap") : null;
      photo?.style.setProperty("view-transition-name", "place-photo");
      const vt = doc.startViewTransition!(() => { flushSync(() => navigate(to)); });
      void vt.finished.finally(() => photo?.style.removeProperty("view-transition-name"));
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [navigate]);
}
