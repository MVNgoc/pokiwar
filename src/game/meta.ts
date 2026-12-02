/**
 * Tiến trình lâu dài giữa các ván: Tinh Thạch, mở khoá (pet, vật phẩm), nâng cấp khởi đầu, bậc khó,
 * sổ tay kẻ địch và thành tựu. Lưu trong localStorage; mọi thao tác an toàn khi storage bị chặn.
 */
import type { IconName } from '../components/Icon'
import { BALANCE, BOSSES, ENEMIES } from './constants'
import { prevDay } from './rng'
import type { BattleState, Element, Pet } from './types'

export interface DexEntry {
  seen: number
  beaten: number
  /** số lần đã thu phục */
  caught?: number
}

export interface MetaState {
  /** Tinh Thạch hiện có */
  shards: number
  /** các thứ đã mở khoá: 'gen3', 'relic:storm', … */
  unlocks: string[]
  /** cấp nâng cấp vĩnh viễn */
  upgrades: Record<string, number>
  /** bậc khó cao nhất đã mở (chọn được 0..ascension) */
  ascension: number
  dex: Record<string, DexEntry>
  achievements: string[]
  stats: { runs: number; wins: number; kills: number; winElements: Element[] }
  /** thử thách ngày: ngày gần nhất đã chơi, điểm cao nhất và số lần chơi trong ngày đó, chuỗi ngày thắng liên tiếp */
  daily: { day: string; best: number; attempts: number; won: boolean; streak: number; lastWin: string }
  /** Boss Rush: số Boss hạ được nhiều nhất trong một lần, số lần thắng */
  bossrush: { best: number; wins: number }
}

export const EMPTY_META: MetaState = {
  shards: 0,
  unlocks: [],
  upgrades: {},
  ascension: 0,
  dex: {},
  achievements: [],
  stats: { runs: 0, wins: 0, kills: 0, winElements: [] },
  daily: { day: '', best: 0, attempts: 0, won: false, streak: 0, lastWin: '' },
  bossrush: { best: 0, wins: 0 },
}

export const MAX_ASCENSION = 5

/** Hiệu ứng của từng bậc khó (cộng dồn: bậc 3 gồm cả bậc 1, 2, 3) */
export const ASCENSION: { level: number; text: string }[] = [
  { level: 1, text: 'Kẻ địch +10% máu' },
  { level: 2, text: 'Kẻ địch +10% sức mạnh' },
  { level: 3, text: 'Hồi máu sau trận giảm một nửa' },
  { level: 4, text: 'Tinh anh xuất hiện nhiều hơn, cửa hàng đắt hơn 25%' },
  { level: 5, text: 'Boss +25% máu và sức mạnh' },
]

/** Thế hệ pet phải mở khoá (giá Tinh Thạch); thế hệ 1-2 có sẵn */
export const GEN_COST: Record<number, number> = { 3: 60, 4: 90, 5: 120 }

/** Vật phẩm cơ chế phải mở khoá mới xuất hiện trong chuyến đi */
export const RELIC_COST: Record<string, number> = { powder: 40, thorns: 40, storm: 60 }

export interface Upgrade {
  id: string
  name: string
  icon: IconName
  /** mô tả theo cấp (cấp 1..max) */
  desc: (lv: number) => string
  costs: number[]
}

export const UPGRADES: Upgrade[] = [
  { id: 'purse', name: 'Túi Khởi Hành', icon: 'coin', desc: (lv) => `Bắt đầu chuyến đi với ${20 * lv} xu`, costs: [30, 50, 80] },
  { id: 'vigor', name: 'Thể Lực', icon: 'heart', desc: (lv) => `Máu tối đa +${5 * lv}%`, costs: [40, 70, 110] },
  { id: 'charm', name: 'Bùa Khởi Đầu', icon: 'star', desc: () => 'Bắt đầu với 1 vật phẩm ngẫu nhiên', costs: [100] },
]

export const upgradeLv = (m: MetaState, id: string) => m.upgrades[id] ?? 0

/** Thiết lập cho một chuyến đi, suy ra từ tiến trình lâu dài và bậc khó đã chọn */
export interface RunSetup {
  asc: number
  /** vật phẩm chưa mở khoá (không xuất hiện trong chuyến đi) */
  locked: string[]
  coins: number
  /** máu tối đa cộng thêm theo % */
  hpPct: number
  /** bắt đầu với một vật phẩm ngẫu nhiên */
  startRelic: boolean
  /** vật phẩm cho sẵn lúc bắt đầu (luật thử thách ngày) */
  relics?: string[]
  /** bắt đầu ở dạng tiến hóa này (Boss Rush: dạng cuối) */
  startForm?: number
}

export const NO_SETUP: RunSetup = { asc: 0, locked: [], coins: 0, hpPct: 0, startRelic: false }

export function runSetup(m: MetaState, asc: number): RunSetup {
  return {
    asc: Math.max(0, Math.min(asc, m.ascension)),
    locked: Object.keys(RELIC_COST).filter((id) => !m.unlocks.includes(`relic:${id}`)),
    coins: 20 * upgradeLv(m, 'purse'),
    hpPct: 0.05 * upgradeLv(m, 'vigor'),
    startRelic: upgradeLv(m, 'charm') > 0,
  }
}

export const genUnlocked = (m: MetaState, gen: number) => !GEN_COST[gen] || m.unlocks.includes(`gen${gen}`)

/** Pet chọn được: thế hệ đã mở, hoặc pet đã từng chơi trước khi có tính năng mở khoá */
export const petUnlocked = (m: MetaState, pet: Pet, playedBefore = false) => genUnlocked(m, pet.gen) || playedBefore

// ---- Mua bán ----

/** Trừ Tinh Thạch và thêm mục mở khoá; không đủ hoặc đã có thì giữ nguyên */
export function buyUnlock(m: MetaState, key: string, cost: number): MetaState {
  if (m.unlocks.includes(key) || m.shards < cost) return m
  return { ...m, shards: m.shards - cost, unlocks: [...m.unlocks, key] }
}

export function buyUpgrade(m: MetaState, id: string): MetaState {
  const up = UPGRADES.find((u) => u.id === id)
  const lv = upgradeLv(m, id)
  if (!up || lv >= up.costs.length || m.shards < up.costs[lv]) return m
  return { ...m, shards: m.shards - up.costs[lv], upgrades: { ...m.upgrades, [id]: lv + 1 } }
}

// ---- Kết thúc chuyến đi ----

export interface Achievement {
  id: string
  name: string
  desc: string
  icon: IconName
  reward: number
  check: (m: MetaState, run: BattleState, won: boolean) => boolean
}

export const DEX_IDS = [...ENEMIES, ...BOSSES].map((e) => e.id)
const BOSS_IDS = new Set(BOSSES.map((b) => b.id))
/** số Boss đã hạ trong chuyến đi */
export const bossKills = (run: BattleState) => run.tally.kills.filter((id) => BOSS_IDS.has(id)).length

/** Chuỗi ngày thắng thử thách còn hiệu lực tính tới ngày `today` (đứt nếu bỏ lỡ một ngày) */
export const dailyStreak = (m: MetaState, today: string) => (m.daily.lastWin === today || m.daily.lastWin === prevDay(today) ? m.daily.streak : 0)

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first-win', name: 'Khải Hoàn', desc: 'Thắng chuyến đi đầu tiên', icon: 'trophy', reward: 30, check: (_, __, won) => won },
  { id: 'hunter', name: 'Thợ Săn', desc: 'Hạ tổng cộng 50 kẻ địch', icon: 'sword', reward: 40, check: (m) => m.stats.kills >= 50 },
  { id: 'elites', name: 'Kẻ Thách Thức', desc: 'Hạ 3 Tinh anh trong một chuyến đi', icon: 'skull', reward: 30, check: (_, r) => r.tally.elites >= 3 },
  { id: 'combo', name: 'Bậc Thầy Combo', desc: 'Đạt combo x5', icon: 'link', reward: 25, check: (_, r) => r.tally.maxCombo >= 5 },
  { id: 'mega', name: 'Siêu Tiến Hóa', desc: 'Kích hoạt Mega', icon: 'star', reward: 20, check: (_, r) => r.tally.megas > 0 },
  { id: 'iron', name: 'Bất Khuất', desc: 'Thắng mà không dừng ở điểm nghỉ nào', icon: 'shield', reward: 40, check: (_, r, won) => won && r.tally.rests === 0 },
  { id: 'rich', name: 'Phú Hộ', desc: 'Kiếm được 200 xu trong một chuyến đi', icon: 'coin', reward: 25, check: (_, r) => r.tally.coins >= 200 },
  { id: 'asc3', name: 'Leo Đỉnh', desc: 'Thắng ở bậc khó 3', icon: 'peak', reward: 60, check: (_, r, won) => won && r.asc >= 3 },
  { id: 'asc5', name: 'Huyền Thoại', desc: 'Thắng ở bậc khó 5', icon: 'crown', reward: 120, check: (_, r, won) => won && r.asc >= 5 },
  { id: 'dex', name: 'Nhà Sưu Tầm', desc: 'Gặp mọi kẻ địch trong sổ tay', icon: 'book', reward: 60, check: (m) => DEX_IDS.every((id) => (m.dex[id]?.seen ?? 0) > 0) },
  { id: 'daily', name: 'Người Của Ngày', desc: 'Thắng một thử thách ngày', icon: 'timer', reward: 40, check: (_, r, won) => won && r.mode.kind === 'daily' },
  { id: 'streak3', name: 'Bền Bỉ', desc: 'Thắng thử thách ngày 3 ngày liên tiếp', icon: 'flame', reward: 60, check: (m) => m.daily.streak >= 3 },
  { id: 'bossrush', name: 'Sát Thủ Boss', desc: 'Thắng Boss Rush', icon: 'crown', reward: 80, check: (_, r, won) => won && r.mode.kind === 'bossrush' },
  { id: 'catch', name: 'Bạn Đồng Hành', desc: 'Thu phục một kẻ địch', icon: 'ball', reward: 25, check: (_, r) => r.tally.caught.length > 0 },
  { id: 'fullteam', name: 'Đủ Đội Hình', desc: `Thắng với đội đủ ${BALANCE.teamMax} pet`, icon: 'ball', reward: 50, check: (_, r, won) => won && r.team.length + 1 >= BALANCE.teamMax },
  { id: 'elements', name: 'Ngũ Hành Hợp Nhất', desc: 'Thắng với pet của cả 5 hệ trong đội (tính dồn qua các chuyến)', icon: 'swirl', reward: 80, check: (m) => m.stats.winElements.length >= 5 },
]

/** Tinh Thạch nhận khi kết thúc chuyến đi: theo tầng đã qua, kẻ địch đã hạ, chiến thắng; bậc khó nhân thêm */
export function shardReward(run: BattleState, won: boolean): number {
  const bosses = bossKills(run)
  const base = (run.stage - 1) * 2 + run.tally.kills.length + run.tally.elites * 3 + bosses * 5 + (won ? 25 : 0)
  return Math.round(base * (1 + 0.2 * run.asc))
}

export interface RunEnd {
  meta: MetaState
  /** Tinh Thạch nhận (gồm cả thưởng thành tựu) */
  gained: number
  /** id thành tựu mới đạt */
  achieved: string[]
  /** bậc khó vừa được mở (nếu có) */
  ascUnlocked?: number
}

/** Ghi nhận chuyến đi vừa kết thúc vào tiến trình lâu dài */
export function finishRun(m: MetaState, run: BattleState, won: boolean): RunEnd {
  const dex = { ...m.dex }
  for (const def of run.run) {
    if (!def.enemy) continue
    const e = dex[def.enemy] ?? { seen: 0, beaten: 0 }
    dex[def.enemy] = { ...e, seen: e.seen + 1 }
  }
  for (const id of run.tally.kills) {
    const e = dex[id] ?? { seen: 1, beaten: 0 }
    dex[id] = { ...e, beaten: e.beaten + 1 }
  }
  for (const id of run.tally.caught) {
    const e = dex[id] ?? { seen: 1, beaten: 1 }
    dex[id] = { ...e, caught: (e.caught ?? 0) + 1 }
  }
  // thắng: tính hệ của mọi pet trong đội (pet thu phục mang thêm hệ Kim, Thổ)
  const teamEls = [...new Set([run.pet.element, ...run.team.map((t) => t.pet.element)])]
  let meta: MetaState = {
    ...m,
    dex,
    stats: {
      runs: m.stats.runs + 1,
      wins: m.stats.wins + (won ? 1 : 0),
      kills: m.stats.kills + run.tally.kills.length,
      winElements: won ? [...new Set([...m.stats.winElements, ...teamEls])] : m.stats.winElements,
    },
  }
  // thử thách ngày: ghi điểm trong ngày, chuỗi ngày thắng; chỉ lần chơi đầu tiên trong ngày được Tinh Thạch
  let firstDaily = true
  if (run.mode.kind === 'daily' && run.mode.day) {
    const day = run.mode.day
    const d = m.daily.day === day ? m.daily : { ...m.daily, day, best: 0, attempts: 0, won: false }
    firstDaily = d.attempts === 0
    const newWin = won && !d.won
    const streak = newWin ? (m.daily.lastWin === prevDay(day) ? m.daily.streak + 1 : 1) : m.daily.streak
    meta = { ...meta, daily: { day, best: Math.max(d.best, run.score), attempts: d.attempts + 1, won: d.won || won, streak, lastWin: newWin ? day : m.daily.lastWin } }
  }
  if (run.mode.kind === 'bossrush') {
    const beaten = bossKills(run)
    meta = { ...meta, bossrush: { best: Math.max(m.bossrush.best, beaten), wins: m.bossrush.wins + (won ? 1 : 0) } }
  }
  let gained = firstDaily ? shardReward(run, won) : 0
  const achieved = ACHIEVEMENTS.filter((a) => !m.achievements.includes(a.id) && a.check(meta, run, won))
  gained += achieved.reduce((n, a) => n + a.reward, 0)
  const ascUnlocked = won && run.mode.kind !== 'daily' && run.asc >= m.ascension && m.ascension < MAX_ASCENSION ? m.ascension + 1 : undefined
  meta = { ...meta, shards: m.shards + gained, achievements: [...m.achievements, ...achieved.map((a) => a.id)], ascension: ascUnlocked ?? m.ascension }
  return { meta, gained, achieved: achieved.map((a) => a.id), ascUnlocked }
}

// ---- Lưu trữ ----

const KEY = 'linh-thu-xep-ngoc:meta'
type Store = Pick<Storage, 'getItem' | 'setItem'>
const defaultStore = (): Store | null => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

export function loadMeta(store: Store | null = defaultStore()): MetaState {
  try {
    const raw = JSON.parse(store?.getItem(KEY) ?? '{}') ?? {}
    return { ...EMPTY_META, ...raw, stats: { ...EMPTY_META.stats, ...raw.stats }, daily: { ...EMPTY_META.daily, ...raw.daily }, bossrush: { ...EMPTY_META.bossrush, ...raw.bossrush } }
  } catch {
    return EMPTY_META
  }
}

export function saveMeta(m: MetaState, store: Store | null = defaultStore()) {
  try {
    store?.setItem(KEY, JSON.stringify(m))
  } catch {
    /* bỏ qua: chế độ riêng tư hoặc hết dung lượng */
  }
}
