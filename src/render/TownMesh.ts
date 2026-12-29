import * as THREE from 'three';
import {
  getHouseTierDef,
  getPlayerTownStructureDef,
  type PlayerTownStructureDef
} from '../data/towns';
import {
  TownSystem,
  type PlacedTownStructure,
  type TownHouse
} from '../core/economy/TownSystem';
import { TerrainGrid } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

export class TownMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();
  private readonly matCache = new Map<number, THREE.MeshStandardMaterial>();

  constructor() {
    this.group.add(this.builtGroup, this.ghostGroup);
  }

  public rebuild(townSystem: TownSystem): void {
    this.clearGroup(this.builtGroup);

    for (const house of townSystem.getAllHouses()) {
      this.addHouseModel(house);
    }
    for (const st of townSystem.getAllPlayerStructures()) {
      const def = getPlayerTownStructureDef(st.defId);
      if (def) this.addPlayerStructureModel(st, def);
    }
  }

  public setGhostStructure(
    terrain: TerrainGrid,
    tx: number,
    ty: number,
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
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.58, 0.84), mat);
    box.position.set(tx + 0.5, elev + 0.3, ty + 0.5);
    this.ghostGroup.add(box);
  }

  public clearGhost(): void {
    this.clearGroup(this.ghostGroup);
  }

  public dispose(): void {
    this.clearGroup(this.builtGroup);
    this.clearGroup(this.ghostGroup);
    for (const m of this.matCache.values()) m.dispose();
    this.matCache.clear();
  }

  private getMat(color: number): THREE.MeshStandardMaterial {
    let mat = this.matCache.get(color);
    if (!mat) {
      mat = new THREE.MeshStandardMaterial({
        color,
        flatShading: true,
        roughness: 0.86
      });
      this.matCache.set(color, mat);
    }
    return mat;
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

  private addHouseModel(house: TownHouse): void {
    const tierDef = getHouseTierDef(house.tier);
    const g = new THREE.Group();
    const y = house.elevation * HEIGHT_SCALE;
    g.position.set(house.tx + 0.5, y, house.ty + 0.5);

    const wallMat = this.getMat(tierDef.wallColor);
    const roofMat = this.getMat(tierDef.roofColor);

    const h = house.tier === 1 ? 0.3 : house.tier === 2 ? 0.48 : 0.78;
    const w = house.tier === 1 ? 0.56 : 0.68;

    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, w), wallMat);
    body.position.set(0, h * 0.5, 0);
    g.add(body);

    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(w * 0.76, house.tier === 3 ? 0.1 : 0.24, 4),
      roofMat
    );
    roof.rotation.y = Math.PI * 0.25;
    roof.position.set(0, h + (house.tier === 3 ? 0.05 : 0.12), 0);
    g.add(roof);

    this.builtGroup.add(g);
  }

  private addPlayerStructureModel(
    st: PlacedTownStructure,
    def: PlayerTownStructureDef
  ): void {
    const g = new THREE.Group();
    const y = st.elevation * HEIGHT_SCALE;
    g.position.set(st.tx + 0.5, y, st.ty + 0.5);

    const primary = this.getMat(def.primaryColor);
    const accent = this.getMat(def.accentColor);

    switch (def.visualKind) {
      case 'park': {
        const lawn = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.86), primary);
        lawn.position.set(0, 0.03, 0);
        g.add(lawn);

        const fountain = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.18, 0.16, 8),
          accent
        );
        fountain.position.set(0, 0.12, 0);
        g.add(fountain);

        for (const [tx, tz] of [
          [-0.26, -0.26],
          [0.26, 0.26],
          [-0.26, 0.26]
        ]) {
          const tree = new THREE.Mesh(
            new THREE.DodecahedronGeometry(0.14, 0),
            this.getMat(0x4d9b58)
          );
          tree.position.set(tx, 0.24, tz);
          g.add(tree);
        }
        break;
      }

      case 'cinema': {
        const hall = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.5, 0.8), primary);
        hall.position.set(0, 0.25, 0);
        g.add(hall);

        const marquee = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.14), accent);
        marquee.position.set(0, 0.36, 0.43);
        g.add(marquee);
        break;
      }

      case 'hotel': {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.88, 0.74), primary);
        tower.position.set(0, 0.44, 0);
        g.add(tower);

        const crown = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.12, 0.8), accent);
        crown.position.set(0, 0.92, 0);
        g.add(crown);
        break;
      }
    }

    this.builtGroup.add(g);
  }
}
