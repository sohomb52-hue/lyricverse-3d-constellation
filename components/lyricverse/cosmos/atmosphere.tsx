'use client'

import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import * as THREE from 'three'
import type { Palette } from '@/lib/lyricverse/constellation/palettes'
import { createRng } from '@/lib/lyricverse/rng'
import { MeteorSystem } from './fx/meteors'
import { AURORA_FRAGMENT, AURORA_VERTEX, NEBULA_FRAGMENT, PASS_VERTEX } from './shaders'

const NEBULA_PLANES: { position: [number, number, number]; scale: [number, number, number] }[] = [
  { position: [-6, 4, -34], scale: [90, 56, 1] },
  { position: [10, -6, -40], scale: [110, 70, 1] },
  { position: [2, 10, -48], scale: [120, 80, 1] },
]

const AURORA_RIBBONS = [
  { y: 8, z: -18, phase: 0, tilt: -0.06 },
  { y: 10.5, z: -24, phase: 2.1, tilt: 0.04 },
]

export function Dust({ count, palette }: { count: number; palette: Palette }) {
  const group = useRef<THREE.Group>(null)

  const geometry = useMemo(() => {
    const rng = createRng(0xd057)
    const positions = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (rng() * 2 - 1) * 36
      positions[i * 3 + 1] = (rng() * 2 - 1) * 22
      positions[i * 3 + 2] = -48 + rng() * 56
    }
    const dustGeometry = new THREE.BufferGeometry()
    dustGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return dustGeometry
  }, [count])

  const material = useMemo(
    () =>
      new THREE.PointsMaterial({
        color: palette.dust,
        size: 0.085,
        sizeAttenuation: true,
        transparent: true,
        opacity: 0.75,
        depthWrite: false,
      }),
    [palette.dust],
  )

  useEffect(() => () => geometry.dispose(), [geometry])
  useEffect(() => () => material.dispose(), [material])

  useFrame((state) => {
    if (group.current) group.current.rotation.y = state.clock.elapsedTime * 0.006
  })

  return (
    <group ref={group}>
      <points geometry={geometry} material={material} frustumCulled={false} />
    </group>
  )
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
      material.uniforms.uOpacity.value = 0.42 * intensity * (1 - index * 0.22)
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
        <meshStandardMaterial color={palette.planet} roughness={0.9} />
      </mesh>
      <mesh position={[11, -5, -30]} rotation={[1.15, 0.25, 0.2]} scale={6.8}>
        <torusGeometry args={[1, 0.02, 10, 180]} />
        <meshBasicMaterial color={palette.ring} transparent opacity={0.35} depthWrite={false} />
      </mesh>
      {glass && (
        <>
          <mesh ref={orbA} position={[-8, 3.2, -14]} scale={1.1}>
            <sphereGeometry args={[1, 48, 48]} />
            <meshPhysicalMaterial color={palette.glass} transmission={1} roughness={0.08} thickness={0.6} ior={1.35} />
          </mesh>
          <mesh ref={orbB} position={[6, -4.6, -10]} scale={0.8}>
            <sphereGeometry args={[1, 48, 48]} />
            <meshPhysicalMaterial color={palette.glass} transmission={1} roughness={0.08} thickness={0.6} ior={1.35} />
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
