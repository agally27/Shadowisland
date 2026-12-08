import * as THREE from 'three';
import type { PhysicsWorld } from '../core/PhysicsWorld';
import type { EventBus } from '../core/EventBus';
import type { GameEvents } from '../core/GameEvents';
import type { MaterialLibrary } from '../rendering/MaterialLibrary';
import type { QualityPreset } from '../config/quality';
import type { World } from '../world/World';
import type { AISystem } from '../ai/AISystem';
import type { InteractionSystem, Interactable } from './InteractionSystem';
import type { Inventory } from './Inventory';
import { FORTRESS_CAMERAS, FORTRESS_GUARDS, FORTRESS_SEARCHLIGHTS, PRIMARY_SEARCHLIGHTS } from '../config/world/fortressLayout';
import { createSoldier } from '../characters/ProceduralSoldier';
import { Guard } from '../ai/Guard';
import { Searchlight } from '../ai/Searchlight';
import { SecurityCamera } from '../ai/SecurityCamera';
import { DoorController } from './DoorController';
import { lightConeGeometry } from '../rendering/geometry';

export interface SectorDeps {
  scene: THREE.Scene;
  physics: PhysicsWorld;
  materials: MaterialLibrary;
  quality: QualityPreset;
  world: World;
  ai: AISystem;
  interactions: InteractionSystem;
  inventory: Inventory;
  events: EventBus<GameEvents>;
  playerPosition: () => THREE.Vector3;
}

/** Intel document pickup on the command-post desk (optional). */
class IntelPickup implements Interactable {
  readonly id = 'intel:garrison-orders';
  readonly position: THREE.Vector3;
  enabled = true;
  range = 1.9;
  readonly mesh: THREE.Group;
  private t = 0;

  constructor(anchor: THREE.Object3D, materials: MaterialLibrary, private readonly inventory: Inventory) {
    this.position = anchor.getWorldPosition(new THREE.Vector3());
    this.mesh = new THREE.Group();
    const folder = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.025, 0.24), materials.get('paper'));
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.027, 0.04), materials.get('redBeacon'));
    stripe.position.z = -0.07;
    this.mesh.add(folder, stripe);
    this.mesh.position.copy(this.position);
    this.mesh.rotation.y = 0.3;
    this.mesh.userData['dynamic'] = true;
  }

  prompt(): string {
    return 'Take garrison orders';
  }

  interact(): void {
    this.inventory.add({
      id: 'garrison-orders',
      name: 'Garrison Orders',
      description: 'Standing orders: patrol timings, sentry posts and the relief schedule.',
    });
    this.setTaken(true);
  }

  setTaken(taken: boolean): void {
    this.enabled = !taken;
    this.mesh.visible = !taken;
  }

  update(dt: number): void {
    this.t += dt;
    this.mesh.position.y = this.position.y + 0.02 + Math.sin(this.t * 2) * 0.004;
  }
}

/**
 * The breaker board beside the fortress generator. Throwing the breakers
 * kills base power: searchlights, floodlights and lamps go dark (torches keep
 * burning). One-shot; restored from checkpoints via `setCut`.
 */
export class BreakerBoard implements Interactable {
  static readonly ID = 'sabotage:genset';
  readonly id = BreakerBoard.ID;
  readonly position: THREE.Vector3;
  /** Where an operative stands to reach the breakers. */
  readonly stand: THREE.Vector3;
  enabled = true;
  range = 2.2;
  onCut: ((live: boolean) => void) | null = null;

  constructor(anchor: THREE.Object3D, stand: THREE.Object3D) {
    this.position = anchor.getWorldPosition(new THREE.Vector3());
    this.stand = stand.getWorldPosition(new THREE.Vector3());
  }

  get cut(): boolean {
    return !this.enabled;
  }

  prompt(): string {
    return 'Sabotage generator';
  }

  interact(): void {
    this.enabled = false;
    this.onCut?.(true);
  }

  setCut(cut: boolean): void {
    if (cut === !this.enabled) return;
    this.enabled = !cut;
    this.onCut?.(false);
  }
}

/**
 * Instantiates the dynamic gameplay content of the fortress from
 * config: guards, searchlights, cameras, doors and the mission pickup.
 */
export class FortressSector {
  readonly doors: DoorController[] = [];
  intel: IntelPickup | null = null;
  breaker: BreakerBoard | null = null;
  /** Real spotlights on floodlight masts / light towers (count set by quality). */
  readonly industrialLights: THREE.SpotLight[] = [];
  /** Rifle-mounted torch beams on guards (visible after dark). */
  readonly torches: THREE.Object3D[] = [];

  constructor(deps: SectorDeps) {
    const { scene, physics, materials, world, ai, quality } = deps;
    const zone = world.playableZone;
    const origin = new THREE.Vector2(zone.x, zone.z);

    const torchMat = materials.lightCone().clone();
    (torchMat.uniforms['uColor']!.value as THREE.Color).set(0xdfeaff);
    torchMat.uniforms['uIntensity']!.value = 0.32;
    const torchGeo = lightConeGeometry(16, 2.6, 0.03, 14);
    for (const placement of FORTRESS_GUARDS) {
      const visual = createSoldier(materials, 'guard');
      scene.add(visual.root);
      if (visual.muzzle) {
        // Torch beam along the rifle (-Z); the cone geometry points down -Y.
        const torch = new THREE.Group();
        const beam = new THREE.Mesh(torchGeo, torchMat);
        beam.rotation.x = Math.PI / 2;
        beam.renderOrder = 6;
        beam.frustumCulled = false;
        const lens = new THREE.Mesh(new THREE.CircleGeometry(0.018, 8), materials.get('floodLens'));
        lens.rotation.y = Math.PI;
        torch.add(beam, lens);
        visual.muzzle.add(torch);
        this.torches.push(torch);
      }
      ai.guards.push(new Guard(placement, origin, visual, physics, ai.sharedController, world.groundHeight));
    }

    // Tower searchlights: only the primary ones get a real spotlight (the rest
    // are beam + ground-pool only) to bound light cost.
    for (const cfg of FORTRESS_SEARCHLIGHTS) {
      const realSpot = quality.dynamicSpotLights && PRIMARY_SEARCHLIGHTS.includes(cfg.id);
      const mount = world.structures.get(cfg.towerId)?.anchors['searchlight'];
      if (!mount) {
        console.warn(`[Sector] searchlight ${cfg.id}: tower ${cfg.towerId} not found`);
        continue;
      }
      ai.searchlights.push(new Searchlight(cfg, mount, materials, physics, realSpot, scene, quality.beamDetail));
    }

    for (const cfg of FORTRESS_CAMERAS) {
      const cam = new SecurityCamera(cfg, origin, world.groundHeight(zone.x + cfg.x, zone.z + cfg.z), materials, physics);
      scene.add(cam.root);
      ai.cameras.push(cam);
    }

    for (const structure of world.structures.values()) {
      for (const door of structure.doors) {
        const ctrl = new DoorController(
          door,
          physics,
          (center) => deps.playerPosition().distanceTo(center) < 0.95 || ai.guards.some((g) => g.position.distanceTo(center) < 0.95),
          () => deps.events.emit('mission:message', { text: 'Something is blocking the door.', tone: 'warning' }),
        );
        this.doors.push(ctrl);
        deps.interactions.register(ctrl);
      }
    }

    // Industrial lighting: the highest-impact masts get real (shadowless) spots.
    const centre = new THREE.Vector3(zone.x, 0, zone.z);
    const mounts = [...world.structures.values()]
      .filter((st) => (st.placement.type === 'floodMast' || st.placement.type === 'lightTrailer') && st.anchors['lamp'])
      .map((st) => st.anchors['lamp']!.getWorldPosition(new THREE.Vector3()))
      .sort((a, b) => a.distanceTo(centre) - b.distanceTo(centre))
      .slice(0, quality.industrialLights);
    for (const pos of mounts) {
      const spot = new THREE.SpotLight(0xffe2c0, 0, 48, 0.95, 0.65, 1.4);
      spot.position.copy(pos);
      spot.target.position.set(pos.x, pos.y - 20, pos.z + 0.01);
      spot.castShadow = false;
      scene.add(spot, spot.target);
      this.industrialLights.push(spot);
    }

    const office = world.structures.get('command-post');
    const intelAnchor = office?.anchors['intel'];
    if (intelAnchor) {
      this.intel = new IntelPickup(intelAnchor, materials, deps.inventory);
      scene.add(this.intel.mesh);
      deps.interactions.register(this.intel);
    }
    const genset = world.structures.get('genset');
    const breakerAnchor = genset?.anchors['breaker'];
    const standAnchor = genset?.anchors['breakerStand'];
    if (breakerAnchor && standAnchor) {
      this.breaker = new BreakerBoard(breakerAnchor, standAnchor);
      deps.interactions.register(this.breaker);
    }
    const lightAnchor = office?.anchors['interiorLight'];
    if (lightAnchor && quality.dynamicSpotLights) {
      const light = new THREE.PointLight(0xffd8a8, 6, 14, 2);
      lightAnchor.add(light);
    }
  }

  /** Guards switch rifle torches on after dark. */
  setTorches(on: boolean): void {
    for (const t of this.torches) t.visible = on;
  }

  /** Apply the current time-of-day's industrial light level (0 = off). */
  setIndustrialLightLevel(level: number): void {
    for (const l of this.industrialLights) l.intensity = 260 * level;
  }

  /** Ids of consumed one-shot interactables (for checkpoints). */
  consumed(): string[] {
    const out: string[] = [];
    if (this.intel && !this.intel.enabled) out.push(this.intel.id);
    if (this.breaker?.cut) out.push(this.breaker.id);
    return out;
  }

  restore(consumed: readonly string[]): void {
    this.intel?.setTaken(consumed.includes('intel:garrison-orders'));
    this.breaker?.setCut(consumed.includes(BreakerBoard.ID));
    for (const d of this.doors) d.setOpen(false);
  }

  update(dt: number): void {
    for (const d of this.doors) d.update(dt);
    this.intel?.update(dt);
  }
}
