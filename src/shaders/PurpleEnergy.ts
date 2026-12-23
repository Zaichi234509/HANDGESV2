/** Hollow Purple: Blue's spin and Red's eruption in one body, around a white-violet singularity. */
export const purpleEnergy = /* glsl */ `
const vec3 ABYSS = vec3(.05, .0, .16);
const vec3 VIOLET = vec3(.42, .035, 1.35);
const vec3 MAGENTA = vec3(1.75, .12, 1.45);
const vec3 HOT = vec3(2.9, 2.1, 3.7);

vec4 body(vec3 p, float r) {
  vec3 dir = p / max(r, .001);
  vec3 s = p;
  s.xy = rot(uT * .9 + 1.8 / (r + .3)) * s.xy;
  s.yz = rot(.7) * s.yz;
  float spin = vol(s * vec3(.4, .85, .4) + vec3(uT * .07)).b;
  float erupt = vol(dir * .5 + vec3(0., 0., r * .55 - uT * .3)).b;
  float cloud = vol(s * .55 - vec3(0., uT * .1, 0.)).r;
  float strand = smoothstep(.62, .94, spin);
  float vein = smoothstep(.72, .96, erupt);
  float shell = smoothstep(.45, 1., r);
  vec3 c = mix(ABYSS, VIOLET, smoothstep(.36, .72, cloud) * 1.25);
  c += VIOLET * strand * 1.3 + MAGENTA * vein * (.4 + .9 * shell);
  c += HOT * strand * vein * 1.3;
  float core = exp(-r * r * mix(24., 11., uCharge));
  c += HOT * core * (2.4 + 1.4 * uCharge + 2. * uSurge);
  return vec4(c, .55 + strand * .4 + vein * .4 + core * 2.5);
}

vec3 halo(vec2 q, float r, float a) {
  if (r < .8) return vec3(0.);
  float d = max(r - 1., 0.);
  // A hard photon ring, then the two parent colours still chasing each other around it.
  vec3 c = mix(MAGENTA, HOT, .35) * exp(-abs(r - 1.) * 34.) * 1.2;
  c += VIOLET * (.5 / (1. + d * d * 4.5)) * (.55 + .45 * uCharge);
  float wind = a + log(r) * 2.6 + uT * 1.9;
  float side = .5 + .5 * sin(wind);
  float streak = vol(vec3(cos(wind) * .3, sin(wind) * .3, log(r) * .5 + uT * .25)).b;
  vec3 parent = mix(vec3(.08, .3, 1.7), vec3(1.8, .05, .22), side);
  parent = mix(parent, MAGENTA, .25 + .45 * uCharge);
  c += parent * smoothstep(.5, .95, streak) * exp(-d * 1.15) * smoothstep(1., 1.1, r);
  float ray = vol(vec3(q / r * .75, uT * .13)).r;
  c += MAGENTA * smoothstep(.55, .8, ray) * exp(-d * .9) * .5 * uCharge;
  return c;
}`
