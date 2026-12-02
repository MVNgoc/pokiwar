import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { nextOptions } from '../game/combat'
import { BALANCE } from '../game/constants'
import { eventOf } from '../game/events'
import { relicOf } from '../game/relics'
import { NODE_INFO } from '../game/run'
import type { BattleState, NodeKind } from '../game/types'
import Icon from './Icon'

/** Màu ô bản đồ theo loại điểm dừng */
const KIND_TONE: Record<NodeKind, string> = {
  normal: 'bg-[#22203a] text-[#d9d4ff] ring-white/25',
  elite: 'bg-[#3a1420] text-[#ff8a8a] ring-[#e0303d]/80',
  rest: 'bg-[#0f2d1f] text-[#8bf7a6] ring-[#22b35a]/80',
  boss: 'bg-[#3a0f52] text-[#ffd6f5] ring-[#b04ad6]',
  shop: 'bg-[#33270b] text-[#ffd76b] ring-[#e0a83a]/80',
  event: 'bg-[#0d2a3a] text-[#7fe3ff] ring-[#2aa8d8]/80',
  treasure: 'bg-[#3a2a0b] text-[#ffcf6b] ring-[#ffcf6b]',
}

const ROW_H = 74
const LEGEND: NodeKind[] = ['normal', 'elite', 'event', 'shop', 'treasure', 'rest', 'boss']

/** Thẻ xu */
export function Coins({ n, className = '' }: { n: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-num font-bold text-foil-1 ${className}`}>
      <Icon name="coin" size={14} /> {n}
    </span>
  )
}

/**
 * Bản đồ chuyến đi: tầng đầu ở dưới, Boss ở trên cùng. Đường đã đi tô vàng, các lối có thể chọn nhấp nháy.
 * `onPick` có giá trị thì đang chờ chọn lối; không có thì chỉ xem.
 */
/** Lời giới thiệu bản đồ đầu chuyến đi, theo chế độ chơi */
function introText(battle: BattleState, depth: number) {
  if (battle.mode.kind === 'bossrush') return '4 Boss liên tiếp, mạnh dần. Giữa hai Boss chọn điểm nghỉ hoặc cửa hàng.'
  const base = `${depth} tầng, Boss chờ ở trên cùng. Sau mỗi điểm dừng bạn tự chọn lối đi tiếp.`
  if (battle.mode.kind === 'daily') return `Thử thách ngày: ai cũng đi cùng bản đồ này. ${base}`
  return base
}

export function MapView({ battle, onPick, onClose, onStart }: { battle: BattleState; onPick?: (i: number) => void; onClose?: () => void; onStart?: () => void }) {
  const { map, path, stage } = battle
  const options = onPick ? nextOptions(battle) : []
  const depth = map.length
  const PAD = 14
  const H = depth * ROW_H + PAD * 2
  const curRef = useRef<HTMLDivElement>(null)
  const xOf = (L: number, i: number) => ((i + 0.5) / map[L].length) * 100
  const yOf = (L: number) => H - PAD - (L + 0.5) * ROW_H
  useLayoutEffect(() => {
    curRef.current?.scrollIntoView({ block: 'center' })
  }, [])
  const visited = (L: number, i: number) => L < stage && path[L] === i
  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center bg-night/85 p-3 text-center backdrop-blur-[2px]">
      <div className="flex w-full max-w-md items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-display text-xl text-foil-1 lg:text-2xl">
          <Icon name="map" size={22} /> {onStart ? 'Chuyến đi mới' : onPick ? 'Chọn lối đi' : 'Bản đồ'}
        </div>
        <div className="flex items-center gap-2">
          <span className="tag bg-night/80 px-2.5 py-0.5 text-xs">
            <Coins n={battle.coins} />
          </span>
          {onClose && (
            <button type="button" onClick={onClose} className="btn-ghost px-3 py-1 text-xs">
              Đóng
            </button>
          )}
        </div>
      </div>
      <div className="mt-1 text-xs text-dim">
        {onStart ? introText(battle, depth) : onPick ? 'Chạm vào một ô đang sáng để đi tiếp' : `Tầng ${stage}/${depth}`}
      </div>
      <div className="mt-2 min-h-0 w-full max-w-md flex-1 overflow-y-auto rounded-xl bg-black/25 ring-1 ring-white/10">
        <div className="relative mx-auto w-[min(100%,380px)]" style={{ height: H }}>
          <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 100 ${H}`} preserveAspectRatio="none" aria-hidden>
            {map.slice(0, -1).map((row, L) =>
              row.map((n, i) =>
                n.next.map((j) => {
                  const walked = visited(L, i) && visited(L + 1, j)
                  const open = L === stage - 1 && path[L] === i && options.includes(j)
                  return (
                    <line
                      key={`${L}-${i}-${j}`}
                      x1={xOf(L, i)}
                      y1={yOf(L)}
                      x2={xOf(L + 1, j)}
                      y2={yOf(L + 1)}
                      vectorEffect="non-scaling-stroke"
                      stroke={walked ? '#ffcf6b' : open ? '#7fe3ff' : 'rgba(255,255,255,.18)'}
                      strokeWidth={walked ? 3 : open ? 2.5 : 1.5}
                      strokeDasharray={walked ? undefined : '5 5'}
                      className={open ? 'map-flow' : undefined}
                    />
                  )
                }),
              ),
            )}
          </svg>
          {map.map((row, L) =>
            row.map((n, i) => {
              const done = visited(L, i)
              const cur = L === stage - 1 && path[L] === i
              const can = L === stage && options.includes(i)
              const info = NODE_INFO[n.kind]
              const big = n.kind === 'boss'
              return (
                <div
                  key={`${L}-${i}`}
                  ref={cur ? curRef : undefined}
                  className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
                  style={{ left: `${xOf(L, i)}%`, top: yOf(L) }}
                >
                  <button
                    type="button"
                    disabled={!can}
                    onClick={() => onPick?.(i)}
                    title={`${info.label}: ${info.desc}`}
                    aria-label={info.label}
                    className={`flex aspect-[63/88] items-center justify-center rounded-[5px] ring-2 transition ${big ? 'w-12' : 'w-9'} ${KIND_TONE[n.kind]} ${
                      cur ? 'shadow-[0_0_0_3px_#fff,0_0_16px_var(--color-foil-2)]' : done ? 'opacity-70 saturate-50' : can ? 'map-pick hover:-translate-y-0.5' : L < stage ? 'opacity-30' : 'opacity-75'
                    }`}
                  >
                    <Icon name={done && !cur ? 'check' : info.icon} size={big ? 24 : 18} />
                  </button>
                  {can && <span className="mt-0.5 whitespace-nowrap rounded bg-night/80 px-1 text-[10px] font-bold">{info.label}</span>}
                </div>
              )
            }),
          )}
        </div>
      </div>
      <div className="mt-2 flex max-w-md flex-wrap justify-center gap-x-3 gap-y-1 text-[10.5px] text-dim">
        {LEGEND.map((k) => (
          <span key={k} className="inline-flex items-center gap-1">
            <span className={`inline-flex aspect-[63/88] w-[15px] items-center justify-center rounded-[3px] ring-1 ${KIND_TONE[k]}`}>
              <Icon name={NODE_INFO[k].icon} size={11} />
            </span>
            {NODE_INFO[k].label}
          </span>
        ))}
      </div>
      {onStart && (
        <button type="button" onClick={onStart} className="btn-foil mt-3 px-8 py-2.5">
          Vào trận đầu tiên
        </button>
      )}
    </div>
  )
}

/** Mặt lá bài foil (dùng cho cửa hàng, sự kiện): viền theo hệ màu, nền tối. */
function FoilCard({ el, disabled, onClick, label, className = '', children }: { el: string; disabled?: boolean; onClick?: () => void; label: string; className?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      data-el={el}
      disabled={disabled}
      onClick={onClick}
      aria-label={label}
      className={`rounded-[10px] p-[4px] transition [background:linear-gradient(135deg,var(--f1),var(--f2)_45%,var(--f3))] enabled:hover:-translate-y-1 enabled:active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 disabled:grayscale ${className}`}
    >
      <div className="flex h-full flex-col items-center gap-1 rounded-[7px] bg-[#16122a] px-2 py-2.5 text-center">{children}</div>
    </button>
  )
}

/** Món không phải vật phẩm trong cửa hàng: bình máu, sách XP, Bóng thu phục */
const SHOP_EXTRA = {
  heal: { name: 'Bình hồi máu', desc: `Cả đội hồi ${Math.round(BALANCE.shopHeal * 100)}% máu`, icon: 'heart', el: 'moc' },
  xp: { name: 'Sách kinh nghiệm', desc: `Nhận ${BALANCE.shopXp} XP`, icon: 'book', el: 'kim' },
  ball: { name: 'Bóng thu phục', desc: 'Bắt kẻ địch yếu máu vào đội', icon: 'ball', el: 'hoa' },
} as const

/** Cửa hàng: mua vật phẩm, hồi máu, kinh nghiệm, Bóng thu phục bằng xu. */
export function ShopPanel({ battle, onBuy, onLeave }: { battle: BattleState; onBuy: (i: number) => void; onLeave: () => void }) {
  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-night/85 p-3 text-center backdrop-blur-[2px]">
      <div className="flex items-center gap-2 font-display text-2xl lg:text-3xl">
        <Icon name="bag" size={26} className="text-foil-1" /> <span className="foil-text">Cửa hàng</span>
      </div>
      <div className="tag bg-night/80 px-3 py-1 text-sm">
        <span>
          Bạn có <Coins n={battle.coins} />
        </span>
      </div>
      <div className="flex max-w-xl flex-wrap justify-center gap-2.5">
        {battle.shop.map((it, i) => {
          const r = relicOf(it.id)
          const n = battle.relics.filter((x) => x === it.id).length
          const extra = SHOP_EXTRA[it.id as keyof typeof SHOP_EXTRA]
          const name = r?.name ?? extra.name
          const desc = r?.desc ?? extra.desc
          const icon = r?.icon ?? extra.icon
          return (
            <FoilCard
              key={it.id}
              el={r?.mechanic ? 'thuy' : r ? 'gold' : extra.el}
              disabled={it.sold || battle.coins < it.price}
              onClick={() => onBuy(i)}
              label={`${name}, giá ${it.price} xu`}
              className="aspect-[63/88] w-[96px] lg:w-[120px]"
            >
              {it.id === 'ball' && battle.balls > 0 && <span className="rounded bg-white/10 px-1 font-num text-[9px] font-bold text-dim">có x{battle.balls}</span>}
              {(r?.mechanic || n > 0) && (
                <span className="flex gap-1 text-[9px] font-bold uppercase tracking-wider">
                  {r?.mechanic && <span className="rounded bg-cyan/20 px-1 text-cyan">Cơ chế</span>}
                  {n > 0 && <span className="rounded bg-white/10 px-1 font-num text-dim">có x{n}</span>}
                </span>
              )}
              <Icon name={icon} size={26} className="mt-0.5 text-[var(--f1)]" />
              <span className="font-display text-[11.5px] leading-tight lg:text-[13px]">{name}</span>
              <span className="text-[10px] leading-snug text-dim lg:text-[11px]">{desc}</span>
              <span className="mt-auto">{it.sold ? <b className="text-[11px] text-dim">Đã mua</b> : <Coins n={it.price} className="text-[13px]" />}</span>
            </FoilCard>
          )
        })}
      </div>
      <button type="button" onClick={onLeave} className="btn-foil px-6 py-2.5">
        Rời cửa hàng
      </button>
    </div>
  )
}

/** Rương báu: chạm để mở (rương rung rồi bật nắp), nhận xu và chọn một vật phẩm. */
export function TreasurePanel({ onOpen }: { onOpen: () => void }) {
  const [shaking, setShaking] = useState(false)
  const open = () => {
    if (shaking) return
    setShaking(true)
    setTimeout(onOpen, 650)
  }
  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 bg-night/80 p-3 text-center backdrop-blur-[2px]">
      <div className="foil-text font-display text-2xl lg:text-3xl">Rương báu!</div>
      <div className="text-xs text-dim">Bên trong có xu và một vật phẩm tự chọn</div>
      <div className={shaking ? 'chest-shake' : 'animate-bounce-slow'}>
        <FoilCard el="gold" onClick={open} label="Mở rương" className="aspect-[63/88] w-[120px] lg:w-[140px]">
          <span className="mt-1 rounded bg-white/10 px-1.5 text-[9px] font-bold uppercase tracking-wider text-[var(--f1)]">Rương báu</span>
          <Icon name="chest" size={46} className="my-auto text-[var(--f1)] [filter:drop-shadow(0_0_10px_var(--f2))]" />
          <span className="text-[11px] leading-snug text-dim">Xu + 1 vật phẩm</span>
        </FoilCard>
      </div>
      <button type="button" onClick={open} className="btn-foil px-6 py-2.5">
        Mở rương
      </button>
    </div>
  )
}

/** Sự kiện: câu chuyện ngắn, các lựa chọn (có cái tốn xu, có cái rủi ro), rồi hiện kết quả. */
export function EventPanel({ battle, onChoose, onLeave }: { battle: BattleState; onChoose: (i: number) => void; onLeave: () => void }) {
  const ev = battle.event && eventOf(battle.event.id)
  const [shown, setShown] = useState(false)
  useEffect(() => {
    const t = setTimeout(() => setShown(true), 200)
    return () => clearTimeout(t)
  }, [])
  if (!ev) return null
  const result = battle.event?.result
  return (
    <div className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-3 overflow-y-auto bg-night/85 p-3 text-center backdrop-blur-[2px]">
      <div className={`panel flex w-full max-w-md flex-col items-center gap-3 px-5 py-5 transition duration-500 ${shown ? 'translate-y-0 opacity-100' : 'translate-y-4 opacity-0'}`}>
        <div className="flex items-center gap-2 font-display text-2xl text-cyan">
          <Icon name={ev.icon} size={24} /> {ev.title}
        </div>
        <p className="text-sm leading-relaxed text-white/90">{ev.text}</p>
        {result ? (
          <>
            <p className="rounded-lg bg-white/5 px-3 py-2 text-sm font-semibold text-foil-1">{result}</p>
            <button type="button" onClick={onLeave} className="btn-foil px-6 py-2.5">
              Đi tiếp
            </button>
          </>
        ) : (
          <div className="flex w-full flex-col gap-2">
            {ev.choices.map((c, i) => {
              const poor = (c.cost ?? 0) > battle.coins
              return (
                <button
                  key={i}
                  type="button"
                  disabled={poor}
                  onClick={() => onChoose(i)}
                  className="btn-ghost flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <span className="flex flex-col">
                    <b className="text-sm">{c.label}</b>
                    <span className="text-[11px] text-dim">{c.desc}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1.5">
                    {c.risky && <Icon name="warn" size={15} className="text-[#ff9a3c]" />}
                    {c.cost ? <Coins n={c.cost} className="text-xs" /> : null}
                  </span>
                </button>
              )
            })}
          </div>
        )}
        <div className="text-[11px] text-dim">
          Bạn có <Coins n={battle.coins} className="text-[11px]" /> · Máu {battle.player.hp}/{battle.player.maxHp}
        </div>
      </div>
    </div>
  )
}
