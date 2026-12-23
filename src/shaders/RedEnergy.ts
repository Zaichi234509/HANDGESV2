/** Reversal: Red. The opposite: pressure from within, cracking the surface and bursting outward. */
export const redEnergy = /* glsl */ `
const vec3 DEEP = vec3(.2, .002, .006);
const vec3 CRIMSON = vec3(1.25, .018, .04);
const vec3 SCARLET = vec3(2.4, .13, .09);
const vec3 HOT = vec3(3.4, 1.65, 1.45);

float beat() { return pow(max(.5 + .5 * sin(uT * 5.2), 0.), 6.); }

vec4 body(vec3 p, float r) {
  vec3 dir = p / max(r, .001);
  // Noise sampled along the radius scrolls outward: plasma erupting from the centre.
  float erupt = vol(dir * .42 + vec3(0., 0., r * .5 - uT * .34)).r;
  float cracks = vol(dir * .55 + vec3(uT * .03, r * .16 - uT * .1, 0.)).b;
  float vein = smoothstep(.7, .95, cracks);
  float shell = smoothstep(.45, 1., r);
  vec3 c = mix(DEEP, CRIMSON, smoothstep(.35, .7, erupt) * 1.3);
  c += SCARLET * vein * (.8 + 1.7 * shell);
  c += HOT * vein * vein * vein * shell * .8;
  float core = exp(-r * r * mix(22., 11., uCharge));
  c += mix(SCARLET, HOT, .72) * core * (2.2 + 1.8 * uCharge + 1.2 * beat() + 2. * uSurge);
  return vec4(c, .5 + vein * .5 + core * 2.);
}

vec3 halo(vec2 q, float r, float a) {
  if (r < .82) return vec3(0.);
  float d = max(r - 1., 0.);
  vec3 c = SCARLET * exp(-abs(r - 1.) * 22.) * .8;
  c += CRIMSON * (.4 / (1. + d * d * 7.)) * (.55 + .45 * uCharge);
  vec2 dir = q / r;
  // Radial spikes with hard tips.
  float spike = vol(vec3(dir * .62, uT * .22)).r * .65 + vol(vec3(dir * 1.7, uT * .4 + 3.)).g * .35;
  float len = mix(.35, 1.75, uCharge) * smoothstep(.42, .72, spike) * (1. + .35 * beat() + uSurge * .5);
  float flame = smoothstep(len, len * .25, d) * step(.001, len);
  float grain = vol(vec3(dir * 1.1, r * .4 - uT * .9)).r;
  c += mix(CRIMSON, SCARLET, flame * grain) * flame * grain * 1.5 * exp(-d * 1.1);
  return c;
}`
