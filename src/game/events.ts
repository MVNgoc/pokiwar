import type { IconName } from '../components/Icon'

/** Kết quả của một lựa chọn: hồi/mất máu (theo % máu tối đa), XP, xu, vật phẩm ngẫu nhiên, hoặc vào trận tinh anh. */
export interface Outcome {
  text: string
  heal?: number
  xp?: number
  coins?: number
  relic?: boolean
  fight?: boolean
}

export interface EventChoice {
  label: string
  /** mô tả ngắn hiển thị trên lá bài lựa chọn */
  desc: string
  /** xu phải trả trước (không đủ thì không chọn được) */
  cost?: number
  /** có rủi ro (kết quả ngẫu nhiên hoặc mất máu) */
  risky?: boolean
  /** các kết quả có thể xảy ra kèm trọng số */
  outcomes: { weight: number; outcome: Outcome }[]
}

export interface GameEvent {
  id: string
  title: string
  icon: IconName
  text: string
  choices: EventChoice[]
}

const sure = (outcome: Outcome) => [{ weight: 1, outcome }]
const LEAVE: EventChoice = { label: 'Đi tiếp', desc: 'Không có gì xảy ra', outcomes: sure({ text: 'Bạn lặng lẽ rời đi.' }) }

export const EVENTS: GameEvent[] = [
  {
    id: 'spring',
    title: 'Suối Linh',
    icon: 'drop',
    text: 'Giữa rừng có một dòng suối phát sáng, hơi nước thơm mát lan khắp lối đi.',
    choices: [
      { label: 'Uống nước', desc: 'Hồi 40% máu', outcomes: sure({ text: 'Nước mát lành, bạn thấy khỏe hẳn ra.', heal: 0.4 }) },
      { label: 'Ngâm mình tu luyện', desc: 'Nhận 60 XP', outcomes: sure({ text: 'Linh khí thấm vào người, bạn mạnh thêm một chút.', xp: 60 }) },
    ],
  },
  {
    id: 'cursed',
    title: 'Rương Bị Nguyền',
    icon: 'chest',
    text: 'Một chiếc rương cổ quấn đầy xích đen. Bên trong có gì đó đang phát sáng.',
    choices: [
      { label: 'Phá xích mở rương', desc: 'Mất 20% máu, nhận 1 vật phẩm', risky: true, outcomes: sure({ text: 'Khí đen quật trúng bạn, nhưng báu vật đã nằm trong tay!', heal: -0.2, relic: true }) },
      LEAVE,
    ],
  },
  {
    id: 'gamble',
    title: 'Canh Bạc Lật Thẻ',
    icon: 'coin',
    text: 'Một tay buôn úp ba lá bài lên bàn: "Đoán trúng lá vàng, tiền cược nhân hai rưỡi!"',
    choices: [
      {
        label: 'Đặt 30 xu',
        desc: '50%: nhận 75 xu',
        cost: 30,
        risky: true,
        outcomes: [
          { weight: 1, outcome: { text: 'Lá vàng! Bạn nhận 75 xu.', coins: 75 } },
          { weight: 1, outcome: { text: 'Lá trắng. Tay buôn cười khẩy cất tiền đi.' } },
        ],
      },
      LEAVE,
    ],
  },
  {
    id: 'duel',
    title: 'Võ Sĩ Thách Đấu',
    icon: 'sword',
    text: 'Một võ sĩ chặn đường: "Đánh bại ta, ta sẽ tặng ngươi báu vật!"',
    choices: [
      { label: 'Nhận lời', desc: 'Đấu trận Tinh anh: nhiều xu, chọn 2 phần thưởng', risky: true, outcomes: sure({ text: 'Trận đấu bắt đầu!', fight: true }) },
      { label: 'Từ chối', desc: 'Đi đường vòng', outcomes: sure({ text: 'Võ sĩ hừ một tiếng rồi bỏ đi.' }) },
    ],
  },
  {
    id: 'shrine',
    title: 'Đền Cổ',
    icon: 'star',
    text: 'Một ngôi đền phủ rêu, tượng thần như đang dõi theo từng bước chân.',
    choices: [
      {
        label: 'Cầu nguyện',
        desc: '60%: nhận vật phẩm · 40%: mất 25% máu',
        risky: true,
        outcomes: [
          { weight: 3, outcome: { text: 'Thần linh mỉm cười, ban cho bạn một báu vật.', relic: true } },
          { weight: 2, outcome: { text: 'Đền nổi giận! Một tia sét giáng xuống người bạn.', heal: -0.25 } },
        ],
      },
      { label: 'Dâng 40 xu', desc: 'Hồi 30% máu, nhận 40 XP', cost: 40, outcomes: sure({ text: 'Làn ánh sáng ấm áp bao lấy bạn.', heal: 0.3, xp: 40 }) },
    ],
  },
  {
    id: 'traveler',
    title: 'Lữ Khách Bị Thương',
    icon: 'heart',
    text: 'Một lữ khách ngồi bên vệ đường, vết thương rỉ máu, xin bạn giúp đỡ.',
    choices: [
      { label: 'Truyền sinh lực', desc: 'Mất 15% máu, nhận 55 xu và 30 XP', outcomes: sure({ text: 'Lữ khách khỏe lại, cảm ơn rối rít và tặng bạn túi tiền.', heal: -0.15, coins: 55, xp: 30 }) },
      LEAVE,
    ],
  },
  {
    id: 'dojo',
    title: 'Võ Đường',
    icon: 'book',
    text: 'Một võ đường nhỏ mở cửa. Sư phụ đang tìm học trò.',
    choices: [
      { label: 'Đóng học phí 35 xu', desc: 'Nhận 90 XP', cost: 35, outcomes: sure({ text: 'Sư phụ truyền cho bạn vài chiêu hay.', xp: 90 }) },
      { label: 'Luyện tập khắc nghiệt', desc: 'Mất 20% máu, nhận 60 XP', risky: true, outcomes: sure({ text: 'Mệt rã rời, nhưng bạn tiến bộ rõ rệt.', heal: -0.2, xp: 60 }) },
    ],
  },
]

export const eventOf = (id: string) => EVENTS.find((e) => e.id === id)
