// The start card (two toggles: hardcore and permadeath) and the card when a permadeath run ends.

import type { GameOptions } from '@hearthfall/sim';

export function showStart(root: HTMLElement, onStart: (options: GameOptions) => void, saved?: { day: number; onContinue: () => void } | null): void {
  const card = document.createElement('div');
  card.id = 'start';
  card.innerHTML = `<div class="card">
    <h1>炉火岛</h1>
    <p>小灯醒在一座安静的小岛上。白天采集、做工具、生火；夜里要待在火光里——<br/>黑暗里的夜雾会把她送回火边，还会弄丢些东西。</p>
    <label><input type="checkbox" name="hardcore"/> 困难模式 <small>夜雾不再送她回去，而是一点点伤她</small></label>
    <label><input type="checkbox" name="permadeath"/> 永久死亡 <small>倒下就结束，不会化作轻烟回到火边</small></label>
    <div class="buttons">${saved ? `<button type="button" class="continue">继续 · 第 ${saved.day} 天</button>` : ''}<button type="button" class="go">${saved ? '重新开始' : '开始'}</button></div>
  </div>`;
  root.append(card);
  card.querySelector('.go')!.addEventListener('click', () => {
    const hardcore = card.querySelector<HTMLInputElement>('input[name=hardcore]')!.checked;
    const permadeath = card.querySelector<HTMLInputElement>('input[name=permadeath]')!.checked;
    card.remove();
    onStart({ hardcore, permadeath });
  });
  card.querySelector('.continue')?.addEventListener('click', () => {
    card.remove();
    saved!.onContinue();
  });
}

export function showOver(root: HTMLElement, day: number): void {
  if (document.getElementById('over')) return;
  const card = document.createElement('div');
  card.id = 'over';
  card.innerHTML = `<div class="card"><h1>炉火熄了</h1><p>小灯在第 ${day} 天倒下了。</p><button type="button">再来一次</button></div>`;
  root.append(card);
  card.querySelector('button')!.addEventListener('click', () => location.reload());
}
