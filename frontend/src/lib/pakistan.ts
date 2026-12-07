// A simplified outline of Pakistan for the Home map. It is an illustration, not a survey-grade border.
const OUTLINE: [number, number][] = [
  [61.6, 25.08], [61.64, 25.65], [62.1, 26.23], [62.75, 26.35], [63.2, 26.65], [63.25, 27.1], [62.8, 27.25], [62.78, 28.25],
  [61.65, 28.8], [61.7, 29.4], [62.4, 29.4], [63.6, 29.5], [64.15, 29.4], [64.95, 29.55], [65.6, 29.75], [66.25, 29.85],
  [66.4, 30.35], [66.35, 30.95], [67.1, 31.3], [67.8, 31.55], [68.25, 31.8], [69.2, 31.92], [69.3, 32.5], [69.55, 33.05],
  [70.05, 33.2], [70.55, 33.95], [71.1, 34.05], [71.15, 34.5], [71.6, 35.15], [71.3, 35.6], [71.55, 36.05], [71.85, 36.55],
  [72.6, 37.0], [73.3, 36.85], [74.2, 37.05], [74.85, 37.0], [75.3, 37.0], [75.5, 36.75], [76.0, 36.9], [76.8, 36.2],
  [77.8, 35.5], [77.2, 35.0], [76.2, 34.8], [75.2, 34.6], [74.5, 34.8], [74.1, 34.6], [74.2, 34.4], [73.9, 34.0],
  [74.3, 33.5], [74.0, 33.1], [74.5, 32.75], [74.65, 32.45], [74.7, 32.1], [74.55, 31.75], [74.55, 31.1], [74.05, 31.05],
  [73.55, 30.5], [73.05, 30.0], [72.05, 29.1], [71.1, 28.3], [70.45, 28.0], [70.15, 27.6], [70.15, 27.0], [69.55, 26.65],
  [69.6, 26.2], [70.1, 25.7], [70.3, 25.2], [70.8, 24.8], [71.05, 24.4], [70.1, 24.2], [69.6, 24.2], [68.9, 23.9],
  [68.35, 23.75], [67.5, 24.05], [67.2, 24.45], [66.7, 24.75], [66.7, 25.35], [66.2, 25.5], [65.4, 25.35], [64.6, 25.15],
  [63.5, 25.15], [62.4, 25.1],
];

export const MAP_W = 460;
export const MAP_H = 430;
const LNG = [60.8, 77.9] as const;
const LAT = [23.5, 37.2] as const;

export function project(lng: number, lat: number): [number, number] {
  const x = 14 + ((lng - LNG[0]) / (LNG[1] - LNG[0])) * (MAP_W - 28);
  const y = 14 + ((LAT[1] - lat) / (LAT[1] - LAT[0])) * (MAP_H - 28);
  return [Math.round(x * 10) / 10, Math.round(y * 10) / 10];
}

/** Closed outline with softened corners. */
export function outlinePath(): string {
  const pts = OUTLINE.map(([lng, lat]) => project(lng, lat));
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const n = pts.length;
  let d = `M${mid(pts[n - 1], pts[0]).join(" ")}`;
  for (let i = 0; i < n; i++) d += ` Q${pts[i].join(" ")} ${mid(pts[i], pts[(i + 1) % n]).join(" ")}`;
  return d + "Z";
}

/** The same softened outline as a list of points, for the 3D hero. */
export function outlinePolygon(): [number, number][] {
  const pts = OUTLINE.map(([lng, lat]) => project(lng, lat));
  const n = pts.length;
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const p0 = mid(pts[(i + n - 1) % n], pts[i]);
    const c = pts[i];
    const p1 = mid(pts[i], pts[(i + 1) % n]);
    for (let s = 0; s < 4; s++) {
      const t = s / 4;
      out.push([(1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0], (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]]);
    }
  }
  return out;
}
