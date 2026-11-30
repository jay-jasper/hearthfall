import { DRAG_THRESHOLD_PX, createIslandView, type DayPart } from '@hearthfall/style';
import { wheelIntent } from './input/wheel';

const NAMES: Record<DayPart, string> = { day: '白天', dusk: '黄昏', night: '夜晚', dawn: '黎明' };

const canvas = document.querySelector<HTMLCanvasElement>('#view');
const button = document.querySelector<HTMLButtonElement>('#cycle');
const readout = document.querySelector<HTMLParagraphElement>('#readout');
if (!canvas || !button || !readout) throw new Error('页面缺了画布或按钮');

const view = createIslandView(canvas);
let pointer: { id: number; x: number; y: number; moved: number } | null = null;

canvas.addEventListener('contextmenu', (event) => event.preventDefault());
canvas.addEventListener('pointerdown', (event) => {
  if (event.button !== 2) return;
  pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: 0 };
  canvas.setPointerCapture(event.pointerId);
});
canvas.addEventListener('pointermove', (event) => {
  if (!pointer || event.pointerId !== pointer.id) return;
  pointer.moved += Math.hypot(event.movementX, event.movementY);
  view.drag(event.movementX, event.movementY);
});
const endPointer = (event: PointerEvent): void => {
  if (!pointer || event.pointerId !== pointer.id) return;
  if (pointer.moved < DRAG_THRESHOLD_PX) {
    // A right click is reserved. Nothing is bound to it in this milestone.
  }
  pointer = null;
};
canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('wheel', (event) => {
  event.preventDefault();
  const intent = wheelIntent(event.deltaX, event.deltaY, event.ctrlKey);
  if (intent.kind === 'zoom') view.zoom(intent.delta);
  else view.yawBy(intent.degrees);
}, { passive: false });

button.addEventListener('click', () => {
  view.cyclePart();
});

const frame = (now: number): void => {
  const stats = view.frame(now);
  const rate = stats.fps > 0 ? `${Math.round(stats.fps)} fps` : '…';
  readout.textContent = `${NAMES[stats.part]} · 可见分块 ${stats.visibleChunks}/${stats.chunkTotal} · ${rate}`;
  button.textContent = `昼夜：${NAMES[stats.part]}`;
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
