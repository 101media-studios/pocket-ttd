import * as THREE from 'three';
import { getShipSpec } from '../data/vehicles';
import { getShipCargoTotal, type Ship } from '../core/vehicles/ShipSystem';
import { WATER_LEVEL } from '../core/world/TerrainGrid';
import { HEIGHT_SCALE } from './TerrainMesh';

const WATER_Y = (WATER_LEVEL + 0.35) * HEIGHT_SCALE;

interface ShipVisualEntry {
  root: THREE.Group;
  cargoMesh: THREE.Mesh;
  wakeMesh: THREE.Mesh;
  specId: string;
}

export class ShipMesh {
  public readonly group = new THREE.Group();
  private readonly entries = new Map<number, ShipVisualEntry>();

  private readonly hullDarkMat = new THREE.MeshStandardMaterial({
    color: 0x1e293b,
    flatShading: true,
    roughness: 0.78
  });
  private readonly deckWoodMat = new THREE.MeshStandardMaterial({
    color: 0xa17c54,
    flatShading: true,
    roughness: 0.85
  });
  private readonly cabinWhiteMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    flatShading: true,
    roughness: 0.7
  });
  private readonly wakeMat = new THREE.MeshBasicMaterial({
    color: 0xe0f2fe,
    transparent: true,
    opacity: 0.42
  });

  public sync(ships: readonly Ship[], dt: number): void {
    const activeIds = new Set<number>();
    const bobPhase = performance.now() * 0.0028;

    for (const ship of ships) {
      if (ship.inDepot) continue;
      activeIds.add(ship.id);

      let entry = this.entries.get(ship.id);
      if (!entry || entry.specId !== ship.specId) {
        if (entry) {
          this.group.remove(entry.root);
        }
        entry = this.createShipVisual(ship);
        this.entries.set(ship.id, entry);
        this.group.add(entry.root);
      }

      const bob = Math.sin(bobPhase + ship.id * 1.7) * 0.015;
      entry.root.position.set(ship.x, WATER_Y + bob, ship.z);
      entry.root.rotation.y = ship.heading;

      const hasCargo = getShipCargoTotal(ship) > 0;
      entry.cargoMesh.visible = hasCargo;
      entry.wakeMesh.visible = ship.speed > 0.12 && dt >= 0;
    }

    for (const [id, entry] of this.entries.entries()) {
      if (!activeIds.has(id)) {
        this.group.remove(entry.root);
        this.entries.delete(id);
      }
    }
  }

  public clear(): void {
    for (const entry of this.entries.values()) {
      this.group.remove(entry.root);
    }
    this.entries.clear();
  }

  private createShipVisual(ship: Ship): ShipVisualEntry {
    const spec = getShipSpec(ship.specId);
    const accentColor = spec?.accentColor ?? 0x2563eb;
    const visualKind = spec?.visualKind ?? 'ship_barge';

    const accentMat = new THREE.MeshStandardMaterial({
      color: accentColor,
      flatShading: true,
      roughness: 0.72
    });

    const root = new THREE.Group();

    const isLarge =
      visualKind === 'ship_barge' ||
      visualKind === 'ship_tanker' ||
      visualKind === 'ship_whaler';
    const hullLen = isLarge ? 0.66 : 0.5;
    const hullW = isLarge ? 0.34 : 0.28;

    // V-wake trail behind stern (-Z): tip touches stern, wide base trails behind
    const wakeMesh = new THREE.Mesh(
      new THREE.ConeGeometry(hullW * 0.85, 0.58, 4),
      this.wakeMat
    );
    wakeMesh.rotation.x = Math.PI * 0.5;
    wakeMesh.rotation.z = Math.PI * 0.25;
    wakeMesh.scale.set(1, 1, 0.08);
    wakeMesh.position.set(0, 0.012, -hullLen * 0.5 - 0.3);
    root.add(wakeMesh);

    // Main hull centered slightly aft + pointed bow pointing forward (+Z)
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(hullW, 0.14, hullLen),
      this.hullDarkMat
    );
    hull.position.set(0, 0.07, -0.04);
    root.add(hull);

    const bow = new THREE.Mesh(
      new THREE.ConeGeometry(hullW * 0.71, 0.24, 4),
      accentMat
    );
    bow.rotation.y = Math.PI * 0.25;
    bow.rotation.x = Math.PI * 0.5;
    bow.scale.set(1, 1, 0.56);
    bow.position.set(0, 0.07, hullLen * 0.5 + 0.08);
    root.add(bow);

    let cargoMesh: THREE.Mesh;

    if (visualKind === 'ship_ferry') {
      const lowerCabin = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.14, 0.42),
        this.cabinWhiteMat
      );
      lowerCabin.position.set(0, 0.19, -0.02);
      root.add(lowerCabin);

      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(0.2, 0.11, 0.18),
        accentMat
      );
      bridge.position.set(0, 0.3, 0.08);
      root.add(bridge);

      cargoMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.08, 0.14, 0.08),
        accentMat
      );
      cargoMesh.position.set(0, 0.36, -0.1);
      root.add(cargoMesh);
    } else if (visualKind === 'ship_trawler' || visualKind === 'ship_whaler') {
      const deck = new THREE.Mesh(
        new THREE.BoxGeometry(hullW * 0.88, 0.04, hullLen * 0.9),
        this.deckWoodMat
      );
      deck.position.set(0, 0.15, -0.04);
      root.add(deck);

      const wheelhouse = new THREE.Mesh(
        new THREE.BoxGeometry(hullW * 0.72, 0.18, 0.18),
        this.cabinWhiteMat
      );
      wheelhouse.position.set(0, 0.24, 0.08);
      root.add(wheelhouse);

      const mast = new THREE.Mesh(
        new THREE.CylinderGeometry(0.018, 0.022, 0.34, 5),
        this.deckWoodMat
      );
      mast.position.set(0, 0.3, -0.12);
      root.add(mast);

      cargoMesh = new THREE.Mesh(
        new THREE.BoxGeometry(hullW * 0.68, 0.1, 0.22),
        accentMat
      );
      cargoMesh.position.set(0, 0.2, -0.16);
      root.add(cargoMesh);
    } else if (visualKind === 'ship_tanker') {
      const bridge = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.22, 0.16),
        this.cabinWhiteMat
      );
      bridge.position.set(0, 0.24, -0.24);
      root.add(bridge);

      cargoMesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.12, 0.12, 0.42, 8),
        accentMat
      );
      cargoMesh.rotation.x = Math.PI * 0.5;
      cargoMesh.position.set(0, 0.18, 0.06);
      root.add(cargoMesh);
    } else {
      const sternCabin = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.18, 0.16),
        this.cabinWhiteMat
      );
      sternCabin.position.set(0, 0.22, -0.24);
      root.add(sternCabin);

      cargoMesh = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.14, 0.36),
        accentMat
      );
      cargoMesh.position.set(0, 0.2, 0.06);
      root.add(cargoMesh);
    }

    return {
      root,
      cargoMesh,
      wakeMesh,
      specId: ship.specId
    };
  }
}
