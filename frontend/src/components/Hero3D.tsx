import {
  AdditiveBlending, AmbientLight, BufferGeometry, CanvasTexture, Color, DirectionalLight, ExtrudeGeometry, Float32BufferAttribute, Group,
  InstancedMesh, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry,
  QuadraticBezierCurve3, Raycaster, Scene, ShaderMaterial, Shape, SphereGeometry, TubeGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import type { Destination } from "@/api/types";
import { MAP_H, MAP_W, outlinePolygon, project } from "@/lib/pakistan";
import type { Theme } from "@/lib/theme";

type Props = {
  destinations: Destination[];
  selected?: string;
  onSelect: (name: string) => void;
  onReady: () => void;
  onFallback: (reason: string) => void;
  theme: Theme;
};

const S = 0.0125; // map pixels to scene units
const DEPTH = 0.26;
const CITY_ARCS: [string, string][] = [
  ["Lahore", "Islamabad"], ["Islamabad", "Peshawar"], ["Islamabad", "Gilgit"], ["Gilgit", "Hunza"], ["Gilgit", "Skardu"],
  ["Lahore", "Multan"], ["Multan", "Larkana"], ["Larkana", "Karachi"], ["Karachi", "Quetta & Ziarat"],
];

const ARC_VERT = `attribute float aT; attribute float aPhase; varying float vT; varying float vPh;
void main(){ vT = aT; vPh = aPhase; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const ARC_FRAG = `uniform float uTime; uniform vec3 uColor; uniform float uOpacity; varying float vT; varying float vPh;
void main(){
  float head = fract(uTime * 0.2 + vPh);
  float d = fract(head - vT);
  float pulse = exp(-d * 7.0) * step(d, 0.55);
  float edge = smoothstep(0.0, 0.1, vT) * smoothstep(1.0, 0.9, vT);
  gl_FragColor = vec4(uColor, (0.2 + pulse * 0.8) * edge * uOpacity);
}`;

type Handle = { select: (name?: string) => void; setTheme: (t: Theme) => void };

/** A thin 3D slab of Pakistan with glowing city markers and soft animated arcs. Loaded on demand, never on first paint. */
export default function Hero3D({ destinations, selected, onSelect, onReady, onFallback, theme }: Props) {
  const { t } = useTranslation();
  const host = useRef<HTMLDivElement>(null);
  const label = useRef<HTMLDivElement>(null);
  const handle = useRef<Handle | null>(null);
  const cb = useRef({ onSelect, onReady, onFallback });
  cb.current = { onSelect, onReady, onFallback };
  const first = useRef({ selected, theme });

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      cb.current.onFallback("no webgl");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0x000000, 0);
    el.prepend(renderer.domElement);
    renderer.domElement.style.cssText = "position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y";
    renderer.domElement.setAttribute("aria-hidden", "true");

    const scene = new Scene();
    const camera = new PerspectiveCamera(32, 1, 0.1, 60);
    camera.position.set(0, 0, 11.5);
    const group = new Group();
    scene.add(group);
    scene.add(new AmbientLight(0xbfe9e6, 0.85));
    const key = new DirectionalLight(0xffffff, 2.4);
    key.position.set(-3, 4, 6);
    scene.add(key);
    const warm = new DirectionalLight(0xf0a35e, 0.7);
    warm.position.set(4, -3, 3);
    scene.add(warm);

    const X = (px: number) => (px - MAP_W / 2) * S;
    const Y = (py: number) => -(py - MAP_H / 2) * S;

    // The slab: the same outline as the flat map, extruded
    const poly = outlinePolygon();
    const shape = new Shape(poly.map(([px, py]) => new Vector2(X(px), Y(py))));
    const slabGeo = new ExtrudeGeometry(shape, { depth: DEPTH, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 1, curveSegments: 1 });
    const pos = slabGeo.attributes.position;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.count; i++) { minY = Math.min(minY, pos.getY(i)); maxY = Math.max(maxY, pos.getY(i)); }
    const south = new Color("#10504f"), north = new Color("#2fb0aa"), tmp = new Color();
    const colors: number[] = [];
    for (let i = 0; i < pos.count; i++) { tmp.copy(south).lerp(north, (pos.getY(i) - minY) / (maxY - minY)); colors.push(tmp.r, tmp.g, tmp.b); }
    slabGeo.setAttribute("color", new Float32BufferAttribute(colors, 3));
    const slabMat = new MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.08, emissive: new Color(0x062b2a) });
    group.add(new Mesh(slabGeo, slabMat));

    // A thin glowing rim along the top edge
    const rimPts: number[] = [];
    for (const [px, py] of poly) rimPts.push(X(px), Y(py), DEPTH + 0.04);
    const rimGeo = new BufferGeometry();
    rimGeo.setAttribute("position", new Float32BufferAttribute(rimPts, 3));
    const rimMat = new LineBasicMaterial({ color: 0x8fd3cf, transparent: true, opacity: 0.85 });
    group.add(new LineLoop(rimGeo, rimMat));

    // City markers and glows: one instanced mesh each
    const cities = destinations.map((d) => {
      const [px, py] = project(d.lng, d.lat);
      return { name: d.name, x: X(px), y: Y(py) };
    });
    const n = cities.length;
    const markers = new InstancedMesh(new SphereGeometry(0.085, 12, 8), new MeshBasicMaterial({ color: 0xffffff }), n);
    const glowTex = (() => {
      const c = document.createElement("canvas");
      c.width = c.height = 64;
      const g = c.getContext("2d")!;
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, "rgba(255,255,255,1)");
      grad.addColorStop(0.35, "rgba(255,255,255,0.35)");
      grad.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      return new CanvasTexture(c);
    })();
    const glowMat = new MeshBasicMaterial({ map: glowTex, transparent: true, blending: AdditiveBlending, depthWrite: false });
    const glows = new InstancedMesh(new PlaneGeometry(1, 1), glowMat, n);
    group.add(markers, glows);

    // Soft arcs between cities, merged into one mesh and animated in the shader
    const byName = new Map(cities.map((c) => [c.name, c]));
    const arcGeos: BufferGeometry[] = [];
    CITY_ARCS.forEach(([a, b], idx) => {
      const A = byName.get(a), B = byName.get(b);
      if (!A || !B) return;
      const p0 = new Vector3(A.x, A.y, DEPTH + 0.06), p1 = new Vector3(B.x, B.y, DEPTH + 0.06);
      const mid = p0.clone().add(p1).multiplyScalar(0.5);
      mid.z += 0.3 + p0.distanceTo(p1) * 0.28;
      const seg = 28, radial = 4;
      const g = new TubeGeometry(new QuadraticBezierCurve3(p0, mid, p1), seg, 0.016, radial, false);
      g.deleteAttribute("normal");
      g.deleteAttribute("uv");
      const aT: number[] = [], aPhase: number[] = [];
      for (let i = 0; i <= seg; i++) for (let j = 0; j <= radial; j++) { aT.push(i / seg); aPhase.push(idx * 0.37); }
      g.setAttribute("aT", new Float32BufferAttribute(aT, 1));
      g.setAttribute("aPhase", new Float32BufferAttribute(aPhase, 1));
      arcGeos.push(g);
    });
    const arcMat = new ShaderMaterial({
      vertexShader: ARC_VERT, fragmentShader: ARC_FRAG, transparent: true, blending: AdditiveBlending, depthWrite: false,
      uniforms: { uTime: { value: 0 }, uColor: { value: new Color(0x8fd3cf) }, uOpacity: { value: 1 } },
    });
    let arcMesh: Mesh | null = null;
    if (arcGeos.length) {
      const merged = mergeGeometries(arcGeos);
      arcGeos.forEach((g) => g.dispose());
      if (merged) { arcMesh = new Mesh(merged, arcMat); group.add(arcMesh); }
    }

    // State
    const dummy = new Object3D();
    const colOn = new Color(0xf0a35e), colOff = new Color(0xfcebd8);
    let sel = first.current.selected;
    let dark = first.current.theme === "dark";
    const baseTilt = -0.78;
    let tx = 0, ty = 0, rx = 0, ry = 0; // parallax target and current
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const worldTmp = new Vector3();

    const placeLabel = () => {
      const lab = label.current;
      if (!lab) return;
      const i = cities.findIndex((c) => c.name === sel);
      if (i < 0) { lab.style.opacity = "0"; return; }
      worldTmp.set(cities[i].x, cities[i].y, DEPTH + 0.1);
      group.localToWorld(worldTmp);
      worldTmp.project(camera);
      const w = el.clientWidth, h = el.clientHeight;
      lab.style.opacity = "1";
      lab.style.transform = `translate(${((worldTmp.x + 1) / 2) * w}px, ${((1 - worldTmp.y) / 2) * h}px) translate(-50%, -150%)`;
      lab.textContent = cities[i].name.split(" & ")[0];
    };

    const writeInstances = (time: number) => {
      for (let i = 0; i < n; i++) {
        const on = cities[i].name === sel;
        dummy.position.set(cities[i].x, cities[i].y, DEPTH + 0.07);
        dummy.scale.setScalar(on ? 1.7 : 1);
        dummy.updateMatrix();
        markers.setMatrixAt(i, dummy.matrix);
        markers.setColorAt(i, on ? colOn : colOff);
        const pulse = 1 + 0.16 * Math.sin(time * 2.1 + i);
        dummy.position.z = DEPTH + 0.04;
        dummy.scale.setScalar((on ? 1.05 : 0.5) * pulse);
        dummy.updateMatrix();
        glows.setMatrixAt(i, dummy.matrix);
        glows.setColorAt(i, on ? colOn : colOff);
      }
      markers.instanceMatrix.needsUpdate = glows.instanceMatrix.needsUpdate = true;
      if (markers.instanceColor) markers.instanceColor.needsUpdate = true;
      if (glows.instanceColor) glows.instanceColor.needsUpdate = true;
    };

    const applyTheme = () => {
      glowMat.opacity = dark ? 1 : 0.85;
      slabMat.emissive.set(dark ? 0x041d1c : 0x0a3b39);
      arcMat.uniforms.uOpacity.value = dark ? 1 : 0.9;
    };
    applyTheme();

    const resize = () => {
      const w = Math.max(1, el.clientWidth), h = Math.max(1, el.clientHeight);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    // Pointer: small parallax, hover and tap to pick a city
    const toNdc = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
      return ndc;
    };
    const pick = (e: PointerEvent): string | undefined => {
      raycaster.setFromCamera(toNdc(e), camera);
      const hit = raycaster.intersectObject(glows)[0];
      return hit && hit.instanceId !== undefined ? cities[hit.instanceId].name : undefined;
    };
    let lastHover = 0;
    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      tx = ((e.clientX - r.left) / r.width - 0.5) * 2;
      ty = ((e.clientY - r.top) / r.height - 0.5) * 2;
      if (e.pointerType === "mouse" && performance.now() - lastHover > 90) {
        lastHover = performance.now();
        const name = pick(e);
        el.style.cursor = name ? "pointer" : "";
        if (name && name !== sel) cb.current.onSelect(name);
      }
    };
    const onLeave = () => { tx = ty = 0; };
    const onUp = (e: PointerEvent) => {
      const name = pick(e);
      if (name) cb.current.onSelect(name);
    };
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerleave", onLeave);
    el.addEventListener("pointerup", onUp);

    // Render loop: runs only while the hero is on screen and the tab is visible, at most about 45 frames a second
    let raf = 0, running = false, last = 0, visible = true, ready = false, slow = 0, frames = 0;
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const dt = now - last;
      if (dt < 22) return;
      last = now;
      const time = now / 1000;
      rx += (ty * 0.05 - rx) * 0.06;
      ry += (tx * 0.12 - ry) * 0.06;
      group.rotation.x = baseTilt + rx + Math.sin(time * 0.18) * 0.02;
      group.rotation.z = Math.sin(time * 0.22) * 0.05 - ry * 0.35;
      group.rotation.y = ry * 0.4;
      arcMat.uniforms.uTime.value = time;
      writeInstances(time);
      renderer.render(scene, camera);
      placeLabel();
      if (!ready) { ready = true; cb.current.onReady(); }
      if (++frames > 20) {
        slow += dt > 40 ? 1 : -slow * 0.02;
        if (slow >= 30) cb.current.onFallback("slow frames");
        if (frames > 600) { frames = 21; slow = 0; }
      }
    };
    const start = () => { if (running || !visible || document.hidden) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); };
    const stop = () => { running = false; cancelAnimationFrame(raf); };
    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; visible ? start() : stop(); }, { threshold: 0.05 });
    io.observe(el);
    const onVis = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", onVis);
    const onLost = (e: Event) => { e.preventDefault(); cb.current.onFallback("context lost"); };
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    start();

    handle.current = {
      select: (name) => { sel = name; if (!running) { writeInstances(performance.now() / 1000); renderer.render(scene, camera); placeLabel(); } },
      setTheme: (th) => { dark = th === "dark"; applyTheme(); },
    };

    return () => {
      handle.current = null;
      stop();
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", onVis);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerleave", onLeave);
      el.removeEventListener("pointerup", onUp);
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      scene.traverse((o) => {
        const m = o as Mesh;
        m.geometry?.dispose();
        const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : [];
        mats.forEach((mat) => { (mat as MeshBasicMaterial).map?.dispose(); mat.dispose(); });
      });
      glowTex.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      renderer.domElement.remove();
    };
    // The scene is built once for this list of destinations
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destinations.length]);

  useEffect(() => handle.current?.select(selected), [selected]);
  useEffect(() => handle.current?.setTheme(theme), [theme]);

  return (
    <div ref={host} dir="ltr" className="absolute inset-0" role="img" aria-label={t("3D map of Pakistan. All destinations are listed below it.")}>
      <div ref={label} aria-hidden dir="auto" className="pointer-events-none absolute start-0 top-0 rounded-full bg-ink-950/70 px-2.5 py-0.5 font-display text-[13px] font-semibold text-white opacity-0 shadow-soft" />
    </div>
  );
}
