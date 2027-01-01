import * as THREE from 'three';
import type { DepotDir } from '../core/rail/StationGrid';
import type {
  Buoy,
  Dock,
  DockPlan,
  ShipDepot,
  WaterStructureGrid
} from '../core/water/WaterStructureGrid';
import { TerrainGrid, WATER_LEVEL } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

const WATER_Y = (WATER_LEVEL + 0.35) * HEIGHT_SCALE;

function dirToAngleY(dir: DepotDir): number {
  switch (dir) {
    case 'N':
      return Math.PI;
    case 'E':
      return Math.PI * 0.5;
    case 'S':
      return 0;
    case 'W':
      return -Math.PI * 0.5;
  }
}

export class WaterStructureMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();

  private readonly stoneMat = new THREE.MeshStandardMaterial({
    color: 0x7c858f,
    flatShading: true,
    roughness: 0.9
  });
  private readonly woodMat = new THREE.MeshStandardMaterial({
    color: 0x8b6239,
    flatShading: true,
    roughness: 0.88
  });
  private readonly roofMat = new THREE.MeshStandardMaterial({
    color: 0x2b5a7a,
    flatShading: true,
    roughness: 0.72
  });
  private readonly wallMat = new THREE.MeshStandardMaterial({
    color: 0xdbe4ea,
    flatShading: true,
    roughness: 0.82
  });
  private readonly craneMat = new THREE.MeshStandardMaterial({
    color: 0xd97706,
    flatShading: true,
    roughness: 0.65
  });
  private readonly buoyRedMat = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    flatShading: true,
    roughness: 0.65
  });
  private readonly buoyWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf8fafc,
    flatShading: true,
    roughness: 0.65
  });
  private readonly buoyLampMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });

  constructor() {
    this.group.add(this.builtGroup, this.ghostGroup);
  }

  public rebuild(waterGrid: WaterStructureGrid): void {
    this.clearGroup(this.builtGroup);

    for (const dock of waterGrid.getAllDocks()) {
      this.builtGroup.add(this.buildDockMesh(dock));
    }
    for (const depot of waterGrid.getAllShipDepots()) {
      this.builtGroup.add(this.buildShipDepotMesh(depot));
    }
    for (const buoy of waterGrid.getAllBuoys()) {
      this.builtGroup.add(this.buildBuoyMesh(buoy));
    }
  }

  public setGhostDock(plan: DockPlan | null, isOk: boolean): void {
    this.clearGhost();
    if (!plan) return;

    const color = isOk ? 0x38bdf8 : 0xef4444;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.56
    });

    const node = new THREE.Group();
    const shoreBox = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.36, 0.92), mat);
    shoreBox.position.set(plan.shoreX + 0.5, WATER_Y + 0.22, plan.shoreY + 0.5);
    shoreBox.userData.ownGeo = true;
    shoreBox.userData.ownMat = true;
    node.add(shoreBox);

    if (plan.waterX !== plan.shoreX || plan.waterY !== plan.shoreY) {
      const pierBox = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.88), mat);
      pierBox.position.set(plan.waterX + 0.5, WATER_Y + 0.12, plan.waterY + 0.5);
      pierBox.rotation.y = dirToAngleY(plan.dir);
      pierBox.userData.ownGeo = true;
      pierBox.userData.ownMat = true;
      node.add(pierBox);
    }

    this.ghostGroup.add(node);
  }

  public setGhostShipDepot(
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    dir: DepotDir,
    isOk: boolean
  ): void {
    this.clearGhost();
    if (!terrain.isValidTile(tx, ty)) return;

    const color = isOk ? 0x38bdf8 : 0xef4444;
    const mat = new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0.56
    });

    const node = new THREE.Group();
    node.position.set(tx + 0.5, WATER_Y, ty + 0.5);
    node.rotation.y = dirToAngleY(dir);

    const body = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.46, 0.84), mat);
    body.position.y = 0.25;
    body.userData.ownGeo = true;
    body.userData.ownMat = true;
    node.add(body);

    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.34, 4), mat);
    arrow.rotation.x = Math.PI * 0.5;
    arrow.position.set(0, 0.26, 0.62);
    arrow.userData.ownGeo = true;
    arrow.userData.ownMat = true;
    node.add(arrow);

    this.ghostGroup.add(node);
  }

  public setGhostBuoy(
    terrain: TerrainGrid,
    tx: number,
    ty: number,
    isOk: boolean
  ): void {
    this.clearGhost();
    if (!terrain.isValidTile(tx, ty)) return;

    const mat = new THREE.MeshBasicMaterial({
      color: isOk ? 0x38bdf8 : 0xef4444,
      transparent: true,
      opacity: 0.65
    });
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.48, 6), mat);
    cone.position.set(tx + 0.5, WATER_Y + 0.24, ty + 0.5);
    cone.userData.ownGeo = true;
    cone.userData.ownMat = true;
    this.ghostGroup.add(cone);
  }

  public clearGhost(): void {
    this.clearGroup(this.ghostGroup);
  }

  private buildDockMesh(dock: Dock): THREE.Group {
    const node = new THREE.Group();
    node.position.set(dock.shoreX + 0.5, WATER_Y, dock.shoreY + 0.5);
    node.rotation.y = dirToAngleY(dock.dir);

    // Stone quay platform on shore tile
    const quay = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.32, 0.94), this.stoneMat);
    quay.position.set(0, 0.14, 0);
    quay.userData.ownGeo = true;
    node.add(quay);

    // Harbor warehouse
    const shed = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 0.44), this.wallMat);
    shed.position.set(-0.14, 0.46, -0.14);
    shed.userData.ownGeo = true;
    node.add(shed);

    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.5), this.roofMat);
    roof.position.set(-0.14, 0.66, -0.14);
    roof.userData.ownGeo = true;
    node.add(roof);

    // Wooden pier extending into the water tile (+Z in local rotated space)
    const pier = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.1, 1.05), this.woodMat);
    pier.position.set(0, 0.18, 0.92);
    pier.userData.ownGeo = true;
    node.add(pier);

    // Pier pilings
    for (const px of [-0.2, 0.2]) {
      for (const pz of [0.65, 1.28]) {
        const pile = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.045, 0.34, 5),
          this.woodMat
        );
        pile.position.set(px, 0.02, pz);
        pile.userData.ownGeo = true;
        node.add(pile);
      }
    }

    // Small yellow dockside crane
    const mast = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.46, 0.08), this.craneMat);
    mast.position.set(0.24, 0.52, 0.18);
    mast.userData.ownGeo = true;
    node.add(mast);

    const boom = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.48), this.craneMat);
    boom.position.set(0.24, 0.72, 0.38);
    boom.rotation.x = -0.25;
    boom.userData.ownGeo = true;
    node.add(boom);

    return node;
  }

  private buildShipDepotMesh(depot: ShipDepot): THREE.Group {
    const node = new THREE.Group();
    node.position.set(depot.tx + 0.5, WATER_Y, depot.ty + 0.5);
    node.rotation.y = dirToAngleY(depot.dir);

    // Floating side pontoons leaving center slipway open toward +Z
    for (const side of [-0.34, 0.34]) {
      const pontoon = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.14, 0.88), this.woodMat);
      pontoon.position.set(side, 0.07, 0);
      pontoon.userData.ownGeo = true;
      node.add(pontoon);

      const wall = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.36, 0.82), this.wallMat);
      wall.position.set(side, 0.3, -0.02);
      wall.userData.ownGeo = true;
      node.add(wall);
    }

    // Back wall
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.38, 0.1), this.wallMat);
    back.position.set(0, 0.3, -0.38);
    back.userData.ownGeo = true;
    node.add(back);

    // Gable roof over the slipway
    const roof = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.12, 0.88), this.roofMat);
    roof.position.set(0, 0.52, -0.02);
    roof.userData.ownGeo = true;
    node.add(roof);

    return node;
  }

  private buildBuoyMesh(buoy: Buoy): THREE.Group {
    const node = new THREE.Group();
    node.position.set(buoy.tx + 0.5, WATER_Y, buoy.ty + 0.5);

    const floatBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 0.12, 6),
      this.buoyRedMat
    );
    floatBase.position.y = 0.04;
    floatBase.userData.ownGeo = true;
    node.add(floatBase);

    const tower = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.11, 0.24, 6),
      this.buoyWhiteMat
    );
    tower.position.y = 0.2;
    tower.userData.ownGeo = true;
    node.add(tower);

    const lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.065, 0), this.buoyLampMat);
    lamp.position.y = 0.36;
    lamp.userData.ownGeo = true;
    node.add(lamp);

    return node;
  }

  private clearGroup(target: THREE.Group): void {
    while (target.children.length > 0) {
      const child = target.children[0];
      target.remove(child);
      child.traverse((obj) => {
        if (obj.userData.ownGeo && 'geometry' in obj) {
          (obj as THREE.Mesh).geometry.dispose();
        }
        if (obj.userData.ownMat && 'material' in obj) {
          ((obj as THREE.Mesh).material as THREE.Material).dispose();
        }
      });
    }
  }
}
