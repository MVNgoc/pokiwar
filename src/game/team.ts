/**
 * Đội hình (tối đa 3 pet, đổi qua lại trong trận), pet thu phục từ kẻ địch và kỹ năng thứ hai khi tiến hoá.
 * Hàm thuần, không phụ thuộc combat.ts (combat.ts dùng lại các hàm ở đây).
 */
import { BALANCE, enemyDef } from './constants'
import type { BattleState, Element, Pet, PetForm, Skill, TeamMember } from './types'

/** Chiêu chính của pet thu phục, theo hệ (`mul` = hệ số chiêu của loài, tăng theo dạng). */
const CAPTURE_KIT: Record<Element, (mul: number) => Omit<Skill, 'name' | 'emoji' | 'desc'>> = {
  kim: (m) => ({ damage: Math.round(38 * m), hits: 2, pierce: true }),
  moc: (m) => ({ damage: Math.round(28 * m), stun: true }),
  thuy: (m) => ({ damage: Math.round(50 * m), healPct: 0.3 }),
  hoa: (m) => ({ damage: Math.round(82 * m) }),
  tho: (m) => ({ damage: Math.round(40 * m), shield: Math.round(22 * m) }),
}
const EMOJI: Record<Element, string> = { kim: '⚙️', moc: '🌿', thuy: '💧', hoa: '🔥', tho: '🪨' }
const ELEMENT_DESC: Record<Element, string> = {
  kim: 'Thu phục được: hệ kim, đòn xuyên giáp.',
  moc: 'Thu phục được: hệ mộc, khống chế kẻ địch.',
  thuy: 'Thu phục được: hệ thủy, trụ vững nhờ hồi máu.',
  hoa: 'Thu phục được: hệ hỏa, đòn chiêu rất mạnh.',
  tho: 'Thu phục được: hệ thổ, vừa đánh vừa dựng giáp.',
}

/** Mô tả ngắn của một chiêu từ các con số (dùng cho chiêu tự sinh). */
export function describeSkill(k: Omit<Skill, 'name' | 'emoji' | 'desc'>): string {
  const parts: string[] = []
  if (k.damage) parts.push(`Gây ${k.damage} sát thương${(k.hits ?? 1) > 1 ? ` x${k.hits}` : ''}${k.pierce ? ' xuyên giáp' : ''}`)
  if (k.drain) parts.push('hút lại máu bằng sát thương gây ra')
  if (k.stun) parts.push('kẻ địch mất 1 lượt')
  if (k.healPct) parts.push(`hồi ${Math.round(k.healPct * 100)}% HP`)
  if (k.cleanse) parts.push('giải mọi hiệu ứng xấu')
  if (k.shield) parts.push(`+${k.shield} giáp`)
  return parts.join(', ')
}

/** Pet từ một loài kẻ địch: các dạng là chuỗi tiến hoá của loài (cùng hình), chiêu theo hệ. */
export function petFromEnemy(rootId: string): Pet {
  const root = enemyDef(rootId)
  const chain = [root, ...(root.evo ?? []).map(enemyDef)]
  const forms: PetForm[] = chain.map((d, i) => {
    const kit = CAPTURE_KIT[d.element](d.skillMul * (1 + 0.3 * i))
    return {
      id: d.id,
      name: d.name,
      maxHp: Math.round(135 * d.hp * (1 + 0.2 * i)),
      power: +(0.95 * d.power * (1 + 0.1 * i)).toFixed(3),
      rageMul: +(1 + 0.05 * i).toFixed(3),
      skill: { name: d.skill, emoji: EMOJI[d.element], desc: describeSkill(kit), ...kit },
    }
  })
  const f = forms[0]
  return { id: root.id, name: root.name, emoji: root.emoji, element: root.element, gen: 0, forms, power: f.power, rageMul: f.rageMul, maxHp: f.maxHp, desc: ELEMENT_DESC[root.element], skill: f.skill }
}

/** Kỹ năng thứ hai theo hệ, mở khi tiến hoá lên dạng 2 (dạng 3 mạnh hơn). */
const SECOND: Record<Element, { name: string; emoji: string; base: Omit<Skill, 'name' | 'emoji' | 'desc'> }> = {
  hoa: { name: 'Tàn Lửa Nhanh', emoji: '🔥', base: { damage: 30 } },
  thuy: { name: 'Thủy Liệu', emoji: '💧', base: { healPct: 0.18, cleanse: true } },
  moc: { name: 'Hút Sinh Lực', emoji: '🌿', base: { damage: 22, drain: 1 } },
  kim: { name: 'Xuyên Giáp', emoji: '⚙️', base: { damage: 26, pierce: true } },
  tho: { name: 'Tường Đá', emoji: '🪨', base: { damage: 10, shield: 18 } },
}

export function secondSkill(pet: Pet, form: number): Skill | null {
  if (form < 1) return null
  const k = SECOND[pet.element]
  const m = form >= 2 ? BALANCE.skill2Final : 1
  const base = { ...k.base }
  if (base.damage) base.damage = Math.round(base.damage * m)
  if (base.shield) base.shield = Math.round(base.shield * m)
  if (base.healPct) base.healPct = +(base.healPct * m).toFixed(3)
  return { name: k.name, emoji: k.emoji, desc: describeSkill(base), ...base }
}

/** Ảnh chụp pet đang ra trận để đưa xuống dự bị. */
export const benchOf = (s: BattleState): TeamMember => ({ pet: s.pet, form: s.form, xp: s.xp, hp: s.player.hp, maxHp: s.player.maxHp, bonusHp: s.bonusHp, rage: s.player.rage })

/**
 * Đưa pet dự bị thứ `i` ra trận, pet đang ra trận xuống dự bị (giữ chỗ của nó).
 * Ra trận mới: không có giáp, hết hiệu ứng xấu, kết thúc Mega (lượt Mega của trận vẫn tính là đã dùng).
 */
export function swapIn(s: BattleState, i: number): BattleState {
  const m = s.team[i]
  const f = m.pet.forms[m.form]
  const team = s.team.map((x, j) => (j === i ? benchOf(s) : x))
  return {
    ...s,
    team,
    pet: m.pet,
    form: m.form,
    xp: m.xp,
    bonusHp: m.bonusHp,
    mega: 0,
    ailments: { poison: 0, seal: 0, weaken: 0 },
    player: { ...s.player, name: f.name, emoji: m.pet.emoji, element: m.pet.element, hp: m.hp, maxHp: m.maxHp, rage: m.rage, shield: 0, power: f.power, rageMul: f.rageMul },
  }
}

/** Pet dự bị nhận XP (Trí Giả cộng thêm); đủ mốc thì tiến hoá như pet ra trận. */
export function benchGainXp(m: TeamMember, amount: number, sage: number): TeamMember {
  if (amount <= 0 || m.hp <= 0) return m
  let r: TeamMember = { ...m, xp: m.xp + amount * (1 + 0.3 * sage) }
  while (r.form < r.pet.forms.length - 1 && r.xp >= BALANCE.evolveXp[r.form]) {
    const f = r.pet.forms[r.form + 1]
    const maxHp = f.maxHp + r.bonusHp
    r = { ...r, form: r.form + 1, maxHp, hp: Math.min(maxHp, r.hp + (maxHp - r.maxHp) + Math.round(f.maxHp * BALANCE.evolveHeal)) }
  }
  return r
}

/** Hồi máu cho pet dự bị theo % máu tối đa (hồi cả pet đã gục). */
export const benchHeal = (m: TeamMember, pct: number): TeamMember => ({ ...m, hp: Math.min(m.maxHp, m.hp + Math.round(m.maxHp * pct)) })

/** Thành viên mới từ kẻ địch vừa thu phục: đúng dạng tiến hoá đang có (nếu loài có hình), 50% máu. */
export function memberFromEnemy(rootId: string, enemyForm: number, bonusPct: number): TeamMember {
  const pet = petFromEnemy(rootId)
  const form = Math.min(enemyForm, pet.forms.length - 1)
  const f = pet.forms[form]
  const bonusHp = Math.round(f.maxHp * bonusPct)
  const maxHp = f.maxHp + bonusHp
  return { pet, form, xp: form > 0 ? BALANCE.evolveXp[form - 1] : 0, hp: Math.round(maxHp * BALANCE.capturedHp), maxHp, bonusHp, rage: 0 }
}

/** Số pet trong đội (tính cả pet ra trận) */
export const teamSize = (s: BattleState) => 1 + s.team.length
