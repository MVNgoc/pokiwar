import { use, useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { bounceOut, clamp01, keyframes } from './easing'
import { loadCharacter } from './loadCharacter'
import { getFx } from './fxTextures'
import { leafTex, ringTex, sparkTex } from './Fx3D'
import { MEGA_STYLES, type MegaStyle } from '../game/pets'

export interface CreatureProps {
  /** id model (trùng id pet / kẻ địch) */
  id: string
  position: [number, number, number]
  /** +1: đối thủ ở bên phải, -1: ở bên trái (hướng lao tới khi tấn công) */
  dir: 1 | -1
  hurt?: boolean
  attacking?: boolean
  defeated?: boolean
  /** đổi giá trị này để phát lại hoạt ảnh xuất hiện */
  enterKey?: string
  /** xoay tròn (màn chọn pet) */
  spin?: boolean
  /** vừa tiến hóa: nháy trắng khi hình mới xuất hiện (đổi enterKey để phát lại) */
  evolved?: boolean
  /** đang ở dạng Mega: toả sáng, phình to, có quầng sáng quanh người */
  mega?: boolean
  /** Mega đã đổi sang hình Mega riêng; không có thì chỉ đổi màu rực hơn và to hơn */
  megaSprite?: boolean
  /** đang gồng năng lượng trước khi Mega: rung nhẹ và trắng dần */
  charging?: boolean
  /** kiểu gồng: 'mega' rung và trắng dần; 'evo' (tiến hóa thường) thành bóng trắng, đập nhịp nhanh dần */
  chargeKind?: 'mega' | 'evo'
  /** bỏ hoạt ảnh rơi xuống khi xuất hiện (đổi hình Mega ngay tại chỗ) */
  skipEnter?: boolean
  /** nhìn từ sau lưng (pet của người chơi trong trận; chỉ áp dụng cho ảnh 2D có bản sau lưng) */
  back?: boolean
}

/** độ dày đường viền (đơn vị thế giới) */
const OUTLINE_WORLD = 0.02
/** hướng nhìn: quái đứng quay mặt về phía camera, hơi xoay về phía đối thủ */
const FACE = 0.4
const ATTACK_S = 0.55
const HURT_S = 0.45
const ENTER_S = 0.75
const DEFEAT_S = 0.9

/**
 * Nhân vật 3D: hoạt ảnh có sẵn trong file (idle/run/gesture) cộng thêm chuyển động
 * viết tay phủ lên mọi nhân vật: thở, lấy đà rồi lao tới, giật lùi khi bị đánh, ngã khi bị hạ, rơi xuống khi xuất hiện.
 */

/** Hiệu ứng tiến hóa (ảnh "shine" của Showdown): quầng sáng bùng lên rồi các tia sáng bay tỏa ra và bay lên quanh pet. */
function EvolveFx() {
  const refs = useRef<(THREE.Sprite | null)[]>([])
  const age = useRef(0)
  const tex = getFx('shine')
  const parts = useMemo(() => Array.from({ length: 12 }, (_, i) => ({ a: (i / 12) * Math.PI * 2, d: 0.5 + (i % 3) * 0.18, r: 0.25 + (i % 4) * 0.06, delay: (i % 4) * 0.08 })), [])
  useFrame((_, dtRaw) => {
    age.current += Math.min(dtRaw, 1 / 30)
    const a = age.current
    // 0: quầng trung tâm; 1..12: tia bay ra
    const core = refs.current[0]
    if (core) {
      const k = clamp01(a / 1.1)
      core.visible = k < 1
      const sc = (0.6 + Math.sin(Math.min(1, k * 1.6) * Math.PI * 0.5) * 1.5) * 1.1
      core.scale.set(sc, sc, 1)
      core.material.rotation = k * 3
      core.material.opacity = 0.8 * (1 - k * k)
    }
    parts.forEach((p, i) => {
      const sp = refs.current[i + 1]
      if (!sp) return
      const k = clamp01((a - 0.35 - p.delay) / 0.9)
      sp.visible = k > 0 && k < 1
      if (!sp.visible) return
      const out = p.d * (1 - Math.pow(1 - k, 2.2)) * 1.7
      sp.position.set(Math.cos(p.a) * out, 0.9 + Math.sin(p.a) * out * 0.7 + k * 0.5, 0.5)
      const sc = p.r * (1 - k * 0.5)
      sp.scale.set(sc, sc, 1)
      sp.material.rotation = k * 5
      sp.material.opacity = 0.9 * (1 - k)
    })
  })
  if (!tex) return null
  return (
    <group>
      {Array.from({ length: 13 }, (_, i) => (
        <sprite key={i} ref={(el) => void (refs.current[i] = el)} position={[0, 0.9, 0.5]} visible={false}>
          <spriteMaterial map={tex} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
      ))}
    </group>
  )
}

/* ===== Dáng Mega tự tạo (pet không có hình Mega riêng): đổi màu chọn lọc, viền sáng, hào quang theo hệ ===== */

const RECOLOR_GLSL = /* glsl */ `
uniform float uHue, uRange, uShift, uSat, uVal, uToneSat, uToneVal;
vec3 mRgb2Hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}
vec3 mHsv2Rgb(vec3 c) {
  vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0);
  return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y);
}
// đổi màu trong không gian sRGB (gần với mắt nhìn), chỉ ở dải màu chọn; màu xám/tối gần như giữ nguyên
vec3 megaRecolor(vec3 lin) {
  vec3 h = mRgb2Hsv(pow(max(lin, 0.0), vec3(1.0 / 2.2)));
  float d = abs(fract(h.x - uHue + 0.5) - 0.5);
  float w = (1.0 - smoothstep(uRange, uRange + 0.04, d)) * smoothstep(0.34, 0.5, h.y) * smoothstep(0.08, 0.18, h.z);
  h.x = fract(h.x + uShift * w);
  h.y = clamp(h.y * mix(1.0, uSat, w) * uToneSat, 0.0, 1.0);
  h.z = h.z * mix(1.0, uVal, w) * uToneVal;
  return pow(mHsv2Rgb(h), vec3(2.2));
}
`

/** Gắn shader đổi màu vào vật liệu sprite (cả màu nền lẫn phần tự phát sáng lấy từ cùng ảnh). */
function applyRecolor(mat: THREE.MeshToonMaterial, st: MegaStyle) {
  const u = {
    uHue: { value: st.hue / 360 },
    uRange: { value: st.range / 360 },
    uShift: { value: st.shift / 360 },
    uSat: { value: st.sat ?? 1 },
    uVal: { value: st.val ?? 1 },
    uToneSat: { value: st.tone?.sat ?? 1 },
    uToneVal: { value: st.tone?.val ?? 1 },
  }
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u)
    sh.fragmentShader = RECOLOR_GLSL + sh.fragmentShader
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec4 sampledDiffuseColor = texture2D( map, vMapUv );
  sampledDiffuseColor.rgb = megaRecolor( sampledDiffuseColor.rgb );
  diffuseColor *= sampledDiffuseColor;
#endif`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#ifdef USE_EMISSIVEMAP
  vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
  totalEmissiveRadiance *= megaRecolor( emissiveColor.rgb );
#endif`,
      )
  }
  mat.customProgramCacheKey = () => `mega-${st.hue}-${st.range}-${st.shift}`
  mat.needsUpdate = true
}

/** Viền sáng: bản sao tấm sprite to hơn một chút, chỉ lấy hình dáng (alpha) và tô màu viền, cộng sáng phía sau. */
function addRim(sprite: THREE.Mesh, color: string): THREE.MeshBasicMaterial[] {
  const src = sprite.material as THREE.MeshToonMaterial
  return [1.07, 1.15].map((sc) => {
    // polygonOffset đẩy lớp sáng ra sau mặt phẳng sprite: phần chồng lên thân bị sprite che, chỉ còn viền lộ ra
    const mat = new THREE.MeshBasicMaterial({ color, map: src.map, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 8 })
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.a *= smoothstep( 0.05, 0.5, texture2D( map, vMapUv ).a );')
    }
    mat.customProgramCacheKey = () => 'mega-rim'
    const rim = new THREE.Mesh(sprite.geometry, mat)
    rim.scale.setScalar(sc)
    rim.userData.noOutline = true // không tạo đường viền đen cho lớp sáng này
    rim.frustumCulled = false
    sprite.add(rim)
    return mat
  })
}

/** Hào quang theo phong cách: quầng màu viền phía sau + hạt riêng theo hệ (lửa bốc, lá xoay, bong bóng, sao lấp lánh). */
function StyledMegaAura({ style }: { style: MegaStyle }) {
  const halo = useRef<THREE.Sprite>(null)
  const parts = useRef<(THREE.Sprite | null)[]>([])
  const N = style.aura === 'spark' ? 12 : 16
  const seeds = useMemo(() => Array.from({ length: N }, (_, i) => ({ a: (i / N) * Math.PI * 2, o: Math.random(), r: 0.6 + Math.random() * 0.45, sp: 0.6 + Math.random() * 0.5 })), [N])
  const rim = useMemo(() => new THREE.Color(style.rim), [style])
  const acc = useMemo(() => new THREE.Color(style.accent), [style])
  const tex = style.aura === 'leaf' ? leafTex() : style.aura === 'bubble' ? ringTex() : sparkTex()
  const haloTex = getFx('shine') ?? sparkTex()
  useFrame((state) => {
    const t = state.clock.elapsedTime
    if (halo.current) {
      const sc = 2.2 + Math.sin(t * 3) * 0.2
      halo.current.scale.set(sc, sc, 1)
      halo.current.material.rotation = t * 0.5
      halo.current.material.opacity = 0.4 + Math.sin(t * 3) * 0.1
    }
    const c = new THREE.Color()
    parts.current.forEach((sp, i) => {
      if (!sp) return
      const s = seeds[i]
      const k = (t * s.sp * 0.55 + s.o) % 1
      const fade = Math.min(1, k * 5) * (1 - k)
      switch (style.aura) {
        case 'flame': {
          // lửa bốc sau lưng: thân che phần giữa, lửa lộ ra quanh viền và trên đầu (không phủ màu lên thân)
          sp.position.set(Math.cos(s.a) * 0.8 * s.r * (1 - k * 0.5) + Math.sin(t * 6 + i) * 0.05, 0.1 + k * 2.1, -0.3 + Math.sin(s.a) * 0.1)
          sp.scale.setScalar(0.42 * (1 - k * 0.7))
          sp.material.color.copy(c.copy(acc).lerp(rim, Math.min(1, k * 1.6)))
          sp.material.opacity = 0.95 * fade
          break
        }
        case 'leaf': {
          const ang = s.a + t * 1.1 * s.sp
          const rad = 0.95 * s.r
          sp.position.set(Math.cos(ang) * rad, 0.25 + k * 1.6, Math.sin(ang) * rad * 0.45 + 0.3)
          sp.scale.setScalar(0.28)
          sp.material.rotation = t * 3 + i
          sp.material.color.copy(i % 2 ? rim : acc)
          sp.material.opacity = Math.sin(k * Math.PI) * 0.95
          break
        }
        case 'bubble': {
          sp.position.set(Math.cos(s.a) * 0.75 * s.r + Math.sin(t * 2 + i) * 0.08, 0.05 + k * 2.1, Math.sin(s.a) * 0.25 + 0.35)
          sp.scale.setScalar(0.16 + 0.14 * s.r)
          sp.material.color.copy(acc)
          sp.material.opacity = Math.sin(k * Math.PI) * 0.85
          break
        }
        case 'spark': {
          const ang = s.a + t * 0.9
          const tw = Math.pow(0.5 + 0.5 * Math.sin(t * 7 + i * 1.7), 2)
          sp.position.set(Math.cos(ang) * 0.95, 0.3 + (i % 5) * 0.36 + Math.sin(t * 2 + i) * 0.08, Math.sin(ang) * 0.4 + 0.3)
          sp.scale.setScalar(0.12 + 0.22 * tw)
          sp.material.rotation = t
          sp.material.color.copy(i % 3 ? rim : acc)
          sp.material.opacity = 0.3 + 0.7 * tw
          break
        }
      }
    })
  })
  const blend = style.aura === 'leaf' ? THREE.NormalBlending : THREE.AdditiveBlending
  return (
    <group>
      <sprite ref={halo} position={[0, 0.85, -0.25]}>
        <spriteMaterial map={haloTex} color={style.rim} transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      {Array.from({ length: N }, (_, i) => (
        <sprite key={i} ref={(el) => void (parts.current[i] = el)}>
          <spriteMaterial map={tex} transparent depthWrite={false} blending={blend} />
        </sprite>
      ))}
    </group>
  )
}

/** Quầng sáng và tia lấp lánh quay quanh pet khi ở dạng Mega. */
function MegaAura() {
  const halo = useRef<THREE.Sprite>(null)
  const sparks = useRef<(THREE.Sprite | null)[]>([])
  const tex = getFx('shine')
  useFrame((state) => {
    const t = state.clock.elapsedTime
    if (halo.current) {
      const sc = 2.1 + Math.sin(t * 3) * 0.2
      halo.current.scale.set(sc, sc, 1)
      halo.current.material.rotation = t * 0.6
      halo.current.material.opacity = 0.5 + Math.sin(t * 3) * 0.12
    }
    sparks.current.forEach((sp, i) => {
      if (!sp) return
      const a = t * 1.6 + (i / 6) * Math.PI * 2
      const k = (t * 0.7 + i / 6) % 1
      sp.position.set(Math.cos(a) * 0.9, 0.2 + k * 1.5, Math.sin(a) * 0.4 + 0.3)
      sp.scale.setScalar(0.28 * (1 - k * 0.6))
      sp.material.opacity = 0.9 * (1 - k)
    })
  })
  if (!tex) return null
  return (
    <group>
      <sprite ref={halo} position={[0, 0.85, -0.2]}>
        <spriteMaterial map={tex} color="#ff7ad9" transparent depthWrite={false} blending={THREE.AdditiveBlending} />
      </sprite>
      {Array.from({ length: 6 }, (_, i) => (
        <sprite key={i} ref={(el) => void (sparks.current[i] = el)}>
          <spriteMaterial map={tex} color="#ffe27a" transparent depthWrite={false} blending={THREE.AdditiveBlending} />
        </sprite>
      ))}
    </group>
  )
}

export default function Creature({ id, position, dir, hurt, attacking, defeated, enterKey, spin, back, evolved, mega, megaSprite, charging, chargeKind = 'mega', skipEnter }: CreatureProps) {
  const model = use(loadCharacter(id, back))
  // Mega mà không có hình riêng: dùng dáng Mega tự tạo nếu pet có khai báo
  const style = mega && !megaSprite ? MEGA_STYLES[id] : undefined
  const tint = useMemo(() => (style ? new THREE.Color(style.rim) : null), [style])

  const inst = useMemo(() => {
    const root = clone(model.holder) as THREE.Group
    const materials: { mat: THREE.MeshToonMaterial; base: THREE.Color }[] = []
    root.traverse((o) => {
      const mesh = o as THREE.Mesh
      if (mesh.isMesh) {
        // mỗi bản có vật liệu riêng (màu loé riêng); mesh có thể dùng nhiều vật liệu
        const cloned = (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).map((m) => (m as THREE.MeshToonMaterial).clone())
        mesh.material = Array.isArray(mesh.material) ? cloned : cloned[0]
        for (const mat of cloned) {
          if (style && mesh.userData.noOutline) applyRecolor(mat, style)
          materials.push({ mat, base: mat.emissive.clone() })
        }
      }
    })
    const rimMaterials: THREE.MeshBasicMaterial[] = []
    if (style && model.sprite) {
      const sprites: THREE.Mesh[] = []
      root.traverse((o) => void ((o as THREE.Mesh).isMesh && o.userData.noOutline && sprites.push(o as THREE.Mesh)))
      for (const sp of sprites) rimMaterials.push(...addRim(sp, style.rim))
    }
    // Viền: bản sao mesh có xương, lật mặt và đẩy đỉnh ra theo pháp tuyến → đường viền đậm như tranh vẽ
    const outlineMaterials: THREE.MeshBasicMaterial[] = []
    const skinned: THREE.Mesh[] = []
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !o.userData.noOutline) skinned.push(o as THREE.Mesh)
    })
    root.updateWorldMatrix(true, true)
    for (const m of skinned) {
      // độ dày viền tính theo đơn vị thế giới → đổi sang đơn vị hình học của riêng mesh này (mesh có thể bị scale)
      const ws = new THREE.Vector3()
      m.getWorldScale(ws)
      const width = OUTLINE_WORLD / ws.x
      const mat = new THREE.MeshBasicMaterial({ color: '#1b1020', side: THREE.BackSide })
      mat.onBeforeCompile = (shader) => {
        shader.uniforms.uWidth = { value: width }
        shader.vertexShader = `uniform float uWidth;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  transformed += normalize(normal) * uWidth;')
      }
      let line: THREE.Mesh
      if ((m as THREE.SkinnedMesh).isSkinnedMesh) {
        const sk = m as THREE.SkinnedMesh
        const skl = new THREE.SkinnedMesh(m.geometry, mat)
        skl.bind(sk.skeleton, sk.bindMatrix)
        skl.position.copy(m.position)
        skl.quaternion.copy(m.quaternion)
        skl.scale.copy(m.scale)
        m.parent?.add(skl)
        line = skl
      } else {
        // mesh thường (chuyển động theo node): viền là con của mesh nên đi theo mọi hoạt ảnh
        line = new THREE.Mesh(m.geometry, mat)
        m.add(line)
      }
      line.frustumCulled = false
      outlineMaterials.push(mat)
    }
    const mixer = new THREE.AnimationMixer(root)
    const find = (re: RegExp) => model.clips.find((c) => re.test(c.name))
    const idleClip = find(/idle|wait|stand|breath/i) ?? model.clips[0]
    const action = (clip?: THREE.AnimationClip) => (clip ? mixer.clipAction(clip) : undefined)
    const actions = {
      idle: action(idleClip),
      attack: action(find(/^run$/i) ?? find(/attack|tackle|bite|strike|punch|kick/i)), // Cube Pets: chạy nước rút; model khác: clip tấn công
      hit: action(find(/^gesture-negative$/i) ?? find(/^(hit|damage|hurt)/i)), // lắc đầu / clip bị đánh
      death: undefined as THREE.AnimationAction | undefined, // không có clip ngã: dùng chuyển động tự tạo
    }
    actions.idle?.play()
    return { root, materials, outlineMaterials, rimMaterials, mixer, actions }
  }, [model, style])

  useEffect(
    () => () => {
      inst.mixer.stopAllAction()
    },
    [inst],
  )

  const rig = useRef<THREE.Group>(null)
  const shadow = useRef<THREE.Mesh>(null)
  const t = useRef({ atk: -1, hurt: -1, enter: skipEnter ? ENTER_S : 0, charge: 0, evo: -1, def: -1, phase: Math.random() * 6 })

  // Hoạt ảnh xương một lần rồi quay lại Idle
  useEffect(() => {
    const { mixer, actions } = inst
    const back = (e: { action: THREE.AnimationAction }) => {
      if (e.action !== actions.death) actions.idle?.reset().fadeIn(0.15).play()
    }
    mixer.addEventListener('finished', back as never)
    return () => mixer.removeEventListener('finished', back as never)
  }, [inst])

  /** clip của model rất ngắn (0.25s) nên lặp vài lần cho đủ thời gian nhìn thấy */
  const playOnce = (a?: THREE.AnimationAction, reps = 1) => {
    if (!a) return
    inst.actions.idle?.fadeOut(0.08)
    a.reset().setLoop(THREE.LoopRepeat, reps).fadeIn(0.08).play()
  }

  useEffect(() => {
    if (attacking) {
      t.current.atk = 0
      playOnce(inst.actions.attack, 3)
    }
  }, [attacking]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (hurt) {
      t.current.hurt = 0
      playOnce(inst.actions.hit, 2)
    }
  }, [hurt]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (defeated) {
      t.current.def = 0
      const d = inst.actions.death
      if (d) {
        inst.actions.idle?.fadeOut(0.1)
        d.reset().setLoop(THREE.LoopOnce, 1)
        d.clampWhenFinished = true
        d.fadeIn(0.1).play()
      }
    }
  }, [defeated]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (mega) t.current.evo = 0 // vừa Mega: nháy trắng
  }, [mega]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    t.current.enter = skipEnter ? ENTER_S : 0
    if (evolved) t.current.evo = 0
  }, [enterKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((state, dtRaw) => {
    const dt = Math.min(dtRaw, 1 / 30)
    inst.mixer.update(dt)
    model.update?.(state.clock.elapsedTime)
    const s = t.current
    const g = rig.current
    if (!g) return
    const time = state.clock.elapsedTime + s.phase

    let ox = 0
    let oy = 0
    let sx = 1
    let sy = 1
    let rz = 0
    let flash = 0
    let alpha = 1

    // thở: phồng nhẹ rồi xẹp, nhún theo nhịp
    sy += Math.sin(time * 2.4) * 0.018
    sx -= Math.sin(time * 2.4) * 0.012
    oy += Math.abs(Math.sin(time * 1.2)) * 0.03

    if (s.enter < ENTER_S) {
      s.enter += dt
      const k = clamp01(s.enter / ENTER_S)
      oy += 3.2 * (1 - bounceOut(k))
      sx *= 0.6 + 0.4 * Math.min(1, k * 2)
      sy *= 0.6 + 0.4 * Math.min(1, k * 2)
      alpha = Math.min(alpha, clamp01(k * 4))
    }
    if (s.atk >= 0) {
      s.atk += dt
      const k = s.atk / ATTACK_S
      // lấy đà (lùi, cúi) → vọt (kéo giãn) → chạm (bẹp) → về, hơi nảy
      ox += dir * keyframes(k, [[0, 0], [0.22, -0.3], [0.45, 1.35], [0.58, 1.4], [0.82, -0.08], [1, 0]])
      sx *= keyframes(k, [[0, 1], [0.22, 1.1], [0.45, 0.9], [0.56, 1.14], [0.82, 0.98], [1, 1]])
      sy *= keyframes(k, [[0, 1], [0.22, 0.88], [0.45, 1.12], [0.56, 0.88], [0.82, 1.03], [1, 1]])
      oy += keyframes(k, [[0, 0], [0.45, 0.25], [0.58, 0], [1, 0]])
      if (k >= 1) s.atk = -1
    }
    if (s.hurt >= 0) {
      s.hurt += dt
      const k = s.hurt / HURT_S
      const decay = 1 - k
      ox += -dir * (0.34 * Math.sin(Math.min(1, k * 2.4) * Math.PI * 0.5) * decay + Math.sin(k * 55) * 0.06 * decay)
      rz += -dir * 0.12 * decay
      flash = Math.max(0, 1 - k * 1.6)
      if (k >= 1) s.hurt = -1
    }
    if (s.evo >= 0) {
      // tiến hóa: trắng xóa rồi hiện dần hình mới, hơi phình ra
      s.evo += dt
      const k = clamp01(s.evo / 1.1)
      flash = Math.max(flash, 1 - k)
      oy += 0.25 * (1 - k) * (1 - k) // hình mới hạ dần xuống bục (nối tiếp lúc gồng được nhấc lên)
      sx *= 1 + Math.sin(k * Math.PI) * 0.18
      sy *= 1 + Math.sin(k * Math.PI) * 0.18
      if (k >= 1) s.evo = -1
    }
    if (s.def >= 0) {
      s.def += dt
      const k = clamp01(s.def / DEFEAT_S)
      const e = k * k
      rz += -dir * e * 1.35
      oy += -e * 0.55 + Math.sin(k * Math.PI) * 0.25
      sx *= 1 - 0.45 * e
      sy *= 1 - 0.45 * e
      alpha = Math.min(alpha, 1 - e)
      flash = Math.max(flash, 1 - k * 3)
    }

    // gồng năng lượng trước khi Mega: rung và trắng dần
    if (charging && chargeKind === 'evo') {
      // tiến hóa thường: trắng thành bóng sáng, phình-co theo nhịp tim nhanh dần, hơi nhấc lên khỏi bục
      s.charge += dt
      const k = clamp01(s.charge / 1.5)
      flash = Math.max(flash, Math.min(1.6, k * 2.2))
      const beat = Math.sin(s.charge * s.charge * 9 + s.charge * 6)
      const pulse = 1 + beat * 0.1 * k
      sx *= pulse
      sy *= 1 + beat * 0.13 * k
      oy += k * k * 0.25
    } else if (charging) {
      s.charge += dt
      const k = clamp01(s.charge / 1.2)
      flash = Math.max(flash, k * k * 1.1)
      ox += Math.sin(s.charge * 48) * 0.03 * k
      const pulse = 1 + Math.sin(s.charge * 14) * 0.03 * k
      sx *= pulse
      sy *= pulse
    } else s.charge = 0
    // Mega: to hơn, tỏa sáng nhịp thở màu hồng tím
    const glow = mega ? (0.16 + 0.1 * Math.sin(time * 4)) * (megaSprite ? 1 : style ? 0.25 : 2.4) : 0
    if (mega) {
      // không có hình Mega riêng: phình to hơn để thấy khác biệt (dáng tự tạo đã đổi màu nên chỉ to vừa phải)
      const big = megaSprite ? 1 : style ? 1.12 : 1.24
      sx *= big
      sy *= big
    }
    g.position.set(ox, oy, 0)
    g.scale.set(sx, sy, sx)
    g.rotation.z = rz
    if (spin && !model.sprite) g.rotation.y = Math.sin(time * 0.9) * 0.75 // lắc qua lại, luôn thấy mặt
    for (const { mat, base } of inst.materials) {
      if (tint) mat.emissive.setRGB(base.r + flash + glow * tint.r, base.g + flash * 0.1 + glow * tint.g, base.b + flash * 0.1 + glow * tint.b)
      else mat.emissive.setRGB(base.r + flash + glow * 0.9, base.g + flash * 0.1 + glow * 0.3, base.b + flash * 0.1 + glow * 0.8)
      mat.transparent = alpha < 1
      mat.opacity = alpha
    }
    inst.rimMaterials.forEach((m, i) => {
      m.opacity = alpha * (i ? 0.35 + 0.15 * Math.sin(time * 3) : 0.75 + 0.2 * Math.sin(time * 4))
    })
    for (const m of inst.outlineMaterials) {
      m.transparent = alpha < 1
      m.opacity = alpha
    }
    if (shadow.current) {
      const sh = shadow.current
      sh.scale.setScalar(1 + (sx - 1) * 0.5 + Math.max(0, -oy) * 0.4)
      ;(sh.material as THREE.MeshBasicMaterial).opacity = 0.42 * alpha * Math.max(0.35, 1 - oy * 0.45)
    }
  })

  return (
    <group position={position} rotation={[0, model.sprite ? 0 : dir * FACE, 0]}>
      <mesh ref={shadow} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} renderOrder={-1}>
        <circleGeometry args={[0.85, 24]} />
        <meshBasicMaterial color="#000" transparent opacity={0.42} depthWrite={false} />
      </mesh>
      {evolved && <EvolveFx />}
      {mega && (style ? <StyledMegaAura style={style} /> : <MegaAura />)}
      <group ref={rig}>
        {/* ảnh 2D vốn nhìn về bên trái: bên trái màn hình (dir = 1) lật lại để hai bên quay mặt vào nhau */}
        <group rotation={[0, model.sprite && dir === 1 ? Math.PI : 0, 0]}>
          <primitive object={inst.root} />
        </group>
      </group>
    </group>
  )
}
