/**
 * Mô phỏng cân bằng theo lượt: bot đóng vai người chơi, kẻ địch dùng AI thật của game.
 * Chạy: npx tsx scripts/sim.ts [số ván]
 * Thử thông số mà không sửa code:  BAL='{"enemyPower":0.5}' SKILLS=greedy npx tsx scripts/sim.ts 60
 *
 * Mỗi lượt đi 1 nước trên bàn cờ chung; kỹ năng dùng ngay khi đủ Nộ. Giới hạn thời gian lượt
 * không được mô phỏng (bot đi ngay), nên số liệu là cận trên cho người chơi chậm.
 */
import { chooseEnemyMove } from '../src/game/ai'
import { applyHazard, applyResolution, clearObstacles, collapse, createBoard, hasObstacles, hasPossibleMove, listMoves, placeSpecials, resolveMatches, ruleHazard, swapTiles } from '../src/game/board'
import { createRun } from '../src/game/modes'
import { EMPTY_META } from '../src/game/meta'
import { dayKey } from '../src/game/rng'
import type { ModeKind } from '../src/game/types'
import { canCapture, captureChance, skillOf, tryCapture } from '../src/game/combat'
import { activateMega, applyGems, boardOpts, buyItem, canMega, stageRule, canEnemyCast, canUseSkill, chargeWindup, chooseEvent, chooseNode, chooseRest, createBattle, enemyCastSkill, enemyUpkeep, leaveNode, nextOptions, openTreasure, passTurn, pickReward, startBombs, toReward, useSkill } from '../src/game/combat'
import { eventOf } from '../src/game/events'
import { BALANCE } from '../src/game/constants'
import { PETS } from '../src/game/pets'
import type { Board, BattleState, Position, Side } from '../src/game/types'

type Skill = 'smart' | 'greedy' | 'random'

function play(board: Board, battle: BattleState, side: Side, a: Position, b: Position) {
  let cur = swapTiles(board, a, b)
  let combo = 0
  let preferred = [a, b]
  for (;;) {
    const res = resolveMatches(cur, preferred, boardOpts(battle))
    if (!res.cleared.length) break
    preferred = []
    combo++
    battle = applyGems(battle, side, res.gems, combo).state
    cur = collapse(applyResolution(cur, res))
    if (battle.status !== 'playing') break
  }
  if (!hasPossibleMove(cur)) cur = createBoard()
  return { board: cur, battle }
}

function pickPlayerMove(board: Board, battle: BattleState, skill: Skill): [Position, Position] {
  if (skill === 'smart') return chooseEnemyMove(board, battle, Math.random, 0.1, 'player') ?? listMoves(board)[0]
  const moves = listMoves(board)
  if (skill === 'random') return moves[Math.floor(Math.random() * moves.length)]
  let best = moves[0]
  let bestScore = -1
  for (const m of moves) {
    const score = resolveMatches(swapTiles(board, m[0], m[1]), m).cleared.length + Math.random()
    if (score > bestScore) {
      bestScore = score
      best = m
    }
  }
  return best
}

/** Bot chọn thưởng: ưu tiên vật phẩm theo danh sách (giống người chơi biết chọn), thiếu máu thì nghỉ ngơi. */
const PREFER = ['ember', 'fury', 'storm', 'vitality', 'focus', 'might', 'vampire', 'tide', 'chain', 'bulwark', 'sage', 'ward', 'spark', 'recover', 'clock']
function chooseOffer(battle: BattleState, smart: boolean): string {
  if (!smart) return battle.offer[Math.floor(Math.random() * battle.offer.length)]
  if (battle.player.hp < battle.player.maxHp * 0.4 && battle.offer.includes('heal')) return 'heal'
  return [...battle.offer].sort((x, y) => (PREFER.indexOf(x) + 99) % 99 - (PREFER.indexOf(y) + 99) % 99)[0]
}

function runGame(petIndex: number, skill: Skill) {
  let board = createBoard()
  let battle = MODE === 'classic' ? createBattle(PETS[petIndex]) : createRun(PETS[petIndex], MODE, EMPTY_META, 0, DAY)
  let turns = 0
  const smart = skill !== 'random'
  let stageSeen = 0
  while (battle.status !== 'won' && battle.status !== 'lost' && turns < 2500) {
    if (stageSeen !== battle.stage && battle.status === 'playing') {
      stageSeen = battle.stage
      board = applyHazard(hasObstacles(board) ? clearObstacles(board) : board, ruleHazard(stageRule(battle)))
      board = placeSpecials(board, 'bomb', startBombs(battle))
    }
    if (battle.status === 'map') {
      // bot chọn lối ngẫu nhiên (bot ngẫu nhiên) hoặc ưu tiên trận thường / sự kiện (bot khá)
      const opts = nextOptions(battle)
      const layer = battle.map[battle.stage]
      const rank = (i: number) => ({ treasure: 0, shop: battle.coins >= 60 ? 1 : 5, rest: battle.player.hp < battle.player.maxHp * 0.5 ? 0 : 4, normal: 2, event: 3, elite: battle.player.hp > battle.player.maxHp * 0.7 ? 2 : 6, boss: 0 })[layer[i].kind]
      battle = chooseNode(battle, smart ? [...opts].sort((a, b) => rank(a) - rank(b))[0] : opts[Math.floor(Math.random() * opts.length)])
      continue
    }
    if (battle.status === 'treasure') {
      battle = openTreasure(battle).state
      continue
    }
    if (battle.status === 'shop') {
      // mua theo thứ tự: vật phẩm ưu tiên, rồi hồi máu nếu thiếu máu
      for (;;) {
        const i = battle.shop.findIndex((it) => !it.sold && it.price <= battle.coins && (it.id === 'heal' ? battle.player.hp < battle.player.maxHp * 0.6 : it.id === 'ball' ? TEAM && battle.balls < 2 && battle.team.length < 2 : it.id !== 'xp'))
        if (i < 0 || !smart) break
        battle = buyItem(battle, i).state
      }
      battle = leaveNode(battle)
      continue
    }
    if (battle.status === 'event') {
      if (battle.event?.result) battle = leaveNode(battle)
      else {
        const n = eventOf(battle.event!.id)!.choices.length
        const ok = [...Array(n).keys()].filter((i) => (eventOf(battle.event!.id)!.choices[i].cost ?? 0) <= battle.coins)
        battle = chooseEvent(battle, ok[Math.floor(Math.random() * ok.length)]).state
      }
      continue
    }
    if (battle.status === 'stageClear') {
      battle = toReward(battle)
      continue
    }
    if (battle.status === 'reward') {
      battle = pickReward(battle, chooseOffer(battle, smart))
      continue
    }
    if (battle.status === 'rest') {
      battle = chooseRest(battle, battle.player.hp < battle.player.maxHp * 0.7 ? 'heal' : 'xp').state
      continue
    }
    turns++
    if (battle.turn === 'player') {
      // bot khá/thông minh dùng Mega ngay khi được (ưu tiên hơn kỹ năng); bot ngẫu nhiên thì không
      if (smart && canMega(battle)) battle = activateMega(battle).state
      else if (canUseSkill(battle)) battle = useSkill(battle).state
      // kỹ năng 2: dùng khi máu thấp và chiêu có hồi máu (Thủy, Mộc), hoặc Nộ chưa đầy mà chiêu gây sát thương
      else if (smart && canUseSkill(battle, 2)) {
        const k2 = skillOf(battle, 2)!
        const low = battle.player.hp < battle.player.maxHp * 0.45
        if ((low && (k2.healPct || k2.drain)) || (!k2.healPct && battle.player.rage < 70)) battle = useSkill(battle, 2).state
      }
      if (battle.status !== 'playing') continue
      // thu phục khi tỉ lệ đủ cao (TEAM=0 để tắt, so sánh với lối chơi một pet)
      if (TEAM && smart && canCapture(battle) && captureChance(battle) >= 0.45) {
        const r = tryCapture(battle)
        battle = r.state
        if (!r.caught && battle.status === 'playing') battle = passTurn(battle).state
        continue
      }
      const [a, b] = pickPlayerMove(board, battle, skill)
      ;({ board, battle } = play(board, battle, 'player', a, b))
    } else {
      battle = enemyUpkeep(battle).state
      if (canEnemyCast(battle)) {
        board = applyHazard(board, battle.enemy.skill.hazard)
        battle = enemyCastSkill(battle).state
      } else battle = chargeWindup(battle).state
      if (battle.status !== 'playing') continue
      const mv = chooseEnemyMove(board, battle)
      if (mv) ({ board, battle } = play(board, battle, 'enemy', mv[0], mv[1]))
    }
    if (battle.status === 'playing') battle = passTurn(battle).state
  }
  return { won: battle.status === 'won', stage: battle.stage, turns, total: battle.map.length }
}

if (process.env.BAL) Object.assign(BALANCE, JSON.parse(process.env.BAL))
const SKILLS = (process.env.SKILLS ?? 'smart,greedy,random').split(',') as Skill[]
const N = Number(process.argv[2] ?? 200)
/** Chỉ mô phỏng pet một hệ: ONLY=thuy npx tsx scripts/sim.ts 30 */
const ONLY = process.env.ONLY
/** Chế độ: MODE=bossrush npx tsx scripts/sim.ts 30 (daily dùng DAY=YYYY-MM-DD, mặc định hôm nay) */
const MODE = (process.env.MODE ?? 'classic') as ModeKind
/** TEAM=0: bot không thu phục (đo lối chơi một pet) */
const TEAM = process.env.TEAM !== '0'
const DAY = process.env.DAY ?? dayKey()

console.log(`Mô phỏng ${N} ván/pet, chế độ ${MODE}, theo lượt\n`)
for (const skill of SKILLS) {
  console.log(`== Bot ${{ smart: 'thông minh (chấm điểm theo hiệu ứng, như người chơi giỏi)', greedy: 'khá (chọn nước ăn nhiều ngọc nhất)', random: 'ngẫu nhiên (nước hợp lệ bất kỳ)' }[skill]} ==`)
  let totalWin = 0
  let counted = 0
  for (let i = 0; i < PETS.length; i++) {
    if (ONLY && PETS[i].element !== ONLY) continue
    let wins = 0
    let stageSum = 0
    let turnSum = 0
    for (let g = 0; g < N; g++) {
      const r = runGame(i, skill)
      if (r.won) wins++
      stageSum += r.stage
      turnSum += r.turns
    }
    totalWin += wins
    counted++
    console.log(
      `${PETS[i].emoji} ${PETS[i].name.padEnd(9)} thắng ${((wins / N) * 100).toFixed(0).padStart(3)}%  màn TB ${(stageSum / N).toFixed(2)}  lượt TB ${(turnSum / N).toFixed(0)}`,
    )
  }
  console.log(`   → trung bình ${((totalWin / (N * counted)) * 100).toFixed(0)}%\n`)
}
