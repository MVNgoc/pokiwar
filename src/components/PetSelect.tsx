import { Suspense, useEffect, useMemo, useState } from 'react'
import { Canvas } from '@react-three/fiber'
import Backdrop from './Backdrop'
import ElementDot from './ElementDot'
import HelpPanel, { HelpButton } from './HelpPanel'
import { HoloCard } from './Holo'
import { BALANCE, BOSSES, COUNTER, ELEMENT_INFO, ELEMENTS } from '../game/constants'
import { GENERATIONS, PETS } from '../game/pets'
import type { Element, ModeKind, Pet } from '../game/types'
import Creature from '../three/Creature'
import { CharacterLights, Platform } from '../three/SceneLights'
import { GEM_COLOR } from '../three/gems'
import { loadCharacter } from '../three/loadCharacter'
import { bgUrl, THEMES } from '../three/themes'
import Icon from './Icon'
import { AchievementPanel, AscensionPicker, CampPanel, DexPanel, Shards } from './MetaPanels'
import { GEN_COST, buyUnlock, dailyStreak, loadMeta, petUnlocked, saveMeta, type MetaState } from '../game/meta'
import { MODE_INFO, dailyInfo } from '../game/modes'
import { dayKey } from '../game/rng'
import { loadRecord } from '../game/storage'

/** Hệ khắc chế hệ `el` (hệ mà `el` bị khắc) */
const weakTo = (el: Element): Element => ELEMENTS.find((e) => COUNTER[e] === el)!

/** Ảnh nhỏ của pokemon (ảnh tĩnh cá nhân); thiếu ảnh thì hiện emoji */
function PetThumb({ pet }: { pet: Pet }) {
  const [ok, setOk] = useState(true)
  if (!ok) return <span className="flex h-full w-full items-center justify-center text-4xl">{pet.emoji}</span>
  return <img src={`${import.meta.env.BASE_URL}local-assets/${pet.id}.png`} alt={pet.name} onError={() => setOk(false)} className="h-full w-full object-contain" draggable={false} />
}

interface Stat {
  label: string
  /** 0..1 */
  pct: number
  text: string
  color: string
}

/** Các chỉ số hiển thị (suy ra từ máu và kỹ năng); thang đo chung để so sánh được giữa các hệ. */
function statsOf(pet: Pet): Stat[] {
  const sk = pet.skill
  const dmg = (sk.damage ?? 0) * (sk.hits ?? 1)
  return [
    { label: 'Máu', pct: pet.maxHp / 170, text: `${pet.maxHp}`, color: 'bg-red-500' },
    { label: 'Sức mạnh ngọc', pct: (pet.power - 0.7) / 0.5, text: `x${pet.power.toFixed(2)}`, color: 'bg-amber-400' },
    { label: 'Tốc độ nạp Nộ', pct: (pet.rageMul - 0.7) / 0.6, text: `x${pet.rageMul.toFixed(2)}`, color: 'bg-yellow-300' },
    { label: 'Sát thương chiêu', pct: dmg / 85, text: `${dmg}`, color: 'bg-orange-500' },
    { label: 'Hồi máu', pct: (sk.healPct ?? 0) / 0.5, text: sk.healPct ? `${Math.round(sk.healPct * 100)}%` : '–', color: 'bg-emerald-500' },
    { label: 'Giáp', pct: (sk.shield ?? 0) / 40, text: sk.shield ? `+${sk.shield}` : '–', color: 'bg-sky-500' },
    { label: 'Khống chế', pct: sk.stun ? 1 : 0, text: sk.stun ? '1 lượt' : '–', color: 'bg-fuchsia-500' },
  ]
}

function StatBar({ label, pct, text }: Stat) {
  return (
    <div className="grid grid-cols-[7.5rem_minmax(0,1fr)_3.5rem] items-center gap-2 text-[11px] uppercase tracking-wide text-dim">
      <span className="truncate">{label}</span>
      <div className="bar-skew h-1.5">
        <div data-el className="h-full [background:linear-gradient(90deg,var(--f3),var(--f2),var(--f1))] [transition:width_300ms_ease-out]" style={{ width: `${Math.min(100, Math.max(0, pct * 100))}%` }} />
      </div>
      <span className="text-right font-num text-[13px] font-bold normal-case text-white">{text}</span>
    </div>
  )
}

/** Pet đã từng chơi (có kỷ lục) trước khi có tính năng mở khoá thì giữ nguyên */
const playedBefore = (pet: Pet) => {
  const r = loadRecord(pet.id)
  return r.bestScore > 0 || r.wins > 0
}

/** Thông tin chế độ đang chọn: luật của ngày và kỷ lục (thử thách ngày), kỷ lục Boss Rush */
function ModeInfo({ mode, meta, daily, pet }: { mode: ModeKind; meta: MetaState; daily: ReturnType<typeof dailyInfo>; pet: Pet }) {
  if (mode === 'classic') return null
  if (mode === 'bossrush') {
    return (
      <div className="panel shrink-0 px-3 py-2 text-xs">
        <div className="hidden text-white/85 lg:block">{MODE_INFO.bossrush.desc}</div>
        <div className="flex lg:mt-1 items-center gap-1.5 text-dim">
          <span className="lg:hidden">
            Ra trận: <b className="text-white">{pet.forms[pet.forms.length - 1].name}</b> ·
          </span>
          <Icon name="crown" size={13} className="text-foil-1" /> Kỷ lục <b className="font-num text-white">{meta.bossrush.best}/{BOSSES.length}</b> Boss · Thắng <b className="font-num text-white">{meta.bossrush.wins}</b> lần
        </div>
      </div>
    )
  }
  const today = meta.daily.day === daily.day ? meta.daily : null
  const streak = dailyStreak(meta, daily.day)
  return (
    <div className="panel shrink-0 px-3 py-2 text-xs">
      <div className="flex items-center gap-1.5">
        <Icon name={daily.modifier.icon} size={16} className="text-foil-1" />
        <b className="font-display text-[13px] text-foil-1">{daily.modifier.name}</b>
        <span className="ml-auto font-num text-[11px] text-dim">{daily.day.split('-').reverse().join('/')}</span>
      </div>
      <div className="mt-0.5 text-white/85">{daily.desc}</div>
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-dim">
        <span>
          Hôm nay: <b className="font-num text-white">{today?.best ?? 0}</b> điểm{today?.won && <Icon name="check" size={12} className="ml-0.5 text-emerald-400" />}
        </span>
        <span>
          <Icon name="flame" size={12} className={streak ? 'text-[#ff9a4a]' : ''} /> Chuỗi <b className="font-num text-white">{streak}</b> ngày
        </span>
      </div>
      <div className="mt-0.5 hidden text-[11px] text-dim lg:block">{today?.attempts ? `Đã chơi ${today.attempts} lần. Chơi lại để lập kỷ lục, nhưng không nhận thêm Tinh Thạch.` : 'Không dùng nâng cấp và bậc khó. Lần chơi đầu tiên được nhận Tinh Thạch.'}</div>
    </div>
  )
}

export default function PetSelect({ onPick, asc: initAsc = 0, mode: initMode = 'classic' }: { onPick: (pet: Pet, asc: number, mode: ModeKind) => void; asc?: number; mode?: ModeKind }) {
  const daily = useMemo(() => dailyInfo(dayKey()), [])
  const [mode, setMode] = useState<ModeKind>(initMode)
  const [sel, setSel] = useState<Pet>(() => (initMode === 'daily' ? daily.pet : PETS[0]))
  const isDaily = mode === 'daily'
  const pickMode = (m: ModeKind) => {
    setMode(m)
    if (m === 'daily') setSel(daily.pet)
  }
  const [help, setHelp] = useState(false)
  const [meta, setMetaState] = useState<MetaState>(loadMeta)
  const setMeta = (m: MetaState) => {
    saveMeta(m)
    setMetaState(m)
  }
  const [asc, setAsc] = useState(() => Math.min(initAsc, meta.ascension))
  const [panel, setPanel] = useState<'camp' | 'dex' | 'ach' | null>(null)
  const unlocked = (p: Pet) => petUnlocked(meta, p, playedBefore(p))
  const selLocked = !isDaily && !unlocked(sel) // thử thách ngày: pet của ngày luôn chơi được
  const genCost = GEN_COST[sel.gen] ?? 0
  const gen = sel.gen
  const inGen = PETS.filter((p) => p.gen === gen)
  useEffect(() => {
    inGen.forEach((p) => void loadCharacter(p.id)) // tải sẵn 3 pet của thế hệ này để đổi pet không bị khựng
  }, [gen]) // eslint-disable-line react-hooks/exhaustive-deps
  // đổi thế hệ: giữ nguyên hệ đang chọn (Mộc / Hỏa / Thủy) nếu có
  const pickGen = (g: number) => setSel(PETS.find((p) => p.gen === g && p.element === sel.element) ?? PETS.find((p) => p.gen === g)!)
  const sk = sel.skill
  const dmg = (sk.damage ?? 0) * (sk.hits ?? 1)
  return (
    <div className="relative h-dvh overflow-hidden text-white">
    <Backdrop theme={THEMES[0]} />
    <div className="relative z-10 mx-auto flex h-full max-w-xl flex-col gap-3 p-3 lg:max-w-6xl lg:gap-8 lg:p-8">
      <div className="relative flex justify-center">
        <h1 className="foil-text font-display text-3xl [filter:drop-shadow(0_3px_0_#000)] lg:text-5xl">PokéGem</h1>
        <HelpButton onClick={() => setHelp(true)} className="absolute right-0 top-1/2 -translate-y-1/2" />
      </div>

      {/* tiến trình lâu dài: Tinh Thạch, trại huấn luyện, sổ tay, thành tựu */}
      <div className="-mt-1 flex shrink-0 items-center justify-center gap-2 lg:-mt-4">
        <span className="tag bg-night/80 px-3 py-1 text-sm" title="Tinh Thạch: nhận khi kết thúc chuyến đi, giữ lại giữa các ván">
          <Shards n={meta.shards} />
        </span>
        {(
          [
            ['camp', 'camp', 'Trại'],
            ['dex', 'book', 'Sổ tay'],
            ['ach', 'trophy', 'Thành tựu'],
          ] as const
        ).map(([k, icon, label]) => (
          <button key={k} type="button" onClick={() => setPanel(k)} className="btn-ghost flex items-center gap-1.5 px-2.5 py-1.5 text-xs lg:px-3.5 lg:text-sm">
            <Icon name={icon} size={15} className="text-foil-1" /> {label}
          </button>
        ))}
      </div>

      <div className="flex min-h-0 flex-1 flex-col items-center gap-3 lg:flex-initial lg:flex-row lg:items-stretch lg:justify-center lg:gap-10">
      {/* lá bài của pet đang chọn: cảnh 3D nằm trong khung tranh */}
      <HoloCard key={sel.id} el={sel.element} className={`aspect-[63/88] min-h-[220px] shrink-0 lg:h-[min(74dvh,660px)] ${mode === 'classic' ? 'h-[44dvh]' : 'h-[36dvh]'}`} innerClassName="flex flex-col gap-1 p-2 lg:gap-2 lg:p-3.5">
        {/* đầu thẻ: giai đoạn + tên bên trái, HP + icon hệ góc trên bên phải */}
        <div data-el={sel.element} className="flex items-end gap-1.5 lg:gap-2">
          <div className="flex min-w-0 flex-col">
            <span className="tag w-fit bg-[var(--f2)] px-1.5 text-[7px] font-extrabold uppercase leading-[1.5] tracking-wider text-night lg:text-[10px]">
              <span>Cơ bản</span>
            </span>
            <span className="truncate font-display text-[15px] leading-tight lg:text-[28px]">{sel.name}</span>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-1 lg:gap-1.5">
            <span className="flex items-baseline gap-0.5 font-num font-bold leading-none">
              <span className="text-[8px] text-[var(--f1)] lg:text-xs">HP</span>
              <span className="text-base lg:text-3xl">{sel.maxHp}</span>
            </span>
            <span className="rounded-full p-[2px] shadow-[0_0_10px_var(--f2)] [background:linear-gradient(135deg,var(--f1),var(--f3))]">
              <span className="block lg:hidden"><ElementDot element={sel.element} size={18} /></span>
              <span className="hidden lg:block"><ElementDot element={sel.element} size={30} /></span>
            </span>
          </div>
        </div>

        {/* khung tranh: cảnh 3D, viền theo hệ */}
        <div data-el={sel.element} style={{ backgroundImage: `url(${bgUrl(THEMES[0])})` }} className="relative min-h-0 flex-1 overflow-hidden bg-cover bg-bottom shadow-[0_0_0_2px_var(--f1),0_0_0_4px_var(--f3),inset_0_0_14px_rgba(0,0,0,.45)]">
          <Canvas className="!absolute inset-0" dpr={[1, 1.5]} flat gl={{ alpha: true, antialias: true }} camera={{ fov: 32, position: [0, 1.5, 8.6] }} onCreated={({ camera }) => camera.lookAt(0, 0.95, 0)}>
            <CharacterLights />
            <Suspense fallback={null}>
              <Platform position={[0, 0, 0]} color={GEM_COLOR[sel.element]} element={sel.element} />
              <Creature key={sel.id} id={sel.id} position={[0, 0, 0]} dir={1} spin enterKey={sel.id} />
            </Suspense>
          </Canvas>
        </div>
        {/* dải thông tin dưới tranh */}
        <div data-el={sel.element} className="mx-3 mt-1 -skew-x-12 bg-[linear-gradient(90deg,var(--f3),var(--f2),var(--f3))] py-px text-center text-[8px] italic text-white/90 lg:text-[11px]">
          <span className="inline-block skew-x-12">Pokémon hệ {ELEMENT_INFO[sel.element].label} · Thế hệ {sel.gen} · Dạng 1/{sel.forms.length}</span>
        </div>

        {/* chiêu thức: chi phí bên trái, tên giữa, sát thương bên phải */}
        <div data-el={sel.element} className="mt-0.5 flex flex-col gap-0.5 lg:mt-1">
          <div className="flex items-center gap-1.5 lg:gap-2.5">
            <span className="flex shrink-0 gap-0.5" title={`Cần đầy ${BALANCE.maxRage} Nộ`}>
              <span className="block lg:hidden"><ElementDot element={sel.element} size={12} /></span>
              <span className="block lg:hidden"><ElementDot element={sel.element} size={12} /></span>
              <span className="hidden lg:block"><ElementDot element={sel.element} size={20} /></span>
              <span className="hidden lg:block"><ElementDot element={sel.element} size={20} /></span>
            </span>
            <span className="min-w-0 flex-1 truncate text-[12px] font-extrabold lg:text-xl">{sk.name}</span>
            {dmg > 0 && <span className="shrink-0 font-num text-base font-bold text-[var(--f1)] lg:text-3xl">{dmg}</span>}
          </div>
          <p className="line-clamp-2 text-[8.5px] leading-snug text-white/75 lg:text-[13px]">{sk.desc}</p>
        </div>

        {/* hàng cuối: khắc chế / bị khắc / nạp Nộ (như điểm yếu / kháng / rút lui) */}
        <div className="grid grid-cols-3 border-y border-white/15 py-0.5 text-center lg:py-1.5">
          <div className="flex flex-col items-center gap-px">
            <span className="text-[7px] uppercase tracking-wide text-dim lg:text-[10px]">Khắc chế</span>
            <span className="flex items-center gap-0.5 font-num text-[10px] font-bold lg:text-sm">
              <ElementDot element={COUNTER[sel.element]} size={11} />×{BALANCE.advantage}
            </span>
          </div>
          <div className="flex flex-col items-center gap-px border-x border-white/10">
            <span className="text-[7px] uppercase tracking-wide text-dim lg:text-[10px]">Bị khắc</span>
            <span className="flex items-center gap-0.5 font-num text-[10px] font-bold lg:text-sm">
              <ElementDot element={weakTo(sel.element)} size={11} />×{BALANCE.disadvantage}
            </span>
          </div>
          <div className="flex flex-col items-center gap-px">
            <span className="text-[7px] uppercase tracking-wide text-dim lg:text-[10px]">Nạp Nộ</span>
            <span className="font-num text-[10px] font-bold lg:text-sm">×{sel.rageMul.toFixed(2)}</span>
          </div>
        </div>

        {/* chân thẻ: lời mô tả + chuỗi tiến hóa */}
        <div className="hidden text-[11px] italic leading-snug text-white/70 lg:block">{sel.desc}</div>
        <div className="flex items-center justify-between gap-1 text-[8px] text-dim lg:text-[11px]">
          <span className="flex min-w-0 items-center gap-1 truncate">
            {sel.forms.map((f, i) => (
              <span key={f.id} className="flex items-center gap-1">
                {i > 0 && <span className="opacity-50">›</span>}
                <span className={i === 0 ? 'text-white' : ''}>{f.name}</span>
              </span>
            ))}
          </span>
          <span data-el={sel.element} className="shrink-0 text-[var(--f1)]">★</span>
        </div>
      </HoloCard>

      <div className="flex min-h-0 w-full flex-1 flex-col gap-3 overflow-y-auto lg:w-[440px] lg:flex-none lg:pr-1">
      {/* chế độ chơi */}
      <div className="flex shrink-0 justify-center gap-1.5" role="tablist">
        {(['classic', 'daily', 'bossrush'] as const).map((m) => (
          <button
            key={m}
            type="button"
            role="tab"
            aria-selected={m === mode}
            onClick={() => pickMode(m)}
            title={MODE_INFO[m].desc}
            className={`btn-ghost flex flex-1 items-center whitespace-nowrap justify-center gap-1.5 px-2 py-1.5 text-xs lg:text-sm ${m === mode ? '!border-foil-1 text-white shadow-[0_0_12px_var(--color-foil-2)]' : 'text-dim'}`}
          >
            <Icon name={MODE_INFO[m].icon} size={15} className={m === mode ? 'text-foil-1' : ''} /> {MODE_INFO[m].short}
          </button>
        ))}
      </div>
      <ModeInfo mode={mode} meta={meta} daily={daily} pet={sel} />
      <div className={`shrink-0 justify-center gap-1 lg:gap-1.5 ${isDaily ? 'hidden' : 'flex'}`}>
        {GENERATIONS.map((g) => (
          <button
            key={g}
            onClick={() => pickGen(g)}
            className={`tag whitespace-nowrap px-2 py-1 text-[11px] font-extrabold lg:px-3 lg:text-xs transition active:scale-95 ${g === gen ? 'bg-gradient-to-r from-violet to-cyan text-night' : 'bg-night-3/80 text-dim hover:text-white'}`}
          >
            <span>Thế hệ {g}</span>
          </button>
        ))}
      </div>

      {/* chọn pokemon: lá bài nhỏ */}
      <div className={`shrink-0 justify-center gap-3 ${isDaily ? 'hidden' : 'flex'}`}>
        {inGen.map((pet) => (
          <button
            key={pet.id}
            data-el={pet.element}
            onClick={() => setSel(pet)}
            aria-label={pet.name}
            title={pet.name}
            className={`relative aspect-[63/88] w-16 rounded-md p-[3px] transition active:scale-95 lg:w-20 [background:linear-gradient(135deg,var(--f1),var(--f3))] ${pet.id === sel.id ? 'shadow-[0_0_0_2px_#fff,0_0_18px_var(--f2)]' : 'opacity-55 hover:opacity-90'} ${unlocked(pet) ? '' : 'grayscale'}`}
          >
            <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[4px] p-1 [background:radial-gradient(circle_at_50%_60%,var(--f2),var(--f3))]">
              <PetThumb pet={pet} />
            </span>
            {!unlocked(pet) && (
              <span className="absolute inset-0 flex items-center justify-center rounded-md bg-night/45">
                <Icon name="lock" size={20} className="text-white [filter:drop-shadow(0_1px_2px_#000)]" />
              </span>
            )}
          </button>
        ))}
      </div>

      {/* thông tin và chỉ số của pokemon đang chọn */}
      <div className="panel flex min-h-24 flex-1 flex-col gap-3 overflow-y-auto p-4">
        <div className="text-xs text-dim">{sel.desc}</div>
        <div className="space-y-2">
          {statsOf(sel).map((st) => (
            <StatBar key={st.label} {...st} />
          ))}
        </div>
        <div data-el={sel.element} className="mt-auto border-l-4 border-[var(--f2)] bg-black/30 px-3 py-2 text-xs">
          <div className="flex items-center gap-1.5 font-display text-[13px] text-[var(--f1)]">
            <ElementDot element={sel.element} size={16} /> {sk.name}
          </div>
          <div className="mt-0.5 text-white/80">{sk.desc}</div>
        </div>
      </div>

      {!isDaily && <AscensionPicker meta={meta} value={asc} onChange={setAsc} />}
      {selLocked ? (
        <button
          onClick={() => setMeta(buyUnlock(meta, `gen${sel.gen}`, genCost))}
          disabled={meta.shards < genCost}
          className="btn-foil flex shrink-0 items-center justify-center gap-2 py-3.5 text-lg disabled:cursor-not-allowed disabled:opacity-50 disabled:grayscale lg:py-4 lg:text-xl"
        >
          <Icon name="lock" size={18} /> Mở khoá Thế hệ {sel.gen} ·
          <span className="inline-flex items-center gap-1 font-num"><Icon name="gem" size={17} /> {genCost}</span>
        </button>
      ) : (
        <button onClick={() => onPick(sel, isDaily ? 0 : asc, mode)} className="btn-foil shrink-0 py-3.5 text-lg lg:py-4 lg:text-xl">
          {isDaily ? `Thử thách ngày với ${sel.name}` : mode === 'bossrush' ? `Boss Rush với ${sel.name}` : `Chơi với ${sel.name}`}
        </button>
      )}
      {selLocked && meta.shards < genCost && <div className="-mt-2 shrink-0 text-center text-[11px] text-dim">Còn thiếu {genCost - meta.shards} Tinh Thạch. Kết thúc chuyến đi để nhận thêm.</div>}
      </div>
      </div>
      {help && <HelpPanel onClose={() => setHelp(false)} />}
      {panel === 'camp' && <CampPanel meta={meta} onChange={setMeta} onClose={() => setPanel(null)} />}
      {panel === 'dex' && <DexPanel meta={meta} onClose={() => setPanel(null)} />}
      {panel === 'ach' && <AchievementPanel meta={meta} onClose={() => setPanel(null)} />}
    </div>
    </div>
  )
}
