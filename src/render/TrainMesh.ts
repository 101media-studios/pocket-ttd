import * as THREE from 'three';
import type { Train } from '../core/vehicles/TrainSystem';
import { HEIGHT_SCALE } from './TerrainMesh';

interface SmokePuff {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  vy: number;
}

export class TrainMesh {
  public readonly group = new THREE.Group();
  private readonly trainGroups = new Map<number, THREE.Group[]>();
  private readonly smokeGroup = new THREE.Group();
  private readonly puffs: SmokePuff[] = [];
  private smokeTimer = 0;

  private readonly boilerMat = new THREE.MeshStandardMaterial({
    color: 0x262a2e,
    flatShading: true,
    roughness: 0.7
  });
  private readonly cabMat = new THREE.MeshStandardMaterial({
    color: 0x1d4d3a,
    flatShading: true,
    roughness: 0.8
  });
  private readonly redAccentMat = new THREE.MeshStandardMaterial({
    color: 0xb83227,
    flatShading: true,
    roughness: 0.8
  });
  private readonly brassMat = new THREE.MeshStandardMaterial({
    color: 0xd4a438,
    flatShading: true,
    roughness: 0.4,
    metalness: 0.6
  });
  private readonly woodMat = new THREE.MeshStandardMaterial({
    color: 0x7c4f2b,
    flatShading: true,
    roughness: 0.9
  });
  private readonly logMat = new THREE.MeshStandardMaterial({
    color: 0x9c6b3b,
    flatShading: true,
    roughness: 0.92
  });
  private readonly smokeGeo = new THREE.DodecahedronGeometry(0.11, 0);

  constructor() {
    this.group.add(this.smokeGroup);
  }

  public sync(trains: readonly Train[], dt: number): void {
    const activeIds = new Set<number>();

    for (const train of trains) {
      activeIds.add(train.id);
      let carMeshes = this.trainGroups.get(train.id);

      if (!carMeshes) {
        carMeshes = [];
        for (let i = 0; i <= train.wagonCount; i++) {
          const mesh = i === 0 ? this.createSteamLoco() : this.createTimberWagon();
          this.group.add(mesh);
          carMeshes.push(mesh);
        }
        this.trainGroups.set(train.id, carMeshes);
      }

      for (let i = 0; i < carMeshes.length && i < train.cars.length; i++) {
        const pose = train.cars[i];
        const car = carMeshes[i];
        car.position.set(pose.x, pose.elev * HEIGHT_SCALE + 0.1, pose.z);
        car.rotation.y = pose.yaw;
      }
    }

    // Remove meshes of deleted trains
    for (const [id, meshes] of this.trainGroups.entries()) {
      if (!activeIds.has(id)) {
        for (const m of meshes) {
          this.group.remove(m);
        }
        this.trainGroups.delete(id);
      }
    }

    this.updateSmoke(trains, dt);
  }

  public clear(): void {
    for (const meshes of this.trainGroups.values()) {
      for (const m of meshes) {
        this.group.remove(m);
      }
    }
    this.trainGroups.clear();

    for (const p of this.puffs) {
      this.smokeGroup.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.puffs.length = 0;
  }

  public dispose(): void {
    this.clear();
    this.boilerMat.dispose();
    this.cabMat.dispose();
    this.redAccentMat.dispose();
    this.brassMat.dispose();
    this.woodMat.dispose();
    this.logMat.dispose();
    this.smokeGeo.dispose();
  }

  private createSteamLoco(): THREE.Group {
    const g = new THREE.Group();

    // Red undercarriage / buffer beam
    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.72), this.redAccentMat);
    chassis.position.set(0, 0.06, 0);
    g.add(chassis);

    // Cylindrical black iron boiler
    const boiler = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.12, 0.44, 8),
      this.boilerMat
    );
    boiler.rotation.x = Math.PI * 0.5;
    boiler.position.set(0, 0.2, 0.1);
    g.add(boiler);

    // Tall 1930s smokestack
    const chimney = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.04, 0.2, 7),
      this.boilerMat
    );
    chimney.position.set(0, 0.34, 0.22);
    g.add(chimney);

    // Brass steam dome
    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.09, 7), this.brassMat);
    dome.position.set(0, 0.31, 0.04);
    g.add(dome);

    // Engineer cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.24), this.cabMat);
    cab.position.set(0, 0.24, -0.2);
    g.add(cab);

    return g;
  }

  private createTimberWagon(): THREE.Group {
    const g = new THREE.Group();

    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.64), this.woodMat);
    bed.position.set(0, 0.06, 0);
    g.add(bed);

    // Stacked timber logs
    const logGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.54, 6);
    for (const [lx, ly] of [
      [-0.06, 0.15],
      [0.06, 0.15],
      [0, 0.23]
    ]) {
      const log = new THREE.Mesh(logGeo, this.logMat);
      log.rotation.x = Math.PI * 0.5;
      log.position.set(lx, ly, 0);
      g.add(log);
    }

    return g;
  }

  private updateSmoke(trains: readonly Train[], dt: number): void {
    this.smokeTimer += dt;
    if (this.smokeTimer >= 0.28 && this.puffs.length < 36) {
      this.smokeTimer = 0;
      for (const train of trains) {
        if (train.state !== 'running' || train.cars.length === 0) continue;
        const head = train.cars[0];
        const mat = new THREE.MeshBasicMaterial({
          color: 0xe6ece8,
          transparent: true,
          opacity: 0.65
        });
        const puff = new THREE.Mesh(this.smokeGeo, mat);
        const fx = Math.sin(head.yaw) * 0.22;
        const fz = Math.cos(head.yaw) * 0.22;
        puff.position.set(head.x + fx, head.elev * HEIGHT_SCALE + 0.56, head.z + fz);
        this.smokeGroup.add(puff);
        this.puffs.push({ mesh: puff, age: 0, life: 1.4, vy: 0.45 });
      }
    }

    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const p = this.puffs[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.smokeGroup.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.puffs.splice(i, 1);
        continue;
      }
      const f = p.age / p.life;
      p.mesh.position.y += p.vy * dt;
      p.mesh.scale.setScalar(1 + f * 1.4);
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = 0.65 * (1 - f);
    }
  }
}
