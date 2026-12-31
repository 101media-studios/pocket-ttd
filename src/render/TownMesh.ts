import * as THREE from 'three';
import {
  getHouseDef,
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
    const def = getHouseDef(house.defId);
    const g = new THREE.Group();
    const y = house.elevation * HEIGHT_SCALE;
    g.position.set(
      house.tx + house.width * 0.5,
      y,
      house.ty + house.height * 0.5
    );

    // Orient local +Z (front facade) toward house.facing (0=S, 1=E, 2=N, 3=W)
    g.rotation.y = house.facing * Math.PI * 0.5;

    const rotated = house.facing % 2 === 1;
    const spanX = rotated ? house.height : house.width;
    const spanZ = rotated ? house.width : house.height;
    const wallMat = this.getMat(def.wallColor);
    const roofMat = this.getMat(def.roofColor);
    const accentMat = this.getMat(def.accentColor);

    switch (def.visualKind) {
      case 'town_square': {
        const plaza = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.05, 0.92), wallMat);
        plaza.position.set(0, 0.025, 0);
        g.add(plaza);

        const basin = new THREE.Mesh(
          new THREE.CylinderGeometry(0.22, 0.25, 0.14, 8),
          this.getMat(0x8c857b)
        );
        basin.position.set(0, 0.12, 0);
        g.add(basin);

        const water = new THREE.Mesh(
          new THREE.CylinderGeometry(0.17, 0.17, 0.04, 8),
          roofMat
        );
        water.position.set(0, 0.19, 0);
        g.add(water);

        for (const [cx, cz] of [
          [-0.3, -0.3],
          [0.3, -0.3],
          [-0.3, 0.3],
          [0.3, 0.3]
        ]) {
          const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.1, 0), accentMat);
          bush.position.set(cx, 0.14, cz);
          g.add(bush);
        }
        break;
      }

      case 'clock_tower': {
        const base = new THREE.Mesh(
          new THREE.BoxGeometry(0.86, 0.06, 0.86),
          this.getMat(0x9e988d)
        );
        base.position.set(0, 0.03, 0);
        g.add(base);

        const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.95, 0.42), wallMat);
        shaft.position.set(0, 0.52, 0);
        g.add(shaft);

        const clockFaceX = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.18, 0.22), accentMat);
        clockFaceX.position.set(0, 0.82, 0);
        g.add(clockFaceX);

        const clockFaceZ = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.45), accentMat);
        clockFaceZ.position.set(0, 0.82, 0);
        g.add(clockFaceZ);

        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.42, 4), roofMat);
        spire.rotation.y = Math.PI * 0.25;
        spire.position.set(0, 1.2, 0);
        g.add(spire);
        break;
      }

      case 'church': {
        const nave = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.48, 0.66), wallMat);
        nave.position.set(0.12, 0.24, 0);
        g.add(nave);

        const naveRoof = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.16, 0.72), roofMat);
        naveRoof.position.set(0.12, 0.56, 0);
        g.add(naveRoof);

        const tower = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.88, 0.44), wallMat);
        tower.position.set(-0.58, 0.44, 0);
        g.add(tower);

        const steeple = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.56, 4), roofMat);
        steeple.rotation.y = Math.PI * 0.25;
        steeple.position.set(-0.58, 1.15, 0);
        g.add(steeple);
        break;
      }

      case 'harbor_lighthouse': {
        const base = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.38, 0.14, 8),
          this.getMat(0x7c858e)
        );
        base.position.set(0, 0.07, 0);
        g.add(base);

        const lowerTower = new THREE.Mesh(
          new THREE.CylinderGeometry(0.2, 0.27, 0.56, 8),
          wallMat
        );
        lowerTower.position.set(0, 0.42, 0);
        g.add(lowerTower);

        const stripe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.18, 0.21, 0.22, 8),
          roofMat
        );
        stripe.position.set(0, 0.8, 0);
        g.add(stripe);

        const upperTower = new THREE.Mesh(
          new THREE.CylinderGeometry(0.16, 0.18, 0.2, 8),
          wallMat
        );
        upperTower.position.set(0, 1.0, 0);
        g.add(upperTower);

        const lantern = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.18, 8),
          accentMat
        );
        lantern.position.set(0, 1.18, 0);
        g.add(lantern);

        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.2, 8), roofMat);
        cap.position.set(0, 1.36, 0);
        g.add(cap);
        break;
      }

      case 'mountain_chapel': {
        const plinth = new THREE.Mesh(
          new THREE.BoxGeometry(0.84, 0.08, 0.84),
          this.getMat(0x6b7280)
        );
        plinth.position.set(0, 0.04, 0);
        g.add(plinth);

        const nave = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.42, 0.72), wallMat);
        nave.position.set(0, 0.29, -0.02);
        g.add(nave);

        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.5, 0.36, 4), roofMat);
        roof.rotation.y = Math.PI * 0.25;
        roof.scale.set(0.9, 1, 1.12);
        roof.position.set(0, 0.68, -0.02);
        g.add(roof);

        const belfry = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.34, 0.22), accentMat);
        belfry.position.set(0, 0.86, 0.16);
        g.add(belfry);

        const spire = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.28, 4), roofMat);
        spire.rotation.y = Math.PI * 0.25;
        spire.position.set(0, 1.16, 0.16);
        g.add(spire);
        break;
      }

      case 'water_tower': {
        const pad = new THREE.Mesh(
          new THREE.BoxGeometry(0.82, 0.06, 0.82),
          this.getMat(0x64748b)
        );
        pad.position.set(0, 0.03, 0);
        g.add(pad);

        const legMat = this.getMat(0x3b4252);
        for (const [lx, lz] of [
          [-0.2, -0.2],
          [0.2, -0.2],
          [-0.2, 0.2],
          [0.2, 0.2]
        ]) {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.68, 0.08), legMat);
          leg.position.set(lx, 0.4, lz);
          g.add(leg);
        }

        const tank = new THREE.Mesh(
          new THREE.CylinderGeometry(0.32, 0.32, 0.38, 10),
          wallMat
        );
        tank.position.set(0, 0.92, 0);
        g.add(tank);

        const band = new THREE.Mesh(
          new THREE.CylinderGeometry(0.335, 0.335, 0.06, 10),
          accentMat
        );
        band.position.set(0, 0.92, 0);
        g.add(band);

        const cap = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.24, 10), roofMat);
        cap.position.set(0, 1.23, 0);
        g.add(cap);
        break;
      }

      case 'alpine_chalet': {
        const bw = spanX > 1 ? spanX - 0.34 : 0.64;
        const bd = spanZ > 1 ? spanZ - 0.34 : 0.58;

        const stoneBase = new THREE.Mesh(
          new THREE.BoxGeometry(bw, 0.2, bd),
          this.getMat(0x7c7b77)
        );
        stoneBase.position.set(0, 0.1, 0);
        g.add(stoneBase);

        const timberUpper = new THREE.Mesh(
          new THREE.BoxGeometry(bw + 0.04, 0.26, bd + 0.04),
          wallMat
        );
        timberUpper.position.set(0, 0.33, 0);
        g.add(timberUpper);

        const balcony = new THREE.Mesh(
          new THREE.BoxGeometry(bw * 0.72, 0.07, 0.12),
          accentMat
        );
        balcony.position.set(0, 0.25, bd * 0.5 + 0.05);
        g.add(balcony);

        const roof = new THREE.Mesh(
          new THREE.ConeGeometry(Math.max(bw, bd) * 0.72, 0.36, 4),
          roofMat
        );
        roof.rotation.y = Math.PI * 0.25;
        roof.scale.set(bw >= bd ? 1.15 : 0.9, 1, bd > bw ? 1.15 : 0.9);
        roof.position.set(0, 0.64, 0);
        g.add(roof);
        break;
      }

      case 'boathouse_row': {
        const deck = new THREE.Mesh(
          new THREE.BoxGeometry(spanX - 0.1, 0.06, spanZ - 0.14),
          this.getMat(0x8a6d4b)
        );
        deck.position.set(0, 0.03, 0);
        g.add(deck);

        const units = Math.max(2, spanX + 1);
        const unitW = (spanX - 0.24) / units;
        const altMat = this.getMat(0x3b6998);
        for (let i = 0; i < units; i++) {
          const ux = -((spanX - 0.24) * 0.5) + unitW * (i + 0.5);
          const h = i % 2 === 0 ? 0.38 : 0.32;
          const bodyMat = i % 3 === 0 ? wallMat : i % 3 === 1 ? accentMat : altMat;
          const body = new THREE.Mesh(
            new THREE.BoxGeometry(unitW - 0.05, h, 0.58),
            bodyMat
          );
          body.position.set(ux, 0.06 + h * 0.5, -0.04);
          g.add(body);

          const roof = new THREE.Mesh(
            new THREE.ConeGeometry(unitW * 0.72, 0.22, 4),
            roofMat
          );
          roof.rotation.y = Math.PI * 0.25;
          roof.scale.set(1, 1, 1.25);
          roof.position.set(ux, 0.06 + h + 0.11, -0.04);
          g.add(roof);
        }
        break;
      }

      case 'brick_mill': {
        const hall = new THREE.Mesh(
          new THREE.BoxGeometry(spanX - 0.2, 0.56, spanZ - 0.24),
          wallMat
        );
        hall.position.set(0, 0.28, 0);
        g.add(hall);

        const bays = 3;
        const bayW = (spanX - 0.24) / bays;
        for (let i = 0; i < bays; i++) {
          const bx = -((spanX - 0.24) * 0.5) + bayW * (i + 0.5);
          const sawRoof = new THREE.Mesh(
            new THREE.BoxGeometry(bayW - 0.04, 0.14, spanZ - 0.22),
            roofMat
          );
          sawRoof.rotation.z = 0.24;
          sawRoof.position.set(bx, 0.62, 0);
          g.add(sawRoof);
        }

        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(spanX - 0.18, 0.05, spanZ - 0.22),
          accentMat
        );
        trim.position.set(0, 0.34, 0);
        g.add(trim);

        const chimney = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.12, 1.15, 7),
          this.getMat(0x5c2e24)
        );
        chimney.position.set((spanX - 0.44) * 0.5, 0.58, -(spanZ - 0.44) * 0.5);
        g.add(chimney);
        break;
      }

      case 'cottage': {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.3, 0.54), wallMat);
        body.position.set(0, 0.15, 0);
        g.add(body);

        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.24, 4), roofMat);
        roof.rotation.y = Math.PI * 0.25;
        roof.position.set(0, 0.42, 0);
        g.add(roof);

        const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.18, 0.09), accentMat);
        chimney.position.set(0.14, 0.44, -0.08);
        g.add(chimney);
        break;
      }

      case 'timber_house': {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.34, 0.54), wallMat);
        body.position.set(0, 0.17, 0);
        g.add(body);

        const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.44, 0.24, 4), roofMat);
        roof.rotation.y = Math.PI * 0.25;
        roof.scale.set(1.2, 1, 0.95);
        roof.position.set(0, 0.46, 0);
        g.add(roof);
        break;
      }

      case 'corner_shop': {
        const body = new THREE.Mesh(new THREE.BoxGeometry(0.74, 0.54, 0.74), wallMat);
        body.position.set(0, 0.27, 0);
        g.add(body);

        const roof = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.09, 0.78), roofMat);
        roof.position.set(0, 0.58, 0);
        g.add(roof);

        const awning = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.16), accentMat);
        awning.position.set(0, 0.22, 0.42);
        g.add(awning);
        break;
      }

      case 'villa': {
        const lawn = new THREE.Mesh(new THREE.BoxGeometry(1.86, 0.04, 0.86), accentMat);
        lawn.position.set(0, 0.02, 0);
        g.add(lawn);

        const body = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.44, 0.62), wallMat);
        body.position.set(-0.18, 0.24, 0);
        g.add(body);

        const roof = new THREE.Mesh(new THREE.ConeGeometry(0.68, 0.26, 4), roofMat);
        roof.rotation.y = Math.PI * 0.25;
        roof.scale.set(1.3, 1, 0.85);
        roof.position.set(-0.18, 0.58, 0);
        g.add(roof);

        const tree = new THREE.Mesh(
          new THREE.DodecahedronGeometry(0.16, 0),
          this.getMat(0x3f8a4a)
        );
        tree.position.set(0.62, 0.22, 0.12);
        g.add(tree);
        break;
      }

      case 'row_houses': {
        const units = Math.max(2, spanX);
        const unitW = (spanX - 0.18) / units;
        for (let i = 0; i < units; i++) {
          const ux = -((spanX - 0.18) * 0.5) + unitW * (i + 0.5);
          const h = i % 2 === 0 ? 0.5 : 0.44;
          const unitBody = new THREE.Mesh(
            new THREE.BoxGeometry(unitW - 0.04, h, 0.68),
            i % 2 === 0 ? wallMat : accentMat
          );
          unitBody.position.set(ux, h * 0.5, 0);
          g.add(unitBody);

          const unitRoof = new THREE.Mesh(
            new THREE.BoxGeometry(unitW, 0.12, 0.72),
            roofMat
          );
          unitRoof.position.set(ux, h + 0.06, 0);
          g.add(unitRoof);
        }
        break;
      }

      case 'brick_tenement': {
        const body = new THREE.Mesh(
          new THREE.BoxGeometry(spanX - 0.2, 0.72, spanZ - 0.22),
          wallMat
        );
        body.position.set(0, 0.36, 0);
        g.add(body);

        const cornice = new THREE.Mesh(
          new THREE.BoxGeometry(spanX - 0.14, 0.1, spanZ - 0.16),
          roofMat
        );
        cornice.position.set(0, 0.77, 0);
        g.add(cornice);

        const trim = new THREE.Mesh(
          new THREE.BoxGeometry(spanX - 0.18, 0.05, spanZ - 0.18),
          accentMat
        );
        trim.position.set(0, 0.44, 0);
        g.add(trim);
        break;
      }

      case 'market_hall': {
        const hall = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.46, 0.74), wallMat);
        hall.position.set(0, 0.23, 0);
        g.add(hall);

        const vault = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.18, 0.62), roofMat);
        vault.position.set(0, 0.55, 0);
        g.add(vault);

        const skylight = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.24), accentMat);
        skylight.position.set(0, 0.66, 0);
        g.add(skylight);
        break;
      }

      case 'courtyard_block': {
        // U-shaped courtyard open toward +Z (street side)
        const yard = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.05, 1.76), accentMat);
        yard.position.set(0, 0.025, 0);
        g.add(yard);

        const wingBack = new THREE.Mesh(new THREE.BoxGeometry(1.76, 0.68, 0.48), wallMat);
        wingBack.position.set(0, 0.34, -0.64);
        g.add(wingBack);

        const wingLeft = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.68, 1.28), wallMat);
        wingLeft.position.set(-0.64, 0.34, 0.24);
        g.add(wingLeft);

        const wingRight = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.68, 1.28), wallMat);
        wingRight.position.set(0.64, 0.34, 0.24);
        g.add(wingRight);

        const roofBack = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.1, 0.52), roofMat);
        roofBack.position.set(0, 0.73, -0.64);
        g.add(roofBack);

        const roofLeft = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 1.32), roofMat);
        roofLeft.position.set(-0.64, 0.73, 0.24);
        g.add(roofLeft);

        const roofRight = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.1, 1.32), roofMat);
        roofRight.position.set(0.64, 0.73, 0.24);
        g.add(roofRight);
        break;
      }

      case 'office_block': {
        const podium = new THREE.Mesh(new THREE.BoxGeometry(1.74, 0.42, 1.74), wallMat);
        podium.position.set(0, 0.21, 0);
        g.add(podium);

        const tower = new THREE.Mesh(new THREE.BoxGeometry(1.24, 0.96, 1.24), wallMat);
        tower.position.set(0, 0.68, 0);
        g.add(tower);

        const band = new THREE.Mesh(new THREE.BoxGeometry(1.28, 0.08, 1.28), accentMat);
        band.position.set(0, 0.82, 0);
        g.add(band);

        const roof = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 1.3), roofMat);
        roof.position.set(0, 1.22, 0);
        g.add(roof);
        break;
      }
    }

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
