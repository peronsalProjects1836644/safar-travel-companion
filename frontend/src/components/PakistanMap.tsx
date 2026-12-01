import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import type { Destination } from "@/api/types";
import { MAP_H, MAP_W, outlinePath, project } from "@/lib/pakistan";
import { cn } from "@/lib/cn";

/** Home explorer: every destination is a pin. Pins are keyboard focusable and work by tap. */
export function PakistanMap({ destinations, selected, onSelect }: { destinations: Destination[]; selected?: string; onSelect: (name: string) => void }) {
  const { t } = useTranslation();
  const outline = useMemo(outlinePath, []);
  const pins = useMemo(
    () => destinations.map((d) => ({ d, xy: project(d.lng, d.lat) })).sort((a, b) => a.xy[1] - b.xy[1]),
    [destinations],
  );
  return (
    <svg viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="mx-auto w-full max-w-[40rem]" role="group" aria-label={t("Map of Pakistan with destinations")}>
      <defs>
        <linearGradient id="pk-fill" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#1f8a88" stopOpacity="0.5" />
          <stop offset="1" stopColor="#14625f" stopOpacity="0.28" />
        </linearGradient>
      </defs>
      <path d={outline} fill="url(#pk-fill)" className="fade-in" />
      <path d={outline} fill="none" stroke="#8fd3cf" strokeWidth="1.6" strokeLinejoin="round" pathLength={1} className="route-draw" style={{ ["--len" as string]: 1 }} />
      {pins.map(({ d, xy }, i) => {
        const on = d.name === selected;
        return (
          <g
            key={d.name}
            role="button"
            tabIndex={0}
            aria-label={`${d.name}, ${t("{{n}} places", { n: d.count })}`}
            aria-pressed={on}
            onClick={() => onSelect(d.name)}
            onMouseEnter={() => onSelect(d.name)}
            onFocus={() => onSelect(d.name)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), onSelect(d.name))}
            className="stop-pop cursor-pointer outline-none"
            style={{ animationDelay: `${0.9 + i * 0.07}s` }}
          >
            <circle cx={xy[0]} cy={xy[1]} r="14" fill="transparent" />
            {on && <circle cx={xy[0]} cy={xy[1]} r="9" fill="none" stroke="#f0a35e" strokeWidth="2" className="pin-ring" />}
            <circle cx={xy[0]} cy={xy[1]} r={on ? 6.5 : 4.5} fill={on ? "#f0a35e" : "#fcebd8"} stroke={on ? "#fff" : "#12282d"} strokeWidth={on ? 2.5 : 1.5} className={cn("transition-all duration-200")} />
            {on && (
              <text x={xy[0]} y={xy[1] - 15} textAnchor="middle" className="fill-white font-display text-[13px] font-semibold" style={{ paintOrder: "stroke", stroke: "#12282d", strokeWidth: 3 }}>
                {d.name.split(" & ")[0]}
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}
