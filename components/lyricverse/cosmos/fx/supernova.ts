import * as THREE from 'three'
import { createRng } from '@/lib/lyricverse/rng'

const LIFETIME = 2.8
const RING_COUNT = 3
const RING_DELAY = 0.22

/** Pooled particle burst with staggered luminous rings. One burst runs at a time. */
export class SupernovaSystem {
  readonly group = new THREE.Group()

  private readonly count: number
  private readonly positions: Float32Array
  private readonly velocities: Float32Array
  private readonly colors: Float32Array
  private readonly geometry = new THREE.BufferGeometry()
  private readonly particleMaterial: THREE.PointsMaterial
  private readonly ringGeometry = new THREE.RingGeometry(0.9, 1, 96)
  private readonly rings: { mesh: THREE.Mesh; material: THREE.MeshBasicMaterial }[] = []
  private readonly rng = createRng(0x5a7e)
  private readonly origin = new THREE.Vector3()
  private age = LIFETIME

  constructor(count: number) {
    this.count = count
    this.positions = new Float32Array(count * 3)
    this.velocities = new Float32Array(count * 3)
    this.colors = new Float32Array(count * 3)

    const positionAttribute = new THREE.BufferAttribute(this.positions, 3)
    positionAttribute.setUsage(THREE.DynamicDrawUsage)
    this.geometry.setAttribute('position', positionAttribute)
    this.geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3))

    this.particleMaterial = new THREE.PointsMaterial({
      size: 0.13,
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      sizeAttenuation: true,
    })
    const points = new THREE.Points(this.geometry, this.particleMaterial)
    points.frustumCulled = false
    this.group.add(points)

    for (let i = 0; i < RING_COUNT; i++) {
      const material = new THREE.MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      })
      const mesh = new THREE.Mesh(this.ringGeometry, material)
      mesh.visible = false
      this.group.add(mesh)
      this.rings.push({ mesh, material })
    }
  }

  trigger(origin: THREE.Vector3, palette: readonly string[], ringColor: string, strength: number) {
    this.origin.copy(origin)
    this.age = 0
    const shades = palette.map((hex) => new THREE.Color(hex))

    for (let i = 0; i < this.count; i++) {
      const o = i * 3
      const z = this.rng() * 2 - 1
      const theta = this.rng() * Math.PI * 2
      const radial = Math.sqrt(1 - z * z)
      const speed = (2.5 + this.rng() * 7) * strength

      this.positions[o] = origin.x
      this.positions[o + 1] = origin.y
      this.positions[o + 2] = origin.z
      this.velocities[o] = Math.cos(theta) * radial * speed
      this.velocities[o + 1] = Math.sin(theta) * radial * speed
      this.velocities[o + 2] = z * speed

      const shade = shades[Math.floor(this.rng() * shades.length)]
      this.colors[o] = shade.r
      this.colors[o + 1] = shade.g
      this.colors[o + 2] = shade.b
    }

    this.geometry.attributes.position.needsUpdate = true
    this.geometry.attributes.color.needsUpdate = true
    this.particleMaterial.opacity = 1

    for (const { mesh, material } of this.rings) {
      material.color.set(ringColor)
      material.opacity = 0
      mesh.position.copy(this.origin)
      mesh.visible = false
    }
  }

  update(dt: number) {
    if (this.age >= LIFETIME) return
    this.age = Math.min(LIFETIME, this.age + dt)

    const damping = Math.exp(-dt * 1.5)
    for (let i = 0; i < this.count; i++) {
      const o = i * 3
      this.velocities[o] *= damping
      this.velocities[o + 1] *= damping
      this.velocities[o + 2] *= damping
      this.positions[o] += this.velocities[o] * dt
      this.positions[o + 1] += this.velocities[o + 1] * dt
      this.positions[o + 2] += this.velocities[o + 2] * dt
    }
    this.geometry.attributes.position.needsUpdate = true

    const life = this.age / LIFETIME
    this.particleMaterial.opacity = (1 - life) ** 1.5

    this.rings.forEach(({ mesh, material }, index) => {
      const ringAge = this.age - index * RING_DELAY
      mesh.visible = ringAge > 0
      if (!mesh.visible) return
      mesh.scale.setScalar(1 + ringAge * 4.5)
      material.opacity = Math.max(0, 1 - ringAge / 1.9) * 0.7
    })
  }

  dispose() {
    this.geometry.dispose()
    this.particleMaterial.dispose()
    this.ringGeometry.dispose()
    for (const { material } of this.rings) material.dispose()
  }
}
