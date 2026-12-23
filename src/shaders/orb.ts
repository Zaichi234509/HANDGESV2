import { NOISE } from './common'

/** The orb is a camera-facing quad; the fragment shader marches through a unit sphere inside it. */
export const ORB_EXTENT = 5

export const orbVertex = /* glsl */ `
uniform float uRadius;
varying vec2 vQ;
void main() {
  vQ = position.xy * ${ORB_EXTENT.toFixed(1)};
  vec4 center = modelViewMatrix * vec4(0., 0., 0., 1.);
  center.xy += vQ * uRadius;
  gl_Position = projectionMatrix * center;
}`

/**
 * Shared scaffolding. Each ability supplies:
 *   vec4 body(vec3 p, float r)       — emission and density inside the sphere
 *   vec3 halo(vec2 q, float r, float a) — everything outside it
 */
export const orbFragment = (ability: string) => /* glsl */ `
precision highp float;
varying vec2 vQ;
uniform float uPresence, uCharge, uEnergy, uSurge, uT, uSteps;
${NOISE}
${ability}
void main() {
  // Forms from a point and collapses back to one.
  vec2 q = vQ / mix(.15, 1., smoothstep(0., .9, uPresence));
  float r = max(length(q), 1e-4);
  float edge = smoothstep(${ORB_EXTENT.toFixed(1)}, ${(ORB_EXTENT * 0.55).toFixed(2)}, length(vQ));
  if (edge <= 0.) discard;
  float a = atan(q.y, q.x + 1e-6);

  vec3 col = vec3(0.);
  float alpha = 0.;
  if (r < 1.) {
    float h = sqrt(max(1. - r * r, 0.));
    float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
    float dz = 2. * h / uSteps;
    for (float i = 0.; i < uSteps; i++) {
      vec3 p = vec3(q, h - (i + .5 + (jitter - .5) * min(1., uSteps / 14.)) * dz);
      vec4 s = body(p, length(p));
      float k = clamp(s.a * dz * 2.4, 0., 1.);
      col += (1. - alpha) * s.rgb * dz;
      alpha += (1. - alpha) * k;
    }
  }
  col += halo(q, r, a) * edge;
  float gain = uEnergy * smoothstep(0., .25, uPresence);
  gl_FragColor = vec4(min(col * gain, vec3(14.)), alpha * .85 * smoothstep(.1, .6, uPresence));
}`
