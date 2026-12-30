import * as THREE from 'three';
import type { EdgeDir } from '../core/rail/Pathfinder';
import type { RoadStop, RoadStopGrid, RoadStopKind } from '../core/road/RoadStopGrid';
import type { TerrainGrid } from '../core/world/TerrainGrid';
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

export class RoadStopMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();

  private readonly shelterMat = new THREE.MeshLambertMaterial({ color: 0x1d4ed8 });
  private readonly bayWallMat = new THREE.MeshLambertMaterial({ color: 0xd6d3d1 });
  private readonly bayRoofMat = new THREE.MeshLambertMaterial({ color: 0xb45309 });
  private readonly apronMat = new THREE.MeshLambertMaterial({ color: 0x57534e });
  private readonly crateMat = new THREE.MeshLambertMaterial({ color: 0x92400e });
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
  private readonly ghostArrowMat = new THREE.MeshBasicMaterial({
    color: 0xfacc15,
    transparent: true,
    opacity: 0.85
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
    kind: RoadStopKind,
    dir: EdgeDir,
    valid: boolean
  ): void {
    this.ghostGroup.clear();
    if (!terrain.isValidTile(tx, ty)) return;
    const mat = valid ? this.ghostValidMat : this.ghostInvalidMat;
    const baseY = terrain.getTileMinHeight(tx, ty) * HEIGHT_SCALE;

    if (kind === 'bus_stop') {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.24, 0.32), mat);
      mesh.position.set(tx + 0.8, baseY + 0.14, ty + 0.8);
      this.ghostGroup.add(mesh);
      return;
    }

    const g = new THREE.Group();
    g.position.set(tx + 0.5, baseY + 0.04, ty + 0.5);
    g.rotation.y = dirToYaw(dir);

    const bay = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.34, 0.44), mat);
    bay.position.set(0, 0.17, -0.18);
    const arrow = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.06, 0.34), this.ghostArrowMat);
    arrow.position.set(0, 0.05, 0.25);

    g.add(bay, arrow);
    this.ghostGroup.add(g);
  }

  public clearGhost(): void {
    this.ghostGroup.clear();
  }

  private createStopMesh(stop: RoadStop): THREE.Group {
    const g = new THREE.Group();

    if (stop.kind === 'bus_stop') {
      g.position.set(stop.tx + 0.8, stop.elevation * HEIGHT_SCALE + 0.04, stop.ty + 0.8);
      if (stop.axis === 'y') g.rotation.y = Math.PI * 0.5;

      const body = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.32), this.shelterMat);
      body.position.y = 0.09;
      const roof = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.04, 0.36), this.roofMat);
      roof.position.y = 0.2;
      g.add(body, roof);
      return g;
    }

    // Separate Freight Bay facing stop.dir (+Z in local space)
    g.position.set(stop.tx + 0.5, stop.elevation * HEIGHT_SCALE + 0.02, stop.ty + 0.5);
    g.rotation.y = dirToYaw(stop.dir);

    const apron = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.04, 0.84), this.apronMat);
    apron.position.y = 0.02;

    const hall = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.34, 0.42), this.bayWallMat);
    hall.position.set(0, 0.21, -0.2);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.07, 0.48), this.bayRoofMat);
    roof.position.set(0, 0.41, -0.2);

    const crate1 = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.12, 0.14), this.crateMat);
    crate1.position.set(-0.26, 0.1, 0.14);

    const crate2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 0.12), this.crateMat);
    crate2.position.set(0.27, 0.09, 0.16);

    g.add(apron, hall, roof, crate1, crate2);
    return g;
  }
}
