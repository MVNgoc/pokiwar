import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Cast } from '../hooks/useGame'
import { clamp01, easeOutCubic } from './easing'
import { FLIGHT_MS, FX_PLANS, type FxEvent } from './fxPlans'
import { getFx, isGlow, preloadFx } from './fxTextures'

preloadFx()

type Vec3 = [number, number, number]
const HEAD = 1.0 // độ cao điểm tung/trúng đòn
const ADD = THREE.AdditiveBlending

/** Thời gian (giây) kể từ `t0 + at`; âm nghĩa là chưa tới lúc. */
const since = (t0: number, atMs: number) => (performance.now() - t0 - atMs) / 1000

function Burst({ t0, at, pos, color, count = 14, up = false }: { t0: number; at: number; pos: Vec3; color: string; count?: number; up?: boolean }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const flash = useRef<THREE.Mesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const parts = useMemo(
    () =>
      Array.from({ length: count }, () => {
        const a = Math.random() * Math.PI * 2
        const sp = 1.2 + Math.random() * 2.2
        return { vx: Math.cos(a) * sp, vy: (up ? 1.6 : 0.2) + Math.random() * 1.6, vz: (Math.random() - 0.5) * 2, size: 0.05 + Math.random() * 0.07 }
      }),
    [count, up],
  )
  useFrame(() => {
    const t = since(t0, at)
    const m = mesh.current
    if (!m) return
    const on = t >= 0 && t < 0.7
    m.visible = on
    if (flash.current) flash.current.visible = t >= 0 && t < 0.18
    if (!on) return
    parts.forEach((p, i) => {
      dummy.position.set(p.vx * t, p.vy * t - 2.6 * t * t * (up ? 0.3 : 1), p.vz * t)
      dummy.scale.setScalar(p.size * (1 - t / 0.7) * 1.4)
      dummy.updateMatrix()
      m.setMatrixAt(i, dummy.matrix)
    })
    m.instanceMatrix.needsUpdate = true
    if (flash.current) flash.current.scale.setScalar(0.3 + easeOutCubic(t / 0.18) * 1.1)
  })
  return (
    <group position={pos}>
      <instancedMesh ref={mesh} args={[undefined, undefined, count]} visible={false}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial color={color} transparent blending={ADD} depthWrite={false} />
      </instancedMesh>
      <mesh ref={flash} visible={false}>
        <sphereGeometry args={[0.5, 12, 8]} />
        <meshBasicMaterial color="#fff" transparent opacity={0.7} blending={ADD} depthWrite={false} />
      </mesh>
    </group>
  )
}

export type ProjectileStyle = 'fire' | 'thorn' | 'leaf' | 'seed' | 'ball' | 'wheel' | 'bubble' | 'mud'

export interface ProjectileProps {
  t0: number
  from: Vec3
  to: Vec3
  style: ProjectileStyle
  color: string
  size?: number
  /** trễ so với lúc tung (ms) */
  delay?: number
  /** bay trong bao lâu (ms), mặc định bằng FLIGHT_MS để trúng đúng lúc sát thương hiện ra */
  flight?: number
  /** độ cong quỹ đạo (đơn vị cao), âm = cong xuống */
  arc?: number
  /** lệch độ cao điểm trúng */
  yOff?: number
  /** dùng ảnh hiệu ứng (tên file trong fx/) thay cho hình 3D vẽ sẵn */
  sprite?: string
  spin?: number
}

function ProjectileShape({ style, size }: { style: ProjectileStyle; size: number }) {
  switch (style) {
    case 'thorn':
      return <octahedronGeometry args={[size * 1.2, 0]} />
    case 'leaf':
      return <sphereGeometry args={[size * 1.4, 10, 6]} />
    case 'seed':
      return <sphereGeometry args={[size * 0.8, 8, 6]} />
    case 'wheel':
      return <torusGeometry args={[size * 1.1, size * 0.4, 8, 18]} />
    case 'mud':
      return <dodecahedronGeometry args={[size, 0]} />
    case 'bubble':
      return <sphereGeometry args={[size * 1.2, 14, 10]} />
    default:
      return <icosahedronGeometry args={[style === 'ball' ? size * 1.5 : size, 1]} />
  }
}

const spriteScale = (tex: THREE.Texture, size: number): [number, number, number] => {
  const img = tex.image as { width: number; height: number }
  return [size * (img.width / img.height), size, 1]
}

/** Đạn bằng ảnh: viên chính cộng vệt mờ dần phía sau. */
function SpriteProjectile({ t0, from, to, tex, glow, size, delay = 0, flight = FLIGHT_MS, arc = 0.7, yOff = 0, spin = 0 }: ProjectileProps & { tex: THREE.Texture; glow: boolean }) {
  const refs = useRef<(THREE.Sprite | null)[]>([])
  const N = 6
  const tmp = useMemo(() => new THREE.Vector3(), [])
  const sz = size ?? 0.4
  useFrame(() => {
    const k = (performance.now() - t0 - delay) / flight
    const on = k >= 0 && k <= 1
    refs.current.forEach((sp, i) => {
      if (!sp) return
      sp.visible = on
      if (!on) return
      const kk = Math.max(0, k - i * 0.035)
      tmp.set(from[0] + (to[0] - from[0]) * kk, from[1] + (to[1] + yOff - from[1]) * kk + Math.sin(kk * Math.PI) * arc, from[2] + (to[2] - from[2]) * kk + 0.2)
      sp.position.copy(tmp)
      const sc = spriteScale(tex, sz * (1 - i * 0.12))
      sp.scale.set(sc[0], sc[1], 1)
      sp.material.rotation = spin * k * 6
      sp.material.opacity = i === 0 ? 1 : 0.5 * (1 - i / N)
    })
  })
  return (
    <group>
      {Array.from({ length: N }, (_, i) => (
        <sprite key={i} ref={(r) => void (refs.current[i] = r)} visible={false}>
          <spriteMaterial map={tex} transparent depthWrite={false} blending={glow ? ADD : THREE.NormalBlending} />
        </sprite>
      ))}
    </group>
  )
}

function Projectile(props: ProjectileProps) {
  const tex = getFx(props.sprite)
  if (tex && props.sprite) return <SpriteProjectile {...props} tex={tex} glow={isGlow(props.sprite)} />
  return <ShapeProjectile {...props} />
}

function ShapeProjectile({ t0, from, to, style, color, size = 0.32, delay = 0, flight = FLIGHT_MS, arc = 0.7, yOff = 0 }: ProjectileProps) {
  const group = useRef<THREE.Group>(null)
  const core = useRef<THREE.Mesh>(null)
  const trail = useRef<THREE.InstancedMesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const N = style === 'bubble' || style === 'leaf' ? 5 : 12
  const pos = (k: number, out: THREE.Vector3) =>
    out.set(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] + yOff - from[1]) * k + Math.sin(k * Math.PI) * arc, from[2] + (to[2] - from[2]) * k)
  const tmp = useMemo(() => new THREE.Vector3(), [])
  useFrame((_, dt) => {
    const k = (performance.now() - t0 - delay) / flight
    const on = k >= 0 && k <= 1
    if (group.current) group.current.visible = on
    if (!on) return
    if (core.current) {
      pos(k, core.current.position)
      if (style === 'wheel') {
        core.current.rotation.z += dt * 18
      } else if (style === 'leaf') {
        core.current.rotation.x += dt * 14
        core.current.scale.set(1, 0.22, 0.6)
      } else {
        core.current.rotation.x += dt * 9
        core.current.rotation.y += dt * 7
        core.current.scale.setScalar(1 + Math.sin(k * 40) * 0.08)
      }
    }
    if (trail.current) {
      for (let i = 0; i < N; i++) {
        const kk = Math.max(0, k - (i + 1) * 0.028)
        pos(kk, tmp)
        dummy.position.copy(tmp)
        dummy.scale.setScalar(size * (1 - i / N) * 0.85)
        dummy.updateMatrix()
        trail.current.setMatrixAt(i, dummy.matrix)
      }
      trail.current.instanceMatrix.needsUpdate = true
    }
  })
  const glassy = style === 'bubble'
  return (
    <group ref={group} visible={false}>
      <mesh ref={core}>
        <ProjectileShape style={style} size={size} />
        <meshBasicMaterial color={color} transparent={glassy} opacity={glassy ? 0.65 : 1} />
      </mesh>
      <instancedMesh ref={trail} args={[undefined, undefined, N]}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial color={color} transparent opacity={style === 'mud' ? 0.9 : 0.8} blending={style === 'mud' ? THREE.NormalBlending : ADD} depthWrite={false} />
      </instancedMesh>
    </group>
  )
}

/** Luồng tia kéo dài từ người tung tới mục tiêu (phun lửa, súng nước): hạt chảy liên tục dọc đường bay. */
function Beam({ t0, at, ms, from, to, color, size = 0.16, sprite }: { t0: number; at: number; ms: number; from: Vec3; to: Vec3; color: string; size?: number; sprite?: string }) {
  const tex = getFx(sprite)
  if (tex && sprite) return <SpriteBeam t0={t0} at={at} ms={ms} from={from} to={to} tex={tex} glow={isGlow(sprite)} size={size} />
  return <ShapeBeam t0={t0} at={at} ms={ms} from={from} to={to} color={color} size={size} />
}

function ShapeBeam({ t0, at, ms, from, to, color, size = 0.16 }: { t0: number; at: number; ms: number; from: Vec3; to: Vec3; color: string; size?: number }) {
  const mesh = useRef<THREE.InstancedMesh>(null)
  const glow = useRef<THREE.Mesh>(null)
  const dummy = useMemo(() => new THREE.Object3D(), [])
  const N = 46
  const parts = useMemo(() => Array.from({ length: N }, (_, i) => ({ o: i / N, jx: (Math.random() - 0.5) * 0.28, jy: (Math.random() - 0.5) * 0.28, sp: 1.6 + Math.random() * 0.8, s: 0.6 + Math.random() * 0.8 })), [])
  const dx = to[0] - from[0]
  const angle = Math.atan2(to[1] - from[1], dx)
  const len = Math.hypot(dx, to[1] - from[1])
  useFrame(() => {
    const t = since(t0, at)
    const on = t >= 0 && t < ms / 1000
    if (mesh.current) mesh.current.visible = on
    if (glow.current) glow.current.visible = on
    if (!on || !mesh.current) return
    const env = Math.min(1, t * 8) * Math.min(1, (ms / 1000 - t) * 8)
    parts.forEach((p, i) => {
      const k = (t * p.sp + p.o) % 1
      const spread = 0.35 + k
      dummy.position.set(from[0] + dx * k + p.jx * spread, from[1] + (to[1] - from[1]) * k + p.jy * spread, 0.1)
      dummy.scale.setScalar(size * p.s * (0.5 + k) * env)
      dummy.updateMatrix()
      mesh.current!.setMatrixAt(i, dummy.matrix)
    })
    mesh.current.instanceMatrix.needsUpdate = true
    if (glow.current) (glow.current.material as THREE.MeshBasicMaterial).opacity = 0.28 * env
  })
  return (
    <>
      <instancedMesh ref={mesh} args={[undefined, undefined, N]} visible={false} frustumCulled={false}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial color={color} transparent blending={ADD} depthWrite={false} />
      </instancedMesh>
      <mesh ref={glow} position={[(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, 0.05]} rotation={[0, 0, angle]} visible={false}>
        <planeGeometry args={[len, 0.45]} />
        <meshBasicMaterial color={color} transparent opacity={0.28} blending={ADD} depthWrite={false} />
      </mesh>
    </>
  )
}

/** Luồng tia bằng ảnh: các viên chảy liên tục từ người tung tới mục tiêu. */
function SpriteBeam({ t0, at, ms, from, to, tex, glow, size }: { t0: number; at: number; ms: number; from: Vec3; to: Vec3; tex: THREE.Texture; glow: boolean; size: number }) {
  const refs = useRef<(THREE.Sprite | null)[]>([])
  const N = 16
  const parts = useMemo(() => Array.from({ length: N }, (_, i) => ({ o: i / N, jy: (Math.random() - 0.5) * 0.32, sp: 1.7 + Math.random() * 0.6, s: 0.7 + Math.random() * 0.6, r: Math.random() * 6 })), [])
  useFrame(() => {
    const t = since(t0, at)
    const on = t >= 0 && t < ms / 1000
    const env = on ? Math.min(1, t * 8) * Math.min(1, (ms / 1000 - t) * 8) : 0
    refs.current.forEach((sp, i) => {
      if (!sp) return
      sp.visible = on
      if (!on) return
      const p = parts[i]
      const k = (t * p.sp + p.o) % 1
      sp.position.set(from[0] + (to[0] - from[0]) * k, from[1] + (to[1] - from[1]) * k + p.jy * (0.3 + k), 0.2)
      const sc = spriteScale(tex, size * p.s * (0.8 + k * 1.4) * 2.4 * env)
      sp.scale.set(sc[0], sc[1], 1)
      sp.material.rotation = p.r + t * 2
      sp.material.opacity = 0.9 * env
    })
  })
  return (
    <group>
      {parts.map((_, i) => (
        <sprite key={i} ref={(r) => void (refs.current[i] = r)} visible={false}>
          <spriteMaterial map={tex} transparent depthWrite={false} blending={glow ? ADD : THREE.NormalBlending} />
        </sprite>
      ))}
    </group>
  )
}

/** Hình ảnh bật lên tại mục tiêu hoặc người tung (nổ sáng, va chạm...), phình ra rồi mờ dần. */
function PopSprite({ t0, at, ms, pos, tex, glow, size, spin }: { t0: number; at: number; ms: number; pos: Vec3; tex: THREE.Texture; glow: boolean; size: number; spin: number }) {
  const ref = useRef<THREE.Sprite>(null)
  useFrame(() => {
    const sp = ref.current
    if (!sp) return
    const t = since(t0, at)
    const k = clamp01(t / (ms / 1000))
    sp.visible = t >= 0 && k < 1
    if (!sp.visible) return
    const sc = spriteScale(tex, size * (glow ? 0.55 : 1) * (0.5 + easeOutCubic(Math.min(1, k * 2.5)) * 0.7))
    sp.scale.set(sc[0], sc[1], 1)
    sp.material.rotation = spin * k * 4
    sp.material.opacity = (glow ? 0.7 : 1) * (1 - k * k)
  })
  return (
    <sprite ref={ref} position={[pos[0], pos[1], pos[2] + 0.4]} visible={false}>
      <spriteMaterial map={tex} transparent depthWrite={false} blending={glow ? ADD : THREE.NormalBlending} />
    </sprite>
  )
}

/** Cắn: hai hàm răng khép lại tại mục tiêu rồi mờ dần. */
function Bite({ t0, at, pos, top, bottom }: { t0: number; at: number; pos: Vec3; top: THREE.Texture; bottom: THREE.Texture }) {
  const a = useRef<THREE.Sprite>(null)
  const b = useRef<THREE.Sprite>(null)
  useFrame(() => {
    const t = since(t0, at)
    const on = t >= 0 && t < 0.7
    ;[a.current, b.current].forEach((sp) => sp && (sp.visible = on))
    if (!on || !a.current || !b.current) return
    const close = easeOutCubic(clamp01(t / 0.22))
    const fade = t > 0.38 ? 1 - (t - 0.38) / 0.3 : 1
    const off = 0.6 - close * 0.42
    a.current.position.set(pos[0], pos[1] + off, pos[2] + 0.4)
    b.current.position.set(pos[0], pos[1] - off, pos[2] + 0.4)
    ;[a.current, b.current].forEach((sp) => (sp.material.opacity = fade))
  })
  const sa = spriteScale(top, 0.7)
  const sb = spriteScale(bottom, 0.7)
  return (
    <>
      <sprite ref={a} scale={sa} visible={false}>
        <spriteMaterial map={top} transparent depthWrite={false} />
      </sprite>
      <sprite ref={b} scale={sb} visible={false}>
        <spriteMaterial map={bottom} transparent depthWrite={false} />
      </sprite>
    </>
  )
}

function Slash({ t0, at, pos, color, index }: { t0: number; at: number; pos: Vec3; color: string; index: number }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const m = ref.current
    if (!m) return
    const t = since(t0, at)
    const k = clamp01(t / 0.26)
    m.visible = t >= 0 && t < 0.3
    if (!m.visible) return
    m.scale.setScalar(0.7 + easeOutCubic(k) * 0.9)
    m.rotation.z = (index % 2 ? 1 : -1) * (0.5 + k * 0.7) + index * 0.9
    ;(m.material as THREE.MeshBasicMaterial).opacity = 1 - k
  })
  return (
    <mesh ref={ref} position={[pos[0], pos[1] + 0.1 * index, pos[2] + 0.5]} visible={false}>
      <ringGeometry args={[0.62, 0.78, 28, 1, 0, Math.PI * 0.85]} />
      <meshBasicMaterial color={color} transparent blending={ADD} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  )
}

function Bubble({ t0, at, pos, color }: { t0: number; at: number; pos: Vec3; color: string }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const m = ref.current
    if (!m) return
    const t = since(t0, at)
    m.visible = t >= 0 && t < 0.9
    if (!m.visible) return
    const k = clamp01(t / 0.9)
    m.scale.setScalar(0.4 + easeOutCubic(Math.min(1, k * 2.2)) * 0.95)
    ;(m.material as THREE.MeshBasicMaterial).opacity = 0.38 * (1 - Math.max(0, k - 0.55) / 0.45)
  })
  return (
    <mesh ref={ref} position={pos} visible={false}>
      <sphereGeometry args={[1.1, 24, 16]} />
      <meshBasicMaterial color={color} transparent blending={ADD} depthWrite={false} />
    </mesh>
  )
}

function Dome({ t0, at, pos, color }: { t0: number; at: number; pos: Vec3; color: string }) {
  const ref = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const m = ref.current
    if (!m) return
    const t = since(t0, at)
    m.visible = t >= 0 && t < 1
    if (!m.visible) return
    const k = clamp01(t)
    m.scale.setScalar((0.5 + easeOutCubic(Math.min(1, k * 3)) * 0.65) * (1 + Math.sin(k * 20) * 0.02))
    ;(m.material as THREE.MeshBasicMaterial).opacity = 0.34 * (1 - Math.max(0, k - 0.6) / 0.4)
  })
  return (
    <mesh ref={ref} position={[pos[0], 0, pos[2]]} visible={false}>
      <sphereGeometry args={[1.35, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      <meshBasicMaterial color={color} transparent blending={ADD} depthWrite={false} side={THREE.DoubleSide} />
    </mesh>
  )
}

function Dust({ t0, at, pos, color }: { t0: number; at: number; pos: Vec3; color: string }) {
  const ring = useRef<THREE.Mesh>(null)
  useFrame(() => {
    const m = ring.current
    if (!m) return
    const t = since(t0, at)
    m.visible = t >= 0 && t < 0.6
    if (!m.visible) return
    const k = clamp01(t / 0.6)
    m.scale.setScalar(0.3 + easeOutCubic(k) * 2.4)
    ;(m.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k)
  })
  return (
    <group>
      <mesh ref={ring} position={[pos[0], 0.05, pos[2]]} rotation={[-Math.PI / 2, 0, 0]} visible={false}>
        <ringGeometry args={[0.55, 0.75, 32]} />
        <meshBasicMaterial color={color} transparent depthWrite={false} side={THREE.DoubleSide} />
      </mesh>
      <Burst t0={t0} at={at} pos={[pos[0], 0.1, pos[2]]} color={color} count={16} up />
    </group>
  )
}

function Stars({ t0, at, ms, pos, color }: { t0: number; at: number; ms: number; pos: Vec3; color: string }) {
  const group = useRef<THREE.Group>(null)
  useFrame(() => {
    const g = group.current
    if (!g) return
    const t = since(t0, at)
    g.visible = t >= 0 && t < ms / 1000
    if (!g.visible) return
    g.rotation.y = t * 5
    g.scale.setScalar(Math.min(1, t * 6) * (t > ms / 1000 - 0.2 ? Math.max(0, (ms / 1000 - t) / 0.2) : 1))
  })
  return (
    <group ref={group} position={[pos[0], 2.35, pos[2]]} visible={false}>
      {[0, 1, 2].map((i) => (
        <mesh key={i} position={[Math.cos((i * Math.PI * 2) / 3) * 0.55, Math.sin(i * 2) * 0.05, Math.sin((i * Math.PI * 2) / 3) * 0.55]}>
          <octahedronGeometry args={[0.13, 0]} />
          <meshBasicMaterial color={color} />
        </mesh>
      ))}
    </group>
  )
}

/**
 * Vòng sóng cầu vồng của chiêu Mega: vài vòng nối nhau nở rộng và đổi màu (cùng bảng màu với hoạt ảnh
 * tiến hóa Mega), kèm đốm sáng lấp lánh xoay quanh.
 */
function MegaRing({ t0, at, pos, size = 1, rings = 3 }: { t0: number; at: number; pos: Vec3; size?: number; rings?: number }) {
  const ring = ringTex()
  const spark = sparkTex()
  const refs = useRef<(THREE.Sprite | null)[]>([])
  const sparks = useRef<(THREE.Sprite | null)[]>([])
  const N = 10
  useFrame(() => {
    const t = since(t0, at)
    const c = new THREE.Color()
    refs.current.forEach((sp, i) => {
      if (!sp) return
      const k = clamp01((t - i * 0.12) / 0.6)
      const on = t >= i * 0.12 && k < 1
      sp.visible = on
      if (!on) return
      const sc = size * (0.4 + easeOutCubic(k) * 2.6)
      sp.scale.set(sc, sc, 1)
      c.setHSL((t * 0.9 + i / rings) % 1, 1, 0.68)
      sp.material.color.copy(c)
      sp.material.opacity = 1 - k
    })
    sparks.current.forEach((sp, i) => {
      if (!sp) return
      const k = clamp01(t / 0.75)
      sp.visible = t >= 0 && k < 1
      if (!sp.visible) return
      const a = (i / N) * Math.PI * 2 + t * 4
      const r = size * (0.3 + easeOutCubic(k) * 1.3)
      sp.position.set(Math.cos(a) * r, Math.sin(a) * r * 0.8, 0.05)
      const sc = size * 0.32 * (1 - k * 0.6)
      sp.scale.set(sc, sc, 1)
      c.setHSL((i / N + t) % 1, 1, 0.75)
      sp.material.color.copy(c)
      sp.material.opacity = 1 - k
    })
  })
  return (
    <group position={pos}>
      {Array.from({ length: rings }, (_, i) => (
        <sprite key={i} ref={(el) => void (refs.current[i] = el)} visible={false}>
          <spriteMaterial map={ring} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
      ))}
      {Array.from({ length: N }, (_, i) => (
        <sprite key={`s${i}`} ref={(el) => void (sparks.current[i] = el)} visible={false}>
          <spriteMaterial map={spark} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
      ))}
    </group>
  )
}

/** Lớp hiệu ứng kỹ năng 3D, bám theo kịch bản trong fxPlans. Remount (key = cast.id) để phát lại từ đầu. */
export default function FxLayer({ cast, playerX, enemyX }: { cast: Cast; playerX: number; enemyX: number }) {
  const t0 = useMemo(() => performance.now(), [])
  const plan = FX_PLANS[cast.fxId]
  if (!plan) return null
  const fromEnemy = cast.side === 'enemy'
  const selfPos: Vec3 = [fromEnemy ? enemyX : playerX, HEAD, 0]
  const foePos: Vec3 = [fromEnemy ? playerX : enemyX, HEAD, 0]
  const at = (on: 'self' | 'foe') => (on === 'self' ? selfPos : foePos)
  // Cấp tiến hoá: dạng 2 to hơn ~35%, dạng 3 ~75%, kèm vòng sáng tụ lực và sóng xung kích khi trúng
  const tier = cast.tier ?? 0
  const k = 1 + tier * 0.38
  const extra: FxEvent[] = tier > 0 ? [
    { kind: 'sprite', at: 0, on: 'self', name: 'shine', size: 1.1 * k, ms: 420, spin: 1 },
    { kind: 'sprite', at: FLIGHT_MS, on: 'foe', name: 'impact', size: 1.2 * k, ms: 420 },
    { kind: 'sprite', at: FLIGHT_MS + 60, on: 'foe', name: 'shine', size: 1.8 * k, ms: 520 },
    ...(tier > 1 ? [
      { kind: 'sprite', at: 0, on: 'self', name: 'shine', size: 1.8, ms: 520, spin: -1.5 } as FxEvent,
      { kind: 'sprite', at: FLIGHT_MS + 140, on: 'foe', name: 'shine', size: 2.8, ms: 600, spin: 1 } as FxEvent,
      { kind: 'burst', at: FLIGHT_MS, on: 'foe', color: '#ffe27a', count: 24 } as FxEvent,
    ] : []),
    // Chiêu Mega: vòng cầu vồng tụ lực quanh pet, sóng cầu vồng lớn và mưa tia hồng tím khi trúng
    ...(cast.mega ? [
      { kind: 'megaring', at: 0, on: 'self', size: 0.9, rings: 2 } as FxEvent,
      { kind: 'megaring', at: FLIGHT_MS, on: 'foe', size: 1.5, rings: 3 } as FxEvent,
      { kind: 'burst', at: FLIGHT_MS + 40, on: 'foe', color: '#ff6ad5', count: 22 } as FxEvent,
      { kind: 'burst', at: FLIGHT_MS + 120, on: 'foe', color: '#94d0ff', count: 18, up: true } as FxEvent,
    ] : []),
  ] : []
  return (
    <group>
      {plan.projectiles?.map((p, i) => (
        <Projectile key={`p${i}`} t0={t0} from={selfPos} to={foePos} {...p} size={(p.size ?? 1) * k} />
      ))}
      {[...plan.events.map((e) => (e.kind === 'sprite' || e.kind === 'beam') && e.size ? { ...e, size: e.size * k } : e), ...extra].map((e: FxEvent, i) => {
        const pos = at(e.on)
        switch (e.kind) {
          case 'megaring':
            return <MegaRing key={i} t0={t0} at={e.at} pos={pos} size={e.size} rings={e.rings} />
          case 'burst':
            return <Burst key={i} t0={t0} at={e.at} pos={pos} color={e.color} count={e.count} up={e.up} />
          case 'slash':
            return <Slash key={i} t0={t0} at={e.at} pos={pos} color={e.color} index={i} />
          case 'bubble':
            return <Bubble key={i} t0={t0} at={e.at} pos={pos} color={e.color} />
          case 'dome':
            return <Dome key={i} t0={t0} at={e.at} pos={pos} color={e.color} />
          case 'dust':
            return <Dust key={i} t0={t0} at={e.at} pos={pos} color={e.color} />
          case 'beam':
            return <Beam key={i} t0={t0} at={e.at} ms={e.ms} from={selfPos} to={foePos} color={e.color} size={e.size} sprite={e.sprite} />
          case 'sprite': {
            const tex = getFx(e.name)
            return tex ? <PopSprite key={i} t0={t0} at={e.at} ms={e.ms ?? 450} pos={pos} tex={tex} glow={isGlow(e.name)} size={e.size ?? 1} spin={e.spin ?? 0} /> : null
          }
          case 'bite': {
            const top = getFx('topbite')
            const bottom = getFx('bottombite')
            return top && bottom ? <Bite key={i} t0={t0} at={e.at} pos={pos} top={top} bottom={bottom} /> : <Slash key={i} t0={t0} at={e.at} pos={pos} color="#bfe6ff" index={i} />
          }
          case 'stars':
            return <Stars key={i} t0={t0} at={e.at} ms={e.ms} pos={pos} color={e.color} />
        }
      })}
    </group>
  )
}

/**
 * Hoạt ảnh tiến hóa Mega (như trong game): năng lượng cầu vồng xoáy tụ vào pet, quầng sáng trắng phình lớn
 * tới đỉnh ở ~1.25 giây (lúc đó hình đổi), rồi tia sáng nổ tung ra mọi hướng.
 */
/** Thời điểm đỉnh (trắng xóa, lúc hình đổi) và kết thúc của từng kiểu, tính bằng giây. */
export const EVOLVE_TIMING = { mega: { peak: 1.25, end: 2.3 }, evo: { peak: 1.6, end: 2.9 } } as const
export function MegaEvolveFx({ x, variant = 'mega' }: { x: number; variant?: 'mega' | 'evo' }) {
  const t0 = useMemo(() => performance.now(), [])
  const tex = getFx('shine')
  const halo = useRef<THREE.Sprite>(null)
  const swirl = useRef<(THREE.Sprite | null)[]>([])
  const rays = useRef<(THREE.Sprite | null)[]>([])
  const mega = variant === 'mega'
  const { peak: MEGA_PEAK, end: MEGA_END } = EVOLVE_TIMING[variant]
  const N = mega ? 18 : 12
  const R = mega ? 12 : 9
  // mega: màu cầu vồng; tiến hóa thường: trắng vàng
  const hue = (i: number, k: number) => (mega ? (i + k) % 1 : 0.12 + 0.04 * Math.sin((i + k) * 6.28))
  const sat = mega ? 1 : 0.9
  useFrame(() => {
    const t = (performance.now() - t0) / 1000
    const c = new THREE.Color()
    if (halo.current) {
      const grow = t < MEGA_PEAK ? Math.pow(t / MEGA_PEAK, 1.6) : 1 - clamp01((t - MEGA_PEAK) / 0.8)
      const sc = (0.4 + grow * (t < MEGA_PEAK ? 2.6 : 3.4)) * (mega ? 1 : 0.85)
      halo.current.scale.set(sc, sc, 1)
      halo.current.material.rotation = t * 2.2
      halo.current.material.opacity = Math.min(1, grow * 1.1)
      c.setHSL(hue(0, t * 0.8), sat, t < MEGA_PEAK * 0.8 ? 0.7 : 0.95)
      halo.current.material.color.copy(c)
    }
    swirl.current.forEach((sp, i) => {
      if (!sp) return
      const delay = (i / N) * 0.3
      const k = clamp01((t - delay) / (MEGA_PEAK - delay))
      sp.visible = t > delay && t < MEGA_PEAK + 0.08
      if (!sp.visible) return
      const e = k * k
      const r = 1.9 * (1 - e) + 0.12
      const a = (i / N) * Math.PI * 2 + k * 11
      sp.position.set(Math.cos(a) * r, 0.95 + Math.sin(a * 0.5) * 0.35 * (1 - k) + (k - 0.5) * 0.3, Math.sin(a) * r * 0.5 + 0.4)
      sp.scale.setScalar((0.42 * (1 - 0.5 * k) + 0.1) * (mega ? 1 : 0.8))
      sp.material.opacity = 0.95
      sp.material.color.setHSL(hue(i / N, t * 0.9), mega ? 1 : 0.85, mega ? 0.65 : 0.8)
    })
    rays.current.forEach((sp, i) => {
      if (!sp) return
      const k = clamp01((t - MEGA_PEAK) / (MEGA_END - MEGA_PEAK - 0.1))
      sp.visible = t > MEGA_PEAK && k < 1
      if (!sp.visible) return
      const a = (i / R) * Math.PI * 2 + 0.2
      const r = (mega ? 3.0 : 2.4) * (1 - Math.pow(1 - k, 2.2))
      sp.position.set(Math.cos(a) * r, 0.95 + Math.sin(a) * r * 0.8, 0.6)
      sp.scale.setScalar((mega ? 0.7 : 0.55) * (1 - k * 0.6))
      sp.material.rotation = k * 4
      sp.material.opacity = 1 - k
      sp.material.color.setHSL(hue(i / R, k * 0.3), sat, 0.8)
    })
  })
  if (!tex) return null
  const mat = { map: tex, transparent: true, depthWrite: false, blending: ADD } as const
  return (
    <group position={[x, 0, 0]}>
      <sprite ref={halo} position={[0, 0.95, 0.5]}>
        <spriteMaterial {...mat} />
      </sprite>
      {Array.from({ length: N }, (_, i) => (
        <sprite key={`s${i}`} ref={(el) => void (swirl.current[i] = el)} visible={false}>
          <spriteMaterial {...mat} />
        </sprite>
      ))}
      {Array.from({ length: R }, (_, i) => (
        <sprite key={`r${i}`} ref={(el) => void (rays.current[i] = el)} visible={false}>
          <spriteMaterial {...mat} />
        </sprite>
      ))}
    </group>
  )
}

/* ===== Tiến hóa thường: tụ năng lượng theo màu hệ, cột sáng, chớp trắng, sóng xung kích và mưa sao ===== */

/** Texture vẽ bằng canvas (không phụ thuộc ảnh cá nhân), tạo một lần rồi dùng lại. */
const canvasTex = (() => {
  const cache = new Map<string, THREE.Texture>()
  return (key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) => {
    let t = cache.get(key)
    if (!t) {
      const c = document.createElement('canvas')
      c.width = w
      c.height = h
      draw(c.getContext('2d')!)
      t = new THREE.CanvasTexture(c)
      t.colorSpace = THREE.SRGBColorSpace
      cache.set(key, t)
    }
    return t
  }
})()
/** đốm sáng tròn có 4 cánh sao */
export const sparkTex = () =>
  canvasTex('spark', 64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    r.addColorStop(0, 'rgba(255,255,255,1)')
    r.addColorStop(0.22, 'rgba(255,255,255,.5)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 64, 64)
    g.fillStyle = 'rgba(255,255,255,.85)'
    g.beginPath()
    g.moveTo(32, 2)
    g.quadraticCurveTo(34.5, 29.5, 62, 32)
    g.quadraticCurveTo(34.5, 34.5, 32, 62)
    g.quadraticCurveTo(29.5, 34.5, 2, 32)
    g.quadraticCurveTo(29.5, 29.5, 32, 2)
    g.fill()
  })
/** vòng tròn mềm (sóng xung kích) */
export const ringTex = () =>
  canvasTex('ring', 128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64)
    r.addColorStop(0, 'rgba(255,255,255,0)')
    r.addColorStop(0.6, 'rgba(255,255,255,0)')
    r.addColorStop(0.8, 'rgba(255,255,255,1)')
    r.addColorStop(0.88, 'rgba(255,255,255,.45)')
    r.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = r
    g.fillRect(0, 0, 128, 128)
  })
/** chiếc lá (hào quang hệ Mộc) */
export const leafTex = () =>
  canvasTex('leaf', 64, 64, (g) => {
    g.translate(32, 32)
    g.rotate(-Math.PI / 4)
    const l = g.createLinearGradient(-26, 0, 26, 0)
    l.addColorStop(0, 'rgba(255,255,255,.75)')
    l.addColorStop(1, 'rgba(255,255,255,1)')
    g.fillStyle = l
    g.beginPath()
    g.moveTo(-26, 0)
    g.quadraticCurveTo(0, -17, 26, 0)
    g.quadraticCurveTo(0, 17, -26, 0)
    g.fill()
    g.strokeStyle = 'rgba(0,0,0,.25)'
    g.lineWidth = 2
    g.beginPath()
    g.moveTo(-22, 0)
    g.lineTo(22, 0)
    g.stroke()
  })
/** dải dọc: sáng ở chân, mờ dần lên trên (cột sáng) */
const columnTex = () =>
  canvasTex('column', 4, 128, (g) => {
    const l = g.createLinearGradient(0, 0, 0, 128)
    l.addColorStop(0, 'rgba(255,255,255,0)')
    l.addColorStop(0.55, 'rgba(255,255,255,.45)')
    l.addColorStop(1, 'rgba(255,255,255,1)')
    g.fillStyle = l
    g.fillRect(0, 0, 4, 128)
  })

const WHITE = new THREE.Color('#ffffff')
const GOLD = new THREE.Color('#ffe27a')
const BODY = 0.95 // độ cao giữa thân nhân vật

/**
 * Tiến hóa thường (`tier` = dạng mới: 1 hoặc 2).
 * 0 → peak: đốm sáng màu hệ bốc lên từ bục và xoáy vào thân, vòng sáng co dần trên mặt đất, cột sáng dâng lên.
 * peak: chớp trắng (hình đổi ngay lúc này).
 * peak → end: sóng xung kích trên mặt đất, vòng sáng nở ra, tia sáng tỏa ra, sao vàng rơi lấp lánh.
 * Dạng cuối (tier 2) to hơn, nhiều hạt hơn và có thêm vòng thứ hai.
 */
export function EvolveFx3D({ x, color, tier = 1 }: { x: number; color: string; tier?: number }) {
  const t0 = useMemo(() => performance.now(), [])
  const { peak: P, end: E } = EVOLVE_TIMING.evo
  const big = tier >= 2
  const K = big ? 1.25 : 1
  const M = big ? 34 : 24
  const R = big ? 14 : 10
  const S = big ? 22 : 14
  const el = useMemo(() => new THREE.Color(color), [color])
  const motes = useMemo(() => Array.from({ length: M }, (_, i) => ({ a: Math.random() * Math.PI * 2, start: (i / M) * P * 0.62, r: 0.9 + Math.random() * 0.6, spin: 4 + Math.random() * 3 })), [M, P])
  const stars = useMemo(() => Array.from({ length: S }, (_, i) => ({ x: (Math.random() - 0.5) * 3.4 * K, y: 2.1 + Math.random() * 1.2, z: 0.3 + Math.random() * 0.6, d: i * 0.035, sp: 8 + Math.random() * 10 })), [S, K])

  const moteRefs = useRef<(THREE.Sprite | null)[]>([])
  const rayRefs = useRef<(THREE.Sprite | null)[]>([])
  const starRefs = useRef<(THREE.Sprite | null)[]>([])
  const chargeRings = useRef<(THREE.Mesh | null)[]>([])
  const shock = useRef<(THREE.Mesh | null)[]>([])
  const column = useRef<THREE.Mesh>(null)
  const halo = useRef<THREE.Sprite>(null)
  const flash = useRef<THREE.Sprite>(null)
  const ring = useRef<THREE.Sprite>(null)

  useFrame(() => {
    const t = (performance.now() - t0) / 1000
    const c = new THREE.Color()
    const charge = clamp01(t / P)

    // đốm sáng bốc lên, xoáy vào thân, đổi dần từ màu hệ sang trắng
    motes.forEach((m, i) => {
      const sp = moteRefs.current[i]
      if (!sp) return
      const k = clamp01((t - m.start) / (P - m.start))
      sp.visible = t > m.start && t < P
      if (!sp.visible) return
      const a = m.a + k * m.spin
      const r = m.r * K * Math.pow(1 - k, 1.3) + 0.08
      sp.position.set(Math.cos(a) * r, 0.05 + k * BODY, Math.sin(a) * r * 0.5 + 0.35)
      sp.scale.setScalar((0.26 - 0.12 * k) * K * (0.8 + 0.2 * Math.sin(t * 30 + i)))
      sp.material.color.copy(c.copy(el).lerp(WHITE, k * k))
      sp.material.opacity = Math.min(1, k * 6)
    })

    // vòng sáng co dần trên mặt đất (2 nhịp lệch pha), nhanh dần khi gần đỉnh
    chargeRings.current.forEach((m, j) => {
      if (!m) return
      const ph = (t * (1.6 + charge * 1.8) + j * 0.5) % 1
      m.visible = t < P
      if (!m.visible) return
      const sc = (3.2 * (1 - ph) + 0.6) * K
      m.scale.set(sc, sc, 1)
      ;(m.material as THREE.MeshBasicMaterial).opacity = Math.sin(ph * Math.PI) * 0.75 * Math.min(1, t * 2)
      ;(m.material as THREE.MeshBasicMaterial).color.copy(el)
    })

    // cột sáng: dâng lên lúc tụ lực, bùng ở đỉnh rồi thu hẹp và tắt
    if (column.current) {
      const m = column.current
      const after = clamp01((t - P) / 0.7)
      m.visible = t < P + 0.7
      if (m.visible) {
        const w = t < P ? 0.55 + 0.3 * charge : (1.25 - after * 1.1) * 1
        const h = t < P ? 0.25 + 0.75 * charge * charge : 1 + after * 0.4
        m.scale.set(w * K, h, w * K)
        const mat = m.material as THREE.MeshBasicMaterial
        mat.opacity = t < P ? 0.55 * charge * charge : 0.9 * (1 - after)
        mat.color.copy(c.copy(el).lerp(WHITE, t < P ? charge * 0.5 : 0.7))
      }
    }

    // quầng sáng sau lưng: phình dần tới đỉnh, rồi tan
    if (halo.current) {
      const h = halo.current
      const grow = t < P ? Math.pow(charge, 1.5) : 1 - clamp01((t - P) / 0.9)
      h.visible = grow > 0.01
      const sc = (0.6 + grow * 2.4) * K
      h.scale.set(sc, sc, 1)
      h.material.rotation = t * 1.8
      h.material.opacity = 0.85 * grow
      h.material.color.copy(c.copy(el).lerp(WHITE, charge * 0.6))
    }

    // chớp trắng đúng lúc đổi hình
    if (flash.current) {
      const k = clamp01((t - P + 0.08) / 0.5)
      flash.current.visible = k > 0 && k < 1
      const sc = (0.6 + Math.pow(k, 0.5) * 4.5) * K
      flash.current.scale.set(sc, sc, 1)
      flash.current.material.opacity = 1 - k
    }

    // sóng xung kích trên mặt đất (dạng cuối có thêm vòng thứ hai trễ hơn)
    shock.current.forEach((m, j) => {
      if (!m) return
      const k = clamp01((t - P - j * 0.18) / 0.95)
      m.visible = k > 0 && k < 1
      if (!m.visible) return
      const sc = (0.6 + (1 - Math.pow(1 - k, 2.5)) * 5.2) * K
      m.scale.set(sc, sc, 1)
      const mat = m.material as THREE.MeshBasicMaterial
      mat.opacity = Math.pow(1 - k, 1.4)
      mat.color.copy(j ? GOLD : c.copy(el).lerp(WHITE, 0.35))
    })

    // vòng sáng đứng nở ra quanh thân
    if (ring.current) {
      const k = clamp01((t - P) / 0.75)
      ring.current.visible = k > 0 && k < 1
      const sc = (0.8 + (1 - Math.pow(1 - k, 2)) * 3.6) * K
      ring.current.scale.set(sc, sc, 1)
      ring.current.material.opacity = 0.9 * (1 - k)
      ring.current.material.color.copy(c.copy(el).lerp(WHITE, 0.5))
    }

    // tia sáng tỏa ra, xen kẽ màu hệ và vàng
    rayRefs.current.forEach((sp, i) => {
      if (!sp) return
      const k = clamp01((t - P) / (E - P - 0.15))
      sp.visible = k > 0 && k < 1
      if (!sp.visible) return
      const a = (i / R) * Math.PI * 2 + 0.3
      const r = 2.6 * K * (1 - Math.pow(1 - k, 2.4))
      sp.position.set(Math.cos(a) * r, BODY + Math.sin(a) * r * 0.75, 0.6)
      sp.scale.setScalar(0.5 * K * (1 - k * 0.6))
      sp.material.rotation = k * 4
      sp.material.opacity = 1 - k
      sp.material.color.copy(i % 2 ? GOLD : c.copy(el).lerp(WHITE, 0.4))
    })

    // sao vàng rơi lấp lánh sau khi tiến hóa xong
    stars.forEach((st, i) => {
      const sp = starRefs.current[i]
      if (!sp) return
      const k = clamp01((t - P - 0.1 - st.d) / 1.15)
      sp.visible = k > 0 && k < 1
      if (!sp.visible) return
      sp.position.set(st.x + Math.sin(k * 6 + i) * 0.12, st.y - k * 1.9, st.z)
      sp.scale.setScalar(0.2 * K * (1 - k * 0.4))
      sp.material.rotation = k * 3
      sp.material.opacity = (1 - k) * (0.55 + 0.45 * Math.sin(t * st.sp + i))
    })
  })

  const spark = sparkTex()
  const halTex = getFx('shine') ?? spark
  const rt = ringTex()
  const add = { transparent: true, depthWrite: false, blending: ADD } as const
  return (
    <group position={[x, 0, 0]}>
      {[0, 1].map((j) => (
        <mesh key={`c${j}`} ref={(el) => void (chargeRings.current[j] = el)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 0]} visible={false}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={rt} {...add} />
        </mesh>
      ))}
      {(big ? [0, 1] : [0]).map((j) => (
        <mesh key={`k${j}`} ref={(el) => void (shock.current[j] = el)} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.05, 0]} visible={false}>
          <planeGeometry args={[1, 1]} />
          <meshBasicMaterial map={rt} {...add} />
        </mesh>
      ))}
      <mesh ref={column} position={[0, 2, 0.1]} visible={false}>
        <cylinderGeometry args={[0.6, 0.8, 4, 28, 1, true]} />
        <meshBasicMaterial map={columnTex()} side={THREE.DoubleSide} {...add} />
      </mesh>
      <sprite ref={halo} position={[0, BODY, -0.3]} visible={false}>
        <spriteMaterial map={halTex} {...add} />
      </sprite>
      {motes.map((_, i) => (
        <sprite key={`m${i}`} ref={(el) => void (moteRefs.current[i] = el)} visible={false}>
          <spriteMaterial map={spark} {...add} />
        </sprite>
      ))}
      <sprite ref={flash} position={[0, BODY, 0.7]} visible={false}>
        <spriteMaterial map={spark} color="#ffffff" {...add} />
      </sprite>
      <sprite ref={ring} position={[0, BODY, 0.5]} visible={false}>
        <spriteMaterial map={rt} {...add} />
      </sprite>
      {Array.from({ length: R }, (_, i) => (
        <sprite key={`r${i}`} ref={(el) => void (rayRefs.current[i] = el)} visible={false}>
          <spriteMaterial map={halTex} {...add} />
        </sprite>
      ))}
      {stars.map((_, i) => (
        <sprite key={`s${i}`} ref={(el) => void (starRefs.current[i] = el)} visible={false}>
          <spriteMaterial map={spark} color="#ffe27a" {...add} />
        </sprite>
      ))}
    </group>
  )
}
