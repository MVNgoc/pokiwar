import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { canCapture, canMega, canSwitch, canUseSkill, captureChance, nextEvolveXp, skillInfo, stageRule, turnTime, type SkillSlot } from '../game/combat'
import { BALANCE, BOSSES, ELEMENT_INFO } from '../game/constants'
import { relicOf } from '../game/relics'
import { NODE_INFO, RULE_INFO, ruleText } from '../game/run'
import { Coins, EventPanel, MapView, ShopPanel, TreasurePanel } from './RunScreens'
import { Shards } from './MetaPanels'
import { ACHIEVEMENTS, bossKills, dailyStreak, type RunEnd } from '../game/meta'
import { DAILY_MODIFIERS } from '../game/modes'
import type { PetRecord } from '../game/storage'
import type { BattleState, Side, TeamMember } from '../game/types'
import type { Cast, FloatText } from '../hooks/useGame'
import ArenaScene from '../three/ArenaScene'
import { EVOLVE_TIMING } from '../three/Fx3D'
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
  onSkill: (slot?: SkillSlot) => void
  onMega: () => void
  /** đổi pet dự bị thứ i ra trận */
  onSwitch: (i: number) => void
  /** ném Bóng thu phục */
  onCapture: () => void
  /** đang ném Bóng (khoá hoạt ảnh bóng bay) */
  throwing: number | null
  onReward: (id: string) => void
  onRest: (choice: 'heal' | 'xp') => void
  onNode: (i: number) => void
  onBuy: (i: number) => void
  onTreasure: () => void
  onEvent: (i: number) => void
  onLeave: () => void
  /** kết quả lâu dài khi ván kết thúc */
  runEnd?: RunEnd | null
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
  coin: 'font-num text-foil-1 text-lg [text-shadow:0_2px_2px_#000]',
}

interface FighterProps {
  name: React.ReactNode
  el: string
  side: 'left' | 'right'
  /** đang có lượt */
  active: boolean
  floats: FloatText[]
  /** nhãn trạng thái (phần tử false/null bị bỏ qua) */
  badges?: React.ReactNode[]
  /** khung trạng thái (để đo chỗ đặt chân nhân vật) */
  hudRef?: React.Ref<HTMLDivElement>
  children: React.ReactNode
}

/** Chạm vào nhãn trạng thái: hiện mô tả đầy đủ trong khung trạng thái của bên đó */
const TipContext = createContext<(text: string) => void>(() => {})

/**
 * Nhãn trạng thái gọn: icon (kèm số ngắn nếu có, ví dụ lượt còn lại). Mô tả đầy đủ hiện khi rê chuột (title) hoặc chạm.
 * `label` hiện chữ ngắn thường trực (dùng cho cảnh báo quan trọng như tụ lực).
 */
function Chip({ text, tone, icon, short, label }: { text: string; tone: string; icon: IconName; short?: string | number; label?: string }) {
  const tip = useContext(TipContext)
  return (
    <button type="button" title={text} aria-label={text} onClick={() => tip(text)} className={`tag pointer-events-auto px-1 py-0.5 text-[10px] font-bold leading-none text-white shadow active:scale-95 lg:px-1.5 lg:text-[11px] ${tone}`}>
      <span>
        <Icon name={icon} size={11} />
        {label ?? (short !== undefined && <span className="font-num">{short}</span>)}
      </span>
    </button>
  )
}

/** Phần giao diện (HTML) của mỗi bên: tên, thanh máu/Nộ/đồng hồ và chữ sát thương nổi. Nhân vật 3D vẽ ở lớp phía sau. */
function Fighter({ name, el, side, active, floats, badges, hudRef, children }: FighterProps) {
  const chips = (badges ?? []).filter(Boolean)
  const [tip, setTip] = useState<string | null>(null)
  const tipTimer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const showTip = (text: string) => {
    setTip((cur) => (cur === text ? null : text))
    clearTimeout(tipTimer.current)
    tipTimer.current = setTimeout(() => setTip(null), 2800)
  }
  useEffect(() => () => clearTimeout(tipTimer.current), [])
  return (
    <div className={`relative flex w-[38%] max-w-[230px] flex-col items-center gap-1 transition-[opacity,filter] duration-300 lg:max-w-[300px] ${side === 'left' ? 'ml-[max(8px,calc(14%-min(18%,var(--half))))]' : 'mr-[max(8px,calc(14%-min(18%,var(--half))))]'} ${active ? '' : 'opacity-80 saturate-50'}`}>
      {/* chỗ trống để nhân vật 3D hiện ra phía sau */}
      <div className="h-[clamp(80px,19dvh,140px)] w-full lg:h-[clamp(140px,22dvh,210px)]" />
      <div ref={hudRef} className="relative w-full">
      <div data-el={el} className={`hud-plate relative w-full px-2.5 pb-2 pt-1.5 lg:px-3.5 lg:pb-2.5 ${active ? 'brightness-110' : ''}`}>
        <div className="mb-1 flex items-center gap-1.5 font-display text-[11px] leading-tight lg:text-base">
          {active && <span className="text-[var(--f1)]">▶</span>}
          {name}
        </div>
        {/* nhãn trạng thái nằm trong khung (không che hình nhân vật phía trên) */}
        {chips.length > 0 && (
          <TipContext.Provider value={showTip}>
            <div className="mb-1 flex flex-wrap gap-1">{chips}</div>
          </TipContext.Provider>
        )}
        {children}
      </div>
        {/* mô tả nhãn vừa chạm: ô nổi phía trên khung (không đổi chiều cao khung nên nhân vật không bị xê dịch) */}
        {tip && (
          <div className="notice-pop panel pointer-events-none absolute inset-x-0 bottom-full z-20 mb-1.5 px-2 py-1 text-[10px] leading-snug lg:text-xs">{tip}</div>
        )}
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

/** Khoảng hở (px) giữa chân nhân vật và đỉnh khung trạng thái */
const FEET_GAP = 10

/**
 * Đo khoảng cách từ đáy khung chiến đấu tới đỉnh khung trạng thái cao hơn trong hai bên,
 * để camera đặt chân nhân vật ngay phía trên (khung trạng thái không che hình).
 */
function useFeetOffset() {
  const root = useRef<HTMLDivElement>(null)
  const left = useRef<HTMLDivElement>(null)
  const right = useRef<HTMLDivElement>(null)
  const [feet, setFeet] = useState<number | undefined>(undefined)
  useLayoutEffect(() => {
    const els = [root.current, left.current, right.current]
    if (els.some((e) => !e)) return
    const measure = () => {
      const bottom = root.current!.getBoundingClientRect().bottom
      const top = Math.min(left.current!.getBoundingClientRect().top, right.current!.getBoundingClientRect().top)
      const v = Math.round(bottom - top + FEET_GAP)
      setFeet((cur) => (cur !== undefined && Math.abs(cur - v) < 3 ? cur : v))
    }
    measure()
    const ro = new ResizeObserver(measure)
    els.forEach((e) => ro.observe(e!))
    // hàng chứa hai bên co lại khi có thêm hàng vật phẩm bên dưới: khung trạng thái bị đẩy lên dù không đổi kích thước
    const row = left.current!.closest('[data-fighters]')
    if (row) ro.observe(row)
    return () => ro.disconnect()
  }, [])
  return { root, left, right, feet }
}

interface EvoInfo {
  key: number
  side: Side
  from: string
  to: string
  el: string
  form: number
  max: number
}

/**
 * Theo dõi tiến hóa thường của hai bên; trả về thông tin để hiện biểu ngữ đúng lúc chớp sáng (đỉnh hiệu ứng 3D).
 * Đổi màn (kẻ địch mới) không tính là tiến hóa.
 */
function useEvolveBanner(battle: BattleState): { info: EvoInfo | null; hold: Partial<Record<Side, string>> } {
  const [info, setInfo] = useState<EvoInfo | null>(null)
  // tên cũ giữ nguyên trên thanh trạng thái cho tới lúc chớp sáng (không lộ kết quả khi đang gồng)
  const [hold, setHold] = useState<Partial<Record<Side, string>>>({})
  const prev = useRef({ form: battle.form, foeForm: battle.enemy.form, foeName: battle.enemy.name, stage: battle.stage })
  const counter = useRef(0)
  const timers = useRef<ReturnType<typeof setTimeout>[]>([])
  useEffect(() => () => timers.current.forEach(clearTimeout), [])
  useEffect(() => {
    const p = prev.current
    const { pet, form, enemy, stage } = battle
    let next: Omit<EvoInfo, 'key'> | null = null
    if (form > p.form) next = { side: 'player', from: pet.forms[p.form].name, to: pet.forms[form].name, el: pet.element, form, max: pet.forms.length }
    else if (stage === p.stage && enemy.form > p.foeForm)
      next = { side: 'enemy', from: p.foeName, to: enemy.name, el: enemy.boss ? 'boss' : enemy.element, form: enemy.form, max: BALANCE.enemyEvolveXp.length + 1 }
    prev.current = { form, foeForm: enemy.form, foeName: enemy.name, stage }
    if (!next) return
    const key = ++counter.current
    const shown = next
    setHold((h) => ({ ...h, [shown.side]: shown.from }))
    timers.current.push(
      setTimeout(() => {
        setInfo({ ...shown, key })
        setHold((h) => ({ ...h, [shown.side]: undefined }))
      }, EVOLVE_TIMING.evo.peak * 1000 - 60),
    )
    timers.current.push(setTimeout(() => setInfo((cur) => (cur?.key === key ? null : cur)), (EVOLVE_TIMING.evo.peak + 2.3) * 1000))
  }, [battle.form, battle.enemy.form, battle.stage]) // eslint-disable-line react-hooks/exhaustive-deps
  return { info, hold }
}

/** Biểu ngữ tiến hóa: chớp sáng màu hệ phủ màn, dải nghiêng "TIẾN HÓA" + tên mới, và hàng lá bài đánh dấu dạng hiện tại. */
function EvolveBanner({ info }: { info: EvoInfo }) {
  const foe = info.side === 'enemy'
  return (
    <div data-el={info.el} className="pointer-events-none absolute inset-0 z-30">
      <div className="evo-flash absolute inset-0 [background:radial-gradient(circle_at_var(--evo-x)_62%,#fff,color-mix(in_srgb,var(--f1)_70%,transparent)_30%,transparent_70%)]" style={{ '--evo-x': foe ? '78%' : '22%' } as React.CSSProperties} />
      <div className="evo-banner absolute inset-x-0 top-[20%] flex flex-col items-center gap-1.5">
        <div className="banner-band px-12 py-2 [background:linear-gradient(90deg,transparent,color-mix(in_srgb,var(--f2)_60%,transparent)_15%,color-mix(in_srgb,var(--f3)_70%,transparent)_85%,transparent)]">
          <span className="flex-col items-center leading-none">
            <span className={`font-display text-[11px] tracking-[.35em] lg:text-sm ${foe ? 'text-[#ff8a9a]' : 'text-[var(--f1)]'}`}>{foe ? 'KẺ ĐỊCH TIẾN HÓA' : 'TIẾN HÓA'}</span>
            <span className="foil-text mt-1 font-display text-3xl [filter:drop-shadow(0_3px_0_#000)] lg:text-5xl">{info.to}</span>
          </span>
        </div>
        {info.from !== info.to && <div className="text-xs font-semibold text-white/90 [text-shadow:0_1px_3px_#000] lg:text-sm">{info.from} › {info.to}</div>}
        <div className="flex gap-1.5">
          {Array.from({ length: info.max }, (_, i) => (
            <span key={i} className={`evo-pip aspect-[63/88] w-3.5 rounded-[3px] lg:w-4 ${i <= info.form ? '[background:linear-gradient(135deg,var(--f1),var(--f2)_50%,var(--f3))] shadow-[0_0_8px_var(--f2)]' : 'bg-night/70 ring-1 ring-white/25'}`} style={{ animationDelay: `${0.25 + i * 0.12}s` }} />
          ))}
        </div>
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

/** Kỷ lục riêng của thử thách ngày / Boss Rush trên bảng kết thúc */
function ModeRecord({ battle, runEnd }: { battle: BattleState; runEnd: RunEnd }) {
  const m = runEnd.meta
  if (battle.mode.kind === 'bossrush') {
    return (
      <div className="text-xs text-dim">
        <Icon name="crown" size={13} className="text-foil-1" /> Hạ <b className="font-num text-white">{bossKills(battle)}/{BOSSES.length}</b> Boss · Kỷ lục {m.bossrush.best}/{BOSSES.length} · Thắng {m.bossrush.wins} lần
      </div>
    )
  }
  const mod = DAILY_MODIFIERS.find((d) => d.id === battle.mode.modifier)
  return (
    <div className="flex flex-col items-center gap-0.5 text-xs text-dim">
      <div>
        {mod && <Icon name={mod.icon} size={13} className="text-cyan" />} Thử thách ngày {battle.mode.day?.split('-').reverse().join('/')} · Kỷ lục hôm nay <b className="font-num text-white">{m.daily.best}</b>
      </div>
      <div>
        <Icon name="flame" size={13} className={m.daily.streak ? 'text-[#ff9a4a]' : ''} /> Chuỗi thắng {dailyStreak(m, battle.mode.day ?? '')} ngày · Lần chơi thứ {m.daily.attempts}
      </div>
      {m.daily.attempts > 1 && <div className="text-[11px]">Chơi lại trong ngày không nhận Tinh Thạch.</div>}
    </div>
  )
}

/** Ảnh nhỏ của một dạng pet (ảnh tĩnh cá nhân); thiếu ảnh thì hiện emoji */
function Thumb({ id, emoji }: { id: string; emoji: string }) {
  const [ok, setOk] = useState(true)
  if (!ok) return <span className="text-lg">{emoji}</span>
  return <img src={`${import.meta.env.BASE_URL}local-assets/${id}.png`} alt="" onError={() => setOk(false)} className="h-full w-full object-contain" draggable={false} />
}

/** Pet dự bị: lá bài nhỏ kèm thanh máu; chạm để đổi ra trận (tốn lượt). Pet gục thì xám lại. */
function BenchCard({ m, enabled, onClick }: { m: TeamMember; enabled: boolean; onClick: () => void }) {
  const f = m.pet.forms[m.form]
  const down = m.hp <= 0
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!enabled}
      data-el={m.pet.element}
      title={down ? `${f.name} đã gục (hồi lại sau trận hoặc ở điểm nghỉ)` : `Đổi ${f.name} ra trận (tốn lượt) · ${m.hp}/${m.maxHp} HP`}
      aria-label={`Đổi ${f.name} ra trận`}
      className={`relative flex aspect-[63/88] w-9 shrink-0 flex-col rounded-[5px] p-[2px] transition active:scale-95 lg:w-11 [background:linear-gradient(135deg,var(--f1),var(--f3))] ${down ? 'grayscale' : ''} ${enabled ? 'hover:-translate-y-0.5' : 'opacity-60'}`}
    >
      <span className="flex min-h-0 flex-1 items-center justify-center overflow-hidden rounded-[3px] [background:radial-gradient(circle_at_50%_60%,var(--f2),var(--f3))]">
        <Thumb id={f.id} emoji={m.pet.emoji} />
      </span>
      <span className="mt-[2px] h-1 overflow-hidden rounded-full bg-black/60">
        <span className="block h-full bg-[#5be37d]" style={{ width: `${(m.hp / m.maxHp) * 100}%` }} />
      </span>
      {down ? (
        <Icon name="skull" size={14} className="absolute left-1/2 top-[38%] -translate-x-1/2 -translate-y-1/2 text-white [filter:drop-shadow(0_1px_1px_#000)]" />
      ) : (
        <span className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-night text-white ring-1 ring-white/40">
          <Icon name="swap" size={10} />
        </span>
      )}
    </button>
  )
}

export default function BattleScreen({ battle, floats, hitFlash, shaking, attacker, cast, megaFx, best, newBest, busy, onSkill, onMega, onSwitch, onCapture, throwing, onReward, onRest, onNode, onBuy, onTreasure, onEvent, onLeave, runEnd, onRestart, onChangePet, onHelp, onHome, muted, onToggleMute }: Props) {
  const { player, enemy, stage, score, status } = battle
  const ready = canUseSkill(battle) && !busy
  const megaReady = canMega(battle) && !busy
  const skill = skillInfo(battle)!
  const skill2 = skillInfo(battle, 2)
  const ready2 = canUseSkill(battle, 2) && !busy
  const chance = captureChance(battle)
  const captureReady = canCapture(battle) && !busy
  const teamFull = battle.team.length + 1 >= BALANCE.teamMax
  // Mega: chỉ pet có đủ 3 dạng (pet thu phục ít dạng hơn thì không Mega)
  const finalForm = battle.pet.forms.length >= 3 && battle.form === battle.pet.forms.length - 1
  const turnInfo = { pct: (battle.turnLeft / turnTime(battle, battle.turn)) * 100, secs: Math.ceil(battle.turnLeft / 1000) }
  const total = battle.map.length
  const here = battle.run[stage - 1]
  const playing = status === 'playing'
  const rule = playing ? stageRule(battle) : undefined
  const bossFight = here?.kind === 'boss'
  const dailyMod = battle.mode.kind === 'daily' ? DAILY_MODIFIERS.find((d) => d.id === battle.mode.modifier) : undefined
  const [mapOpen, setMapOpen] = useState(false)
  const { ailments } = battle
  const [relicInfo, setRelicInfo] = useState<string | null>(null)
  const relicCounts = [...new Set(battle.relics)].map((id) => ({ id, n: battle.relics.filter((r) => r === id).length }))
  const theme = themeOf(stage)
  const { info: evo, hold } = useEvolveBanner(battle)
  const lay = useFeetOffset()
  return (
    <div
      ref={lay.root}
      className={`relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden px-3 pt-2 lg:rounded-2xl lg:px-6 lg:pt-4 lg:shadow-2xl lg:ring-2 lg:ring-violet/40 ${shaking ? 'animate-shake' : ''}`}
      style={{ background: `url(${bgUrl(theme)}) center bottom / cover no-repeat, ${theme.skyMid}` }}
    >
      <ArenaScene battle={battle} hitFlash={hitFlash} attacker={attacker} cast={cast} megaFx={megaFx} throwing={throwing} feetFromBottom={lay.feet} />
      {evo && <EvolveBanner key={evo.key} info={evo} />}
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
            {bossFight ? (
              <>
                <Icon name="crown" size={14} className="text-foil-1" /> <b className="foil-text font-display font-normal">BOSS</b> · {theme.name}
              </>
            ) : (
              <>
                <b className="font-num">TẦNG {stage}/{total}</b> · {theme.name}
              </>
            )}
            {battle.asc > 0 && (
              <span className="ml-1 text-[#ff8a8a]" title={`Bậc khó ${battle.asc}`}>
                · <Icon name="peak" size={13} /> <b className="font-num">{battle.asc}</b>
              </span>
            )}
            {dailyMod && (
              <span className="ml-1 text-cyan" title={`Thử thách ngày: ${dailyMod.name}`}>
                · <Icon name={dailyMod.icon} size={13} /> <span className="hidden sm:inline">{dailyMod.name}</span>
              </span>
            )}
            {battle.mode.kind === 'bossrush' && (
              <span className="ml-1 text-cyan" title="Boss Rush">
                · <Icon name="crown" size={13} /> <b className="font-num">{bossKills(battle)}/{BOSSES.length}</b>
              </span>
            )}
          </span>
        </span>
        <span className="tag bg-night/75 px-2.5 py-0.5 lg:text-sm">
          <span>
            <Coins n={battle.coins} /> <span className="text-dim">· Điểm</span> <b className="font-num text-foil-1">{score}</b> {battle.mode.kind === 'classic' && (
              <>
                {' '}
                <span className="hidden text-dim sm:inline">· Kỷ lục</span> <b className="hidden font-num sm:inline">{Math.max(best.bestScore, score)}</b>
              </>
            )}
          </span>
        </span>
      </div>

      {/* Chuyến đi: các ô đã đi qua, ô hiện tại, các tầng phía trước (chưa biết sẽ rẽ lối nào), Boss ở cuối. Chạm để xem bản đồ. */}
      <button
        type="button"
        onClick={() => setMapOpen(true)}
        disabled={playing}
        aria-label="Xem bản đồ"
        title={playing ? 'Xem bản đồ sau khi xong trận' : 'Xem bản đồ'}
        className="relative z-10 mx-auto mt-1.5 flex items-center justify-center gap-1 rounded-md px-1 transition enabled:hover:bg-white/10"
      >
        {battle.map.map((row, i) => {
          const n = i < stage ? battle.run[i] : row.length === 1 ? row[0] : undefined
          const done = i + 1 < stage
          const cur = i + 1 === stage
          const tone = cur
            ? 'bg-gradient-to-br from-foil-1 via-foil-2 to-foil-3 text-night shadow-[0_0_0_2px_#fff,0_0_10px_var(--color-foil-2)]'
            : done
              ? 'bg-night/70 text-[#8bf7a6] opacity-60'
              : n?.kind === 'boss'
                ? 'bg-[#3a0f52]/90 text-[#ffd6f5] ring-1 ring-[#b04ad6]'
                : 'bg-night/80 text-dim ring-1 ring-white/15'
          return (
            <span key={i} title={n ? NODE_INFO[n.kind].label : 'Chưa chọn lối'} className={`flex aspect-[63/88] w-4 items-center justify-center rounded-[3px] lg:w-5 ${tone}`}>
              {done ? <Icon name="check" size={12} /> : n ? <Icon name={NODE_INFO[n.kind].icon} size={12} /> : <span className="text-[9px] font-bold">?</span>}
            </span>
          )
        })}
        {!playing && <Icon name="map" size={14} className="ml-1 text-dim" />}
      </button>
      {rule && (
        <div className="relative z-10 mt-1 flex justify-center">
          <span className="tag bg-gradient-to-r from-[#5b2a8f]/90 to-[#2a3f8f]/90 px-2.5 py-0.5 text-[11px] font-bold">
            <span>
              <Icon name={RULE_INFO[rule.type].icon} size={12} className="text-cyan" /> {RULE_INFO[rule.type].label}: {ruleText(rule, (e) => ELEMENT_INFO[e].label)}
              {rule.type === 'limit' && ` (${Math.max(0, rule.turns! - battle.stageTurns)} lượt)`}
            </span>
          </span>
        </div>
      )}

      <div data-fighters className="relative z-10 flex flex-1 items-end justify-between gap-2 pb-2 [--half:110px] lg:[--half:150px]">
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
          hudRef={lay.left}
          el={battle.pet.element}
          name={
            <>
              <ElementDot element={battle.pet.element} size={16} /> {hold.player ?? player.name}
            </>
          }
          active={playing && battle.turn === 'player'} floats={floats.filter((f) => f.side === 'player')}
          badges={[
            battle.mega > 0 && <Chip key="mega" icon="star" tone="bg-fuchsia-600" short={battle.mega} text={`Mega: còn ${battle.mega} lượt`} />,
            ailments.poison > 0 && <Chip key="poison" icon="skull" tone="bg-purple-700" short={ailments.poison} text={`Độc: mất máu mỗi lượt, còn ${ailments.poison} lượt`} />,
            ailments.seal > 0 && <Chip key="seal" icon="lock" tone="bg-slate-600" short={ailments.seal} text={`Phong ấn: không dùng được kỹ năng, còn ${ailments.seal} lượt`} />,
            ailments.weaken > 0 && <Chip key="weaken" icon="down" tone="bg-orange-800" short={ailments.weaken} text={`Suy yếu: ngọc yếu đi, còn ${ailments.weaken} lượt`} />,
          ]}
        >
          <StatusBars hp={player.hp} maxHp={player.maxHp} rage={player.rage} maxRage={player.maxRage} shield={player.shield} turn={playing && battle.turn === 'player' ? turnInfo : null} xp={{ value: battle.xp, next: nextEvolveXp(battle), prev: battle.form > 0 ? BALANCE.evolveXp[battle.form - 1] : 0 }} />
        </Fighter>
        <Fighter
          side="right"
          hudRef={lay.right}
          el={enemy.boss ? 'boss' : enemy.element}
          name={
            <>
              <ElementDot element={enemy.element} size={16} /> {hold.enemy ?? enemy.name}
              {enemy.stunned && <Icon name="star" size={14} className="ml-1 text-foil-1" />}
            </>
          }
          active={playing && battle.turn === 'enemy'}
          floats={floats.filter((f) => f.side === 'enemy')}
          badges={[
            enemy.winding > 0 && (
              <Chip key="wind" icon="warn" tone="animate-pulse bg-red-600" label={`Tụ lực ${enemy.winding}/${enemy.windupNeed}`} text={`Tụ lực ${enemy.winding}/${enemy.windupNeed}: sắp tung ${enemy.skill.name}. Gây đủ 20% máu tối đa của nó hoặc làm nó choáng để ngắt chiêu.`} />
            ),
            enemy.rageLock > 0 && <Chip key="ragelock" icon="lock" tone="bg-emerald-700" short={enemy.rageLock} text={`Khoá Nộ: không nạp được Nộ trong ${enemy.rageLock} lượt tới của nó`} />,
            enemy.elite && <Chip key="elite" icon="skull" tone="bg-amber-700" text="Tinh anh: mạnh hơn, thắng được chọn 2 phần thưởng" />,
            enemy.form > 0 && <Chip key="evo" icon="star" tone="bg-fuchsia-700" short={`${enemy.form}/${BALANCE.enemyEvolveXp.length}`} text={`Đã tiến hóa ${enemy.form}/${BALANCE.enemyEvolveXp.length} lần`} />,
            enemy.traits.includes('armor') && <Chip key="armor" icon="shield" tone="bg-sky-800" text="Giáp: tự dựng giáp mỗi lượt" />,
            enemy.traits.includes('regen') && <Chip key="regen" icon="regen" tone="bg-emerald-800" text="Hồi phục: tự hồi máu mỗi lượt" />,
            enemy.traits.includes('frenzy') && <Chip key="frenzy" icon="flame" tone={enemy.enraged ? 'bg-red-700' : 'bg-stone-700'} text={enemy.enraged ? 'Cuồng nộ: đang mạnh hẳn lên' : 'Cuồng nộ: mạnh hẳn lên khi còn nửa máu'} />,
            enemy.skill.effect === 'poison' && <Chip key="fx" icon="skull" tone="bg-purple-800" text="Chiêu gây độc: bạn mất máu mỗi lượt" />,
            enemy.skill.effect === 'seal' && <Chip key="fx" icon="lock" tone="bg-slate-700" text="Chiêu phong ấn: bạn không dùng được kỹ năng" />,
            enemy.skill.effect === 'weaken' && <Chip key="fx" icon="down" tone="bg-orange-900" text="Chiêu làm yếu: ngọc của bạn yếu đi" />,
          ]}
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

      {/* hàng phụ (rộng hết khung, nằm trên các nút góc): đội dự bị, kỹ năng thứ hai, Bóng thu phục */}
      {(battle.team.length > 0 || skill2 || battle.pet.forms.length > 1 || (!enemy.boss && playing)) && (
        <div className="relative z-10 mx-auto mb-1.5 flex max-w-full flex-wrap items-center justify-center gap-2 px-2">
          {battle.team.length > 0 && (
            <div className="flex items-center gap-1.5 border-r border-white/15 pr-2" aria-label="Đội dự bị">
              {battle.team.map((m, i) => (
                <BenchCard key={`${m.pet.id}-${i}`} m={m} enabled={!busy && canSwitch(battle, i) && playing} onClick={() => onSwitch(i)} />
              ))}
            </div>
          )}
          {skill2 ? (
            <button
              onClick={() => onSkill(2)}
              disabled={!ready2}
              data-el={battle.pet.element}
              title={`${skill2.name} (${skill2.cost} Nộ): ${skill2.desc}`}
              className={`btn-skill py-2 pl-3 pr-5 text-xs lg:text-sm ${ready2 ? 'ready' : ''}`}
            >
              {skill2.name} <span className="font-num opacity-80">{skill2.cost}</span>
            </button>
          ) : (
            battle.pet.forms.length > 1 && (
              <span className="tag bg-night/70 px-2 py-1 text-[10px] text-dim lg:text-xs" title={`Kỹ năng thứ hai mở khi ${battle.player.name} tiến hóa`}>
                <span>
                  <Icon name="lock" size={11} /> Kỹ năng 2
                </span>
              </span>
            )
          )}
          {!enemy.boss && playing && (
            <button
              onClick={onCapture}
              disabled={!captureReady}
              title={
                battle.balls <= 0
                  ? 'Hết Bóng: mua thêm ở cửa hàng'
                  : teamFull
                    ? `Đội đã đủ ${BALANCE.teamMax} pet`
                    : chance > 0
                      ? `Ném Bóng thu phục ${enemy.name}: ${Math.round(chance * 100)}% (tốn lượt nếu hụt)`
                      : `Làm ${enemy.name} còn ≤ ${Math.round(BALANCE.captureHp * 100)}% máu để thu phục`
              }
              aria-label="Ném Bóng thu phục"
              className={`btn-ghost flex items-center gap-1 px-2.5 py-2 text-xs disabled:opacity-50 lg:text-sm ${captureReady ? '!border-foil-1 text-white shadow-[0_0_12px_var(--color-foil-2)]' : ''}`}
            >
              <Icon name="ball" size={16} className={captureReady ? 'text-foil-1' : ''} />
              <b className="font-num">{battle.balls}</b>
              {chance > 0 && !teamFull && battle.balls > 0 && <span className="font-num text-foil-1">{Math.round(chance * 100)}%</span>}
            </button>
          )}
        </div>
      )}

      <div className="relative z-10 mx-auto mb-2 flex items-center gap-2">
        <button
          onClick={() => onSkill(1)}
          disabled={!ready}
          data-el={battle.pet.element}
          title={`${skill.name}: ${skill.desc}`}
          className={`btn-skill py-2.5 pl-4 pr-7 text-sm lg:text-base ${ready ? 'ready animate-ready' : ''} ${skill.mega ? 'mega' : ''}`}
        >
          {skill.mega ? <Icon name="star" size={15} /> : <ElementDot element={battle.pet.element} size={16} />} {skill.name}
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
          <div className="text-xs text-dim">{here?.kind === 'treasure' ? 'Rương báu: chọn 1 vật phẩm mang theo' : battle.picks > 1 ? `Tinh anh: được chọn ${battle.picks} lần` : `Rời trận sẽ hồi ${Math.round(BALANCE.stageHeal * 100)}% máu`}</div>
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

      {status === 'map' && <MapView battle={battle} onPick={onNode} />}
      {status === 'shop' && <ShopPanel battle={battle} onBuy={onBuy} onLeave={onLeave} />}
      {status === 'treasure' && <TreasurePanel onOpen={onTreasure} />}
      {status === 'event' && <EventPanel key={battle.event?.id} battle={battle} onChoose={onEvent} onLeave={onLeave} />}
      {(status === 'rest' || status === 'shop' || status === 'event' || status === 'treasure' || status === 'reward') && !mapOpen && (
        <button type="button" onClick={() => setMapOpen(true)} className="btn-ghost absolute left-[max(0.75rem,env(safe-area-inset-left))] top-[max(0.5rem,env(safe-area-inset-top))] z-[45] flex items-center gap-1.5 px-3 py-1.5 text-xs">
          <Icon name="map" size={15} /> Bản đồ
        </button>
      )}
      {mapOpen && !playing && status !== 'map' && <MapView battle={battle} onClose={() => setMapOpen(false)} />}

      {(status === 'stageClear' || status === 'won' || status === 'lost') && (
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
              {battle.mode.kind !== 'classic' && runEnd ? (
                <ModeRecord battle={battle} runEnd={runEnd} />
              ) : (
              <div className="text-xs text-dim">
                {newBest ? (
                  <>
                    <Icon name="star" size={13} className="text-foil-1" /> <b className="text-foil-1">Kỷ lục mới!</b>
                  </>
                ) : (
                  `Kỷ lục: ${best.bestScore}`
                )} · Thắng: {best.wins} lần
              </div>
              )}
              {runEnd && (
                <div className="flex w-full flex-col items-center gap-1.5 rounded-lg bg-black/30 px-3 py-2 ring-1 ring-cyan/30">
                  <div className="flex items-center gap-1.5 text-sm">
                    Nhận <Shards n={runEnd.gained} className="text-base" /> <span className="text-dim">Tinh Thạch</span>
                  </div>
                  {runEnd.achieved.map((id) => {
                    const a = ACHIEVEMENTS.find((x) => x.id === id)!
                    return (
                      <div key={id} className="flex items-center gap-1.5 text-xs">
                        <Icon name="trophy" size={13} className="text-foil-1" /> Thành tựu <b className="text-foil-1">{a.name}</b>
                        <Shards n={a.reward} className="text-[11px]" />
                      </div>
                    )
                  })}
                  {runEnd.ascUnlocked && (
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#ff8a8a]">
                      <Icon name="peak" size={14} /> Đã mở Bậc khó {runEnd.ascUnlocked}!
                    </div>
                  )}
                </div>
              )}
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
