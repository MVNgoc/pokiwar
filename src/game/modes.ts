/**
 * Các chế độ chơi: Cổ điển (bản đồ ngẫu nhiên), Thử thách ngày (cả ngày cùng pet, bản đồ, luật; tạo từ ngày),
 * Boss Rush (4 Boss liên tiếp, pet bắt đầu ở dạng cuối).
 */
import type { IconName } from '../components/Icon'
import { createBattle } from './combat'
import { BOSSES, ELEMENTS, ELEMENT_INFO } from './constants'
import { NO_SETUP, runSetup, type MetaState, type RunSetup } from './meta'
import { PETS } from './pets'
import { RELICS } from './relics'
import { dayKey, hashStr, seeded } from './rng'
import { buildMap } from './run'
import type { BattleState, ModeKind, Pet, RunMap, StageRule } from './types'

type Rand = () => number

export const MODE_INFO: Record<ModeKind, { label: string; short: string; icon: IconName; desc: string }> = {
  classic: { label: 'Cổ điển', short: 'Cổ điển', icon: 'map', desc: 'Bản đồ ngẫu nhiên, tự chọn pet. Có nâng cấp và bậc khó.' },
  daily: { label: 'Thử thách ngày', short: 'Hằng ngày', icon: 'timer', desc: 'Cả ngày cùng pet, bản đồ và luật đặc biệt. Chỉ lần chơi đầu trong ngày được nhận Tinh Thạch.' },
  bossrush: { label: 'Boss Rush', short: 'Boss Rush', icon: 'crown', desc: '4 Boss liên tiếp, pet bắt đầu ở dạng cuối. Giữa các trận được nghỉ hoặc mua sắm.' },
}

/** Luật đặc biệt của thử thách ngày */
export interface DailyModifier {
  id: string
  name: string
  icon: IconName
  desc: (rand: Rand) => string
  /** sửa bản đồ / thiết lập; `rand` dùng chung seed nên mô tả và hiệu lực khớp nhau */
  apply: (map: RunMap, setup: RunSetup, rand: Rand) => { map: RunMap; setup: RunSetup }
}

const fights = (map: RunMap, rule: StageRule): RunMap =>
  map.map((row) => row.map((n) => (n.kind === 'normal' || n.kind === 'elite' ? { ...n, rule } : n)))
const pickEl = (rand: Rand) => ELEMENTS[Math.floor(rand() * ELEMENTS.length)]
const mechanics = (rand: Rand) => {
  const pool = RELICS.filter((r) => r.mechanic).map((r) => r.id)
  const a = pool.splice(Math.floor(rand() * pool.length), 1)[0]
  const b = pool[Math.floor(rand() * pool.length)]
  return [a, b]
}

export const DAILY_MODIFIERS: DailyModifier[] = [
  {
    id: 'surge',
    name: 'Ngày Cộng Hưởng',
    icon: 'swirl',
    desc: (r) => `Mọi trận: ngọc ${ELEMENT_INFO[pickEl(r)].label} mạnh x1.5, hệ khác yếu đi`,
    apply: (map, setup, r) => ({ map: fights(map, { type: 'surge', element: pickEl(r) }), setup }),
  },
  {
    id: 'frost',
    name: 'Ngày Băng Giá',
    icon: 'snow',
    desc: () => 'Mọi trận đều có ngọc bị đóng băng sẵn',
    apply: (map, setup) => ({ map: fights(map, { type: 'frost' }), setup }),
  },
  {
    id: 'swift',
    name: 'Ngày Chớp Nhoáng',
    icon: 'bolt',
    desc: () => 'Mọi trận: đồng hồ lượt của bạn chỉ còn 7 giây',
    apply: (map, setup) => ({ map: fights(map, { type: 'swift' }), setup }),
  },
  {
    id: 'rich',
    name: 'Ngày Phú Quý',
    icon: 'coin',
    desc: () => 'Bắt đầu với 150 xu, mua sắm thoả thích',
    apply: (map, setup) => ({ map, setup: { ...setup, coins: 150 } }),
  },
  {
    id: 'relics',
    name: 'Ngày Báu Vật',
    icon: 'chest',
    desc: (r) => `Bắt đầu với ${mechanics(r).map((id) => RELICS.find((x) => x.id === id)!.name).join(' và ')}`,
    apply: (map, setup, r) => ({ map, setup: { ...setup, relics: mechanics(r) } }),
  },
  {
    id: 'gauntlet',
    name: 'Ngày Đấu Trường',
    icon: 'skull',
    desc: () => 'Nhiều Tinh anh hơn, nhưng mỗi trận thắng hồi thêm 15% máu',
    apply: (_map, setup, r) => ({ map: buildMap(seeded(Math.floor(r() * 2 ** 32)), 4), setup: { ...setup, relics: [...(setup.relics ?? []), 'recover'] } }),
  },
]

/** Thông tin thử thách của một ngày: seed, pet, luật (chỉ phụ thuộc vào ngày) */
export function dailyInfo(day: string = dayKey()) {
  const seed = hashStr(`pokegem-daily|${day}`)
  const rand = seeded(seed)
  const pet = PETS[Math.floor(rand() * PETS.length)]
  const modifier = DAILY_MODIFIERS[Math.floor(rand() * DAILY_MODIFIERS.length)]
  const modSeed = Math.floor(rand() * 2 ** 32)
  const mapSeed = Math.floor(rand() * 2 ** 32)
  return { day, seed, pet, modifier, desc: modifier.desc(seeded(modSeed)), modSeed, mapSeed }
}

/** Cấp sức mạnh của 4 Boss (Boss chế độ cổ điển ở cấp 5, nhưng khi đó pet đã gom được nhiều vật phẩm) */
export const BOSS_RUSH_LEVELS = [2.8, 3.4, 4, 4.6]
/** Số vật phẩm thường ngẫu nhiên khi bắt đầu Boss Rush (bù cho việc không đi qua các tầng thường) */
export const BOSS_RUSH_RELICS = 3

/** Bản đồ Boss Rush: Boss → (nghỉ | cửa hàng) → Boss … 4 Boss theo thứ tự ngẫu nhiên, mạnh dần. */
export function bossRushMap(rand: Rand = Math.random): RunMap {
  const order = [...BOSSES].sort(() => rand() - 0.5)
  const levels = BOSS_RUSH_LEVELS
  const map: RunMap = []
  order.forEach((b, i) => {
    const last = i === order.length - 1
    map.push([{ kind: 'boss', level: levels[i], enemy: b.id, next: last ? [] : [0, 1] }])
    if (!last) map.push([{ kind: 'rest', level: levels[i], next: [0] }, { kind: 'shop', level: levels[i], next: [0] }])
  })
  return map
}

/** Tạo chuyến đi mới theo chế độ (cổ điển, thử thách ngày, Boss Rush). */
export function createRun(pet: Pet, kind: ModeKind, meta: MetaState, asc: number, day: string = dayKey()): BattleState {
  if (kind === 'daily') {
    const d = dailyInfo(day)
    const base = { ...NO_SETUP }
    const { map, setup } = d.modifier.apply(buildMap(seeded(d.mapSeed)), base, seeded(d.modSeed))
    return createBattle(d.pet, map, setup, seeded(d.seed), { kind: 'daily', day, modifier: d.modifier.id }, d.seed)
  }
  if (kind === 'bossrush') {
    const pool = RELICS.filter((r) => !r.mechanic).map((r) => r.id)
    const relics = Array.from({ length: BOSS_RUSH_RELICS }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0])
    return createBattle(pet, bossRushMap(), { ...runSetup(meta, asc), relics, startForm: pet.forms.length - 1 }, Math.random, { kind: 'bossrush' })
  }
  return createBattle(pet, undefined, runSetup(meta, asc))
}
