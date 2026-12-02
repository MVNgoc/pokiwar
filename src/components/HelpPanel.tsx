import Icon, { type IconName } from './Icon'
import ElementDot from './ElementDot'
import { BALANCE, ELEMENTS, ELEMENT_INFO } from '../game/constants'

/** Nút "?" nhỏ gọn; bấm mở bảng hướng dẫn. */
export function HelpButton({ onClick, className = '' }: { onClick: () => void; className?: string }) {
  return (
    <button
      onClick={onClick}
      aria-label="Hướng dẫn"
      className={`btn-icon h-9 w-9 font-display text-sm ${className}`}
    >
      ?
    </button>
  )
}

const I = ({ n }: { n: IconName }) => <Icon name={n} size={13} className="mx-0.5 text-foil-1" />

/** Bảng hướng dẫn và lưu ý: gom ở một chỗ để màn chơi gọn. */
export default function HelpPanel({ onClose, inBattle = false }: { onClose: () => void; inBattle?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3" onClick={onClose}>
      <div className="panel max-h-[88dvh] w-full max-w-sm overflow-y-auto p-4 text-sm" onClick={(e) => e.stopPropagation()}>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="foil-text font-display text-xl">Hướng dẫn</h2>
          <button onClick={onClose} aria-label="Đóng" className="btn-icon h-8 w-8 text-base font-bold">
            ✕
          </button>
        </div>

        <Section title="Cách chơi">
          <li>Đổi chỗ 2 ngọc liền kề để xếp hàng 3 ngọc cùng hệ trở lên.</li>
          <li>
            Mỗi lượt đi 1 nước, có {BALANCE.turnMs / 1000} giây; hết giờ là mất lượt. Còn ít thời gian sẽ có 2 ngọc chớp để gợi ý.
          </li>
          <li>Kẻ địch cũng xếp ngọc ở lượt của nó để tấn công.</li>
          {inBattle && <li>Mở bảng này sẽ tạm dừng đồng hồ lượt của bạn.</li>}
        </Section>

        <Section title="Chuyến đi">
          <li>Mỗi ván là một bản đồ 9-11 tầng, mỗi ván một khác. Sau mỗi điểm dừng bạn chọn lối đi tiếp; Boss chờ ở tầng cuối. Chạm hàng lá bài nhỏ phía trên (hoặc nút Bản đồ) để xem toàn cảnh.</li>
          <li><I n="sword" /> trận thường · <I n="skull" /> Tinh anh (mạnh hơn, được chọn 2 phần thưởng) · <I n="question" /> sự kiện (lựa chọn có lợi hoặc rủi ro) · <I n="bag" /> cửa hàng · <I n="chest" /> rương báu · <I n="camp" /> điểm nghỉ · <I n="crown" /> Boss.</li>
          <li>Kết thúc chuyến đi (thắng hay thua) nhận <I n="gem" /> Tinh Thạch, giữ lại giữa các ván. Dùng ở <b>Trại</b> (màn chọn pet) để nâng cấp vĩnh viễn, mở khoá pet thế hệ 3-5 và vật phẩm cơ chế. Thắng ở bậc khó cao nhất để mở <I n="peak" /> bậc khó kế tiếp (tối đa 5): kẻ địch mạnh hơn, Tinh Thạch nhiều hơn.</li>
          <li>Chế độ chơi: <I n="map" /> <b>Cổ điển</b> · <I n="timer" /> <b>Thử thách ngày</b> (cả ngày cùng pet, bản đồ và luật đặc biệt; không dùng nâng cấp, chỉ lần đầu trong ngày nhận Tinh Thạch, thắng nhiều ngày liền để giữ chuỗi) · <I n="crown" /> <b>Boss Rush</b> (4 Boss liên tiếp, pet bắt đầu ở dạng cuối, nghỉ hoặc mua sắm giữa các trận).</li>
          <li>Thắng trận nhận <I n="coin" /> xu (Tinh anh nhiều hơn). Tiêu xu ở cửa hàng hoặc trong sự kiện.</li>
          <li>Thắng trận được chọn 1 trong 3 vật phẩm (hoặc nghỉ ngơi). Vật phẩm cộng dồn, mỗi loại tối đa 3 lần. Vật phẩm <b>cơ chế</b> đổi cách chơi: Lõi Sấm (xếp 4 ra Sét), Cuồng Phong (combo x3+ hồi Nộ), Thùng Thuốc Nổ (Bom đặt sẵn), Giáp Gai, Túi Vàng.</li>
          <li>Một số trận có luật riêng: <I n="timer" /> giới hạn lượt (quá hạn kẻ địch cuồng nộ), <I n="swirl" /> một hệ ngọc mạnh lên, <I n="bolt" /> đồng hồ lượt rút ngắn.</li>
        </Section>

        <Section title="Kẻ địch">
          <li><I n="warn" /> Tụ lực: kẻ địch đầy Nộ sẽ báo trước đòn và tung sau vài lượt. Gây đủ 20% máu tối đa của nó trong lúc tụ lực, hoặc làm nó choáng, để ngắt chiêu.</li>
          <li>Đặc tính: <I n="shield" /> Giáp (tự dựng giáp), <I n="regen" /> Hồi phục (tự hồi máu), <I n="flame" /> Cuồng nộ (mạnh hẳn lên khi còn nửa máu).</li>
          <li>Chiêu có thể gây: <I n="skull" /> Độc (mất máu mỗi lượt), <I n="lock" /> Phong ấn (không dùng được kỹ năng), <I n="down" /> Suy yếu (ngọc yếu đi).</li>
        </Section>

        <Section title="Chướng ngại trên bàn cờ">
          <li><I n="rock" /> Đá: khối nặng, không đổi chỗ được và không tạo match. Xếp match ngay cạnh để làm nứt, {BALANCE.rockHp} lần thì vỡ. Bom và tia điện phá đá ngay.</li>
          <li><I n="snow" /> Ngọc đóng băng: không đổi chỗ được. Xếp match có nó để làm tan băng, ngọc ở lại và dùng được bình thường.</li>
          <li>Một số kẻ địch thả đá hoặc đóng băng ngọc khi tung chiêu. Một số màn có sẵn chướng ngại (<I n="rock" /> Đống đổ nát, <I n="snow" /> Băng giá). Sang màn mới thì bàn cờ được dọn sạch.</li>
          <li>Bấm vào đá hoặc ngọc đóng băng không tốn lượt.</li>
        </Section>

        <Section title="Ngũ hành tương khắc">
          <li>Kim › Mộc › Thổ › Thủy › Hỏa › Kim</li>
          <li>
            Khắc chế: sát thương x{BALANCE.advantage}. Bị khắc: x{BALANCE.disadvantage}. Boss không thuộc hệ nào nên không bị ảnh hưởng.
          </li>
        </Section>

        <Section title="Tác dụng của ngọc">
          {ELEMENTS.map((e) => (
            <li key={e} className="flex items-center gap-1.5">
              <ElementDot element={e} size={16} />
              <span className="font-bold">{ELEMENT_INFO[e].label}:</span> {ELEMENT_INFO[e].effect}
            </li>
          ))}
        </Section>

        <Section title="Nộ và kỹ năng">
          <li>
            Ngọc cùng hệ với pet nạp +{BALANCE.ownRage} Nộ, ngọc hệ khác +{BALANCE.otherRage}. Đủ {BALANCE.maxRage} Nộ thì dùng kỹ năng.
          </li>
          <li>Dùng kỹ năng trong lượt của mình và không tốn lượt đi.</li>
          <li>
            Tiến hóa lên dạng 2 mở <b>kỹ năng thứ hai</b> theo hệ, chỉ tốn {BALANCE.skill2Rage} Nộ: Hỏa đánh nhanh, Thủy hồi máu và giải hiệu ứng xấu, Mộc hút máu, Kim xuyên giáp, Thổ dựng tường đá. Dạng cuối mạnh hơn.
          </li>
          <li>Combo liên tiếp tăng hiệu quả thêm {Math.round(BALANCE.comboStep * 100)}% mỗi bậc.</li>
        </Section>

        <Section title="Đội hình và thu phục">
          <li>
            Khi kẻ địch thường hoặc Tinh anh còn ≤ {Math.round(BALANCE.captureHp * 100)}% máu, bấm <I n="ball" /> để ném Bóng. Máu càng thấp càng dễ trúng, đang choáng thì dễ hơn, Tinh anh khó hơn. Trúng thì thắng trận và kẻ địch vào đội; hụt thì mất lượt và kẻ địch nổi giận. Bắt đầu với {BALANCE.startBalls} Bóng, mua thêm ở cửa hàng. Không thu phục được Boss.
          </li>
          <li>
            Đội tối đa {BALANCE.teamMax} pet. Chạm lá bài pet dự bị để đổi ra trận (tốn lượt, mất giáp nhưng giải hiệu ứng xấu). Pet gục thì pet dự bị tự vào thay; cả đội gục mới thua.
          </li>
          <li>Pet dự bị nhận {Math.round(BALANCE.benchXp * 100)}% XP hạ địch. Hồi máu sau trận không hồi sinh pet đã gục: dùng điểm nghỉ, bình máu hoặc phần thưởng nghỉ ngơi (hồi cả đội).</li>
          <li>Pet thu phục mang hệ và chuỗi tiến hóa của loài (có cả hệ Kim, Thổ) nhưng không Mega được.</li>
        </Section>

        <Section title="Mega">
          <li>Khi pet đạt dạng cuối, nút MEGA xuất hiện cạnh nút kỹ năng. Bấm khi đầy Nộ (tốn hết Nộ, không tốn lượt đi).</li>
          <li>Trong {BALANCE.megaTurns} lượt: ngọc mạnh x{BALANCE.megaPower}, nạp Nộ x{BALANCE.megaRage}, kỹ năng mạnh x{BALANCE.megaSkill}. Hồi {Math.round(BALANCE.megaHeal * 100)}% máu và +{BALANCE.megaShield} giáp ngay khi kích hoạt.</li>
          <li>Lúc Mega, kỹ năng thành <b>Mega · tên chiêu</b> (nút đổi sang nền cầu vồng): sát thương, hồi máu và giáp đều x1.5. Riêng hệ Mộc còn <b>khoá Nộ</b>: kẻ địch bị choáng và không nạp được Nộ ở lượt kế tiếp của nó.</li>
          <li>Mỗi trận chỉ Mega được một lần. Cân nhắc dùng Nộ cho Mega hay cho kỹ năng.</li>
        </Section>

        <Section title="Ngọc đặc biệt">
          <li>Xếp 4 ngọc hoặc hình chữ L/T: ra ngọc có vòng sóng cam lan ra quanh viên. Khi nổ phá vùng 3x3.</li>
          <li>Xếp 5 ngọc: ra ngọc có tia điện vàng quanh viên. Khi nổ quét cả hàng và cột.</li>
        </Section>
      </div>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-3">
      <h3 className="mb-1 font-display text-xs tracking-wide text-cyan">{title}</h3>
      <ul className="list-disc space-y-1 pl-4 text-[13px] text-white/85 marker:text-violet">{children}</ul>
    </div>
  )
}
