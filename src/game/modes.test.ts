import assert from 'node:assert/strict'
import { applyGems, chooseNode, chooseRest, currentForm, leaveNode, nextOptions, pickReward, toReward } from './combat'
import { BOSSES } from './constants'
import { EMPTY_META, bossKills, dailyStreak, finishRun } from './meta'
import { BOSS_RUSH_RELICS, DAILY_MODIFIERS, bossRushMap, createRun, dailyInfo } from './modes'
import { RELICS } from './relics'
import { PETS } from './pets'
import { prevDay } from './rng'
import type { BattleState } from './types'

const zero = { kim: 0, moc: 0, thuy: 0, hoa: 0, tho: 0 }
const kill = (b: BattleState) => applyGems({ ...b, turn: 'player', enemy: { ...b.enemy, hp: 1, shield: 0, element: 'tho' } }, 'player', { ...zero, kim: 3 }, 1).state

// --- thử thách ngày: cùng ngày → cùng pet, luật, bản đồ; khác ngày thì đổi ---
const DAY = '2026-12-02'
assert.equal(prevDay('2026-03-01'), '2026-02-28')
const a = createRun(PETS[0], 'daily', EMPTY_META, 3, DAY)
const b = createRun(PETS[5], 'daily', { ...EMPTY_META, upgrades: { purse: 3, vigor: 3 }, ascension: 5 }, 5, DAY)
assert.equal(a.pet.id, dailyInfo(DAY).pet.id) // pet do ngày quyết định, không phải pet đang chọn
assert.equal(a.pet.id, b.pet.id)
assert.deepEqual(a.map, b.map)
assert.equal(a.asc, 0) // không áp bậc khó
assert.equal(a.player.maxHp, b.player.maxHp) // không áp nâng cấp
assert.equal(a.coins, b.coins)
assert.deepEqual(a.relics, b.relics)
assert.equal(a.mode.kind, 'daily')
assert.equal(a.mode.day, DAY)
// cùng lựa chọn → cùng phần thưởng (kể cả qua bản đồ, cửa hàng, sự kiện)
const walk = (s: BattleState, steps: number) => {
  const log: string[] = []
  for (let i = 0; i < steps && s.status !== 'won'; i++) {
    if (s.status === 'map') s = chooseNode(s, nextOptions(s)[0])
    else if (s.status === 'stageClear') s = toReward(s)
    else if (s.status === 'reward') {
      log.push(s.offer.join(','))
      s = pickReward(s, s.offer[0])
    } else if (s.status === 'rest') s = chooseRest(s, 'xp').state
    else if (s.status === 'shop') {
      log.push(s.shop.map((it) => it.id + it.price).join(','))
      s = leaveNode(s)
    } else if (s.status === 'treasure') s = leaveNode({ ...s, status: 'shop' })
    else if (s.status === 'event') {
      log.push(s.event!.id)
      s = { ...s, status: 'shop' }
    } else s = kill(s)
  }
  return log.join('|')
}
assert.equal(walk(a, 40), walk(createRun(PETS[0], 'daily', EMPTY_META, 0, DAY), 40))
const days = Array.from({ length: 40 }, (_, i) => dailyInfo(`2026-01-${String((i % 28) + 1).padStart(2, '0')}`))
assert.ok(new Set(days.map((d) => d.pet.id)).size >= 5)
assert.ok(new Set(days.map((d) => d.modifier.id)).size >= 4)
// mọi luật ngày đều tạo được chuyến đi hợp lệ; mô tả khớp hiệu lực
for (const mod of DAILY_MODIFIERS) {
  let day = ''
  for (let i = 1; i < 400 && !day; i++) {
    const k = `2027-${String(1 + Math.floor(i / 28) % 12).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`
    if (dailyInfo(k).modifier.id === mod.id) day = k
  }
  assert.ok(day, `có ngày dùng luật ${mod.id}`)
  const r = createRun(PETS[0], 'daily', EMPTY_META, 0, day)
  const fightsRules = r.map.flat().filter((n) => n.kind === 'normal' || n.kind === 'elite').map((n) => n.rule?.type)
  if (mod.id === 'surge') {
    assert.ok(fightsRules.every((t) => t === 'surge'))
    const el = r.map.flat().find((n) => n.rule?.type === 'surge')!.rule!.element!
    assert.ok(dailyInfo(day).desc.includes(['Kim', 'Mộc', 'Thủy', 'Hỏa', 'Thổ'][['kim', 'moc', 'thuy', 'hoa', 'tho'].indexOf(el)]))
  }
  if (mod.id === 'frost') assert.ok(fightsRules.every((t) => t === 'frost'))
  if (mod.id === 'swift') assert.ok(fightsRules.every((t) => t === 'swift'))
  if (mod.id === 'rich') assert.equal(r.coins, 150)
  if (mod.id === 'relics') {
    assert.equal(r.relics.length, 2)
    for (const id of r.relics) assert.ok(dailyInfo(day).desc.length > 10 && id)
  }
  if (mod.id === 'gauntlet') assert.ok(r.relics.includes('recover'))
}

// --- Boss Rush: 4 Boss khác nhau, nghỉ/cửa hàng xen giữa, pet ở dạng cuối ---
const map = bossRushMap()
assert.equal(map.length, 7)
const bosses = map.flat().filter((n) => n.kind === 'boss')
assert.equal(new Set(bosses.map((n) => n.enemy)).size, BOSSES.length)
assert.ok(bosses.every((n, i) => i === 0 || n.level > bosses[i - 1].level))
assert.deepEqual(map[1].map((n) => n.kind), ['rest', 'shop'])
const pet = PETS.find((p) => p.id === 'charmander')!
let br = createRun(pet, 'bossrush', { ...EMPTY_META, upgrades: { purse: 1 } }, 0)
assert.equal(br.form, pet.forms.length - 1)
assert.equal(currentForm(br).name, pet.forms[2].name)
assert.equal(br.player.hp, br.player.maxHp)
assert.ok(br.player.maxHp >= pet.forms[2].maxHp) // dạng cuối (Sinh Mệnh có thể cộng thêm máu)
assert.equal(br.coins, 20) // nâng cấp vẫn áp dụng
assert.equal(br.relics.length, BOSS_RUSH_RELICS)
assert.ok(br.relics.every((id) => !RELICS.find((r) => r.id === id)!.mechanic))
assert.ok(br.enemy.boss)
br = kill(br)
assert.equal(br.status, 'stageClear') // Boss giữa đường chưa phải thắng
assert.ok(br.coins > 20)
for (let g = 0; g < 50 && br.status !== 'won'; g++) {
  if (br.status === 'map') br = chooseNode(br, 1)
  else if (br.status === 'stageClear') br = toReward(br)
  else if (br.status === 'reward') br = pickReward(br, br.offer[0])
  else if (br.status === 'shop') br = leaveNode(br)
  else br = kill(br)
}
assert.equal(br.status, 'won')
assert.equal(bossKills(br), 4)

// --- tiến trình: Tinh Thạch thử thách ngày chỉ lần đầu, chuỗi ngày thắng, kỷ lục Boss Rush ---
const wonDaily = (day: string) => {
  let s = createRun(PETS[0], 'daily', EMPTY_META, 0, day)
  for (let g = 0; g < 120 && s.status !== 'won'; g++) {
    if (s.status === 'map') s = chooseNode(s, nextOptions(s)[0])
    else if (s.status === 'stageClear') s = toReward(s)
    else if (s.status === 'reward') s = pickReward(s, s.offer[0])
    else if (s.status === 'rest') s = chooseRest(s, 'heal').state
    else if (s.status === 'shop' || s.status === 'treasure' || s.status === 'event') s = leaveNode({ ...s, status: 'shop' })
    else s = kill(s)
  }
  assert.equal(s.status, 'won')
  return s
}
const d1 = finishRun(EMPTY_META, wonDaily(DAY), true)
assert.ok(d1.gained > 0)
assert.ok(d1.achieved.includes('daily'))
assert.equal(d1.ascUnlocked, undefined) // thử thách ngày không mở bậc khó
assert.equal(d1.meta.daily.attempts, 1)
assert.equal(d1.meta.daily.streak, 1)
const d1b = finishRun(d1.meta, { ...wonDaily(DAY), score: 1 }, true)
assert.equal(d1b.gained, 0) // lần chơi thứ hai trong ngày: không có Tinh Thạch
assert.equal(d1b.meta.daily.attempts, 2)
assert.equal(d1b.meta.daily.best, d1.meta.daily.best)
assert.equal(d1b.meta.daily.streak, 1)
const NEXT = '2026-12-03'
const d2 = finishRun(d1b.meta, wonDaily(NEXT), true)
assert.equal(d2.meta.daily.streak, 2)
assert.equal(d2.meta.daily.attempts, 1)
assert.ok(d2.gained > 0)
const d3 = finishRun(d2.meta, wonDaily('2026-12-04'), true)
assert.equal(d3.meta.daily.streak, 3)
assert.ok(d3.achieved.includes('streak3'))
assert.equal(dailyStreak(d3.meta, '2026-12-05'), 3)
assert.equal(dailyStreak(d3.meta, '2026-12-06'), 0) // bỏ lỡ một ngày thì đứt chuỗi
const gap = finishRun(d3.meta, wonDaily('2026-12-07'), true)
assert.equal(gap.meta.daily.streak, 1)
const lostDaily = finishRun(EMPTY_META, { ...createRun(PETS[0], 'daily', EMPTY_META, 0, DAY), status: 'lost' }, false)
assert.equal(lostDaily.meta.daily.streak, 0)
assert.equal(lostDaily.meta.daily.won, false)
const brEnd = finishRun(EMPTY_META, br, true)
assert.deepEqual(brEnd.meta.bossrush, { best: 4, wins: 1 })
assert.ok(brEnd.achieved.includes('bossrush'))
assert.equal(brEnd.ascUnlocked, 1)

console.log('modes tests OK')
