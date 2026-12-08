/**
 * The two clocks, in 3D, as two floors. Time runs left to right.
 *
 *   upper floor: what the memory believed, value by value
 *   lower floor: what was true in the world
 *
 * One lane per kind of fact (works at, email, role…), the value written on
 * each bar. Where the floors agree the memory bar is green; where they do not
 * it is red, with a red wall down to the truth below; a truth the memory does
 * not know yet is amber. Actions stand on the memory floor, with a beam to the
 * belief they used; mail lands on the world floor. When the memory learns, red
 * arcs carry the repairs back to every action that used the old belief, and on
 * to work built on that work. A caption says, in plain words, what is happening.
 *
 * Everything drawn comes from one read, /api/timeline (memory.timeline).
 */
import * as THREE from "three";

const DAY = 864e5;
const LEN = 48;            // the time axis, in scene units
const PAIR = 2.9;          // height of one fact's pair of bars
const ROW = 1.15;          // from the "true" bar up to the "memory" bar
const BAR = 0.8;           // bar height
const HOLD = 12;           // seconds the camera stays where you left it
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
const ease = (k) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);
const short = (s, n) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const day = (t) => new Date(t).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const who = (agent) => agent.split(" · ")[0];
const PRED = { works_at: "works at", lives_in: "lives in", role: "role", email: "email" };
const said = (p) => PRED[p] ?? p.replace(/_/g, " ");
/** A labelled value, as one tag. The page styles `.kv`. */
const kv = (label, value, tone = "") => `<span class="kv ${tone}"><i>${label}</i>${value}</span>`;

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, "rgba(255,255,255,1)"); r.addColorStop(0.35, "rgba(255,255,255,.45)"); r.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const MAIL = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
const ZR = 4.6;             // where on the ground the time rail reads its dates
const RAIL = 66;           // px from the bottom of the stage to the rail, above the legend
const GUTTER = 150;        // px on the left of the stage, where the rows are named
const TOOLS = 50;          // px at the top of the stage, where the page keeps its controls

/** Seconds between one repair arc and the next. The page lights its list at the same pace. */
export const STAGGER = 1.2;

export function createView3D(host, { onPick, caption: captionEl } = {}) {
  host.innerHTML = "";
  if (getComputedStyle(host).position === "static") host.style.position = "relative";
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.localClippingEnabled = true;
  host.appendChild(renderer.domElement);
  renderer.domElement.style.display = "block";
  renderer.domElement.style.borderRadius = "8px";
  renderer.domElement.style.touchAction = "none";
  const gutter = document.createElement("div");
  gutter.className = "v3-gutter";
  gutter.style.width = `${GUTTER + 40}px`;
  host.appendChild(gutter);
  const overlay = document.createElement("div");
  overlay.className = "v3-labels";
  host.appendChild(overlay);
  const caption = captionEl ?? host.appendChild(document.createElement("div"));

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 400);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x445566, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.3);
  sun.position.set(-10, 30, 20);
  scene.add(sun);
  const glow = glowTexture();

  // A soft bloom, on dark backgrounds only (on a light one it would wash the page out).
  let composer = null, bloomOn = false;
  Promise.all([
    import("three/addons/postprocessing/EffectComposer.js"),
    import("three/addons/postprocessing/RenderPass.js"),
    import("three/addons/postprocessing/UnrealBloomPass.js"),
    import("three/addons/postprocessing/OutputPass.js"),
  ]).then(([{ EffectComposer }, { RenderPass }, { UnrealBloomPass }, { OutputPass }]) => {
    const c = new EffectComposer(renderer);
    c.addPass(new RenderPass(scene, camera));
    c.addPass(new UnrealBloomPass(new THREE.Vector2(256, 256), 0.55, 0.45, 0.6));
    c.addPass(new OutputPass());
    composer = c;
    resize();
  }).catch((err) => console.warn("3D view without bloom:", err));

  // Now: everything at x < now is solid; the future is a ghost of itself.
  const pastClip = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0);
  const futureClip = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0);

  const C = {};
  const theme = () => {
    for (const k of ["bg", "panel", "ink", "muted", "line", "known", "stale", "unknown", "agent", "signal", "lesson"]) C[k] = new THREE.Color(css(`--${k}`));
    scene.background = C.panel.clone();
    scene.fog = new THREE.Fog(C.panel.clone(), 50, 120);
    bloomOn = C.panel.r + C.panel.g + C.panel.b < 1.0;
  };
  theme();

  let world = new THREE.Group();      // rebuilt on every setData
  scene.add(world);
  let items = [];                     // things that appear when now crosses them: { at, kind, ... }
  let labels = [];                    // { el, pos: Vector3 | () => Vector3, show: () => bool }
  let pickables = [];
  let events = [];                    // what the caption tells, in time order
  let stateAt = () => [];             // per lane at time t: { pred, mem, truth }
  let span = { min: 0, max: 1 };
  let top = 1, sceneTop = 1;
  const x = (t) => -LEN / 2 + (LEN * (Math.min(span.max, Math.max(span.min, t)) - span.min)) / (span.max - span.min);

  const nowT = { cur: 0, target: 0 };
  const HOME = { theta: -0.07, phi: 1.42, r: 34 };
  let viewLeft = -LEN / 2;            // the world x at the right edge of the gutter, this frame
  const cam = { ...HOME, tx: 0, ty: 3, tz: 1.5, userUntil: 0 };

  // ---------- helpers ----------
  const mats = new Map();
  const mat = (color, { future = false, opacity = 1, emissive = 0.3 } = {}) => {
    const key = `${color.getHexString()}|${future}|${opacity}|${emissive}`;
    if (!mats.has(key)) {
      mats.set(key, new THREE.MeshStandardMaterial({
        color, emissive: color, emissiveIntensity: future ? 0.05 : emissive, roughness: 0.5, metalness: 0.05,
        transparent: future || opacity < 1, opacity: future ? 0.12 : opacity, depthWrite: !(future || opacity < 1),
        side: opacity < 1 ? THREE.DoubleSide : THREE.FrontSide, clippingPlanes: [future ? futureClip : pastClip],
      }));
    }
    return mats.get(key);
  };
  /** A box from x0 to x1, drawn twice: solid up to now, ghost after. */
  const bar = (x0, x1, y, z, h, d, color, extra = {}) => {
    if (x1 - x0 < 0.02) return null;
    const geo = new THREE.BoxGeometry(x1 - x0, h, d);
    const solid = new THREE.Mesh(geo, mat(color, extra));
    const ghost = new THREE.Mesh(geo, mat(color, { ...extra, future: true }));
    for (const m of [solid, ghost]) { m.position.set((x0 + x1) / 2, y, z); world.add(m); }
    return solid;
  };
  const label = (html, cls, pos, show = () => true, live = null, middle = false, pin = false) => {
    const el = document.createElement("div");
    el.className = `v3-label ${cls}`;
    el.innerHTML = html;
    el.style.opacity = "0";           // hidden until the first frame places it
    overlay.appendChild(el);
    const l = { el, pos, show, live, last: html, middle, pin };
    labels.push(l);
    return l;
  };
  const sprite = (color, size) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color, transparent: true, depthWrite: false,
      blending: bloomOn ? THREE.AdditiveBlending : THREE.NormalBlending }));
    s.scale.setScalar(size);
    return s;
  };
  const tube = (points, color, radius = 0.06, opacity = 1) => {
    const curve = new THREE.CatmullRomCurve3(points);
    const geo = new THREE.TubeGeometry(curve, 48, radius, 8, false);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, transparent: true, opacity, depthWrite: false }));
    m.userData.full = geo.index.count;
    m.renderOrder = 6;                // over the veil of a row that is out of focus
    geo.setDrawRange(0, 0);
    world.add(m);
    return { mesh: m, curve };
  };
  const dashed = (a, b, color) => {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    const line = new THREE.Line(geo, new THREE.LineDashedMaterial({ color, dashSize: 0.3, gapSize: 0.22, transparent: true, opacity: 0 }));
    line.computeLineDistances();
    line.renderOrder = 6;
    world.add(line);
    return line;
  };

  // ---------- the scene for one person ----------
  let shownPreds = [];
  let focus = null;                   // the rows a story is about; the others step back
  let rippleOn = true;                // the arcs to what has to be redone; a story holds them back until it gets there
  let veils = new Map();
  function setData(tl, range) {
    span = { min: range.min, max: range.max };
    scene.remove(world);
    world.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    world = new THREE.Group();
    scene.add(world);
    items = []; pickables = []; events = [];
    overlay.innerHTML = ""; labels = []; veils = new Map();

    // The two clocks of every fact.
    const T = (iso, none) => (iso ? +new Date(iso) : none);
    const clocks = tl.facts.map((f) => ({
      f, vf: T(f.valid_from), vt: T(f.valid_to, Infinity), ra: T(f.recorded_at),
      be: Math.min(T(f.ended_at, Infinity), T(f.superseded_at, Infinity)),
    }));
    const trueAt = (c, t) => !c.f.superseded_at && t >= c.vf && t < c.vt;
    const believedAt = (c, t) => t >= c.ra && t < c.be;
    const byId = new Map(clocks.map((c) => [c.f.id, c]));

    // One pair of bars per predicate: what the memory said above, what was true below.
    // Only the predicates where something happens: a mismatch, or an action that used them.
    const valueAt = (p, t, test, key) => {
      const cs = clocks.filter((c) => c.f.predicate === p && test(c, t)).sort((a, b) => b[key] - a[key]);
      return cs[0]?.f.value ?? null;
    };
    const memAt = (p, t) => valueAt(p, t, believedAt, "ra");
    const truthAt = (p, t) => valueAt(p, t, trueAt, "vf");
    const runsOf = (p) => {
      const cuts = new Set([span.min, span.max]);
      for (const c of clocks) if (c.f.predicate === p) for (const t of [c.vf, c.vt, c.ra, c.be]) if (t > span.min && t < span.max) cuts.add(t);
      const ts = [...cuts].sort((a, b) => a - b), runs = [];
      for (let i = 0; i < ts.length - 1; i++) {
        const mid = (ts[i] + ts[i + 1]) / 2, mem = memAt(p, mid), truth = truthAt(p, mid), last = runs.at(-1);
        if (last && last.mem === mem && last.truth === truth) last.b = ts[i + 1];
        else runs.push({ a: ts[i], b: ts[i + 1], mem, truth });
      }
      return runs;
    };
    const used = new Set(tl.actions.flatMap((a) => a.relied.map((id) => byId.get(id)?.f.predicate)));
    const all = [...new Set(tl.facts.map((f) => f.predicate))];
    const busy = all.filter((p) => used.has(p) || runsOf(p).some((r) => r.mem !== r.truth));
    // A replay can ask for the rows of the scene it is compared with.
    const preds = range.preds ?? (busy.length ? busy : all);
    shownPreds = preds;
    // The world above, the memory under it, as in the story view.
    const yTrue = new Map(preds.map((p, i) => [p, (preds.length - 1 - i) * PAIR + 2.1 + ROW]));
    const yMem = (p) => yTrue.get(p) - ROW;
    top = preds.length * PAIR + 1.8;
    cam.ty = top / 2 + 0.8;
    stateAt = (t) => preds.map((p) => ({ pred: p, mem: memAt(p, t), truth: truthAt(p, t) }));

    // The ground in front of the wall, where agents act and mail lands, and month lines on it.
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(LEN + 6, 7), new THREE.MeshStandardMaterial({ color: C.line, roughness: 1, transparent: true, opacity: 0.4, depthWrite: false }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(0, -0.01, 2.5);
    world.add(ground);
    const d = new Date(span.min); d.setUTCDate(1); d.setUTCHours(0, 0, 0, 0); d.setUTCMonth(d.getUTCMonth() + 1);
    for (; +d < span.max; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const xm = x(+d);
      const line = new THREE.Mesh(new THREE.PlaneGeometry(0.04, top + 0.6), new THREE.MeshBasicMaterial({ color: C.muted, transparent: true, opacity: 0.35 }));
      line.position.set(xm, top / 2, -0.4);
      world.add(line);
      label(new Date(+d).toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" }), "v3-month", new THREE.Vector3(xm, 0, ZR)).rail = "month";
    }
    // The time rail: a ruler fixed along the bottom of the stage, a tick per week, and a pin on every date the story turns on.
    const railEl = document.createElement("div"); railEl.className = "v3-rail"; railEl.innerHTML = "<span>time</span>";
    overlay.appendChild(railEl);
    const wk = new Date(span.min); wk.setUTCHours(0, 0, 0, 0); wk.setUTCDate(wk.getUTCDate() + ((8 - wk.getUTCDay()) % 7 || 7));
    for (; +wk < span.max; wk.setUTCDate(wk.getUTCDate() + 7))
      label(`${wk.getUTCDate()}`, "v3-tick", new THREE.Vector3(x(+wk), 0, ZR)).rail = "tick";
    const pins = new Map();
    const pin = (at, kind, text, color, pred) => {
      if (!(at > span.min && at <= span.max)) return;
      const k = `${Math.floor(at / DAY)}|${kind}`, had = pins.get(k);
      if (had) { if (pred) had.preds.add(pred); return; }
      pins.set(k, { at, kind, text, color, preds: new Set(pred ? [pred] : []) });
    };
    for (const c of clocks) {
      if (c.f.how === "change") pin(c.vf, "world", "the world changes", C.ink, c.f.predicate);
      if (c.f.superseded_at) pin(c.ra, "guess", "a guess is stored", C.stale, c.f.predicate);
      if (c.f.how) pin(c.ra, "learn", "the memory finds out", C.known, c.f.predicate);
    }

    for (const p of preds) {
      const yt = yTrue.get(p), ym = yMem(p), runs = runsOf(p);
      // A faint backdrop for the pair, red where the memory was wrong.
      const back = new THREE.Mesh(new THREE.PlaneGeometry(LEN, PAIR - 0.35), new THREE.MeshBasicMaterial({ color: C.line, transparent: true, opacity: 0.35, depthWrite: false }));
      back.position.set(0, (yt + ym) / 2, -0.45);
      world.add(back);
      for (const r of runs) if (r.mem != null && r.mem !== r.truth) {
        const w = bar(x(r.a), x(r.b), (yt + ym) / 2, -0.4, PAIR - 0.35, 0.02, C.stale, { opacity: 0.2, emissive: 0.3 });
        if (w) w.renderOrder = 1;
      }
      // A veil in front of the pair: clear while the row is in focus, drawn when a story is about other rows.
      const veil = new THREE.Mesh(new THREE.PlaneGeometry(LEN + 12, PAIR - 0.04), new THREE.MeshBasicMaterial({ color: C.panel, transparent: true, opacity: 0, depthWrite: false }));
      veil.position.set(0, (yt + ym) / 2 + 0.12, 0.7);
      veil.renderOrder = 5;
      world.add(veil);
      veils.set(p, veil);
      label(esc(said(p)), "v3-pred", () => new THREE.Vector3(viewLeft, yt + BAR / 2 + 0.45, 0), () => true, null, true, true).pred = p;
      label("the memory", "v3-rowtag v3-rowtag-mem", () => new THREE.Vector3(viewLeft, ym, 0), () => true, null, true, true).pred = p;
      label("the world", "v3-rowtag", () => new THREE.Vector3(viewLeft, yt, 0), () => true, null, true, true).pred = p;
      // Each row's bars, merged where the value stays the same, with the value written on them.
      const rowRuns = (key) => {
        const out = [];
        for (const r of runs) {
          const v = r[key], state = r.mem === r.truth ? "ok" : key === "mem" ? "bad" : "new", last = out.at(-1);
          if (v != null && last && last.v === v && last.state === state) last.b = r.b;
          else if (v != null) out.push({ a: r.a, b: r.b, v, state });
        }
        return out;
      };
      for (const [key, y] of [["mem", ym], ["truth", yt]]) {
        for (const r of rowRuns(key)) {
          const world = key === "truth" && r.state === "ok";   // the world is neutral; colour is for what the memory says
          const color = world ? C.muted.clone().lerp(C.bg, 0.4) : r.state === "ok" ? C.known : r.state === "bad" ? C.stale : C.unknown;
          const solid = bar(x(r.a), x(r.b), y, 0, BAR, 0.4, color, { emissive: r.state === "ok" ? 0.15 : 0.5 });
          if (r.state === "bad" && solid) items.push({ kind: "pulse", mesh: solid });
          // The value, centred on what is visible of the bar up to now.
          const from = () => Math.max(x(r.a), viewLeft + 0.6), to = () => Math.min(x(r.b), x(nowT.cur));
          const tag = r.state === "bad" ? " ✗ no longer true" : r.state === "new" ? " · not known yet" : "";
          label(`${esc(short(r.v, 32))}<b>${tag}</b>`, `v3-val v3-val-${world ? "world" : r.state}`, () => new THREE.Vector3((from() + to()) / 2, y, 0.25),
            () => to() - from() > 3, null, true).pred = p;
        }
      }
    }

    // The gap between the two clocks, measured: from when the world changed to when the memory found out.
    for (const p of preds) {
      const yb = yTrue.get(p) + BAR / 2 + 0.2;
      for (const r of runsOf(p)) {
        if (r.mem == null || r.truth == null || r.mem === r.truth) continue;
        // A mismatch that began before the window is counted from when it really began.
        const before = clocks.filter((c) => c.f.predicate === p).flatMap((c) => [c.vf, c.ra]).filter((t) => t <= span.min);
        const began = r.a > span.min || !before.length ? r.a : Math.max(...before);
        bar(x(r.a), x(r.b), yb, 0.3, 0.06, 0.06, C.stale, { emissive: 0.7 });
        for (const e of [r.a, r.b]) bar(x(e) - 0.035, x(e) + 0.035, yb - 0.12, 0.3, 0.3, 0.06, C.stale, { emissive: 0.7 });
        const from = () => Math.max(x(r.a), viewLeft + 0.6), to = () => Math.min(x(r.b), x(nowT.cur));
        const live = () => {
          // Calendar days, so the count matches the two dates shown.
          const d = Math.max(1, Math.floor(Math.min(nowT.cur, r.b) / DAY) - Math.floor(began / DAY)), days = `${d} day${d === 1 ? "" : "s"}`;
          return nowT.cur >= r.b && r.b < span.max
            ? `<b>${days}</b> wrong · ${day(began)} → ${day(r.b)}`
            : `<b>${days}</b> wrong, and counting`;
        };
        label(live(), "v3-gap", () => new THREE.Vector3((from() + to()) / 2, yb + 0.42, 0.3), () => to() - from() > 2.4, live, true).pred = p;
      }
    }

    // Actions stand on the memory floor, with a beam to each belief they used.
    const beaconAt = new Map(), placed = [];
    const zAct = 3;
    const addBeacon = (run, at, title, color, sub, chip) => {
      const slot = placed.filter((p) => Math.abs(p - x(at)) < 4.5).length;
      placed.push(x(at));
      const H = top + 0.1 + slot * 1.25;
      const g = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, H, 12), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.5 }));
      pole.position.y = H / 2;
      const head = new THREE.Mesh(new THREE.OctahedronGeometry(0.5), new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.3 }));
      head.position.y = H + 0.3;
      const halo = sprite(color, 2.2);
      halo.position.y = H + 0.3;
      g.add(pole, head, halo);
      g.position.set(x(at), 0, zAct + (sub ? 1.2 : 0));
      g.scale.setScalar(0.001);
      head.userData.pick = at;
      pickables.push(head);
      world.add(g);
      const item = { kind: "beacon", at, g, head, halo, pole, color, broken: null, top: H + 0.3 };
      items.push(item);
      beaconAt.set(run, item);
      const live = () => `${chip ? `<span class="v3-chip v3-chip-${chip.tone}">${esc(chip.text)}</span>` : item.broken != null ? `<span class="v3-chip">${item.order ? `${item.order} · ` : ""}TO REDO</span>` : sub ? "" : '<span class="v3-chip v3-chip-act">SEND</span>'}${title}`;
      const show = () => g.visible && g.scale.x > 0.5 && (chip || item.broken != null || Math.abs(nowT.cur - at) < 12 * DAY);
      label(live(), "v3-action", () => new THREE.Vector3(g.position.x, item.top + 0.75, g.position.z), show, live);
      // Its number in the list of things to redo, on the beacon itself.
      const num = () => `${item.order ?? ""}`;
      label(num(), "v3-num", () => new THREE.Vector3(g.position.x, item.top, g.position.z + 0.3), () => g.visible && item.was && item.order != null, num, true);
      return item;
    };
    const titleOf = new Map();
    for (const a of tl.actions.filter((a) => a.outbound)) {
      const at = +new Date(a.at);
      const title = `${esc(who(a.agent))} · ${esc(short(a.summary, 42))}`;
      titleOf.set(a.run, `${who(a.agent)}: ${short(a.summary, 48)}`);
      const b = addBeacon(a.run, at, title, C.agent, false, a.chip);
      const wrong = [];
      for (const id of a.relied) {
        const c = byId.get(id);
        if (!c) continue;
        const bad = !trueAt(c, at);
        if (bad) wrong.push(c);
        if (!yTrue.has(c.f.predicate)) continue;
        const from = new THREE.Vector3(x(at), b.top - 0.3, zAct), to = new THREE.Vector3(x(at), yMem(c.f.predicate), 0.25);
        const mid = from.clone().lerp(to, 0.5); mid.z += 0.8;
        const beam = tube([from, mid, to], bad ? C.stale : C.known, bad ? 0.07 : 0.03, bad ? 0.95 : 0.3);
        items.push({ kind: "beam", at, mesh: beam.mesh, of: b });
      }
      const seen = new Set(), uniq = wrong.filter((c) => !seen.has(c.f.predicate) && seen.add(c.f.predicate));
      // A send that went wrong on rows out of focus steps out of the scene with them.
      b.preds = uniq.map((c) => c.f.predicate);
      for (const c of uniq) pin(at, "send", `${esc(who(a.agent))} sends, wrong`, C.agent, c.f.predicate);
      events.push({
        at, kind: "action", color: uniq.length ? C.stale : C.agent,
        html: `<b>${esc(who(a.agent))}</b> acts on what the memory says: ${esc(short(a.summary, 60))}<span class="kvs">` + (uniq.length
          ? uniq.map((c) => kv(`used ${esc(said(c.f.predicate))}`, esc(short(c.f.value, 36)), "bad")).join("") + kv("status", "no longer true", "bad")
          : kv("used", "facts that were true", "ok")) + "</span>",
      });
    }

    // Mail lands on the world floor; an unconnected one points at the truth it carried.
    const zMail = 3;
    for (const s of tl.signals) {
      const at = +new Date(s.at);
      const env = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.62, 0.12), new THREE.MeshStandardMaterial({ color: C.signal, emissive: C.signal, emissiveIntensity: 0.6 }));
      env.position.set(x(at), 0.9, zMail);
      env.scale.setScalar(0.001);
      env.userData.pick = at;
      pickables.push(env);
      world.add(env);
      items.push({ kind: "mail", at, mesh: env });
      const c = s.fact && byId.get(s.fact);
      if (!s.linked) pin(at, "mail", "mail arrives, not linked", C.signal, c?.f.predicate);
      label(`${MAIL}Mail, ${day(at)}${s.linked ? "" : '<span class="v3-chip v3-chip-warn v3-chip-r">NOT LINKED</span>'}`, "v3-mail", () => new THREE.Vector3(env.position.x, 1.55, zMail),
        () => env.scale.x > 0.5 && s.linked && Math.abs(nowT.cur - at) < 6 * DAY);  // an unlinked one has its pin on the rail
      if (!s.linked && c && yTrue.has(c.f.predicate)) {
        const to = new THREE.Vector3(x(at), yTrue.get(c.f.predicate), 0.25);
        const ln = dashed(new THREE.Vector3(x(at), 0.9, zMail), to, C.signal);
        items.push({ kind: "dash", at, line: ln });
      }
      events.push({
        at, kind: "mail", color: C.signal,
        html: s.linked
          ? `<b>A mail arrives</b><span class="kvs">${kv("linked to this person", "yes", "ok")}</span>`
          : `<b>A mail arrives</b> with the news<span class="kvs">${kv("from", esc(c ? short(c.f.value, 36) : "a new address"))}${kv("linked to this person", "no", "warn")}${kv("memory", "unchanged", "bad")}</span>`,
      });
    }

    // Repairs: from the belief that turned out untrue, an arc to each action that used it, then down the chain.
    // One arc after another, so the eye can follow the ripple: who used it first, then who built on that.
    const inOrder = [...tl.repairs].sort((a, b) => +new Date(a.at) - +new Date(b.at) || a.depth - b.depth);
    for (const r of inOrder) {
      const at = +new Date(r.at);
      const nth = inOrder.filter((o) => Math.abs(+new Date(o.at) - at) < 36e5).indexOf(r);
      let target = beaconAt.get(r.run);
      if (!target && r.depth > 0) {
        target = addBeacon(r.run, +new Date(r.run_at), `${esc(who(r.agent))} · ${esc(short(r.task, 40))}<span class="v3-dim">, built on that</span>`, C.lesson, true);
        titleOf.set(r.run, `${who(r.agent)}: ${r.task}`);
      }
      if (!target) continue;
      const parent = r.depth > 0 ? beaconAt.get(r.via) : null;
      const c = byId.get(r.because[0]) ?? byId.get(r.of[0]);
      const from = parent
        ? new THREE.Vector3(parent.g.position.x, parent.top, parent.g.position.z)
        : new THREE.Vector3(x(at), c && yTrue.has(c.f.predicate) ? yMem(c.f.predicate) : top, 0.25);
      const to = new THREE.Vector3(target.g.position.x, target.top, target.g.position.z);
      const mid = from.clone().lerp(to, 0.5); mid.y += 1.5 + Math.abs(from.x - to.x) * 0.08; mid.z += 1.5;
      const arc = tube([from, mid, to], C.stale, 0.05, 0.75);
      const spark = sprite(C.stale, 0.001);
      world.add(spark);
      items.push({ kind: "repair", order: nth + 1, at: at + (r.depth ? 1 : 0), delay: nth * STAGGER, arc: arc.mesh, curve: arc.curve, spark, target, status: r.status });
    }

    // What the memory learns, and what it sets off. Said once per moment.
    const learned = new Map();
    for (const c of clocks) if (c.f.how && c.ra > span.min && c.ra <= span.max) (learned.get(c.ra) ?? learned.set(c.ra, []).get(c.ra)).push(c);
    for (const [at, cs] of learned) {
      const set = tl.repairs.filter((r) => Math.abs(+new Date(r.at) - at) < 36e5);
      const missed = tl.signals.filter((s) => !s.linked && s.fact && cs.some((c) => c.f.id === s.fact) && +new Date(s.at) < at);
      const firstMiss = missed.length ? Math.min(...missed.map((s) => +new Date(s.at))) : null;
      const whatTodo = [...new Set(set.map((r) => `${who(r.agent)}: ${r.task}`))];
      events.push({
        at, kind: "truth", color: set.length ? C.stale : C.known,
        html: `<b>The memory learns the truth</b><span class="kvs">${cs.map((c) => kv(esc(said(c.f.predicate)), esc(short(c.f.value, 36)), "ok")).join("")}` +
          (set.length ? kv("to redo", whatTodo.map((w) => esc(short(w, 34))).join(" · "), "bad") : "") +
          (firstMiss ? kv("could have known", `${day(firstMiss)}, by mail`, "warn") : "") + "</span>",
      });
    }
    events.sort((a, b) => a.at - b.at);
    // The pins: a mark on the rail, a line across the ground and up the wall, and the date in words.
    const TONE = { world: "world", guess: "bad", learn: "ok", send: "act", mail: "mail" };
    for (const pn of [...pins.values()].sort((a, b) => a.at - b.at)) {
      const px = x(pn.at);
      const m = new THREE.MeshBasicMaterial({ color: pn.color, transparent: true, opacity: 0.75, depthWrite: false });
      const g = new THREE.Group();
      const across = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.03, ZR + 0.4), m);
      across.position.set(px, 0.03, (ZR - 0.4) / 2);
      const up = new THREE.Mesh(new THREE.PlaneGeometry(0.06, top + 0.3), m);
      up.position.set(px, (top + 0.3) / 2, -0.36);
      g.add(across, up);
      world.add(g);
      const item = { kind: "pin", at: pn.at, g, preds: pn.preds };
      items.push(item);
      label(`<b>${day(pn.at)}</b>${pn.text}`, `v3-pin v3-pin-${TONE[pn.kind]}`, new THREE.Vector3(px, 0, ZR), () => item.g.visible).rail = "pin";
    }
    // Frame from the ground to the highest beacon.
    sceneTop = Math.max(top, ...items.filter((i) => i.kind === "beacon").map((i) => i.top + 1.2));
    cam.ty = sceneTop / 2 - 0.9;

    // The now plane.
    const h = top + 4.5, depth = 7.5;
    planeMat = new THREE.MeshBasicMaterial({ color: C.ink, transparent: true, opacity: 0.05, side: THREE.DoubleSide, depthWrite: false });
    edgeMat = new THREE.MeshBasicMaterial({ color: C.muted, transparent: true, opacity: 0.7 });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(depth, h), planeMat);
    plane.rotation.y = Math.PI / 2;
    plane.position.set(0, h / 2, 2.6);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, depth), edgeMat);
    edge.position.set(0, h, 2.6);
    nowPlane = new THREE.Group();
    nowPlane.add(plane, edge);
    world.add(nowPlane);
    nowLabel = label("", "v3-now", () => new THREE.Vector3(x(nowT.cur), top + 4.5, 2.6));
    shown = null;
    resize();
  }
  let nowPlane = null, nowLabel = null, planeMat = null, edgeMat = null;
  let shown = null;
  const flash = { t: -9, color: new THREE.Color() };

  function setTime(t, { jump = false } = {}) {
    nowT.target = t;
    if (jump || !nowT.cur) nowT.cur = t;
  }

  /** The event the caption tells at time t: the latest within two days, or none. */
  const eventAt = (t) => {
    let ev = null;
    for (const e of events) if (e.at <= t + 6e4 && t - e.at < 2 * DAY) ev = e;
    return ev;
  };
  function updateCaption(time) {
    const t = nowT.target, ev = eventAt(t);
    const st = stateAt(t);
    const key = ev ? `${ev.kind}|${ev.at}` : `idle|${JSON.stringify(st)}`;
    if (key === shown) return ev;
    const fresh = ev && shown !== null;
    shown = key;
    if (ev) {
      caption.innerHTML = `<span class="v3-cap-when">${day(ev.at)}</span>${ev.html}`;
      if (fresh) { flash.t = time; flash.color.copy(ev.color); }
    } else {
      const off = st.filter((s) => s.truth !== s.mem && (s.mem != null || s.truth != null));
      caption.innerHTML = `<span class="v3-cap-when">${day(t)}</span>` + (off.length
        ? `<b>The memory and the world disagree</b><span class="kvs">` + off.map((s) => s.mem == null
          ? kv(`${esc(said(s.pred))} · not known yet`, esc(short(s.truth, 36)), "amber")
          : kv(`${esc(said(s.pred))} · memory says`, esc(short(s.mem, 30)), "bad") + kv("true", esc(short(s.truth ?? "—", 30)), "amber")).join("") + "</span>"
        : `<span class="v3-cap-ok">The memory and the world agree.</span>`);
    }
    caption.classList.toggle("v3-cap-event", !!ev);
    return ev;
  }

  // ---------- camera: drag to orbit, wheel to zoom; it follows now and moves in on what happens ----------
  let drag = null;
  const el = renderer.domElement;
  const hold = () => { cam.userUntil = clock.elapsedTime + HOLD; };
  el.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, moved: 0 }; el.setPointerCapture(e.pointerId); });
  el.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.moved += Math.abs(dx) + Math.abs(dy);
    drag.x = e.clientX; drag.y = e.clientY;
    if (drag.moved < 5) return;
    hold();
    cam.theta -= dx * 0.006;
    cam.phi = Math.min(1.5, Math.max(0.3, cam.phi - dy * 0.005));
  });
  el.addEventListener("pointerup", (e) => {
    if (drag && drag.moved < 5 && onPick) {
      const r = el.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(pickables)[0];
      if (hit) onPick(hit.object.userData.pick);
    }
    drag = null;
  });
  el.addEventListener("wheel", (e) => { e.preventDefault(); hold(); cam.r = Math.min(80, Math.max(12, cam.r * (e.deltaY > 0 ? 1.08 : 0.93))); }, { passive: false });
  el.addEventListener("dblclick", () => { cam.userUntil = 0; });

  function resize() {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight || Math.round(w * 0.62));
    renderer.setSize(w, h);
    if (composer) { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h); }
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    overlay.style.height = h + "px";
  }
  new ResizeObserver(resize).observe(host);

  // ---------- the loop ----------
  const clock = new THREE.Clock();
  const v = new THREE.Vector3();
  const tmp = new THREE.Color();
  let running = true;
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, clock.getDelta()), time = clock.elapsedTime;
    // Now glides to its target, so a jump plays out.
    nowT.cur += (nowT.target - nowT.cur) * (reduced ? 1 : 1 - Math.pow(0.002, dt));
    if (Math.abs(nowT.target - nowT.cur) < 6e4) nowT.cur = nowT.target;
    const nx = x(nowT.cur);
    pastClip.constant = nx; futureClip.constant = -nx;
    if (nowPlane) nowPlane.position.x = nx;
    if (nowLabel) nowLabel.el.textContent = new Date(nowT.cur).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
    const ev = updateCaption(time);

    // When something happens, the now plane flashes in its colour.
    const fl = reduced ? 0 : Math.exp(-(time - flash.t) * 2.2);
    if (planeMat) {
      planeMat.opacity = 0.05 + 0.28 * fl;
      planeMat.color.copy(tmp.copy(C.ink).lerp(flash.color, fl));
      edgeMat.color.copy(tmp.copy(C.muted).lerp(flash.color, fl));
    }

    // Camera: it follows now; unless you are steering, it moves in a little on what is happening.
    const ck = 1 - Math.pow(0.03, dt);
    const director = time > cam.userUntil;
    // Fit the wall and about five weeks of past into the stage, whatever its shape.
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const pastUnits = camera.aspect < 1.1 ? 20 : 38;  // how much past is on screen: less on a narrow stage
    const fit = Math.max((sceneTop + 4.4) / (2 * tanH), pastUnits / (2 * tanH * camera.aspect));
    if (director) {
      cam.r += ((ev ? fit * 0.94 : fit) - cam.r) * ck * 0.6;
      cam.theta += (HOME.theta - cam.theta) * ck * 0.4;
      cam.phi += (HOME.phi - cam.phi) * ck * 0.4;
    }
    cam.tx += (nx - 13 - cam.tx) * (1 - Math.pow(0.02, dt));
    const halfW = cam.r * tanH * camera.aspect;
    viewLeft = cam.tx - halfW + (GUTTER / Math.max(1, el.clientWidth)) * 2 * halfW;
    const sway = reduced ? 0 : Math.sin(time * 0.15) * 0.03;
    camera.position.set(
      cam.tx + cam.r * Math.sin(cam.phi) * Math.sin(cam.theta + sway),
      cam.ty + cam.r * Math.cos(cam.phi),
      cam.tz + cam.r * Math.sin(cam.phi) * Math.cos(cam.theta + sway));
    camera.lookAt(cam.tx, cam.ty, cam.tz);

    for (const [p, veil] of veils) {
      const want = focus && !focus.has(p) ? 0.8 : 0;
      veil.material.opacity = reduced ? want : veil.material.opacity + (want - veil.material.opacity) * (1 - Math.pow(0.01, dt));
      veil.visible = veil.material.opacity > 0.01;
    }
    const pulse = reduced ? 1 : 0.65 + 0.35 * Math.sin(time * 3.5);
    for (const it of items) {
      const on = (it.at == null || nowT.cur >= it.at - 6e4) && (it.kind !== "repair" || rippleOn);
      if (on && it.born == null) it.born = time;
      if (!on) it.born = null;
      const k = it.born == null ? 0 : reduced ? 1 : it.kind === "repair" ? Math.max(0, (time - it.born - it.delay) / 1.6) : (time - it.born) / 0.7;
      switch (it.kind) {
        case "pulse": it.mesh.material.emissiveIntensity = 0.35 + 0.5 * pulse; break;
        case "beacon": {
          it.g.visible = !(focus && it.preds?.length && !it.preds.some((p) => focus.has(p)));
          const s = k ? Math.max(0.001, 1 + 0.25 * Math.sin(Math.min(1, k) * Math.PI) * (k < 1 ? 1 : 0)) * ease(k * 1.4) : 0.001;
          it.g.scale.setScalar(s);
          const broken = it.broken != null;
          const col = broken ? C.stale : it.color;
          it.head.material.color.copy(col); it.head.material.emissive.copy(col);
          it.pole.material.color.copy(col); it.pole.material.emissive.copy(col);
          it.halo.material.color.copy(col);
          it.halo.scale.setScalar((broken ? 2.4 + 0.7 * pulse : 2.0) * (s > 0.01 ? 1 : 0.001));
          it.head.rotation.y = time * (broken ? 2.2 : 0.7);
          it.was = broken;
          it.broken = null; // repairs set it again below, this frame
          break;
        }
        case "beam": it.mesh.visible = it.of.g.visible; it.mesh.geometry.setDrawRange(0, Math.floor(it.mesh.userData.full * ease(k))); break;
        case "mail": {
          const s = k ? ease(k * 1.3) : 0.001;
          it.mesh.scale.setScalar(Math.max(0.001, s));
          it.mesh.position.y = 0.9 + (reduced ? 0 : 0.1 * Math.sin(time * 2 + it.at));
          it.mesh.rotation.y = reduced ? 0 : Math.sin(time * 0.8 + it.at) * 0.3;
          break;
        }
        case "pin": it.g.visible = on && !(focus && it.preds.size && ![...it.preds].some((p) => focus.has(p))); break;
        case "dash": it.line.material.opacity = 0.9 * ease((k - 0.3) * 2); break;
        case "repair": {
          it.arc.visible = it.spark.visible = it.target.g.visible;
          const p = Math.min(1, k);
          it.arc.geometry.setDrawRange(0, Math.floor(it.arc.userData.full * ease(p)));
          if (k > 0 && k < 1.05) { it.curve.getPoint(Math.min(1, ease(p)), v); it.spark.position.copy(v); it.spark.scale.setScalar(1.6); }
          else it.spark.scale.setScalar(0.001);
          break;
        }
      }
    }
    // Beacons were reset before repairs ran in this pass; a second pass keeps the order right.
    for (const it of items) if (it.kind === "repair" && it.born != null && (reduced || (time - it.born - it.delay) / 1.6 >= 0.9) && it.status === "open") { it.target.broken = true; it.target.order = it.order; }

    if (composer && bloomOn) composer.render(); else renderer.render(scene, camera);

    // Labels follow their anchors.
    const w = el.clientWidth, h = el.clientHeight;
    const boxes = [];                 // callouts placed this frame, so later ones step aside
    const lanes = [-1e9, -1e9, -1e9]; // right edge of the last pin in each row above the rail
    // Where the month names sit on the rail, so a week's number never lands on one (a long history squeezes them together).
    const months = [];
    for (const l of labels) if (l.rail === "month") { v.copy(l.pos).project(camera); months.push([((v.x + 1) / 2) * w, l.el.offsetWidth / 2 + 9]); }
    let lastTick = -1e9;
    for (const l of labels) {
      const p = typeof l.pos === "function" ? l.pos() : l.pos;
      v.copy(p).project(camera);
      const vis = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1 && l.show();
      l.el.style.opacity = !vis ? "0" : focus && l.pred && !focus.has(l.pred) ? "0.22" : "1";
      if (vis && l.live) { const h2 = l.live(); if (h2 !== l.last) { l.el.innerHTML = h2; l.last = h2; } }
      if (l.rail) {
        const rx = ((v.x + 1) / 2) * w;
        let on = v.z < 1 && rx > GUTTER + 8 && rx < w - 8 && l.show();
        if (on && l.rail === "tick") { on = rx - lastTick >= 24 && !months.some(([mx, half]) => Math.abs(rx - mx) < half + 8); if (on) lastTick = rx; }
        l.el.style.opacity = on ? "1" : "0";
        if (!on) continue;
        if (l.rail === "pin") {
          const half = l.el.offsetWidth / 2, cx = Math.min(w - half - 6, Math.max(GUTTER + half, rx));
          let n = lanes.findIndex((r) => cx - half > r + 6); if (n < 0) n = 0;
          lanes[n] = cx + half;
          l.el.style.transform = `translate(${cx}px, ${h - RAIL - 9 - n * 22}px) translate(-50%, -100%)`;
        } else l.el.style.transform = `translate(${rx}px, ${h - RAIL}px) translate(-50%, ${l.rail === "month" ? "8px" : "-1px"})`;
        continue;
      }
      if (!vis) continue;
      const py = ((1 - v.y) / 2) * h;
      // A callout whose anchor is above the stage is not shown at all, rather than squeezed in.
      if (!l.middle && !l.pin && py < 4) { l.el.style.opacity = "0"; continue; }
      if (l.pin) { l.el.style.transform = `translate(14px, ${py}px) translate(0, -50%)`; continue; }
      // Keep every label inside the stage.
      const half = l.el.offsetWidth / 2, px = Math.min(w - half - 6, Math.max(half + 6, ((v.x + 1) / 2) * w));
      const lh = l.el.offsetHeight;
      // Callouts stay under the row of controls at the top of the stage.
      let qy = l.middle ? Math.min(h - lh / 2 - 6, Math.max(lh / 2 + 6, py)) : Math.min(h - 6, Math.max(lh + TOOLS, py));
      if (!l.middle) {
        // Callouts never overlap: step down past any already placed here.
        for (let k = 0; k < 8; k++) {
          const hit = boxes.find((b) => Math.abs(b.x - px) < (b.half + half + 4) && Math.abs(b.y - qy) < lh + 3);
          if (!hit) break;
          qy = hit.y + lh + 4;
        }
        boxes.push({ x: px, y: qy, half });
      }
      l.el.style.transform = `translate(${px}px, ${qy}px) translate(-50%, ${l.middle ? "-50%" : "-100%"})`;
    }
  }
  frame();

  return {
    setData, setTime,
    preds: () => shownPreds,
    /** Keep these rows lit and let the others step back; null lights them all. */
    focus(preds) { focus = preds?.length ? new Set(preds) : null; },
    /** Draw the arcs to what has to be redone, or hold them back. */
    ripple(on) { rippleOn = on !== false; },
    /** Draw again the ripple that starts at t, arc by arc. */
    replay(t) { for (const it of items) if (it.kind === "repair" && Math.abs(it.at - t) < 36e5) it.born = null; },
    theme() { theme(); mats.clear(); },
    stop() { running = false; caption.classList.remove("v3-cap-event"); },
    start() { shown = null; if (!running) { running = true; clock.getDelta(); frame(); } },
  };
}
