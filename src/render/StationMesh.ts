import * as THREE from 'three';
import {
  StationGrid,
  type Depot,
  type DepotDir,
  type Station,
  type StationPlan
} from '../core/rail/StationGrid';
import { TerrainGrid } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

function depotDirToYaw(dir: DepotDir): number {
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

export class StationMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();

  private readonly platformMat = new THREE.MeshStandardMaterial({
    color: 0xa68a64,
    flatShading: true,
    roughness: 0.92
  });
  private readonly brickMat = new THREE.MeshStandardMaterial({
    color: 0x9e4736,
    flatShading: true,
    roughness: 0.88
  });
  private readonly roofMat = new THREE.MeshStandardMaterial({
    color: 0x3b4248,
    flatShading: true,
    roughness: 0.85
  });
  private readonly canopyMat = new THREE.MeshStandardMaterial({
    color: 0x52616b,
    flatShading: true,
    roughness: 0.8
  });
  private readonly darkDoorMat = new THREE.MeshStandardMaterial({
    color: 0x1e2226,
    flatShading: true,
    roughness: 0.95
  });

  constructor() {
    this.group.add(this.builtGroup, this.ghostGroup);
  }

  public rebuild(stationGrid: StationGrid): void {
    this.clearGroup(this.builtGroup);

    for (const station of stationGrid.getAllStations()) {
      this.addStationModel(this.builtGroup, station);
    }
    for (const depot of stationGrid.getAllDepots()) {
      this.addDepotModel(this.builtGroup, depot);
    }
  }

  public setGhostStation(terrain: TerrainGrid, plan: StationPlan, isOk: boolean): void {
    this.clearGroup(this.ghostGroup);
    if (!terrain.isValidTile(plan.startX, plan.startY)) return;

    const elev = terrain.getTileMinHeight(plan.startX, plan.startY) * HEIGHT_SCALE;
    const sizeX = plan.axis === 'x' ? plan.length : plan.platforms;
    const sizeZ = plan.axis === 'y' ? plan.length : plan.platforms;
    const centerX = plan.startX + sizeX * 0.5;
    const centerZ = plan.startY + sizeZ * 0.5;

    const mat = new THREE.MeshBasicMaterial({
      color: isOk ? 0x38bdf8 : 0xef4444,
      transparent: true,
      opacity: 0.55
    });

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(sizeX - 0.06, 0.45, sizeZ - 0.06),
      mat
    );
    box.position.set(centerX, elev + 0.24, centerZ);
    this.ghostGroup.add(box);
  }

  public setGhostDepot(
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    dir: DepotDir,
    isOk: boolean
  ): void {
    this.clearGroup(this.ghostGroup);
    if (!terrain.isValidTile(tx, ty)) return;

    const elev = terrain.getTileMinHeight(tx, ty) * HEIGHT_SCALE;
    const ghost = new THREE.Group();
    ghost.position.set(tx + 0.5, elev, ty + 0.5);
    ghost.rotation.y = depotDirToYaw(dir);

    const bodyMat = new THREE.MeshBasicMaterial({
      color: isOk ? 0x38bdf8 : 0xef4444,
      transparent: true,
      opacity: 0.55
    });
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.52, 0.84), bodyMat);
    box.position.set(0, 0.26, 0);
    ghost.add(box);

    // Bright directional arrow pointing out of the depot door (+Z in local space)
    const arrowMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.1, 0.45), arrowMat);
    shaft.position.set(0, 0.14, 0.62);
    const head = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.3, 4), arrowMat);
    head.rotation.x = Math.PI * 0.5;
    head.position.set(0, 0.14, 0.92);
    ghost.add(shaft, head);

    this.ghostGroup.add(ghost);
  }

  public clearGhost(): void {
    this.clearGroup(this.ghostGroup);
  }

  public dispose(): void {
    this.clearGroup(this.builtGroup);
    this.clearGroup(this.ghostGroup);
    this.platformMat.dispose();
    this.brickMat.dispose();
    this.roofMat.dispose();
    this.canopyMat.dispose();
    this.darkDoorMat.dispose();
  }

  private clearGroup(target: THREE.Group): void {
    while (target.children.length > 0) {
      const child = target.children[0];
      target.remove(child);
      child.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (target === this.ghostGroup) {
            (obj.material as THREE.Material).dispose();
          }
        }
      });
    }
  }

  private addStationModel(target: THREE.Group, station: Station): void {
    const group = new THREE.Group();
    const y = station.elevation * HEIGHT_SCALE;
    const sizeX = station.axis === 'x' ? station.length : station.platforms;
    const sizeZ = station.axis === 'y' ? station.length : station.platforms;

    group.position.set(station.startX + sizeX * 0.5, y, station.startY + sizeZ * 0.5);
    if (station.axis === 'x') {
      group.rotation.y = Math.PI * 0.5;
    }

    const platLen = station.length - 0.1;

    for (let p = 0; p < station.platforms; p++) {
      const trackOffsetX = p - (station.platforms - 1) * 0.5;

      const leftPlat = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, platLen), this.platformMat);
      leftPlat.position.set(trackOffsetX - 0.35, 0.08, 0);
      const rightPlat = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, platLen), this.platformMat);
      rightPlat.position.set(trackOffsetX + 0.35, 0.08, 0);
      group.add(leftPlat, rightPlat);

      if (station.length >= 2) {
        const canopy = new THREE.Mesh(
          new THREE.BoxGeometry(0.22, 0.05, platLen * 0.7),
          this.canopyMat
        );
        canopy.position.set(trackOffsetX + 0.35, 0.36, 0);
        group.add(canopy);
      }
    }

    const houseX = -(station.platforms - 1) * 0.5 - 0.35;
    const houseLen = Math.min(1.1, platLen * 0.85);
    const house = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, houseLen), this.brickMat);
    house.position.set(houseX, 0.32, 0);
    group.add(house);

    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.1, houseLen + 0.08),
      this.roofMat
    );
    roof.position.set(houseX, 0.52, 0);
    group.add(roof);

    target.add(group);
  }

  private addDepotModel(target: THREE.Group, depot: Depot): void {
    const group = new THREE.Group();
    const y = depot.elevation * HEIGHT_SCALE;

    group.position.set(depot.tx + 0.5, y, depot.ty + 0.5);
    group.rotation.y = depotDirToYaw(depot.dir);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.46, 0.86), this.brickMat);
    body.position.set(0, 0.24, 0);
    group.add(body);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.14, 0.92), this.roofMat);
    roof.position.set(0, 0.52, 0);
    group.add(roof);

    // Single portal door on the front (+Z) side only
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.34, 0.12), this.darkDoorMat);
    door.position.set(0, 0.18, 0.4);
    group.add(door);

    target.add(group);
  }
}
