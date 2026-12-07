'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Palette } from '@/lib/lyricverse/constellation/palettes'
import { createRng } from '@/lib/lyricverse/rng'
import { MeteorSystem } from './fx/meteors'
import {
  AURORA_FRAGMENT,
  AURORA_VERTEX,
  LIGHT_WAVE_FRAGMENT,
  NEBULA_FRAGMENT,
  PASS_VERTEX,
  STARFIELD_FRAGMENT,
  STARFIELD_VERTEX,
} from './shaders'

const NEBULA_PLANES: { position: [number, number, number]; scale: [number, number, number] }[] = [
  { position: [-6, 4, -34], scale: [92, 58, 1] },
  { position: [10, -6, -42], scale: [112, 72, 1] },
  { position: [2, 10, -50], scale: [125, 84, 1] },
]

const AURORA_RIBBONS = [
  { y: 8, z: -18, phase: 0, tilt: -0.06 },
  { y: 10.5, z: -24, phase: 2.1, tilt: 0.04 },
]

/**
 * Multi-layer procedural starfield and subtle cosmic dust particles.
 * Animates independently of audio playback so the cosmos stays alive even when paused.
 */
export function Starfield({
  count,
  palette,
  reduceMotion,
  pixelRatio,
}: {
  count: number
  palette: Palette
  reduceMotion: boolean
  pixelRatio: number
}) {
  const group = useRef<THREE.Group>(null)

  const geometry = useMemo(() => {
    const rng = createRng(0xd057)
    const positions = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    const speeds = new Float32Array(count)
    const tints = new Float32Array(count * 3)

    const dustColor = new THREE.Color(palette.dust)
    const accentColor = new THREE.Color(palette.accent)
    const violetColor = new THREE.Color(palette.nebula[1] || palette.accent)
    const scratch = new THREE.Color()

    for (let i = 0; i < count; i++) {
      const layer = i % 3
      const depthSpread = layer === 0 ? 52 : layer === 1 ? 82 : 120
      const radiusX = layer === 0 ? 34 : layer === 1 ? 52 : 76
      const radiusY = layer === 0 ? 22 : layer === 1 ? 34 : 48

      positions[i * 3] = (rng() * 2 - 1) * radiusX
      positions[i * 3 + 1] = (rng() * 2 - 1) * radiusY
      positions[i * 3 + 2] = 10 - rng() * depthSpread

      sizes[i] = (layer === 0 ? 1.7 : layer === 1 ? 1.25 : 0.9) * (0.65 + rng() * 1.15)
      phases[i] = rng() * Math.PI * 2
      speeds[i] = 0.5 + rng() * 1.3

      const mixFactor = rng()
      if (mixFactor < 0.65) {
        scratch.copy(dustColor)
      } else if (mixFactor < 0.88) {
        scratch.copy(dustColor).lerp(accentColor, 0.55)
      } else {
        scratch.copy(dustColor).lerp(violetColor, 0.45)
      }
      tints[i * 3] = scratch.r
      tints[i * 3 + 1] = scratch.g
      tints[i * 3 + 2] = scratch.b
    }

    const starGeometry = new THREE.BufferGeometry()
    starGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    starGeometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    starGeometry.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    starGeometry.setAttribute('aSpeed', new THREE.BufferAttribute(speeds, 1))
    starGeometry.setAttribute('aTint', new THREE.BufferAttribute(tints, 3))
    return starGeometry
  }, [count, palette.dust, palette.accent, palette.nebula])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uPixelRatio: { value: pixelRatio },
          uMotion: { value: reduceMotion ? 0.15 : 1 },
        },
        vertexShader: STARFIELD_VERTEX,
        fragmentShader: STARFIELD_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [pixelRatio, reduceMotion],
  )

  useEffect(() => {
    material.uniforms.uPixelRatio.value = pixelRatio
    material.uniforms.uMotion.value = reduceMotion ? 0.15 : 1
  }, [material, pixelRatio, reduceMotion])

  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime
    material.uniforms.uTime.value = elapsed
    if (group.current) {
      group.current.rotation.y = elapsed * (reduceMotion ? 0.002 : 0.009)
      group.current.rotation.x = Math.sin(elapsed * 0.015) * (reduceMotion ? 0.005 : 0.025)
    }
  })

  return (
    <group ref={group}>
      <points geometry={geometry} material={material} frustumCulled={false} />
    </group>
  )
}

export function Dust({ count, palette }: { count: number; palette: Palette }) {
  return <Starfield count={count} palette={palette} reduceMotion={false} pixelRatio={1.5} />
}

export function Nebula({ palette, layers, intensity }: { palette: Palette; layers: number; intensity: number }) {
  const materials = useMemo(
    () =>
      NEBULA_PLANES.map(
        (_, index) =>
          new THREE.ShaderMaterial({
            uniforms: {
              uTime: { value: 0 },
              uSeed: { value: index * 7.31 },
              uOpacity: { value: 0 },
              uA: { value: new THREE.Color() },
              uB: { value: new THREE.Color() },
              uC: { value: new THREE.Color() },
            },
            vertexShader: PASS_VERTEX,
            fragmentShader: NEBULA_FRAGMENT,
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          }),
      ),
    [],
  )

  useEffect(() => {
    materials.forEach((material) => {
      material.uniforms.uA.value.set(palette.nebula[0])
      material.uniforms.uB.value.set(palette.nebula[1])
      material.uniforms.uC.value.set(palette.nebula[2])
    })
  }, [materials, palette])

  useEffect(() => () => materials.forEach((material) => material.dispose()), [materials])

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime
    materials.forEach((material, index) => {
      material.uniforms.uTime.value = elapsed
      material.uniforms.uOpacity.value = 0.44 * intensity * (1 - index * 0.22)
    })
  })

  return (
    <group renderOrder={-10}>
      {NEBULA_PLANES.slice(0, layers).map((plane, index) => (
        <mesh key={index} position={plane.position} scale={plane.scale}>
          <planeGeometry args={[1, 1]} />
          <primitive object={materials[index]} attach="material" />
        </mesh>
      ))}
    </group>
  )
}

export function LightWaves({ palette, intensity }: { palette: Palette; intensity: number }) {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 0 },
          uColor: { value: new THREE.Color(palette.accent) },
        },
        vertexShader: PASS_VERTEX,
        fragmentShader: LIGHT_WAVE_FRAGMENT,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    [],
  )

  useEffect(() => {
    material.uniforms.uColor.value.set(palette.accent)
  }, [material, palette.accent])

  useEffect(() => () => material.dispose(), [material])

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime
    material.uniforms.uOpacity.value = 0.08 * intensity
  })

  return (
    <mesh position={[0, 0, -28]} scale={[54, 54, 1]} renderOrder={-9}>
      <planeGeometry args={[1, 1]} />
      <primitive object={material} attach="material" />
    </mesh>
  )
}

export function Aurora({ palette, intensity }: { palette: Palette; intensity: number }) {
  const geometry = useMemo(() => new THREE.PlaneGeometry(90, 12, 160, 8), [])
  const materials = useMemo(
    () =>
      AURORA_RIBBONS.map(
        (ribbon) =>
          new THREE.ShaderMaterial({
            uniforms: {
              uTime: { value: 0 },
              uPhase: { value: ribbon.phase },
              uOpacity: { value: 0 },
              uA: { value: new THREE.Color() },
              uB: { value: new THREE.Color() },
            },
            vertexShader: AURORA_VERTEX,
            fragmentShader: AURORA_FRAGMENT,
            transparent: true,
            depthWrite: false,
            side: THREE.DoubleSide,
            blending: THREE.AdditiveBlending,
          }),
      ),
    [],
  )

  useEffect(() => {
    materials.forEach((material) => {
      material.uniforms.uA.value.set(palette.aurora[0])
      material.uniforms.uB.value.set(palette.aurora[1])
    })
  }, [materials, palette])

  useEffect(
    () => () => {
      geometry.dispose()
      materials.forEach((material) => material.dispose())
    },
    [geometry, materials],
  )

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime
    materials.forEach((material) => {
      material.uniforms.uTime.value = elapsed
      material.uniforms.uOpacity.value = 0.5 * intensity
    })
  })

  return (
    <group>
      {AURORA_RIBBONS.map((ribbon, index) => (
        <mesh
          key={index}
          geometry={geometry}
          material={materials[index]}
          position={[0, ribbon.y, ribbon.z]}
          rotation={[0, 0, ribbon.tilt]}
        />
      ))}
    </group>
  )
}

export function FloatingObjects({ palette, glass }: { palette: Palette; glass: boolean }) {
  const planet = useRef<THREE.Mesh>(null)
  const orbA = useRef<THREE.Mesh>(null)
  const orbB = useRef<THREE.Mesh>(null)

  useFrame((state) => {
    const elapsed = state.clock.elapsedTime
    if (planet.current) planet.current.rotation.y = elapsed * 0.04
    if (orbA.current) orbA.current.position.y = 3.2 + Math.sin(elapsed * 0.35) * 0.5
    if (orbB.current) orbB.current.position.y = -4.6 + Math.sin(elapsed * 0.27 + 1.3) * 0.45
  })

  return (
    <group>
      <mesh ref={planet} position={[11, -5, -30]} scale={4}>
        <sphereGeometry args={[1, 48, 48]} />
        <meshStandardMaterial color={palette.planet} roughness={0.85} metalness={0.12} />
      </mesh>
      <mesh position={[11, -5, -30]} rotation={[1.15, 0.25, 0.2]} scale={6.8}>
        <torusGeometry args={[1, 0.02, 10, 180]} />
        <meshBasicMaterial color={palette.ring} transparent opacity={0.35} depthWrite={false} />
      </mesh>
      {glass && (
        <>
          <mesh ref={orbA} position={[-8, 3.2, -14]} scale={1.1}>
            <sphereGeometry args={[1, 48, 48]} />
            <meshPhysicalMaterial
              color={palette.glass}
              transmission={0.92}
              roughness={0.08}
              thickness={0.6}
              ior={1.35}
              transparent
              opacity={0.9}
            />
          </mesh>
          <mesh ref={orbB} position={[6, -4.6, -10]} scale={0.8}>
            <sphereGeometry args={[1, 48, 48]} />
            <meshPhysicalMaterial
              color={palette.glass}
              transmission={0.92}
              roughness={0.08}
              thickness={0.6}
              ior={1.35}
              transparent
              opacity={0.9}
            />
          </mesh>
        </>
      )}
    </group>
  )
}

export function ShootingStars({ palette, capacity, enabled }: { palette: Palette; capacity: number; enabled: boolean }) {
  const system = useMemo(() => new MeteorSystem(capacity, palette.shooting), [capacity, palette.shooting])
  useEffect(() => () => system.dispose(), [system])

  useFrame((state, delta) => {
    system.update(state.clock.elapsedTime, Math.min(delta, 0.05), enabled)
  })

  return <primitive object={system.group} />
}
