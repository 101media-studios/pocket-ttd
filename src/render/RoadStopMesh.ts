import * as THREE from 'three';
import type { RoadStop, RoadStopGrid } from '../core/road/RoadStopGrid';
import type { TerrainGrid } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

export class RoadStopMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();

  private readonly shelterMat = new THREE.MeshLambertMaterial({ color: 0x1d4ed8 });
  private readonly bayMat = new THREE.MeshLambertMaterial({ color: 0xb45309 });
  private readonly roofMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
  private readonly ghostValidMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.65
  });
  private readonly ghostInvalidMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.65
  });

  constructor() {
    this.group.add(this.builtGroup, this.ghostGroup);
  }

  public rebuild(stopGrid: RoadStopGrid): void {
    this.builtGroup.clear();
    for (const stop of stopGrid.getAllStops()) {
      this.builtGroup.add(this.createStopMesh(stop));
    }
  }

  public setGhostStop(
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    valid: boolean
  ): void {
    this.ghostGroup.clear();
    if (!terrain.isValidTile(tx, ty)) return;
    const mat = valid ? this.ghostValidMat : this.ghostInvalidMat;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.32), mat);
    mesh.position.set(
      tx + 0.8,
      terrain.getTileMinHeight(tx, ty) * HEIGHT_SCALE + 0.14,
      ty + 0.8
    );
    this.ghostGroup.add(mesh);
  }

  public clearGhost(): void {
    this.ghostGroup.clear();
  }

  private createStopMesh(stop: RoadStop): THREE.Group {
    const g = new THREE.Group();
    g.position.set(stop.tx + 0.8, stop.elevation * HEIGHT_SCALE + 0.04, stop.ty + 0.8);
    if (stop.axis === 'y') g.rotation.y = Math.PI * 0.5;

    const mat = stop.kind === 'bus_stop' ? this.shelterMat : this.bayMat;
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.32), mat);
    body.position.y = 0.09;
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.36), this.roofMat);
    roof.position.y = 0.2;

    g.add(body, roof);
    return g;
  }
}
