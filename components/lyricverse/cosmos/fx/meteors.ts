import * as THREE from 'three'
import { createRng } from '@/lib/lyricverse/rng'

interface Meteor {
  mesh: THREE.Mesh
  material: THREE.MeshBasicMaterial
  velocity: THREE.Vector3
  age: number
  life: number
  active: boolean
}

/** Pooled meteors with random streaks, plus occasional short showers. */
export class MeteorSystem {
  readonly group = new THREE.Group()

  private readonly meteors: Meteor[] = []
  private readonly geometry = new THREE.PlaneGeometry(1, 0.035)
  private readonly rng = createRng(0x3e7e0)
  private nextSpawn = 2
  private nextShower = 40
  private showerUntil = -1

  constructor(capacity: number, color: string) {
    // The head sits at the origin and the trail extends behind it, so rotation points the streak along its motion.
    this.geometry.translate(-0.5, 0, 0)
    for (let i = 0; i < capacity; i++) {
      const material = new THREE.MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const mesh = new THREE.Mesh(this.geometry, material)
      mesh.visible = false
      this.group.add(mesh)
      this.meteors.push({ mesh, material, velocity: new THREE.Vector3(), age: 0, life: 1, active: false })
    }
  }

  update(elapsed: number, dt: number, enabled: boolean) {
    if (enabled) {
      if (elapsed >= this.nextShower) {
        this.showerUntil = elapsed + 7
        this.nextShower = elapsed + 45 + this.rng() * 35
      }
      if (elapsed >= this.nextSpawn) {
        this.spawn()
        const showering = elapsed < this.showerUntil
        this.nextSpawn = elapsed + (showering ? 0.22 + this.rng() * 0.3 : 2.8 + this.rng() * 5.5)
      }
    }

    for (const meteor of this.meteors) {
      if (!meteor.active) continue
      meteor.age += dt
      if (meteor.age >= meteor.life) {
        meteor.active = false
        meteor.mesh.visible = false
        continue
      }
      meteor.mesh.position.addScaledVector(meteor.velocity, dt)
      meteor.material.opacity = Math.sin((meteor.age / meteor.life) * Math.PI) * 0.9
    }
  }

  dispose() {
    this.geometry.dispose()
    for (const meteor of this.meteors) meteor.material.dispose()
  }

  private spawn() {
    const meteor = this.meteors.find((candidate) => !candidate.active)
    if (!meteor) return

    const angle = -0.28 - this.rng() * 0.42
    const speed = 14 + this.rng() * 12
    meteor.velocity.set(Math.cos(angle) * speed, Math.sin(angle) * speed, 0)
    meteor.mesh.position.set(-16 + this.rng() * 26, 5 + this.rng() * 6, -10 - this.rng() * 12)
    meteor.mesh.rotation.z = angle
    meteor.mesh.scale.set(1.4 + this.rng() * 1.8, 1, 1)
    meteor.age = 0
    meteor.life = 0.9 + this.rng() * 0.8
    meteor.active = true
    meteor.mesh.visible = true
  }
}
