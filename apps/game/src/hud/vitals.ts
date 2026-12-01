// Three round dials for hunger, health and mood: a painted ring of colour that drains as the value
// falls, on the same paper and ink as the item icons. Low values pulse gently instead of flashing.

import { LOW_MOOD, MIST, TEMP, VITALS, type Game } from '@hearthfall/sim';

const INK = '#3a2f2a';

interface Dial {
  key: 'hunger' | 'health' | 'mood' | 'temp';
  name: string;
  color: string;
  low: number;
  icon: string;
}

const DIALS: Dial[] = [
  {
    key: 'hunger',
    name: '饱腹',
    color: '#d99a4e',
    low: 30,
    // a bowl with a wisp of steam
    icon: `<path d="M9 17 H23 Q22 25 16 25 Q10 25 9 17 Z" fill="#e9d2a6" stroke="${INK}" stroke-width="1.3" filter="url(#ink)"/><path d="M14 14 Q12 11 14 8 M18 14 Q16 11 18 8" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round" filter="url(#ink)"/>`,
  },
  {
    key: 'health',
    name: '生命',
    color: '#c95b4c',
    low: 40,
    icon: `<path d="M16 25 Q7 18 8 12.5 Q9 8.5 12.5 8.5 Q15 8.5 16 11 Q17 8.5 19.5 8.5 Q23 8.5 24 12.5 Q25 18 16 25 Z" fill="#e48b7c" stroke="${INK}" stroke-width="1.3" filter="url(#ink)"/>`,
  },
  {
    key: 'mood',
    name: '心情',
    color: '#7fa266',
    low: LOW_MOOD,
    // a little flower
    icon: `${[0, 72, 144, 216, 288].map((a) => `<ellipse cx="16" cy="11" rx="3" ry="4.2" transform="rotate(${a} 16 16)" fill="#f2d48a" stroke="${INK}" stroke-width="1" filter="url(#ink)"/>`).join('')}<circle cx="16" cy="16" r="3" fill="#e79a52" stroke="${INK}" stroke-width="1" filter="url(#ink)"/>`,
  },
  {
    // M4: body temperature, 0–70°.
    key: 'temp',
    name: '体温',
    color: '#6f9ec4',
    low: TEMP.freeze + 5,
    // a little thermometer
    icon: `<path d="M14 21 V8 Q14 5.5 16 5.5 Q18 5.5 18 8 V21 Q21 23 20 26 Q19 28.5 16 28.5 Q13 28.5 12 26 Q11 23 14 21 Z" fill="#f4efe4" stroke="${INK}" stroke-width="1.2" filter="url(#ink)"/><circle cx="16" cy="25" r="2.6" fill="#d96a54"/><path d="M16 23 V12" stroke="#d96a54" stroke-width="1.8" stroke-linecap="round"/>`,
  },
];

const MAX = { ...VITALS, temp: TEMP.max };

const R = 24;
const C = 2 * Math.PI * R;

export interface VitalsHud {
  update(game: Game): void;
}

export function createVitals(root: HTMLElement): VitalsHud {
  const box = document.createElement('div');
  box.id = 'vitals';
  box.innerHTML = DIALS.map(
    (d) => `<div class="dial" data-key="${d.key}" title="${d.name}">
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <circle cx="32" cy="32" r="${R}" fill="#fbf7ee" stroke="rgba(58,47,42,0.18)" stroke-width="7"/>
        <circle class="arc" cx="32" cy="32" r="${R}" fill="none" stroke="${d.color}" stroke-width="7" stroke-linecap="round"
          stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="0" transform="rotate(-90 32 32)" filter="url(#wash)" opacity="0.9"/>
        <circle cx="32" cy="32" r="${R + 4.5}" fill="none" stroke="${INK}" stroke-width="1.2" filter="url(#ink)" opacity="0.75"/>
        <circle cx="32" cy="32" r="${R - 4.5}" fill="none" stroke="${INK}" stroke-width="0.9" filter="url(#ink)" opacity="0.5"/>
        <g transform="translate(16 15)">${d.icon}</g>
      </svg>
      <span class="num"></span><span class="name">${d.name}</span>
    </div>`,
  ).join('') + '<div class="status"></div>';
  root.append(box);
  const arcs = DIALS.map((d) => box.querySelector<SVGCircleElement>(`.dial[data-key="${d.key}"] .arc`)!);
  const nums = DIALS.map((d) => box.querySelector<HTMLElement>(`.dial[data-key="${d.key}"] .num`)!);
  const dials = DIALS.map((d) => box.querySelector<HTMLElement>(`.dial[data-key="${d.key}"]`)!);
  const status = box.querySelector<HTMLElement>('.status')!;
  let sig = '';
  return {
    update(game) {
      const v = game.vitals;
      const vals = DIALS.map((d) => Math.round(d.key === 'temp' ? game.temp : v[d.key]));
      const st = game.over ? '这一局结束了' : game.ghost ? '小灯化作了一缕轻烟，正飘回火边' : game.mist >= MIST.warn - 1e-6 ? '夜雾围上来了'
        : game.temp < TEMP.freeze ? '冻得发抖，在掉血……快去火边' : game.mist > 0.5 ? '黑暗里有点冷……' : game.temp < TEMP.freeze + 5 ? '好冷……' : '';
      const s = `${vals.join(',')}|${st}`;
      if (s === sig) return;
      sig = s;
      DIALS.forEach((d, i) => {
        const frac = Math.max(0, Math.min(1, vals[i]! / MAX[d.key]));
        arcs[i]!.setAttribute('stroke-dashoffset', (C * (1 - frac)).toFixed(1));
        nums[i]!.textContent = d.key === 'temp' ? `${vals[i]}°` : String(vals[i]);
        dials[i]!.classList.toggle('low', vals[i]! <= d.low);
      });
      status.textContent = st;
      status.hidden = !st;
    },
  };
}
