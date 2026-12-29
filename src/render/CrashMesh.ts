import * as THREE from 'three';
import type { Train } from '../core/vehicles/TrainSystem';
import type { TerrainGrid } from '../core/world/TerrainGrid';
import type { TunnelGrid } from '../core/world/TunnelGrid';

interface HeightMapping {
  offset: number;
  scale: number;
}

interface SmokePuff {
  mesh: THREE.Mesh;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
  startScale: number;
}

const DEFAULT_HEIGHT_SCALE = 0.35;
const calibrationRaycaster = new THREE.Raycaster();
const downVector = new THREE.Vector3(0, -1, 0);
const rayOrigin = new THREE.Vector3();

export class CrashMesh {
  public readonly group = new THREE.Group();
  private readonly flamesGroup = new THREE.Group();
  private readonly smokeGroup = new THREE.Group();
  private readonly puffs: SmokePuff[] = [];
  private readonly surfaceScaleCache = new WeakMap<THREE.Object3D, HeightMapping>();
  private spawnAccum = 0;
  private pulseTime = 0;

  private readonly flameGeo = new THREE.ConeGeometry(0.16, 0.38, 5);
  private readonly coreGeo = new THREE.BoxGeometry(0.22, 0.18, 0.22);
  private readonly puffGeo = new THREE.DodecahedronGeometry(0.16, 0);

  private readonly outerFlameMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  private readonly innerFlameMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
  private readonly darkSmokeMat = new THREE.MeshLambertMaterial({ color: 0x27272a });
  private readonly emberSmokeMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

  constructor() {
    this.group.add(this.flamesGroup, this.smokeGroup);
  }

  public sync(
    trains: readonly Train[],
    dt: number,
    terrain: TerrainGrid,
    terrainSurface?: THREE.Object3D,
    tunnelGrid?: TunnelGrid
  ): void {
    const crashedTrains = trains.filter((tr) => tr.crashed && !tr.inDepot);

    if (crashedTrains.length === 0 && this.puffs.length === 0) {
      if (this.flamesGroup.children.length > 0) {
        this.flamesGroup.clear();
      }
      return;
    }

    const mapping = this.resolveHeightMapping(terrain, terrainSurface);
    this.pulseTime += Math.max(0.016, dt);

    this.flamesGroup.clear();
    for (const tr of crashedTrains) {
      const fireCars = Math.min(tr.cars.length, 3);
      for (let i = 0; i < fireCars; i++) {
        const car = tr.cars[i];
        if (tunnelGrid?.isPoseUnderground(car.x, car.z, car.elev)) continue;

        const worldY = mapping.offset + car.elev * mapping.scale;
        const flicker =
          0.85 + 0.25 * Math.sin(this.pulseTime * 13 + tr.id * 2.1 + i * 1.7);

        const core = new THREE.Mesh(this.coreGeo, this.innerFlameMat);
        core.position.set(car.x, worldY + 0.16, car.z);
        core.rotation.y = this.pulseTime * 2.5 + i;
        core.scale.setScalar(flicker);

        const cone = new THREE.Mesh(this.flameGeo, this.outerFlameMat);
        cone.position.set(car.x, worldY + 0.28, car.z);
        cone.rotation.y = -this.pulseTime * 1.8 + i;
        cone.scale.set(flicker, flicker * 1.15, flicker);

        this.flamesGroup.add(core, cone);
      }
    }

    if (dt <= 0) return;

    if (crashedTrains.length > 0) {
      this.spawnAccum += dt;
      while (this.spawnAccum >= 0.09) {
        this.spawnAccum -= 0.09;
        for (const tr of crashedTrains) {
          if (tr.cars.length === 0) continue;
          const pickIdx = Math.floor(Math.random() * Math.min(tr.cars.length, 4));
          const car = tr.cars[pickIdx];
          if (tunnelGrid?.isPoseUnderground(car.x, car.z, car.elev)) continue;

          const worldY = mapping.offset + car.elev * mapping.scale;
          const isEmber = Math.random() < 0.24;

          const mesh = new THREE.Mesh(
            this.puffGeo,
            isEmber ? this.emberSmokeMat : this.darkSmokeMat
          );
          const jitterX = (Math.random() - 0.5) * 0.22;
          const jitterZ = (Math.random() - 0.5) * 0.22;
          const startScale = isEmber ? 0.45 : 0.75 + Math.random() * 0.35;

          mesh.position.set(car.x + jitterX, worldY + 0.28, car.z + jitterZ);
          mesh.scale.setScalar(startScale);
          this.smokeGroup.add(mesh);

          this.puffs.push({
            mesh,
            vx: (Math.random() - 0.5) * 0.18,
            vy: isEmber ? 1.05 + Math.random() * 0.35 : 0.65 + Math.random() * 0.25,
            vz: (Math.random() - 0.5) * 0.18,
            age: 0,
            maxAge: isEmber ? 0.75 : 1.7 + Math.random() * 0.5,
            startScale
          });
        }
      }
    }

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.maxAge) {
        this.smokeGroup.remove(p.mesh);
        this.puffs.splice(i, 1);
        continue;
      }
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += dt * 1.1;
      p.mesh.rotation.y += dt * 0.9;

      const t = p.age / p.maxAge;
      const scale =
        t < 0.65
          ? p.startScale * (1 + t * 1.1)
          : p.startScale * 1.715 * Math.max(0.05, 1 - (t - 0.65) / 0.35);
      p.mesh.scale.setScalar(scale);
    }
  }

  public clear(): void {
    this.flamesGroup.clear();
    this.smokeGroup.clear();
    this.puffs.length = 0;
    this.spawnAccum = 0;
  }

  private resolveHeightMapping(
    terrain: TerrainGrid,
    terrainSurface?: THREE.Object3D
  ): HeightMapping {
    if (!terrainSurface) {
      return { offset: 0, scale: DEFAULT_HEIGHT_SCALE };
    }
    const cached = this.surfaceScaleCache.get(terrainSurface);
    if (cached) return cached;

    terrainSurface.updateMatrixWorld(true);

    let firstSample: { h: number; y: number } | null = null;
    for (let ty = 1; ty < terrain.height - 1; ty += 2) {
      for (let tx = 1; tx < terrain.width - 1; tx += 2) {
        if (terrain.isWaterTile(tx, ty) || terrain.getSlopeMask(tx, ty) !== 0) {
          continue;
        }
        const h = terrain.getTileMinHeight(tx, ty);
        if (firstSample && firstSample.h === h) continue;

        rayOrigin.set(tx + 0.5, 200, ty + 0.5);
        calibrationRaycaster.set(rayOrigin, downVector);
        const hits = calibrationRaycaster.intersectObject(terrainSurface, false);
        if (hits.length === 0) continue;

        const y = hits[0].point.y;
        if (!firstSample) {
          firstSample = { h, y };
        } else {
          const scale = (y - firstSample.y) / (h - firstSample.h);
          const offset = firstSample.y - firstSample.h * scale;
          const mapping = { offset, scale };
          this.surfaceScaleCache.set(terrainSurface, mapping);
          return mapping;
        }
      }
    }

    if (firstSample) {
      const scale =
        firstSample.h > 0 ? firstSample.y / firstSample.h : DEFAULT_HEIGHT_SCALE;
      const offset = firstSample.y - firstSample.h * scale;
      const mapping = { offset, scale };
      this.surfaceScaleCache.set(terrainSurface, mapping);
      return mapping;
    }

    return { offset: 0, scale: DEFAULT_HEIGHT_SCALE };
  }
}
