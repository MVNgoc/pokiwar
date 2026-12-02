import assert from 'node:assert/strict'
import { chooseEnemyMove } from './ai'
import { BALANCE, BOSSES, COUNTER, ELEMENTS, ENEMIES } from './constants'
import { activateMega, skillInfo, boardOpts, buyItem, canMega, applyGems, canEnemyCast, chargeWindup, chooseEvent, chooseNode, chooseRest, coinReward, currentForm, enemyUpkeep, gainXp, canUseSkill, createBattle, createEnemy, enemyCastSkill, leaveNode, matchup, nextOptions, nextStage, openTreasure, passTurn, pickReward, startBombs, tickTurn, toReward, turnTime, useSkill } from './combat'
import { createBoard, placeSpecials, resolveMatches } from './board'
import { EVENTS } from './events'
import { PETS } from './pets'
import { RELICS, countRelic, relicOf } from './relics'
import { buildMap, isFight } from './run'
import type { BattleState, Board, StageDef } from './types'

const zero = { kim: 0, moc: 0, thuy: 0, hoa: 0, tho: 0 }
const gems = (o: Partial<typeof zero>) => ({ ...zero, ...o })
const hoaHo = PETS.find((p) => p.id === 'charmander')! // Hỏa khắc Kim
const withEnemy = (s: BattleState, e: Partial<BattleState['enemy']>): BattleState => ({ ...s, enemy: { ...s.enemy, ...e } })
const withPlayer = (s: BattleState, p: Partial<BattleState['player']>): BattleState => ({ ...s, player: { ...s.player, ...p } })
// chuyến đi cố định cho test (đi thẳng, không rẽ nhánh); đổi kẻ địch bằng withEnemy khi cần
const stageKind = (b: BattleState) => b.run[b.stage - 1].kind
const tierFoe = (t: number) => ENEMIES.find((e) => e.tier === t)!.id
const RUN: StageDef[] = (['normal', 'normal', 'elite', 'normal', 'rest', 'normal', 'rest', 'boss'] as const).map((kind, i, all) => {
  const level = 1 + (4 * i) / (all.length - 1)
  if (kind === 'rest') return { kind, level }
  if (kind === 'boss') return { kind, level, enemy: BOSSES[0].id }
  return { kind, level, enemy: tierFoe(i < 2 ? 1 : i < 5 ? 2 : 3) }
})
const TOTAL = RUN.length
const base = createBattle(hoaHo, RUN)

// --- vòng tương khắc ---
for (const e of ELEMENTS) {
  assert.equal(matchup(e, COUNTER[e]), BALANCE.advantage)
  assert.equal(matchup(COUNTER[e], e), BALANCE.disadvantage)
  assert.equal(matchup(e, e), 1)
}

// --- pet xếp ngọc: Kim gây sát thương, khắc chế hệ Mộc ---
const vsTho = withEnemy(base, { element: 'tho' }) // trung tính
const dTho = vsTho.enemy.hp - applyGems(vsTho, 'player', gems({ kim: 3 }), 1).state.enemy.hp
assert.equal(dTho, 12)
const vsKim = withEnemy(base, { element: 'kim' }) // Hỏa khắc Kim → x1.5
assert.equal(vsKim.enemy.hp - applyGems(vsKim, 'player', gems({ kim: 3 }), 1).state.enemy.hp, 18)

// --- kẻ địch cũng xếp ngọc để tấn công: sát thương theo power, giáp pet chặn trước ---
const foe = withEnemy(base, { element: 'tho', power: 1 })
assert.equal(foe.player.hp - applyGems({ ...foe, turn: 'enemy' }, 'enemy', gems({ kim: 3 }), 1).state.player.hp, 12)
const shielded = withPlayer({ ...foe, turn: 'enemy' }, { shield: 5 })
const r = applyGems(shielded, 'enemy', gems({ kim: 3 }), 1).state
assert.equal(r.player.shield, 0)
assert.equal(shielded.player.hp - r.player.hp, 7)
const weak = withEnemy(base, { element: 'tho', power: 0.5 })
assert.equal(weak.player.hp - applyGems({ ...weak, turn: 'enemy' }, 'enemy', gems({ kim: 3 }), 1).state.player.hp, 6)

// --- kẻ địch hồi máu / nạp Nộ / dựng giáp từ ngọc của nó ---
const hurtFoe = withEnemy({ ...base, turn: 'enemy' }, { element: 'thuy', power: 1, hp: 50 })
assert.ok(applyGems(hurtFoe, 'enemy', gems({ moc: 3 }), 1).state.enemy.hp > 50)
const ragey = applyGems(withEnemy({ ...base, turn: 'enemy' }, { element: 'thuy', power: 1 }), 'enemy', gems({ thuy: 3 }), 1).state
assert.equal(ragey.enemy.rage, 15) // 3 ngọc cùng hệ x 5
assert.equal(ragey.player.rage, 0) // Nộ của pet không bị đụng tới
assert.ok(applyGems(hurtFoe, 'enemy', gems({ tho: 3 }), 1).state.enemy.shield > 0)

// --- ngọc của pet cộng Nộ theo hệ, mỗi pet đúng công thức cũ ---
for (const pet of PETS) {
  const b = createBattle(pet)
  assert.equal(applyGems(b, 'player', { ...zero, [pet.element]: 3 }, 1).state.player.rage, Math.round(15 * pet.rageMul))
  const other = ELEMENTS.find((e) => e !== pet.element)!
  assert.equal(applyGems(b, 'player', { ...zero, [other]: 3 }, 1).state.player.rage, Math.round(3 * pet.rageMul))
}

// --- kỹ năng: chỉ dùng trong lượt của mình ---
const ready = withEnemy(withPlayer(base, { rage: 100 }), { element: 'kim', hp: 500, maxHp: 500 })
assert.ok(canUseSkill(ready))
assert.ok(!canUseSkill({ ...ready, turn: 'enemy' }))
assert.equal(ready.enemy.hp - useSkill(ready).state.enemy.hp, Math.round(hoaHo.skill.damage! * 1.5)) // x1.5 khắc chế
assert.equal(useSkill({ ...ready, turn: 'enemy' }).state.enemy.hp, 500)
// kỹ năng choáng: kẻ địch mất lượt kế tiếp
const mocLoc = createBattle(PETS.find((p) => p.id === 'bulbasaur')!)
const stunned = useSkill(withEnemy(withPlayer(mocLoc, { rage: 100 }), { hp: 500, maxHp: 500 })).state
assert.ok(stunned.enemy.stunned)
const skipped = passTurn(stunned)
assert.equal(skipped.state.turn, 'player') // lượt kẻ địch bị bỏ qua
assert.equal(skipped.state.enemy.stunned, false)
assert.ok(skipped.events.some((e) => e.text.includes('Mất lượt')))

// --- kỹ năng kẻ địch ---
const cast = withEnemy({ ...base, turn: 'enemy' }, { rage: 100, element: 'tho', windupNeed: 0 })
assert.ok(canEnemyCast(cast))
assert.ok(!canEnemyCast({ ...cast, turn: 'player' }))
const afterCast = enemyCastSkill(cast).state
assert.equal(afterCast.enemy.rage, 0)
assert.equal(cast.player.hp - afterCast.player.hp, cast.enemy.skill.damage)

// --- lượt và đồng hồ ---
assert.equal(base.turn, 'player')
const p1 = passTurn(base).state
assert.equal(p1.turn, 'enemy')
assert.equal(p1.turnLeft, BALANCE.turnMs)
assert.equal(passTurn(p1).state.turn, 'player')
assert.equal(tickTurn(base, 1000).turnLeft, BALANCE.turnMs - 1000)
assert.equal(tickTurn(base, BALANCE.turnMs * 2).turnLeft, 0)

// --- thắng / thua / Boss ---
let run = createBattle(hoaHo, RUN)
for (let i = 1; i < TOTAL; i++) run = nextStage(run)
assert.equal(run.status, 'playing')
assert.ok(run.enemy.boss)
assert.equal(run.turn, 'player')
const dying = withEnemy(run, { hp: 1, element: 'tho' })
assert.equal(applyGems(dying, 'player', gems({ kim: 3 }), 1).state.status, 'won')
const mid = withEnemy(createBattle(hoaHo, RUN), { hp: 1 })
assert.equal(applyGems(mid, 'player', gems({ kim: 3 }), 1).state.status, 'stageClear')
const lose = withPlayer({ ...createBattle(hoaHo, RUN), turn: 'enemy' }, { hp: 1 })
assert.equal(applyGems(withEnemy(lose, { element: 'tho', power: 1 }), 'enemy', gems({ kim: 3 }), 1).state.status, 'lost')
// Boss vô hệ: không bị ảnh hưởng bởi tương khắc
assert.equal(applyGems({ ...run, enemy: { ...run.enemy, element: 'kim' } }, 'player', gems({ kim: 3 }), 1).state.enemy.hp, run.enemy.maxHp - 12)

// --- AI: luôn chọn nước hợp lệ; không sai thì chọn nước ăn nhiều ngọc hơn nước ngẫu nhiên ---
const board = createBoard()
const mv = chooseEnemyMove(board, withEnemy({ ...base, turn: 'enemy' }, { mistake: 0 }))
assert.ok(mv)
const sure = withEnemy({ ...base, turn: 'enemy' }, { mistake: 0, power: 1, element: 'kim' })
assert.deepEqual(chooseEnemyMove(board, sure, () => 0.5), chooseEnemyMove(board, sure, () => 0.5)) // xác định khi rand cố định

// --- XP và tiến hóa ---
const evoBase = createBattle(hoaHo, RUN)
assert.equal(evoBase.form, 0)
assert.equal(currentForm(evoBase).name, 'Charmander')
// ngọc xếp được cho XP: ngọc cùng hệ (Hỏa) nhiều hơn ngọc khác
const own = applyGems(evoBase, 'player', gems({ hoa: 3 }), 1).state.xp
const oth = applyGems(evoBase, 'player', gems({ thuy: 3 }), 1).state.xp
assert.ok(own > oth && oth === 3 * BALANCE.xpGem)
// kẻ địch xếp ngọc không cho pet XP
assert.equal(applyGems({ ...evoBase, turn: 'enemy' }, 'enemy', gems({ kim: 3 }), 1).state.xp, 0)
// đủ mốc: tiến hóa dạng 2, tăng máu tối đa, hồi máu, đổi tên, chiêu mạnh hơn
const hurt = { ...evoBase, player: { ...evoBase.player, hp: 50 } }
const e1 = gainXp(hurt, BALANCE.evolveXp[0])
assert.equal(e1.state.form, 1)
assert.equal(e1.state.player.name, 'Charmeleon')
assert.ok(e1.state.player.maxHp > evoBase.player.maxHp && e1.state.player.hp > 50)
assert.ok(e1.state.player.power > evoBase.player.power)
assert.ok(currentForm(e1.state).skill.damage! > evoBase.pet.skill.damage!)
assert.ok(e1.events.some((e) => e.text.startsWith('Tiến hóa')))
// một lần nhận rất nhiều XP: lên thẳng dạng 3, không vượt quá dạng cuối
const e3 = gainXp(evoBase, 9999)
assert.equal(e3.state.form, 2)
assert.equal(gainXp(e3.state, 500).state.form, 2)
// kết liễu kẻ địch thưởng XP và giữ nguyên dạng khi sang màn sau
const killed = applyGems(withEnemy(evoBase, { hp: 1, element: 'tho' }), 'player', gems({ kim: 3 }), 1).state
assert.equal(killed.status, 'stageClear')
assert.ok(killed.xp >= BALANCE.xpKill)
const afterClear = { ...e1.state, status: 'stageClear' as const }
assert.equal(nextStage(afterClear).form, 1)
assert.equal(nextStage(afterClear).xp, e1.state.xp)
// mọi pokemon đều có đủ 3 dạng với chỉ số tăng dần
for (const pet of PETS) {
  assert.equal(pet.forms.length, 3)
  assert.ok(pet.forms[1].maxHp > pet.forms[0].maxHp && pet.forms[2].maxHp > pet.forms[1].maxHp)
  assert.ok(pet.forms[2].skill.damage! > pet.forms[1].skill.damage! && pet.forms[1].skill.damage! > pet.forms[0].skill.damage!)
}

// =====================  Chuyến đi, kẻ địch, thưởng  =====================

// --- bản đồ: nhiều tầng, rẽ nhánh không cắt nhau, Boss ở cuối, kẻ địch hợp lệ ---
const depths = new Set<number>()
for (let i = 0; i < 300; i++) {
  const m = buildMap()
  const D = m.length
  depths.add(D)
  assert.ok(D >= 9 && D <= 11)
  assert.deepEqual(m[0].map((n) => n.kind), ['normal'])
  assert.deepEqual(m[D - 1].map((n) => n.kind), ['boss'])
  assert.deepEqual(m[D - 2].map((n) => n.kind), ['rest', 'shop'])
  for (let L = 1; L < D - 2; L++) {
    assert.ok(m[L].length >= 2 && m[L].length <= 4)
    assert.ok(m[L].some((n) => n.kind === 'normal' || n.kind === 'elite'), 'mỗi tầng giữa có ít nhất một trận')
    if (L < 3) assert.ok(!m[L].some((n) => n.kind === 'elite' || n.kind === 'rest'))
  }
  const mid = m.slice(1, D - 2).flat()
  assert.ok(mid.some((n) => n.kind === 'treasure') && mid.some((n) => n.kind === 'shop'))
  for (let L = 0; L < D - 1; L++) {
    const edges = m[L].flatMap((n, i) => n.next.map((j) => [i, j]))
    assert.ok(m[L].every((n) => n.next.length > 0 && n.next.every((j) => j >= 0 && j < m[L + 1].length)))
    for (let j = 0; j < m[L + 1].length; j++) assert.ok(edges.some(([, b]) => b === j), 'ô nào cũng có đường tới')
    for (const [a, b] of edges) for (const [c, d] of edges) if (a < c) assert.ok(b <= d, 'đường không cắt nhau')
  }
  assert.ok(m[D - 1][0].next.length === 0)
  for (const n of m.flat()) {
    assert.equal(isFight(n.kind), !!n.enemy)
    if (n.enemy) assert.ok([...ENEMIES, ...BOSSES].some((e) => e.id === n.enemy))
    if (n.rule) assert.ok(n.level >= 1.5 && (n.kind === 'normal' || n.kind === 'elite'))
  }
  for (let L = 1; L < D; L++) assert.ok(m[L][0].level > m[L - 1][0].level)
}
assert.ok(depths.size >= 2)
assert.equal(new Set(Array.from({ length: 40 }, () => buildMap().flat().map((n) => n.kind + n.enemy).join())).size > 5, true)

// --- kẻ địch: tinh anh mạnh hơn, Boss mạnh nhất, đặc tính riêng ---
const normalDef = { kind: 'normal' as const, level: 3, enemy: 'torterra' }
const nm = createEnemy(normalDef)
const el = createEnemy({ ...normalDef, kind: 'elite' })
const bs = createEnemy({ ...normalDef, kind: 'boss' })
assert.ok(el.maxHp > nm.maxHp && el.power > nm.power && el.elite && el.traits.length > nm.traits.length)
assert.ok(bs.maxHp > el.maxHp && bs.boss)
for (const d of ENEMIES) {
  const e = createEnemy({ kind: 'normal', level: 1, enemy: d.id })
  assert.equal(e.hp, e.maxHp)
  assert.ok(e.maxHp > 50 && e.skill.damage > 0)
}

// --- đặc tính: Giáp và Hồi phục chạy ở đầu lượt kẻ địch ---
const armored = withEnemy({ ...base, turn: 'enemy' }, { traits: ['armor', 'regen'], hp: 50, shield: 0 })
const up = enemyUpkeep(armored).state.enemy
assert.ok(up.shield > 0 && up.hp > 50)
assert.equal(enemyUpkeep(withEnemy({ ...base, turn: 'enemy' }, { traits: [], hp: 50 })).state.enemy.hp, 50)

// --- cuồng nộ khi còn nửa máu (một lần) ---
const frenzy = withEnemy({ ...base, turn: 'player' }, { traits: ['frenzy'], element: 'tho', hp: 100, maxHp: 100, power: 1, skill: { name: 'x', damage: 20 } })
const f1 = applyGems(frenzy, 'player', gems({ kim: 15 }), 1).state // 15*4 = 60 sát thương → còn 40/100 máu
assert.ok(f1.enemy.enraged && f1.enemy.power > 1 && f1.enemy.skill.damage > 20)
const f2 = applyGems(f1, 'player', gems({ kim: 1 }), 1).state
assert.equal(f2.enemy.power, f1.enemy.power) // chỉ cuồng nộ một lần

// --- báo trước đòn: tụ lực rồi mới tung; bị đánh đủ mạnh hoặc choáng thì ngắt ---
const slow = withEnemy({ ...base, turn: 'enemy' }, { rage: 100, windupNeed: 1, winding: 0, element: 'tho' })
assert.ok(!canEnemyCast(slow))
const wound = chargeWindup(slow)
assert.equal(wound.state.enemy.winding, 1)
assert.ok(wound.events.some((e) => e.text.includes('tụ lực')))
assert.ok(canEnemyCast(wound.state))
assert.equal(chargeWindup(wound.state).state.enemy.winding, 1) // đủ rồi thì không tăng thêm
assert.equal(enemyCastSkill(wound.state).state.enemy.winding, 0) // tung xong reset
const heavy = withEnemy({ ...base, turn: 'player' }, { rage: 100, windupNeed: 2, winding: 1, maxHp: 100, hp: 100, element: 'tho' })
const small = applyGems(heavy, 'player', gems({ kim: 3 }), 1).state // 12 dmg < 20%
assert.equal(small.enemy.winding, 1)
const big = applyGems(small, 'player', gems({ kim: 3 }), 1).state // tổng 24 ≥ 20 máu → ngắt
assert.equal(big.enemy.winding, 0)
assert.ok(big.enemy.rage < 100)
const stunSkill = useSkill(withEnemy(withPlayer({ ...mocLoc, turn: 'player' }, { rage: 100 }), { hp: 500, maxHp: 500, winding: 1, windupNeed: 2, rage: 100 })).state
assert.equal(stunSkill.enemy.winding, 0)

// --- hiệu ứng xấu: độc, phong ấn, suy yếu ---
const poisonCast = { ...withEnemy({ ...base, turn: 'enemy' }, { rage: 100, windupNeed: 0, element: 'tho', skill: { name: 'x', damage: 10, effect: 'poison' as const } }) }
const pz = enemyCastSkill(poisonCast).state
assert.equal(pz.ailments.poison, BALANCE.poisonTurns)
const tick2 = passTurn(pz).state // kẻ địch tung chiêu xong, về lượt pet → độc phát tác
assert.ok(tick2.player.hp < pz.player.hp)
assert.equal(tick2.ailments.poison, BALANCE.poisonTurns - 1)
const sealCast = enemyCastSkill({ ...poisonCast, enemy: { ...poisonCast.enemy, skill: { name: 'x', damage: 10, effect: 'seal' } } }).state
assert.equal(sealCast.ailments.seal, BALANCE.sealTurns)
assert.ok(!canUseSkill({ ...withPlayer(sealCast, { rage: 100 }), turn: 'player' }))
let sealT = passTurn({ ...sealCast, turn: 'player' }).state
sealT = passTurn(passTurn(sealT).state).state
assert.equal(sealT.ailments.seal, 0)
const weakened = { ...base, ailments: { ...base.ailments, weaken: 2 } }
const wd = (b: BattleState) => b.enemy.hp - applyGems(withEnemy(b, { element: 'tho' }), 'player', gems({ kim: 3 }), 1).state.enemy.hp
assert.ok(wd(weakened) < wd(base))
// Bùa Hộ Mệnh: miễn nhiễm phong ấn
const warded = { ...poisonCast, relics: ['ward'] }
assert.equal(enemyCastSkill({ ...warded, enemy: { ...warded.enemy, skill: { name: 'x', damage: 10, effect: 'seal' } } }).state.ailments.seal, 0)

// --- luật màn ---
const surge = { ...base, run: base.run.map((n, i) => (i === 0 ? { ...n, rule: { type: 'surge' as const, element: 'kim' as const } } : n)) }
const plain = withEnemy(base, { element: 'tho' })
const surged = withEnemy(surge, { element: 'tho' })
assert.ok(plain.enemy.hp - applyGems(surged, 'player', gems({ kim: 3 }), 1).state.enemy.hp > plain.enemy.hp - applyGems(plain, 'player', gems({ kim: 3 }), 1).state.enemy.hp)
const swiftRun = { ...base, run: base.run.map((n, i) => (i === 0 ? { ...n, rule: { type: 'swift' as const } } : n)) }
assert.equal(turnTime(swiftRun, 'player'), BALANCE.swiftMs)
assert.equal(turnTime(swiftRun, 'enemy'), BALANCE.turnMs)
const limited = { ...base, stageTurns: 0, run: base.run.map((n, i) => (i === 0 ? { ...n, rule: { type: 'limit' as const, turns: 2 } } : n)) }
const l1 = passTurn(limited).state
assert.ok(!l1.enemy.enraged)
const l2 = passTurn(passTurn(l1).state).state
assert.ok(l2.enemy.enraged && l2.enemy.rage === l2.enemy.maxRage)

// --- thưởng sau trận: chọn vật phẩm, cộng dồn, Tinh anh chọn 2 lần ---
const won1 = applyGems(withEnemy(createBattle(hoaHo, RUN), { hp: 1, element: 'tho' }), 'player', gems({ kim: 3 }), 1).state
assert.equal(won1.status, 'stageClear')
const rw = toReward(won1, () => 0.1)
assert.equal(rw.status, 'reward')
assert.equal(rw.offer.length, 4)
assert.equal(rw.offer[3], 'heal')
assert.equal(new Set(rw.offer).size, 4)
assert.equal(rw.picks, 1)
const chosen = pickReward(rw, rw.offer[0])
assert.ok(chosen.status === 'playing' || chosen.status === 'rest')
assert.equal(chosen.stage, 2)
assert.equal(chosen.relics.length, 1)
assert.equal(pickReward(rw, 'không-có').status, 'reward') // lựa chọn không hợp lệ bị bỏ qua
const eliteWin = toReward({ ...won1, enemy: { ...won1.enemy, elite: true } })
assert.equal(eliteWin.picks, 2)
const first = pickReward(eliteWin, eliteWin.offer[0])
assert.equal(first.status, 'reward')
assert.equal(first.picks, 1)
assert.equal(first.relics.length, 1)
assert.equal(pickReward(first, first.offer[0]).stage, 2)
// nghỉ ngơi hồi máu
const injured = toReward({ ...won1, player: { ...won1.player, hp: 10 } })
assert.ok(pickReward(injured, 'heal').player.hp > 10 + Math.round(won1.player.maxHp * BALANCE.stageHeal) - 1)
// mọi vật phẩm có hiệu lực đúng
const withRelic = (id: string, n = 1) => ({ ...base, relics: Array(n).fill(id) })
const dmgOf = (b: BattleState) => b.enemy.hp - applyGems(withEnemy(b, { element: 'tho' }), 'player', gems({ kim: 3 }), 1).state.enemy.hp
assert.ok(dmgOf(withRelic('ember')) > dmgOf(base))
assert.ok(dmgOf(withRelic('ember', 2)) > dmgOf(withRelic('ember')))
const rageOf = (b: BattleState) => applyGems(b, 'player', gems({ hoa: 3 }), 1).state.player.rage
assert.ok(rageOf(withRelic('focus')) > rageOf(base))
const xpOf = (b: BattleState) => applyGems(b, 'player', gems({ hoa: 3 }), 1).state.xp
assert.ok(xpOf(withRelic('sage')) > xpOf(base))
const healOf = (b: BattleState) => applyGems(withPlayer(b, { hp: 10 }), 'player', gems({ moc: 3 }), 1).state.player.hp
assert.ok(healOf(withRelic('tide')) > healOf(base))
const shOf = (b: BattleState) => applyGems(b, 'player', gems({ tho: 3 }), 1).state.player.shield
assert.ok(shOf(withRelic('bulwark')) > shOf(base))
const comboOf = (b: BattleState) => dmgOf({ ...b })
const c3 = (b: BattleState) => b.enemy.hp - applyGems(withEnemy(b, { element: 'tho' }), 'player', gems({ kim: 3 }), 3).state.enemy.hp
assert.ok(c3(withRelic('chain')) > c3(base))
void comboOf
assert.equal(turnTime(withRelic('clock'), 'player'), BALANCE.turnMs + 3000)
const vamp = withPlayer(withRelic('vampire'), { hp: 50 })
assert.ok(applyGems(withEnemy(vamp, { element: 'tho' }), 'player', gems({ kim: 3 }), 1).state.player.hp > 50)
const mightOf = (b: BattleState) => b.enemy.hp - useSkill(withEnemy(withPlayer(b, { rage: 100 }), { element: 'tho', hp: 500, maxHp: 500 })).state.enemy.hp
assert.ok(mightOf(withRelic('might')) > mightOf(base))
// Sinh Mệnh: máu tối đa tăng và giữ khi tiến hóa
const vit = pickReward({ ...toReward(won1), offer: ['vitality', 'heal'] }, 'vitality')
assert.ok(vit.player.maxHp > won1.player.maxHp && vit.bonusHp > 0)
const vitEvo = gainXp(vit, 9999).state
assert.equal(vitEvo.player.maxHp, vitEvo.pet.forms[2].maxHp + vit.bonusHp)
// Khởi Nộ và Hồi Sinh khi sang trận mới
const sparky = nextStage({ ...withRelic('spark'), status: 'stageClear' })
assert.ok(sparky.player.rage >= 35)
assert.ok(nextStage({ ...withRelic('recover', 2), status: 'stageClear', player: { ...base.player, hp: 10 } }).player.hp > nextStage({ ...base, status: 'stageClear', player: { ...base.player, hp: 10 } }).player.hp)
assert.equal(RELICS.length, new Set(RELICS.map((r) => r.id)).size)
assert.equal(countRelic(['a', 'b', 'a'], 'a'), 2)
// không đưa ra vật phẩm đã đạt tối đa
const maxed = { ...won1, relics: RELICS.slice(0, 11).flatMap((r) => [r.id, r.id, r.id]) }
const mo = toReward(maxed).offer
assert.ok(mo.filter((id) => id !== 'heal').every((id) => !maxed.relics.includes(id)))

// --- điểm nghỉ ---
const restIdx = RUN.findIndex((n) => n.kind === 'rest')
let atRest = createBattle(hoaHo, RUN)
for (let i = 0; i < restIdx; i++) atRest = nextStage({ ...atRest, status: 'stageClear' })
assert.equal(atRest.status, 'rest')
assert.equal(atRest.stage, restIdx + 1)
const hurtRest = withPlayer(atRest, { hp: 20 })
const healed = chooseRest(hurtRest, 'heal').state
assert.ok(healed.player.hp > 20 + Math.round(hurtRest.player.maxHp * 0.4))
assert.equal(healed.stage, restIdx + 2)
assert.equal(healed.status, RUN[restIdx + 1].kind === 'rest' ? 'rest' : 'playing')
const trained = chooseRest(atRest, 'xp')
assert.ok(trained.state.xp >= atRest.xp + BALANCE.restXp)
assert.equal(chooseRest(base, 'heal').state, base) // không ở điểm nghỉ thì bỏ qua

// --- chạy hết chuyến đi (thắng liên tục) ---
let tour = createBattle(hoaHo, RUN)
for (let guard = 0; guard < 60 && tour.status !== 'won'; guard++) {
  if (tour.status === 'rest') tour = chooseRest(tour, 'heal').state
  else if (tour.status === 'reward') tour = pickReward(tour, tour.offer[0])
  else if (tour.status === 'stageClear') tour = toReward(tour)
  else tour = applyGems({ ...withEnemy(tour, { hp: 1, element: 'tho' }), turn: 'player' }, 'player', gems({ kim: 3 }), 1).state
}
assert.equal(tour.status, 'won')
assert.equal(tour.stage, TOTAL)

// --- kẻ địch tiến hóa: nhận XP từ ngọc và theo lượt, mạnh lên, đổi hình nếu có dạng kế tiếp ---
const chick = createEnemy({ kind: 'normal', level: 2, enemy: 'combusken' })
assert.equal(chick.form, 0)
assert.deepEqual(chick.evoIds, ['blaziken'])
const evoB = { ...base, turn: 'enemy' as const, enemy: { ...chick, element: 'hoa' as const } }
// ngọc của kẻ địch cho XP, ngọc cùng hệ nhiều hơn
const exOwn = applyGems(evoB, 'enemy', gems({ hoa: 3 }), 1).state.enemy.xp
const exOth = applyGems(evoB, 'enemy', gems({ thuy: 3 }), 1).state.enemy.xp
assert.ok(exOwn > exOth && exOth > 0)
// mỗi lượt cũng nhận XP
assert.equal(enemyUpkeep(evoB).state.enemy.xp, BALANCE.enemyXpTurn)
// đủ mốc: dạng 2 đổi hình/tên/chiêu, máu và sức mạnh tăng, hồi máu
const hurtE = { ...evoB, enemy: { ...evoB.enemy, hp: 20, xp: BALANCE.enemyEvolveXp[0] - 1 } }
const ev = enemyUpkeep(hurtE)
assert.equal(ev.state.enemy.form, 1)
assert.equal(ev.state.enemy.id, 'blaziken')
assert.equal(ev.state.enemy.name, 'Blaziken')
assert.ok(ev.state.enemy.maxHp > hurtE.enemy.maxHp && ev.state.enemy.hp > 20 + (ev.state.enemy.maxHp - hurtE.enemy.maxHp))
assert.ok(ev.state.enemy.power > hurtE.enemy.power && ev.state.enemy.skill.damage > hurtE.enemy.skill.damage)
assert.ok(ev.events.some((e) => e.side === 'enemy' && e.text.startsWith('Tiến hóa')))
// loài không có dạng kế tiếp vẫn mạnh lên (giữ hình), tối đa 2 lần
const karp = { ...evoB, enemy: { ...createEnemy({ kind: 'normal', level: 2, enemy: 'ca-hay' }), xp: 9999 } }
const kEv = enemyUpkeep(karp).state.enemy
assert.equal(kEv.form, 2)
assert.equal(kEv.id, 'ca-hay')
assert.equal(enemyUpkeep({ ...evoB, enemy: kEv }).state.enemy.form, 2)
// Tinh anh và Boss giữ hậu tố tên
const eliteC = createEnemy({ kind: 'elite', level: 3, enemy: 'combusken' })
assert.equal(enemyUpkeep({ ...evoB, enemy: { ...eliteC, xp: BALANCE.enemyEvolveXp[0] } }).state.enemy.name, 'Blaziken Tinh Anh')

// --- Mega: chỉ ở dạng cuối, đầy Nộ, trong lượt mình, mỗi trận một lần ---
const finalB = gainXp(createBattle(hoaHo, RUN), 9999).state
const readyMega = withEnemy(withPlayer(finalB, { rage: 100, hp: 100 }), { element: 'tho', hp: 500, maxHp: 500 })
assert.ok(canMega(readyMega))
assert.ok(!canMega(withPlayer(readyMega, { rage: 50 }))) // chưa đủ Nộ
assert.ok(!canMega({ ...readyMega, turn: 'enemy' }))
assert.ok(!canMega(withPlayer(gainXp(createBattle(hoaHo, RUN), BALANCE.evolveXp[0]).state, { rage: 100 }))) // chưa tới dạng cuối
const mg = activateMega(readyMega)
assert.equal(mg.state.mega, BALANCE.megaTurns)
assert.ok(mg.state.megaUsed && mg.state.player.rage === 0 && mg.state.player.hp > 100 && mg.state.player.shield >= BALANCE.megaShield)
assert.ok(!canMega(withPlayer(mg.state, { rage: 100 }))) // đã Mega, không dùng lại trong trận
const lowRage = withPlayer(readyMega, { rage: 10 })
assert.equal(activateMega(lowRage).state, lowRage)
// Mega: ngọc, nạp Nộ và kỹ năng mạnh hơn
const gemDmg = (b: BattleState) => b.enemy.hp - applyGems(b, 'player', gems({ kim: 3 }), 1).state.enemy.hp
const normalF = withPlayer(withEnemy(finalB, { element: 'tho' }), { rage: 0 })
assert.ok(gemDmg({ ...normalF, mega: 3 }) > gemDmg(normalF))
const rg = (b: BattleState) => applyGems(b, 'player', gems({ hoa: 3 }), 1).state.player.rage
assert.ok(rg({ ...normalF, mega: 3 }) > rg(normalF))
const sk = (b: BattleState) => b.enemy.hp - useSkill(withEnemy(withPlayer(b, { rage: 100 }), { element: 'tho', hp: 900, maxHp: 900 })).state.enemy.hp
assert.ok(sk({ ...normalF, mega: 3 }) > sk(normalF))
// Mega giảm theo lượt của pet, hết thì báo; sang trận mới thì dùng lại được
let mt: BattleState = { ...mg.state, turn: 'player' }
for (let i = 0; i < BALANCE.megaTurns; i++) mt = passTurn({ ...passTurn(mt).state, turn: 'player' }).state
assert.equal(mt.mega, 0)
assert.ok(passTurn({ ...mg.state, mega: 1, turn: 'player' }).events.some((e) => e.text === 'Hết Mega'))
assert.equal(nextStage({ ...mg.state, status: 'stageClear' }).megaUsed, false)
assert.equal(nextStage({ ...mg.state, status: 'stageClear' }).mega, 0)

// --- chướng ngại bàn cờ do kẻ địch / luật màn ---
const onix = createEnemy({ kind: 'normal', level: 2, enemy: 'heo-rung' })
assert.deepEqual(onix.skill.hazard, { kind: 'rock', count: 3 })
assert.equal(createEnemy({ kind: 'normal', level: 2, enemy: 'empoleon' }).skill.hazard?.kind, 'ice')
assert.equal(createEnemy({ kind: 'normal', level: 2, enemy: 'combusken' }).skill.hazard, undefined)
const castHz = enemyCastSkill({ ...base, turn: 'enemy' as const, enemy: { ...onix, rage: 100, windupNeed: 0, element: 'tho' as const } })
assert.ok(castHz.events.some((e) => e.text === 'Ném đá!'))
assert.ok(enemyCastSkill({ ...base, turn: 'enemy' as const, enemy: { ...createEnemy({ kind: 'normal', level: 2, enemy: 'empoleon' }), rage: 100, windupNeed: 0 } }).events.some((e) => e.text === 'Đóng băng!'))
// tiến hóa đổi chiêu: Grotle → Torterra vẫn thả đá (nhiều hơn)
const grotle = createEnemy({ kind: 'normal', level: 2, enemy: 'grotle' })
assert.equal(grotle.skill.hazard?.count, 2)
const torterra = enemyUpkeep({ ...base, turn: 'enemy' as const, enemy: { ...grotle, xp: BALANCE.enemyEvolveXp[0] } }).state.enemy
assert.equal(torterra.id, 'torterra')
assert.equal(torterra.skill.hazard?.count, 3)
// chuyến đi có thể sinh luật Đống Đổ Nát / Băng Giá
const ruleTypes = new Set<string>()
for (let i = 0; i < 400; i++) for (const n of buildMap().flat()) if (n.rule) ruleTypes.add(n.rule.type)
assert.ok(ruleTypes.has('rubble') && ruleTypes.has('frost'))

// --- bản đồ rẽ nhánh: nhiều lối thì dừng chờ chọn, chọn sai lối bị bỏ qua ---
const R = (k: StageDef['kind'], lv: number, next: number[], enemy?: string) => ({ kind: k, level: lv, enemy, next })
const MAP = [
  [R('normal', 1, [0, 1, 2], tierFoe(1))],
  [R('shop', 2, [0]), R('event', 2, [0]), R('treasure', 2, [0])],
  [R('elite', 3, [0], tierFoe(2))],
  [R('boss', 5, [], BOSSES[0].id)],
]
const mb = createBattle(hoaHo, MAP)
assert.deepEqual(nextOptions(mb), [0, 1, 2])
const kill = (b: BattleState) => applyGems({ ...withEnemy(b, { hp: 1, element: 'tho' }), turn: 'player' }, 'player', gems({ kim: 3 }), 1).state
const cleared1 = kill(mb)
assert.equal(cleared1.status, 'stageClear')
assert.equal(cleared1.coins, coinReward(mb))
assert.ok(cleared1.coins > 0)
const atMap = pickReward(toReward(cleared1, () => 0.3), 'heal')
assert.equal(atMap.status, 'map')
assert.equal(atMap.stage, 1)
assert.equal(chooseNode(atMap, 5), atMap) // lối không tồn tại
assert.equal(chooseNode(mb, 0), mb) // không ở bản đồ
// cửa hàng: mua khi đủ xu, không mua lại món đã bán, rời đi sang tầng sau
const shop = chooseNode({ ...atMap, coins: 500 }, 0, () => 0.2)
assert.equal(shop.status, 'shop')
assert.equal(shop.stage, 2)
assert.deepEqual(shop.path, [0, 0])
assert.equal(shop.shop.length, 6) // 3 vật phẩm, bình máu, sách XP, Bóng
assert.ok(shop.shop.some((it) => relicOf(it.id)?.mechanic))
const r0 = shop.shop.findIndex((it) => relicOf(it.id))
const bought = buyItem(shop, r0).state
assert.equal(bought.coins, 500 - shop.shop[r0].price)
assert.ok(bought.relics.includes(shop.shop[r0].id) && bought.shop[r0].sold)
assert.equal(buyItem(bought, r0).state, bought)
assert.equal(buyItem({ ...shop, coins: 1 }, r0).state.coins, 1) // thiếu xu
const xpI = shop.shop.findIndex((it) => it.id === 'xp')
assert.equal(buyItem(shop, xpI).state.xp, shop.xp + BALANCE.shopXp)
const healI = shop.shop.findIndex((it) => it.id === 'heal')
assert.ok(buyItem(withPlayer(shop, { hp: 10 }), healI).state.player.hp > 10)
const afterShop = leaveNode(bought)
assert.equal(afterShop.status, 'playing')
assert.ok(afterShop.enemy.elite)
assert.equal(afterShop.stage, 3)
assert.equal(afterShop.player.hp, bought.player.hp) // rời cửa hàng không hồi máu
// rương báu: nhận xu và chọn 1 vật phẩm (không có lựa chọn hồi máu), chọn xong đi tiếp
const chest = chooseNode(atMap, 2)
assert.equal(chest.status, 'treasure')
const opened = openTreasure(chest, () => 0.5)
assert.equal(opened.state.status, 'reward')
assert.ok(opened.state.coins > chest.coins)
assert.ok(!opened.state.offer.includes('heal') && opened.state.offer.some((id) => relicOf(id)?.mechanic))
assert.equal(pickReward(opened.state, opened.state.offer[0]).stage, 3)
// sự kiện: mỗi lựa chọn đều có kết quả; thiếu xu thì không chọn được; thách đấu mở trận tinh anh
const evAt = chooseNode({ ...atMap, coins: 0 }, 1)
assert.equal(evAt.status, 'event')
for (const ev of EVENTS)
  ev.choices.forEach((c, i) => {
    const st = { ...evAt, coins: 100, event: { id: ev.id } }
    const r = chooseEvent(st, i, () => 0.1).state
    if (c.outcomes.some((o) => o.outcome.fight)) {
      assert.equal(r.status, 'playing')
      assert.ok(r.enemy.elite)
      assert.equal(stageKind(r), 'elite')
    } else {
      assert.ok(r.event?.result)
      assert.ok(r.coins >= 100 - (c.cost ?? 0))
      assert.ok(r.player.hp >= 1)
      assert.equal(leaveNode(r).stage, 3)
      assert.equal(chooseEvent(r, i).state, r) // đã chọn rồi
    }
    if (c.cost) assert.equal(chooseEvent({ ...st, coins: c.cost - 1 }, i).state.event?.result, undefined)
  })
assert.equal(leaveNode(evAt), evAt) // chưa chọn thì chưa đi được
// chạy hết bản đồ rẽ nhánh tới Boss
let walk = createBattle(hoaHo)
for (let guard = 0; guard < 200 && walk.status !== 'won'; guard++) {
  if (walk.status === 'map') walk = chooseNode(walk, nextOptions(walk)[0])
  else if (walk.status === 'rest') walk = chooseRest(walk, 'heal').state
  else if (walk.status === 'reward') walk = pickReward(walk, walk.offer[0])
  else if (walk.status === 'stageClear') walk = toReward(walk)
  else if (walk.status === 'treasure') walk = openTreasure(walk).state
  else if (walk.status === 'shop') walk = leaveNode(walk)
  else if (walk.status === 'event') {
    const ev = EVENTS.find((e) => e.id === walk.event!.id)!
    const pick = walk.event!.id === 'duel' ? 0 : ev.choices.findIndex((c) => (c.cost ?? 0) <= walk.coins)
    walk = walk.event?.result ? leaveNode(walk) : chooseEvent(walk, pick).state
  }
  else walk = kill(walk)
}
assert.equal(walk.status, 'won')
assert.equal(walk.stage, walk.map.length)
assert.equal(walk.path.length, walk.map.length)

// --- vật phẩm cơ chế ---
const furyOf = (b: BattleState, combo: number) => applyGems(b, 'player', gems({ kim: 3 }), combo).state.player.rage
assert.equal(furyOf(withRelic('fury'), 3) - furyOf(base, 3), 5)
assert.equal(furyOf(withRelic('fury'), 2), furyOf(base, 2))
const thornCast = (b: BattleState) => enemyCastSkill({ ...b, turn: 'enemy' as const, enemy: { ...b.enemy, rage: 100, windupNeed: 0, skill: { name: 'x', damage: 20 } } }).state.enemy.hp
assert.ok(thornCast(withRelic('thorns')) < thornCast(base))
assert.ok(coinReward(withRelic('greed')) > coinReward(base))
assert.equal(boardOpts(base).fourSpecial, 'bomb')
assert.equal(boardOpts(withRelic('storm')).fourSpecial, 'lightning')
assert.equal(startBombs(withRelic('powder', 2)), 2)
const four: Board = createBoard().map((row) => row.map((t) => t && { ...t, special: undefined }))
const types = ['kim', 'moc', 'thuy', 'hoa', 'tho'] as const
for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) four[r][c] = { id: r * 8 + c, type: types[(r * 2 + c) % 5] }
for (let c = 0; c < 4; c++) four[0][c] = { id: 900 + c, type: 'kim' }
four[1][0] = { ...four[1][0]!, type: 'tho' }
assert.equal(resolveMatches(four).spawns[0]?.special, 'bomb')
assert.equal(resolveMatches(four, [], { fourSpecial: 'lightning' }).spawns[0]?.special, 'lightning')
assert.equal(placeSpecials(createBoard(), 'bomb', 2).flat().filter((t) => t?.special === 'bomb').length, 2)
assert.ok(RELICS.filter((r) => r.mechanic).length >= 3)

// --- chiêu lúc Mega: đổi tên, sát thương/hồi máu/giáp x1.5, Mộc khoá Nộ ---
const megaOf = (pet: typeof hoaHo) => {
  let b = gainXp(createBattle(pet, RUN), 9999).state
  b = withEnemy(withPlayer(b, { rage: 100, hp: 1, shield: 0 }), { element: 'tho', hp: 5000, maxHp: 5000, shield: 0 })
  const plain = b
  const mega = { ...activateMega(b).state, player: { ...b.player, rage: 100, hp: 1, shield: 0 } }
  return { plain, mega }
}
const fire = megaOf(hoaHo)
assert.equal(skillInfo(fire.plain)!.name, currentForm(fire.plain).skill.name)
assert.equal(skillInfo(fire.mega)!.name, `Mega · ${currentForm(fire.mega).skill.name}`)
assert.ok(skillInfo(fire.mega)!.mega && !skillInfo(fire.plain)!.mega)
const hitBy = (b: BattleState) => b.enemy.hp - useSkill(b).state.enemy.hp
assert.equal(hitBy(fire.mega), Math.round(hitBy(fire.plain) * BALANCE.megaSkill))
const water = megaOf(PETS.find((p) => p.element === 'thuy')!)
const wPlain = useSkill(water.plain).state.player
const wMega = useSkill(water.mega).state.player
assert.ok(wMega.hp - 1 > wPlain.hp - 1, 'Mega hồi máu nhiều hơn')
assert.equal(wMega.shield, Math.round(currentForm(water.plain).skill.shield! * BALANCE.megaSkill))
assert.ok(skillInfo(water.mega)!.desc.includes(`+${wMega.shield} giáp`))
const leaf = megaOf(PETS.find((p) => p.element === 'moc')!)
assert.equal(useSkill(leaf.plain).state.enemy.rageLock, 0)
const locked = useSkill(leaf.mega)
assert.equal(locked.state.enemy.rageLock, BALANCE.megaRageLock)
assert.ok(locked.events.some((e) => e.text === 'Khoá Nộ!'))
assert.ok(skillInfo(leaf.mega)!.desc.includes('khoá Nộ'))
// bị khoá Nộ: xếp ngọc không nạp Nộ; hết lượt của nó thì mở khoá
const lk = { ...locked.state, turn: 'enemy' as const, enemy: { ...locked.state.enemy, stunned: false, rage: 0 } }
assert.equal(applyGems(lk, 'enemy', gems({ hoa: 3, kim: 3 }), 1).state.enemy.rage, 0)
assert.ok(applyGems({ ...lk, enemy: { ...lk.enemy, rageLock: 0 } }, 'enemy', gems({ hoa: 3, kim: 3 }), 1).state.enemy.rage > 0)
assert.equal(passTurn(lk).state.enemy.rageLock, 0)
// bị choáng bỏ lượt thì khoá Nộ vẫn còn cho lượt thật kế tiếp
const stunnedPass = passTurn({ ...locked.state, turn: 'player' as const }).state
assert.equal(stunnedPass.turn, 'player')
assert.equal(stunnedPass.enemy.rageLock, BALANCE.megaRageLock)

console.log('combat tests OK')
