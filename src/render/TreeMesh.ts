import * as THREE from 'three';
import { TREE_SPECIES } from '../data/trees';
import { TerrainGrid } from '../core/world/TerrainGrid';
import { TreeSystem } from '../core/world/TreeSystem';
import { HEIGHT_SCALE } from './TerrainMesh';

interface TreePlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  color: THREE.Color;
}

function hashOffset(tx: number, ty: number, salt: number): number {
  let n = Math.imul(tx, 374761393) + Math.imul(ty, 668265263) + Math.imul(salt, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

export class TreeMesh {
  public readonly group = new THREE.Group();
  private meshes: THREE.InstancedMesh[] = [];

  constructor(grid: TerrainGrid, trees: TreeSystem) {
    this.rebuild(grid, trees);
  }

  public rebuild(grid: TerrainGrid, trees: TreeSystem): void {
    this.dispose();

    const conifers: TreePlacement[] = [];
    const broadleaves: TreePlacement[] = [];

    const speciesColors = new Map<number, THREE.Color>();
    for (const s of TREE_SPECIES) {
      speciesColors.set(s.code, new THREE.Color(s.canopyColor));
    }

    for (let ty = 0; ty < trees.height; ty++) {
      for (let tx = 0; tx < trees.width; tx++) {
        const idx = trees.getIndex(tx, ty);
        const type = trees.treeType[idx];
        if (type === 0) continue;

        const count = trees.treeCount[idx];
        const stage = trees.growthStage[idx]; // 1..4
        const baseScale = 0.45 + stage * 0.16;
        const baseColor = speciesColors.get(type) ?? new THREE.Color('#2d5a34');
        const centerH = grid.getTileCenterHeight(tx, ty) * HEIGHT_SCALE;

        for (let i = 0; i < count; i++) {
          const ox = 0.22 + hashOffset(tx, ty, i * 13 + 1) * 0.56;
          const oz = 0.22 + hashOffset(tx, ty, i * 13 + 7) * 0.56;
          const rotY = hashOffset(tx, ty, i * 13 + 19) * Math.PI * 2;
          const scale = baseScale * (0.85 + hashOffset(tx, ty, i * 13 + 29) * 0.3);

          const tint = baseColor.clone();
          tint.offsetHSL(0, 0, (hashOffset(tx, ty, i * 13 + 41) - 0.5) * 0.08);

          const placement: TreePlacement = {
            x: tx + ox,
            y: centerH,
            z: ty + oz,
            scale,
            rotY,
            color: tint
          };

          if (type === 3) {
            broadleaves.push(placement);
          } else {
            conifers.push(placement);
          }
        }
      }
    }

    if (conifers.length > 0) {
      this.addConiferInstances(conifers);
    }
    if (broadleaves.length > 0) {
      this.addBroadleafInstances(broadleaves);
    }
  }

  public dispose(): void {
    for (const mesh of this.meshes) {
      this.group.remove(mesh);
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
    this.meshes = [];
  }

  private addConiferInstances(items: TreePlacement[]): void {
    const trunkGeo = new THREE.CylinderGeometry(0.05, 0.07, 0.32, 5);
    trunkGeo.translate(0, 0.16, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0x5c4033,
      flatShading: true,
      roughness: 0.95
    });

    const lowerGeo = new THREE.ConeGeometry(0.32, 0.62, 6);
    lowerGeo.translate(0, 0.54, 0);
    const upperGeo = new THREE.ConeGeometry(0.23, 0.52, 6);
    upperGeo.translate(0, 0.88, 0);

    const canopyMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.9
    });

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, items.length);
    const lowerMesh = new THREE.InstancedMesh(lowerGeo, canopyMat, items.length);
    const upperMesh = new THREE.InstancedMesh(upperGeo, canopyMat.clone(), items.length);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();

      trunkMesh.setMatrixAt(i, dummy.matrix);
      lowerMesh.setMatrixAt(i, dummy.matrix);
      upperMesh.setMatrixAt(i, dummy.matrix);
      lowerMesh.setColorAt(i, p.color);
      upperMesh.setColorAt(i, p.color);
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    lowerMesh.instanceMatrix.needsUpdate = true;
    upperMesh.instanceMatrix.needsUpdate = true;
    if (lowerMesh.instanceColor) lowerMesh.instanceColor.needsUpdate = true;
    if (upperMesh.instanceColor) upperMesh.instanceColor.needsUpdate = true;

    this.group.add(trunkMesh, lowerMesh, upperMesh);
    this.meshes.push(trunkMesh, lowerMesh, upperMesh);
  }

  private addBroadleafInstances(items: TreePlacement[]): void {
    const trunkGeo = new THREE.CylinderGeometry(0.04, 0.06, 0.42, 5);
    trunkGeo.translate(0, 0.21, 0);
    const trunkMat = new THREE.MeshStandardMaterial({
      color: 0xd9d4cc,
      flatShading: true,
      roughness: 0.9
    });

    const crownGeo = new THREE.DodecahedronGeometry(0.32, 0);
    crownGeo.translate(0, 0.64, 0);
    const crownMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      flatShading: true,
      roughness: 0.88
    });

    const trunkMesh = new THREE.InstancedMesh(trunkGeo, trunkMat, items.length);
    const crownMesh = new THREE.InstancedMesh(crownGeo, crownMat, items.length);

    const dummy = new THREE.Object3D();
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(0, p.rotY, 0);
      dummy.scale.setScalar(p.scale);
      dummy.updateMatrix();

      trunkMesh.setMatrixAt(i, dummy.matrix);
      crownMesh.setMatrixAt(i, dummy.matrix);
      crownMesh.setColorAt(i, p.color);
    }

    trunkMesh.instanceMatrix.needsUpdate = true;
    crownMesh.instanceMatrix.needsUpdate = true;
    if (crownMesh.instanceColor) crownMesh.instanceColor.needsUpdate = true;

    this.group.add(trunkMesh, crownMesh);
    this.meshes.push(trunkMesh, crownMesh);
  }
}
