import { Color, Data3DTexture, LinearFilter, RGBAFormat, RepeatWrapping, UnsignedByteType, Vector3 } from 'three'

/** Uniform objects shared by reference across every material, written once per frame. */
export const shared = {
  uTime: { value: 0 },
  uNoise: { value: null as Data3DTexture | null },
  /** Blue, Red, Purple (or whatever Purple has become: projectile, explosion). */
  uLightPos: { value: [new Vector3(), new Vector3(), new Vector3()] },
  uLightCol: { value: [new Color(0), new Color(0), new Color(0)] },
  /** Soft radius of each light. */
  uLightSize: { value: new Float32Array([0.5, 0.5, 0.5]) },
  uDim: { value: 0 },
}

const SIZE = 48

/**
 * A tiling 3D noise volume: R smooth fbm, G single octave, B ridged filaments, A cells.
 * One texture fetch replaces dozens of hash operations, which is what keeps this fast on phones.
 */
export function createNoiseTexture(): Data3DTexture {
  const lattice = (period: number, seed: number) => {
    const g = new Float32Array(period ** 3 * 3)
    let s = seed
    const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    for (let i = 0; i < period ** 3; i++) {
      const z = rnd() * 2 - 1, a = rnd() * Math.PI * 2, r = Math.sqrt(1 - z * z)
      g.set([Math.cos(a) * r, Math.sin(a) * r, z], i * 3)
    }
    return (x: number, y: number, z: number) => {
      x *= period; y *= period; z *= period
      const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z)
      const xf = x - xi, yf = y - yi, zf = z - zi
      const f = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
      const u = f(xf), v = f(yf), w = f(zf)
      let sum = 0
      for (let c = 0; c < 8; c++) {
        const dx = c & 1, dy = (c >> 1) & 1, dz = c >> 2
        const i = (((xi + dx) % period) + ((yi + dy) % period) * period + ((zi + dz) % period) * period * period) * 3
        const dot = g[i] * (xf - dx) + g[i + 1] * (yf - dy) + g[i + 2] * (zf - dz)
        sum += dot * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w)
      }
      return sum
    }
  }
  const n4 = lattice(4, 11), n8 = lattice(8, 23), n16 = lattice(16, 37)
  const r4 = lattice(4, 53), r8 = lattice(8, 71)
  const cells = Array.from({ length: 64 }, (_, i) => {
    const h = (k: number) => Math.abs(Math.sin(i * 127.1 + k * 311.7) * 43758.5453) % 1
    return [((i % 4) + h(1)) / 4, ((Math.floor(i / 4) % 4) + h(2)) / 4, (Math.floor(i / 16) + h(3)) / 4]
  })

  const data = new Uint8Array(SIZE ** 3 * 4)
  let o = 0
  for (let z = 0; z < SIZE; z++) for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const px = x / SIZE, py = y / SIZE, pz = z / SIZE
    const a = n4(px, py, pz), b = n8(px, py, pz), c = n16(px, py, pz)
    const ridge = 1 - Math.abs(r4(px, py, pz) * 1.5 + r8(px, py, pz) * 0.75) * 2.6
    let near = 1
    for (const p of cells) {
      let dx = Math.abs(px - p[0]), dy = Math.abs(py - p[1]), dz = Math.abs(pz - p[2])
      if (dx > 0.5) dx = 1 - dx
      if (dy > 0.5) dy = 1 - dy
      if (dz > 0.5) dz = 1 - dz
      const d = dx * dx + dy * dy + dz * dz
      if (d < near) near = d
    }
    data[o++] = Math.max(0, Math.min(255, (0.5 + a * 0.62 + b * 0.32 + c * 0.17) * 255))
    data[o++] = Math.max(0, Math.min(255, (0.5 + b * 0.85) * 255))
    data[o++] = Math.max(0, Math.min(255, ridge * 255))
    data[o++] = Math.max(0, Math.min(255, (1 - Math.sqrt(near) * 4) * 255))
  }
  const texture = new Data3DTexture(data, SIZE, SIZE, SIZE)
  texture.format = RGBAFormat
  texture.type = UnsignedByteType
  texture.minFilter = texture.magFilter = LinearFilter
  texture.wrapS = texture.wrapT = texture.wrapR = RepeatWrapping
  texture.unpackAlignment = 1
  texture.needsUpdate = true
  return texture
}

export const NOISE = /* glsl */ `
uniform highp sampler3D uNoise;
uniform float uTime;
vec4 vol(vec3 p) { return texture(uNoise, p); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float hash1(float n) { return fract(sin(n * 127.1) * 43758.5453); }
vec3 hash3(float n) { return fract(sin(vec3(n, n + 17.3, n + 41.7) * vec3(127.1, 311.7, 74.7)) * 43758.5453); }
vec3 onSphere(vec2 h) { float z = h.x * 2. - 1., a = h.y * 6.2831853, r = sqrt(max(0., 1. - z * z)); return vec3(cos(a) * r, sin(a) * r, z); }
`

/** Light received from the orbs. Everything in the environment is lit by the abilities. */
export const LIGHTS = /* glsl */ `
uniform vec3 uLightPos[3];
uniform vec3 uLightCol[3];
uniform float uLightSize[3];
uniform float uDim;
const vec3 FOG = vec3(.0085, .0065, .024);

vec3 orbLight(vec3 p, vec3 n) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < 3; i++) {
    vec3 d = uLightPos[i] - p;
    float dist2 = dot(d, d);
    float s = uLightSize[i];
    float lambert = max(dot(n, d) / sqrt(dist2 + 1e-4) * .85 + .15, 0.);
    // Two soft steps on top of the falloff give the light an inked, cel-like edge.
    float toon = lambert * .45 + .55 * smoothstep(.12, .3, lambert);
    sum += uLightCol[i] * toon / (1. + dist2 / (4. * s * s + 1.5));
  }
  return sum;
}
/** Glow of the orbs in fog around a point, with no surface involved. */
vec3 fogLight(vec3 p, float tight) {
  vec3 sum = vec3(0.);
  for (int i = 0; i < 3; i++) {
    vec3 d = uLightPos[i] - p;
    sum += uLightCol[i] / (1. + dot(d, d) * tight / (uLightSize[i] * uLightSize[i] * 4. + 1.));
  }
  return sum;
}
`
