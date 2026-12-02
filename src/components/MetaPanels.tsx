import { useState } from 'react'
import { BOSSES, ENEMIES, ELEMENT_INFO } from '../game/constants'
import { ACHIEVEMENTS, ASCENSION, GEN_COST, RELIC_COST, UPGRADES, buyUnlock, buyUpgrade, upgradeLv, type MetaState } from '../game/meta'
import { PETS } from '../game/pets'
import { relicOf } from '../game/relics'
import ElementDot from './ElementDot'
import Icon from './Icon'

/** Số Tinh Thạch (tiền giữ lại giữa các ván) */
export function Shards({ n, className = '' }: { n: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-num font-bold text-cyan ${className}`}>
      <Icon name="gem" size={14} /> {n}
    </span>
  )
}

/** Khung bảng chung (giống bảng Hướng dẫn): chạm nền để đóng */
function Modal({ title, icon, onClose, meta, children }: { title: string; icon: Parameters<typeof Icon>[0]['name']; onClose: () => void; meta?: MetaState; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3" onClick={onClose}>
      <div className="panel flex max-h-[88dvh] w-full max-w-md flex-col p-4 text-sm" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center gap-2">
          <Icon name={icon} size={20} className="text-foil-1" />
          <h2 className="foil-text font-display text-xl">{title}</h2>
          {meta && (
            <span className="tag ml-auto bg-night/80 px-2 py-0.5 text-xs">
              <Shards n={meta.shards} />
            </span>
          )}
          <button onClick={onClose} aria-label="Đóng" className={`btn-icon h-8 w-8 text-base font-bold ${meta ? '' : 'ml-auto'}`}>
            ✕
          </button>
        </div>
        <div className="min-h-0 overflow-y-auto pr-1">{children}</div>
      </div>
    </div>
  )
}

/** Một dòng mua bán: icon, tên, mô tả, nút giá */
function BuyRow({ icon, name, desc, cost, done, doneText = 'Đã có', canBuy, onBuy, el }: { icon: React.ReactNode; name: string; desc: string; cost?: number; done?: boolean; doneText?: string; canBuy: boolean; onBuy: () => void; el?: string }) {
  return (
    <div data-el={el ?? 'gold'} className="flex items-center gap-3 rounded-lg bg-black/25 p-2.5 ring-1 ring-white/10">
      <span className="flex aspect-[63/88] w-9 shrink-0 items-center justify-center rounded-[5px] text-night [background:linear-gradient(135deg,var(--f1),var(--f2)_55%,var(--f3))]">{icon}</span>
      <span className="flex min-w-0 flex-1 flex-col">
        <b className="font-display text-[13px] font-normal">{name}</b>
        <span className="text-[11px] leading-snug text-dim">{desc}</span>
      </span>
      {done ? (
        <span className="shrink-0 text-[11px] font-bold text-[#8bf7a6]">
          <Icon name="check" size={13} /> {doneText}
        </span>
      ) : (
        <button type="button" disabled={!canBuy} onClick={onBuy} className="btn-ghost shrink-0 px-2.5 py-1.5 text-xs disabled:cursor-not-allowed disabled:opacity-40">
          <Shards n={cost ?? 0} className="text-xs" />
        </button>
      )}
    </div>
  )
}

/** Trại huấn luyện: nâng cấp vĩnh viễn và mở khoá pet, vật phẩm */
export function CampPanel({ meta, onChange, onClose }: { meta: MetaState; onChange: (m: MetaState) => void; onClose: () => void }) {
  const [tab, setTab] = useState<'up' | 'unlock'>('up')
  return (
    <Modal title="Trại huấn luyện" icon="camp" meta={meta} onClose={onClose}>
      <div className="mb-3 flex gap-1.5">
        {(
          [
            ['up', 'Nâng cấp'],
            ['unlock', 'Mở khoá'],
          ] as const
        ).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`tag px-3 py-1 text-xs font-extrabold transition ${tab === k ? 'bg-gradient-to-r from-violet to-cyan text-night' : 'bg-night-3/80 text-dim hover:text-white'}`}>
            <span>{label}</span>
          </button>
        ))}
      </div>
      {tab === 'up' ? (
        <div className="flex flex-col gap-2">
          <p className="text-[11px] text-dim">Nâng cấp giữ mãi mãi, áp dụng cho mọi pet từ chuyến đi kế tiếp.</p>
          {UPGRADES.map((u) => {
            const lv = upgradeLv(meta, u.id)
            const max = lv >= u.costs.length
            return (
              <BuyRow
                key={u.id}
                icon={<Icon name={u.icon} size={18} />}
                name={`${u.name}${u.costs.length > 1 ? ` · Cấp ${lv}/${u.costs.length}` : ''}`}
                desc={max ? u.desc(lv) : `${lv > 0 ? `Hiện tại: ${u.desc(lv)}. ` : ''}Lên cấp: ${u.desc(lv + 1)}`}
                cost={u.costs[lv]}
                done={max}
                doneText="Tối đa"
                canBuy={!max && meta.shards >= u.costs[lv]}
                onBuy={() => onChange(buyUpgrade(meta, u.id))}
              />
            )
          })}
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <p className="text-[11px] text-dim">Mở khoá thế hệ pet mới, và vật phẩm cơ chế để chúng xuất hiện trong chuyến đi.</p>
          {Object.entries(GEN_COST).map(([g, cost]) => {
            const pets = PETS.filter((p) => p.gen === Number(g))
            return (
              <BuyRow
                key={g}
                el={pets[0]?.element}
                icon={<span className="font-display text-sm">{g}</span>}
                name={`Thế hệ ${g}`}
                desc={pets.map((p) => p.name).join(' · ')}
                cost={cost}
                done={meta.unlocks.includes(`gen${g}`)}
                canBuy={meta.shards >= cost}
                onBuy={() => onChange(buyUnlock(meta, `gen${g}`, cost))}
              />
            )
          })}
          {Object.entries(RELIC_COST).map(([id, cost]) => {
            const r = relicOf(id)!
            return (
              <BuyRow
                key={id}
                el="thuy"
                icon={<Icon name={r.icon} size={18} />}
                name={r.name}
                desc={r.desc}
                cost={cost}
                done={meta.unlocks.includes(`relic:${id}`)}
                canBuy={meta.shards >= cost}
                onBuy={() => onChange(buyUnlock(meta, `relic:${id}`, cost))}
              />
            )
          })}
        </div>
      )}
    </Modal>
  )
}

/** Ảnh nhỏ kẻ địch (ảnh tĩnh cá nhân, thiếu thì dùng emoji); chưa gặp thì là bóng đen */
function FoeThumb({ id, emoji, seen }: { id: string; emoji: string; seen: boolean }) {
  const [ok, setOk] = useState(true)
  const cls = seen ? '' : 'brightness-0 opacity-60'
  if (!ok) return <span className={`text-2xl ${cls}`}>{emoji}</span>
  return <img src={`${import.meta.env.BASE_URL}local-assets/${id}.png`} alt="" onError={() => setOk(false)} className={`h-full w-full object-contain ${cls}`} draggable={false} />
}

/** Sổ tay kẻ địch: kẻ địch đã gặp, đã hạ; chưa gặp thì chỉ hiện bóng */
export function DexPanel({ meta, onClose }: { meta: MetaState; onClose: () => void }) {
  const all = [...ENEMIES.map((e) => ({ ...e, boss: false })), ...BOSSES.map((e) => ({ ...e, boss: true }))]
  const seen = all.filter((e) => meta.dex[e.id]?.seen).length
  const [sel, setSel] = useState<string | null>(null)
  const cur = all.find((e) => e.id === sel)
  return (
    <Modal title="Sổ tay" icon="book" onClose={onClose}>
      <p className="mb-2 text-[11px] text-dim">
        Đã gặp <b className="text-white">{seen}/{all.length}</b> kẻ địch. Chạm một lá bài để xem chi tiết.
      </p>
      <div className="grid grid-cols-5 gap-1.5">
        {all.map((e) => {
          const d = meta.dex[e.id]
          return (
            <button
              key={e.id}
              type="button"
              data-el={e.boss ? 'boss' : e.element}
              onClick={() => setSel(e.id === sel ? null : e.id)}
              aria-label={d?.seen ? e.name : 'Chưa gặp'}
              className={`relative aspect-[63/88] rounded-md p-[2px] transition active:scale-95 [background:linear-gradient(135deg,var(--f1),var(--f3))] ${d?.seen ? '' : 'grayscale'} ${sel === e.id ? 'shadow-[0_0_0_2px_#fff,0_0_12px_var(--f2)]' : ''}`}
            >
              <span className="flex h-full w-full items-center justify-center overflow-hidden rounded-[4px] p-0.5 [background:radial-gradient(circle_at_50%_60%,var(--f2),var(--f3))]">
                <FoeThumb id={e.id} emoji={e.emoji} seen={!!d?.seen} />
              </span>
              {e.boss && <Icon name="crown" size={11} className="absolute left-0.5 top-0.5 text-foil-1" />}
              {d?.beaten ? <Icon name="check" size={11} className="absolute bottom-0.5 right-0.5 rounded-full bg-night/80 text-[#8bf7a6]" /> : null}
              {d?.caught ? <Icon name="ball" size={11} className="absolute left-0.5 top-0.5 rounded-full bg-night/80 text-foil-1" /> : null}
            </button>
          )
        })}
      </div>
      {cur && (
        <div className="mt-3 rounded-lg bg-black/30 p-3 ring-1 ring-white/10">
          {meta.dex[cur.id]?.seen ? (
            <>
              <div className="flex items-center gap-1.5 font-display text-base">
                {cur.boss ? <Icon name="crown" size={16} className="text-foil-1" /> : <ElementDot element={cur.element} size={16} />} {cur.name}
                {cur.boss ? <span className="tag ml-1 bg-[#3a0f52] px-1.5 text-[10px]"><span>Boss</span></span> : <span className="ml-1 text-[11px] font-normal text-dim">hệ {ELEMENT_INFO[cur.element].label}</span>}
              </div>
              <div className="mt-1 text-xs text-white/85">
                Chiêu: <b>{cur.skill}</b> · {cur.desc}
              </div>
              <div className="mt-1 font-num text-[11px] text-dim">
                Đã gặp {meta.dex[cur.id].seen} lần · Đã hạ {meta.dex[cur.id].beaten} lần{meta.dex[cur.id].caught ? ` · Thu phục ${meta.dex[cur.id].caught} lần` : ''}
              </div>
            </>
          ) : (
            <div className="text-xs text-dim">Chưa gặp. Hãy tiếp tục các chuyến đi để khám phá.</div>
          )}
        </div>
      )}
    </Modal>
  )
}

/** Thành tựu: đã đạt sáng lên, kèm thưởng Tinh Thạch */
export function AchievementPanel({ meta, onClose }: { meta: MetaState; onClose: () => void }) {
  const got = ACHIEVEMENTS.filter((a) => meta.achievements.includes(a.id)).length
  return (
    <Modal title="Thành tựu" icon="trophy" onClose={onClose}>
      <p className="mb-2 text-[11px] text-dim">
        Đã đạt <b className="text-white">{got}/{ACHIEVEMENTS.length}</b> · {meta.stats.runs} chuyến đi · {meta.stats.wins} chiến thắng · {meta.stats.kills} kẻ địch đã hạ
      </p>
      <div className="flex flex-col gap-1.5">
        {ACHIEVEMENTS.map((a) => {
          const done = meta.achievements.includes(a.id)
          return (
            <div key={a.id} className={`flex items-center gap-3 rounded-lg p-2 ring-1 ${done ? 'bg-foil-2/10 ring-foil-2/50' : 'bg-black/25 ring-white/10'}`}>
              <span className={`flex aspect-[63/88] w-8 shrink-0 items-center justify-center rounded-[5px] ${done ? 'bg-gradient-to-br from-foil-1 via-foil-2 to-foil-3 text-[#2a1a00]' : 'bg-night-3 text-dim'}`}>
                <Icon name={a.icon} size={16} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <b className={`font-display text-[13px] font-normal ${done ? 'text-foil-1' : ''}`}>{a.name}</b>
                <span className="text-[11px] text-dim">{a.desc}</span>
              </span>
              <span className={`shrink-0 text-[11px] ${done ? 'text-[#8bf7a6]' : ''}`}>{done ? <Icon name="check" size={14} /> : <Shards n={a.reward} className="text-[11px]" />}</span>
            </div>
          )
        })}
      </div>
    </Modal>
  )
}

/** Chọn bậc khó (chỉ tới bậc đã mở); hiện các hiệu ứng cộng dồn */
export function AscensionPicker({ meta, value, onChange }: { meta: MetaState; value: number; onChange: (v: number) => void }) {
  const [open, setOpen] = useState(false)
  if (meta.ascension <= 0) return null
  const active = ASCENSION.filter((a) => a.level <= value)
  return (
    <div className="flex shrink-0 flex-col items-center gap-1">
      <div className="flex items-center gap-2">
        <button type="button" aria-label="Giảm bậc khó" disabled={value <= 0} onClick={() => onChange(value - 1)} className="btn-icon h-8 w-8 disabled:opacity-35">
          <Icon name="up" size={15} className="rotate-180" />
        </button>
        <button type="button" onClick={() => setOpen(!open)} className="tag bg-night/80 px-3 py-1 text-sm">
          <span>
            <Icon name="peak" size={15} className={value > 0 ? 'text-[#ff8a8a]' : 'text-dim'} /> Bậc khó <b className="font-num">{value}</b>
            <span className="text-dim">/{meta.ascension}</span>
            {value > 0 && <span className="ml-1 text-[11px] text-cyan">+{value * 20}% Tinh Thạch</span>}
          </span>
        </button>
        <button type="button" aria-label="Tăng bậc khó" disabled={value >= meta.ascension} onClick={() => onChange(value + 1)} className="btn-icon h-8 w-8 disabled:opacity-35">
          <Icon name="up" size={15} />
        </button>
      </div>
      {open && (
        <div className="panel px-3 py-2 text-left text-[11px]">
          {active.length ? active.map((a) => <div key={a.level}>• {a.text}</div>) : <div className="text-dim">Độ khó thường. Thắng ở bậc cao nhất để mở bậc kế tiếp.</div>}
        </div>
      )}
    </div>
  )
}
