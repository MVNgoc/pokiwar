import { useEffect, useState } from 'react'
import { canMega, canUseSkill, currentForm, nextEvolveXp, stageRule, turnTime } from '../game/combat'
import { BALANCE, ELEMENT_INFO } from '../game/constants'
import { relicOf } from '../game/relics'
import { NODE_INFO, RULE_INFO, ruleText } from '../game/run'
import type { PetRecord } from '../game/storage'
import type { BattleState, Side } from '../game/types'
import type { Cast, FloatText } from '../hooks/useGame'
import ArenaScene from '../three/ArenaScene'
import { bgUrl, themeOf } from '../three/themes'
import ElementDot from './ElementDot'
import Icon, { type IconName } from './Icon'
import { HelpButton } from './HelpPanel'
import StatusBars from './StatusBars'
import { FlipCard } from './Holo'

interface Props {
  battle: BattleState
  floats: FloatText[]
  hitFlash: Side | null
  shaking: boolean
  attacker: Side | null
  cast: Cast | null
  megaFx: number | null
  best: PetRecord
  newBest: boolean
  busy: boolean
  onSkill: () => void
  onMega: () => void
  onReward: (id: string) => void
  onRest: (choice: 'heal' | 'xp') => void
  onRestart: () => void
  onChangePet: () => void
  onHelp: () => void
  onHome: () => void
  muted: boolean
  onToggleMute: () => void
}

const FLOAT_COLOR: Record<FloatText['kind'], string> = {
  damage: 'font-num text-[#ffcf6b] text-2xl [text-shadow:0_2px_2px_#000]',
  heal: 'font-num text-[#8bf7a6] [text-shadow:0_2px_2px_#000]',
  shield: 'font-num text-cyan [text-shadow:0_2px_2px_#000]',
  rage: 'font-num text-[#ff9a3c] [text-shadow:0_2px_2px_#000]',
  skill: 'font-display text-white text-3xl [text-shadow:3px_3px_0_#ff3d6e,5px_5px_0_#3a0d2a]',
  combo: 'font-display text-white text-2xl -rotate-6 [text-shadow:2px_2px_0_#ff3d6e,4px_4px_0_#3a0d2a]',
  xp: 'font-num text-violet text-base [text-shadow:0_2px_2px_#000]',
}

interface FighterProps {
  name: React.ReactNode
  el: string
  side: 'left' | 'right'
  /** đang có lượt */
  active: boolean
  floats: FloatText[]
  badges?: React.ReactNode
  children: React.ReactNode
}

function Chip({ text, tone, icon }: { text: string; tone: string; icon: IconName }) {
  return (
    <span className={`tag px-1.5 py-px text-[10px] font-bold leading-tight text-white shadow ${tone}`}>
      <span>
        <Icon name={icon} size={10} />
        {text}
      </span>
    </span>
  )
}

/** Phần giao diện (HTML) của mỗi bên: tên, thanh máu/Nộ/đồng hồ và chữ sát thương nổi. Nhân vật 3D vẽ ở lớp phía sau. */
function Fighter({ name, el, side, active, floats, badges, children }: FighterProps) {
  return (
    <div className={`relative flex w-[38%] max-w-[230px] flex-col items-center gap-1 transition-[opacity,filter] duration-300 lg:max-w-[300px] ${side === 'left' ? 'ml-[max(8px,calc(14%-min(18%,var(--half))))]' : 'mr-[max(8px,calc(14%-min(18%,var(--half))))]'} ${active ? '' : 'opacity-80 saturate-50'}`}>
      {badges && <div className="flex flex-wrap justify-center gap-1">{badges}</div>}
      {/* chỗ trống để nhân vật 3D hiện ra phía sau */}
      <div className="h-[clamp(80px,19dvh,140px)] w-full lg:h-[clamp(140px,22dvh,210px)]" />
      <div className="relative w-full">
      <div data-el={el} className={`hud-plate relative w-full px-2.5 pb-2 pt-1.5 lg:px-3.5 lg:pb-2.5 ${active ? 'brightness-110' : ''}`}>
        <div className="mb-1 flex items-center gap-1.5 font-display text-[11px] leading-tight lg:text-base">
          {active && <span className="text-[var(--f1)]">▶</span>}
          {name}
        </div>
        {children}
      </div>
        {floats.map((f) => (
          <span
            key={f.id}
            className={`float-up pointer-events-none absolute bottom-full text-xl font-black ${FLOAT_COLOR[f.kind]}`}
            style={{ left: `${f.x}%`, '--dx': `${(f.x - 50) * 0.8}px` } as React.CSSProperties}
          >
            {f.text}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Chọn phần thưởng: các lá bài úp, lật dần từng lá, bấm lá đã lật để chọn. */
function RewardCards({ offer, relics, onReward }: { offer: string[]; relics: string[]; onReward: (id: string) => void }) {
  const [shown, setShown] = useState(0)
  const key = offer.join('|')
  useEffect(() => {
    setShown(0)
    const ts = offer.map((_, i) => setTimeout(() => setShown(i + 1), 250 + i * 220))
    return () => ts.forEach(clearTimeout)
  }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div className="flex flex-wrap justify-center gap-3">
      {offer.map((id, i) => {
        const r = relicOf(id)
        const n = relics.filter((x) => x === id).length
        return (
          <FlipCard key={id + i} open={shown > i} el={r ? 'gold' : 'moc'} onClick={() => onReward(id)} label={r?.name ?? 'Nghỉ ngơi'} className="aspect-[63/88] w-[104px] transition-transform hover:-translate-y-1 lg:w-[132px]">
            <Icon name={r?.icon ?? 'heart'} size={30} className="mt-1 text-[var(--f1)]" />
            <span className="font-display text-[12px] leading-tight lg:text-sm">{r?.name ?? 'Nghỉ ngơi'}</span>
            <span className="text-[10.5px] leading-snug text-dim lg:text-xs">{r?.desc ?? `Hồi ${Math.round(BALANCE.rewardHeal * 100)}% máu tối đa`}</span>
            {n > 0 && <span className="mt-auto font-num text-[10px] text-cyan">đang có x{n}</span>}
          </FlipCard>
        )
      })}
    </div>
  )
}

export default function BattleScreen({ battle, floats, hitFlash, shaking, attacker, cast, megaFx, best, newBest, busy, onSkill, onMega, onReward, onRest, onRestart, onChangePet, onHelp, onHome, muted, onToggleMute }: Props) {
  const { player, enemy, stage, score, status } = battle
  const ready = canUseSkill(battle) && !busy
  const megaReady = canMega(battle) && !busy
  const finalForm = battle.form === battle.pet.forms.length - 1
  const turnInfo = { pct: (battle.turnLeft / turnTime(battle, battle.turn)) * 100, secs: Math.ceil(battle.turnLeft / 1000) }
  const total = battle.run.length
  const rule = stageRule(battle)
  const rest = status === 'rest'
  const { ailments } = battle
  const [relicInfo, setRelicInfo] = useState<string | null>(null)
  const relicCounts = [...new Set(battle.relics)].map((id) => ({ id, n: battle.relics.filter((r) => r === id).length }))
  const playing = status === 'playing'
  const theme = themeOf(stage)
  return (
    <div
      className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-3 pt-2 lg:rounded-2xl lg:px-6 lg:pt-4 lg:shadow-2xl lg:ring-2 lg:ring-violet/40 ${shaking ? 'animate-shake' : ''}`}
      style={{ background: `url(${bgUrl(theme)}) center bottom / cover no-repeat, ${theme.skyMid}` }}
    >
      <ArenaScene battle={battle} hitFlash={hitFlash} attacker={attacker} cast={cast} megaFx={megaFx} />
      {megaFx != null && (
        <div key={megaFx} className="pointer-events-none absolute inset-0 z-30">
          <div className="mega-glow absolute inset-0" />
          <div className="mega-white absolute inset-0" />
          <div className="absolute inset-x-0 top-[28%] flex justify-center">
            <span className="mega-title bg-gradient-to-r from-pink-300 via-yellow-200 to-fuchsia-300 bg-clip-text font-display text-4xl tracking-wide text-transparent [filter:drop-shadow(0_2px_6px_#a21caf)]">
              MEGA TIẾN HÓA!
            </span>
          </div>
        </div>
      )}

      <div className="relative z-10 flex justify-between gap-2 text-xs font-bold">
        <span className="tag bg-night/75 px-2.5 py-0.5 lg:text-sm">
          <span>
            {enemy.boss && !rest ? (
              <>
                <Icon name="crown" size={14} className="text-foil-1" /> <b className="foil-text font-display font-normal">BOSS</b> · {theme.name}
              </>
            ) : (
              <>
                <b className="font-num">MÀN {stage}/{total}</b> · {theme.name}
              </>
            )}
          </span>
        </span>
        <span className="tag bg-night/75 px-2.5 py-0.5 lg:text-sm">
          <span>
            <span className="text-dim">Điểm</span> <b className="font-num text-foil-1">{score}</b> <span className="text-dim">· Kỷ lục</span> <b className="font-num">{Math.max(best.bestScore, score)}</b>
          </span>
        </span>
      </div>

      {/* Chuyến đi: mỗi điểm dừng một ô (trận, tinh anh, nghỉ, boss) */}
      <div className="relative z-10 mt-1.5 flex items-center justify-center gap-1">
        {battle.run.map((n, i) => {
          const done = i + 1 < stage
          const cur = i + 1 === stage
          return (
            <span
              key={i}
              title={NODE_INFO[n.kind].label}
              className={`flex aspect-[63/88] w-4 items-center justify-center rounded-[3px] lg:w-5 ${cur ? 'bg-gradient-to-br from-foil-1 via-foil-2 to-foil-3 text-night shadow-[0_0_0_2px_#fff,0_0_10px_var(--color-foil-2)]' : done ? 'bg-night/70 text-[#8bf7a6] opacity-60' : n.kind === 'boss' ? 'bg-[#3a0f52]/90 text-[#ffd6f5] ring-1 ring-[#b04ad6]' : n.kind === 'elite' ? 'bg-night/80 text-[#ff8a8a] ring-1 ring-[#e0303d]/70' : n.kind === 'rest' ? 'bg-night/80 text-[#8bf7a6] ring-1 ring-[#22b35a]/70' : 'bg-night/80 text-dim ring-1 ring-white/15'}`}
            >
              <Icon name={done ? 'check' : NODE_INFO[n.kind].icon} size={12} />
            </span>
          )
        })}
      </div>
      {rule && !rest && (
        <div className="relative z-10 mt-1 flex justify-center">
          <span className="tag bg-gradient-to-r from-[#5b2a8f]/90 to-[#2a3f8f]/90 px-2.5 py-0.5 text-[11px] font-bold">
            <span>
              <Icon name={RULE_INFO[rule.type].icon} size={12} className="text-cyan" /> {RULE_INFO[rule.type].label}: {ruleText(rule, (e) => ELEMENT_INFO[e].label)}
              {rule.type === 'limit' && ` (${Math.max(0, rule.turns! - battle.stageTurns)} lượt)`}
            </span>
          </span>
        </div>
      )}

      <div className="relative z-10 flex flex-1 items-end justify-between gap-2 pb-2 [--half:110px] lg:[--half:150px]">
        {playing && (
          <div key={battle.turnNo} className="turn-banner pointer-events-none absolute inset-x-0 top-[8%] z-30 flex justify-center">
            <span className={`banner-band px-10 py-2 font-display text-lg lg:text-2xl ${battle.turn === 'player' ? 'bg-[linear-gradient(90deg,transparent,rgba(70,211,255,.35)_15%,rgba(70,211,255,.35)_85%,transparent)]' : 'bg-[linear-gradient(90deg,transparent,rgba(255,61,110,.4)_15%,rgba(255,61,110,.4)_85%,transparent)]'}`}>
              <span className="items-center gap-2 [filter:drop-shadow(0_2px_0_#000)]">
                {battle.turn === 'player' ? (
                  <>
                    <Icon name="sword" size={20} /> LƯỢT CỦA BẠN
                  </>
                ) : (
                  <>
                    <Icon name="bolt" size={20} /> LƯỢT KẺ ĐỊCH
                  </>
                )}
              </span>
            </span>
          </div>
        )}
        <Fighter
          side="left"
          el={battle.pet.element}
          name={
            <>
              <ElementDot element={battle.pet.element} size={16} /> {player.name}
            </>
          }
          active={playing && battle.turn === 'player'} floats={floats.filter((f) => f.side === 'player')}
          badges={
            <>
              {battle.mega > 0 && <Chip icon="star" tone="bg-fuchsia-600" text={`Mega ${battle.mega}`} />}
              {ailments.poison > 0 && <Chip icon="skull" tone="bg-purple-700" text={`Độc ${ailments.poison}`} />}
              {ailments.seal > 0 && <Chip icon="lock" tone="bg-slate-600" text={`Phong ấn ${ailments.seal}`} />}
              {ailments.weaken > 0 && <Chip icon="down" tone="bg-orange-800" text={`Suy yếu ${ailments.weaken}`} />}
            </>
          }
        >
          <StatusBars hp={player.hp} maxHp={player.maxHp} rage={player.rage} maxRage={player.maxRage} shield={player.shield} turn={playing && battle.turn === 'player' ? turnInfo : null} xp={{ value: battle.xp, next: nextEvolveXp(battle), prev: battle.form > 0 ? BALANCE.evolveXp[battle.form - 1] : 0 }} />
        </Fighter>
        <Fighter
          side="right"
          el={enemy.boss ? 'boss' : enemy.element}
          name={
            <>
              <ElementDot element={enemy.element} size={16} /> {enemy.name}
              {enemy.stunned && <Icon name="star" size={14} className="ml-1 text-foil-1" />}
            </>
          }
          active={playing && battle.turn === 'enemy'}
          floats={floats.filter((f) => f.side === 'enemy')}
          badges={
            <>
              {enemy.winding > 0 && (
                <Chip icon="warn" tone="animate-pulse bg-red-600" text={`Tụ lực ${enemy.winding}/${enemy.windupNeed}: ${enemy.skill.name}`} />
              )}
              {enemy.form > 0 && <Chip icon="star" tone="bg-fuchsia-700" text={`Tiến hóa ${enemy.form}/${BALANCE.enemyEvolveXp.length}`} />}
              {enemy.elite && <Chip icon="skull" tone="bg-amber-700" text="Tinh anh" />}
              {enemy.traits.includes('armor') && <Chip icon="shield" tone="bg-sky-800" text="Giáp" />}
              {enemy.traits.includes('regen') && <Chip icon="regen" tone="bg-emerald-800" text="Hồi phục" />}
              {enemy.traits.includes('frenzy') && <Chip icon="flame" tone={enemy.enraged ? 'bg-red-700' : 'bg-stone-700'} text={enemy.enraged ? 'Cuồng nộ' : 'Cuồng nộ ở nửa máu'} />}
              {enemy.skill.effect === 'poison' && <Chip icon="skull" tone="bg-purple-800" text="Chiêu gây độc" />}
              {enemy.skill.effect === 'seal' && <Chip icon="lock" tone="bg-slate-700" text="Chiêu phong ấn" />}
              {enemy.skill.effect === 'weaken' && <Chip icon="down" tone="bg-orange-900" text="Chiêu làm yếu" />}
            </>
          }
        >
          <StatusBars hp={enemy.hp} maxHp={enemy.maxHp} rage={enemy.rage} maxRage={enemy.maxRage} shield={enemy.shield} turn={playing && battle.turn === 'enemy' ? turnInfo : null} xp={{ value: enemy.xp, next: enemy.form < BALANCE.enemyEvolveXp.length ? BALANCE.enemyEvolveXp[enemy.form] : null, prev: enemy.form > 0 ? BALANCE.enemyEvolveXp[enemy.form - 1] : 0, label: 'Tiến hóa', tone: 'from-fuchsia-500 to-pink-300' }} />
        </Fighter>
      </div>

      {relicCounts.length > 0 && (
        <div className="relative z-10 mb-1 flex flex-col items-center gap-1">
          <div className="flex flex-wrap justify-center gap-2">
            {relicCounts.map(({ id, n }) => (
              <button
                key={id}
                type="button"
                onClick={() => setRelicInfo(relicInfo === id ? null : id)}
                title={`${relicOf(id)?.name}: ${relicOf(id)?.desc}`}
                className={`relative flex aspect-[63/88] w-7 items-center justify-center rounded-[4px] bg-gradient-to-br from-foil-1 via-foil-2 to-foil-3 text-[#2a1a00] transition active:scale-95 lg:w-8 ${relicInfo === id ? 'shadow-[0_0_0_2px_#fff,0_0_12px_var(--color-foil-2)]' : ''}`}
              >
                <Icon name={relicOf(id)?.icon ?? 'star'} size={15} />
                {n > 1 && <b className="absolute -bottom-1.5 -right-1.5 rounded-[3px] bg-white px-[3px] font-num text-[10px] leading-tight text-night">x{n}</b>}
              </button>
            ))}
          </div>
          {relicInfo && relicOf(relicInfo) && (
            <div className="panel mt-1 px-2.5 py-1 text-center text-[11px]">
              <b className="font-display font-normal text-foil-1">{relicOf(relicInfo)?.name}</b>: {relicOf(relicInfo)?.desc}
            </div>
          )}
        </div>
      )}

      <div className="relative z-10 mx-auto mb-2 flex items-center gap-2">
      <button
        onClick={onSkill}
        disabled={!ready}
        data-el={battle.pet.element}
        className={`btn-skill py-2.5 pl-4 pr-7 text-sm lg:text-base ${ready ? 'ready animate-ready' : ''}`}
      >
        <ElementDot element={battle.pet.element} size={16} /> {currentForm(battle).skill.name}
      </button>
        {finalForm && (
          <button
            onClick={onMega}
            disabled={!megaReady}
            title="Mega: tốn đầy Nộ, mạnh hơn hẳn trong 4 lượt, mỗi trận một lần"
            className={`btn-mega px-4 py-2.5 text-sm lg:text-base ${megaReady ? 'ready animate-ready' : battle.mega > 0 ? 'on' : ''}`}
          >
            <Icon name="star" size={15} /> {battle.mega > 0 ? `MEGA ${battle.mega}` : battle.megaUsed ? 'Đã Mega' : 'MEGA'}
          </button>
        )}
      </div>

      <HelpButton onClick={onHelp} className="absolute bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-[max(0.75rem,env(safe-area-inset-left))] z-20" />
      <button
        onClick={onHome}
        aria-label="Về trang chủ"
        className="btn-icon absolute bottom-[max(0.5rem,env(safe-area-inset-bottom))] left-[max(3.25rem,calc(env(safe-area-inset-left)+2.5rem))] z-20 h-9 w-9"
      >
        <Icon name="home" size={16} />
      </button>

      <button
        onClick={onToggleMute}
        aria-label={muted ? 'Bật âm thanh' : 'Tắt âm thanh'}
        className="btn-icon absolute bottom-[max(0.5rem,env(safe-area-inset-bottom))] right-[max(0.75rem,env(safe-area-inset-right))] z-20 h-9 w-9"
      >
        <Icon name={muted ? 'mute' : 'volume'} size={20} />
      </button>

      {status === 'reward' && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-night/80 p-3 text-center backdrop-blur-[2px]">
          <div className="foil-text font-display text-2xl lg:text-3xl">Chọn phần thưởng</div>
          <div className="text-xs text-dim">{battle.picks > 1 ? `Tinh anh: được chọn ${battle.picks} lần` : 'Hồi 30% máu sau trận'}</div>
          <RewardCards offer={battle.offer} relics={battle.relics} onReward={onReward} />
        </div>
      )}

      {status === 'rest' && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-night/80 p-3 text-center backdrop-blur-[2px]">
          <div className="flex items-center gap-2 font-display text-2xl text-[#8bf7a6]"><Icon name="camp" size={24} /> Điểm nghỉ</div>
          <div className="text-xs text-dim">Dừng chân nghỉ ngơi trước khi đi tiếp</div>
          <div className="flex flex-wrap justify-center gap-3">
            <FlipCard open el="moc" onClick={() => onRest('heal')} label="Hồi máu" className="aspect-[63/88] w-[112px] transition-transform hover:-translate-y-1 lg:w-[132px]">
              <Icon name="regen" size={30} className="mt-1 text-[var(--f1)]" />
              <span className="font-display text-sm">Hồi máu</span>
              <span className="text-[11px] leading-snug text-dim">Hồi {Math.round(BALANCE.restHeal * 100)}% máu tối đa</span>
            </FlipCard>
            <FlipCard open el="thuy" onClick={() => onRest('xp')} label="Tu luyện" className="aspect-[63/88] w-[112px] transition-transform hover:-translate-y-1 lg:w-[132px]">
              <Icon name="star" size={30} className="mt-1 text-[var(--f1)]" />
              <span className="font-display text-sm">Tu luyện</span>
              <span className="text-[11px] leading-snug text-dim">Nhận {BALANCE.restXp} XP, đẩy nhanh tiến hóa</span>
            </FlipCard>
          </div>
        </div>
      )}

      {status !== 'playing' && status !== 'reward' && status !== 'rest' && (
        <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-night/70 p-3 text-center">
          {status === 'stageClear' ? (
            <>
              <div className="banner-band bg-[linear-gradient(90deg,transparent,rgba(224,168,58,.35)_15%,rgba(224,168,58,.35)_85%,transparent)] px-10 py-3"><span className="foil-text font-display text-2xl lg:text-4xl">Hạ gục {enemy.name}!</span></div>
              <div className="text-dim">Chuẩn bị chọn phần thưởng…</div>
            </>
          ) : (
            <>
              <div className="panel flex flex-col items-center gap-3 px-8 py-6">
              <div className={`flex items-center gap-2 font-display text-3xl ${status === 'won' ? 'foil-text' : 'text-[#ff5a6e]'}`}>{status === 'won' ? (
                  <>
                    <Icon name="trophy" size={30} /> Chiến thắng!
                  </>
                ) : (
                  'Thất bại!'
                )}</div>
              <div className="text-sm text-dim">{status === 'won' ? `${player.name} đã hạ gục Boss!` : `Dừng chân ở màn ${stage}/${total}`}</div>
              <div className="font-num text-4xl font-bold text-white">{score}<span className="ml-1 text-sm text-dim">điểm</span></div>
              <div className="text-xs text-dim">
                {newBest ? (
                  <>
                    <Icon name="star" size={13} className="text-foil-1" /> <b className="text-foil-1">Kỷ lục mới!</b>
                  </>
                ) : (
                  `Kỷ lục: ${best.bestScore}`
                )} · Thắng: {best.wins} lần
              </div>
              <div className="flex gap-3">
                <button onClick={onRestart} className="btn-foil px-6 py-3">
                  Chơi lại
                </button>
                <button onClick={onChangePet} className="btn-ghost px-5 py-2.5">
                  Đổi pet
                </button>
              </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  )
}
