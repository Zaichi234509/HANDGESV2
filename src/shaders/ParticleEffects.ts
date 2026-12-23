import { NOISE } from './common'

/**
 * Path of one particle, evaluated entirely on the GPU from its instance id: no per-frame uploads.
 * uFlow is -1 for attraction (Blue), +1 for repulsion (Red), 0 for Purple's inward vortex.
 */
const PATH = /* glsl */ `
uniform float uT, uFlow, uRadius, uCharge, uPresence;
uniform vec3 uVel;
vec3 path(float id, float cycle, float life) {
  vec3 h = hash3(id * 1.37 + cycle * 7.7);
  float reach = mix(2.4, 5.6, h.z) * mix(.75, 1.15, uCharge);
  vec3 p;
  if (uFlow > .5) {
    float out_ = 1. - pow(max(1. - life, 0.), 2.4);
    p = onSphere(h.xy) * (.95 + reach * out_);
    p.xy = rot(out_ * (h.x - .5) * .9) * p.xy;
  } else {
    // Falls slowly at first, then whips around the core.
    float fall = 1. - pow(life, uFlow < -.5 ? 2.1 : 1.6);
    float rad = .85 + reach * fall;
    float turn = (uFlow < -.5 ? 2.6 : 4.2) * (1.3 / (fall + .28)) * .5 + h.y * 6.2831853;
    p = vec3(cos(turn) * rad, (h.x - .5) * reach * fall * .8, sin(turn) * rad);
    p.yz = rot(.5 + (h.z - .5) * 1.5) * p.yz;
    p.xy = rot((h.x - .5) * 1.6) * p.xy;
  }
  // Loose particles trail behind a moving hand.
  float loose = smoothstep(1., 4.5, length(p));
  return p * uRadius - uVel * loose * .11;
}
`

export const particleVertex = /* glsl */ `
attribute vec2 corner;
uniform float uSize;
varying vec2 vUv;
varying float vFade, vMix, vHeat;
${NOISE}
${PATH}
void main() {
  float id = float(gl_InstanceID);
  vec3 h = hash3(id * 3.1);
  float speed = mix(.35, .8, h.x) * (uFlow > .5 ? 1.25 : 1.);
  float phase = uT * speed + h.y * 10.;
  float cycle = floor(phase), life = fract(phase);
  vec3 a = path(id, cycle, life);
  vec3 b = path(id, cycle, min(life + .035, .999));
  vec4 va = modelViewMatrix * vec4(a, 1.);
  vec4 vb = modelViewMatrix * vec4(b, 1.);

  // Stretch each quad along its own motion: cheap, exact motion blur.
  vec2 along = vb.xy - va.xy;
  float len = length(along);
  vec2 dir = len > 1e-5 ? along / len : vec2(1., 0.);
  float width = uSize * mix(.5, 1.5, h.z * h.z) * mix(.7, 1.2, uCharge);
  vec4 view = mix(va, vb, corner.x * .5 + .5);
  view.xy += dir * corner.x * width + vec2(-dir.y, dir.x) * corner.y * width;
  gl_Position = projectionMatrix * view;

  vUv = corner;
  vMix = h.x;
  vHeat = uFlow > .5 ? 1. - life : life;
  vFade = smoothstep(0., .18, life) * smoothstep(1., .86, life) * uPresence * step(h.y, .25 + .75 * uCharge + .15);
}`

export const particleFragment = /* glsl */ `
precision highp float;
uniform vec3 uColorA, uColorB, uHot;
varying vec2 vUv;
varying float vFade, vMix, vHeat;
void main() {
  float d = 1. - length(vUv);
  if (d <= 0. || vFade <= 0.) discard;
  vec3 c = mix(mix(uColorA, uColorB, step(.5, vMix)), uHot, vHeat * vHeat * .7);
  gl_FragColor = vec4(c * d * d * vFade * (1. + vHeat * 1.6), 0.);
}`

/** Rock fragments that follow the same forces as the particles, only heavier. */
export const debrisVertex = /* glsl */ `
uniform float uScale;
varying vec3 vWorld, vCenter;
varying float vFade;
${NOISE}
${PATH}
void main() {
  float id = float(gl_InstanceID) + 300.;
  vec3 h = hash3(id * 5.3);
  float phase = uT * mix(.1, .2, h.x) + h.y * 10.;
  float cycle = floor(phase), life = fract(phase);
  vec3 p = path(id, cycle, life);
  float fade = smoothstep(0., .2, life) * smoothstep(1., .8, life) * uPresence * step(h.y, .2 + uCharge);
  float size = uScale * mix(.35, 1., h.z * h.z) * fade;
  vec3 v = position * size * vec3(1., .7 + .5 * h.x, .8);
  v.xy = rot(uT * (h.x - .5) * 5. + h.y * 6.) * v.xy;
  v.yz = rot(uT * (h.z - .5) * 4.) * v.yz;
  vec4 world = modelMatrix * vec4(p + v, 1.);
  vWorld = world.xyz;
  vCenter = (modelMatrix * vec4(0., 0., 0., 1.)).xyz;
  vFade = fade;
  gl_Position = projectionMatrix * viewMatrix * world;
}`

export const debrisFragment = /* glsl */ `
precision highp float;
uniform vec3 uColorA, uHot;
uniform float uEnergy;
varying vec3 vWorld, vCenter;
varying float vFade;
void main() {
  if (vFade < .02) discard;
  vec3 n = normalize(cross(dFdx(vWorld), dFdy(vWorld)) + 1e-9);
  vec3 l = vCenter - vWorld;
  float lit = max(dot(n, normalize(l)), 0.);
  float rim = pow(clamp(1. - abs(dot(n, normalize(cameraPosition - vWorld))), 0., 1.), 2.);
  vec3 c = vec3(.012, .01, .025) + uColorA * uEnergy * (step(.35, lit) * .75 + lit * .5 + rim * .35) / (.6 + dot(l, l) * .5);
  gl_FragColor = vec4(c, 1.);
}`

/**
 * Lightning. Each bolt is a strip whose jagged path is hashed from its id and a stepped clock,
 * so it snaps to a new shape several times a second like hand-drawn frames.
 * uMode 0: crawls over the sphere. 1: bursts outward. 2: spans from the origin to uEnd.
 */
export const boltVertex = /* glsl */ `
attribute vec2 strip;
uniform float uT, uRadius, uCharge, uPresence, uMode, uWidth, uRate;
uniform vec3 uEnd;
varying float vSide, vFade;
${NOISE}
float jag(float x, float seed) {
  float i = floor(x), f = fract(x);
  return mix(hash1(i + seed), hash1(i + 1. + seed), f) - .5;
}
vec3 boltAt(float t, float id, float tick) {
  float s = id * 13.7 + tick * 3.91;
  vec3 h = hash3(s), k = hash3(s + 9.1);
  vec3 a = onSphere(h.xy), base, side, up;
  float amp;
  if (uMode > 1.5) {
    base = uEnd * t;
    amp = length(uEnd) * .16;
    vec3 along = normalize(uEnd + 1e-4);
    side = normalize(cross(along, vec3(.3, .9, .2)));
    up = cross(along, side);
    float bow = (h.x - .5) * 2.;
    base += (side * bow + up * (h.y - .5) * 2.) * sin(t * 3.14159) * amp * 1.4;
  } else if (uMode > .5) {
    float len = mix(.7, 2.6, h.z) * mix(.6, 1.15, uCharge);
    base = a * uRadius * (.9 + t * len);
    amp = uRadius * .42;
    side = normalize(cross(a, vec3(.31, .87, .2)));
    up = cross(a, side);
  } else {
    vec3 b = normalize(a + (onSphere(k.xy)) * 1.15);
    vec3 dir = normalize(mix(a, b, t));
    base = dir * uRadius * (1.02 + sin(t * 3.14159) * mix(.15, .85, h.z));
    amp = uRadius * .34;
    side = normalize(cross(dir, b + .01));
    up = dir;
  }
  float env = uMode > .5 && uMode < 1.5 ? smoothstep(0., .25, t) : sin(t * 3.14159);
  float j1 = jag(t * 7., s) + jag(t * 17., s + 40.) * .5;
  float j2 = jag(t * 7., s + 80.) + jag(t * 17., s + 120.) * .5;
  return base + (side * j1 + up * j2) * amp * env;
}
void main() {
  float id = float(gl_InstanceID);
  float clock = uT * uRate * mix(.7, 1.3, hash1(id)) + hash1(id + 5.) * 10.;
  float tick = floor(clock), life = fract(clock);
  float on = step(hash1(id * 7.3 + tick * 1.7), mix(.3, .85, uCharge)) * uPresence;

  vec3 p = boltAt(strip.x, id, tick);
  vec3 q = boltAt(strip.x + .02, id, tick);
  vec4 vp = modelViewMatrix * vec4(p, 1.);
  vec4 vq = modelViewMatrix * vec4(q, 1.);
  vec2 dir = vq.xy - vp.xy;
  dir /= max(length(dir), 1e-6);
  float taper = uMode > .5 && uMode < 1.5 ? 1. - strip.x : .35 + .65 * sin(strip.x * 3.14159);
  float w = uWidth * taper * mix(.55, 1.3, hash1(id + tick)) * on;
  vp.xy += vec2(-dir.y, dir.x) * strip.y * w;
  gl_Position = projectionMatrix * vp;
  vSide = strip.y;
  vFade = on * (1. - life * life);
}`

export const boltFragment = /* glsl */ `
precision highp float;
uniform vec3 uColorA, uHot;
varying float vSide, vFade;
void main() {
  if (vFade <= .01) discard;
  float d = clamp(1. - abs(vSide), 0., 1.);
  vec3 c = uColorA * d * d * 1.6 + uHot * smoothstep(.62, .85, d) * 1.6;
  gl_FragColor = vec4(c * vFade, 0.);
}`

/** Rings: three tilted bands for attraction, or expanding shock rings for repulsion. */
export const ringVertex = /* glsl */ `
uniform float uT, uRadius, uCharge, uPresence, uFlow;
varying vec2 vPolar;
varying vec3 vView;
varying float vFade, vId;
varying vec3 vCenterView;
${NOISE}
void main() {
  float id = float(gl_InstanceID);
  // position.xy is a unit annulus: .x angle, .y 0..1 across the band.
  float ang = position.x, band = position.y;
  float inner, width, fade = 1.;
  mat2 tiltA, tiltB;
  if (uFlow > .5) {
    float life = fract(uT * .55 + id / 4.);
    inner = 1.05 + life * mix(1.6, 3.4, uCharge);
    width = .16 * (1. - life) + .02;
    fade = (1. - life) * (1. - life) * smoothstep(0., .08, life);
    tiltA = rot(1.15 + sin(id * 4. + floor(uT * .55 + id / 4.) * 2.1) * .45);
    tiltB = rot((id - 1.5) * .35);
  } else {
    float open = smoothstep(id * .22, id * .22 + .3, uCharge + .12);
    inner = mix(1., 1.38 + id * .34, open);
    width = mix(.1, .05, id / 4.) + .03;
    fade = open * (1. - id * .13);
    tiltA = rot(1.2 + sin(uT * .5 + id * 2.) * .22 + id * .12);
    tiltB = rot(uT * (mod(id, 2.) < .5 ? .35 : -.42) + id * 1.3);
  }
  float rad = (inner + band * width) * uRadius;
  vec3 p = vec3(cos(ang) * rad, sin(ang) * rad, 0.);
  p.yz = tiltA * p.yz;
  p.xy = tiltB * p.xy;
  vec4 v = modelViewMatrix * vec4(p, 1.);
  vView = v.xyz;
  vCenterView = (modelViewMatrix * vec4(0., 0., 0., 1.)).xyz;
  vPolar = vec2(ang, band);
  vFade = fade * uPresence;
  vId = id;
  gl_Position = projectionMatrix * v;
}`

export const ringFragment = /* glsl */ `
precision highp float;
uniform float uT, uRadius, uFlow;
uniform vec3 uColorA, uHot;
varying vec2 vPolar;
varying vec3 vView, vCenterView;
varying float vFade, vId;
${NOISE}
void main() {
  if (vFade <= .005) discard;
  // Hide the part of the ring that passes behind the sphere.
  vec3 ray = normalize(vView);
  float along = dot(vCenterView, ray);
  float miss = length(vCenterView - ray * along);
  float behind = step(along, length(vView)) * smoothstep(uRadius * 1.02, uRadius * .92, miss);

  float dirn = mod(vId, 2.) < .5 ? 1. : -1.;
  float a = vPolar.x / 6.2831853;
  float spin = a - uT * (.32 + vId * .07) * dirn;
  float across = clamp(1. - abs(vPolar.y * 2. - 1.), 0., 1.);
  float line = pow(across, 2.2);
  float n = vol(vec3(cos(spin * 6.2831853) * .4, sin(spin * 6.2831853) * .4, vId * .37 + uT * .05)).r;
  // Bright head, long tail: reads as speed.
  float comet = uFlow > .5 ? 1. : .25 + .9 * pow(fract(spin * (vId < 1.5 ? 2. : 1.) * dirn), 2.5);
  float k = line * comet * smoothstep(.3, .62, n + .12) * vFade * (1. - behind);
  gl_FragColor = vec4((uColorA * 1.4 + uHot * pow(across, 6.) * comet) * k, 0.);
}`
