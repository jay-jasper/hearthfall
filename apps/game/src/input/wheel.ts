/** How a wheel event steers the follow camera. Pure, so the gesture can be tested without a browser. */
export function wheelIntent(deltaX: number, deltaY: number, ctrlKey: boolean): { kind: 'zoom'; delta: number } | { kind: 'yaw'; degrees: number } {
  if (ctrlKey || Math.abs(deltaY) >= Math.abs(deltaX)) return { kind: 'zoom', delta: deltaY };
  return { kind: 'yaw', degrees: -deltaX * 0.08 };
}
