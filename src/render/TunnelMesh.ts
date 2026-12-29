import * as THREE from 'three';
import type { TerrainGrid } from '../core/world/TerrainGrid';
import type {
  TunnelGrid,
  TunnelMode,
  TunnelPlan,
  TunnelSpan
} from '../core/world/TunnelGrid';
import type { EdgeDir } from '../core/rail/Pathfinder';
import { HEIGHT_SCALE } from './TerrainMesh';

function outerEdgeToYaw(outerEdge: EdgeDir): number {
  switch (outerEdge) {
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

export class TunnelMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();

  private readonly ballastGeo = new THREE.BoxGeometry(0.56, 0.055, 0.18);
  private readonly sleeperGeo = new THREE.BoxGeometry(0.46, 0.028, 0.07);
  private readonly railGeo = new THREE.BoxGeometry(0.045, 0.04, 0.18);
  private readonly roadStripeGeo = new THREE.BoxGeometry(0.04, 0.012, 0.16);
  private readonly pillarGeo = new THREE.BoxGeometry(0.16, HEIGHT_SCALE * 0.96, 0.18);
  private readonly hoodRoofGeo = new THREE.BoxGeometry(0.76, HEIGHT_SCALE * 0.24, 0.54);
  private readonly hoodSideGeo = new THREE.BoxGeometry(0.14, HEIGHT_SCALE * 0.92, 0.46);
  private readonly copingGeo = new THREE.BoxGeometry(0.82, 0.05, 0.22);
  private readonly keystoneGeo = new THREE.BoxGeometry(0.13, HEIGHT_SCALE * 0.3, 0.22);
  private readonly wingWallGeo = new THREE.BoxGeometry(0.1, HEIGHT_SCALE * 0.48, 0.16);
  private readonly boreMaskGeo = new THREE.BoxGeometry(0.44, HEIGHT_SCALE * 0.78, 0.06);
  private readonly ghostMarkerGeo = new THREE.BoxGeometry(0.28, 0.07, 0.28);

  private readonly ballastMat = new THREE.MeshLambertMaterial({ color: 0x6b7280 });
  private readonly roadMat = new THREE.MeshLambertMaterial({ color: 0x4b5563 });
  private readonly roadStripeMat = new THREE.MeshBasicMaterial({ color: 0xe5e7eb });
  private readonly sleeperMat = new THREE.MeshLambertMaterial({ color: 0x4a3728 });
  private readonly railMat = new THREE.MeshStandardMaterial({
    color: 0xd1d5db,
    roughness: 0.4,
    metalness: 0.65
  });
  private readonly stoneMat = new THREE.MeshLambertMaterial({ color: 0x78716c });
  private readonly stoneTrimMat = new THREE.MeshLambertMaterial({ color: 0xa8a29e });
  private readonly darkBoreMat = new THREE.MeshBasicMaterial({ color: 0x090b0e });

  private readonly ghostValidMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.74
  });
  private readonly ghostInvalidMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.74
  });

  constructor() {
    this.group.add(this.builtGroup, this.ghostGroup);
  }

  public rebuild(tunnelGrid: TunnelGrid): void {
    this.builtGroup.clear();

    for (const span of tunnelGrid.getAllTunnels()) {
      this.addBuiltSpan(span);
    }
  }

  public setGhostTunnel(
    terrain: TerrainGrid,
    plan: TunnelPlan | null,
    affordable: boolean
  ): void {
    this.ghostGroup.clear();
    if (!plan) return;

    const mat = plan.valid && affordable ? this.ghostValidMat : this.ghostInvalidMat;

    if (!plan.valid) {
      if (!terrain.isValidTile(plan.entranceX, plan.entranceY)) return;
      const baseY = plan.elevation * HEIGHT_SCALE;
      const blocked = this.createGhostPortal(mat);
      blocked.position.set(plan.entranceX + 0.5, baseY, plan.entranceY + 0.5);
      blocked.rotation.y = plan.axis === 'x' ? Math.PI * 0.5 : 0;
      this.ghostGroup.add(blocked);

      if (
        (plan.exitX !== plan.entranceX || plan.exitY !== plan.entranceY) &&
        terrain.isValidTile(plan.exitX, plan.exitY)
      ) {
        const exitY = terrain.getTileMinHeight(plan.exitX, plan.exitY) * HEIGHT_SCALE;
        const marker = new THREE.Mesh(this.ghostMarkerGeo, mat);
        marker.position.set(plan.exitX + 0.5, exitY + 0.16, plan.exitY + 0.5);
        this.ghostGroup.add(marker);
      }
      return;
    }

    const baseY = plan.elevation * HEIGHT_SCALE;
    const startOuter: EdgeDir = plan.axis === 'x' ? 'W' : 'N';
    const endOuter: EdgeDir = plan.axis === 'x' ? 'E' : 'S';

    const startGhost = this.createGhostPortal(mat);
    startGhost.position.set(plan.startX + 0.5, baseY, plan.startY + 0.5);
    startGhost.rotation.y = outerEdgeToYaw(startOuter);

    const endGhost = this.createGhostPortal(mat);
    endGhost.position.set(plan.endX + 0.5, baseY, plan.endY + 0.5);
    endGhost.rotation.y = outerEdgeToYaw(endOuter);

    this.ghostGroup.add(startGhost, endGhost);

    const steps =
      plan.axis === 'x' ? plan.endX - plan.startX : plan.endY - plan.startY;
    for (let s = 1; s < steps; s++) {
      const tx = plan.axis === 'x' ? plan.startX + s : plan.startX;
      const ty = plan.axis === 'y' ? plan.startY + s : plan.startY;
      if (!terrain.isValidTile(tx, ty)) continue;
      const { nw, ne, se, sw } = terrain.getTileCorners(tx, ty);
      const surfaceY = ((nw + ne + se + sw) * 0.25) * HEIGHT_SCALE;
      const dot = new THREE.Mesh(this.ghostMarkerGeo, mat);
      dot.position.set(tx + 0.5, surfaceY + 0.14, ty + 0.5);
      this.ghostGroup.add(dot);
    }
  }

  public clearGhost(): void {
    this.ghostGroup.clear();
  }

  private addBuiltSpan(span: TunnelSpan): void {
    const startOuter: EdgeDir = span.axis === 'x' ? 'W' : 'N';
    const endOuter: EdgeDir = span.axis === 'x' ? 'E' : 'S';

    this.builtGroup.add(
      this.createPortalAssembly(
        span.startX,
        span.startY,
        span.elevation,
        startOuter,
        span.mode
      ),
      this.createPortalAssembly(
        span.endX,
        span.endY,
        span.elevation,
        endOuter,
        span.mode
      )
    );
  }

  private createPortalAssembly(
    tx: number,
    ty: number,
    elevation: number,
    outerEdge: EdgeDir,
    mode: TunnelMode
  ): THREE.Group {
    const root = new THREE.Group();
    root.position.set(tx + 0.5, elevation * HEIGHT_SCALE, ty + 0.5);
    root.rotation.y = outerEdgeToYaw(outerEdge);

    if (mode === 'road') {
      const apron = new THREE.Mesh(this.ballastGeo, this.roadMat);
      apron.position.set(0, 0.028, 0.43);
      root.add(apron);

      const stripe = new THREE.Mesh(this.roadStripeGeo, this.roadStripeMat);
      stripe.position.set(0, 0.058, 0.44);
      root.add(stripe);
    } else {
      const ballast = new THREE.Mesh(this.ballastGeo, this.ballastMat);
      ballast.position.set(0, 0.028, 0.43);
      root.add(ballast);

      const sleeper = new THREE.Mesh(this.sleeperGeo, this.sleeperMat);
      sleeper.position.set(0, 0.055, 0.45);
      root.add(sleeper);

      for (const rx of [-0.14, 0.14]) {
        const rail = new THREE.Mesh(this.railGeo, this.railMat);
        rail.position.set(rx, 0.072, 0.43);
        root.add(rail);
      }
    }

    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(this.pillarGeo, this.stoneMat);
      pillar.position.set(side * 0.3, HEIGHT_SCALE * 0.48, 0.34);
      root.add(pillar);

      const hoodSide = new THREE.Mesh(this.hoodSideGeo, this.stoneMat);
      hoodSide.position.set(side * 0.31, HEIGHT_SCALE * 0.46, 0.08);
      root.add(hoodSide);

      const wing = new THREE.Mesh(this.wingWallGeo, this.stoneMat);
      wing.position.set(side * 0.36, HEIGHT_SCALE * 0.24, 0.44);
      wing.rotation.y = side * -0.18;
      root.add(wing);
    }

    const hoodRoof = new THREE.Mesh(this.hoodRoofGeo, this.stoneMat);
    hoodRoof.position.set(0, HEIGHT_SCALE * 0.92, 0.16);
    root.add(hoodRoof);

    const coping = new THREE.Mesh(this.copingGeo, this.stoneTrimMat);
    coping.position.set(0, HEIGHT_SCALE * 1.06, 0.34);
    root.add(coping);

    const keystone = new THREE.Mesh(this.keystoneGeo, this.stoneTrimMat);
    keystone.position.set(0, HEIGHT_SCALE * 0.92, 0.35);
    root.add(keystone);

    const boreMask = new THREE.Mesh(this.boreMaskGeo, this.darkBoreMat);
    boreMask.position.set(0, HEIGHT_SCALE * 0.44, 0.37);
    root.add(boreMask);

    return root;
  }

  private createGhostPortal(mat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    for (const side of [-1, 1]) {
      const pillar = new THREE.Mesh(this.pillarGeo, mat);
      pillar.position.set(side * 0.3, HEIGHT_SCALE * 0.48, 0.34);
      g.add(pillar);
    }
    const hoodRoof = new THREE.Mesh(this.hoodRoofGeo, mat);
    hoodRoof.position.set(0, HEIGHT_SCALE * 0.92, 0.16);
    const ballast = new THREE.Mesh(this.ballastGeo, mat);
    ballast.position.set(0, 0.03, 0.43);
    g.add(hoodRoof, ballast);
    return g;
  }
}
