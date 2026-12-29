import * as THREE from 'three';
import {
  StationGrid,
  type BuildingAxis,
  type Depot,
  type Station
} from '../core/rail/StationGrid';
import { TerrainGrid } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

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

  public setGhostStation(
    terrain: TerrainGrid,
    startX: number,
    startY: number,
    axis: BuildingAxis,
    length: number,
    isOk: boolean
  ): void {
    this.clearGroup(this.ghostGroup);
    if (!terrain.isValidTile(startX, startY)) return;

    const elev = terrain.getTileMinHeight(startX, startY) * HEIGHT_SCALE;
    const centerX = axis === 'x' ? startX + length * 0.5 : startX + 0.5;
    const centerZ = axis === 'y' ? startY + length * 0.5 : startY + 0.5;

    const mat = new THREE.MeshBasicMaterial({
      color: isOk ? 0x38bdf8 : 0xef4444,
      transparent: true,
      opacity: 0.55
    });

    const box = new THREE.Mesh(
      new THREE.BoxGeometry(axis === 'x' ? length - 0.06 : 0.92, 0.45, axis === 'y' ? length - 0.06 : 0.92),
      mat
    );
    box.position.set(centerX, elev + 0.24, centerZ);
    this.ghostGroup.add(box);
  }

  public setGhostDepot(
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    axis: BuildingAxis,
    isOk: boolean
  ): void {
    this.clearGroup(this.ghostGroup);
    if (!terrain.isValidTile(tx, ty)) return;

    const elev = terrain.getTileMinHeight(tx, ty) * HEIGHT_SCALE;
    const mat = new THREE.MeshBasicMaterial({
      color: isOk ? 0x38bdf8 : 0xef4444,
      transparent: true,
      opacity: 0.55
    });

    const box = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.55, 0.86), mat);
    box.position.set(tx + 0.5, elev + 0.28, ty + 0.5);
    if (axis === 'x') box.rotation.y = Math.PI * 0.5;
    this.ghostGroup.add(box);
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
    const centerX = station.axis === 'x' ? station.startX + station.length * 0.5 : station.startX + 0.5;
    const centerZ = station.axis === 'y' ? station.startY + station.length * 0.5 : station.startY + 0.5;

    group.position.set(centerX, y, centerZ);
    if (station.axis === 'x') {
      group.rotation.y = Math.PI * 0.5;
    }

    // Wooden platforms on both sides of the track
    const platLen = station.length - 0.1;
    const leftPlat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, platLen), this.platformMat);
    leftPlat.position.set(-0.34, 0.08, 0);
    const rightPlat = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.14, platLen), this.platformMat);
    rightPlat.position.set(0.34, 0.08, 0);
    group.add(leftPlat, rightPlat);

    // 1930s red brick station house on one side
    const house = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.34, 1.1), this.brickMat);
    house.position.set(-0.34, 0.32, 0);
    group.add(house);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 1.18), this.roofMat);
    roof.position.set(-0.34, 0.52, 0);
    group.add(roof);

    // Waiting canopy along the platform
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, platLen * 0.72), this.canopyMat);
    canopy.position.set(0.34, 0.36, 0);
    group.add(canopy);

    target.add(group);
  }

  private addDepotModel(target: THREE.Group, depot: Depot): void {
    const group = new THREE.Group();
    const y = depot.elevation * HEIGHT_SCALE;

    group.position.set(depot.tx + 0.5, y, depot.ty + 0.5);
    if (depot.axis === 'x') {
      group.rotation.y = Math.PI * 0.5;
    }

    // Brick engine shed walls
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.46, 0.86), this.brickMat);
    body.position.set(0, 0.24, 0);
    group.add(body);

    // Pitched slate roof
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.88, 0.14, 0.92), this.roofMat);
    roof.position.set(0, 0.52, 0);
    group.add(roof);

    // Dark train portal doors on both ends
    const doorGeo = new THREE.BoxGeometry(0.42, 0.34, 0.9);
    const door = new THREE.Mesh(doorGeo, this.darkDoorMat);
    door.position.set(0, 0.18, 0);
    group.add(door);

    target.add(group);
  }
}
