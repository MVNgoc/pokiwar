import { BOSSES, ELEMENTS, ENEMIES, RUN_LENGTH } from './constants'
import type { IconName } from '../components/Icon'
import type { Element, MapNode, NodeKind, RunMap, StageDef, StageRule } from './types'

type Rand = () => number
const pick = <T,>(arr: T[], rand: Rand): T => arr[Math.floor(rand() * arr.length)]

export const NODE_INFO: Record<NodeKind, { label: string; icon: IconName; desc: string }> = {
  normal: { label: 'Trận thường', icon: 'sword', desc: 'Đánh bại kẻ địch để nhận xu và vật phẩm' },
  elite: { label: 'Tinh anh', icon: 'skull', desc: 'Kẻ địch mạnh hơn: nhiều xu hơn, được chọn 2 phần thưởng' },
  rest: { label: 'Điểm nghỉ', icon: 'camp', desc: 'Hồi máu hoặc tu luyện nhận XP' },
  boss: { label: 'Boss', icon: 'crown', desc: 'Trận cuối của chuyến đi' },
  shop: { label: 'Cửa hàng', icon: 'bag', desc: 'Dùng xu mua vật phẩm, hồi máu, kinh nghiệm' },
  event: { label: 'Sự kiện', icon: 'question', desc: 'Một chuyện bất ngờ: lựa chọn có lợi, có rủi ro' },
  treasure: { label: 'Rương báu', icon: 'chest', desc: 'Nhận xu và chọn 1 vật phẩm miễn phí' },
}

/** Điểm dừng có đánh nhau */
export const isFight = (kind: NodeKind) => kind === 'normal' || kind === 'elite' || kind === 'boss'

export const RULE_INFO: Record<StageRule['type'], { label: string; icon: IconName }> = {
  limit: { label: 'Giới hạn lượt', icon: 'timer' },
  surge: { label: 'Cộng hưởng', icon: 'swirl' },
  swift: { label: 'Chớp nhoáng', icon: 'bolt' },
  rubble: { label: 'Đống đổ nát', icon: 'rock' },
  frost: { label: 'Băng giá', icon: 'snow' },
}

export function ruleText(rule: StageRule, elementLabel: (e: Element) => string): string {
  if (rule.type === 'limit') return `Quá ${rule.turns} lượt kẻ địch sẽ cuồng nộ`
  if (rule.type === 'surge') return `Ngọc ${elementLabel(rule.element!)} mạnh x1.5, hệ khác yếu đi`
  if (rule.type === 'rubble') return 'Bàn cờ có sẵn đá chắn đường'
  if (rule.type === 'frost') return 'Bàn cờ có sẵn ngọc bị đóng băng'
  return 'Đồng hồ lượt của bạn rút còn 7 giây'
}

function makeRule(kind: NodeKind, level: number, rand: Rand): StageRule | undefined {
  if (kind !== 'normal' && kind !== 'elite') return undefined
  if (level < 1.5 || rand() > 0.4) return undefined
  const types: StageRule['type'][] = kind === 'elite' ? ['surge', 'swift', 'rubble', 'frost'] : ['limit', 'surge', 'swift', 'rubble', 'frost']
  const type = pick(types, rand)
  if (type === 'limit') return { type, turns: 9 + Math.floor(rand() * 3) }
  if (type === 'surge') return { type, element: pick(ELEMENTS, rand) }
  return { type }
}

/** Chọn loại cho một ô ở tầng giữa (tỉ lệ theo tầng: tinh anh và điểm nghỉ chỉ xuất hiện từ tầng 3) */
function rollKind(layer: number, depth: number, rand: Rand, asc = 0): NodeKind {
  const table: [NodeKind, number][] = [
    ['normal', 45],
    ['event', 20],
    ['elite', layer >= 3 ? (asc >= 4 ? 28 : 15) : 0],
    ['shop', layer >= 2 ? 8 : 0],
    ['treasure', layer >= 2 ? 6 : 0],
    ['rest', layer >= 3 && layer <= depth - 4 ? 8 : 0],
  ]
  let r = rand() * table.reduce((a, [, w]) => a + w, 0)
  for (const [k, w] of table) {
    if ((r -= w) < 0) return k
  }
  return 'normal'
}

/**
 * Nối tầng `n` ô với tầng `m` ô: mỗi ô nối tới một dải ô liền kề ở tầng sau, các dải phủ kín tầng sau
 * và không cắt nhau. Thêm ngẫu nhiên vài lối rẽ phải khi không làm đường cắt nhau.
 */
function connect(n: number, m: number, rand: Rand): number[][] {
  const lo = (i: number) => Math.floor((i * m) / n)
  const hi = (i: number) => Math.max(lo(i), Math.ceil(((i + 1) * m) / n) - 1)
  const edges: number[][] = []
  for (let i = 0; i < n; i++) {
    const e: number[] = []
    for (let j = lo(i); j <= hi(i); j++) e.push(j)
    if (i < n - 1 && hi(i) + 1 < m && lo(i + 1) >= hi(i) + 1 && rand() < 0.4) e.push(hi(i) + 1)
    edges.push(e)
  }
  return edges
}

/**
 * Sinh bản đồ chuyến đi: tầng đầu một trận dễ, các tầng giữa 2-3 lối rẽ (trận, sự kiện, tinh anh,
 * cửa hàng, rương báu, điểm nghỉ), tầng áp chót chọn nghỉ hoặc mua sắm, tầng cuối là Boss.
 * Kẻ địch mạnh dần theo tầng (level 1 → 5) và hạn chế lặp lại. Bậc khó 4+ có nhiều Tinh anh hơn.
 */
export function buildMap(rand: Rand = Math.random, asc = 0): RunMap {
  const [lo, hi] = RUN_LENGTH
  const depth = lo + Math.floor(rand() * (hi - lo + 1))
  const kinds: NodeKind[][] = []
  for (let L = 0; L < depth; L++) {
    if (L === 0) kinds.push(['normal'])
    else if (L === depth - 1) kinds.push(['boss'])
    else if (L === depth - 2) kinds.push(['rest', 'shop'])
    else {
      const row = Array.from({ length: rand() < 0.5 ? 2 : 3 }, () => rollKind(L, depth, rand, asc))
      // mỗi tầng giữa có ít nhất một trận
      if (!row.some((k) => k === 'normal' || k === 'elite')) row[Math.floor(rand() * row.length)] = 'normal'
      kinds.push(row)
    }
  }
  // bảo đảm có rương báu và cửa hàng ở giữa đường
  const mid = Math.floor(depth / 2)
  const putOnce = (kind: NodeKind, layer: number) => {
    if (kinds.slice(1, depth - 2).some((row) => row.includes(kind))) return
    const row = kinds[layer]
    const slot = row.findIndex((k) => k === 'event' || k === 'rest')
    const fights = row.filter((k) => k === 'normal' || k === 'elite').length
    if (slot >= 0) row[slot] = kind
    else if (fights > 1) {
      let last = row.length - 1
      while (row[last] !== 'normal' && row[last] !== 'elite') last--
      row[last] = kind
    }
    else if (row.length < 4) row.push(kind)
  }
  putOnce('treasure', mid)
  putOnce('shop', Math.max(2, mid - 1))

  const used = new Set<string>()
  const map: RunMap = kinds.map((row, L) => {
    const progress = L / (depth - 1)
    const level = 1 + 4 * progress
    return row.map((kind): MapNode => {
      if (kind === 'boss') return { kind, level, enemy: pick(BOSSES, rand).id, next: [] }
      if (kind !== 'normal' && kind !== 'elite') return { kind, level, next: [] }
      const tier = kind === 'elite' ? (progress < 0.55 ? 2 : 3) : progress < 0.3 ? 1 : progress < 0.65 ? 2 : 3
      let pool = ENEMIES.filter((e) => e.tier === tier && !used.has(e.id))
      if (!pool.length) pool = ENEMIES.filter((e) => e.tier === tier)
      const enemy = pick(pool, rand).id
      used.add(enemy)
      return { kind, level, enemy, rule: makeRule(kind, level, rand), next: [] }
    })
  })
  for (let L = 0; L < depth - 1; L++) {
    const edges = connect(map[L].length, map[L + 1].length, rand)
    map[L].forEach((node, i) => (node.next = edges[i]))
  }
  return map
}

/** Bản đồ một đường thẳng từ danh sách điểm dừng (dùng cho test và chế độ chơi cố định). */
export const linearMap = (defs: StageDef[]): RunMap => defs.map((d, i) => [{ ...d, next: i < defs.length - 1 ? [0] : [] }])
