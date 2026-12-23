/** Every tunable that affects feel or recognition lives here. */
export const CONFIG = {
  tracking: {
    maxHands: 2,
    /**
     * Lower than MediaPipe's 0.5 / 0.5 so the second hand, which Hollow Purple needs, is found sooner.
     * On 18 composited two-hand frames this finds 29 of 36 hands against 25 at the default. It does not
     * reject faces any better (both pairs mistook the same one for a hand); pose checks and hold times do that.
     */
    minDetectionConfidence: 0.15,
    minPresenceConfidence: 0.6,
    minTrackingConfidence: 0.5,
    /** Requested capture size. The model works on 192–224px crops, so more only costs latency. */
    width: 640,
    height: 480,
    /** One Euro filter: lower cutoff = steadier at rest, higher beta = snappier in motion. */
    smoothing: { minCutoff: 2.2, beta: 0.9, derivativeCutoff: 1 },
    /** A hand that vanishes for less than this keeps its last pose (motion blur, overlap). */
    lostGraceMs: 280,
    /** Second detection closer than this (in palm lengths) is the same hand seen twice. */
    duplicateDistance: 0.35,
  },
  gesture: {
    /** Confidence needed to start recognising a pose, and to keep it once recognised. */
    enter: 0.62,
    exit: 0.38,
    /** How long a pose must be held before it counts. */
    holdMs: { point: 180, two: 180, fist: 240, open: 280 },
    /** How long an ambiguous pose may last before the current one is dropped. */
    releaseMs: 320,
    /** Reject "one finger" / "two fingers" when the thumb is clearly raised as well. */
    strictThumb: true,
    /** Forward thrust: growth of apparent hand size (ln) within the window. 0.17 ≈ 19%, or 55 cm to 46 cm. */
    push: { windowMs: 450, threshold: 0.17 },
    /** Apparent hand size (image heights per metre) at far and near reach. */
    proximity: { far: 1.2, near: 3.8 },
  },
  ability: {
    chargeSeconds: { blue: 3, red: 3, purple: 3.4 },
    /** Charge at which each stage starts: activation, gathering, expansion, maximum. */
    stages: [0, 0.22, 0.6, 1] as const,
    cooldownSeconds: { blue: 1, red: 1, blueReleased: 3, redReleased: 3, purple: 6 },
    /** An orb outlives an unclear pose by this long. */
    lingerSeconds: 0.6,
    /** Distances between the two orbs, in palm lengths. */
    combineDistance: 2.7,
    splitDistance: 3.8,
    combineHoldSeconds: 0.18,
    combineMinCharge: 0.12,
    combineSeconds: 2.8,
    /** Hands that touch often merge into one detection. Fusion survives that. */
    oneHandLostSeconds: 2.5,
    bothHandsLostSeconds: 0.9,
    fusionFistSeconds: 0.35,
    releaseSeconds: 4.6,
    /** Blue is documented as left hand, Red as right. Accept the swap unless this is true. */
    strictHandedness: false,
  },
}

export type AbilityId = 'blue' | 'red' | 'purple'
