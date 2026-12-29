import * as THREE from 'three';
import type { EdgeDir } from '../core/rail/Pathfinder';
import type { RoadDepot, RoadDepotGrid } from '../core/road/RoadDepotGrid';
import {
  getRoadVehicleSpec,
  type RoadVehicle,
  type RoadVehicleKind
} from '../core/vehicles/RoadVehicleSystem';
import type { TerrainGrid } from '../core/world/TerrainGrid';
import type { TunnelGrid } from '../core/world/TunnelGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

function dirToYaw(dir: EdgeDir): number {
  switch (dir) {
    case 'S':
      return 0;
    case 'E':
      return Math.PI * 0.5;
    case 'N':
      return Math.PI;
    case 'W':
      return -Math.PI * 0.5;
  }
}

export class RoadVehicleMesh {
  public readonly group = new THREE.Group();
  private readonly depotsGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();
  private readonly vehiclesGroup = new THREE.Group();
  private readonly vehicleMeshes = new Map<number, THREE.Group>();

  private readonly wallMat = new THREE.MeshStandardMaterial({
    color: 0xd6d3d1,
    flatShading: true,
    roughness: 0.85
  });
  private readonly roofMat = new THREE.MeshStandardMaterial({
    color: 0x334155,
    flatShading: true,
    roughness: 0.8
  });
  private readonly doorMat = new THREE.MeshBasicMaterial({ color: 0x111827 });
  private readonly wheelMat = new THREE.MeshLambertMaterial({ color: 0x18181b });
  private readonly windowMat = new THREE.MeshLambertMaterial({ color: 0xbae6fd });
  private readonly logMat = new THREE.MeshLambertMaterial({ color: 0x9c6b3b });
  private readonly coalMat = new THREE.MeshLambertMaterial({ color: 0x1f2937 });
  private readonly flameMat = new THREE.MeshBasicMaterial({ color: 0xf97316 });

  private readonly ghostValidMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.72
  });
  private readonly ghostInvalidMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.72
  });

  constructor() {
    this.group.add(this.depotsGroup, this.ghostGroup, this.vehiclesGroup);
  }

  public rebuildDepots(depotGrid: RoadDepotGrid): void {
    this.depotsGroup.clear();
    for (const dep of depotGrid.getAllDepots()) {
      this.depotsGroup.add(this.createDepotMesh(dep));
    }
  }

  public setGhostDepot(
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    dir: EdgeDir,
    valid: boolean
  ): void {
    this.ghostGroup.clear();
    if (!terrain.isValidTile(tx, ty)) return;
    const mat = valid ? this.ghostValidMat : this.ghostInvalidMat;
    const g = new THREE.Group();
    g.position.set(tx + 0.5, terrain.getTileMinHeight(tx, ty) * HEIGHT_SCALE, ty + 0.5);
    g.rotation.y = dirToYaw(dir);

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.36, 0.72), mat);
    box.position.y = 0.18;
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.28, 4), mat);
    arrow.rotation.x = Math.PI * 0.5;
    arrow.position.set(0, 0.12, 0.52);
    g.add(box, arrow);
    this.ghostGroup.add(g);
  }

  public clearGhost(): void {
    this.ghostGroup.clear();
  }

  public syncVehicles(
    vehicles: readonly RoadVehicle[],
    tunnelGrid: TunnelGrid
  ): void {
    const alive = new Set<number>();

    for (const v of vehicles) {
      if (v.inDepot) continue;
      alive.add(v.id);

      let mesh = this.vehicleMeshes.get(v.id);
      if (!mesh) {
        const spec = getRoadVehicleSpec(v.specId);
        mesh = this.createVehicleMesh(v.kind, spec?.color ?? 0x2563eb);
        this.vehiclesGroup.add(mesh);
        this.vehicleMeshes.set(v.id, mesh);
      }

      const underground = tunnelGrid.isPoseUnderground(v.x, v.z, v.elev, 'road');
      mesh.visible = !underground;
      mesh.position.set(v.x, v.elev * HEIGHT_SCALE + 0.055, v.z);
      mesh.rotation.y = v.yaw;

      // Show flame marker on crashed vehicle
      const existingFlame = mesh.getObjectByName('crash-flame');
      if (v.crashed && !existingFlame) {
        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.12, 0.28, 5),
          this.flameMat
        );
        flame.name = 'crash-flame';
        flame.position.y = 0.28;
        mesh.add(flame);
      }
    }

    for (const [id, mesh] of this.vehicleMeshes.entries()) {
      if (!alive.has(id)) {
        this.vehiclesGroup.remove(mesh);
        this.vehicleMeshes.delete(id);
      }
    }
  }

  public clear(): void {
    this.depotsGroup.clear();
    this.ghostGroup.clear();
    this.vehiclesGroup.clear();
    this.vehicleMeshes.clear();
  }

  private createDepotMesh(dep: RoadDepot): THREE.Group {
    const g = new THREE.Group();
    g.position.set(dep.tx + 0.5, dep.elevation * HEIGHT_SCALE, dep.ty + 0.5);
    g.rotation.y = dirToYaw(dep.dir);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.34, 0.76), this.wallMat);
    body.position.y = 0.17;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.82, 0.08, 0.82), this.roofMat);
    roof.position.y = 0.38;
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.24, 0.04), this.doorMat);
    door.position.set(0, 0.12, 0.38);

    g.add(body, roof, door);
    return g;
  }

  private createVehicleMesh(kind: RoadVehicleKind, color: number): THREE.Group {
    const g = new THREE.Group();
    const bodyMat = new THREE.MeshStandardMaterial({
      color,
      flatShading: true,
      roughness: 0.75
    });

    const chassis = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.42), this.wheelMat);
    chassis.position.y = 0.04;
    g.add(chassis);

    if (kind === 'bus') {
      const body = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.14, 0.44), bodyMat);
      body.position.y = 0.13;
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.05, 0.34), this.windowMat);
      win.position.y = 0.15;
      g.add(body, win);
    } else {
      const cab = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.13, 0.14), bodyMat);
      cab.position.set(0, 0.12, 0.14);
      const bed = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.08, 0.26), bodyMat);
      bed.position.set(0, 0.1, -0.07);
      g.add(cab, bed);

      if (kind === 'timber_truck') {
        const logs = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.07, 0.24), this.logMat);
        logs.position.set(0, 0.16, -0.07);
        g.add(logs);
      } else if (kind === 'coal_truck') {
        const coal = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.06, 0.22), this.coalMat);
        coal.position.set(0, 0.15, -0.07);
        g.add(coal);
      } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.25), this.wallMat);
        box.position.set(0, 0.16, -0.07);
        g.add(box);
      }
    }

    return g;
  }
}
