// Every line the HUD shows, in one table (Simplified Chinese only for the MVP; see mvp-plan §1.2).

import type { Note, PropKind, Verb } from '@hearthfall/sim';

export const NOTE: Record<Note, string> = {
  needAxe: '要先做一把斧头才能砍树',
  needPickaxe: '石堆旁的碎石捡完了，要用镐敲',
  bagFull: '背包满了',
  tooYoung: '树苗还小，等它长大',
  nothingLeft: '已经采过了，过些时候会再长',
  cantPlace: '这里放不下',
  needBench: '要站在手作台旁边才能做',
  missing: '材料不够',
  later: '后续阶段开放',
  blocked: '走不过去',
  noFuel: '没有能烧的东西（木头、树枝、干草、松果）',
  fireFull: '柴已经加满了',
  basketFull: '背篓里还有东西，先腾出来',
  bench: '站在手作台旁边，按 C 打开合成',
};

export const VERB: Record<Verb, string> = {
  chop: '砍',
  mine: '敲',
  pick: '采',
  gather: '捡',
  fuel: '添柴',
  place: '放下',
};

export const NAME: Record<PropKind, string> = {
  tree: '树',
  rock: '石堆',
  grass: '草丛',
  berry: '浆果丛',
  stump: '树桩',
  campfire: '营火',
  firepit: '石砌火坑',
  bench: '手作台',
};

/** What a verb on a prop gets you, for the hover hint. */
export function actionHint(kind: PropKind, verb: Verb, stage?: string): string {
  if (kind === 'tree' && verb === 'gather') return '捡树枝';
  if (kind === 'tree' && verb === 'chop') return stage === 'small' ? '砍小树（木头）' : '砍树（木头、松果）';
  if (kind === 'rock' && verb === 'gather') return '捡碎石（火石、石块）';
  if (kind === 'rock' && verb === 'mine') return '敲石堆（石块、火石）';
  if (kind === 'grass') return '拔干草';
  if (kind === 'berry') return '摘浆果';
  if (verb === 'fuel') return '添柴';
  return VERB[verb];
}

export const HELP = 'WASD 走动 · 左键点东西采集/添柴 · 空格 对最近的东西动手 · 1–0 用快捷栏 · C 合成 · Esc 取消 · 右键拖动转镜头，滚轮远近';
