/**
 * Map a point in the complete camera image to the cropped screen image.
 * Both input and output coordinates are normalized, with y pointing down.
 * This is the same cover crop used by the video shader.
 */
export function projectVideoPoint(x: number, y: number, videoAspect: number, screenAspect: number) {
  const video = Number.isFinite(videoAspect) && videoAspect > 0 ? videoAspect : screenAspect
  const screen = Number.isFinite(screenAspect) && screenAspect > 0 ? screenAspect : video
  if (video > screen) {
    const width = video / screen
    return { x: (1 - width) / 2 + x * width, y }
  }
  const height = screen / video
  return { x, y: (1 - height) / 2 + y * height }
}
