import { LIGHTS, NOISE } from './common'

/** A violet eclipse hanging at the vanishing point; also what the wet ground reflects. */
const SKY = /* glsl */ `
const vec3 SUN = normalize(vec3(0., .1, -1.));
vec3 sky(vec3 d, float detail) {
  float ang = acos(clamp(dot(d, SUN), -1., 1.));
  float up = clamp(d.y, 0., 1.);
  vec3 c = mix(vec3(.009, .006, .03), vec3(.0012, .0016, .008), smoothstep(0., .5, up));
  float n = vol(vec3(d.xy * .55 / (abs(d.z) + .35), uTime * .006) + vec3(uTime * .004, 0., 0.)).r;
  float n2 = detail > .5 ? vol(vec3(d.xy * 1.4 / (abs(d.z) + .35), uTime * .01 + .5)).r : .5;
  float cloud = smoothstep(.38, .78, n * .7 + n2 * .3);
  float R = .168;
  float corona = exp(-max(ang - R, 0.) * 11.);
  c += vec3(.085, .03, .23) * corona * (.25 + .9 * cloud);
  c += vec3(.03, .012, .085) * exp(-ang * 3.2) * (.3 + cloud);
  // Rim of light, uneven like a real corona.
  vec2 e = vec2(dot(d, vec3(1., 0., 0.)), d.y - SUN.y);
  float ray = detail > .5 ? vol(vec3(normalize(e + 1e-5) * .5, uTime * .012)).r : .5;
  float rim = exp(-abs(ang - R) * mix(260., 70., smoothstep(.45, .75, ray)));
  c += vec3(.95, .6, 1.7) * rim * smoothstep(R - .012, R + .001, ang) * (.35 + ray * .8);
  c *= mix(1., .02, smoothstep(R + .001, R - .004, ang));
  return c;
}
`

export const skyVertex = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.);
  gl_Position = p.xyww;
}`

export const skyFragment = /* glsl */ `
precision highp float;
varying vec3 vDir;
${NOISE}
${LIGHTS}
${SKY}
void main() {
  vec3 d = normalize(vDir);
  vec3 c = sky(d, 1.);
  // Clouds near the horizon pick up whatever is glowing in the court.
  float n = vol(vec3(d.xy * .8, uTime * .01)).r;
  c += fogLight(cameraPosition + d * 60., .012) * .05 * smoothstep(.35, .7, n) * exp(-max(d.y, 0.) * 3.);
  gl_FragColor = vec4(c * (1. - uDim * .7), 1.);
}`

export const groundVertex = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/** Flagstones under a film of water. Orb reflections are solved analytically per pixel. */
export const groundFragment = /* glsl */ `
precision highp float;
varying vec3 vWorld;
uniform float uScar;
uniform vec3 uScarColor;
uniform float uMirror;
${NOISE}
${LIGHTS}
${SKY}
void main() {
  vec3 v = vWorld - cameraPosition;
  float dist = length(v);
  v /= dist;
  vec2 g = vWorld.xz;
  float far = smoothstep(8., 60., dist);

  // Staggered slabs.
  vec2 cell = g / vec2(2.3, 1.7);
  cell.x += .5 * mod(floor(cell.y), 2.);
  vec2 f = abs(fract(cell) - .5);
  float seam = smoothstep(.485 - far * .1, .5, max(f.x, f.y)) * (1. - far);
  float id = hash1(dot(floor(cell), vec2(7.1, 31.7)));

  float wear = vol(vec3(g * .05, .3)).r;
  float wet = smoothstep(.36, .6, wear + id * .06 - seam * .1);
  float r1 = vol(vec3(g * .16, uTime * .035)).g, r2 = vol(vec3(g * .16 + .37, uTime * .035)).g;
  float bump = mix(.16, .025, wet);
  vec3 n = normalize(vec3((r1 - .5) * bump, 1., (r2 - .5) * bump * 2.2));

  vec3 refl = reflect(v, n);
  refl.y = abs(refl.y);
  float fresnel = .045 + .955 * pow(clamp(1. - dot(-v, n), 0., 1.), 5.);

  vec3 stone = vec3(.075, .07, .1) * (.55 + .5 * id) * (1. - seam * .75) * mix(1., .45, wet);
  vec3 c = stone * (orbLight(vWorld, n) + vec3(.03, .02, .07));

  vec3 mirror = sky(refl, 0.) * .9;
  for (int i = 0; i < 3; i++) {
    // Closest approach of the reflected ray to the orb; the smear stretches it vertically.
    vec3 to = uLightPos[i] - vWorld;
    float along = max(dot(to, refl), 0.);
    vec3 miss = to - refl * along;
    miss.y *= .42;
    float s = uLightSize[i];
    float d2 = dot(miss, miss) / (s * s);
    mirror += uLightCol[i] * (1.1 / (1. + d2 * d2 * .55) + .22 / (1. + d2 * .4)) * step(.001, along);
  }
  c += mirror * fresnel * mix(.5, 1.25, wet) * (1. - seam * .6);

  // Molten trench where Hollow Purple passed.
  float trench = exp(-pow(abs(g.x) / (1.1 + wear), 2.) * 1.6) * smoothstep(4., -4., g.y);
  float ember = vol(vec3(g * .22, uTime * .05)).b;
  c += uScarColor * trench * uScar * (.25 + 1.8 * smoothstep(.6, .95, ember));

  float fog = 1. - exp(-dist * .021);
  vec3 haze = FOG * .7 + fogLight(vWorld, .05) * .014 + vec3(.006, .003, .02) * exp(-abs(g.x) * .05);
  c = mix(c, haze, fog);
  // Dissolve into the sky at the horizon.
  c = mix(c, sky(normalize(vec3(v.x, .004, v.z)), 0.), smoothstep(35., 130., dist)) * (1. - uDim * .6);
  gl_FragColor = vec4(c, mix(1., mix(1., .86, wet), uMirror * (1. - far)));
}`

/**
 * Torii gates built from separate chunks. uBroken[i] tears gate i apart along the blast line and,
 * because it is just a displacement, plays backwards when the gates re-form.
 */
export const gateVertex = /* glsl */ `
attribute vec3 chunkCenter;
attribute float chunkId;
uniform float uBroken[GATES];
uniform float uMirror, uFloor;
varying vec3 vWorld, vNormalW;
varying float vBurn, vPaint;
${NOISE}
void main() {
  int gate = gl_InstanceID;
  float k = uBroken[gate];
  vec3 h = hash3(chunkId * 1.9 + float(gate) * 11.3);
  vec3 local = position - chunkCenter;
  vec3 center = chunkCenter;

  // Outward from the line of fire, away from the viewer, tumbling.
  vec2 away = normalize(center.xy - vec2(0., 2.7) + 1e-3);
  float force = mix(3., 11., h.x);
  center.xy += away * force * k + vec2(0., 2.2 * k * h.y);
  center.z -= mix(2., 15., h.z) * k;
  float spin = k * mix(-7., 7., h.y);
  local.xy = rot(spin) * local.xy;
  local.yz = rot(spin * .7 + h.x * k * 4.) * local.yz;
  local *= 1. - smoothstep(.45, .98, k);
  vec3 n = normal;
  n.xy = rot(spin) * n.xy;
  n.yz = rot(spin * .7 + h.x * k * 4.) * n.yz;

  vec4 w = modelMatrix * instanceMatrix * vec4(center + local, 1.);
  vNormalW = normalize(mat3(instanceMatrix) * n);
  if (uMirror > .5) { w.y = 2. * uFloor - w.y; vNormalW.y *= -1.; }
  vWorld = w.xyz;
  vBurn = smoothstep(0., .15, k) * (1. - smoothstep(.5, 1., k));
  vPaint = step(.35, chunkCenter.y);
  gl_Position = projectionMatrix * viewMatrix * w;
}`

export const gateFragment = /* glsl */ `
precision highp float;
uniform float uMirror, uFloor;
uniform vec3 uScarColor;
varying vec3 vWorld, vNormalW;
varying float vBurn, vPaint;
${NOISE}
${LIGHTS}
void main() {
  if (uMirror > .5 && vWorld.y > uFloor) discard;
  vec3 n = normalize(vNormalW) * (gl_FrontFacing ? 1. : -1.);
  vec3 lit = vWorld;
  if (uMirror > .5) { lit.y = 2. * uFloor - lit.y; n.y *= -1.; }
  vec3 v = vWorld - cameraPosition;
  float dist = length(v);
  float grain = vol(vWorld * vec3(.35, .08, .35)).r;
  // Lacquer worn back to dark wood; black footings.
  vec3 paint = mix(vec3(.05, .045, .07), vec3(.3, .1, .11), vPaint * (.45 + .55 * smoothstep(.36, .62, grain)));
  float rim = pow(clamp(1. - abs(dot(n, v / dist)), 0., 1.), 3.);
  vec3 c = paint * (orbLight(lit, n) * 1.5 + vec3(.035, .022, .085));
  c += vec3(.12, .06, .3) * rim * .32 * smoothstep(-.1, .6, -n.z + .4);
  c += uScarColor * vBurn * (.6 + 2.5 * smoothstep(.6, .9, vol(vWorld * .3).b));
  float fog = 1. - exp(-dist * .02);
  vec3 haze = FOG * .8 + vec3(.007, .0035, .022) + fogLight(lit, .05) * .014;
  c = mix(c, haze, fog) * (1. - uDim * .6);
  gl_FragColor = vec4(c, 1.);
}`

/** Drifting sheets of mist. Lit by the orbs, so an ability visibly fills the air around it. */
export const mistFragment = /* glsl */ `
precision highp float;
varying vec3 vWorld;
varying vec2 vUv;
uniform float uSeed;
${NOISE}
${LIGHTS}
void main() {
  vec2 p = vWorld.xy * vec2(.03, .055);
  float n = vol(vec3(p + vec2(uTime * .008 * (1. + uSeed), 0.), uSeed + uTime * .007)).r;
  float n2 = vol(vec3(p * 2.7 - vec2(uTime * .012, 0.), uSeed * 1.7)).r;
  float m = smoothstep(.36, .82, n * .65 + n2 * .35);
  float shape = smoothstep(0., .16, vUv.y) * smoothstep(1., .25, vUv.y) * smoothstep(0., .2, vUv.x) * smoothstep(1., .8, vUv.x);
  vec3 c = vec3(.009, .006, .027) + fogLight(vWorld, .2) * .06;
  gl_FragColor = vec4(c * m * shape * (1. - uDim * .55), m * shape * .16);
}`
export const mistVertex = /* glsl */ `
varying vec3 vWorld;
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 w = modelMatrix * vec4(position, 1.);
  vWorld = w.xyz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`

/** Ambient dust. Bends toward Blue and Purple and away from Red. */
export const dustVertex = /* glsl */ `
attribute vec2 corner;
varying vec2 vUv;
varying vec3 vCol;
${NOISE}
${LIGHTS}
void main() {
  float id = float(gl_InstanceID);
  vec3 h = hash3(id * 2.3 + 1.);
  vec3 box = vec3(15., 7.5, 17.);
  vec3 p = h * box;
  p += vec3(sin(uTime * .13 + h.y * 20.), uTime * mix(.05, .16, h.x), cos(uTime * .1 + h.x * 20.));
  p = mod(p, box) - vec3(box.x * .5, 2.6, 11.5);
  for (int i = 0; i < 3; i++) {
    vec3 d = uLightPos[i] - p;
    float l = length(d) + .001;
    float power = min(dot(uLightCol[i], vec3(.25)), 1.4);
    p += d / l * (i == 1 ? -1.3 : 1.) * power * 1.1 / (1. + l * l * .5) * min(l, 1.);
  }
  vec4 v = viewMatrix * vec4(p, 1.);
  float size = mix(.007, .024, h.z * h.z);
  v.xy += corner * size;
  gl_Position = projectionMatrix * v;
  vUv = corner;
  float near = smoothstep(-1.2, -3., v.z);
  vCol = (vec3(.1, .075, .22) + fogLight(p, .9) * .8) * near * (.4 + .6 * sin(uTime * h.x * 1.4 + h.y * 30.) * .5 + .3);
}`
export const dustFragment = /* glsl */ `
precision highp float;
varying vec2 vUv;
varying vec3 vCol;
void main() {
  float d = max(1. - length(vUv), 0.);
  gl_FragColor = vec4(max(vCol, 0.) * d * d, 0.);
}`

/** Explosion shell: a hot front that tears into filaments as it grows. */
export const blastVertex = /* glsl */ `
varying vec3 vN, vP, vView;
void main() {
  vP = position;
  vN = normalize(mat3(modelMatrix) * normal);
  vec4 w = modelMatrix * vec4(position, 1.);
  vView = normalize(cameraPosition - w.xyz);
  gl_Position = projectionMatrix * viewMatrix * w;
}`
export const blastFragment = /* glsl */ `
precision highp float;
varying vec3 vN, vP, vView;
uniform float uLife, uInner;
uniform vec3 uColorA, uHot;
${NOISE}
void main() {
  float facing = min(abs(dot(normalize(vN), normalize(vView))), 1.);
  float rim = pow(1. - facing, 2.2);
  float n = vol(vP * .5 + vec3(0., 0., uTime * .12)).r;
  float f = vol(vP * .85 - vec3(uTime * .1)).b;
  float tear = smoothstep(uLife * 1.15 - .2, uLife * 1.15 + .12, n * .8 + f * .25);
  float fade = pow(max(1. - uLife, 0.), 1.4);
  vec3 c = uColorA * (rim * 2.4 + .3) + uHot * (smoothstep(.65, .95, f) * rim * 1.6 + uInner * pow(facing, 2.) * (1. - uLife) * 1.6);
  gl_FragColor = vec4(c * tear * fade, tear * fade * .3);
}`

/** The beam left hanging in the air behind a projectile. */
export const trailVertex = /* glsl */ `
uniform vec3 uFrom, uTo;
uniform float uWidthA, uWidthB;
varying float vAlong;
varying vec3 vN, vView, vW;
void main() {
  // Unit cylinder along y, laid between two world points.
  vec3 axis = uTo - uFrom;
  float len = max(length(axis), .001);
  axis /= len;
  vec3 side = normalize(cross(axis, vec3(0., 1., .01)));
  vec3 up = cross(side, axis);
  vAlong = position.y + .5;
  float w = mix(uWidthA, uWidthB, vAlong);
  vN = side * position.x + up * position.z;
  vW = mix(uFrom, uTo, vAlong) + vN * w;
  vView = normalize(cameraPosition - vW);
  gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.);
}`
export const trailFragment = /* glsl */ `
precision highp float;
uniform float uStrength;
uniform vec3 uColorA, uHot;
varying float vAlong;
varying vec3 vN, vView, vW;
${NOISE}
void main() {
  float facing = min(abs(dot(normalize(vN), normalize(vView))), 1.);
  float a = atan(vN.z, vN.y + vN.x + 1e-5);
  float n = vol(vec3(cos(a) * .3, sin(a) * .3, vW.z * .03 + uTime * .7)).b;
  float body = pow(facing, 1.6);
  vec3 c = uColorA * body * (.35 + smoothstep(.45, .9, n) * 1.6) + uHot * pow(facing, 7.) * uStrength;
  gl_FragColor = vec4(c * uStrength * smoothstep(0., .06, vAlong), 0.);
}`

/** Ribbon that follows an orb through the air. */
export const ribbonVertex = /* glsl */ `
attribute float age;
attribute float side;
varying float vAge, vSide;
void main() {
  vAge = age; vSide = side;
  gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.);
}`
export const ribbonFragment = /* glsl */ `
precision highp float;
uniform vec3 uColorA, uHot;
uniform float uStrength;
varying float vAge, vSide;
${NOISE}
void main() {
  float d = clamp(1. - abs(vSide), 0., 1.);
  float n = vol(vec3(vAge * .9 - uTime * .5, vSide * .16, uTime * .1)).b;
  float k = pow(clamp(1. - vAge, 0., 1.), 1.8) * uStrength;
  gl_FragColor = vec4((uColorA * d * (.35 + smoothstep(.45, .9, n) * 1.4) + uHot * pow(d, 5.) * .5 * (1. - vAge)) * k, 0.);
}`
