import * as THREE from 'three';
import { getVehicleDef, type VehicleDef } from '../data/vehicles';
import type { Train } from '../core/vehicles/TrainSystem';
import type { TunnelGrid } from '../core/world/TunnelGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

interface SmokePuff {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  vy: number;
}

interface RenderedConsist {
  version: number;
  cars: THREE.Group[];
}

export class TrainMesh {
  public readonly group = new THREE.Group();
  private readonly rendered = new Map<number, RenderedConsist>();
  private readonly smokeGroup = new THREE.Group();
  private readonly puffs: SmokePuff[] = [];
  private smokeTimer = 0;

  private readonly boilerMat = new THREE.MeshStandardMaterial({
    color: 0x262a2e,
    flatShading: true,
    roughness: 0.7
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
  private readonly coalMat = new THREE.MeshStandardMaterial({
    color: 0x1f2226,
    flatShading: true,
    roughness: 0.95
  });
  private readonly roofMat = new THREE.MeshStandardMaterial({
    color: 0x3b4248,
    flatShading: true,
    roughness: 0.85
  });
  private readonly windowMat = new THREE.MeshStandardMaterial({
    color: 0xdbeafe,
    flatShading: true,
    roughness: 0.3
  });
  private readonly accentMats = new Map<number, THREE.MeshStandardMaterial>();
  private readonly smokeGeo = new THREE.DodecahedronGeometry(0.11, 0);

  constructor() {
    this.group.add(this.smokeGroup);
  }

  public sync(trains: readonly Train[], dt: number, tunnelGrid?: TunnelGrid): void {
    const visibleIds = new Set<number>();

    for (const train of trains) {
      if (train.inDepot || train.cars.length === 0) continue;
      visibleIds.add(train.id);

      let entry = this.rendered.get(train.id);
      if (!entry || entry.version !== train.consistVersion) {
        if (entry) {
          for (const c of entry.cars) this.group.remove(c);
        }
        const cars: THREE.Group[] = [];
        const locoDef = getVehicleDef(train.locoId);
        cars.push(this.buildCarMesh(locoDef));

        for (const w of train.wagons) {
          cars.push(this.buildCarMesh(getVehicleDef(w.defId)));
        }
        for (const c of cars) this.group.add(c);
        entry = { version: train.consistVersion, cars };
        this.rendered.set(train.id, entry);
      }

      for (let i = 0; i < entry.cars.length && i < train.cars.length; i++) {
        const pose = train.cars[i];
        const car = entry.cars[i];
        const underground = Boolean(
          tunnelGrid?.isPoseUnderground(pose.x, pose.z, pose.elev)
        );
        car.visible = !underground;
        car.position.set(pose.x, pose.elev * HEIGHT_SCALE + 0.1, pose.z);
        car.rotation.y = pose.yaw;
      }
    }

    for (const [id, entry] of this.rendered.entries()) {
      if (!visibleIds.has(id)) {
        for (const c of entry.cars) this.group.remove(c);
        this.rendered.delete(id);
      }
    }

    this.updateSmoke(trains, dt, tunnelGrid);
  }

  public clear(): void {
    for (const entry of this.rendered.values()) {
      for (const c of entry.cars) this.group.remove(c);
    }
    this.rendered.clear();

    for (const p of this.puffs) {
      this.smokeGroup.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.puffs.length = 0;
  }

  public dispose(): void {
    this.clear();
    this.boilerMat.dispose();
    this.redAccentMat.dispose();
    this.brassMat.dispose();
    this.woodMat.dispose();
    this.logMat.dispose();
    this.coalMat.dispose();
    this.roofMat.dispose();
    this.windowMat.dispose();
    for (const m of this.accentMats.values()) m.dispose();
    this.accentMats.clear();
    this.smokeGeo.dispose();
  }

  private getAccentMat(color: number): THREE.MeshStandardMaterial {
    let mat = this.accentMats.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 0.8
      });
      this.accentMats.set(color, mat);
    }
    return mat;
  }

  private buildCarMesh(def: VehicleDef | undefined): THREE.Group {
    const accent = this.getAccentMat(def?.accentColor ?? 0x1d4d3a);
    switch (def?.visualKind) {
      case 'steam_heavy':
        return this.createSteamLoco(accent, true);
      case 'steam_pioneer':
        return this.createSteamLoco(accent, false);
      case 'wagon_coal':
        return this.createCoalHopper(accent);
      case 'wagon_passenger':
        return this.createCoach(accent, true);
      case 'wagon_mail':
        return this.createCoach(accent, false);
      case 'wagon_boxcar':
        return this.createBoxcar(accent);
      case 'wagon_timber':
      default:
        return this.createTimberWagon();
    }
  }

  private createSteamLoco(cabMat: THREE.Material, heavy: boolean): THREE.Group {
    const g = new THREE.Group();
    const len = heavy ? 0.78 : 0.72;

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, len), this.redAccentMat);
    chassis.position.set(0, 0.06, 0);
    g.add(chassis);

    const boilerRadius = heavy ? 0.135 : 0.12;
    const boiler = new THREE.Mesh(
      new THREE.CylinderGeometry(boilerRadius, boilerRadius, heavy ? 0.5 : 0.44, 8),
      this.boilerMat
    );
    boiler.rotation.x = Math.PI * 0.5;
    boiler.position.set(0, 0.21, 0.1);
    g.add(boiler);

    const chimney = new THREE.Mesh(
      new THREE.CylinderGeometry(0.05, 0.04, 0.2, 7),
      this.boilerMat
    );
    chimney.position.set(0, 0.35, 0.24);
    g.add(chimney);

    const dome = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.06, 0.09, 7), this.brassMat);
    dome.position.set(0, 0.32, 0.04);
    g.add(dome);

    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.28, 0.24), cabMat);
    cab.position.set(0, 0.24, -0.21);
    g.add(cab);

    return g;
  }

  private createTimberWagon(): THREE.Group {
    const g = new THREE.Group();
    const bed = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.09, 0.64), this.woodMat);
    bed.position.set(0, 0.06, 0);
    g.add(bed);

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

  private createCoalHopper(wallMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.27, 0.18, 0.62), wallMat);
    body.position.set(0, 0.12, 0);
    g.add(body);

    const coalLoad = new THREE.Mesh(new THREE.BoxGeometry(0.23, 0.07, 0.56), this.coalMat);
    coalLoad.position.set(0, 0.22, 0);
    g.add(coalLoad);
    return g;
  }

  private createCoach(bodyMat: THREE.Material, hasWindows: boolean): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.22, 0.66), bodyMat);
    body.position.set(0, 0.15, 0);
    g.add(body);

    if (hasWindows) {
      const winBand = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.07, 0.54), this.windowMat);
      winBand.position.set(0, 0.18, 0);
      g.add(winBand);
    }

    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.05, 0.68), this.roofMat);
    roof.position.set(0, 0.28, 0);
    g.add(roof);
    return g;
  }

  private createBoxcar(bodyMat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.23, 0.64), bodyMat);
    body.position.set(0, 0.15, 0);
    g.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.29, 0.04, 0.66), this.roofMat);
    roof.position.set(0, 0.28, 0);
    g.add(roof);
    return g;
  }

  private updateSmoke(
    trains: readonly Train[],
    dt: number,
    tunnelGrid?: TunnelGrid
  ): void {
    this.smokeTimer += dt;
    if (this.smokeTimer >= 0.28 && this.puffs.length < 36) {
      this.smokeTimer = 0;
      for (const train of trains) {
        if (train.inDepot || train.state !== 'running' || train.cars.length === 0) continue;
        const head = train.cars[0];
        if (tunnelGrid?.isPoseUnderground(head.x, head.z, head.elev)) continue;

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
