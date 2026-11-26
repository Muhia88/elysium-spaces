import type { SceneObject } from "@/lib/schema/scene";
import { slab } from "./mesh";
import { ball, bar, cube, jitter, legs, post, slats } from "./parts";
import type { Generated, GeneratedLight, Geo, Generator, GeneratorContext } from "./types";

/**
 * Object catalogue.
 *
 * Furniture is generated, not modelled: every entry takes a footprint and a height
 * and emits geometry grouped by the finish it should wear. A `sofa` is a plinth, a
 * seat, a back and two arms; the surface detail comes from the material the object
 * is assigned, so changing the fabric changes the whole room's feel without
 * touching geometry. Dimensions are defaults, always overridable per instance.
 */

const R = (n: number) => Math.round(n * 1000) / 1000;

export const GENERATORS: Record<string, Generator> = {};

function def(id: string, gen: Generator) {
  GENERATORS[id] = gen;
  return gen;
}

/* ── Seating ── */

def("sofa", (c) => {
  const { w, d, h } = c;
  const arm = Math.min(0.18, w * 0.11);
  const seatY = h * 0.42;
  c.P(slab([w, seatY * 0.86, d], [0, seatY * 0.43, 0], [0, 0, 0], 0.03));
  c.P(slab([w - 2 * arm - 0.02, h * 0.2, d * 0.86], [0, seatY + h * 0.1, d * 0.04], [0, 0, 0], 0.055));
  c.P(slab([w - 2 * arm, h * 0.58, d * 0.24], [0, seatY + h * 0.29, -d / 2 + d * 0.12], [0, 0, 0], 0.06));
  for (const s of [-1, 1])
    c.P(slab([arm, h * 0.62, d], [s * (w / 2 - arm / 2), h * 0.31, 0], [0, 0, 0], 0.05));
  // Loose back cushions, slightly irregular so it reads as soft furnishing.
  const n = Math.max(2, Math.round(w / 0.85));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5;
    const j = jitter(c.seed, i) * 0.02;
    c.P(
      slab(
        [(w - 2 * arm) / n - 0.04, h * 0.34, d * 0.16],
        [t * (w - 2 * arm), seatY + h * 0.4 + j, -d / 2 + d * 0.24],
        [R(-0.16 + jitter(c.seed, i + 7) * 0.1), 0, 0],
        0.05
      )
    );
  }
  for (const g of legs(w, d, 0.06, 0.018, 0.08)) c.H(g);
});

def("loveseat", (c) => {
  GENERATORS.sofa(c);
});

def("sectional", (c) => {
  const { w, d, h } = c;
  const chaise = d * 0.42;
  GENERATORS.sofa({ ...c, d: d - chaise } as GeneratorContext);
  const base = d - chaise;
  c.P(slab([w * 0.42, h * 0.4, chaise], [-w / 2 + w * 0.21, h * 0.2, base / 2 + chaise / 2], [0, 0, 0], 0.04));
  c.P(
    slab(
      [w * 0.42, h * 0.18, chaise * 0.9],
      [-w / 2 + w * 0.21, h * 0.49, base / 2 + chaise / 2],
      [0, 0, 0],
      0.05
    )
  );
});

def("armchair", (c) => {
  GENERATORS.sofa({ ...c, w: Math.min(c.w, c.d * 1.15) } as GeneratorContext);
});

def("dining-chair", (c) => {
  const { w, d, h } = c;
  const seatY = h * 0.46;
  c.P(slab([w, 0.05, d], [0, seatY, 0], [0, 0, 0], 0.02));
  c.P(slab([w * 0.9, h * 0.5, 0.045], [0, seatY + h * 0.26, -d / 2 + 0.03], [R(0.07), 0, 0], 0.02));
  for (const g of legs(w, d, seatY, 0.017, 0.035)) c.H(g);
});

def("office-chair", (c) => {
  const { w, d, h } = c;
  const seatY = h * 0.42;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    c.H(bar([0, 0.04, 0], [Math.cos(a) * w * 0.42, 0.03, Math.sin(a) * d * 0.42], 0.022));
    c.H(ball([Math.cos(a) * w * 0.42, 0.035, Math.sin(a) * d * 0.42], [0.032, 0.032, 0.032], 8));
  }
  c.H(post(0, 0, seatY, 0.032));
  c.P(slab([w * 0.82, 0.08, d * 0.8], [0, seatY + 0.04, 0], [0, 0, 0], 0.035));
  c.P(slab([w * 0.74, h * 0.52, 0.07], [0, seatY + h * 0.3, -d * 0.34], [R(0.1), 0, 0], 0.03));
  c.P(slab([w * 0.7, 0.05, 0.05], [0, seatY + 0.22, -d * 0.1], [0, 0, 0], 0.02));
});

def("stool", (c) => {
  const { w, d, h } = c;
  c.P(slab([w, 0.06, d], [0, h - 0.03, 0], [0, 0, 0], 0.025));
  for (const g of legs(w, d, h - 0.06, 0.018, 0.04)) c.H(g);
  c.H(bar([-w / 2 + 0.04, h * 0.3, 0], [w / 2 - 0.04, h * 0.3, 0], 0.012));
});

def("bench", (c) => {
  const { w, d, h } = c;
  for (const g of slats(6, w * 0.94, 0.06, [w / 6 - 0.012, 0.045, d], [0, h, 0])) c.P(g);
  for (const s of [-1, 1]) {
    c.H(cube([0.05, h, d * 0.9], [s * (w / 2 - 0.03), h / 2, 0]));
    c.H(bar([s * (w / 2 - 0.03), h * 0.32, -d * 0.4], [s * (w / 2 - 0.03), h * 0.32, d * 0.4], 0.012));
  }
});

def("daybed", (c) => {
  const { w, d, h } = c;
  c.P(slab([w, h * 0.45, d], [0, h * 0.22, 0], [0, 0, 0], 0.03));
  c.P(slab([w * 0.96, h * 0.16, d * 0.94], [0, h * 0.53, 0], [0, 0, 0], 0.05));
  c.P(slab([w * 0.3, h * 0.5, d * 0.2], [-w * 0.34, h * 0.6, -d * 0.36], [R(-0.2), 0, 0], 0.05));
  for (const g of legs(w, d, 0.1, 0.02, 0.09)) c.H(g);
});

def("pouf", (c) => {
  const { w, d, h } = c;
  c.P(ball([0, h, 0], [w / 2, h, d / 2], 14));
});

def("shelf-seating", (c) => {
  const { w, d, h } = c;
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    const y = ((i + 1) / tiers) * h;
    c.P(slab([w - i * w * 0.12, 0.06, d - i * d * 0.16], [0, y, -i * d * 0.06], [0, 0, 0], 0.02));
  }
  c.P(slab([w, h, 0.05], [0, h / 2, -d / 2 + 0.025], [0, 0, 0]));
});

/* ── Surfaces ── */

def("dining-table", (c) => {
  const { w, d, h } = c;
  const t = Math.min(0.05, h * 0.08);
  c.P(slab([w, t, d], [0, h - t / 2, 0], [0, 0, 0], 0.012));
  const inset = Math.min(0.14, w * 0.12, d * 0.12);
  for (const g of legs(w, d, h - t, 0.035, inset)) c.P(g);
  c.H(bar([-w / 2 + inset, h * 0.62, -d / 2 + inset], [w / 2 - inset, h * 0.62, -d / 2 + inset], 0.018));
  c.H(bar([-w / 2 + inset, h * 0.62, d / 2 - inset], [w / 2 - inset, h * 0.62, d / 2 - inset], 0.018));
});

def("coffee-table", (c) => {
  const { w, d, h } = c;
  c.P(slab([w, 0.035, d], [0, h, 0], [0, 0, 0], 0.01));
  for (const s of [-1, 1]) c.H(cube([0.04, h, d * 0.1], [s * (w / 2 - 0.06), h / 2, 0]));
  c.H(cube([w * 0.5, 0.02, d * 0.5], [0, h * 0.35, 0]));
});

def("console", (c) => {
  const { w, d, h } = c;
  c.P(slab([w, 0.04, d], [0, h, 0], [0, 0, 0], 0.01));
  for (const s of [-1, 1]) c.P(cube([0.04, h, d * 0.8], [s * (w / 2 - 0.02), h / 2, 0]));
  c.P(slab([w * 0.8, h * 0.4, d * 0.7], [0, h * 0.6, 0], [0, 0, 0], 0.01));
});

def("desk", (c) => {
  const { w, d, h } = c;
  c.P(slab([w, 0.035, d], [0, h, 0], [0, 0, 0], 0.01));
  for (const s of [-1, 1]) c.H(cube([0.04, h, d * 0.9], [s * (w / 2 - 0.03), h / 2, 0]));
  c.P(slab([w * 0.42, h * 0.28, d * 0.8], [w * 0.27, h - h * 0.16, 0], [0, 0, 0], 0.008));
  c.H(bar([-w / 2 + 0.06, h * 0.18, -d / 2 + 0.05], [w / 2 - 0.06, h * 0.18, -d / 2 + 0.05], 0.014));
});

def("kitchen-island", (c) => {
  const { w, d, h } = c;
  c.P(slab([w - 0.04, h - 0.04, d - 0.04], [0, (h - 0.04) / 2, 0], [0, 0, 0], 0.006));
  c.H(slab([w, 0.045, d], [0, h - 0.02, 0], [0, 0, 0], 0.008));
  // Drawer breaks in the front face give the mass something to read against.
  const bays = Math.max(2, Math.round(w / 0.7));
  for (let i = 0; i < bays; i++) {
    const t = (i + 0.5) / bays - 0.5;
    c.P(slab([w / bays - 0.014, h * 0.42, 0.018], [t * w, h * 0.68, d / 2 - 0.018], [0, 0, 0]));
    c.H(bar([t * w - w / (bays * 3.4), h * 0.8, d / 2 + 0.005], [t * w + w / (bays * 3.4), h * 0.8, d / 2 + 0.005], 0.008));
  }
  c.H(slab([w, 0.05, 0.09], [0, 0.06, -d / 2 - 0.02], [0, 0, 0]));
});

def("counter", (c) => {
  const { w, d, h } = c;
  c.P(slab([w - 0.02, h - 0.04, d - 0.02], [0, (h - 0.04) / 2, 0], [0, 0, 0], 0.004));
  c.H(slab([w, 0.04, d], [0, h - 0.02, 0], [0, 0, 0], 0.006));
  c.H(slab([w, 0.06, 0.05], [0, h * 0.2, -d / 2 - 0.01], [0, 0, 0]));
});

def("nightstand", (c) => {
  const { w, d, h } = c;
  c.P(slab([w, h - 0.08, d], [0, (h - 0.08) / 2 + 0.04, 0], [0, 0, 0], 0.01));
  for (let i = 0; i < 2; i++)
    c.P(slab([w * 0.86, h * 0.28, 0.014], [0, h * (0.32 + i * 0.32), d / 2 - 0.012], [0, 0, 0]));
  for (const g of legs(w, d, 0.05, 0.014, 0.04)) c.H(g);
});

def("office", (c) => GENERATORS.desk(c));

def("bar-table", (c) => {
  const { w, d, h } = c;
  c.P(slab([w, 0.04, d], [0, h, 0], [0, 0, 0], 0.012));
  c.H(cube([0.08, h, 0.08], [0, h / 2, 0]));
  c.H(ball([0, 0.02, 0], [w * 0.32, 0.02, d * 0.32], 14));
});

def("step", (c) => {
  const { w, d, h } = c;
  const n = Math.max(1, Math.round(h / 0.175));
  for (let i = 0; i < n; i++) {
    const rise = ((i + 1) / n) * h;
    c.P(cube([w, rise, Math.max(0.05, d / n)], [0, rise / 2, -d / 2 + (i + 0.5) * (d / n)]));
  }
});

def("plinth", (c) => {
  const { w, d, h } = c;
  c.P(cube([w, h, d], [0, h / 2, 0]));
  c.H(slab([w + 0.04, 0.02, d + 0.04], [0, h + 0.01, 0], [0, 0, 0]));
});

def("partition", (c) => {
  const { w, d, h } = c;
  const n = Math.max(4, Math.round(w / 0.09));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5;
    c.P(cube([0.035, h, Math.min(0.09, d)], [t * w, h / 2, 0]));
  }
  for (const s of [-1, 1]) c.H(cube([0.05, h, 0.05], [s * (w / 2 + 0.02), h / 2, 0]));
});

/* ── Sleeping ── */

def("bed", (c) => {
  const { w, d, h } = c;
  const base = 0.28;
  c.P(slab([w, base, d], [0, base / 2, 0], [0, 0, 0], 0.01));
  // Mattress, duvet and pillows are linen (the accent finish); only the
  // platform and headboard are timber. Routing bedding through the primary
  // sink made the whole bed read as a slab of oak.
  c.H(slab([w - 0.06, 0.22, d - 0.06], [0, base + 0.11, 0], [0, 0, 0], 0.05));
  // Duvet folded back over the lower two thirds, pillows against the head.
  c.H(slab([w - 0.02, 0.13, d * 0.68], [0, base + 0.28, d * 0.14], [0, 0, 0], 0.07));
  for (const s of [-1, 1])
    c.H(slab([w * 0.38, 0.12, d * 0.16], [s * w * 0.22, base + 0.34, -d / 2 + d * 0.12], [R(0.16), 0, 0], 0.055));
  const headH = Math.max(h, 0.9);
  c.P(slab([w + 0.08, headH, 0.07], [0, headH / 2, -d / 2 - 0.03], [0, 0, 0], 0.02));
});

def("crib", (c) => {
  const { w, d, h } = c;
  c.P(slab([w - 0.06, 0.4, d - 0.06], [0, 0.2, 0], [0, 0, 0], 0.02));
  const bars = Math.max(8, Math.round(w / 0.07));
  for (let i = 0; i <= bars; i++) {
    const t = i / bars - 0.5;
    c.H(post(t * w, -d / 2 + 0.02, h, 0.011));
    c.H(post(t * w, d / 2 - 0.02, h, 0.011));
  }
  for (const s of [-1, 1]) c.H(bar([-w / 2, h, s * (d / 2 - 0.02)], [w / 2, h, s * (d / 2 - 0.02)], 0.014));
});

/* ── Storage ── */

/** Carcass with recessed doors and a shadow-gap plinth — used by most storage. */
function carcass(c: GeneratorContext, doors: number, shelves = 0) {
  const { w, d, h } = c;
  const plinth = Math.min(0.08, h * 0.08);
  c.P(slab([w - 0.02, h - plinth, d - 0.02], [0, plinth + (h - plinth) / 2, 0], [0, 0, 0], 0.004));
  c.H(slab([w - 0.04, plinth, d - 0.04], [0, plinth / 2, -0.01], [0, 0, 0]));
  for (let i = 0; i < doors; i++) {
    const t = (i + 0.5) / doors - 0.5;
    const dw = w / doors - 0.012;
    c.P(slab([dw, (h - plinth) * 0.96, 0.016], [t * w, plinth + (h - plinth) / 2, d / 2 - 0.008], [0, 0, 0]));
    c.H(bar([t * w, plinth + (h - plinth) * 0.72, d / 2 + 0.006], [t * w, plinth + (h - plinth) * 0.86, d / 2 + 0.006], 0.006));
  }
  for (let i = 1; i <= shelves; i++)
    c.P(slab([w - 0.06, 0.02, d - 0.05], [0, plinth + (i * (h - plinth)) / (shelves + 1), -0.01], [0, 0, 0]));
}

def("wardrobe", (c) => carcass(c, Math.max(2, Math.round(c.w / 0.55)), 1));

def("credenza", (c) => {
  carcass(c, Math.max(2, Math.round(c.w / 0.7)), 0);
  c.P(slab([c.w, 0.025, c.d], [0, c.h + 0.012, 0], [0, 0, 0], 0.006));
});

def("sideboard", (c) => GENERATORS.credenza(c));

def("shelving", (c) => {
  const { w, d, h } = c;
  const bays = Math.max(1, Math.round(w / 0.9));
  for (const s of [-1, 1]) c.P(cube([0.03, h, d], [s * (w / 2 - 0.015), h / 2, 0]));
  for (let i = 1; i < bays; i++) c.P(cube([0.025, h, d], [-w / 2 + (i * w) / bays, h / 2, 0]));
  const rows = Math.max(2, Math.round(h / 0.36));
  for (let r = 0; r <= rows; r++)
    c.P(slab([w, 0.022, d - 0.01], [0, (r / rows) * (h - 0.02) + 0.02, 0], [0, 0, 0]));
  // Books and objects: thin boxes of varying height along each shelf.
  for (let r = 0; r < rows; r++) {
    const y = (r / rows) * (h - 0.02) + 0.03;
    let x = -w / 2 + 0.06;
    let guard = 0;
    while (x < w / 2 - 0.1 && guard++ < 60) {
      const j = jitter(c.seed, r * 13 + guard);
      if (j < 0.22) {
        x += 0.08 + j * 0.2;
        continue;
      }
      const bw = 0.02 + j * 0.03;
      const bh = 0.16 + jitter(c.seed, r * 7 + guard) * 0.1;
      c.P(cube([bw, bh, d * 0.7], [x, y + bh / 2, 0]));
      x += bw + 0.004;
    }
  }
});

def("bookshelf", (c) => GENERATORS.shelving(c));

def("media-unit", (c) => {
  carcass(c, Math.max(2, Math.round(c.w / 0.8)), 0);
  const { w, d } = c;
  c.P(slab([w * 0.9, 0.02, d * 0.7], [0, c.h * 0.42, -0.01], [0, 0, 0]));
});

def("cabinet-bathroom", (c) => {
  carcass(c, Math.max(1, Math.round(c.w / 0.55)), 0);
  c.H(slab([c.w + 0.02, 0.04, c.d + 0.01], [0, c.h + 0.02, 0], [0, 0, 0], 0.006));
});

def("storage", (c) => carcass(c, Math.max(1, Math.round(c.w / 0.6)), 2));

def("closet-system", (c) => {
  const { w, d, h } = c;
  for (const s of [-1, 1]) c.P(cube([0.03, h, d], [s * (w / 2 - 0.015), h / 2, 0]));
  const bays = Math.max(2, Math.round(w / 1.1));
  for (let i = 1; i < bays; i++) c.P(cube([0.025, h, d], [-w / 2 + (i * w) / bays, h / 2, 0]));
  for (let i = 0; i < bays; i++) {
    const cx = -w / 2 + ((i + 0.5) * w) / bays;
    c.P(slab([w / bays - 0.06, 0.025, d - 0.04], [cx, h * 0.92, 0], [0, 0, 0]));
    c.H(bar([cx - w / (bays * 2.3), h * 0.82, 0], [cx + w / (bays * 2.3), h * 0.82, 0], 0.014));
    c.P(slab([w / bays - 0.06, 0.025, d - 0.04], [cx, h * 0.34, 0], [0, 0, 0]));
  }
});

def("kindling-storage", (c) => {
  const { w, d, h } = c;
  c.P(cube([w, 0.04, d], [0, 0.02, 0]));
  for (const s of [-1, 1]) c.P(cube([0.04, h, d], [s * (w / 2 - 0.02), h / 2, 0]));
  c.P(cube([w, h, 0.04], [0, h / 2, -d / 2 + 0.02]));
  const rows = Math.max(3, Math.round(h / 0.14));
  for (let r = 0; r < rows; r++) {
    const logs = Math.max(3, Math.round(w / 0.12));
    for (let i = 0; i < logs; i++) {
      const t = (i + 0.5) / logs - 0.5;
      const j = jitter(c.seed, r * 5 + i) * 0.03;
      c.H(bar([t * w * 0.9, 0.08 + (r * h) / rows + j, d * 0.28], [t * w * 0.9, 0.08 + (r * h) / rows + j, -d * 0.28], 0.045));
    }
  }
});

/* ── Lighting ── */

/** Emissive shade plus the point light it throws. */
function glow(c: GeneratorContext, y: number, radius: number, intensity: number, cone?: [number, number]) {
  c.E(ball([0, y, 0], [radius, radius * 0.7, radius], 12));
  c.light({
    position: [0, y - radius * 0.4, 0],
    color: "#ffca8f",
    intensity,
    distance: Math.max(3, radius * 26),
    cone: cone ? { angle: cone[0], penumbra: cone[1] } : undefined,
  });
}

def("pendant", (c) => {
  const { w, d, h } = c;
  const r = Math.min(w, d) / 2;
  c.H(bar([0, 0, 0], [0, -h + r, 0], 0.006));
  c.E(ball([0, -h + r * 0.6, 0], [r, r * 0.72, r], 14));
  c.light({
    position: [0, -h + r * 0.2, 0],
    color: "#ffca8f",
    intensity: 12,
    distance: Math.max(4, r * 34),
    cone: { angle: 1.1, penumbra: 0.7 },
  });
});

def("floor-lamp", (c) => {
  const { w, d, h } = c;
  c.H(ball([0, 0.015, 0], [w * 0.4, 0.02, d * 0.4], 16));
  c.H(post(0, 0, h * 0.86, 0.014));
  const r = Math.min(w, d) * 0.5;
  c.P(slab([r * 2, r * 1.3, r * 2], [0, h * 0.9 + r * 0.5, 0], [0, 0, 0], r * 0.35));
  glow(c, h * 0.9, r * 0.4, 9);
});

def("table-lamp", (c) => {
  const { w, d, h } = c;
  const r = Math.min(w, d) / 2;
  c.H(ball([0, 0.02, 0], [r * 0.7, 0.025, r * 0.7], 14));
  c.H(post(0, 0, h * 0.62, 0.016));
  c.P(slab([r * 2, r * 1.1, r * 2], [0, h * 0.72 + r * 0.4, 0], [0, 0, 0], r * 0.3));
  glow(c, h * 0.74, r * 0.5, 5);
});

def("wall-sconce", (c) => {
  const { w, d, h } = c;
  c.H(cube([w, h, 0.03], [0, 0, -d * 0.1]));
  c.P(slab([w * 0.8, h * 0.8, d * 0.7], [0, 0, d * 0.3], [0, 0, 0], 0.02));
  c.light({ position: [0, 0, d * 0.6], color: "#ffd7a6", intensity: 3.4, distance: 4, cone: { angle: 1.2, penumbra: 0.9 } });
});

def("led-strip", (c) => {
  const { w, d } = c;
  c.H(cube([w, 0.02, d], [0, 0, 0]));
  c.E(cube([w - 0.02, 0.008, d * 0.6], [0, -0.014, 0]));
  c.light({ position: [0, -0.06, 0], color: "#ffd9ae", intensity: 2.2, distance: 3.2 });
});

def("uplight", (c) => {
  const { w, d } = c;
  const r = Math.min(w, d) / 2;
  c.H(cube([r * 2, 0.05, r * 2], [0, 0.025, 0]));
  c.E(ball([0, 0.055, 0], [r * 0.8, 0.01, r * 0.8], 12));
  c.light({ position: [0, 0.12, 0], color: "#ffe3b8", intensity: 3, distance: 4.5, cone: { angle: 0.7, penumbra: 0.8 } });
});

def("fire-pit", (c) => {
  const { w, d, h } = c;
  const r = Math.min(w, d) / 2;
  c.P(slab([w, h, d], [0, h / 2, 0], [0, 0, 0], 0.02));
  c.H(cube([w * 0.72, 0.06, d * 0.72], [0, h - 0.02, 0]));
  for (let i = 0; i < 14; i++) {
    const a = jitter(c.seed, i) * Math.PI * 2;
    const rr = jitter(c.seed, i + 3) * r * 0.5;
    c.H(ball([Math.cos(a) * rr, h + 0.01, Math.sin(a) * rr], [0.05, 0.03, 0.05], 6));
  }
  c.E(ball([0, h + 0.1, 0], [r * 0.42, 0.16, r * 0.42], 10));
  c.light({ position: [0, h + 0.2, 0], color: "#ff8a3d", intensity: 6, distance: 6 });
});

def("chandelier", (c) => {
  const { w, d, h } = c;
  const r = Math.min(w, d) / 2;
  c.H(bar([0, 0, 0], [0, -h * 0.4, 0], 0.008));
  for (let k = 0; k < 3; k++) {
    const rr = r * (1 - k * 0.26);
    const y = -h * 0.4 - k * 0.16;
    const seg = 24;
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2;
      const a1 = ((i + 1) / seg) * Math.PI * 2;
      c.H(bar([Math.cos(a0) * rr, y, Math.sin(a0) * rr], [Math.cos(a1) * rr, y, Math.sin(a1) * rr], 0.008));
    }
    const bulbs = 8 + k * 3;
    for (let i = 0; i < bulbs; i++) {
      const a = (i / bulbs) * Math.PI * 2 + k;
      c.E(ball([Math.cos(a) * rr, y - 0.05, Math.sin(a) * rr], [0.022, 0.03, 0.022], 8));
    }
  }
  c.light({ position: [0, -h * 0.55, 0], color: "#ffd9ab", intensity: 16, distance: 9 });
});

/* ── Kitchen ── */

def("range-unit", (c) => {
  const { w, d, h } = c;
  c.H(slab([w, h * 0.9, d], [0, h * 0.45, 0], [0, 0, 0], 0.01));
  c.H(slab([w, 0.02, d], [0, h * 0.91, 0], [0, 0, 0]));
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      c.H(ball([sx * w * 0.22, h * 0.93, sz * d * 0.24], [Math.min(w, d) * 0.17, 0.012, Math.min(w, d) * 0.17], 12));
  c.P(slab([w * 0.9, h * 0.48, 0.02], [0, h * 0.3, d / 2 - 0.012], [0, 0, 0]));
  c.H(bar([-w * 0.3, h * 0.58, d / 2 + 0.02], [w * 0.3, h * 0.58, d / 2 + 0.02], 0.012));
});

def("range-hood", (c) => {
  const { w, d, h } = c;
  c.H(cube([w, h * 0.45, d * 0.6], [0, h * 0.78, -d * 0.2]));
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const t = i / tiers;
    c.H(cube([w * (1 - t * 0.35), h * 0.09, d * (0.9 - t * 0.3)], [0, h * (0.55 - t * 0.12), -d * 0.18]));
  }
});

def("sink-unit", (c) => {
  const { w, d, h } = c;
  c.P(slab([w - 0.02, h - 0.04, d - 0.02], [0, (h - 0.04) / 2, 0], [0, 0, 0], 0.004));
  c.H(slab([w, 0.04, d], [0, h - 0.02, 0], [0, 0, 0], 0.006));
  const bw = w * 0.5;
  const bd = d * 0.62;
  c.H(cube([bw, 0.02, bd], [-w * 0.1, h - 0.05, 0]));
  c.H(slab([bw - 0.05, 0.18, bd - 0.05], [-w * 0.1, h - 0.13, 0], [0, 0, 0], 0.02));
  c.H(post(-w * 0.1, -d * 0.3, h * 0.45, 0.016));
  c.H(bar([-w * 0.1, h + h * 0.42, -d * 0.3], [-w * 0.1, h + h * 0.42, -d * 0.14], 0.014));
  c.H(bar([-w * 0.1, h + h * 0.4, -d * 0.14], [-w * 0.1, h + h * 0.3, -d * 0.14], 0.012));
});

/* ── Bath ── */

def("bath-tub", (c) => {
  const { w, d, h } = c;
  const r = Math.min(0.12, h / 2);
  c.P(slab([w, h, d], [0, h / 2, 0], [0, 0, 0], r));
  c.H(slab([w - 0.14, h * 0.86, d - 0.14], [0, h * 0.56, 0], [0, 0, 0], Math.max(0.02, r * 0.7)));
  c.H(slab([w - 0.16, 0.02, d - 0.16], [0, h * 0.2, 0], [0, 0, 0], 0.02));
  c.H(post(w / 2 - 0.09, 0, h * 1.35, 0.017));
  c.H(bar([w / 2 - 0.09, h * 1.35, 0], [w / 2 - 0.24, h * 1.3, 0], 0.014));
});

def("shower-wet", (c) => {
  const { w, d, h } = c;
  const r = Math.min(w, d) / 2;
  c.H(slab([w, 0.03, d], [0, 0.015, 0], [0, 0, 0], 0.01));
  for (const g of slats(Math.max(6, Math.round(w / 0.06)), w * 0.86, 0.03, [0.022, 0.012, d * 0.86], [0, 0.036, 0])) c.H(g);
  c.H(post(0, -d / 2 + 0.05, h, 0.018));
  c.H(bar([0, h, -d / 2 + 0.05], [0, h, -d / 2 + 0.36], 0.016));
  c.H(ball([0, h - 0.02, -d / 2 + 0.36], [r * 0.28, 0.012, r * 0.28], 12));
});

def("shower-enclosure", (c) => GENERATORS["shower-wet"](c));

def("vanity-double", (c) => {
  const { w, d, h } = c;
  carcass(c, Math.max(2, Math.round(w / 0.6)), 0);
  c.H(slab([w + 0.02, 0.04, d + 0.01], [0, h + 0.02, 0], [0, 0, 0], 0.006));
  for (const s of [-1, 1]) c.H(slab([w * 0.24, 0.1, d * 0.5], [s * w * 0.24, h + 0.06, 0], [0, 0, 0], 0.04));
  c.H(slab([w * 0.82, h * 0.85, 0.03], [0, h + h * 0.55, -d / 2 + 0.04], [0, 0, 0]));
  c.P(slab([w * 0.86, h * 0.9, 0.012], [0, h + h * 0.55, -d / 2 + 0.06], [0, 0, 0]));
});

def("toilet", (c) => {
  const { w, d, h } = c;
  c.P(slab([w * 0.86, h * 0.42, d * 0.62], [0, h * 0.21, d * 0.12], [0, 0, 0], 0.05));
  c.P(slab([w * 0.7, h * 0.16, d * 0.5], [0, h * 0.5, d * 0.14], [0, 0, 0], 0.05));
  c.P(slab([w * 0.74, h * 0.62, d * 0.2], [0, h * 0.31, -d * 0.34], [0, 0, 0], 0.03));
  c.H(slab([w * 0.72, 0.03, d * 0.52], [0, h * 0.58, d * 0.14], [0, 0, 0], 0.02));
});

def("basin-pedestal", (c) => {
  const { w, d, h } = c;
  c.P(slab([w, 0.14, d], [0, h - 0.07, 0], [0, 0, 0], 0.05));
  c.H(slab([w - 0.06, 0.06, d - 0.06], [0, h - 0.14, 0], [0, 0, 0], 0.03));
  c.H(cube([w * 0.34, h - 0.18, d * 0.34], [0, (h - 0.18) / 2, 0]));
  c.H(post(0, -d * 0.3, h + 0.22, 0.014));
  c.H(bar([0, h + 0.22, -d * 0.3], [0, h + 0.2, -d * 0.14], 0.012));
});

/* ── Climate & media ── */

def("fireplace-linear", (c) => {
  const { w, d, h } = c;
  c.P(cube([w, h, d], [0, 0, 0]));
  c.H(slab([w - 0.04, h * 0.7, 0.02], [0, -h * 0.1, d / 2 + 0.005], [0, 0, 0]));
  const bed = Math.max(2, Math.round(w / 0.08));
  for (let i = 0; i < bed; i++) {
    const t = (i + 0.5) / bed - 0.5;
    c.E(ball([t * w * 0.86, -h * 0.32, d * 0.3], [0.03, 0.02, 0.03], 6));
  }
  c.light({ position: [0, -h * 0.2, d * 0.6], color: "#ff7a33", intensity: 4, distance: 4 });
});

def("fireplace-mass", (c) => {
  const { w, d, h } = c;
  c.P(cube([w, h, d], [0, h / 2, 0]));
  c.H(cube([w * 0.6, h * 0.34, d * 0.3], [0, h * 0.24, d * 0.42]));
  const bed = Math.max(3, Math.round(w / 0.1));
  for (let i = 0; i < bed; i++) {
    const t = (i + 0.5) / bed - 0.5;
    c.H(ball([t * w * 0.5, h * 0.12, d * 0.45], [0.05, 0.035, 0.05], 6));
  }
  c.E(slab([w * 0.52, 0.04, d * 0.2], [0, h * 0.15, d * 0.46], [0, 0, 0]));
  c.light({ position: [0, h * 0.2, d * 0.6], color: "#ff7a33", intensity: 5, distance: 5 });
});

def("tv", (c) => {
  const { w, h } = c;
  c.H(cube([w, h, 0.02], [0, 0, 0]));
  c.E(slab([w - 0.02, h - 0.02, 0.004], [0, 0, 0.014], [0, 0, 0]));
  c.H(cube([w * 0.3, 0.02, 0.18], [0, -h / 2 - 0.01, 0.06]));
});

def("radiator", (c) => {
  const { w, d, h } = c;
  const fins = Math.max(6, Math.round(w / 0.06));
  for (let i = 0; i < fins; i++) {
    const t = (i + 0.5) / fins - 0.5;
    c.P(cube([0.03, h, d], [t * w, 0, 0]));
  }
  for (const s of [-1, 1]) c.P(cube([w, 0.03, d * 0.8], [0, s * (h / 2 - 0.015), 0]));
});

/* ── Planting ── */

def("planter", (c) => {
  const { w, d, h } = c;
  c.P(slab([w, h, d], [0, h / 2, 0], [0, 0, 0], 0.02));
  c.H(slab([w - 0.08, 0.04, d - 0.08], [0, h - 0.02, 0], [0, 0, 0], 0.02));
  const tufts = Math.max(3, Math.round(w * d * 3));
  for (let i = 0; i < tufts; i++) {
    const a = jitter(c.seed, i) * Math.PI * 2;
    const rr = jitter(c.seed, i + 11) * Math.min(w, d) * 0.3;
    const th = 0.2 + jitter(c.seed, i + 23) * 0.5;
    c.G(post(Math.cos(a) * rr, Math.sin(a) * rr, h + th, 0.012));
  }
});

def("tree", (c) => {
  const { w, d, h } = c;
  const spread = Math.min(w, d) / 2;
  c.G(post(0, 0, h * 0.52, Math.max(0.04, spread * 0.09)));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + jitter(c.seed, i);
    c.G(bar([0, h * 0.44, 0], [Math.cos(a) * spread * 0.4, h * 0.62, Math.sin(a) * spread * 0.4], spread * 0.06));
  }
  for (let i = 0; i < 10; i++) {
    const a = jitter(c.seed, i * 3) * Math.PI * 2;
    const rr = jitter(c.seed, i * 5) * spread * 0.72;
    const y = h * (0.62 + jitter(c.seed, i * 7) * 0.34);
    const r = spread * (0.3 + jitter(c.seed, i * 11) * 0.26);
    c.G(ball([Math.cos(a) * rr, y, Math.sin(a) * rr], [r, r * 0.72, r], 9));
  }
});

def("hedge", (c) => {
  const { w, d, h } = c;
  const n = Math.max(3, Math.round(w / 0.45));
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n - 0.5;
    const r = Math.min(d / 2, h / 2) * (0.9 + jitter(c.seed, i) * 0.2);
    c.G(ball([t * w, h * 0.5, 0], [w / n * 0.62, r, r], 9));
  }
});

def("vine", (c) => {
  const { w, h } = c;
  for (const s of [-1, 1]) c.G(post(s * w / 2, 0, h, 0.02));
  const rows = Math.max(4, Math.round(h / 0.28));
  for (let i = 0; i < rows; i++) {
    const y = ((i + 0.5) / rows) * h;
    const droop = 0.06 * Math.sin((i / rows) * Math.PI);
    c.G(bar([-w / 2, y - droop, 0], [w / 2, y + droop, 0], 0.014));
    for (let k = 0; k < 5; k++) {
      const t = (k + 0.5) / 5 - 0.5;
      c.G(ball([t * w, y - 0.05, jitter(c.seed, i * 5 + k) * 0.06 - 0.03], [0.06, 0.05, 0.06], 6));
    }
  }
});

/* ── Shelter ── */

function roofDeck(c: GeneratorContext, y: number, thickness: number, inset = 0) {
  const { w, d } = c;
  c.P(slab([w - inset * 2, thickness, d - inset * 2], [0, y, 0], [0, 0, 0], 0.02));
}

def("pergola", (c) => {
  const { w, d, h } = c;
  const inset = Math.min(0.22, w * 0.12, d * 0.12);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) c.P(cube([0.12, h, 0.12], [sx * (w / 2 - inset), h / 2, sz * (d / 2 - inset)]));
  c.P(cube([w - inset, 0.16, 0.1], [0, h - 0.08, -d / 2 + inset]));
  c.P(cube([w - inset, 0.16, 0.1], [0, h - 0.08, d / 2 - inset]));
  const count = Math.max(6, Math.round(d / 0.18));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count - 0.5;
    c.P(cube([0.05, 0.1, d - inset * 2 + 0.2], [t * (w - inset * 1.4), h + 0.04, 0]));
  }
});

def("pavilion", (c) => {
  const { w, d, h } = c;
  const inset = Math.min(0.25, w * 0.1);
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) c.P(cube([0.14, h - 0.3, 0.14], [sx * (w / 2 - inset), (h - 0.3) / 2, sz * (d / 2 - inset)]));
  roofDeck(c, h - 0.15, 0.3, -0.3);
  const purlins = Math.max(4, Math.round(w / 0.5));
  for (let i = 0; i < purlins; i++) {
    const t = (i + 0.5) / purlins - 0.5;
    c.H(cube([0.06, 0.08, d - 0.4], [t * (w - 0.5), h - 0.34, 0]));
  }
});

def("screen", (c) => GENERATORS.partition(c));

def("floor-deck", (c) => {
  const { w, d, h } = c;
  c.H(cube([w, h - 0.04, d], [0, (h - 0.04) / 2, 0]));
  const boards = Math.max(6, Math.round(d / 0.14));
  for (let i = 0; i < boards; i++) {
    const t = (i + 0.5) / boards - 0.5;
    c.P(cube([w - 0.06, 0.022, d / boards - 0.014], [0, h - 0.011, t * (d - 0.06)]));
  }
});

def("stair-exterior", (c) => {
  const { w, d, h } = c;
  const steps = Math.max(1, Math.round(h / 0.165));
  for (let i = 0; i < steps; i++) {
    const rise = ((i + 1) / steps) * h;
    c.H(cube([w, rise, Math.max(0.26, d / steps)], [0, rise / 2, -d / 2 + (i + 0.5) * (d / steps)]));
  }
  for (const s of [-1, 1]) {
    const railY = (y: number) => y + 0.94;
    for (let i = 0; i <= steps; i++) {
      const y = (i / steps) * h;
      const z = -d / 2 + (i + 0.5) * (d / steps);
      const x = s > 0 ? w / 2 - 0.04 : -w / 2 + 0.04;
      c.H(post(x, z, Math.max(0.05, y), 0.014));
      if (i < steps) {
        const y2 = ((i + 1) / steps) * h;
        const z2 = -d / 2 + (i + 1.5) * (d / steps);
        c.H(bar([x, railY(y), z], [x, railY(y2), z2], 0.018));
      }
    }
  }
});

/* ── Portal & vehicle ── */

def("entrance-door", (c) => {
  const { w, d, h } = c;
  c.P(slab([w - 0.06, h - 0.04, Math.min(0.06, d)], [0, (h - 0.04) / 2, 0], [0, 0, 0], 0.008));
  for (const t of [0.35, 0.62])
    c.P(slab([w * 0.66, h * t * 0.4, 0.012], [0, h * t, Math.min(0.06, d) / 2 + 0.006], [0, 0, 0]));
  c.H(ball([w * 0.32, h * 0.48, Math.min(0.06, d) / 2 + 0.03], [0.028, 0.028, 0.028], 10));
});

def("vehicle-lift", (c) => {
  const { w, d, h } = c;
  c.H(slab([w, 0.1, d], [0, 0.05, 0], [0, 0, 0]));
  for (const sx of [-1, 1])
    for (const sz of [-1, 1]) c.H(cube([0.12, h, 0.12], [sx * (w / 2 - 0.06), h / 2, sz * (d / 2 - 0.06)]));
  c.P(slab([w - 0.3, 0.08, d - 0.3], [0, h * 0.2, 0], [0, 0, 0]));
  c.H(bar([-w / 2 + 0.06, h * 0.2 + 0.06, -d / 2 + 0.06], [w / 2 - 0.06, h * 0.2 + 0.06, -d / 2 + 0.06], 0.02));
});

def("column", (c) => {
  const r = c.w / 2;
  c.P(post(0, 0, c.h, r));
  c.H(post(0, 0, 0.12, r * 1.35));
  c.H(slab([r * 2.5, 0.1, r * 2.5], [0, c.h - 0.05, 0], [0, 0, 0], 0.02));
});

def("arch", (c) => {
  const { w, d, h } = c;
  const r = w / 2;
  c.H(slab([w + 0.36, 0.22, d], [0, h + 0.11, 0], [0, 0, 0], 0.03));
  for (const sx of [-1, 1]) c.H(slab([0.24, h, d], [sx * (r + 0.12), h / 2, 0], [0, 0, 0], 0.03));
  const segments = 9;
  for (let i = 0; i < segments; i++) {
    const mid = ((i + 0.5) / segments) * Math.PI;
    c.H(
      slab([(Math.PI * r) / segments + 0.02, 0.24, d], [Math.cos(mid) * r, h + Math.sin(mid) * r, 0], [0, 0, mid], 0.03)
    );
  }
});

def("railing", (c) => {
  const { w, h } = c;
  const n = Math.max(2, Math.floor(w / 0.11));
  const step = w / n;
  for (let i = 0; i <= n; i++) {
    const x = -w / 2 + i * step;
    c.H(bar([x, 0.03, 0], [x, h - 0.06, 0], 0.012));
  }
  c.H(bar([-w / 2, h - 0.03, 0], [w / 2, h - 0.03, 0], 0.024));
  c.H(bar([-w / 2, 0.09, 0], [w / 2, 0.09, 0], 0.016));
});


/* ── Catalogue: what the browser shows and the defaults a new object arrives with ── */

export type CatalogEntry = {
  id: string;
  group: string;
  label: string;
  /** Unit the quantity is quoted in — "seats", "bay", "run"… */
  unit: string;
  /** Default footprint across local X and Z, in metres. */
  size: [number, number];
  /** Default height, or hanging drop for pendants. */
  height: number;
  primary: string;
  accent: string;
  interior: boolean;
  exterior: boolean;
};

function E(
  id: string,
  group: string,
  label: string,
  unit: string,
  w: number,
  d: number,
  height: number,
  primary: string,
  accent: string,
  scope: "in" | "out" | "both" = "in"
): CatalogEntry {
  return { id, group, label, unit, size: [w, d], height, primary, accent, interior: scope !== "out", exterior: scope !== "in" };
}

const BRASS = "metal.brass";
const BLACK = "metal.anodised";
const WALNUT = "wood.walnut";
const OAK = "wood.oak.wide";
const TEAK = "wood.teak.slat";
const IPE = "wood.ipe";
const BOUCLE = "sofa.boucle.stone";
const LINEN = "fabric.linen.ovat";
const CONCRETE = "concrete.grey";
const STONE = "stone.limestone";
const CABINET = "cabinet.matt.graphite";
const HONED = "stone.counter.honed";
const CERAMIC = "ceramic.white";

export const CATALOG: CatalogEntry[] = [
  E("sofa", "Seating", "Sofa", "seats", 2.3, 0.95, 0.78, BOUCLE, BLACK),
  E("loveseat", "Seating", "Loveseat", "seats", 1.65, 0.9, 0.78, BOUCLE, BLACK),
  E("sectional", "Seating", "Sectional", "seats", 3.0, 2.0, 0.76, LINEN, BLACK),
  E("armchair", "Seating", "Lounge chair", "chairs", 0.9, 0.9, 0.78, "leather.cognac", WALNUT),
  E("dining-chair", "Seating", "Dining chair", "chairs", 0.5, 0.55, 0.86, WALNUT, BLACK),
  E("office-chair", "Seating", "Task chair", "chairs", 0.66, 0.68, 1.08, "fabric.canvas.natural", BLACK),
  E("stool", "Seating", "Counter stool", "chairs", 0.4, 0.4, 0.72, OAK, BLACK),
  E("bench", "Seating", "Bench", "seat", 1.8, 0.42, 0.45, IPE, BLACK, "both"),
  E("daybed", "Seating", "Daybed", "bed", 2.0, 0.9, 0.42, "fabric.jute", TEAK, "out"),
  E("pouf", "Seating", "Pouf", "seat", 0.6, 0.6, 0.4, "wool.pile.silver", LINEN),
  E("shelf-seating", "Seating", "Shelf steps", "unit", 1.8, 0.6, 1.0, OAK, "plaster.white"),

  E("dining-table", "Surfaces", "Dining table", "seats", 2.4, 1.0, 0.75, WALNUT, BLACK),
  E("coffee-table", "Surfaces", "Coffee table", "table", 1.2, 0.7, 0.34, WALNUT, BRASS),
  E("console", "Surfaces", "Console", "table", 1.4, 0.34, 0.82, WALNUT, BRASS),
  E("desk", "Surfaces", "Desk", "desk", 1.6, 0.72, 0.74, OAK, BLACK),
  E("kitchen-island", "Surfaces", "Island", "island", 3.0, 1.2, 0.92, CABINET, HONED),
  E("counter", "Surfaces", "Counter", "run", 2.4, 0.62, 0.92, CABINET, HONED),
  E("nightstand", "Surfaces", "Nightstand", "unit", 0.5, 0.4, 0.52, WALNUT, BRASS),
  E("office", "Surfaces", "Writing desk", "desk", 1.4, 0.68, 0.74, OAK, BLACK),
  E("bar-table", "Surfaces", "Bistro table", "seats", 0.8, 0.8, 1.05, HONED, BLACK),
  E("step", "Surfaces", "Riser", "step", 1.2, 0.9, 0.17, "concrete.poured", OAK),
  E("plinth", "Surfaces", "Plinth", "plinth", 0.8, 0.8, 0.4, CONCRETE, STONE),
  E("partition", "Surfaces", "Slatted screen", "screen", 1.6, 0.1, 2.4, OAK, BLACK),

  E("bed", "Sleeping", "Bed", "bed", 1.8, 2.05, 1.0, OAK, "fabric.linen.sage"),
  E("crib", "Sleeping", "Crib", "bed", 0.7, 1.4, 0.9, OAK, BLACK),

  E("wardrobe", "Storage", "Wardrobe", "unit", 2.2, 0.65, 2.4, "cabinet.plaster", BLACK),
  E("credenza", "Storage", "Credenza", "unit", 1.8, 0.45, 0.8, WALNUT, BRASS),
  E("sideboard", "Storage", "Sideboard", "unit", 2.0, 0.45, 0.85, WALNUT, BRASS),
  E("shelving", "Storage", "Open shelving", "unit", 1.8, 0.34, 2.1, OAK, BLACK),
  E("bookshelf", "Storage", "Bookcase", "unit", 1.2, 0.32, 2.2, OAK, BLACK),
  E("media-unit", "Storage", "Media unit", "unit", 1.8, 0.42, 0.5, "cabinet.plaster", BLACK),
  E("cabinet-bathroom", "Storage", "Vanity cabinet", "unit", 1.2, 0.5, 0.85, TEAK, CERAMIC),
  E("storage", "Storage", "Storage wall", "unit", 2.4, 0.4, 2.4, "cabinet.plaster", BLACK),
  E("closet-system", "Storage", "Dressing system", "unit", 2.4, 0.6, 2.4, WALNUT, BLACK),
  E("kindling-storage", "Storage", "Log store", "unit", 1.2, 0.4, 1.0, "metal.steel", "bark.textured", "out"),

  E("pendant", "Lighting", "Pendant", "pendant", 0.34, 0.34, 1.6, "shade.linen", BRASS),
  E("floor-lamp", "Lighting", "Floor lamp", "lamp", 0.44, 0.44, 1.55, "shade.linen", BRASS),
  E("table-lamp", "Lighting", "Table lamp", "lamp", 0.3, 0.3, 0.52, "shade.linen", BRASS),
  E("wall-sconce", "Lighting", "Sconce", "sconce", 0.16, 0.12, 0.24, BRASS, "glass.fluted"),
  E("led-strip", "Lighting", "Linear light", "run", 1.2, 0.05, 0.02, BLACK, "bulb.warm"),
  E("uplight", "Lighting", "Uplight", "fitting", 0.16, 0.16, 0.06, BLACK, "bulb.warm", "out"),
  E("fire-pit", "Lighting", "Fire pit", "pit", 1.2, 1.2, 0.4, "stone.basalt", "metal.steel", "out"),
  E("chandelier", "Lighting", "Chandelier", "fixture", 0.9, 0.9, 1.2, BRASS, "glass.clear"),

  E("range-unit", "Kitchen", "Range", "unit", 0.96, 0.68, 0.92, "metal.steel", BLACK),
  E("range-hood", "Kitchen", "Canopy hood", "unit", 1.1, 0.6, 1.1, "metal.steel", BLACK),
  E("sink-unit", "Kitchen", "Sink run", "run", 1.8, 0.64, 0.92, CABINET, HONED),

  E("bath-tub", "Bath", "Tub", "tub", 1.7, 0.78, 0.58, "stone.basalt", BRASS),
  E("shower-wet", "Bath", "Wet area", "stall", 1.2, 1.2, 2.2, STONE, BRASS),
  E("shower-enclosure", "Bath", "Shower", "stall", 1.0, 1.4, 2.2, "glass.clear", BRASS),
  E("vanity-double", "Bath", "Double vanity", "unit", 1.6, 0.52, 0.9, TEAK, HONED),
  E("toilet", "Bath", "Water closet", "wc", 0.38, 0.68, 0.8, CERAMIC, BRASS),
  E("basin-pedestal", "Bath", "Basin", "basin", 0.5, 0.44, 0.86, CERAMIC, BRASS),

  E("fireplace-linear", "Climate", "Linear fire", "fire", 1.4, 0.25, 0.6, "plaster.warm", BLACK),
  E("fireplace-mass", "Climate", "Mass fireplace", "fire", 1.4, 1.0, 1.9, CONCRETE, "bark.textured"),
  E("tv", "Media", "Television", "screen", 1.3, 0.08, 0.75, BLACK, "glass.smoked"),
  E("radiator", "Climate", "Radiator", "unit", 1.2, 0.12, 0.6, "plaster.white", BLACK),

  E("planter", "Planting", "Planter", "unit", 1.2, 0.5, 0.55, CONCRETE, "foliage.olive", "both"),
  E("tree", "Planting", "Tree", "tree", 4.2, 4.2, 5.5, "bark.textured", "foliage.olive", "out"),
  E("hedge", "Planting", "Hedge", "run", 3.0, 0.7, 1.4, "foliage.hedge", "foliage.olive", "out"),
  E("vine", "Planting", "Climber", "screen", 2.0, 0.25, 2.6, "foliage.olive", "bark.textured", "out"),

  E("pergola", "Shelter", "Pergola", "bay", 4.5, 3.2, 2.6, OAK, BLACK, "out"),
  E("pavilion", "Shelter", "Pavilion", "bay", 5.0, 3.6, 3.1, STONE, BLACK, "out"),
  E("screen", "Shelter", "Privacy screen", "screen", 2.4, 0.12, 1.9, IPE, BLACK, "out"),
  E("floor-deck", "Shelter", "Deck", "deck", 5.0, 3.5, 0.14, IPE, BLACK, "out"),
  E("stair-exterior", "Shelter", "Outer stair", "flight", 1.2, 1.6, 0.9, CONCRETE, BLACK, "out"),

  E("entrance-door", "Portal", "Front door", "door", 1.1, 0.09, 2.4, WALNUT, BRASS),
  E("vehicle-lift", "Vehicle", "Car lift", "bay", 2.6, 5.0, 2.2, "concrete.poured", BLACK),
];

export const CATALOG_BY_ID = new Map(CATALOG.map((e) => [e.id, e]));

export const CATALOG_GROUPS = CATALOG.reduce<string[]>((groups, entry) => {
  if (!groups.includes(entry.group)) groups.push(entry.group);
  return groups;
}, []);

export type ResolvedDimensions = { w: number; d: number; h: number };

/** Instance overrides win; otherwise the catalogue default applies. */
export function dimensionsFor(spec: SceneObject): ResolvedDimensions {
  const entry = CATALOG_BY_ID.get(spec.def);
  // An authored size always wins over the catalogue default.
  const [w, h, d] = spec.size ?? [entry?.size[0] ?? 1, entry?.height ?? 0.8, entry?.size[1] ?? 1];
  return {
    w: Math.max(0.05, w),
    d: Math.max(0.05, d),
    h: Math.max(0.02, h),
  };
}

/**
 * Run a generator. Unknown kinds degrade to a labelled crate rather than
 * throwing, so a stale document still renders while the browser is updated.
 */
export function generateObject(spec: SceneObject): Generated {
  const { w, d, h } = dimensionsFor(spec);
  const primary: Geo[] = [];
  const hard: Geo[] = [];
  const glow: Geo[] = [];
  const foliage: Geo[] = [];
  const lights: GeneratedLight[] = [];
  const seed = [...spec.id].reduce((acc, ch) => acc + ch.charCodeAt(0), 0) % 1000;

  const context: GeneratorContext = {
    spec,
    w,
    d,
    h,
    seed,
    P: (g) => void primary.push(g),
    H: (g) => void hard.push(g),
    E: (g) => void glow.push(g),
    G: (g) => void foliage.push(g),
    light: (l) => void lights.push(l),
  };

  const generator = GENERATORS[spec.def];
  if (generator) generator(context);
  else {
    context.P(cube([w, h, d], [0, h / 2, 0]));
    context.H(cube([w * 1.02, 0.02, d * 1.02], [0, h + 0.01, 0]));
  }

  // The renderer re-places the merged buffer, so geometry stays in local space.
  return { primary, hard, glow, foliage, lights, origin: spec.position };
}
