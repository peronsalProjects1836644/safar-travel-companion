// Refreshes src/data/snapshot.json from a running API. The Home page shows this data at once while the live data loads.
// Run when destinations or the featured places change: node scripts/refresh-snapshot.mjs https://your-api.example.com
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const api = (process.argv[2] || process.env.VITE_API_URL || "http://127.0.0.1:8010").replace(/\/$/, "");
const get = async (path) => {
  const r = await fetch(`${api}/api/v1${path}`);
  if (!r.ok) throw new Error(`${path} answered ${r.status}`);
  return r.json();
};

const destinations = await get("/destinations");
const places = await get("/places?limit=6");
const out = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "data", "snapshot.json");
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify({ destinations, places }) + "\n");
console.log(`Saved ${destinations.length} destinations and ${places.items.length} places to ${out}`);
