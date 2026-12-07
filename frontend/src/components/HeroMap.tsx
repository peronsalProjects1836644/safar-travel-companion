import { lazy, Suspense, useEffect, useState } from "react";
import type { Destination } from "@/api/types";
import { useTheme } from "@/lib/theme";
import { PakistanMap } from "./PakistanMap";

// three.js is only fetched after the page is interactive, and only when the device can take it.
const Hero3D = lazy(() => import("./Hero3D"));

const SESSION_KEY = "safar.hero3d";

type Nav = Navigator & { connection?: { saveData?: boolean; effectiveType?: string }; deviceMemory?: number };

/** Why the 3D hero is not allowed, or null when it is. The flat map is shown instead in every refused case. */
export function hero3dBlocker(): string | null {
  if (import.meta.env.VITE_HERO_3D === "off") return "turned off by setting";
  try {
    if (sessionStorage.getItem(SESSION_KEY) === "off") return "fell back earlier this visit";
  } catch { /* storage unavailable */ }
  if (new URLSearchParams(location.search).get("hero") === "flat") return "flat map requested";
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return "reduced motion";
  const nav = navigator as Nav;
  if (nav.connection?.saveData) return "save data is on";
  if (nav.connection?.effectiveType === "slow-2g" || nav.connection?.effectiveType === "2g") return "slow connection";
  if ((nav.hardwareConcurrency ?? 8) < 4) return "few CPU cores";
  if (nav.deviceMemory !== undefined && nav.deviceMemory < 4) return "low memory";
  try {
    const c = document.createElement("canvas");
    const gl = c.getContext("webgl2") ?? c.getContext("webgl");
    if (!gl) return "no WebGL";
    gl.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    return "no WebGL";
  }
  return null;
}

/** The Home hero map. Flat SVG first, always. The 3D scene fades in over it only when everything allows it. */
export default function HeroMap({ destinations, selected, onSelect }: { destinations: Destination[]; selected?: string; onSelect: (name: string) => void }) {
  const { resolved } = useTheme();
  const [blocked] = useState(hero3dBlocker);
  const [armed, setArmed] = useState(false);
  const [ready, setReady] = useState(false);
  const [fallback, setFallback] = useState<string | null>(null);

  useEffect(() => {
    if (blocked || fallback) return;
    let timer = 0, idle = 0;
    const arm = () => {
      const w = window as Window & { requestIdleCallback?: Window["requestIdleCallback"] };
      if (w.requestIdleCallback) idle = w.requestIdleCallback(() => setArmed(true), { timeout: 2500 });
      else timer = window.setTimeout(() => setArmed(true), 800);
    };
    if (document.readyState === "complete") arm();
    else window.addEventListener("load", arm, { once: true });
    return () => {
      window.removeEventListener("load", arm);
      if (idle) (window as Window & { cancelIdleCallback?: (h: number) => void }).cancelIdleCallback?.(idle);
      clearTimeout(timer);
    };
  }, [blocked, fallback]);

  const mode = ready && !fallback ? "3d" : "flat";
  return (
    <div className="relative mx-auto w-full max-w-[40rem]" data-hero={mode} data-hero-reason={fallback ?? blocked ?? ""}>
      <div className={`transition-[opacity,visibility] duration-700 ${mode === "3d" ? "invisible opacity-0" : "visible opacity-100"}`}>
        <PakistanMap destinations={destinations} selected={selected} onSelect={onSelect} />
      </div>
      {armed && !blocked && !fallback && (
        <div className={`absolute inset-0 transition-opacity duration-700 ${ready ? "opacity-100" : "opacity-0"}`}>
          <Suspense fallback={null}>
            <Hero3D
              destinations={destinations}
              selected={selected}
              onSelect={onSelect}
              theme={resolved}
              onReady={() => setReady(true)}
              onFallback={(reason) => {
                setReady(false);
                setFallback(reason);
                try { sessionStorage.setItem(SESSION_KEY, "off"); } catch { /* storage unavailable */ }
              }}
            />
          </Suspense>
        </div>
      )}
    </div>
  );
}
