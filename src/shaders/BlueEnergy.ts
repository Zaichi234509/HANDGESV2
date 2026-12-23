/** Lapse: Blue. Everything falls inward: strands wind around the core faster the deeper they go. */
export const blueEnergy = /* glsl */ `
const vec3 DEEP = vec3(.004, .035, .24);
const vec3 ELECTRIC = vec3(.02, .24, 1.35);
const vec3 CYAN = vec3(.25, 1.15, 2.1);
const vec3 HOT = vec3(1.7, 2.5, 3.2);

vec4 body(vec3 p, float r) {
  p.yz = rot(.55) * p.yz;
  // Differential rotation, like an accretion disc.
  p.xz = rot(uT * 1.5 + 2.6 / (r + .35)) * p.xz;
  float flow = vol(p * vec3(.34, .95, .34) + vec3(0., uT * .05, r * .3 + uT * .16)).b;
  float wisps = vol(p * .7 + vec3(uT * .1, 0., 0.)).r;
  float strand = smoothstep(.6, .93, flow);
  float shell = smoothstep(.5, 1., r);
  vec3 c = mix(DEEP, ELECTRIC, wisps * wisps * 1.6) * (.8 + shell);
  c += CYAN * strand * (.75 + 1.25 * shell);
  c += HOT * strand * strand * smoothstep(.78, .95, r) * .9;
  float core = exp(-r * r * mix(30., 15., uCharge));
  c += HOT * core * (2. + 1.7 * uCharge + 1.6 * uSurge);
  return vec4(c, .35 + strand * .6 + core * 2.);
}

vec3 halo(vec2 q, float r, float a) {
  if (r < .82) return vec3(0.);
  float d = max(r - 1., 0.);
  vec3 c = CYAN * exp(-abs(r - 1.) * 26.) * .95;
  c += ELECTRIC * (.34 / (1. + d * d * 9.)) * (.5 + .5 * uCharge);
  // Logarithmic spiral arms, scrolling inward.
  float wind = a * 1. + log(r) * 3.4 + uT * 1.6;
  float arms = .5 + .5 * sin(wind * 3.);
  float streak = vol(vec3(cos(wind) * .22, sin(wind) * .22, log(r) * .55 + uT * .32)).b;
  float reach = exp(-d * mix(2.4, 1.1, uCharge));
  c += mix(ELECTRIC, CYAN, streak) * smoothstep(.55, .95, streak) * (.35 + .65 * arms) * reach * smoothstep(1., 1.12, r) * .95;
  return c;
}`
