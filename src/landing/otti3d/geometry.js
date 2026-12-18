// Otti in three dimensions, for the landing page's close: the mark's full cut built in place from the mark's own
// numbers, as the launch films build it. A head, an arm along each of the mark's eight arcs and a commit ring at the
// end of each; the eyes are drawn on the head by the renderer (worker.js), from the numbers here. The poster
// (src/landing/assets/otti-close.webp) is rendered from the same numbers: change both together.
//
// Model space is the mark's 128 grid over 64, centred on (64, 64): x to the right, y up, the front facing +z, so Otti
// is about two units wide. Nothing here touches the DOM.

/** The mark's grid: its head, on (64, 37). */
const HEAD_AT = [64, 37];
const HEAD_RADIUS = 29;
/** An eye: an upright slot with round ends, this far to each side of the head's centre. */
const EYE = { aside: 10.4, width: 7, height: 13.6 };
/** Each arm: its arc's radius and sweep flag, where the arc ends, and the centre of its commit ring (the mark's path). */
const ARMS = [
  [268.31, 1, 54.72, 106.95, 52.95, 113.2],
  [90.77, 1, 36.97, 101.62, 32.18, 106.02],
  [54.6, 1, 22.91, 89.9, 16.53, 91.13],
  [37.25, 1, 16.81, 72.89, 10.72, 70.62],
  [268.31, 0, 73.28, 106.95, 75.05, 113.2],
  [90.77, 0, 91.03, 101.62, 95.82, 106.02],
  [54.6, 0, 105.09, 89.9, 111.47, 91.13],
  [37.25, 0, 111.19, 72.89, 117.28, 70.62],
];
/** Each arm's place in the fan, counted from the left: the sway travels across the fan in this order. */
const RANK = [3, 2, 1, 0, 4, 5, 6, 7];
/** Half the mark's stroke: an arm's radius, and the radius of a ring's tube around its circle. */
const ARM_RADIUS = 2.5;
const RING = { radius: 6, tube: 2.5 };
/** The grid row of the ground under Otti, ten below its lowest ring: the films' floor. */
const FLOOR = 131.7;

/** How finely each part is cut. */
const ARC_POINTS = 39;
const ARM_SIDES = 8;
const RING_CUTS = [24, 8];
const HEAD_CUTS = [48, 24];

const UNIT = 64;
/** A vertex: its position (3 floats), its normal (3) and its sway (4). */
export const VERTEX_FLOATS = 10;
/** The head's centre and radius. */
export const HEAD = { x: 0, y: (64 - HEAD_AT[1]) / UNIT, radius: HEAD_RADIUS / UNIT };
/** The eyes, seen from the front, in head radii: how far each is to the side, and half its width and height. */
export const EYES = { aside: EYE.aside / HEAD_RADIUS, halfWidth: EYE.width / 2 / HEAD_RADIUS, halfHeight: EYE.height / 2 / HEAD_RADIUS };
/** The height of the ground the shadow lies on. */
export const FLOOR_Y = (64 - FLOOR) / UNIT;

/** Points along an SVG arc (large-arc 0) from one grid point to another: SVG 1.1, F.6.5. */
function arcPoints(x1, y1, x2, y2, radius, sweep, count) {
  const xp = (x1 - x2) / 2;
  const yp = (y1 - y2) / 2;
  const squared = xp * xp + yp * yp;
  const factor = Math.sqrt(Math.max(0, (radius * radius - squared) / squared)) * (sweep ? 1 : -1);
  const cxp = factor * yp;
  const cyp = -factor * xp;
  const start = Math.atan2(yp - cyp, xp - cxp);
  let turn = Math.atan2(-yp - cyp, -xp - cxp) - start;
  if (!sweep && turn > 0) turn -= 2 * Math.PI;
  if (sweep && turn < 0) turn += 2 * Math.PI;
  return Array.from({ length: count }, (_, index) => {
    const angle = start + (turn * index) / (count - 1);
    return [cxp + (x1 + x2) / 2 + radius * Math.cos(angle), cyp + (y1 + y2) / 2 + radius * Math.sin(angle)];
  });
}

/**
 * Otti's mesh: `vertices` (VERTEX_FLOATS each), `indices` and the `parts` to draw, each a range of the indices:
 * `shadow`, `head`, `arms` and `rings`.
 *
 * A vertex's sway is [s, rank, nx, ny]: how far along its arm it is (0 at the head's centre, 1 at the ring), the
 * arm's place in the fan from the left, and the arm's in-plane normal there; the head has s = 0 and stays still. The
 * shadow is a unit square on the ground whose normals are its own corners (-1..1), for the renderer's falloff.
 */
export function buildOtti() {
  const vertices = [];
  const indices = [];
  const parts = {};
  const still = [0, 0, 0, 0];
  const vertex = (x, y, z, nx, ny, nz, sway = still) => vertices.push(x, y, z, nx, ny, nz, ...sway) / VERTEX_FLOATS - 1;
  const part = (name, build) => {
    const first = indices.length;
    build();
    parts[name] = { first, count: indices.length - first };
  };
  /** A grid point in model space. */
  const at = (x, y) => [(x - 64) / UNIT, (64 - y) / UNIT];

  part("shadow", () => {
    const corners = [-1, 1].flatMap((z) => [-1, 1].map((x) => vertex(x, FLOOR_Y, z, x, 0, z)));
    indices.push(corners[0], corners[2], corners[1], corners[1], corners[2], corners[3]);
  });

  part("head", () => {
    const [around, down] = HEAD_CUTS;
    const first = vertices.length / VERTEX_FLOATS;
    for (let row = 0; row <= down; row++) {
      const polar = (Math.PI * row) / down;
      for (let column = 0; column <= around; column++) {
        const turn = (2 * Math.PI * column) / around;
        const nx = Math.sin(polar) * Math.cos(turn);
        const ny = Math.cos(polar);
        const nz = Math.sin(polar) * Math.sin(turn);
        vertex(HEAD.x + nx * HEAD.radius, HEAD.y + ny * HEAD.radius, nz * HEAD.radius, nx, ny, nz);
      }
    }
    for (let row = 0; row < down; row++)
      for (let column = 0; column < around; column++) {
        const a = first + row * (around + 1) + column;
        const b = a + around + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
  });

  // Each arm's centre line with its in-plane normals, in model space, and where its ring sits.
  const arms = ARMS.map(([radius, sweep, endX, endY, ringX, ringY], arm) => {
    const points = arcPoints(HEAD_AT[0], HEAD_AT[1], endX, endY, radius, sweep, ARC_POINTS);
    const line = points.map(([x, y], index) => {
      const before = points[Math.max(index - 1, 0)];
      const after = points[Math.min(index + 1, ARC_POINTS - 1)];
      const length = Math.hypot(after[0] - before[0], after[1] - before[1]) || 1;
      // The grid's normal (-ty, tx), with y turned up.
      return { at: at(x, y), normal: [-(after[1] - before[1]) / length, -(after[0] - before[0]) / length] };
    });
    return { line, rank: RANK[arm], ring: at(ringX, ringY) };
  });

  part("arms", () => {
    for (const { line, rank } of arms) {
      const first = vertices.length / VERTEX_FLOATS;
      line.forEach(({ at: [x, y], normal: [nx, ny] }, index) => {
        const sway = [index / (ARC_POINTS - 1), rank, nx, ny];
        for (let side = 0; side < ARM_SIDES; side++) {
          const angle = (2 * Math.PI * side) / ARM_SIDES;
          const across = Math.cos(angle);
          const out = Math.sin(angle);
          const reach = ARM_RADIUS / UNIT;
          vertex(x + nx * across * reach, y + ny * across * reach, out * reach, nx * across, ny * across, out, sway);
        }
      });
      for (let index = 0; index < ARC_POINTS - 1; index++)
        for (let side = 0; side < ARM_SIDES; side++) {
          const a = first + index * ARM_SIDES + side;
          const b = first + index * ARM_SIDES + ((side + 1) % ARM_SIDES);
          indices.push(a, a + ARM_SIDES, b, b, a + ARM_SIDES, b + ARM_SIDES);
        }
    }
  });

  part("rings", () => {
    const [around, across] = RING_CUTS;
    for (const { line, rank, ring } of arms) {
      // A ring moves as its arm's tip does.
      const sway = [1, rank, ...line[ARC_POINTS - 1].normal];
      const first = vertices.length / VERTEX_FLOATS;
      for (let step = 0; step < around; step++) {
        const turn = (2 * Math.PI * step) / around;
        for (let cut = 0; cut < across; cut++) {
          const angle = (2 * Math.PI * cut) / across;
          const reach = (RING.radius + RING.tube * Math.cos(angle)) / UNIT;
          vertex(
            ring[0] + reach * Math.cos(turn),
            ring[1] + reach * Math.sin(turn),
            (RING.tube * Math.sin(angle)) / UNIT,
            Math.cos(angle) * Math.cos(turn),
            Math.cos(angle) * Math.sin(turn),
            Math.sin(angle),
            sway,
          );
        }
      }
      for (let step = 0; step < around; step++)
        for (let cut = 0; cut < across; cut++) {
          const a = first + step * across + cut;
          const b = first + ((step + 1) % around) * across + cut;
          const c = first + step * across + ((cut + 1) % across);
          const d = first + ((step + 1) % around) * across + ((cut + 1) % across);
          indices.push(a, b, c, b, d, c);
        }
    }
  });

  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices), parts };
}
