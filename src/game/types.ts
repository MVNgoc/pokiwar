export type Element = 'kim' | 'moc' | 'thuy' | 'hoa' | 'tho'

/** bomb: nổ 3x3 (match 4 / chữ L, T) · lightning: quét cả hàng và cột (match 5+) */
export type Special = 'bomb' | 'lightning'

/** Chướng ngại trên bàn cờ: đá (khối nặng, không đổi chỗ, vỡ khi có match liền kề) · băng (ngọc bị đóng băng, không đổi chỗ, tan khi match cùng nó) */
export type ObstacleKind = 'rock' | 'ice'
export interface Hazard {
  kind: ObstacleKind
  count: number
}

export interface Tile {
  id: number
  type: Element
  special?: Special
  /** khối đá (không phải ngọc): không match, không đổi chỗ được, vẫn rơi theo trọng lực */
  block?: 'rock'
  /** độ bền còn lại của khối đá */
  hp?: number
  /** đang bị đóng băng: không đổi chỗ được, match với nó sẽ làm tan băng thay vì xoá ngọc */
  ice?: boolean
  /** Ngọc mới sinh: hàng (âm = phía trên bàn cờ) nơi nó bắt đầu rơi xuống. Chỉ phục vụ hoạt ảnh. */
  spawnRow?: number
}

/** null = ô trống (đang bị xoá, chờ rơi ngọc xuống) */
export type Board = (Tile | null)[][]

export interface Position {
  r: number
  c: number
}

export type GemCounts = Record<Element, number>

export type Side = 'player' | 'enemy'

/** Hai bên dùng chung một cơ chế: xếp ngọc → sát thương / hồi máu / Nộ / giáp. */
export interface Combatant {
  name: string
  emoji: string
  element: Element
  hp: number
  maxHp: number
  rage: number
  maxRage: number
  shield: number
  /** hệ số nạp Nộ (mặc định 1; riêng từng pokemon) */
  rageMul?: number
  /** hệ số sức mạnh nhân vào sát thương (pet = 1, kẻ địch tăng theo màn) */
  power: number
}

export type PlayerState = Combatant

/** Hiệu ứng xấu kẻ địch gây lên pet: độc (mất máu mỗi lượt), phong ấn (không dùng được kỹ năng), suy yếu (ngọc yếu đi) */
export type Ailment = 'poison' | 'seal' | 'weaken'
export type Ailments = Record<Ailment, number>

/** Đặc tính bị động của kẻ địch: giáp tự dựng, tự hồi máu, cuồng nộ khi còn nửa máu */
export type EnemyTrait = 'armor' | 'regen' | 'frenzy'

export interface EnemySkill {
  name: string
  damage: number
  /** hiệu ứng xấu kèm theo khi trúng đòn */
  effect?: Ailment
  /** làm hỏng bàn cờ khi tung chiêu: thả đá hoặc đóng băng ngọc */
  hazard?: Hazard
}

export interface EnemyState extends Combatant {
  id: string
  boss: boolean
  skill: EnemySkill
  /** bị choáng: mất lượt kế tiếp */
  stunned: boolean
  /** xác suất đi nước ngẫu nhiên thay vì nước tốt nhất (AI càng về sau càng ít sai) */
  mistake: number
  traits: EnemyTrait[]
  /** tinh anh: mạnh hơn, thưởng nhiều hơn */
  elite: boolean
  /** số lượt kẻ địch phải tụ lực sau khi đầy Nộ rồi mới tung chiêu (0 = tung ngay) */
  windupNeed: number
  /** số lượt đã tụ lực; > 0 nghĩa là đang báo trước đòn */
  winding: number
  /** sát thương pet gây ra trong lúc kẻ địch tụ lực (đủ ngưỡng thì ngắt chiêu) */
  windupDmg: number
  /** đã cuồng nộ (chỉ một lần) */
  enraged: boolean
  /** số lượt (của chính nó) kẻ địch không nạp được Nộ: Mega hệ Mộc khoá Nộ */
  rageLock: number
  /** dạng tiến hóa hiện tại (0, 1, 2) và XP tích lũy trong trận (từ ngọc xếp được và theo thời gian) */
  form: number
  xp: number
  /** id các dạng kế tiếp (đổi hình, tên, chiêu); thiếu thì chỉ mạnh lên chứ không đổi hình */
  evoIds: string[]
}

/** Loại điểm dừng trên chuyến đi: trận thường, tinh anh, nghỉ, boss, cửa hàng, sự kiện, rương báu */
export type NodeKind = 'normal' | 'elite' | 'rest' | 'boss' | 'shop' | 'event' | 'treasure'

/** Luật riêng của một màn: giới hạn lượt (quá hạn kẻ địch cuồng nộ), ngọc một hệ mạnh lên, đồng hồ lượt ngắn */
export type RuleType = 'limit' | 'surge' | 'swift' | 'rubble' | 'frost'
export interface StageRule {
  type: RuleType
  /** surge: hệ được tăng sức mạnh */
  element?: Element
  /** limit: số lượt của pet trước khi kẻ địch cuồng nộ */
  turns?: number
}

/** Một điểm dừng trong chuyến đi (tạo sẵn lúc bắt đầu ván) */
export interface StageDef {
  kind: NodeKind
  /** id kẻ địch (trận thường, tinh anh, boss) */
  enemy?: string
  /** độ khó 1..5, tăng dần theo tiến độ chuyến đi */
  level: number
  rule?: StageRule
}

/** Một ô trên bản đồ: điểm dừng kèm các lối đi sang tầng kế tiếp (chỉ số ô ở tầng sau) */
export interface MapNode extends StageDef {
  next: number[]
}

/** Bản đồ chuyến đi: các tầng từ trên xuống, tầng cuối là Boss */
export type RunMap = MapNode[][]

/** Một món trong cửa hàng: id vật phẩm, hoặc 'heal' (hồi máu) / 'xp' (kinh nghiệm) */
export interface ShopItem {
  id: string
  price: number
  sold?: boolean
}

export type ModeKind = 'classic' | 'daily' | 'bossrush'

export interface RunMode {
  kind: ModeKind
  /** thử thách ngày: khoá ngày (YYYY-MM-DD) và luật đặc biệt của ngày */
  day?: string
  modifier?: string
}

export interface RunTally {
  /** id kẻ địch đã hạ (theo điểm dừng) */
  kills: string[]
  elites: number
  maxCombo: number
  megas: number
  rests: number
  /** tổng xu kiếm được */
  coins: number
  /** id loài kẻ địch đã thu phục */
  caught: string[]
}

/** Pet trong đội đang ngồi dự bị (pet ra trận nằm ở các trường pet/form/xp/player của BattleState) */
export interface TeamMember {
  pet: Pet
  form: number
  xp: number
  hp: number
  maxHp: number
  /** máu tối đa cộng thêm (nâng cấp, Sinh Mệnh) */
  bonusHp: number
  rage: number
}

export type Status = 'playing' | 'stageClear' | 'reward' | 'rest' | 'map' | 'shop' | 'event' | 'treasure' | 'won' | 'lost'

export interface BattleState {
  pet: Pet
  /** dạng tiến hóa hiện tại: 0, 1, 2 */
  form: number
  /** kinh nghiệm tích lũy trong ván */
  xp: number
  /** bản đồ chuyến đi; `path` là chỉ số ô đã chọn ở mỗi tầng */
  map: RunMap
  path: number[]
  /** các điểm dừng đã đi qua (phần tử cuối là điểm đang đứng); `stage` = run.length = tầng hiện tại (từ 1) */
  run: StageDef[]
  stage: number
  /** xu: nhận sau mỗi trận thắng, tiêu ở cửa hàng và sự kiện */
  coins: number
  /** hàng của cửa hàng đang ghé */
  shop: ShopItem[]
  /** bậc khó (0 = thường) và các vật phẩm chưa mở khoá (không xuất hiện trong chuyến đi) */
  asc: number
  locked: string[]
  /** chế độ chơi của chuyến đi này */
  mode: RunMode
  /** seed: có thì phần thưởng, cửa hàng, sự kiện… cố định theo lựa chọn (thử thách ngày) */
  seed?: number
  /** thống kê chuyến đi (sổ tay, thành tựu, Tinh Thạch) */
  tally: RunTally
  /** sự kiện đang gặp và kết quả sau khi chọn */
  event?: { id: string; result?: string }
  status: Status
  score: number
  /** vật phẩm đã nhận (id, có thể lặp lại để cộng dồn) */
  relics: string[]
  /** lựa chọn thưởng đang chờ (id vật phẩm, hoặc 'heal') và số lần còn được chọn */
  offer: string[]
  picks: number
  /** máu tối đa cộng thêm từ vật phẩm (giữ nguyên khi tiến hóa) */
  bonusHp: number
  ailments: Ailments
  /** Mega: số lượt của pet còn lại (0 = không ở dạng Mega) và đã dùng Mega ở trận này chưa */
  mega: number
  megaUsed: boolean
  /** số lượt pet đã đi ở màn này (cho luật giới hạn lượt) */
  stageTurns: number
  /** bên đang có lượt */
  turn: Side
  /** thời gian còn lại của lượt (ms) */
  turnLeft: number
  /** đếm số lượt đã qua (dùng làm khóa hoạt ảnh) */
  turnNo: number
  player: PlayerState
  enemy: EnemyState
  /** các pet dự bị trong đội (tối đa TEAM_MAX - 1); pet gục có hp = 0 */
  team: TeamMember[]
  /** số Bóng thu phục còn lại */
  balls: number
}

export interface FloatEvent {
  side: 'player' | 'enemy'
  text: string
  kind: 'damage' | 'heal' | 'shield' | 'rage' | 'skill' | 'combo' | 'xp' | 'coin'
}

/** Một dạng tiến hóa: tên, tên file hình, chỉ số và chiêu riêng */
export interface PetForm {
  /** tên file hình (public/local-assets/<id>.png / .gif) */
  id: string
  name: string
  maxHp: number
  power: number
  rageMul: number
  skill: Skill
}

export interface Skill {
  name: string
  emoji: string
  desc: string
  damage?: number
  /** số đòn đánh (mặc định 1) */
  hits?: number
  /** hồi máu theo % HP tối đa */
  healPct?: number
  shield?: number
  /** làm kẻ địch choáng: mất lượt kế tiếp */
  stun?: boolean
  /** sát thương xuyên giáp (bỏ qua giáp của kẻ địch) */
  pierce?: boolean
  /** hút máu: hồi lại theo tỉ lệ sát thương gây ra (1 = bằng đúng lượng máu kẻ địch mất) */
  drain?: number
  /** giải mọi hiệu ứng xấu (độc, phong ấn, suy yếu) */
  cleanse?: boolean
}

export interface Pet {
  id: string
  name: string
  emoji: string
  /** hệ sở trường: ngọc cùng hệ hiệu quả x1.5 */
  element: Element
  /** thế hệ (chỉ để nhóm khi chọn pet) */
  gen: number
  /** 3 dạng tiến hóa; forms[0] là dạng khởi đầu (trùng chỉ số ở trên) */
  forms: PetForm[]
  /** sức mạnh ngọc (nhân sát thương, hồi máu, giáp từ ngọc) */
  power: number
  /** tốc độ nạp Nộ */
  rageMul: number
  maxHp: number
  desc: string
  skill: Skill
}
