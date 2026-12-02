import { BALANCE, COUNTER, ENEMIES, enemyDef } from './constants'
import { EVENTS, eventOf, type Outcome } from './events'
import { RELICS, countRelic, maxStack, relicOf } from './relics'
import { buildMap, isFight, linearMap } from './run'
import { NO_SETUP, type RunSetup } from './meta'
import { hashStr, seeded } from './rng'
import { benchGainXp, benchHeal, memberFromEnemy, secondSkill, swapIn, teamSize } from './team'
import type { Ailment, BattleState, Combatant, Element, EnemyState, EnemyTrait, FloatEvent, GemCounts, Pet, PetForm, RunMap, RunMode, ShopItem, Side, Skill, Special, StageDef, StageRule } from './types'

export interface Result {
  state: BattleState
  events: FloatEvent[]
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))
export const otherSide = (s: Side): Side => (s === 'player' ? 'enemy' : 'player')

/** Hệ số sát thương khi `attacker` đánh `defender` (tương khắc ngũ hành). */
export function matchup(attacker: Element, defender: Element): number {
  if (COUNTER[attacker] === defender) return BALANCE.advantage
  if (COUNTER[defender] === attacker) return BALANCE.disadvantage
  return 1
}

/** Hệ số tương khắc của `side` đánh bên kia. Boss vô hệ nên luôn là 1. */
export function sideMatchup(s: BattleState, side: Side): number {
  if (s.enemy.boss) return 1
  return side === 'player' ? matchup(s.pet.element, s.enemy.element) : matchup(s.enemy.element, s.pet.element)
}

const matchupEvent = (side: Side, mult: number): FloatEvent[] =>
  mult > 1 ? [{ side, text: 'Khắc chế!', kind: 'combo' }] : mult < 1 ? [{ side, text: 'Bị kháng', kind: 'shield' }] : []

const TRAIT_ORDER: EnemyTrait[] = ['armor', 'regen', 'frenzy']

/** Tạo kẻ địch cho một điểm dừng (độ khó theo `level`, nhân hệ số riêng từng loài, Boss và Tinh anh mạnh hơn). */
export function createEnemy(def: StageDef, asc = 0): EnemyState {
  const base = enemyDef(def.enemy!)
  const boss = def.kind === 'boss'
  const elite = def.kind === 'elite'
  // bậc khó: +10% máu (bậc 1), +10% sức mạnh (bậc 2), Boss +25% (bậc 5)
  const ascHp = (asc >= 1 ? 1.1 : 1) * (boss && asc >= 5 ? 1.25 : 1)
  const ascPow = (asc >= 2 ? 1.1 : 1) * (boss && asc >= 5 ? 1.25 : 1)
  const bossMul = (boss ? BALANCE.bossPower : 1) * ascPow
  const eliteMul = elite ? BALANCE.elitePower : 1
  const L = def.level - 1
  const maxHp = Math.round((BALANCE.enemyHp + L * BALANCE.enemyHpStep) * base.hp * (boss ? BALANCE.bossHp : 1) * (elite ? BALANCE.eliteHp : 1) * ascHp)
  const traits = [...base.traits]
  if (elite) {
    const extra = TRAIT_ORDER.find((t) => !traits.includes(t))
    if (extra) traits.push(extra)
  }
  return {
    id: base.id,
    name: boss ? `${base.name} (Boss)` : elite ? `${base.name} Tinh Anh` : base.name,
    emoji: base.emoji,
    element: base.element,
    boss,
    elite,
    hp: maxHp,
    maxHp,
    rage: 0,
    maxRage: BALANCE.maxRage,
    shield: 0,
    power: (BALANCE.enemyPower + L * BALANCE.enemyPowerStep) * base.power * bossMul * eliteMul,
    skill: { name: base.skill, effect: base.effect, hazard: base.hazard, damage: Math.round((BALANCE.enemySkillDamage + L * BALANCE.enemySkillStep) * base.skillMul * bossMul * eliteMul) },
    stunned: false,
    mistake: boss ? BALANCE.enemyMistakeMin : Math.max(BALANCE.enemyMistakeMin, BALANCE.enemyMistake - L * BALANCE.enemyMistakeStep),
    traits,
    windupNeed: base.windup,
    winding: 0,
    windupDmg: 0,
    enraged: false,
    rageLock: 0,
    form: 0,
    xp: 0,
    evoIds: base.evo ?? [],
  }
}

export const stageDef = (s: BattleState): StageDef => s.run[s.stage - 1]
export const stageRule = (s: BattleState): StageRule | undefined => stageDef(s)?.rule
const relicN = (s: BattleState, id: string) => countRelic(s.relics, id)

/** Thời gian của một lượt (ms): luật Chớp Nhoáng rút ngắn lượt của pet, Đồng Hồ Cát kéo dài thêm. */
export function turnTime(s: BattleState, side: Side): number {
  if (side === 'enemy') return BALANCE.turnMs
  const base = stageRule(s)?.type === 'swift' ? BALANCE.swiftMs : BALANCE.turnMs
  return base + relicN(s, 'clock') * 3000
}

/** Dạng tiến hóa hiện tại của pet (tên, chỉ số, chiêu). */
export const currentForm = (s: BattleState): PetForm => s.pet.forms[s.form]

/** XP cần tích lũy (tổng) để lên dạng kế tiếp; null nếu đã ở dạng cuối. */
export const nextEvolveXp = (s: BattleState): number | null => (s.form < s.pet.forms.length - 1 ? BALANCE.evolveXp[s.form] : null)

/**
 * Cộng XP cho pet; đủ mốc thì tiến hóa ngay (có thể liên tiếp nhiều dạng): đổi tên, tăng máu tối đa
 * và sức mạnh, hồi một phần máu. Chiêu mới dùng được từ lần tung kế tiếp.
 */
export function gainXp(s: BattleState, amount: number): Result {
  if (amount <= 0) return { state: s, events: [] }
  amount *= 1 + 0.3 * relicN(s, 'sage')
  let state: BattleState = { ...s, xp: s.xp + amount }
  const events: FloatEvent[] = [{ side: 'player', text: `+${Math.round(amount)} XP`, kind: 'xp' }]
  for (let t = nextEvolveXp(state); t !== null && state.xp >= t; t = nextEvolveXp(state)) {
    const form = state.pet.forms[state.form + 1]
    const maxHp = form.maxHp + state.bonusHp
    const gainedHp = maxHp - state.player.maxHp
    const hp = Math.min(maxHp, state.player.hp + gainedHp + Math.round(form.maxHp * BALANCE.evolveHeal))
    state = { ...state, form: state.form + 1, player: { ...state.player, name: form.name, maxHp, hp, power: form.power, rageMul: form.rageMul } }
    events.push({ side: 'player', text: `Tiến hóa! ${form.name}`, kind: 'combo' })
  }
  return { state, events }
}

/** Tạo ván mới trên một bản đồ (hoặc một danh sách điểm dừng đi thẳng). Tầng đầu luôn là một trận. */
/**
 * Bộ số ngẫu nhiên cho một quyết định trong chuyến đi. Có seed (thử thách ngày) thì suy ra từ seed và
 * trạng thái hiện tại, nên cùng lựa chọn sẽ cho cùng phần thưởng, cửa hàng, sự kiện; không có thì Math.random.
 */
export function stateRand(s: BattleState): () => number {
  if (s.seed == null) return Math.random
  return seeded(hashStr(`${s.seed}|${s.stage}|${s.path.join('.')}|${s.relics.join(',')}|${s.picks}|${s.coins}|${s.status}|${s.event?.id ?? ''}`))
}

export function createBattle(pet: Pet, plan?: RunMap | StageDef[], setup: RunSetup = NO_SETUP, rand: () => number = Math.random, mode: RunMode = { kind: 'classic' }, seed?: number): BattleState {
  const p = plan ?? buildMap(rand, setup.asc)
  const map: RunMap = Array.isArray(p[0]) ? (p as RunMap) : linearMap(p as StageDef[])
  const first = map[0][0]
  const maxHp = Math.round(pet.maxHp * (1 + setup.hpPct))
  const s: BattleState = {
    pet,
    form: 0,
    xp: 0,
    map,
    path: [0],
    run: [first],
    stage: 1,
    coins: setup.coins,
    shop: [],
    asc: setup.asc,
    mode,
    seed,
    locked: setup.locked,
    tally: { kills: [], elites: 0, maxCombo: 0, megas: 0, rests: 0, coins: 0, caught: [] },
    status: 'playing',
    score: 0,
    relics: [],
    offer: [],
    picks: 0,
    bonusHp: maxHp - pet.maxHp,
    ailments: { poison: 0, seal: 0, weaken: 0 },
    mega: 0,
    megaUsed: false,
    stageTurns: 0,
    turn: 'player',
    turnLeft: BALANCE.turnMs,
    turnNo: 1,
    player: {
      name: pet.name,
      emoji: pet.emoji,
      element: pet.element,
      hp: maxHp,
      maxHp,
      rage: 0,
      maxRage: BALANCE.maxRage,
      shield: 0,
      power: pet.power,
      rageMul: pet.rageMul,
    },
    enemy: createEnemy(first, setup.asc),
    team: [],
    balls: BALANCE.startBalls,
  }
  let started = setup.startRelic ? grantRelic(s, relicPool(s, rand).find((id) => !relicOf(id)?.mechanic) ?? 'ember') : s
  for (const id of setup.relics ?? []) started = grantRelic(started, id)
  // bắt đầu ở dạng tiến hóa cho sẵn (Boss Rush: dạng cuối)
  if (setup.startForm) {
    // tiến hóa bằng đúng mốc XP (bỏ qua Trí Giả), máu đầy theo dạng mới
    const evolved = gainXp({ ...started, relics: [] }, BALANCE.evolveXp[setup.startForm - 1]).state
    started = { ...evolved, relics: started.relics, player: { ...evolved.player, hp: evolved.player.maxHp } }
  }
  return { ...started, turnLeft: turnTime(started, 'player') }
}

/** Các lối đi (chỉ số ô ở tầng kế tiếp) từ ô đang đứng. */
export const nextOptions = (s: BattleState): number[] => s.map[s.stage - 1]?.[s.path[s.stage - 1]]?.next ?? []

/**
 * Rời điểm dừng hiện tại. Vừa thắng trận thì hồi một phần máu. Chỉ có một lối đi thì vào thẳng,
 * có nhiều lối thì mở bản đồ cho người chơi chọn (status 'map').
 */
export function nextStage(s: BattleState, rand: () => number = stateRand(s)): BattleState {
  const cur = stageDef(s)
  const pct = cur && isFight(cur.kind) ? BALANCE.stageHeal * (s.asc >= 3 ? 0.5 : 1) + 0.15 * relicN(s, 'recover') : 0
  const heal = Math.round(s.player.maxHp * pct)
  const state: BattleState = {
    ...s,
    // hồi sau trận: cả đội còn đứng được hồi máu, pet đã gục thì không (phải nghỉ hoặc dùng bình máu)
    team: pct > 0 ? s.team.map((m) => (m.hp > 0 ? benchHeal(m, pct) : m)) : s.team,
    offer: [],
    picks: 0,
    shop: [],
    event: undefined,
    mega: 0,
    megaUsed: false,
    player: { ...s.player, hp: Math.min(s.player.maxHp, s.player.hp + heal) },
  }
  const options = nextOptions(state)
  if (options.length === 1) return enterNode(state, options[0], rand)
  return { ...state, status: 'map' }
}

/** Trên bản đồ: chọn lối đi sang tầng kế tiếp. */
export function chooseNode(s: BattleState, idx: number, rand: () => number = stateRand(s)): BattleState {
  if (s.status !== 'map' || !nextOptions(s).includes(idx)) return s
  return enterNode(s, idx, rand)
}

function enterNode(s: BattleState, idx: number, rand: () => number): BattleState {
  const node = s.map[s.stage][idx]
  const def: StageDef = { kind: node.kind, level: node.level, enemy: node.enemy, rule: node.rule }
  const base: BattleState = { ...s, path: [...s.path, idx], run: [...s.run, def], stage: s.stage + 1, stageTurns: 0, turn: 'player', turnNo: s.turnNo + 1 }
  if (node.kind === 'rest') return { ...base, status: 'rest' }
  if (node.kind === 'treasure') return { ...base, status: 'treasure' }
  if (node.kind === 'shop') return { ...base, status: 'shop', shop: makeShop(base, rand) }
  if (node.kind === 'event') return { ...base, status: 'event', event: { id: EVENTS[Math.floor(rand() * EVENTS.length)].id } }
  return startFight(base, def)
}

/** Vào trận: kẻ địch mới, xoá hiệu ứng xấu và giáp, Tia Lửa Khởi Nộ nạp sẵn Nộ, đồng hồ lượt mới. */
function startFight(s: BattleState, def: StageDef): BattleState {
  const rage = Math.max(s.player.rage, 35 * Math.min(1, relicN(s, 'spark')))
  const next: BattleState = {
    ...s,
    status: 'playing',
    mega: 0,
    megaUsed: false,
    stageTurns: 0,
    turn: 'player',
    player: { ...s.player, rage, shield: 0 },
    ailments: { poison: 0, seal: 0, weaken: 0 },
    enemy: createEnemy(def, s.asc),
  }
  return { ...next, turnLeft: turnTime(next, 'player') }
}

/** Xu nhận khi thắng một trận (Túi Vàng cộng thêm). */
export function coinReward(s: BattleState): number {
  const def = stageDef(s)
  if (!def) return 0
  // Boss giữa đường (Boss Rush) cho nhiều xu; Boss cuối thì chuyến đi đã kết thúc
  const kindBase = def.kind === 'boss' ? Math.round(BALANCE.coinElite * 1.5) : def.kind === 'elite' ? BALANCE.coinElite : BALANCE.coinNormal
  const base = kindBase + Math.round((def.level - 1) * BALANCE.coinStep)
  return withGreed(s, base)
}
const withGreed = (s: BattleState, n: number) => Math.round(n * (1 + 0.4 * relicN(s, 'greed')))

/** Thiết lập cho bàn cờ theo vật phẩm: Lõi Sấm đổi ngọc đặc biệt khi xếp 4. */
export const boardOpts = (s: BattleState): { fourSpecial: Special } => ({ fourSpecial: relicN(s, 'storm') > 0 ? 'lightning' : 'bomb' })
/** Số Bom đặt sẵn đầu trận (Thùng Thuốc Nổ). */
export const startBombs = (s: BattleState) => relicN(s, 'powder')

// ---- Phần thưởng sau trận và điểm nghỉ ----

/** Vật phẩm còn nhận thêm được, xáo trộn ngẫu nhiên. */
function relicPool(s: BattleState, rand: () => number): string[] {
  const pool = RELICS.filter((r) => relicN(s, r.id) < maxStack(r.id) && !s.locked.includes(r.id)).map((r) => r.id)
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[pool[i], pool[j]] = [pool[j], pool[i]]
  }
  return pool
}

function makeOffer(s: BattleState, rand: () => number): string[] {
  return [...relicPool(s, rand).slice(0, 3), 'heal']
}

/** Nhận một vật phẩm (Sinh Mệnh tăng máu tối đa ngay, Bùa Hộ Mệnh giải phong ấn và suy yếu). */
function grantRelic(s: BattleState, id: string): BattleState {
  let state: BattleState = { ...s, relics: [...s.relics, id] }
  if (id === 'vitality') {
    const bonus = Math.round(s.pet.forms[s.form].maxHp * 0.15)
    state = { ...state, bonusHp: s.bonusHp + bonus, player: { ...s.player, maxHp: s.player.maxHp + bonus, hp: s.player.hp + bonus } }
    // cả đội cùng hưởng (pet đã gục chỉ tăng máu tối đa)
    state.team = state.team.map((m) => {
      const b = Math.round(m.pet.forms[m.form].maxHp * 0.15)
      return { ...m, bonusHp: m.bonusHp + b, maxHp: m.maxHp + b, hp: m.hp > 0 ? m.hp + b : 0 }
    })
  }
  if (id === 'ward') state = { ...state, ailments: { ...state.ailments, seal: 0, weaken: 0 } }
  return state
}

/** Hồi (hoặc mất, `pct` < 0) máu theo % máu tối đa. Hồi máu ngoài trận hồi cả đội, kể cả pet đã gục. */
const healBy = (s: BattleState, pct: number): BattleState => ({
  ...s,
  team: pct > 0 ? s.team.map((m) => benchHeal(m, pct)) : s.team,
  player: { ...s.player, hp: Math.max(1, Math.min(s.player.maxHp, s.player.hp + Math.round(s.player.maxHp * pct))) },
})

/** Sau khi hạ kẻ địch (status 'stageClear'): mở bảng chọn thưởng. Tinh anh cho chọn 2 lần. */
export function toReward(s: BattleState, rand: () => number = stateRand(s)): BattleState {
  if (s.status !== 'stageClear') return s
  return { ...s, status: 'reward', picks: s.enemy.elite ? 2 : 1, offer: makeOffer(s, rand) }
}

/** Chọn một phần thưởng ('heal' = nghỉ ngơi hồi máu). Hết lượt chọn thì sang điểm dừng kế tiếp. */
export function pickReward(s: BattleState, id: string, rand: () => number = stateRand(s)): BattleState {
  if (s.status !== 'reward' || !s.offer.includes(id)) return s
  const state = id === 'heal' ? healBy(s, BALANCE.rewardHeal) : grantRelic(s, id)
  const picks = state.picks - 1
  if (picks > 0) return { ...state, picks, offer: makeOffer(state, rand) }
  return nextStage({ ...state, picks: 0, offer: [] }, rand)
}

/** Rương báu: nhận xu và chọn 1 trong 3 vật phẩm (luôn có vật phẩm cơ chế nếu còn). */
export function openTreasure(s: BattleState, rand: () => number = stateRand(s)): Result {
  if (s.status !== 'treasure') return { state: s, events: [] }
  const [lo, hi] = BALANCE.treasureCoins
  const coins = withGreed(s, lo + Math.floor(rand() * (hi - lo + 1)))
  const pool = relicPool(s, rand)
  const offer = pool.slice(0, 3)
  const mech = pool.find((id) => relicOf(id)?.mechanic)
  if (mech && !offer.some((id) => relicOf(id)?.mechanic)) offer[offer.length - 1] = mech
  const state: BattleState = { ...s, coins: s.coins + coins, tally: { ...s.tally, coins: s.tally.coins + coins }, status: 'reward', picks: 1, offer: offer.length ? offer : ['heal'] }
  return { state, events: [{ side: 'player', text: `+${coins} xu`, kind: 'coin' }] }
}

// ---- Cửa hàng ----

function makeShop(s: BattleState, rand: () => number): ShopItem[] {
  const pool = relicPool(s, rand)
  const mech = pool.filter((id) => relicOf(id)?.mechanic).slice(0, 1)
  const stat = pool.filter((id) => !relicOf(id)?.mechanic).slice(0, 3 - mech.length)
  const jitter = () => Math.round(rand() * 10) - 5
  return [
    ...[...stat, ...mech].map((id) => ({ id, price: (relicOf(id)?.mechanic ? BALANCE.priceMechanic : BALANCE.priceRelic) + jitter() })),
    { id: 'heal', price: BALANCE.priceHeal },
    { id: 'xp', price: BALANCE.priceXp },
    { id: 'ball', price: BALANCE.priceBall },
  ].map((it) => (s.asc >= 4 ? { ...it, price: Math.round(it.price * 1.25) } : it))
}

/** Mua món thứ `i` trong cửa hàng (đủ xu, chưa bán). */
export function buyItem(s: BattleState, i: number): Result {
  const item = s.shop[i]
  if (s.status !== 'shop' || !item || item.sold || s.coins < item.price) return { state: s, events: [] }
  let state: BattleState = { ...s, coins: s.coins - item.price, shop: s.shop.map((it, j) => (j === i ? { ...it, sold: true } : it)) }
  const events: FloatEvent[] = [{ side: 'player', text: `-${item.price} xu`, kind: 'coin' }]
  if (item.id === 'heal') {
    const before = state.player.hp
    state = healBy(state, BALANCE.shopHeal)
    events.push({ side: 'player', text: `+${state.player.hp - before}`, kind: 'heal' })
  } else if (item.id === 'xp') {
    const g = gainXp(state, BALANCE.shopXp)
    state = g.state
    events.push(...g.events)
  } else if (item.id === 'ball') {
    state = { ...state, balls: state.balls + 1 }
    events.push({ side: 'player', text: '+1 Bóng', kind: 'coin' })
  } else state = grantRelic(state, item.id)
  return { state, events }
}

/** Rời cửa hàng, hoặc rời sự kiện sau khi đã có kết quả. */
export function leaveNode(s: BattleState, rand: () => number = stateRand(s)): BattleState {
  if (s.status === 'shop' || (s.status === 'event' && s.event?.result)) return nextStage(s, rand)
  return s
}

// ---- Sự kiện ----

/** Chọn một lựa chọn của sự kiện: trả xu, rút kết quả theo trọng số rồi áp dụng (máu, XP, xu, vật phẩm, hoặc vào trận). */
export function chooseEvent(s: BattleState, choice: number, rand: () => number = stateRand(s)): Result {
  const ev = s.event && eventOf(s.event.id)
  const c = ev?.choices[choice]
  if (s.status !== 'event' || !c || s.event?.result || s.coins < (c.cost ?? 0)) return { state: s, events: [] }
  let r = rand() * c.outcomes.reduce((a, o) => a + o.weight, 0)
  let out: Outcome = c.outcomes[c.outcomes.length - 1].outcome
  for (const o of c.outcomes) {
    if ((r -= o.weight) < 0) {
      out = o.outcome
      break
    }
  }
  let state: BattleState = { ...s, coins: s.coins - (c.cost ?? 0) }
  const events: FloatEvent[] = []
  if (c.cost) events.push({ side: 'player', text: `-${c.cost} xu`, kind: 'coin' })
  if (out.fight) {
    const def = eventFoe(state, rand)
    return { state: startFight({ ...state, event: undefined, run: [...state.run.slice(0, -1), def] }, def), events }
  }
  let text = out.text
  if (out.heal) {
    const before = state.player.hp
    state = healBy(state, out.heal)
    const d = state.player.hp - before
    if (d) events.push({ side: 'player', text: d > 0 ? `+${d}` : `${d}`, kind: d > 0 ? 'heal' : 'damage' })
  }
  if (out.coins) {
    const n = withGreed(state, out.coins)
    state = { ...state, coins: state.coins + n, tally: { ...state.tally, coins: state.tally.coins + n } }
    events.push({ side: 'player', text: `+${n} xu`, kind: 'coin' })
  }
  if (out.relic) {
    const id = relicPool(state, rand)[0]
    if (id) {
      state = grantRelic(state, id)
      text += ` Nhận ${relicOf(id)!.name}.`
    }
  }
  if (out.xp) {
    const g = gainXp(state, out.xp)
    state = g.state
    events.push(...g.events)
  }
  return { state: { ...state, event: { id: s.event!.id, result: text } }, events }
}

/** Kẻ địch tinh anh cho sự kiện thách đấu (cấp độ theo tầng hiện tại). */
function eventFoe(s: BattleState, rand: () => number): StageDef {
  const level = stageDef(s).level
  const tier = level < 3.2 ? 2 : 3
  const pool = ENEMIES.filter((e) => e.tier === tier)
  return { kind: 'elite', level, enemy: pool[Math.floor(rand() * pool.length)].id }
}

/** Điểm nghỉ: hồi máu hoặc nhận XP (đẩy nhanh tiến hóa), rồi sang trận kế tiếp. */
export function chooseRest(s: BattleState, choice: 'heal' | 'xp'): Result {
  if (s.status !== 'rest') return { state: s, events: [] }
  s = { ...s, tally: { ...s.tally, rests: s.tally.rests + 1 } }
  if (choice === 'heal') {
    const hp = Math.min(s.player.maxHp, s.player.hp + Math.round(s.player.maxHp * BALANCE.restHeal))
    return { state: nextStage({ ...s, player: { ...s.player, hp }, team: s.team.map((m) => benchHeal(m, BALANCE.restHeal)) }), events: [] }
  }
  const g = gainXp(s, BALANCE.restXp)
  return { state: nextStage(g.state), events: g.events }
}

export const comboMultiplier = (combo: number, step: number = BALANCE.comboStep) => 1 + step * (combo - 1)

/** Trừ máu: giáp hấp thụ trước, phần còn lại trừ HP. Trả về lượng máu mất và lượng giáp đã chắn. */
function dealDamage(target: Combatant, dmg: number) {
  const blocked = Math.min(target.shield, dmg)
  const lost = Math.min(target.hp, dmg - blocked)
  target.shield -= blocked
  target.hp -= lost
  return { lost, blocked }
}

const damageEvents = (side: Side, dmg: { lost: number; blocked: number }, kind: 'damage' | 'skill' = 'damage'): FloatEvent[] => [
  ...(dmg.lost > 0 || dmg.blocked === 0 ? [{ side, text: `-${dmg.lost}`, kind } as FloatEvent] : []),
  ...(dmg.blocked > 0 ? [{ side, text: `Chặn ${dmg.blocked}`, kind: 'shield' } as FloatEvent] : []),
]

/** Kẻ địch đang tụ lực bị đánh: đủ ngưỡng sát thương thì ngắt chiêu (mất tụ lực và phần lớn Nộ). Sửa trực tiếp `enemy`. */
function windupHit(enemy: EnemyState, lost: number): FloatEvent[] {
  if (enemy.winding <= 0 || enemy.windupNeed <= 0) return []
  enemy.windupDmg += lost
  if (enemy.windupDmg < enemy.maxHp * BALANCE.interruptPct) return []
  return cancelWindup(enemy)
}

function cancelWindup(enemy: EnemyState): FloatEvent[] {
  if (enemy.winding <= 0) return []
  enemy.winding = 0
  enemy.windupDmg = 0
  enemy.rage = Math.round(enemy.rage * BALANCE.interruptRageKeep)
  return [{ side: 'enemy', text: 'Ngắt chiêu!', kind: 'combo' }]
}

/**
 * Kẻ địch nhận XP (từ ngọc nó xếp được và mỗi lượt); đủ mốc thì tiến hóa: máu tối đa, sức mạnh và chiêu tăng,
 * hồi máu, đổi hình/tên/chiêu nếu có dạng kế tiếp. Sửa trực tiếp `e`.
 */
function enemyGainXp(e: EnemyState, amount: number): FloatEvent[] {
  e.xp += amount
  const events: FloatEvent[] = []
  while (e.hp > 0 && e.form < BALANCE.enemyEvolveXp.length && e.xp >= BALANCE.enemyEvolveXp[e.form]) {
    const target = e.evoIds[e.form] ? enemyDef(e.evoIds[e.form]) : undefined
    const maxHp = Math.round(e.maxHp * BALANCE.enemyEvoHp)
    e.hp = Math.min(maxHp, e.hp + (maxHp - e.maxHp) + Math.round(maxHp * BALANCE.enemyEvoHeal))
    e.maxHp = maxHp
    e.power *= BALANCE.enemyEvoPower
    e.skill = { ...e.skill, damage: Math.round(e.skill.damage * BALANCE.enemyEvoSkill) }
    e.mistake = Math.max(BALANCE.enemyMistakeMin, e.mistake - 0.05)
    if (target) {
      e.id = target.id
      e.emoji = target.emoji
      e.name = target.name + (e.boss ? ' (Boss)' : e.elite ? ' Tinh Anh' : '')
      e.skill = { ...e.skill, name: target.skill, effect: target.effect ?? e.skill.effect, hazard: target.hazard ?? e.skill.hazard }
      e.traits = [...new Set([...e.traits, ...target.traits])]
    }
    e.form++
    events.push({ side: 'enemy', text: `Tiến hóa! ${e.name}`, kind: 'combo' })
  }
  return events
}

/** Làm kẻ địch cuồng nộ (một lần): mạnh hơn hẳn. */
function enrage(enemy: EnemyState, powerMul: number, skillMul: number, fillRage = false): FloatEvent[] {
  if (enemy.enraged) return []
  enemy.enraged = true
  enemy.power *= powerMul
  enemy.skill = { ...enemy.skill, damage: Math.round(enemy.skill.damage * skillMul) }
  if (fillRage) enemy.rage = enemy.maxRage
  return [{ side: 'enemy', text: 'Cuồng nộ!', kind: 'skill' }]
}

/**
 * Áp dụng hiệu ứng của 1 đợt ngọc bị phá (1 bước của chuỗi combo) cho bên `side` vừa xếp ngọc.
 * Cùng một công thức cho pet và kẻ địch: Kim/Hỏa gây sát thương, Thủy/Mộc hồi máu,
 * Thổ tạo giáp, ngọc cùng hệ nạp Nộ. Vật phẩm, luật màn và hiệu ứng xấu chỉ ảnh hưởng pet.
 */
export function applyGems(s: BattleState, side: Side, rawGems: GemCounts, combo: number): Result {
  if (s.status !== 'playing') return { state: s, events: [] }
  const foeSide = otherSide(side)
  const me = { ...s[side] }
  const foe = { ...s[foeSide] }
  const mine = side === 'player'
  const rel = (id: string) => (mine ? relicN(s, id) : 0)
  const gems = { ...rawGems }
  gems[me.element] *= BALANCE.affinity // sở trường
  const rule = stageRule(s)
  if (rule?.type === 'surge') for (const e of Object.keys(gems) as Element[]) gems[e] *= e === rule.element ? BALANCE.surgeMul : BALANCE.surgeOther
  const m = comboMultiplier(combo, BALANCE.comboStep + 0.15 * rel('chain'))
  const mu = sideMatchup(s, side)
  const power = me.power * (mine && s.ailments.weaken > 0 ? BALANCE.weakenMul : 1) * (mine && s.mega > 0 ? BALANCE.megaPower : 1)
  const events: FloatEvent[] = []

  const damage = Math.round((gems.kim * BALANCE.kimDamage + gems.hoa * BALANCE.hoaDamage) * m * mu * power * (1 + 0.2 * rel('ember')))
  if (damage > 0) {
    const dm = dealDamage(foe, damage)
    events.push(...damageEvents(foeSide, dm), ...matchupEvent(foeSide, mu))
    if (mine) events.push(...windupHit(foe as EnemyState, dm.lost))
    const drain = Math.round(dm.lost * 0.2 * rel('vampire'))
    if (drain > 0) {
      me.hp = clamp(me.hp + drain, 0, me.maxHp)
      events.push({ side, text: `+${drain}`, kind: 'heal' })
    }
  }

  const heal = Math.round((gems.thuy * BALANCE.thuyHeal + gems.moc * BALANCE.mocHeal) * m * power * (1 + 0.3 * rel('tide')))
  if (heal > 0) {
    me.hp = clamp(me.hp + heal, 0, me.maxHp)
    events.push({ side, text: `+${heal}`, kind: 'heal' })
  }
  // Nộ: ngọc cùng hệ nạp nhiều, ngọc hệ khác nạp ít
  const own = rawGems[me.element]
  const others = Object.values(rawGems).reduce((a, b) => a + b, 0) - own
  const fury = combo >= 3 ? 5 * rel('fury') : 0
  const locked = !mine && (me as EnemyState).rageLock > 0
  const rage = locked ? 0 : Math.round((own * BALANCE.ownRage + others * BALANCE.otherRage) * m * (me.rageMul ?? 1) * (1 + 0.25 * rel('focus')) * (mine && s.mega > 0 ? BALANCE.megaRage : 1)) + fury
  if (rage > 0) {
    me.rage = clamp(me.rage + rage, 0, me.maxRage)
    events.push({ side, text: `+${rage} Nộ`, kind: 'rage' })
  }
  const shield = Math.round(gems.tho * BALANCE.thoShield * m * power * (1 + 0.3 * rel('bulwark')))
  if (shield > 0) {
    me.shield = Math.min(BALANCE.maxShield + 10 * rel('bulwark'), me.shield + shield)
    events.push({ side, text: `+${shield} Giáp`, kind: 'shield' })
  }
  if (combo >= 2) events.push({ side, text: `Combo x${combo}!`, kind: 'combo' })

  let score = s.score
  if (mine) {
    const cleared = Object.values(rawGems).reduce((a, b) => a + b, 0)
    score += Math.round(cleared * 10 * m)
  }
  if (!mine) {
    const total = Object.values(rawGems).reduce((a, b) => a + b, 0)
    events.push(...enemyGainXp(me as EnemyState, ((total - own) * BALANCE.xpGem + own * BALANCE.xpOwnGem) * m))
  }
  let next: BattleState = { ...s, score, [side]: me, [foeSide]: foe }
  if (mine && combo > s.tally.maxCombo) next = { ...next, tally: { ...s.tally, maxCombo: combo } }
  if (mine) {
    // XP từ ngọc xếp được: ngọc cùng hệ với pet nhiều hơn, combo nhân thêm
    const total = Object.values(rawGems).reduce((a, b) => a + b, 0)
    const xp = (total - rawGems[me.element]) * BALANCE.xpGem + rawGems[me.element] * BALANCE.xpOwnGem
    const g = gainXp(next, xp * m)
    next = g.state
    events.push(...g.events)
  }
  return finalize(next, events)
}

/** Ô kỹ năng: 1 = chiêu chính (đầy Nộ), 2 = kỹ năng thứ hai (mở khi tiến hoá, tốn ít Nộ hơn) */
export type SkillSlot = 1 | 2

/** Chiêu ở ô `slot` của pet đang ra trận (null nếu chưa mở). */
export const skillOf = (s: BattleState, slot: SkillSlot = 1): Skill | null => (slot === 1 ? currentForm(s).skill : secondSkill(s.pet, s.form))
/** Nộ cần để tung chiêu ở ô `slot` */
export const skillCost = (s: BattleState, slot: SkillSlot = 1) => (slot === 1 ? s.player.maxRage : BALANCE.skill2Rage)

/** Chỉ dùng kỹ năng được trong lượt của mình, đủ Nộ và khi không bị phong ấn. */
export const canUseSkill = (s: BattleState, slot: SkillSlot = 1) =>
  s.status === 'playing' && s.turn === 'player' && !!skillOf(s, slot) && s.player.rage >= skillCost(s, slot) && s.ailments.seal <= 0
/** Kẻ địch tung chiêu khi đầy Nộ và đã tụ lực đủ lượt. */
export const canEnemyCast = (s: BattleState) => s.status === 'playing' && s.turn === 'enemy' && s.enemy.rage >= s.enemy.maxRage && s.enemy.winding >= s.enemy.windupNeed

/** Hệ số Mega cho chiêu (sát thương, hồi máu, giáp); 1 khi không ở dạng Mega. */
const megaSkillMul = (s: BattleState) => (s.mega > 0 ? BALANCE.megaSkill : 1)

/**
 * Chiêu hiện tại như người chơi thấy: dạng Mega đổi tên ("Mega · …"), các con số nhân hệ số Mega,
 * Mega hệ Mộc thêm khoá Nộ kẻ địch. Dùng cho nút kỹ năng và chữ nổi.
 */
export function skillInfo(s: BattleState, slot: SkillSlot = 1): { name: string; desc: string; mega: boolean; cost: number } | null {
  const k = skillOf(s, slot)
  if (!k) return null
  const mega = s.mega > 0
  const mul = megaSkillMul(s)
  const parts: string[] = []
  if (k.damage) parts.push(`Gây ${Math.round(k.damage * mul * (1 + 0.3 * relicN(s, 'might')))} sát thương${(k.hits ?? 1) > 1 ? ` x${k.hits}` : ''}${k.pierce ? ' xuyên giáp' : ''}`)
  if (k.drain) parts.push('hút lại máu bằng sát thương gây ra')
  if (k.stun) parts.push('kẻ địch mất 1 lượt')
  if (k.healPct) parts.push(`hồi ${Math.round(k.healPct * mul * 100)}% HP`)
  if (k.cleanse) parts.push('giải mọi hiệu ứng xấu')
  if (k.shield) parts.push(`+${Math.round(k.shield * mul)} giáp`)
  if (mega && k.stun) parts.push(`khoá Nộ kẻ địch ${BALANCE.megaRageLock} lượt`)
  return { name: mega ? `Mega · ${k.name}` : k.name, desc: parts.join(', '), mega, cost: skillCost(s, slot) }
}

export function useSkill(s: BattleState, slot: SkillSlot = 1): Result {
  if (!canUseSkill(s, slot)) return { state: s, events: [] }
  const k = skillOf(s, slot)!
  const mul = megaSkillMul(s)
  const events: FloatEvent[] = []
  const enemy = { ...s.enemy }
  const player = { ...s.player, rage: s.player.rage - skillCost(s, slot) }
  let ailments = s.ailments

  if (k.damage) {
    const mu = sideMatchup(s, 'player')
    const dmg = Math.round(k.damage * mu * (1 + 0.3 * relicN(s, 'might')) * mul)
    let dealt = 0
    for (let i = 0; i < (k.hits ?? 1); i++) {
      // xuyên giáp: trừ thẳng vào máu
      const dm = k.pierce ? { lost: Math.min(enemy.hp, dmg), blocked: 0 } : dealDamage(enemy, dmg)
      if (k.pierce) enemy.hp -= dm.lost
      dealt += dm.lost
      events.push(...damageEvents('enemy', dm, 'skill'), ...windupHit(enemy, dm.lost))
    }
    events.push(...matchupEvent('enemy', mu))
    const drain = Math.round(dealt * (k.drain ?? 0))
    if (drain > 0) {
      player.hp = Math.min(player.maxHp, player.hp + drain)
      events.push({ side: 'player', text: `+${drain}`, kind: 'heal' })
    }
  }
  if (k.cleanse && (ailments.poison || ailments.seal || ailments.weaken)) {
    ailments = { poison: 0, seal: 0, weaken: 0 }
    events.push({ side: 'player', text: 'Giải hiệu ứng!', kind: 'shield' })
  }
  if (k.healPct) {
    const heal = Math.round(player.maxHp * k.healPct * mul)
    player.hp = Math.min(player.maxHp, player.hp + heal)
    events.push({ side: 'player', text: `+${heal}`, kind: 'heal' })
  }
  if (k.shield) {
    const sh = Math.round(k.shield * mul)
    player.shield = Math.min(BALANCE.maxShield + 10 * relicN(s, 'bulwark'), player.shield + sh)
    events.push({ side: 'player', text: `+${sh} Giáp`, kind: 'shield' })
  }
  if (k.stun) {
    enemy.stunned = true
    events.push({ side: 'enemy', text: 'Choáng!', kind: 'combo' }, ...cancelWindup(enemy))
    // Mega hệ Mộc: dây leo trói luôn nguồn Nộ, kẻ địch không nạp được Nộ ở lượt kế tiếp của nó
    if (s.mega > 0) {
      enemy.rageLock = Math.max(enemy.rageLock, BALANCE.megaRageLock)
      events.push({ side: 'enemy', text: 'Khoá Nộ!', kind: 'combo' })
    }
  }
  return finalize({ ...s, player, enemy, ailments }, events)
}

/** Mega dùng được khi: pet có đủ 3 dạng và đang ở dạng cuối, đầy Nộ, trong lượt của mình, chưa dùng ở trận này. */
export const canMega = (s: BattleState) =>
  s.status === 'playing' && s.turn === 'player' && s.pet.forms.length >= 3 && s.form === s.pet.forms.length - 1 && !s.megaUsed && s.mega <= 0 && s.player.rage >= s.player.maxRage

/** Kích hoạt Mega: tốn hết Nộ, mạnh hơn hẳn trong vài lượt, hồi một phần máu và dựng giáp. Không tốn lượt đi. */
export function activateMega(s: BattleState): Result {
  if (!canMega(s)) return { state: s, events: [] }
  const heal = Math.round(s.player.maxHp * BALANCE.megaHeal)
  const player = {
    ...s.player,
    rage: 0,
    hp: Math.min(s.player.maxHp, s.player.hp + heal),
    shield: Math.min(BALANCE.maxShield + 10 * relicN(s, 'bulwark'), s.player.shield + BALANCE.megaShield),
  }
  return {
    state: { ...s, player, mega: BALANCE.megaTurns, megaUsed: true, tally: { ...s.tally, megas: s.tally.megas + 1 } },
    events: [
      { side: 'player', text: `Mega ${s.player.name}!`, kind: 'skill' },
      { side: 'player', text: `+${heal}`, kind: 'heal' },
      { side: 'player', text: `+${BALANCE.megaShield} Giáp`, kind: 'shield' },
    ],
  }
}

// ---- Đội hình và thu phục ----

/**
 * Đổi pet dự bị thứ `i` ra trận (pet đó phải còn máu). Trong trận chỉ đổi được ở lượt của mình và
 * tốn lượt đi (người gọi chuyển lượt); ngoài trận (bản đồ, phần thưởng, cửa hàng…) đổi tự do để chọn pet đi đầu.
 */
export const canSwitch = (s: BattleState, i: number) =>
  !!s.team[i] && s.team[i].hp > 0 && s.status !== 'won' && s.status !== 'lost' && s.status !== 'stageClear' && (s.status !== 'playing' || s.turn === 'player')

export function switchPet(s: BattleState, i: number): Result {
  if (!canSwitch(s, i)) return { state: s, events: [] }
  const state = swapIn(s, i)
  return { state, events: [{ side: 'player', text: `${state.player.name}, ra trận!`, kind: 'combo' }] }
}

/** Tỉ lệ thu phục kẻ địch hiện tại (0 = chưa thu phục được: Boss hoặc còn nhiều máu). */
export function captureChance(s: BattleState): number {
  const e = s.enemy
  const pct = e.hp / e.maxHp
  if (e.boss || e.hp <= 0 || pct > BALANCE.captureHp) return 0
  const base = BALANCE.captureMin + (BALANCE.captureMax - BALANCE.captureMin) * (1 - pct / BALANCE.captureHp)
  return clamp(base * (e.elite ? BALANCE.captureElite : 1) + (e.stunned ? BALANCE.captureStun : 0), 0, BALANCE.captureMax)
}

/** Ném Bóng được khi: đang trong lượt của mình, còn Bóng, đội chưa đủ người, kẻ địch đủ yếu. */
export const canCapture = (s: BattleState) =>
  s.status === 'playing' && s.turn === 'player' && s.balls > 0 && teamSize(s) < BALANCE.teamMax && captureChance(s) > 0

/**
 * Ném Bóng: tốn 1 Bóng và lượt đi (người gọi chuyển lượt nếu hụt). Trúng thì thắng trận như khi hạ kẻ địch
 * (vẫn nhận xu, XP) và kẻ địch vào đội dự bị; hụt thì kẻ địch nổi giận (+Nộ).
 */
export function tryCapture(s: BattleState, rand: () => number = stateRand(s)): Result & { caught: boolean } {
  if (!canCapture(s)) return { state: s, events: [], caught: false }
  const chance = captureChance(s)
  const state: BattleState = { ...s, balls: s.balls - 1 }
  if (rand() >= chance) {
    const enemy = { ...state.enemy, rage: Math.min(state.enemy.maxRage, state.enemy.rage + BALANCE.captureFailRage) }
    return { state: { ...state, enemy }, events: [{ side: 'enemy', text: 'Thoát ra!', kind: 'combo' }, { side: 'enemy', text: `+${BALANCE.captureFailRage} Nộ`, kind: 'rage' }], caught: false }
  }
  const root = stageDef(s)?.enemy ?? s.enemy.id
  const vitality = 0.15 * relicN(s, 'vitality')
  const member = memberFromEnemy(root, s.enemy.form, vitality)
  const caught: BattleState = { ...state, team: [...state.team, member], tally: { ...state.tally, caught: [...state.tally.caught, root] }, enemy: { ...state.enemy, hp: 0, shield: 0 } }
  const res = finalize(caught, [{ side: 'enemy', text: `Thu phục ${member.pet.forms[member.form].name}!`, kind: 'skill' }])
  return { ...res, caught: true }
}

const AILMENT_TEXT: Record<Ailment, string> = { poison: 'Trúng độc!', seal: 'Bị phong ấn!', weaken: 'Suy yếu!' }
const AILMENT_TURNS: Record<Ailment, number> = { poison: BALANCE.poisonTurns, seal: BALANCE.sealTurns, weaken: BALANCE.weakenTurns }

/** Kẻ địch tung kỹ năng khi đầy Nộ (trong lượt của nó): gây sát thương và có thể kèm hiệu ứng xấu. */
export function enemyCastSkill(s: BattleState): Result {
  if (!canEnemyCast(s)) return { state: s, events: [] }
  const mu = sideMatchup(s, 'enemy')
  const player = { ...s.player }
  const enemy = { ...s.enemy, rage: 0, winding: 0, windupDmg: 0 }
  const dmg = Math.round(s.enemy.skill.damage * mu)
  const events = [...damageEvents('player', dealDamage(player, dmg), 'skill'), ...matchupEvent('player', mu)]
  const thorns = Math.round(dmg * 0.3 * relicN(s, 'thorns'))
  if (thorns > 0 && player.hp > 0) {
    const lost = Math.min(enemy.hp, thorns)
    enemy.hp -= lost
    events.push({ side: 'enemy', text: `Gai -${lost}`, kind: 'damage' })
  }
  const hz = s.enemy.skill.hazard
  if (hz) events.push({ side: 'enemy', text: hz.kind === 'rock' ? 'Ném đá!' : 'Đóng băng!', kind: 'combo' })
  let ailments = s.ailments
  const fx = s.enemy.skill.effect
  if (fx && player.hp > 0) {
    if (fx !== 'poison' && relicN(s, 'ward') > 0) events.push({ side: 'player', text: 'Miễn nhiễm!', kind: 'shield' })
    else {
      ailments = { ...ailments, [fx]: Math.max(ailments[fx], AILMENT_TURNS[fx]) }
      events.push({ side: 'player', text: AILMENT_TEXT[fx], kind: 'combo' })
    }
  }
  return finalize({ ...s, player, enemy, ailments }, events)
}

/** Đầu lượt kẻ địch: đặc tính Giáp dựng giáp, đặc tính Hồi phục hồi máu. */
export function enemyUpkeep(s: BattleState): Result {
  if (s.status !== 'playing' || s.turn !== 'enemy') return { state: s, events: [] }
  const enemy = { ...s.enemy }
  const events: FloatEvent[] = []
  if (enemy.traits.includes('armor')) {
    const gain = Math.round(BALANCE.armorGain + (stageDef(s)?.level ?? 1) * BALANCE.armorStep)
    enemy.shield = Math.min(BALANCE.maxShield, enemy.shield + gain)
    events.push({ side: 'enemy', text: `+${gain} Giáp`, kind: 'shield' })
  }
  if (enemy.traits.includes('regen') && enemy.hp < enemy.maxHp) {
    const heal = Math.round(enemy.maxHp * BALANCE.regenPct)
    enemy.hp = Math.min(enemy.maxHp, enemy.hp + heal)
    events.push({ side: 'enemy', text: `+${heal}`, kind: 'heal' })
  }
  events.push(...enemyGainXp(enemy, BALANCE.enemyXpTurn))
  return { state: { ...s, enemy }, events }
}

/** Kẻ địch đầy Nộ nhưng chưa tụ lực đủ: bắt đầu/tiếp tục báo trước đòn (người chơi có thể ngắt bằng sát thương hoặc choáng). */
export function chargeWindup(s: BattleState): Result {
  const e = s.enemy
  if (s.status !== 'playing' || s.turn !== 'enemy' || e.rage < e.maxRage || e.winding >= e.windupNeed) return { state: s, events: [] }
  return { state: { ...s, enemy: { ...e, winding: e.winding + 1 } }, events: [{ side: 'enemy', text: 'Đang tụ lực!', kind: 'combo' }] }
}

export function tickTurn(s: BattleState, ms: number): BattleState {
  if (s.status !== 'playing') return s
  return { ...s, turnLeft: Math.max(0, s.turnLeft - ms) }
}

/** Đầu lượt pet: độc rút máu (xuyên giáp), mỗi lần giảm 1 lượt hiệu lực. */
function poisonTick(s: BattleState): Result {
  if (s.ailments.poison <= 0) return { state: s, events: [] }
  const dmg = Math.max(1, Math.round(s.player.maxHp * BALANCE.poisonPct))
  const lost = Math.min(s.player.hp, dmg)
  return {
    state: { ...s, player: { ...s.player, hp: s.player.hp - lost }, ailments: { ...s.ailments, poison: s.ailments.poison - 1 } },
    events: [{ side: 'player', text: `Độc -${lost}`, kind: 'damage' }],
  }
}

/**
 * Chuyển lượt sang bên kia. Hết lượt pet: phong ấn/suy yếu giảm 1, đếm lượt của màn (luật giới hạn lượt).
 * Đầu lượt pet: độc phát tác. Nếu kẻ địch đang bị choáng thì nó mất lượt và lượt quay lại pet.
 */
export function passTurn(s: BattleState): Result {
  if (s.status !== 'playing') return { state: s, events: [] }
  const events: FloatEvent[] = []
  let state: BattleState = s
  if (s.turn === 'enemy' && s.enemy.rageLock > 0) state = { ...state, enemy: { ...state.enemy, rageLock: state.enemy.rageLock - 1 } }
  if (s.turn === 'player') {
    const a = s.ailments
    const megaLeft = Math.max(0, s.mega - 1)
    if (s.mega > 0 && megaLeft === 0) events.push({ side: 'player', text: 'Hết Mega', kind: 'combo' })
    state = { ...s, mega: megaLeft, stageTurns: s.stageTurns + 1, ailments: { ...a, seal: Math.max(0, a.seal - 1), weaken: Math.max(0, a.weaken - 1) } }
    const rule = stageRule(state)
    if (rule?.type === 'limit' && state.stageTurns >= rule.turns!) {
      const enemy = { ...state.enemy }
      events.push(...enrage(enemy, BALANCE.limitEnrage, BALANCE.limitEnrage, true))
      state = { ...state, enemy }
    }
  }
  let next = otherSide(s.turn)
  let turnNo = state.turnNo + 1
  if (next === 'enemy' && state.enemy.stunned) {
    next = 'player'
    turnNo++
    state = { ...state, enemy: { ...state.enemy, stunned: false } }
    events.push({ side: 'enemy', text: 'Mất lượt!', kind: 'combo' })
  }
  state = { ...state, turn: next, turnNo }
  state = { ...state, turnLeft: turnTime(state, next) }
  if (next === 'player') {
    const p = poisonTick(state)
    state = p.state
    events.push(...p.events)
  }
  return finalize(state, events)
}

function finalize(s: BattleState, events: FloatEvent[]): Result {
  let status = s.status
  let state = s
  // Cuồng nộ khi còn nửa máu (đặc tính Frenzy)
  if (s.enemy.hp > 0 && !s.enemy.enraged && s.enemy.traits.includes('frenzy') && s.enemy.hp <= s.enemy.maxHp * BALANCE.frenzyHp) {
    const enemy = { ...s.enemy }
    events = [...events, ...enrage(enemy, BALANCE.frenzyPower, BALANCE.frenzySkill)]
    state = { ...s, enemy }
  }
  // pet ra trận gục: pet dự bị còn máu nhiều nhất vào thay; cả đội gục mới thua
  if (s.player.hp <= 0) {
    const alive = s.team.map((m, i) => [m.hp, i]).filter(([hp]) => hp > 0).sort((a, b) => b[0] - a[0])
    if (alive.length) {
      const fallen = s.player.name
      state = swapIn(state, alive[0][1])
      events = [...events, { side: 'player', text: `${fallen} gục ngã!`, kind: 'damage' }, { side: 'player', text: `${state.player.name}, ra trận!`, kind: 'combo' }]
    }
  }
  if (state.player.hp <= 0) status = 'lost'
  else if (s.enemy.hp <= 0) {
    status = s.stage >= s.map.length ? 'won' : 'stageClear'
    // Kết liễu kẻ địch: thưởng XP lớn và xu (chỉ một lần khi màn vừa kết thúc)
    if (s.status === 'playing') {
      const xp = (BALANCE.xpKill + (s.stage - 1) * BALANCE.xpKillStep) * (s.enemy.elite ? BALANCE.eliteXp : 1)
      const g = gainXp(state, xp)
      // pet dự bị còn máu cũng nhận một phần XP
      g.state = { ...g.state, team: g.state.team.map((m) => benchGainXp(m, xp * BALANCE.benchXp, relicN(s, 'sage'))) }
      const coins = coinReward(state)
      const t = g.state.tally
      const tally = { ...t, kills: [...t.kills, stageDef(s)?.enemy ?? s.enemy.id], elites: t.elites + (s.enemy.elite ? 1 : 0), coins: t.coins + coins }
      state = { ...g.state, coins: g.state.coins + coins, tally }
      events = [...events, ...g.events, ...(coins > 0 ? [{ side: 'player', text: `+${coins} xu`, kind: 'coin' } as FloatEvent] : [])]
    }
  }
  return { state: { ...state, status }, events }
}
