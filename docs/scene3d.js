/**
 * One mistake, on one timeline. Time is a road that runs left to right, with a
 * ruler of days along its front edge, and three lanes on it:
 *
 *   the world            what was true
 *   this memory          what the agent read; red while it says something untrue
 *   an ordinary memory   one tile that rides "now": the latest value, and no past
 *
 * The dates the story turns on stand on the road as posts with a sign. "Now"
 * is a pane that moves along the road; what lies beyond it has not happened.
 * At the end, numbered arcs go from the send to what has to be redone.
 *
 * One step plays the same send again, asking first: the road rewinds to that
 * day, the question sweeps back over what the memory holds, and, when the
 * answer gives a reason to stop, the days after it are drawn as they would
 * have gone.
 *
 * The page hands over a small model (dates, values, signs); nothing here reads the graph.
 */
import * as THREE from "three";

const LEN = 40;                       // the road, in scene units
const Z = { world: -2.7, mem: 0, plain: 2.7, redo: 5.1, rule: 7.7 };
const LANE = 2.0, THICK = 0.3;
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#888";
const ease = (k) => 1 - Math.pow(1 - Math.min(1, Math.max(0, k)), 3);

export function createScene3D(host) {
  host.innerHTML = "";
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.domElement.style.display = "block";
  host.appendChild(renderer.domElement);
  const overlay = document.createElement("div");
  overlay.className = "sc-labels";
  host.appendChild(overlay);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 400);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x556070, 1.9));
  const sun = new THREE.DirectionalLight(0xffffff, 1.1);
  sun.position.set(-8, 30, 18);
  scene.add(sun);

  const C = {};
  const theme = () => { for (const k of ["bg", "ink", "muted", "line", "known", "stale", "unknown", "agent", "signal"]) C[k] = new THREE.Color(css(`--${k}`)); };
  theme();

  let world = new THREE.Group();
  scene.add(world);
  let M = null;                       // the model being shown
  let parts = [];                     // things that change with now: { update(now, time) }
  let labels = [];                    // { el, pos, show, side }
  const now = { cur: 0, target: 0 };
  let upto = 0, doneAt = null;        // the step shown, and when the last one began
  // The step that asks first (6): when the road got back to the send, and whether the answer is in.
  const ask = { at: null, answered: false };
  const val = (t) => (typeof t === "function" ? t() : t);
  /** When the memory is right again: when it found out, or at the send if asking first stopped it. */
  const L = () => (upto === 6 && ask.answered && M.ask?.hold ? M.send : M.learned);
  const x = (t) => -LEN / 2 + (LEN * (t - M.t0)) / (M.t1 - M.t0);

  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, metalness: 0, transparent: o.opacity != null, opacity: o.opacity ?? 1, emissive: color, emissiveIntensity: o.glow ?? 0.12, depthWrite: o.opacity == null });
  const flat = (color, opacity = 1) => new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: opacity >= 1 });
  const box = (w, h, d, material) => new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);

  const label = (html, cls, pos, show = () => true, side = "c") => {
    const el = document.createElement("div");
    el.className = `sc-l ${cls}`;
    el.innerHTML = html;
    el.style.opacity = "0";
    overlay.appendChild(el);
    const l = { el, pos, show, side };
    labels.push(l);
    return l;
  };

  /** A stretch of lane from a to b that exists only as far as now has reached. */
  const stretch = (a, b, z, color, o = {}) => {
    const m = box(1, o.h ?? THICK, LANE, std(color, o));
    m.position.set(0, (o.h ?? THICK) / 2 + (o.lift ?? 0), z);
    world.add(m);
    const part = {
      from: () => x(val(a)), to: () => x(Math.min(val(b), Math.max(val(a), now.cur))),
      update(_, time) {
        const w = part.to() - part.from();
        m.visible = w > 0.01;
        if (!m.visible) return;
        m.scale.x = w; m.position.x = part.from() + w / 2;
        if (o.pulse) m.material.emissiveIntensity = 0.3 + (reduced ? 0.1 : 0.14 * (1 + Math.sin(time * 3)));
      },
    };
    parts.push(part);
    return part;
  };
  /** The value written on a stretch, centred on what is there so far. */
  const written = (part, html, cls, z, room = 2.6) => {
    const l = label(html, `sc-val ${cls}`, () => new THREE.Vector3((part.from() + part.to()) / 2, THICK + 0.05, z), () => part.to() - part.from() > room);
    l.fit = () => [new THREE.Vector3(part.from(), THICK, z), new THREE.Vector3(part.to(), THICK, z)];
    return l;
  };

  function set(model) {
    M = model;
    scene.remove(world);
    world.traverse((o) => { o.geometry?.dispose(); o.material?.dispose?.(); });
    world = new THREE.Group();
    scene.add(world);
    parts = []; labels = []; overlay.innerHTML = "";

    // The road, and the three lanes as they will be: a faint bed for what has not happened yet.
    const ground = box(LEN + 5, 0.06, Z.rule - Z.world + LANE + 1.6, flat(C.line, 0.28));
    ground.position.set(0, -0.05, (Z.rule + Z.world) / 2);
    world.add(ground);
    for (const z of [Z.world, Z.mem, Z.plain]) {
      const bed = box(LEN, 0.05, LANE, flat(C.muted, z === Z.plain ? 0.08 : 0.16));
      bed.position.set(0, 0.02, z);
      world.add(bed);
    }
    const xl = -LEN / 2 - 0.6;
    label("<b>The world</b><span>what was true</span>", "sc-lane", new THREE.Vector3(xl, 0.2, Z.world), () => true, "r");
    label("<b>This memory</b><span>what the agent read</span>", "sc-lane sc-lane-ours", new THREE.Vector3(xl, 0.2, Z.mem), () => true, "r");
    label("<b>An ordinary memory</b><span>only the latest value</span>", "sc-lane sc-lane-plain", new THREE.Vector3(xl, 0.2, Z.plain), () => true, "r");

    // The ruler: a tick per day, a number where there is room, the month where it begins.
    const rule = box(LEN + 1.6, 0.06, 0.08, flat(C.ink, 0.9));
    rule.position.set(0.8, 0.04, Z.rule);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.6, 12), flat(C.ink, 0.9));
    tip.rotation.z = -Math.PI / 2; tip.position.set(LEN / 2 + 1.9, 0.04, Z.rule);
    world.add(rule, tip);
    label("time", "sc-tick sc-month", new THREE.Vector3(LEN / 2 + 1.4, 0, Z.rule - 0.9));
    const DAY = 864e5, days = Math.round((M.t1 - M.t0) / DAY), every = days <= 24 ? 1 : days <= 50 ? 2 : days <= 100 ? 5 : 7;
    const d0 = new Date(M.t0); d0.setUTCHours(0, 0, 0, 0);
    let n = 0, monthSaid = false;
    for (let t = +d0 + DAY; t < M.t1; t += DAY, n++) {
      const d = new Date(t), first = d.getUTCDate() === 1, numbered = n % every === 0;
      const tk = box(0.04, 0.05, numbered || first ? 0.5 : 0.24, flat(C.muted, 0.9));
      tk.position.set(x(t), 0.04, Z.rule - (numbered || first ? 0.25 : 0.12));
      world.add(tk);
      if (first || numbered) {
        const month = first || !monthSaid ? ` <i>${d.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" })}</i>` : "";
        monthSaid = true;
        label(`${d.getUTCDate()}${month}`, "sc-tick", new THREE.Vector3(x(t), 0, Z.rule + 0.75));
      }
    }

    // The world: one value, then another. Neutral: colour is for what the memory says.
    const light = C.bg.getHSL({}).l > 0.5;
    const grey = C.muted.clone().lerp(C.bg, light ? 0.72 : 0.45), greyNew = light ? C.muted.clone().lerp(C.bg, 0.38) : C.muted.clone().lerp(C.ink, 0.15);
    if (M.changed) {
      written(stretch(M.t0, M.start, Z.world, grey), M.was, "sc-val-world", Z.world, 3);
      // Near the start of its stretch, not the middle: the middle is where the gap's label sits.
      const nw = stretch(M.start, M.t1, Z.world, greyNew);
      written(nw, M.is, "sc-val-world sc-val-now", Z.world, 6).pos = () => new THREE.Vector3(nw.from() + 3.4, THICK + 0.05, Z.world);
    } else { const nw = stretch(M.t0, M.t1, Z.world, greyNew); written(nw, M.is, "sc-val-world sc-val-now", Z.world, 6).pos = () => new THREE.Vector3(nw.from() + 5, THICK + 0.05, Z.world); }

    // This memory: right, then wrong for as long as it takes to find out, then right again.
    if (M.changed) written(stretch(M.t0, M.start, Z.mem, C.known), M.was, "sc-val-ok", Z.mem, 3);
    const red = stretch(M.start, L, Z.mem, C.stale, { h: THICK + 0.25, glow: 0.35, pulse: true });
    written(red, `${M.changed ? "still says" : "says"} ${M.was}`, "sc-val-bad", Z.mem, 7.6).pos = () => new THREE.Vector3((red.from() + red.to()) / 2, THICK + 0.3, Z.mem + 0.3);
    written(stretch(L, M.t1, Z.mem, C.known), M.is, "sc-val-ok", Z.mem, 3);

    // How long it was wrong: a bracket between the two lanes, counted in days.
    const zb = (Z.world + Z.mem) / 2;
    const span = box(1, 0.08, 0.1, flat(C.stale));
    span.position.set(0, 0.3, zb);
    const ends = [M.start, M.learned].map((t) => { const e = box(0.1, 0.08, 0.9, flat(C.stale)); e.position.set(x(t), 0.3, zb); world.add(e); return e; });
    const gapOn = () => now.cur >= L() - 6e4 && (upto !== 6 || ask.answered);
    world.add(span);
    parts.push({ update() {
      span.visible = ends[0].visible = ends[1].visible = gapOn();
      ends[1].position.x = x(L());
      span.scale.x = x(L()) - x(M.start); span.position.x = (x(L()) + x(M.start)) / 2;
    } });
    label("", "sc-gap", () => new THREE.Vector3((x(M.start) + x(L())) / 2, 0.4, zb - 0.55), gapOn).live = () => `<b>${L() === M.learned ? M.gap : M.ask.gap}</b>`;

    // An ordinary memory: one tile that travels with now. Behind it there is nothing.
    const TILE = 4.2;
    const tile = box(TILE, THICK, LANE, std(light ? C.muted.clone().lerp(C.bg, 0.3) : C.muted.clone().lerp(C.ink, 0.25)));
    tile.position.set(0, THICK / 2, Z.plain);
    world.add(tile);
    const tx = () => Math.min(LEN / 2 - TILE / 2, Math.max(-LEN / 2 + TILE / 2, x(now.cur) - TILE / 2));
    const held = () => (now.cur >= L() ? M.is : now.cur >= M.start || M.changed ? M.was : "nothing yet");
    parts.push({ update() { tile.position.x = tx(); } });
    const tileL = label("", "sc-val sc-val-plain", () => new THREE.Vector3(tx(), THICK + 0.05, Z.plain));
    tileL.live = held;
    label("no record of what it said before", "sc-none", () => new THREE.Vector3((-LEN / 2 + tx() - TILE / 2) / 2, 0.1, Z.plain), () => tx() - TILE / 2 + LEN / 2 > 9);

    // The dates the story turns on: a sign behind the road, and a line from it across the lanes it touches.
    const TONE = { world: C.ink, mail: C.signal, send: C.agent, learn: C.known, guess: C.stale, ask: C.agent, right: C.known, anyway: C.stale };
    const asked = () => upto === 6, stopped = () => asked() && ask.answered && M.ask?.hold;
    let head = null;
    const signs = [...M.signs.map((f) => ({ ...f, on: f.kind === "send" ? () => !asked() || !ask.answered : f.kind === "learn" ? () => !stopped() : () => true }))];
    if (M.ask) signs.push({ ...M.ask.sign, t: M.send, kind: "ask", on: () => asked() && ask.at != null && !ask.answered },
      { ...M.ask.after, t: M.send + 36e5, kind: M.ask.hold ? "right" : "anyway", on: () => asked() && ask.answered });
    const zSign = Z.world - LANE / 2 - 0.7;
    for (const f of signs) {
      const col = TONE[f.kind];
      const zEnd = f.kind === "world" ? Z.world + LANE / 2 : f.kind === "mail" ? zb : f.kind === "send" || f.kind === "ask" || f.kind === "right" || f.kind === "anyway" ? Z.mem : Z.plain + LANE / 2;
      const g = new THREE.Group();
      const across = box(0.09, 0.05, zEnd - zSign, flat(col));
      across.position.set(x(f.t), THICK + 0.36, (zSign + zEnd) / 2);
      const foot = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 10), flat(col));
      foot.position.set(x(f.t), THICK + 0.36, zSign);
      g.add(across, foot);
      if (f.kind === "send") {
        // The agent, at the moment of sending. It stays for the step that asks first, and turns green if it stops in time.
        head = new THREE.Mesh(new THREE.OctahedronGeometry(0.7), std(col, { glow: 0.55 }));
        head.position.set(x(f.t), THICK + 1.1, Z.mem);
        world.add(head);
        const h = head;
        parts.push({ update(_, time) {
          h.visible = now.cur >= f.t - 6e4;
          h.rotation.y = reduced ? 0.6 : time * 0.9;
          const c = stopped() ? C.known : C.agent; h.material.color.copy(c); h.material.emissive.copy(c);
        } });
      }
      if (f.kind === "mail") {
        const env = box(1.2, 0.1, 0.78, std(col, { glow: 0.55 }));
        env.position.set(x(f.t), THICK + 0.5, zb);
        g.add(env);
      }
      world.add(g);
      parts.push({ update() { g.visible = now.cur >= f.t - 6e4 && f.on(); } });
      label(`<b>${f.date}</b><span>${f.text}</span>${f.note ? `<small>${f.note}</small>` : ""}`, `sc-sign sc-sign-${f.kind}`, new THREE.Vector3(x(f.t), THICK + 0.36, zSign), () => g.visible, x(f.t) > LEN / 2 - 8 ? "l" : "f");
    }

    // Asking first: the read sweeps back from the send over what the memory holds; if a loose mail names the person, an arc lands on it.
    if (M.ask) {
      const sweep = box(0.5, THICK + 0.9, LANE + 0.3, std(C.agent, { opacity: 0.55, glow: 0.9 }));
      sweep.position.set(0, (THICK + 0.9) / 2, Z.mem);
      world.add(sweep);
      let arc = null, full = 0, ring = null;
      if (M.ask.mail != null) {
        const from = new THREE.Vector3(x(M.send), THICK + 1.1, Z.mem), to = new THREE.Vector3(x(M.ask.mail), THICK + 0.6, zb);
        const mid = from.clone().lerp(to, 0.5); mid.y += 3.2;
        arc = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(from, mid, to), 48, 0.07, 8), flat(C.agent));
        full = arc.geometry.index.count;
        ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.07, 10, 40), flat(C.agent));
        ring.rotation.x = Math.PI / 2; ring.position.set(to.x, THICK + 0.5, zb);
        world.add(arc, ring);
      }
      parts.push({ update(_, time) {
        const k = upto === 6 && ask.at != null ? (reduced ? 9 : time - ask.at) : -1;
        // 0–0.9 s: the sweep, from the send back to where the road begins.
        sweep.visible = k >= 0 && k < 0.9;
        if (sweep.visible) { sweep.position.x = x(M.send) + (x(M.t0) - x(M.send)) * ease(k / 0.9); sweep.material.opacity = 0.55 * (1 - k / 0.9) + 0.1; }
        if (arc) {
          arc.visible = ring.visible = k > 0.5;
          arc.geometry.setDrawRange(0, Math.floor(full * ease((k - 0.5) / 0.8)));
          ring.visible = k > 1.2; ring.scale.setScalar(reduced ? 1 : 1 + 0.12 * Math.sin(time * 4));
        }
        // 1.5 s: the answer is in; the days after the send are drawn again.
        if (k >= 1.5 && !ask.answered) { ask.answered = true; now.target = M.t1; }
      } });
    }

    // What has to be redone: numbered arcs from the send, shown once the story is told.
    const xs = x(M.send), place = new Map(), GAP = Math.min(11, (LEN - 6) / Math.max(1, M.redo.length - 1));
    M.redo.forEach((r, i) => {
      const px = Math.min(LEN / 2 - 3 - (M.redo.length - 1 - i) * GAP, Math.max(-LEN / 2 + 3 + i * GAP, xs - 2 + (i - (M.redo.length - 1) / 2) * GAP)), to = new THREE.Vector3(px, 0.45, Z.redo);
      place.set(r.run, to);
      const from = r.via && place.get(r.via) ? place.get(r.via).clone() : new THREE.Vector3(xs, THICK + 1.1, Z.mem);
      const mid = from.clone().lerp(to, 0.5); mid.y += r.via && place.get(r.via) ? 1.6 : 2.2;
      const curve = new THREE.QuadraticBezierCurve3(from, mid, to);
      const arc = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.05, 8), flat(C.stale, 0.9));
      const full = arc.geometry.index.count;
      const cube = box(0.9, 0.9, 0.9, std(C.stale, { glow: 0.4 }));
      cube.position.copy(to);
      world.add(arc, cube);
      parts.push({ update(_, time) {
        const k = doneAt == null ? 0 : reduced ? 1 : (time - doneAt - 0.5 - i * 0.7) / 0.9;
        arc.visible = k > 0; arc.geometry.setDrawRange(0, Math.floor(full * ease(k)));
        cube.visible = k > 0.8; cube.rotation.y = reduced ? 0.5 : time * 0.6;
        r.on = k > 0.8;
      } });
      label(`<b>${i + 1}</b><span>${r.text}</span>${r.note ? `<small>${r.note}</small>` : ""}`, "sc-redo", new THREE.Vector3(px, -0.1, Z.redo + 0.9), () => r.on, "u");
    });
    if (M.redo.length) label("to redo", "sc-none sc-none-redo", new THREE.Vector3(-LEN / 2 - 0.6, 0.2, Z.redo), () => M.redo.some((r) => r.on), "r");

    // Now: a line across the road.
    const edge = box(0.09, 0.07, Z.rule - Z.world + LANE, flat(C.ink, 0.9));
    edge.position.set(0, THICK + 0.6, (Z.rule + Z.world) / 2 - 0.2);
    world.add(edge);
    parts.push({ update() { edge.position.x = x(now.cur); edge.visible = upto !== 5 && !(upto === 6 && ask.answered && now.cur >= M.t1 - 6e4); } });
    label("now", "sc-now", () => new THREE.Vector3(x(now.cur), 0, Z.rule + 0.1), () => upto !== 5 && !(upto === 6 && ask.answered && now.cur >= M.t1 - 6e4));

    beat(upto, true);
    resize();
  }

  /** Show the scene as it stands after step b (0: before anything happens; 5: everything, and what to redo). */
  function beat(b, jump) {
    if (!M) { upto = b; return; }
    const was = upto; upto = b;
    const at = { 0: M.start - (M.start - M.t0) * 0.45, 1: M.mail != null && M.mail > M.start ? M.start + (M.mail - M.start) * 0.6 : M.start + (M.learned - M.start) * 0.38, 2: M.mail ?? M.start, 3: M.send, 4: M.learned + (M.t1 - M.learned) * 0.3, 5: M.t1, 6: M.send }[b];
    now.target = b === 2 ? at + (M.send - at) * 0.2 : b === 3 || b === 6 ? at + 36e5 : at;
    if (b === 6 && M.ask) {
      // Asking first: back to the day of the send; the read starts when the road gets there (see the sweep).
      if (was !== 6 || jump) { ask.at = null; ask.answered = false; }
      if (jump || reduced) { ask.at = -1e3; ask.answered = true; now.target = M.t1; }
    } else { ask.at = null; ask.answered = false; }
    if (jump || reduced || !now.cur) now.cur = now.target;
    if (b === 5 && (was !== 5 || jump)) doneAt = jump ? -1e3 : clock.elapsedTime;
    if (b !== 5) doneAt = null;
  }

  const clock = new THREE.Clock();
  const v = new THREE.Vector3();
  function resize() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = `${w}px`; renderer.domElement.style.height = `${h}px`;
    camera.aspect = w / h;
    // Fit the whole road, and room on the left for the names of the lanes.
    const tanH = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), wide = LEN + 12, deep = 16;
    const r = Math.max(wide / (2 * tanH * camera.aspect), deep / (2 * tanH)) * 1.02;
    const phi = 0.62;                 // from above and in front
    const cx = -3.4;
    camera.position.set(cx, 0.6 + r * Math.cos(phi), 0.5 + r * Math.sin(phi));
    camera.lookAt(cx, 0.6, 0.5);
    camera.updateProjectionMatrix();
  }
  new ResizeObserver(resize).observe(host);

  let running = true;
  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.1, clock.getDelta()), time = clock.elapsedTime;
    if (!M) return;
    now.cur += (now.target - now.cur) * (reduced ? 1 : 1 - Math.pow(0.004, dt));
    if (Math.abs(now.target - now.cur) < 6e4) now.cur = now.target;
    if (upto === 6 && M.ask && ask.at == null && Math.abs(now.cur - (M.send + 36e5)) < 36e5) ask.at = time;
    for (const p of parts) p.update(now.cur, time);
    renderer.render(scene, camera);

    const w = host.clientWidth, h = host.clientHeight, placed = [];
    for (const l of labels) {
      const p = typeof l.pos === "function" ? l.pos() : l.pos;
      v.copy(p).project(camera);
      const on = v.z < 1 && l.show();
      l.el.style.opacity = on ? "1" : "0";
      if (!on) continue;
      if (l.live) { const t = l.live(); if (t !== l.last) { l.el.innerHTML = t; l.last = t; } }
      // A value never spills out of its stretch of lane.
      if (l.fit) { const [a, b] = l.fit(); const ax = a.project(camera).x, bx = b.project(camera).x; l.el.style.maxWidth = `${Math.max(40, ((bx - ax) / 2) * host.clientWidth - 10)}px`; }
      let px = ((v.x + 1) / 2) * w, py = ((1 - v.y) / 2) * h;
      const lw = l.el.offsetWidth, lh = l.el.offsetHeight;
      let tr;
      if (l.side === "r") tr = "translate(-100%, -50%)";
      else if (l.side === "u") { px = Math.min(w - lw / 2 - 4, Math.max(lw / 2 + 4, px)); tr = "translate(-50%, 0)"; }
      else if (l.side === "f" || l.side === "l") {
        // A sign stands on its foot behind the road, to the right of it (or to the left near the end), and steps up past its neighbours.
        const left = l.side === "l" || px + lw + 8 > w;
        const climb = (x0) => { let y0 = py - lh - 2; for (let k = 0; k < 6; k++) { const hit = placed.find((b) => x0 < b.x + b.w + 6 && b.x < x0 + lw + 6 && y0 < b.y + b.h + 4 && b.y < y0 + lh + 4); if (!hit) break; y0 = hit.y - lh - 5; } return y0; };
        let x0 = left ? px - lw + 1 : px - 1, y0 = climb(x0);
        // No room above its neighbours: stand on the other side of the foot instead.
        if (y0 < 2) { const xo = left ? px - 1 : px - lw + 1, yo = xo >= 0 && xo + lw <= w ? climb(xo) : -1; if (yo >= 2) { x0 = xo; y0 = yo; } }
        // Still none: slide along the row, past whatever is in the way, as near its foot as it gets.
        if (y0 < 2) {
          const base = py - lh - 2, free = (x) => x >= 0 && x + lw <= w && !placed.some((b) => x < b.x + b.w + 6 && b.x < x + lw + 6 && base < b.y + b.h + 4 && b.y < base + lh + 4);
          const spots = placed.flatMap((b) => [b.x + b.w + 8, b.x - lw - 8]).filter(free).sort((p1, p2) => Math.abs(p1 - px) - Math.abs(p2 - px));
          if (spots.length) { x0 = spots[0]; y0 = base; }
        }
        y0 = Math.max(2, y0);
        placed.push({ x: x0, y: y0, w: lw, h: lh });
        l.el.style.transform = `translate(${x0}px, ${y0}px)`;
        continue;
      } else { px = Math.min(w - lw / 2 - 4, Math.max(lw / 2 + 4, px)); tr = "translate(-50%, -50%)"; }
      l.el.style.transform = `translate(${px}px, ${py}px) ${tr}`;
    }
  }
  frame();

  return {
    set, beat,
    theme() { theme(); if (M) set(M); },
    stop() { running = false; },
    start() { if (!running) { running = true; clock.getDelta(); frame(); } resize(); },
  };
}
