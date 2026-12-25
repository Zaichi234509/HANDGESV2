# HANDGESV2

Control Blue, Red and Hollow Purple with your hands, in the browser. A fan project inspired by Jujutsu Kaisen.

```bash
npm install
npm run dev       # http://localhost:5173
npm test
npm run build     # static site in dist/
```

Browsers only allow the camera on `localhost` or over HTTPS, so testing on a phone needs an HTTPS address.

| Gesture | Effect |
| --- | --- |
| Index finger | Blue. Hold to charge |
| Index and middle fingers | Red. Hold to charge |
| One finger on the left hand, two on the right, brought together | Hollow Purple |
| Push both hands toward the camera | Release a charged Hollow Purple |
| Fist | Cancel |
| Open palm | Idle |

Camera mode shows the live video with the ability effects anchored to your hands. Developer mode additionally shows hand landmarks and timings (off by default).

Without a camera: keys 1, 2 and 3 or the buttons, mouse or touch to steer, Space to release.
Other keys: M sound, F full screen, D developer mode (hand landmarks and timings, off by default).

Thresholds, hold times, cooldowns and distances are all in `src/config.ts`.

`@mediapipe/tasks-vision` is pinned to 0.10.35: version 1.0.0 contains a Google usage-logging endpoint that 0.10.35 does not.
