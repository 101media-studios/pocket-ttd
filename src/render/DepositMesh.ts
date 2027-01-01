import * as THREE from 'three';
import { getDepositDef } from '../data/deposits';
import type { ResourceDepositSystem } from '../core/economy/ResourceDepositSystem';
import type { TerrainGrid } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

export class DepositMesh {
  public readonly group = new THREE.Group();
  private readonly markersGroup = new THREE.Group();
  private readonly rockGeo = new THREE.DodecahedronGeometry(0.2, 0);
  private readonly crystalGeo = new THREE.OctahedronGeometry(0.12, 0);
  private readonly postGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.34, 5);
  private readonly flagGeo = new THREE.BoxGeometry(0.16, 0.1, 0.03);
  private readonly postMat = new THREE.MeshStandardMaterial({
    color: 0x7c4f2b,
    flatShading: true,
    roughness: 0.9
  });
  private readonly matCache = new Map<number, THREE.MeshStandardMaterial>();

  constructor() {
    this.group.add(this.markersGroup);
  }

  public rebuild(terrain: TerrainGrid, depositSystem: ResourceDepositSystem): void {
    this.clearMarkers();

    for (const dep of depositSystem.getAvailableDeposits()) {
      if (!terrain.isValidTile(dep.tx, dep.ty)) continue;
      const def = getDepositDef(dep.kind);
      const y = terrain.getTileCenterHeight(dep.tx, dep.ty) * HEIGHT_SCALE;

      const node = new THREE.Group();
      node.position.set(dep.tx + 0.5, y, dep.ty + 0.5);

      const rock = new THREE.Mesh(this.rockGeo, this.getMat(def.markerColor));
      rock.position.set(-0.1, 0.12, 0.06);
      rock.scale.set(1.15, 0.78, 1.0);
      node.add(rock);

      const ore = new THREE.Mesh(this.crystalGeo, this.getMat(def.accentColor));
      ore.position.set(0.04, 0.21, -0.02);
      node.add(ore);

      const post = new THREE.Mesh(this.postGeo, this.postMat);
      post.position.set(0.2, 0.17, 0.16);
      node.add(post);

      const flag = new THREE.Mesh(this.flagGeo, this.getMat(def.accentColor));
      flag.position.set(0.28, 0.29, 0.16);
      node.add(flag);

      this.markersGroup.add(node);
    }
  }

  public dispose(): void {
    this.clearMarkers();
    this.rockGeo.dispose();
    this.crystalGeo.dispose();
    this.postGeo.dispose();
    this.flagGeo.dispose();
    this.postMat.dispose();
    for (const m of this.matCache.values()) m.dispose();
    this.matCache.clear();
  }

  private getMat(color: number): THREE.MeshStandardMaterial {
    let mat = this.matCache.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 0.65,
        metalness: 0.22
      });
      this.matCache.set(color, mat);
    }
    return mat;
  }

  private clearMarkers(): void {
    while (this.markersGroup.children.length > 0) {
      this.markersGroup.remove(this.markersGroup.children[0]);
    }
  }
}
