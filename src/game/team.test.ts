import assert from 'node:assert/strict'
import { activateMega, applyGems, buyItem, canCapture, canMega, canSwitch, canUseSkill, captureChance, chooseRest, createBattle, createEnemy, nextStage, skillInfo, switchPet, toReward, tryCapture, useSkill } from './combat'
import { BALANCE } from './constants'
import { EMPTY_META, finishRun } from './meta'
import { PETS } from './pets'
import { memberFromEnemy, petFromEnemy, secondSkill } from './team'
import type { BattleState, StageDef } from './types'

const zero = { kim: 0, moc: 0, thuy: 0, hoa: 0, tho: 0 }
const pet = (id: string) => PETS.find((p) => p.id === id)!
const plan = (enemy: string, kind: StageDef['kind'] = 'normal'): StageDef[] => [{ kind, level: 1, enemy }, { kind: 'boss', level: 5, enemy: 'su-tu-lua' }]
const fight = (enemy: string, kind: StageDef['kind'] = 'normal', petId = 'charmander') => createBattle(pet(petId), plan(enemy, kind))
const withEnemyHp = (s: BattleState, pct: number): BattleState => ({ ...s, enemy: { ...s.enemy, hp: Math.round(s.enemy.maxHp * pct), shield: 0 } })
const withBench = (s: BattleState, ...ids: string[]): BattleState => ({ ...s, team: ids.map((id) => ({ ...memberFromEnemy(id, 0, 0), hp: 100 })) })

// --- pet từ kẻ địch: chuỗi tiến hoá của loài, chiêu theo hệ ---
const combusken = petFromEnemy('combusken')
assert.deepEqual(combusken.forms.map((f) => f.id), ['combusken', 'blaziken'])
assert.equal(combusken.element, 'hoa')
assert.ok(combusken.forms[1].maxHp > combusken.forms[0].maxHp && combusken.forms[1].skill.damage! > combusken.forms[0].skill.damage!)
const magnemite = petFromEnemy('meo-xam')
assert.equal(magnemite.element, 'kim')
assert.equal(magnemite.forms.length, 1)
assert.ok(magnemite.skill.pierce && magnemite.skill.hits === 2)
assert.ok(petFromEnemy('grotle').skill.shield! > 0) // hệ Thổ dựng giáp
for (const f of [...combusken.forms, ...magnemite.forms]) assert.ok(f.skill.desc.length > 5)

// --- kỹ năng thứ hai: mở ở dạng 2, mạnh hơn ở dạng 3, tốn 50 Nộ ---
const char = pet('charmander')
assert.equal(secondSkill(char, 0), null)
assert.ok(secondSkill(char, 2)!.damage! > secondSkill(char, 1)!.damage!)
let s2 = { ...fight('combusken'), form: 1 } // Hỏa đánh Hỏa: không khắc
assert.equal(skillInfo(s2, 2)!.cost, BALANCE.skill2Rage)
assert.ok(!canUseSkill({ ...s2, player: { ...s2.player, rage: 40 } }, 2))
assert.ok(!canUseSkill({ ...fight('ca-hay'), player: { ...s2.player, rage: 100 } }, 2)) // dạng 1: chưa có
s2 = { ...s2, player: { ...s2.player, rage: 70 } }
assert.ok(canUseSkill(s2, 2) && !canUseSkill(s2, 1))
const hit2 = useSkill(s2, 2).state
assert.equal(hit2.player.rage, 20)
assert.equal(hit2.enemy.hp, s2.enemy.hp - secondSkill(char, 1)!.damage!)
// xuyên giáp (Kim): bỏ qua giáp
const kim = { ...withBench(fight('sau-xanh'), 'meo-xam') }
let k = switchPet(kim, 0).state
k = { ...k, form: 0, player: { ...k.player, rage: 100 }, enemy: { ...k.enemy, shield: 30 } }
const pierced = useSkill(k).state
assert.equal(pierced.enemy.shield, 30)
assert.ok(pierced.enemy.hp < k.enemy.hp)
// hút máu (Mộc) và giải hiệu ứng (Thủy)
const leaf = { ...fight('ca-hay', 'normal', 'bulbasaur'), form: 1 }
const leafHurt = { ...leaf, player: { ...leaf.player, hp: 50, rage: 50 } }
assert.ok(useSkill(leafHurt, 2).state.player.hp > 50)
const water = { ...fight('combusken', 'normal', 'squirtle'), form: 1 }
const poisoned = { ...water, ailments: { poison: 2, seal: 0, weaken: 2 }, player: { ...water.player, rage: 50 } }
assert.deepEqual(useSkill(poisoned, 2).state.ailments, { poison: 0, seal: 0, weaken: 0 })
assert.ok(!canUseSkill({ ...poisoned, ailments: { poison: 0, seal: 1, weaken: 0 } }, 2)) // phong ấn khoá cả kỹ năng 2

// --- thu phục ---
const base = fight('combusken')
assert.equal(base.balls, BALANCE.startBalls)
assert.equal(captureChance(base), 0) // còn đầy máu
const weak = withEnemyHp(base, 0.3)
assert.ok(captureChance(withEnemyHp(base, 0.05)) > captureChance(weak))
assert.ok(captureChance(weak) > 0 && canCapture(weak))
assert.ok(captureChance({ ...weak, enemy: { ...weak.enemy, stunned: true } }) > captureChance(weak))
const eliteWeak = withEnemyHp(fight('combusken', 'elite'), 0.3)
assert.ok(captureChance(eliteWeak) < captureChance(weak))
assert.equal(captureChance(withEnemyHp({ ...base, enemy: createEnemy({ kind: 'boss', level: 5, enemy: 'su-tu-lua' }) }, 0.05)), 0) // Boss
assert.ok(!canCapture({ ...weak, balls: 0 }))
assert.ok(!canCapture({ ...weak, turn: 'enemy' }))
assert.ok(!canCapture(withBench(weak, 'ca-hay', 'meo-xam'))) // đội đã đủ 3
const miss = tryCapture(weak, () => 0.999)
assert.equal(miss.caught, false)
assert.equal(miss.state.balls, BALANCE.startBalls - 1)
assert.equal(miss.state.enemy.rage, weak.enemy.rage + BALANCE.captureFailRage)
assert.equal(miss.state.status, 'playing')
const got = tryCapture(weak, () => 0)
assert.equal(got.caught, true)
assert.equal(got.state.status, 'stageClear')
assert.equal(got.state.team.length, 1)
assert.equal(got.state.team[0].pet.id, 'combusken')
assert.equal(got.state.team[0].hp, Math.round(got.state.team[0].maxHp * BALANCE.capturedHp))
assert.deepEqual(got.state.tally.caught, ['combusken'])
assert.deepEqual(got.state.tally.kills, ['combusken'])
assert.ok(got.state.coins > weak.coins) // vẫn nhận xu như hạ kẻ địch
assert.equal(toReward(got.state).status, 'reward')
// kẻ địch đã tiến hoá trong trận: vào đội ở dạng tương ứng
const evolvedFoe = { ...weak, enemy: { ...weak.enemy, form: 1, id: 'blaziken' } }
assert.equal(tryCapture(evolvedFoe, () => 0).state.team[0].form, 1)
// pet một dạng không Mega được
assert.equal(memberFromEnemy('ca-hay', 2, 0).form, 0)
// thử thách ngày: kết quả thu phục cố định theo seed
const seededFight = { ...weak, seed: 42 }
assert.equal(tryCapture(seededFight).caught, tryCapture(seededFight).caught)

// --- đổi pet ---
const team = withBench(fight('ca-hay'), 'meo-xam')
const before = { ...team, player: { ...team.player, shield: 20, rage: 60 }, ailments: { poison: 2, seal: 1, weaken: 0 } }
const sw = switchPet(before, 0).state
assert.equal(sw.pet.id, 'meo-xam')
assert.equal(sw.player.element, 'kim')
assert.equal(sw.player.shield, 0)
assert.deepEqual(sw.ailments, { poison: 0, seal: 0, weaken: 0 })
assert.equal(sw.team[0].pet.id, 'charmander')
assert.equal(sw.team[0].rage, 60) // pet xuống dự bị giữ Nộ
assert.equal(switchPet(sw, 0).state.pet.id, 'charmander') // đổi lại
assert.ok(!canSwitch({ ...team, turn: 'enemy' }, 0))
assert.ok(!canSwitch({ ...team, team: [{ ...team.team[0], hp: 0 }] }, 0)) // pet đã gục
assert.ok(canSwitch({ ...team, status: 'map' }, 0)) // ngoài trận: chọn pet đi đầu
const megaOn = { ...activateMega({ ...team, form: 2, player: { ...team.player, rage: 100 } }).state }
assert.ok(megaOn.mega > 0)
assert.equal(switchPet(megaOn, 0).state.mega, 0)
assert.ok(!canMega({ ...switchPet(team, 0).state, player: { ...team.player, rage: 100 } })) // Magnemite chỉ có 1 dạng

// --- pet gục: dự bị vào thay; cả đội gục mới thua ---
const dying = { ...withBench(fight('combusken'), 'meo-xam', 'ca-hay'), turn: 'enemy' as const, player: { ...team.player, hp: 5, shield: 0 } }
const fainted = applyGems({ ...dying, team: [{ ...dying.team[0], hp: 40 }, { ...dying.team[1], hp: 90 }] }, 'enemy', { ...zero, hoa: 30 }, 1)
assert.equal(fainted.state.status, 'playing')
assert.equal(fainted.state.pet.id, 'ca-hay') // pet còn nhiều máu nhất
assert.equal(fainted.state.team.find((m) => m.pet.id === 'charmander')!.hp, 0)
assert.ok(fainted.events.some((e) => e.text.includes('gục ngã')))
const allDown = applyGems({ ...dying, team: [{ ...dying.team[0], hp: 0 }, { ...dying.team[1], hp: 0 }] }, 'enemy', { ...zero, hoa: 30 }, 1)
assert.equal(allDown.state.status, 'lost')

// --- dự bị nhận XP, hồi máu cả đội, hồi sinh sau trận ---
const benchXp = withBench(fight('combusken'), 'combusken')
const killed = applyGems({ ...benchXp, enemy: { ...benchXp.enemy, hp: 1, shield: 0, element: 'tho' } }, 'player', { ...zero, kim: 3 }, 1).state
assert.ok(killed.team[0].xp > 0)
const nearEvo = { ...benchXp, team: [{ ...benchXp.team[0], xp: BALANCE.evolveXp[0] - 5 }] }
const evolved = applyGems({ ...nearEvo, enemy: { ...nearEvo.enemy, hp: 1, shield: 0, element: 'tho' } }, 'player', { ...zero, kim: 3 }, 1).state
assert.equal(evolved.team[0].form, 1) // Combusken dự bị tiến hoá thành Blaziken
assert.ok(evolved.team[0].maxHp > nearEvo.team[0].maxHp)
const down = { ...killed, team: [{ ...killed.team[0], hp: 0 }] }
const after = nextStage({ ...down, status: 'stageClear' })
assert.equal(after.team[0].hp, 0) // hồi sau trận không hồi sinh pet đã gục
const hurt = { ...killed, team: [{ ...killed.team[0], hp: 10 }] }
assert.ok(nextStage({ ...hurt, status: 'stageClear' }).team[0].hp > 10) // nhưng hồi máu cho pet còn đứng
// điểm nghỉ (ô hiện tại là điểm nghỉ, nên không có thêm phần hồi sau trận)
const atRest: BattleState = { ...down, status: 'rest', run: [...down.run.slice(0, -1), { kind: 'rest', level: 1 }] }
const rest = chooseRest(atRest, 'heal').state
assert.equal(rest.team[0].hp, Math.round(down.team[0].maxHp * BALANCE.restHeal))
// Sinh Mệnh: cả đội tăng máu tối đa
const shop = { ...withBench(fight('combusken'), 'ca-hay'), status: 'shop' as const, coins: 500, shop: [{ id: 'vitality', price: 50 }, { id: 'ball', price: BALANCE.priceBall }] }
const vit = buyItem(shop, 0).state
assert.ok(vit.team[0].maxHp > shop.team[0].maxHp)
assert.equal(buyItem(shop, 1).state.balls, shop.balls + 1)

// --- tiến trình: thành tựu, sổ tay, hệ trong đội ---
const won = { ...got.state, status: 'won' as const }
const end = finishRun(EMPTY_META, won, true)
assert.ok(end.achieved.includes('catch'))
assert.equal(end.meta.dex['combusken'].caught, 1)
assert.ok(end.meta.stats.winElements.includes('hoa'))
const fullWin = finishRun(EMPTY_META, { ...withBench(won, 'meo-xam', 'grotle'), status: 'won' }, true)
assert.ok(fullWin.achieved.includes('fullteam'))
assert.ok(['hoa', 'kim', 'tho'].every((el) => fullWin.meta.stats.winElements.includes(el as never)))

console.log('team tests OK')
