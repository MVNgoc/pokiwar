import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'

/** Thời lượng (giây): bay tới, rồi lắc lư tại chỗ kẻ địch (useGame chờ đúng ngần ấy trước khi báo kết quả) */
const FLIGHT = 0.55
const TOTAL = 1.3

/**
 * Bóng thu phục 3D: nửa trên đỏ, nửa dưới trắng, đai và nút ở giữa. Bay vòng cung từ pet (`fromX`)
 * tới trước mặt kẻ địch (`toX`), xoay tròn khi bay rồi lắc lư ba nhịp.
 */
export default function ThrowBall({ fromX, toX }: { fromX: number; toX: number }) {
  const group = useRef<THREE.Group>(null)
  const start = useRef<number | null>(null)
  const R = 0.26
  const mats = useMemo(
    () => ({
      red: new THREE.MeshStandardMaterial({ color: '#e8303f', roughness: 0.35, metalness: 0.1 }),
      white: new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.4 }),
      band: new THREE.MeshStandardMaterial({ color: '#1a1420', roughness: 0.6 }),
    }),
    [],
  )
  useFrame(({ clock }) => {
    const g = group.current
    if (!g) return
    if (start.current == null) start.current = clock.elapsedTime
    const t = clock.elapsedTime - start.current
    const endY = 0.9
    if (t < FLIGHT) {
      const k = t / FLIGHT
      g.position.set(THREE.MathUtils.lerp(fromX, toX - 0.15, k), THREE.MathUtils.lerp(1.1, endY, k) + Math.sin(k * Math.PI) * 1.6, 0.6)
      g.rotation.set(0, 0, -k * Math.PI * 4)
    } else {
      // lắc lư: biên độ giảm dần, ba nhịp
      const w = Math.min(1, (t - FLIGHT) / (TOTAL - FLIGHT))
      g.position.set(toX - 0.15, endY, 0.6)
      g.rotation.set(0, 0, Math.sin(w * Math.PI * 6) * 0.45 * (1 - w))
    }
  })
  return (
    <group ref={group} position={[fromX, 1.1, 0.6]}>
      <mesh material={mats.red}>
        <sphereGeometry args={[R, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh material={mats.white} rotation={[Math.PI, 0, 0]}>
        <sphereGeometry args={[R, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
      </mesh>
      <mesh material={mats.band} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[R, 0.03, 8, 32]} />
      </mesh>
      <mesh material={mats.band} position={[0, 0, R * 0.95]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.085, 0.085, 0.04, 20]} />
      </mesh>
      <mesh material={mats.white} position={[0, 0, R * 0.95 + 0.025]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.05, 0.05, 0.02, 20]} />
      </mesh>
    </group>
  )
}
