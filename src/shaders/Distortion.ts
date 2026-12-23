/**
 * Final image pass, merged into one shader with bloom:
 * space bends around the orbs, shockwaves ripple the frame, then colour is graded and tone-mapped.
 */
export const distortionFragment = /* glsl */ `
#define MAX_WAVES 4
// xy: screen uv, z: radius in screen heights, w: strength
uniform vec4 uOrbs[3];
// xy: screen uv, z: ring radius, w: strength
uniform vec4 uWaves[MAX_WAVES];
uniform vec3 uFlash;
uniform vec2 uFlashAt;
uniform float uBlur, uClock, uFringe;

vec2 bend(vec2 uv, vec4 orb, int kind) {
  vec2 d = uv - orb.xy;
  d.x *= aspect;
  float r = length(d) / max(orb.z, 1e-4);
  if (r > 9. || orb.w < .002) return vec2(0.);
  vec2 dir = d / max(length(d), 1e-5);
  float outside = smoothstep(.75, 1.3, r) * smoothstep(9., 3.2, r);
  vec2 o;
  if (kind == 0) {
    // Gravity lens: light is dragged around the mass.
    o = dir * .55 / (r * r) + vec2(-dir.y, dir.x) * .3 / (r * r);
  } else if (kind == 1) {
    // Pressure ripples travelling outward.
    o = -dir * sin(r * 5.5 - uClock * 11.) * .085 / (.35 + r * .5);
  } else {
    o = dir * .75 / (r * r) + vec2(-dir.y, dir.x) * .75 / (r * r + .3) + dir * sin(r * 4. - uClock * 8.) * .05 / r;
  }
  o *= orb.z * orb.w * outside;
  o.x /= aspect;
  return o;
}

void mainUv(inout vec2 uv) {
  vec2 o = vec2(0.);
  for (int i = 0; i < 3; i++) o += bend(uv, uOrbs[i], i);
  for (int i = 0; i < MAX_WAVES; i++) {
    vec4 w = uWaves[i];
    if (w.w < .001) continue;
    vec2 d = uv - w.xy;
    d.x *= aspect;
    float r = length(d);
    float band = (r - w.z) / (.035 + w.z * .16);
    float ring = exp(-band * band) * band;
    vec2 push = d / max(r, 1e-4) * ring * w.w * .06;
    push.x /= aspect;
    o -= push;
  }
  uv = clamp(uv + o, .001, .999);
}

// Irregular and new every frame, so it reads as film grain rather than a mesh.
float grain(float seed) {
  return fract(sin(dot(gl_FragCoord.xy + fract(uClock) * seed, vec2(12.9898, 78.233))) * 43758.5453);
}

void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec3 c = inputColor.rgb;
  vec2 fromCenter = uv - .5;

  if (uBlur > .003) {
    // Jittered start per pixel turns what would be ghost copies into fine grain.
    // Uses the real pixel position: uv is already bent here, and bent noise turns into moiré.
    float j = grain(17.);
    vec3 sum = vec3(0.);
    for (int i = 0; i < 12; i++) sum += min(texture2D(inputBuffer, uv - (uv - uFlashAt) * (float(i) + j) / 12. * uBlur * .24).rgb, vec3(6.));
    c = mix(c, c * .35 + sum / 12. * .8, min(uBlur * 1.6, 1.));
  }

  // Lens fringe, stronger toward the edges and when space is under stress.
  vec2 shift = fromCenter * dot(fromCenter, fromCenter) * uFringe;
  c.r += texture2D(inputBuffer, uv + shift).r - texture2D(inputBuffer, uv).r;
  c.b += texture2D(inputBuffer, uv - shift).b - texture2D(inputBuffer, uv).b;

  // Light bursts from its source instead of washing the frame evenly.
  vec2 fromFlash = (uv - uFlashAt) * vec2(aspect, 1.);
  c += uFlash * (.02 + 2.3 * exp(-length(fromFlash) * 3.4));
  float v = dot(fromCenter, fromCenter);
  c *= 1. - v * 1.05;

  // Exponential curve per channel: hot cores bleach to white while the falloff stays saturated.
  c = 1. - exp(-max(c, 0.) * 1.25);
  float luma = dot(c, vec3(.2126, .7152, .0722));
  c = mix(vec3(luma), c, 1.12);
  // Output is still linear here; the pass applies the sRGB transfer afterwards.
  c = max(c + (grain(61.) - .5) * .004, 0.);
  outputColor = vec4(c, 1.);
}`
