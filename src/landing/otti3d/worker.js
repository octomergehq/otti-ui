// The close's live Otti, drawn here: a dedicated worker with the page's canvas as an OffscreenCanvas, so that neither
// the WebGL context's creation, nor the shaders' compilation, nor any frame runs on the page's main thread.
// mount.js is the page's half.
//
// Messages in: { canvas, size } once, then { size }, { gaze }, { hop }, { input } and { run }.
// Messages out: { state }, when it changes: "ready" (the first frame is out, and it is the poster's), "running",
// "paused", "asleep", "stopped" (too slow here: it stays on its frame), "failed" (no WebGL2 worth having) and "lost"
// (the context went away). The page shows the poster again on the last two.
import { EYES, FLOOR_Y, HEAD, VERTEX_FLOATS, buildOtti } from "./geometry.js";

/** The films' sway (the lockup's): one slow wave across the fan from the leftmost arm to the
 * rightmost, growing towards each tip. A 4 s period, and the poster is its first frame. */
const SWAY = { period: 4, reach: 6 / 64, depth: 4 / 64, along: 2.1, across: 0.45, growth: 1.6 };
/** The whole of Otti rises and sinks a little with the sway. */
const BOB = 0.018;
/** How far Otti turns towards the pointer, in radians: its body, and its eyes beyond that. */
const TURN = { yaw: 0.42, pitch: 0.2, eyesYaw: 0.2, eyesPitch: 0.2 };
/** The hop, in seconds from its start: up in a quarter of a second, then a slower sinking back. The arms trail the
 * body, their tips this many seconds behind, and flare on the way down (radians at the outermost tips); the sway
 * swells, and the eyes narrow. */
const HOP = { height: 0.14, peak: 0.26, landed: 0.86, trail: 0.1, flare: 0.17, swell: 0.6, squint: 0.35, over: 1.1 };
/** The camera: the films' 85 mm, 405 grid units away and 6 degrees above the horizon, aimed at the grid's (64, 66).
 * The poster is rendered from the same place. */
const CAMERA = { field: 2 * Math.atan(18 / 85), distance: 405 / 64, pitch: (6 * Math.PI) / 180, aim: (64 - 66) / 64 };
/** The contact shadow, fitted to the poster's: an ellipse on the ground, a little towards the camera, this wide and
 * deep (its radii) and this dark at its middle; and how it shrinks and fades as Otti rises. */
const SHADOW = { width: 1.15, depth: 0.77, forward: 0.076, strength: 0.17, shrink: 1.6, fade: 3 };
/** Among the arms: how much light reaches them (the arms and rings shade each other a little, and the head shades
 * the arms' roots), and how much of it has bounced off another arm, which deepens their colour; and the same for the
 * head's underside, over the arms. */
const FAN = { shade: 0.92, headShade: 0.45, bounce: 0.05, headBounce: 0.1, underShade: 0.25, underBounce: 0.2 };
/** The shade inside an eye's upper edge. */
const EYE_INSET = 0.2;
/** The eyes' white, as linear light (the films' head material). */
const EYE_WHITE = [0.93, 0.95, 0.96];
/** Without input for this long, Otti finishes its sway and rests, and nothing is drawn until the next input. */
const SLEEP_AFTER = 20_000;
/** Frames that take longer than this, this many in a row, halve the frame rate; again, and Otti stops. */
const SLOW_FRAME = 12;
const SLOW_FRAMES = 30;
/** WebGL renderers that draw on the processor: SwiftShader (Chrome), llvmpipe and softpipe (Mesa), WARP (Windows). */
const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render/i;

const TAU = 2 * Math.PI;
/** A hex colour as linear light. */
const linear = (hex) => [hex >> 16, (hex >> 8) & 255, hex & 255].map((c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
/** The mark's colours as satin: cyan for the head and the commits, violet for the branches. `glow` is the colour as
 * its own light, which keeps the brand's hue in the shade (the films' emission). */
const LOOKS = {
  head: { part: 1, color: linear(0x06b6d4), glow: 0.16 },
  arms: { part: 2, color: linear(0x8b5cf6), glow: 0.2 },
  rings: { part: 2, color: linear(0x06b6d4), glow: 0.16 },
};
const glsl = (value) => value.toFixed(5);
const vec3 = (values) => `vec3(${values.map(glsl).join(", ")})`;
/** The films' studio, with its numbers fitted to the poster's head, which Cycles renders from the same
 * scene: the sky, as ambient light and as a sheen towards the silhouette, and the key, fill, top and rim lamps: where
 * each stands, its tint, how much light it gives, and its highlight's strength and width (the lamps are large, so
 * their highlights are broad). */
const SKY = { tint: [0.82, 0.86, 0.92], light: 0.435, sheen: 0.137, sheenPower: 3.43, haze: 0.011 };
const LAMPS = [
  { from: [-0.9, 1.5, 1.2], tint: [1, 1, 1], light: 0.181, shine: 0.12, width: 0.18 },
  { from: [1.3, 0.7, 1], tint: [0.93, 0.96, 1], light: 0.078, shine: 0.048, width: 0.21 },
  { from: [0, 1.8, -0.1], tint: [1, 1, 1], light: 0.106, shine: 0.39, width: 0.77 },
  { from: [0.35, 1.2, -1.15], tint: [0.92, 0.97, 1], light: 0.072, shine: 3.47, width: 0.63 },
];

const VERTEX_SHADER = `#version 300 es
layout(location = 0) in vec3 aPosition;
layout(location = 1) in vec3 aNormal;
layout(location = 2) in vec4 aSway;
uniform mat4 uCamera, uBody;
uniform mat3 uEyes;
uniform float uPhase, uSway, uFlare, uTrail;
out vec3 vNormal, vWorld, vFace, vHead;
void main() {
  vec3 p = aPosition;
  vec3 head = vec3(${glsl(HEAD.x)}, ${glsl(HEAD.y)}, 0.0);
  float s = aSway.x;
  if (s > 0.0) {
    float rank = aSway.y;
    float arm = rank < 3.5 ? 3.0 - rank : rank;
    float grow = pow(s, ${glsl(SWAY.growth)});
    float phase = uPhase - ${glsl(SWAY.along)} * s + ${glsl(SWAY.across)} * rank;
    p.xy += aSway.zw * (uSway * ${glsl(SWAY.reach)} * grow * sin(phase));
    p.z -= uSway * ${glsl(SWAY.depth)} * grow * cos(0.83 * phase + arm);
    p.y -= uTrail * s;
    float turn = uFlare * (rank - 3.5) / 3.5 * s;
    vec2 d = p.xy - head.xy;
    p.xy = head.xy + cos(turn) * d + sin(turn) * vec2(-d.y, d.x);
  }
  vec4 world = uBody * vec4(p, 1.0);
  vWorld = world.xyz;
  vNormal = mat3(uBody) * aNormal;
  vFace = uEyes * aNormal;
  vHead = mat3(uBody) * (head - p);
  gl_Position = uCamera * world;
}`;

// Satin under the studio's light (SKY, LAMPS), with the colour's own glow. Among the arms (FAN) there is less light,
// least where the head shades their roots (`near`), and what there is has been coloured by them; the head's
// underside (`under`) is in their shade and in the light they throw back. The eyes are the mark's slots, inlaid in
// white on the head's front (uPart 1): a hair below the surface, so their upper edge is in shade. The shadow (uPart 0)
// is the page's dark ground as a tint that fades from under Otti outwards: slate on the light ground, and gone on the
// dark one. No comments inside the sources: they would travel with the page.
const FRAGMENT_SHADER = `#version 300 es
precision highp float;
in vec3 vNormal, vWorld, vFace, vHead;
uniform vec3 uEye, uColor;
uniform float uGlow, uOpen, uFade;
uniform int uPart;
out vec4 color;
const vec3 sky = ${vec3(SKY.tint)};
vec3 lamp(vec3 N, vec3 V, vec3 base, vec3 L, vec3 tint, float light, float shine, float width) {
  vec3 H = normalize(L + V);
  float d = max(dot(N, H), 0.0);
  float k = d * d * (width * width - 1.0) + 1.0;
  float fresnel = 0.04 + 0.96 * pow(1.0 - max(dot(H, V), 0.0), 5.0);
  return tint * max(dot(N, L), 0.0) * (base * light + fresnel * shine * width * width / (3.14159 * k * k));
}
void main() {
  if (uPart == 0) {
    float a = uFade * ${glsl(SHADOW.strength)} * (1.0 - smoothstep(0.0, 1.0, length(vFace.xz)));
    color = vec4(vec3(3.0, 7.0, 18.0) / 255.0 * a, a);
    return;
  }
  vec3 N = normalize(vNormal);
  vec3 V = normalize(uEye - vWorld);
  vec3 base = uColor;
  vec3 glow = vec3(uGlow);
  float shade = 1.0;
  if (uPart == 1) {
    vec3 f = normalize(vFace);
    float tall = max(uOpen * ${glsl(EYES.halfHeight)}, ${glsl(0.6 / 29)});
    float corner = min(tall, ${glsl(EYES.halfWidth)});
    vec2 q = abs(vec2(abs(f.x) - ${glsl(EYES.aside)}, f.y)) - vec2(${glsl(EYES.halfWidth)} - corner, tall - corner);
    vec2 beyond = max(q, 0.0);
    float edge = length(beyond) + min(max(q.x, q.y), 0.0) - corner;
    float soft = max(fwidth(edge), 0.006);
    float eye = (1.0 - smoothstep(-soft, soft, edge)) * step(0.0, f.z);
    base = mix(base, ${vec3(EYE_WHITE)}, eye);
    glow *= 1.0 - eye;
    shade -= ${glsl(EYE_INSET)} * sign(f.y) * beyond.y / max(length(beyond), 0.001) * (1.0 - smoothstep(0.0, 0.04, abs(edge))) * step(0.0, f.z);
    float under = smoothstep(0.5, 1.0, -N.y);
    shade -= ${glsl(FAN.underShade)} * under;
    glow += ${vec3(LOOKS.arms.color)} * ${glsl(FAN.underBounce)} * under;
  } else {
    float near = ${glsl(HEAD.radius * HEAD.radius)} / dot(vHead, vHead);
    near = min(near * near, 1.0);
    shade -= ${glsl(1 - FAN.shade)} + ${glsl(FAN.headShade)} * near;
    glow += base * (${glsl(FAN.bounce)} + ${glsl(FAN.headBounce)} * near);
  }
  vec3 lit = base * sky * ${glsl(SKY.light)} + sky * (${glsl(SKY.haze)} + ${glsl(SKY.sheen)} * pow(1.0 - max(dot(N, V), 0.0), ${glsl(SKY.sheenPower)}));
  ${LAMPS.map((lamp) => `lit += lamp(N, V, base, normalize(${vec3(lamp.from)}), ${vec3(lamp.tint)}, ${glsl(lamp.light)}, ${glsl(lamp.shine)}, ${glsl(lamp.width)});`).join("\n  ")}
  lit = clamp(lit * shade + base * glow, 0.0, 1.0);
  color = vec4(mix(lit * 12.92, 1.055 * pow(lit, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, lit)), 1.0);
}`;

/** 4 x 4 matrices, column-major. */
const multiply = (a, b) => {
  const out = new Float32Array(16);
  for (let column = 0; column < 4; column++)
    for (let row = 0; row < 4; row++)
      out[column * 4 + row] = a[row] * b[column * 4] + a[4 + row] * b[column * 4 + 1] + a[8 + row] * b[column * 4 + 2] + a[12 + row] * b[column * 4 + 3];
  return out;
};
function perspective(field, aspect, near, far) {
  const f = 1 / Math.tan(field / 2);
  const range = 1 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * range, -1, 0, 0, 2 * far * near * range, 0]);
}

const smooth = (x) => x * x * (3 - 2 * x);
/** 0 before `from`, 1 after `to`, eased between. */
const ramp = (value, from, to) => smooth(Math.min(1, Math.max(0, (value - from) / (to - from))));
/** 0 at `from`, 1 at `peak`, 0 again at `to`. */
const bump = (value, from, peak, to) => ramp(value, from, peak) * (1 - ramp(value, peak, to));
const clamp = (value) => Math.min(1, Math.max(-1, value));

/** How many frames this worker has drawn: for measuring from outside (a worker's context in DevTools or Playwright). */
self.framesDrawn = 0;

let canvas = null;
let gl = null;
let uniform = {};
let parts = {};
/** The camera's place, and its matrix for the canvas's shape. */
const eye = [0, CAMERA.aim + CAMERA.distance * Math.sin(CAMERA.pitch), CAMERA.distance * Math.cos(CAMERA.pitch)];
const body = new Float32Array(16);
const ground = new Float32Array([SHADOW.width, 0, 0, 0, 0, 1, 0, 0, 0, 0, SHADOW.depth, 0, 0, 0, SHADOW.forward, 1]);
const eyes = new Float32Array(9);
const still = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);

/** The page wants frames: the slot is on screen, the tab is visible and motion is welcome. */
let wanted = false;
/** What was last reported to the page. */
let state = "";
/** The pending animation frame, or 0. */
let pending = 0;
/** Seconds of animation. It stands still while nothing is drawn, so Otti resumes where it was. */
let clock = 0;
/** When the last frame was drawn (0: none since drawing resumed), and the shortest time between two frames. */
let drawnAt = 0;
let interval = 1000 / 60;
let slowFrames = 0;
/** Where the pointer is (-1..1 across and down, 0 ahead), and where the body and the eyes have turned so far. */
const AHEAD = { x: 0, y: 0 };
const pointer = { x: 0, y: 0 };
const turned = { x: 0, y: 0 };
const looking = { x: 0, y: 0 };
/** When (on the clock) the hop began and the next blink begins. */
let hopAt = -Infinity;
let blinkAt = 2.2;
/** When the reader last did anything, and the clock time at which Otti will rest (null: awake). */
let inputAt = 0;
let restAt = null;

function report(next) {
  if (next === state) return;
  state = next;
  postMessage({ state });
}

function draw() {
  const phase = ((clock / SWAY.period) % 100) * TAU;
  const hop = clock - hopAt;
  const hopped = HOP.height * bump(hop, 0, HOP.peak, HOP.landed);
  const lift = BOB * Math.sin(phase) + hopped;
  const blink = clock - blinkAt;
  const open = 1 - ramp(blink, 0, 0.09) * (1 - ramp(blink, 0.13, 0.27)) - HOP.squint * bump(hop, 0.02, 0.2, 0.7);

  // The body: turned towards the pointer about its middle, then lifted.
  const yaw = turned.x * TURN.yaw;
  const pitch = turned.y * TURN.pitch;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  body.set([cy, 0, -sy, 0, sp * sy, cp, sp * cy, 0, cp * sy, -sp, cp * cy, 0, 0, lift, 0, 1]);
  // The eyes turn further on the head: this takes the head's normals back to where the eyes are drawn.
  const eyesYaw = looking.x * TURN.eyesYaw;
  const eyesPitch = looking.y * TURN.eyesPitch;
  const ey = Math.cos(eyesYaw), es = Math.sin(eyesYaw), ep = Math.cos(eyesPitch), eq = Math.sin(eyesPitch);
  eyes.set([ey, eq * es, ep * es, 0, ep, -eq, -es, eq * ey, ep * ey]);

  gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
  gl.uniform1f(uniform.uPhase, phase);
  gl.uniform1f(uniform.uSway, 1 + HOP.swell * bump(hop, 0, 0.3, HOP.over));
  gl.uniform1f(uniform.uFlare, HOP.flare * bump(hop, 0.16, 0.48, HOP.over));
  gl.uniform1f(uniform.uTrail, hopped - HOP.height * bump(hop - HOP.trail, 0, HOP.peak, HOP.landed));
  gl.uniform1f(uniform.uOpen, open);

  // The shadow first, blended onto the transparent canvas; it shrinks and fades as Otti rises.
  const shrink = Math.max(0, 1 - lift * SHADOW.shrink);
  ground[0] = SHADOW.width * shrink;
  ground[10] = SHADOW.depth * shrink;
  gl.disable(gl.DEPTH_TEST);
  gl.enable(gl.BLEND);
  gl.uniform1i(uniform.uPart, 0);
  gl.uniform1f(uniform.uFade, Math.max(0, 1 - lift * SHADOW.fade));
  gl.uniformMatrix4fv(uniform.uBody, false, ground);
  gl.uniformMatrix3fv(uniform.uEyes, false, still);
  gl.drawElements(gl.TRIANGLES, parts.shadow.count, gl.UNSIGNED_SHORT, parts.shadow.first * 2);

  gl.disable(gl.BLEND);
  gl.enable(gl.DEPTH_TEST);
  gl.uniformMatrix4fv(uniform.uBody, false, body);
  gl.uniformMatrix3fv(uniform.uEyes, false, eyes);
  for (const name in LOOKS) {
    const look = LOOKS[name];
    gl.uniform1i(uniform.uPart, look.part);
    gl.uniform3fv(uniform.uColor, look.color);
    gl.uniform1f(uniform.uGlow, look.glow);
    gl.drawElements(gl.TRIANGLES, parts[name].count, gl.UNSIGNED_SHORT, parts[name].first * 2);
  }
  self.framesDrawn += 1;
}

/** Moves everything on by `seconds`. */
function advance(seconds, now) {
  clock += seconds;
  // After a while without input Otti looks ahead again, finishes its sway and rests where the poster stands, its
  // eyes open.
  if (restAt === null && now - inputAt > SLEEP_AFTER) {
    restAt = Math.ceil((clock + 1.5) / SWAY.period) * SWAY.period;
    if (blinkAt > clock && blinkAt + 0.3 > restAt) blinkAt = Infinity;
  }
  const resting = restAt !== null;
  const towards = resting ? AHEAD : pointer;
  // The eyes lead and the body follows.
  const follow = 1 - Math.exp(-seconds * 4.5);
  const lead = 1 - Math.exp(-seconds * 10);
  turned.x += (towards.x - turned.x) * follow;
  turned.y += (towards.y - turned.y) * follow;
  looking.x += (towards.x - looking.x) * lead;
  looking.y += (towards.y - looking.y) * lead;
  // The next blink, some three to six seconds after this one.
  if (clock - blinkAt > 0.3) {
    const next = clock + 3.4 + 2.8 * Math.random();
    blinkAt = resting && next + 0.3 > restAt ? Infinity : next;
  }
  if (resting && clock >= restAt) {
    clock = restAt;
    return false;
  }
  return true;
}

function frame(now) {
  pending = requestAnimationFrame(frame);
  // The frame cap: displays faster than `interval` skip frames.
  if (drawnAt && now - drawnAt < interval - 1.5) return;
  const began = performance.now();
  const awake = advance(drawnAt ? Math.min((now - drawnAt) / 1000, 0.1) : 0, now);
  drawnAt = now;
  draw();
  if (!awake) return pause("asleep");
  // A device that can't keep up gets half the frames, then none.
  slowFrames = performance.now() - began > SLOW_FRAME ? slowFrames + 1 : 0;
  if (slowFrames < SLOW_FRAMES) return;
  slowFrames = 0;
  if (interval < 30) interval = 1000 / 30;
  else pause("stopped");
}

function pause(why) {
  cancelAnimationFrame(pending);
  pending = 0;
  report(why);
}

/** Draws again if the page wants frames and nothing stands in the way. */
function resume() {
  if (!gl || !wanted || pending) return;
  drawnAt = 0;
  pending = requestAnimationFrame(frame);
  report("running");
}

/** The reader did something: Otti wakes, or stays awake. */
function stir() {
  inputAt = performance.now();
  restAt = null;
  if (blinkAt === Infinity) blinkAt = clock + 1 + 2 * Math.random();
  if (state === "asleep") resume();
}

function resize([width, height]) {
  canvas.width = width;
  canvas.height = height;
  gl.viewport(0, 0, width, height);
  const lens = perspective(CAMERA.field, width / height, 0.1, 50);
  // The view from `eye` towards the aim: a turn about x by the camera's pitch, after moving the eye to the origin.
  const c = Math.cos(CAMERA.pitch), s = Math.sin(CAMERA.pitch);
  const view = new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, -(c * eye[1] - s * eye[2]), -(s * eye[1] + c * eye[2]), 1]);
  gl.uniformMatrix4fv(uniform.uCamera, false, multiply(lens, view));
  // A resized canvas is blank until it is drawn.
  draw();
}

function start(offscreen, size) {
  canvas = offscreen;
  // No WebGL2 on software or on a blocked driver: the poster does better than a slow Otti that keeps the processor
  // busy. Not every browser counts its software renderer as a caveat, so the renderer's name is asked as well
  // (Firefox gives it as RENDERER, the others through the extension).
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "low-power", failIfMajorPerformanceCaveat: true });
  if (!context || !self.requestAnimationFrame) return report("failed");
  const masked = context.getParameter(context.RENDERER);
  const unmasked = /WebKit/.test(masked) && context.getExtension("WEBGL_debug_renderer_info");
  if (SOFTWARE.test(unmasked ? context.getParameter(unmasked.UNMASKED_RENDERER_WEBGL) : masked)) return report("failed");
  const program = context.createProgram();
  for (const [type, source] of [[context.VERTEX_SHADER, VERTEX_SHADER], [context.FRAGMENT_SHADER, FRAGMENT_SHADER]]) {
    const shader = context.createShader(type);
    context.shaderSource(shader, source);
    context.compileShader(shader);
    context.attachShader(program, shader);
  }
  context.linkProgram(program);
  if (!context.getProgramParameter(program, context.LINK_STATUS)) return report("failed");
  context.useProgram(program);
  for (let index = 0; index < context.getProgramParameter(program, context.ACTIVE_UNIFORMS); index++) {
    const { name } = context.getActiveUniform(program, index);
    uniform[name] = context.getUniformLocation(program, name);
  }

  const otti = buildOtti();
  parts = otti.parts;
  context.bindVertexArray(context.createVertexArray());
  context.bindBuffer(context.ARRAY_BUFFER, context.createBuffer());
  context.bufferData(context.ARRAY_BUFFER, otti.vertices, context.STATIC_DRAW);
  [3, 3, 4].reduce((offset, floats, location) => {
    context.enableVertexAttribArray(location);
    context.vertexAttribPointer(location, floats, context.FLOAT, false, VERTEX_FLOATS * 4, offset * 4);
    return offset + floats;
  }, 0);
  context.bindBuffer(context.ELEMENT_ARRAY_BUFFER, context.createBuffer());
  context.bufferData(context.ELEMENT_ARRAY_BUFFER, otti.indices, context.STATIC_DRAW);

  context.enable(context.CULL_FACE);
  context.blendFunc(context.ONE, context.ONE_MINUS_SRC_ALPHA);
  context.uniform3fv(uniform.uEye, eye);
  canvas.addEventListener("webglcontextlost", () => {
    gl = null;
    pause("lost");
  });
  gl = context;
  resize(size);
  // The first frame, the poster's, goes out the way every later one will, in an animation frame; only then does the
  // page show the canvas.
  requestAnimationFrame(() => {
    if (!gl) return;
    draw();
    report("ready");
  });
}

self.onmessage = ({ data }) => {
  if (data.canvas) return start(data.canvas, data.size);
  if (!gl) return;
  if (data.size) resize(data.size);
  if (data.gaze) {
    pointer.x = clamp(data.gaze[0]);
    pointer.y = clamp(data.gaze[1]);
  }
  // A hop at a time.
  if (data.hop && clock - hopAt > HOP.landed) hopAt = clock;
  if (data.gaze || data.hop || data.input) stir();
  if (data.run === true && !wanted) {
    wanted = true;
    // Back on screen counts as attention, and gives a device that was too slow another try.
    interval = 1000 / 60;
    slowFrames = 0;
    stir();
    resume();
  } else if (data.run === false && wanted) {
    wanted = false;
    pause("paused");
  }
};
