import { useEffect, useState } from 'react'
import Board from './components/Board'
import BattleScreen from './components/BattleScreen'
import PetSelect from './components/PetSelect'
import Backdrop from './components/Backdrop'
import HelpPanel from './components/HelpPanel'
import { MapView } from './components/RunScreens'
import { themeOf } from './three/themes'
import type { ModeKind, Pet } from './game/types'
import { playMusic, stopMusic, syncMusicMute } from './game/music'
import { isMuted, setMuted } from './game/sfx'
import { useGame } from './hooks/useGame'

function GameView({ pet, asc, mode, onChangePet }: { pet: Pet; asc: number; mode: ModeKind; onChangePet: () => void }) {
  const [help, setHelp] = useState(false)
  const [leave, setLeave] = useState(false)
  const g = useGame(pet, help || leave, asc, mode)
  const [muted, setMutedState] = useState(isMuted)
  const toggleMute = () => {
    setMuted(!muted)
    setMutedState(!muted)
    syncMusicMute()
  }

  // Nhạc nền: đổi bài khi vào màn Boss, tắt dần khi ván kết thúc hoặc đổi pet
  const { status } = g.battle
  const boss = g.battle.enemy.boss && g.battle.status !== 'rest' && g.battle.status !== 'reward'
  useEffect(() => {
    if (status === 'won' || status === 'lost') stopMusic()
    else playMusic(boss ? 'boss' : 'battle')
  }, [status, boss])
  useEffect(() => () => stopMusic(), [])
  return (
    <div className="relative h-dvh overflow-hidden bg-night text-white">
      <Backdrop theme={themeOf(g.battle.stage)} />
      <div className="relative z-10 mx-auto flex h-full w-full max-w-xl flex-col bg-night lg:max-w-[1800px] lg:flex-row lg:gap-4 lg:bg-transparent lg:p-4">
      <BattleScreen battle={g.battle} floats={g.floats} busy={g.busy} hitFlash={g.hitFlash} shaking={g.shaking} attacker={g.attacker} cast={g.cast} megaFx={g.megaFx} best={g.best} newBest={g.newBest} onSkill={g.useSkill} onMega={g.doMega} onSwitch={g.switchTo} onCapture={g.capture} throwing={g.throwing} onReward={g.chooseReward} onRest={g.chooseRest} onNode={g.pickNode} onBuy={g.buy} onTreasure={g.openChest} onEvent={g.chooseEvent} onLeave={g.leave} runEnd={g.runEnd} onRestart={g.restart} onChangePet={onChangePet} onHelp={() => setHelp(true)} onHome={() => (g.battle.status === 'won' || g.battle.status === 'lost' ? onChangePet() : setLeave(true))} muted={muted} onToggleMute={toggleMute} />
      <div className="flex flex-col items-center justify-center gap-1.5 border-t-2 border-violet/40 bg-gradient-to-b from-night-2 to-night p-2 lg:self-center lg:rounded-2xl lg:border-0 lg:p-5 lg:shadow-2xl lg:ring-2 lg:ring-violet/40">
        <Board board={g.board} clearing={g.clearing} locked={g.intro || g.busy || g.battle.status !== 'playing' || g.battle.turn !== 'player'} notice={g.notice} hint={g.enemyPick} blink={g.hintMove} dim={g.battle.status === 'playing' && g.battle.turn === 'enemy'} onSwap={g.trySwap} />
      </div>
      </div>
      {help && <HelpPanel inBattle onClose={() => setHelp(false)} />}
      {g.intro && g.battle.status === 'playing' && (
        <div className="fixed inset-0 z-50 pt-[env(safe-area-inset-top)]">
          <MapView battle={g.battle} onStart={g.startRun} />
        </div>
      )}
      {leave && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-night/80 p-3" onClick={() => setLeave(false)}>
          <div className="panel w-full max-w-xs p-5 text-center" onClick={(e) => e.stopPropagation()}>
            <div className="foil-text font-display text-xl">Về trang chủ?</div>
            <div className="mt-1 text-sm text-dim">Chuyến đi hiện tại sẽ bị bỏ và không được tính điểm.</div>
            <div className="mt-4 flex justify-center gap-3">
              <button onClick={() => setLeave(false)} className="btn-ghost px-4 py-2">
                Ở lại
              </button>
              <button onClick={onChangePet} className="btn-foil px-4 py-2.5 text-sm [--c1:#ffb0b8] [--c2:#e0303d] [--c3:#6e1020] !text-white">
                Về trang chủ
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function App() {
  const [pet, setPet] = useState<Pet | null>(null)
  /** bậc khó đã chọn (giữ khi quay lại màn chọn pet) */
  const [asc, setAsc] = useState(0)
  /** chế độ chơi đã chọn (giữ khi quay lại màn chọn pet) */
  const [mode, setMode] = useState<ModeKind>('classic')
  return pet ? (
    <GameView key={pet.id + mode} pet={pet} asc={asc} mode={mode} onChangePet={() => setPet(null)} />
  ) : (
    <PetSelect
      asc={asc}
      mode={mode}
      onPick={(p, a, m) => {
        setAsc(a)
        setMode(m)
        setPet(p)
      }}
    />
  )
}
