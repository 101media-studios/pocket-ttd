import * as THREE from 'three';
import { getIndustryDef, type IndustryDef } from '../data/industries';
import { IndustrySystem, type IndustryInstance } from '../core/economy/IndustrySystem';
import { WATER_LEVEL } from '../core/world/TerrainGrid';
import { fitModelToFootprint, getCachedModelClone, loadModelClone } from './ModelCache';
import { HEIGHT_SCALE } from './TerrainMesh';

const WATER_SURFACE_Y = (WATER_LEVEL + 0.35) * HEIGHT_SCALE;

export class IndustryMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly matCache = new Map<number, THREE.MeshStandardMaterial>();
  private rebuildSeq = 0;

  constructor() {
    this.group.add(this.builtGroup);
  }

  public rebuild(industrySystem: IndustrySystem): void {
    this.rebuildSeq++;
    this.clearGroup(this.builtGroup);

    for (const ind of industrySystem.getAllIndustries()) {
      const def = getIndustryDef(ind.defId);
      if (!def) continue;
      this.addIndustryModel(ind, def, this.rebuildSeq);
    }
  }

  public dispose(): void {
    this.rebuildSeq++;
    this.clearGroup(this.builtGroup);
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

  private disposeObjectGeometries(target: THREE.Object3D): void {
    target.traverse((obj) => {
      if (obj instanceof THREE.Mesh && !obj.userData.sharedAsset) {
        obj.geometry.dispose();
      }
    });
  }

  private clearGroup(target: THREE.Group): void {
    while (target.children.length > 0) {
      const child = target.children[0];
      target.remove(child);
      this.disposeObjectGeometries(child);
    }
  }

  private addIndustryModel(ind: IndustryInstance, def: IndustryDef, seq: number): void {
    const g = new THREE.Group();
    const y = def.placementOnWater ? WATER_SURFACE_Y : ind.elevation * HEIGHT_SCALE;
    g.position.set(ind.tx + ind.width * 0.5, y, ind.ty + ind.height * 0.5);

    if (def.modelPath) {
      const fitOpts = {
        targetWidth: ind.width,
        targetDepth: ind.height,
        authoredTiles: def.modelAuthoredTiles,
        authoredWidth: def.modelAuthoredWidth,
        authoredDepth: def.modelAuthoredDepth,
        scaleMultiplier: def.modelScale ?? 1,
        rotationDeg: def.modelRotationDeg ?? 0,
        autoCenterXZ: false,
        autoGroundY: false
      };

      const cached = getCachedModelClone(def.modelPath);
      if (cached) {
        g.add(fitModelToFootprint(cached, fitOpts));
      } else {
        const fallback = this.buildProceduralVisual(ind, def);
        g.add(fallback);

        loadModelClone(def.modelPath)
          .then((clone) => {
            if (seq !== this.rebuildSeq || !g.parent) return;
            g.remove(fallback);
            this.disposeObjectGeometries(fallback);
            g.add(fitModelToFootprint(clone, fitOpts));
          })
          .catch(() => {
            // Keep procedural fallback visible if .glb could not be loaded
          });
      }
    } else {
      g.add(this.buildProceduralVisual(ind, def));
    }

    this.builtGroup.add(g);
  }

  private buildProceduralVisual(ind: IndustryInstance, def: IndustryDef): THREE.Group {
    const visual = new THREE.Group();

    const yardMat = this.getMat(0x6e6559);
    const primaryMat = this.getMat(def.primaryColor);
    const accentMat = this.getMat(def.accentColor);
    const darkMat = this.getMat(0x2a2e33);
    const whiteMat = this.getMat(0xf1f5f9);

    // Marine offshore visuals float on WATER_SURFACE_Y without a dirt ground pad
    if (def.placementOnWater) {
      switch (def.visualKind) {
        case 'coastal_fishery':
        case 'tuna_grounds': {
          const ringRadius = def.visualKind === 'tuna_grounds' ? 0.36 : 0.3;
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2;
            const floatBall = new THREE.Mesh(
              new THREE.SphereGeometry(0.055, 6, 5),
              accentMat
            );
            floatBall.position.set(Math.cos(a) * ringRadius, 0.03, Math.sin(a) * ringRadius);
            visual.add(floatBall);
          }

          // Center marker mast + leaping fish silhouettes
          const pole = new THREE.Mesh(
            new THREE.CylinderGeometry(0.02, 0.025, 0.32, 5),
            whiteMat
          );
          pole.position.set(0, 0.16, 0);
          visual.add(pole);

          const flag = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.08, 0.02), accentMat);
          flag.position.set(0.07, 0.28, 0);
          visual.add(flag);

          for (const [fx, fz, rot] of [
            [-0.12, 0.1, 0.5],
            [0.14, -0.08, -0.4]
          ]) {
            const fish = new THREE.Mesh(
              new THREE.ConeGeometry(0.05, 0.16, 5),
              primaryMat
            );
            fish.rotation.z = rot;
            fish.position.set(fx, 0.07, fz);
            visual.add(fish);
          }
          return visual;
        }

        case 'whale_grounds': {
          // Surfacing whale back + tail fluke + mist spout + marker buoy
          const whaleBack = new THREE.Mesh(
            new THREE.BoxGeometry(0.36, 0.16, 0.78),
            primaryMat
          );
          whaleBack.position.set(-0.12, 0.03, 0.05);
          visual.add(whaleBack);

          const tailFluke = new THREE.Mesh(
            new THREE.BoxGeometry(0.46, 0.05, 0.18),
            primaryMat
          );
          tailFluke.position.set(-0.12, 0.09, -0.4);
          tailFluke.rotation.x = 0.35;
          visual.add(tailFluke);

          const spout = new THREE.Mesh(
            new THREE.ConeGeometry(0.14, 0.42, 6),
            accentMat
          );
          spout.rotation.x = Math.PI;
          spout.position.set(-0.12, 0.32, 0.24);
          visual.add(spout);

          const buoy = new THREE.Mesh(
            new THREE.CylinderGeometry(0.07, 0.09, 0.22, 6),
            this.getMat(0xdc2626)
          );
          buoy.position.set(0.45, 0.1, -0.35);
          visual.add(buoy);
          return visual;
        }

        case 'oil_rig': {
          // 4 steel legs down to seabed + raised platform deck + derrick tower + helipad
          for (const lx of [-0.58, 0.58]) {
            for (const lz of [-0.58, 0.58]) {
              const leg = new THREE.Mesh(
                new THREE.CylinderGeometry(0.09, 0.11, 0.95, 7),
                accentMat
              );
              leg.position.set(lx, 0.12, lz);
              visual.add(leg);
            }
          }

          const deck = new THREE.Mesh(
            new THREE.BoxGeometry(1.52, 0.14, 1.52),
            accentMat
          );
          deck.position.set(0, 0.58, 0);
          visual.add(deck);

          const quarters = new THREE.Mesh(
            new THREE.BoxGeometry(0.58, 0.32, 0.52),
            whiteMat
          );
          quarters.position.set(-0.36, 0.81, -0.34);
          visual.add(quarters);

          const derrick = new THREE.Mesh(
            new THREE.ConeGeometry(0.28, 0.95, 4),
            primaryMat
          );
          derrick.position.set(0.26, 1.12, 0.18);
          visual.add(derrick);

          const helipad = new THREE.Mesh(
            new THREE.CylinderGeometry(0.32, 0.32, 0.05, 10),
            this.getMat(0x0f766e)
          );
          helipad.position.set(-0.38, 0.99, 0.38);
          visual.add(helipad);
          return visual;
        }

        default:
          break;
      }
    }

    // Land industrial pad
    const pad = new THREE.Mesh(
      new THREE.BoxGeometry(ind.width - 0.14, 0.08, ind.height - 0.14),
      yardMat
    );
    pad.position.set(0, 0.04, 0);
    visual.add(pad);

    switch (def.visualKind) {
      case 'forest_camp': {
        const cabin = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.42, 0.7), accentMat);
        cabin.position.set(-0.7, 0.25, -0.6);
        visual.add(cabin);

        for (const [px, pz] of [
          [0.6, -0.5],
          [0.6, 0.4],
          [-0.4, 0.65]
        ]) {
          const logPile = new THREE.Mesh(
            new THREE.BoxGeometry(0.9, 0.26, 0.42),
            this.getMat(0x9c6b3b)
          );
          logPile.position.set(px, 0.18, pz);
          visual.add(logPile);
        }

        for (const [tx, tz] of [
          [-0.9, 0.2],
          [0.0, -0.8],
          [0.95, 0.9]
        ]) {
          const cone = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.85, 6), primaryMat);
          cone.position.set(tx, 0.52, tz);
          visual.add(cone);
        }
        break;
      }

      case 'sawmill': {
        const hall = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.55, 1.15), primaryMat);
        hall.position.set(-0.45, 0.32, 0);
        visual.add(hall);

        const roof = new THREE.Mesh(new THREE.BoxGeometry(1.65, 0.16, 1.25), accentMat);
        roof.position.set(-0.45, 0.67, 0);
        visual.add(roof);

        const stack = new THREE.Mesh(
          new THREE.CylinderGeometry(0.1, 0.14, 1.05, 7),
          darkMat
        );
        stack.position.set(0.2, 0.56, -0.4);
        visual.add(stack);

        const planks = new THREE.Mesh(
          new THREE.BoxGeometry(0.75, 0.3, 0.95),
          this.getMat(0xc49a6c)
        );
        planks.position.set(0.85, 0.2, 0.15);
        visual.add(planks);
        break;
      }

      case 'coal_mine': {
        const hoist = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.52, 0.95), accentMat);
        hoist.position.set(-0.7, 0.3, 0);
        visual.add(hoist);

        const tower = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.1, 0.55), darkMat);
        tower.position.set(0.15, 0.58, -0.1);
        visual.add(tower);

        const heap = new THREE.Mesh(new THREE.ConeGeometry(0.58, 0.55, 7), primaryMat);
        heap.position.set(0.9, 0.32, 0.15);
        visual.add(heap);
        break;
      }

      case 'power_plant': {
        const hall = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.78, 1.5), primaryMat);
        hall.position.set(-0.35, 0.43, -0.2);
        visual.add(hall);

        const roof = new THREE.Mesh(new THREE.BoxGeometry(1.78, 0.14, 1.58), accentMat);
        roof.position.set(-0.35, 0.88, -0.2);
        visual.add(roof);

        for (const sz of [-0.55, 0.2]) {
          const chimney = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.17, 1.45, 8),
            this.getMat(0xb8aea2)
          );
          chimney.position.set(0.75, 0.76, sz);
          visual.add(chimney);
        }

        const coalYard = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.24, 0.7), darkMat);
        coalYard.position.set(0.3, 0.18, 0.85);
        visual.add(coalYard);
        break;
      }

      case 'oil_refinery': {
        // Cylindrical storage tanks + distillation columns + flare tower
        for (const [tx, tz] of [
          [-0.75, -0.7],
          [-0.75, 0.2],
          [0.05, 0.75]
        ]) {
          const tank = new THREE.Mesh(
            new THREE.CylinderGeometry(0.38, 0.38, 0.52, 10),
            whiteMat
          );
          tank.position.set(tx, 0.3, tz);
          visual.add(tank);
        }

        const cracker = new THREE.Mesh(
          new THREE.BoxGeometry(0.95, 0.68, 0.85),
          primaryMat
        );
        cracker.position.set(0.55, 0.38, -0.45);
        visual.add(cracker);

        for (const cx of [0.25, 0.82]) {
          const col = new THREE.Mesh(
            new THREE.CylinderGeometry(0.12, 0.14, 1.25, 8),
            accentMat
          );
          col.position.set(cx, 0.66, -0.45);
          visual.add(col);
        }

        const flareStack = new THREE.Mesh(
          new THREE.CylinderGeometry(0.05, 0.08, 1.55, 6),
          darkMat
        );
        flareStack.position.set(0.95, 0.82, 0.82);
        visual.add(flareStack);

        const flame = new THREE.Mesh(
          new THREE.ConeGeometry(0.1, 0.24, 6),
          this.getMat(0xf97316)
        );
        flame.position.set(0.95, 1.68, 0.82);
        visual.add(flame);
        break;
      }

      default:
        break;
    }

    return visual;
  }
}
