import Icon from './Icon'

interface BarProps {
  value: number
  max: number
  color: string
  label: string
  extra?: React.ReactNode
}

export function Bar({ value, max, color, label, extra }: BarProps) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <div className="w-full">
      <div className="bar-skew relative h-3.5 lg:h-4">
        {/* vệt trắng tụt chậm phía sau: cho thấy lượng máu vừa mất */}
        <div className="absolute inset-y-0 left-0 bg-white/80 [transition:width_600ms_ease-out_350ms]" style={{ width: `${pct}%` }} />
        <div className={`relative h-full ${color} [transition:width_220ms_ease-out]`} style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-0.5 flex items-center justify-between font-num text-[11px] font-bold leading-none lg:text-xs">
        <span className="text-dim">{label}</span>
        <span>
          {Math.ceil(value)}
          <span className="text-dim">/{max}</span>
          {extra}
        </span>
      </div>
    </div>
  )
}

interface FighterBarsProps {
  hp: number
  maxHp: number
  rage: number
  maxRage: number
  shield: number
  /** đồng hồ lượt: chỉ hiện cho bên đang có lượt */
  turn?: { pct: number; secs: number } | null
  /** kinh nghiệm (chỉ pet của người chơi): giá trị hiện tại, mốc tiến hóa kế tiếp (null = dạng cuối) */
  xp?: { value: number; next: number | null; prev: number; label?: string; tone?: string } | null
}

export default function StatusBars({ hp, maxHp, rage, maxRage, shield, turn, xp }: FighterBarsProps) {
  const full = rage >= maxRage
  return (
    <div className="flex w-full flex-col gap-1">
      <Bar value={hp} max={maxHp} color={`bar-hp ${hp / maxHp < 0.3 ? 'low' : ''}`} label="HP" extra={shield ? <span className="ml-1.5 inline-flex items-center gap-0.5 text-cyan"><Icon name="shield" size={10} />{shield}</span> : null} />
      <div className="flex items-center gap-1.5">
        <span className={`w-6 font-num text-[10px] font-bold leading-none ${full ? 'text-[#ff9a3c]' : 'text-dim'}`}>NỘ</span>
        <div className="bar-skew h-1.5 flex-1">
          <div className={`bar-rage h-full ${full ? 'full' : ''} [transition:width_220ms_ease-out]`} style={{ width: `${Math.min(100, (rage / maxRage) * 100)}%` }} />
        </div>
      </div>
      {xp && (
        <div className="flex items-center gap-1.5">
          <span className="w-6 font-num text-[10px] font-bold leading-none text-dim">{xp.label === 'Tiến hóa' ? 'TH' : 'XP'}</span>
          <div className="bar-skew h-1 flex-1" title={xp.next === null ? `${xp.label ?? 'XP'} MAX` : `${xp.label ?? 'XP'} ${Math.floor(xp.value - xp.prev)}/${xp.next - xp.prev}`}>
            <div className={`h-full bg-gradient-to-r ${xp.tone ?? 'from-violet to-cyan'} [transition:width_300ms_ease-out]`} style={{ width: `${xp.next === null ? 100 : Math.min(100, ((xp.value - xp.prev) / (xp.next - xp.prev)) * 100)}%` }} />
          </div>
        </div>
      )}
      <div className={`bar-skew h-1 transition-opacity ${turn ? 'opacity-100' : 'opacity-0'}`}>
        <div
          className={`h-full ${turn && turn.secs <= 3 ? 'animate-pulse bg-red-500' : 'bg-cyan'} [transition:width_100ms_linear]`}
          style={{ width: `${turn?.pct ?? 0}%` }}
        />
      </div>
    </div>
  )
}
