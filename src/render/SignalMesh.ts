import * as THREE from 'three';
import { edgeToOffset, oppositeEdge, type EdgeDir } from '../core/rail/Pathfinder';
import type {
  Signal,
  SignalGrid,
  SignalMode,
  SignalPlan
} from '../core/rail/SignalGrid';
import type { TerrainGrid } from '../core/world/TerrainGrid';

interface SemaphoreVisual {
  signalId: number;
  direction: 'ab' | 'ba';
  armPivot: THREE.Group;
  frontLens: THREE.Mesh;
  backLens: THREE.Mesh;
  currentAngle: number;
}

interface HeightMapping {
  offset: number;
  scale: number;
}

const CLEAR_ANGLE_RAD = 0.74; // ~42 degrees upward
const TRACK_RIGHT_OFFSET = 0.28;
const DEFAULT_HEIGHT_SCALE = 0.35;

const calibrationRaycaster = new THREE.Raycaster();
const downVector = new THREE.Vector3(0, -1, 0);
const rayOrigin = new THREE.Vector3();

function sampleTileRawElev(
  terrain: TerrainGrid,
  tx: number,
  ty: number,
  u: number,
  v: number
): number {
  if (!terrain.isValidTile(tx, ty)) return 0;
  const cu = Math.max(0, Math.min(1, u));
  const cv = Math.max(0, Math.min(1, v));
  const { nw, ne, se, sw } = terrain.getTileCorners(tx, ty);
  const top = nw * (1 - cu) + ne * cu;
  const bottom = sw * (1 - cu) + se * cv * 0 + se * cu;
  return top * (1 - cv) + (sw * (1 - cu) + se * cu) * cv;
}

/**
 * Computes exact position (u, v) and unit forward tangent (fx, fz) at fraction `t` (0..1)
 * along either a straight track or a concentric R=0.5 circular corner arc.
 */
function computeTrackPointAndTangent(
  enterEdge: EdgeDir,
  exitEdge: EdgeDir,
  t: number
): { u: number; v: number; fx: number; fz: number } {
  const [u0, v0] = edgeToOffset(enterEdge);
  const [u1, v1] = edgeToOffset(exitEdge);

  if (oppositeEdge(enterEdge) === exitEdge) {
    const dx = u1 - u0;
    const dz = v1 - v0;
    const len = Math.hypot(dx, dz) || 1;
    return {
      u: u0 + dx * t,
      v: v0 + dz * t,
      fx: dx / len,
      fz: dz / len
    };
  }

  const cornerU = u0 === 0 || u1 === 0 ? 0 : 1;
  const cornerV = v0 === 0 || v1 === 0 ? 0 : 1;
  const a0 = Math.atan2(v0 - cornerV, u0 - cornerU);
  const a1 = Math.atan2(v1 - cornerV, u1 - cornerU);

  let delta = a1 - a0;
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;

  const angle = a0 + delta * t;
  const u = cornerU + 0.5 * Math.cos(angle);
  const v = cornerV + 0.5 * Math.sin(angle);
  const sign = delta >= 0 ? 1 : -1;
  const fx = -Math.sin(angle) * sign;
  const fz = Math.cos(angle) * sign;

  return { u, v, fx, fz };
}

function createChevronGeometry(
  width: number,
  length: number,
  height: number
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, length * 0.5);
  shape.lineTo(width * 0.5, -length * 0.35);
  shape.lineTo(0, -length * 0.12);
  shape.lineTo(-width * 0.5, -length * 0.35);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: false
  });
  geo.rotateX(Math.PI * 0.5);
  return geo;
}

export class SignalMesh {
  public readonly group = new THREE.Group();
  private readonly builtGroup = new THREE.Group();
  private readonly ghostGroup = new THREE.Group();
  private readonly visuals: SemaphoreVisual[] = [];
  private readonly surfaceScaleCache = new WeakMap<THREE.Object3D, HeightMapping>();

  // Compact low-poly geometries proportional to trains & track bed
  private readonly tieGeo = new THREE.BoxGeometry(TRACK_RIGHT_OFFSET, 0.03, 0.075);
  private readonly plinthGeo = new THREE.BoxGeometry(0.11, 0.16, 0.11);
  private readonly mastGeo = new THREE.BoxGeometry(0.042, 0.52, 0.042);
  private readonly finialGeo = new THREE.ConeGeometry(0.038, 0.075, 4);
  private readonly lampBoxGeo = new THREE.BoxGeometry(0.075, 0.08, 0.07);
  private readonly lensGeo = new THREE.BoxGeometry(0.05, 0.05, 0.018);
  private readonly bladeGeo = new THREE.BoxGeometry(0.18, 0.055, 0.018);
  private readonly stripeGeo = new THREE.BoxGeometry(0.038, 0.057, 0.022);
  private readonly oneWayArrowGeo = createChevronGeometry(0.2, 0.26, 0.026);
  private readonly ghostArrowGeo = createChevronGeometry(0.3, 0.36, 0.04);

  // Shared materials
  private readonly tieMat = new THREE.MeshLambertMaterial({ color: 0x4a3728 });
  private readonly plinthMat = new THREE.MeshLambertMaterial({ color: 0x6b7280 });
  private readonly mastMat = new THREE.MeshLambertMaterial({ color: 0x27272a });
  private readonly whiteMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  private readonly bladeMat = new THREE.MeshLambertMaterial({ color: 0xdc2626 });
  private readonly oneWayArrowMat = new THREE.MeshLambertMaterial({ color: 0xfacc15 });
  private readonly redLensMat = new THREE.MeshBasicMaterial({ color: 0xff3b30 });
  private readonly greenLensMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  private readonly ghostValidMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.75
  });
  private readonly ghostInvalidMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.75
  });

  constructor() {
    this.group.add(this.builtGroup, this.ghostGroup);
  }

  public rebuild(
    terrain: TerrainGrid,
    signalGrid: SignalGrid,
    terrainSurface?: THREE.Object3D
  ): void {
    this.builtGroup.clear();
    this.visuals.length = 0;

    const mapping = this.resolveHeightMapping(terrain, terrainSurface);

    for (const sig of signalGrid.getAllSignals()) {
      const alongT = sig.mode === 'twoway' ? 0.38 : 0.5;
      if (sig.mode === 'twoway' || sig.mode === 'ab') {
        this.addBuiltHead(
          terrain,
          mapping,
          sig,
          sig.edgeA,
          sig.edgeB,
          alongT,
          'ab',
          sig.redAB
        );
      }
      if (sig.mode === 'twoway' || sig.mode === 'ba') {
        this.addBuiltHead(
          terrain,
          mapping,
          sig,
          sig.edgeB,
          sig.edgeA,
          alongT,
          'ba',
          sig.redBA
        );
      }
      if (sig.mode === 'ab') {
        this.addTrackDirectionMarker(
          terrain,
          mapping,
          sig.tx,
          sig.ty,
          sig.edgeA,
          sig.edgeB
        );
      } else if (sig.mode === 'ba') {
        this.addTrackDirectionMarker(
          terrain,
          mapping,
          sig.tx,
          sig.ty,
          sig.edgeB,
          sig.edgeA
        );
      }
    }
  }

  public sync(signalGrid: SignalGrid, dt: number): void {
    const step = Math.min(1, dt * 10);
    for (const vis of this.visuals) {
      const sig = signalGrid.getSignalAt(
        Math.floor(vis.armPivot.parent?.position.x ?? -1),
        Math.floor(vis.armPivot.parent?.position.z ?? -1)
      ) ?? this.findSignalById(signalGrid, vis.signalId);
      if (!sig) continue;

      const isRed = vis.direction === 'ab' ? sig.redAB : sig.redBA;
      const targetAngle = isRed ? 0 : CLEAR_ANGLE_RAD;
      vis.currentAngle += (targetAngle - vis.currentAngle) * step;
      vis.armPivot.rotation.z = vis.currentAngle;

      const mat = isRed ? this.redLensMat : this.greenLensMat;
      vis.frontLens.material = mat;
      vis.backLens.material = mat;
    }
  }

  public setGhostSignal(
    terrain: TerrainGrid,
    plan: SignalPlan | null,
    affordable: boolean,
    terrainSurface?: THREE.Object3D
  ): void {
    this.ghostGroup.clear();
    if (!plan || !terrain.isValidTile(plan.tx, plan.ty)) return;

    const mapping = this.resolveHeightMapping(terrain, terrainSurface);
    const mat = plan.valid && affordable ? this.ghostValidMat : this.ghostInvalidMat;

    if (!plan.valid) {
      const groundY = this.sampleWorldY(terrain, mapping, plan.tx, plan.ty, 0.5, 0.5);
      const post = this.createGhostMast(mat);
      post.position.set(plan.tx + 0.5, groundY, plan.ty + 0.5);
      this.ghostGroup.add(post);
      return;
    }

    const addDirGhost = (enterEdge: EdgeDir, exitEdge: EdgeDir, alongT: number): void => {
      const { u, v, fx, fz } = computeTrackPointAndTangent(enterEdge, exitEdge, alongT);
      const rx = -fz;
      const rz = fx;

      const postU = u + rx * TRACK_RIGHT_OFFSET;
      const postV = v + rz * TRACK_RIGHT_OFFSET;
      const postY = this.sampleWorldY(terrain, mapping, plan.tx, plan.ty, postU, postV);

      const post = this.createGhostMast(mat);
      post.position.set(plan.tx + postU, postY, plan.ty + postV);
      post.rotation.y = Math.atan2(fx, fz);
      this.ghostGroup.add(post);

      const arrowY = this.sampleWorldY(terrain, mapping, plan.tx, plan.ty, u, v);
      const arrow = new THREE.Mesh(this.ghostArrowGeo, mat);
      arrow.position.set(plan.tx + u, arrowY + 0.1, plan.ty + v);
      arrow.rotation.y = Math.atan2(fx, fz);
      this.ghostGroup.add(arrow);
    };

    const mode: SignalMode = plan.mode;
    if (mode === 'twoway') {
      addDirGhost(plan.edgeA, plan.edgeB, 0.36);
      addDirGhost(plan.edgeB, plan.edgeA, 0.36);
    } else if (mode === 'ab') {
      addDirGhost(plan.edgeA, plan.edgeB, 0.5);
    } else {
      addDirGhost(plan.edgeB, plan.edgeA, 0.5);
    }
  }

  public clearGhost(): void {
    this.ghostGroup.clear();
  }

  private sampleWorldY(
    terrain: TerrainGrid,
    mapping: HeightMapping,
    tx: number,
    ty: number,
    u: number,
    v: number
  ): number {
    return mapping.offset + sampleTileRawElev(terrain, tx, ty, u, v) * mapping.scale;
  }

  private resolveHeightMapping(
    terrain: TerrainGrid,
    terrainSurface?: THREE.Object3D
  ): HeightMapping {
    if (!terrainSurface) {
      return { offset: 0, scale: DEFAULT_HEIGHT_SCALE };
    }
    const cached = this.surfaceScaleCache.get(terrainSurface);
    if (cached) return cached;

    terrainSurface.updateMatrixWorld(true);

    let firstSample: { h: number; y: number } | null = null;
    for (let ty = 1; ty < terrain.height - 1; ty += 2) {
      for (let tx = 1; tx < terrain.width - 1; tx += 2) {
        if (terrain.isWaterTile(tx, ty) || terrain.getSlopeMask(tx, ty) !== 0) {
          continue;
        }
        const h = terrain.getTileMinHeight(tx, ty);
        if (firstSample && firstSample.h === h) continue;

        rayOrigin.set(tx + 0.5, 200, ty + 0.5);
        calibrationRaycaster.set(rayOrigin, downVector);
        const hits = calibrationRaycaster.intersectObject(terrainSurface, false);
        if (hits.length === 0) continue;

        const y = hits[0].point.y;
        if (!firstSample) {
          firstSample = { h, y };
        } else {
          const scale = (y - firstSample.y) / (h - firstSample.h);
          const offset = firstSample.y - firstSample.h * scale;
          const mapping = { offset, scale };
          this.surfaceScaleCache.set(terrainSurface, mapping);
          return mapping;
        }
      }
    }

    if (firstSample) {
      const scale = firstSample.h > 0 ? firstSample.y / firstSample.h : DEFAULT_HEIGHT_SCALE;
      const offset = firstSample.y - firstSample.h * scale;
      const mapping = { offset, scale };
      this.surfaceScaleCache.set(terrainSurface, mapping);
      return mapping;
    }

    return { offset: 0, scale: DEFAULT_HEIGHT_SCALE };
  }

  private findSignalById(signalGrid: SignalGrid, id: number): Signal | undefined {
    for (const s of signalGrid.getAllSignals()) {
      if (s.id === id) return s;
    }
    return undefined;
  }

  private addBuiltHead(
    terrain: TerrainGrid,
    mapping: HeightMapping,
    sig: Signal,
    enterEdge: EdgeDir,
    exitEdge: EdgeDir,
    alongT: number,
    direction: 'ab' | 'ba',
    isRed: boolean
  ): void {
    const { u, v, fx, fz } = computeTrackPointAndTangent(enterEdge, exitEdge, alongT);
    const rx = -fz;
    const rz = fx;

    const postU = u + rx * TRACK_RIGHT_OFFSET;
    const postV = v + rz * TRACK_RIGHT_OFFSET;
    const groundY = this.sampleWorldY(terrain, mapping, sig.tx, sig.ty, postU, postV);
    const trackY = this.sampleWorldY(terrain, mapping, sig.tx, sig.ty, u, v);

    const root = new THREE.Group();
    root.position.set(sig.tx + postU, groundY, sig.ty + postV);
    root.rotation.y = Math.atan2(fx, fz);

    // Timber headblock sleeper linking the signal base directly to the rail bed
    const tie = new THREE.Mesh(this.tieGeo, this.tieMat);
    tie.position.set(
      TRACK_RIGHT_OFFSET * 0.5,
      (trackY - groundY) * 0.5 + 0.015,
      0
    );
    root.add(tie);

    const plinth = new THREE.Mesh(this.plinthGeo, this.plinthMat);
    plinth.position.y = 0.01;
    root.add(plinth);

    const mast = new THREE.Mesh(this.mastGeo, this.mastMat);
    mast.position.y = 0.28;
    root.add(mast);

    const finial = new THREE.Mesh(this.finialGeo, this.whiteMat);
    finial.position.y = 0.575;
    finial.rotation.y = Math.PI * 0.25;
    root.add(finial);

    const lampBox = new THREE.Mesh(this.lampBoxGeo, this.mastMat);
    lampBox.position.set(0.01, 0.47, 0);
    root.add(lampBox);

    const lensMat = isRed ? this.redLensMat : this.greenLensMat;
    const frontLens = new THREE.Mesh(this.lensGeo, lensMat);
    frontLens.position.set(0.01, 0.47, -0.038);
    const backLens = new THREE.Mesh(this.lensGeo, lensMat);
    backLens.position.set(0.01, 0.47, 0.038);
    root.add(frontLens, backLens);

    const armPivot = new THREE.Group();
    armPivot.position.set(0.02, 0.47, -0.022);

    const blade = new THREE.Mesh(this.bladeGeo, this.bladeMat);
    blade.position.set(0.085, 0, 0);
    const stripe = new THREE.Mesh(this.stripeGeo, this.whiteMat);
    stripe.position.set(0.125, 0, 0);
    armPivot.add(blade, stripe);

    const initialAngle = isRed ? 0 : CLEAR_ANGLE_RAD;
    armPivot.rotation.z = initialAngle;
    root.add(armPivot);

    this.builtGroup.add(root);
    this.visuals.push({
      signalId: sig.id,
      direction,
      armPivot,
      frontLens,
      backLens,
      currentAngle: initialAngle
    });
  }

  private addTrackDirectionMarker(
    terrain: TerrainGrid,
    mapping: HeightMapping,
    tx: number,
    ty: number,
    enterEdge: EdgeDir,
    exitEdge: EdgeDir
  ): void {
    const { u, v, fx, fz } = computeTrackPointAndTangent(enterEdge, exitEdge, 0.5);
    const groundY = this.sampleWorldY(terrain, mapping, tx, ty, u, v);
    const marker = new THREE.Mesh(this.oneWayArrowGeo, this.oneWayArrowMat);
    marker.position.set(tx + u, groundY + 0.055, ty + v);
    marker.rotation.y = Math.atan2(fx, fz);
    this.builtGroup.add(marker);
  }

  private createGhostMast(mat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const tie = new THREE.Mesh(this.tieGeo, mat);
    tie.position.set(TRACK_RIGHT_OFFSET * 0.5, 0.015, 0);
    const mast = new THREE.Mesh(this.mastGeo, mat);
    mast.position.y = 0.28;
    const blade = new THREE.Mesh(this.bladeGeo, mat);
    blade.position.set(0.1, 0.47, 0);
    g.add(tie, mast, blade);
    return g;
  }
}
