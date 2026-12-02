import assert from 'node:assert/strict'
import { activateMega, applyGems, buyItem, chooseNode, chooseRest, createBattle, createEnemy, nextOptions, nextStage, pickReward, toReward } from './combat'
import { BALANCE, BOSSES, ENEMIES } from './constants'
import { ACHIEVEMENTS, DEX_IDS, EMPTY_META, GEN_COST, MAX_ASCENSION, RELIC_COST, UPGRADES, buyUnlock, buyUpgrade, finishRun, genUnlocked, loadMeta, petUnlocked, runSetup, saveMeta, shardReward, type MetaState } from './meta'
import { PETS } from './pets'
import { relicOf } from './relics'
import type { BattleState, StageDef } from './types'

const pet = PETS[0]
const foe = ENEMIES.find((e) => e.tier === 1)!.id
const RUN: StageDef[] = [
  { kind: 'normal', level: 1, enemy: foe },
  { kind: 'elite', level: 3, enemy: ENEMIES.find((e) => e.tier === 2)!.id },
  { kind: 'rest', level: 4 },
  { kind: 'boss', level: 5, enemy: BOSSES[0].id },
]
const zero = { kim: 0, moc: 0, thuy: 0, hoa: 0, tho: 0 }
const kill = (b: BattleState) => applyGems({ ...b, turn: 'player', enemy: { ...b.enemy, hp: 1, shield: 0, element: 'tho' } }, 'player', { ...zero, kim: 3 }, 1).state

// --- thiết lập chuyến đi từ tiến trình ---
const fresh = runSetup(EMPTY_META, 3)
assert.equal(fresh.asc, 0) // chưa mở bậc khó thì bị chặn về 0
assert.deepEqual(fresh.locked.sort(), Object.keys(RELIC_COST).sort())
const rich: MetaState = { ...EMPTY_META, ascension: 2, upgrades: { purse: 2, vigor: 3, charm: 1 }, unlocks: ['relic:storm'] }
const st = runSetup(rich, 2)
assert.equal(st.asc, 2)
assert.equal(st.coins, 40)
assert.ok(Math.abs(st.hpPct - 0.15) < 1e-9)
assert.ok(!st.locked.includes('storm') && st.locked.includes('powder'))
const b = createBattle(pet, RUN, st)
assert.equal(b.coins, 40)
// (vật phẩm khởi đầu ngẫu nhiên có thể là Sinh Mệnh: máu tối đa cộng thêm 15% nữa)
const vit = b.relics[0] === 'vitality' ? Math.round(pet.forms[0].maxHp * 0.15) : 0
assert.equal(b.player.maxHp, Math.round(pet.maxHp * 1.15) + vit)
assert.equal(b.player.hp, b.player.maxHp)
assert.equal(b.relics.length, 1)
assert.ok(!relicOf(b.relics[0])!.mechanic)
assert.equal(b.asc, 2)
// máu cộng thêm giữ khi tiến hóa
assert.ok(b.bonusHp > 0)
// vật phẩm chưa mở khoá không bao giờ xuất hiện
for (let i = 0; i < 50; i++) {
  const r = toReward({ ...kill(createBattle(pet, RUN, st)) })
  assert.ok(r.offer.every((id) => !st.locked.includes(id)))
}

// --- bậc khó ---
const def = { kind: 'normal' as const, level: 2, enemy: foe }
assert.ok(createEnemy(def, 1).maxHp > createEnemy(def, 0).maxHp)
assert.equal(createEnemy(def, 1).power, createEnemy(def, 0).power)
assert.ok(createEnemy(def, 2).power > createEnemy(def, 1).power)
const bossDef = { kind: 'boss' as const, level: 5, enemy: BOSSES[0].id }
assert.ok(createEnemy(bossDef, 5).maxHp > createEnemy(bossDef, 4).maxHp)
assert.equal(createEnemy(def, 5).maxHp, createEnemy(def, 4).maxHp) // bậc 5 chỉ ảnh hưởng Boss
const hurt = (asc: number) => {
  const s = kill({ ...createBattle(pet, RUN, { ...runSetup({ ...EMPTY_META, ascension: 5 }, asc), startRelic: false }) })
  return nextStage({ ...s, player: { ...s.player, hp: 10 } }).player.hp
}
assert.ok(hurt(3) < hurt(2))
const shopAt = (asc: number) => {
  const m = [[{ kind: 'normal' as const, level: 1, enemy: foe, next: [0, 1] }], [{ kind: 'shop' as const, level: 2, next: [] }, { kind: 'rest' as const, level: 2, next: [] }]]
  const s = pickReward(toReward(kill(createBattle(pet, m, runSetup({ ...EMPTY_META, ascension: 5 }, asc)))), 'heal')
  return chooseNode(s, 0, () => 0.5).shop.find((it) => it.id === 'heal')!.price
}
assert.equal(shopAt(4), Math.round(shopAt(3) * 1.25))

// --- thống kê chuyến đi ---
let t = createBattle(pet, RUN)
assert.equal(applyGems(t, 'player', { ...zero, kim: 3 }, 4).state.tally.maxCombo, 4)
t = kill(t)
assert.deepEqual(t.tally.kills, [foe])
assert.ok(t.tally.coins > 0)
t = pickReward(toReward(t), 'heal')
t = kill(t)
assert.equal(t.tally.elites, 1)
let step = toReward(t)
while (step.status === 'reward') step = pickReward(step, step.offer[0])
assert.equal(step.status, 'rest')
step = chooseRest(step, 'heal').state
assert.equal(step.tally.rests, 1)
const won = kill(step)
assert.equal(won.status, 'won')
const megaS = { ...won, status: 'playing' as const, turn: 'player' as const, form: pet.forms.length - 1, megaUsed: false, mega: 0, player: { ...won.player, rage: 100 } }
assert.equal(activateMega(megaS).state.tally.megas, 1)
void buyItem
void nextOptions

// --- kết thúc chuyến đi: Tinh Thạch, sổ tay, thành tựu, mở bậc khó ---
const end = finishRun(EMPTY_META, won, true)
assert.equal(end.gained, shardReward(won, true) + ACHIEVEMENTS.filter((a) => end.achieved.includes(a.id)).reduce((n, a) => n + a.reward, 0))
assert.ok(end.achieved.includes('first-win'))
assert.ok(!end.achieved.includes('iron')) // có dừng ở điểm nghỉ
assert.equal(end.meta.shards, end.gained)
assert.equal(end.ascUnlocked, 1)
assert.equal(end.meta.ascension, 1)
assert.equal(end.meta.dex[foe].seen, 1)
assert.equal(end.meta.dex[foe].beaten, 1)
assert.equal(end.meta.dex[BOSSES[0].id].beaten, 1)
assert.equal(end.meta.stats.runs, 1)
assert.deepEqual(end.meta.stats.winElements, [pet.element])
// thành tựu chỉ nhận một lần; thắng ở bậc thấp hơn không mở thêm bậc
const again = finishRun(end.meta, won, true)
assert.ok(!again.achieved.includes('first-win'))
assert.equal(again.ascUnlocked, undefined)
assert.equal(again.meta.dex[foe].seen, 2)
// thua: ít Tinh Thạch hơn, không mở bậc khó
const lostEnd = finishRun(EMPTY_META, { ...won, status: 'lost' }, false)
assert.ok(lostEnd.gained < end.gained)
assert.equal(lostEnd.ascUnlocked, undefined)
// bậc khó nhân Tinh Thạch, không vượt quá bậc tối đa
assert.ok(shardReward({ ...won, asc: 3 }, true) > shardReward(won, true))
assert.equal(finishRun({ ...EMPTY_META, ascension: MAX_ASCENSION }, { ...won, asc: MAX_ASCENSION }, true).ascUnlocked, undefined)
// sưu tầm đủ sổ tay
const fullDex = Object.fromEntries(DEX_IDS.map((id) => [id, { seen: 1, beaten: 0 }]))
assert.ok(finishRun({ ...EMPTY_META, dex: fullDex }, won, false).achieved.includes('dex'))

// --- mua mở khoá và nâng cấp ---
const m0: MetaState = { ...EMPTY_META, shards: 100 }
assert.ok(!genUnlocked(m0, 3) && genUnlocked(m0, 1) && genUnlocked(m0, 2))
const m1 = buyUnlock(m0, 'gen3', GEN_COST[3])
assert.ok(genUnlocked(m1, 3))
assert.equal(m1.shards, 100 - GEN_COST[3])
assert.equal(buyUnlock(m1, 'gen3', GEN_COST[3]), m1) // đã có
assert.equal(buyUnlock(m1, 'gen5', GEN_COST[5]), m1) // thiếu Tinh Thạch
const gen5 = PETS.find((p) => p.gen === 5)!
assert.ok(!petUnlocked(m0, gen5) && petUnlocked(m0, gen5, true))
const u1 = buyUpgrade({ ...EMPTY_META, shards: 1000 }, 'purse')
assert.equal(u1.upgrades.purse, 1)
let maxed = { ...EMPTY_META, shards: 10000 }
for (let i = 0; i < 10; i++) maxed = buyUpgrade(maxed, 'vigor')
assert.equal(maxed.upgrades.vigor, UPGRADES.find((u) => u.id === 'vigor')!.costs.length)
assert.equal(buyUpgrade(EMPTY_META, 'purse'), EMPTY_META)

// --- lưu trữ ---
const mem = () => {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }
}
const store = mem()
assert.deepEqual(loadMeta(store), EMPTY_META)
saveMeta(end.meta, store)
assert.deepEqual(loadMeta(store), end.meta)
const broken = { getItem: () => { throw new Error('x') }, setItem: () => { throw new Error('x') } }
assert.deepEqual(loadMeta(broken), EMPTY_META)
saveMeta(end.meta, broken)
assert.equal(BALANCE.stageHeal > 0, true)

console.log('meta tests OK')
