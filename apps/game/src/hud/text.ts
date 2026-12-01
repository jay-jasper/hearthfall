// Every line the HUD shows, in one table (Simplified Chinese only for the MVP; see mvp-plan §1.2).

import type { MobKind, Note, PropKind, Verb } from '@hearthfall/sim';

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
  pot: '咕嘟锅：选四样食材下锅',
  potBusy: '锅里还在咕嘟，等一会儿',
  noFire: '要靠近一堆烧着的火',
  notFood: '这个不能吃',
  notRoastable: '这个不能烤',
  needFour: '要放满四样食材',
  notIngredient: '这个不能下锅',
  mistWarn: '夜雾围上来了……快回到火光里',
  mistPushed: '夜雾把小灯送回了火边，掉了些东西在原地',
  ghost: '小灯正飘回火边……',
  over: '这一局结束了',
  stale: '有点不新鲜了',
  burrow: '跳跳兔的洞。兔子受惊会钻进去',
  nest: '丝团巢：夜爬虫的窝。白天靠近也会被咬',
  noTarget: '附近没有能打的生物',
  frost: '霜季来了：夜里很冷，戴上围巾、守着火',
  freezing: '冻得发抖，在掉血……快去火边，或者戴上围巾',
  sleepDay: '天还亮着，黄昏以后才能睡',
  needMat: '要有睡草席才能睡（手作台：干草 6、绳子 1）',
  needFire: '要在营火的光里才能睡',
  tooScary: '附近有要咬人的生物，睡不着',
  wokeMorning: '天亮了，小灯伸了个懒腰',
  wokeFire: '火快灭了，小灯被冷醒了',
  wokeCold: '太冷了，小灯醒了过来',
  wokeHungry: '饿醒了',
  wokeHurt: '被咬醒了！',
  nearHome: '离兔子洞或丝团巢太近了（要隔 3 格）',
  oneHut: '岛上已经有一座小屋了',
  cantDismantle: '这个拆不了',
  hutLived: '栗子住在里面，不能拆',
  tooFar: '离储物箱太远了',
  chestFull: '储物箱满了',
  fence: '木栅栏：一根根挨着放就连成墙。右键拆掉',
  hut: '小屋：黄昏后站在门口按 Z 进屋睡觉（不用草席）。右键拆掉',
  noVillager: '还没有邻居',
  villagerHome: '栗子在屋里歇着呢',
  givenToday: '栗子：「今天已经收过你的礼物啦，明天再说吧！」',
  cantGive: '这个不适合当礼物',
};

export const MOB_NAME: Record<MobKind, string> = {
  rabbit: '跳跳兔',
  boar: '刺背猪',
  crawler: '夜爬虫',
};

export const VERB: Record<Verb, string> = {
  chop: '砍',
  mine: '敲',
  pick: '采',
  gather: '捡',
  fuel: '添柴',
  place: '放下',
  roast: '烤',
  cook: '下锅',
  collect: '盛出',
  attack: '攻击',
  wreck: '拆',
  dismantle: '拆掉',
  open: '打开',
  talk: '聊天',
  give: '送礼',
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
  pot: '咕嘟锅',
  clam: '蛤蜊',
  drop: '掉落的包袱',
  burrow: '兔子洞',
  nest: '丝团巢',
  trap: '草绳套',
  chest: '储物箱',
  fence: '木栅栏',
  hut: '小屋',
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
  if (kind === 'clam') return '捡蛤蜊';
  if (kind === 'drop') return '捡回包袱';
  if (kind === 'burrow' && verb === 'wreck') return '填平兔子洞（兔子会搬走）';
  if (kind === 'nest' && verb === 'wreck') return '拆掉丝团巢（得丝线；会惊醒里面的夜爬虫！）';
  if (kind === 'trap' && verb === 'collect') return '取下套住的兔子（小肉）';
  if (kind === 'trap') return '收起草绳套';
  if (verb === 'collect') return '盛出做好的菜';
  if (kind === 'chest' && verb === 'open') return '打开储物箱';
  return VERB[verb];
}

export const HELP = 'WASD 走动 · 左键点东西采集/添柴、点生物攻击 · 空格 对最近的东西动手 · F 攻击最近的生物 · 1–0 用快捷栏（点食物就吃）· E 吃 · R 在火边烤 · Z 在火边或小屋门口睡觉 · 右键点（或 X）拆掉自己造的东西 · 点栗子聊天、送礼 · K 存档 · L 读档 · C 合成 · Esc 取消 · 右键拖动转镜头，滚轮远近';
