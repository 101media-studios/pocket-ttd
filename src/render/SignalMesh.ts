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

const CLEAR_ANGLE_RAD = 0.74; // ~42 degrees upward
const TRACK_RIGHT_OFFSET = 0.31;

function sampleGroundHeight(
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
  const bottom = sw * (1 - cu) + se * cu;
  return top * (1 - cv) + bottom * cv;
}

function computeTrackMidpointAndTangent(
  enterEdge: EdgeDir,
  exitEdge: EdgeDir
): { u: number; v: number; fx: number; fz: number } {
  const [u0, v0] = edgeToOffset(enterEdge);
  const [u1, v1] = edgeToOffset(exitEdge);

  const dx = u1 - u0;
  const dz = v1 - v0;
  const len = Math.hypot(dx, dz) || 1;
  const fx = dx / len;
  const fz = dz / len;

  if (oppositeEdge(enterEdge) === exitEdge) {
    return { u: 0.5, v: 0.5, fx, fz };
  }

  // Midpoint of quadratic Bezier through (0.5, 0.5)
  const u = 0.25 * u0 + 0.25 + 0.25 * u1;
  const v = 0.25 * v0 + 0.25 + 0.25 * v1;
  return { u, v, fx, fz };
}

function createChevronGeometry(width: number, length: number, height: number): THREE.BufferGeometry {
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

  // Shared low-poly geometries
  private readonly plinthGeo = new THREE.BoxGeometry(0.12, 0.28, 0.12);
  private readonly mastGeo = new THREE.BoxGeometry(0.045, 0.68, 0.045);
  private readonly finialGeo = new THREE.ConeGeometry(0.042, 0.09, 4);
  private readonly lampBoxGeo = new THREE.BoxGeometry(0.08, 0.085, 0.075);
  private readonly lensGeo = new THREE.BoxGeometry(0.052, 0.052, 0.018);
  private readonly bladeGeo = new THREE.BoxGeometry(0.24, 0.062, 0.02);
  private readonly stripeGeo = new THREE.BoxGeometry(0.045, 0.064, 0.024);
  private readonly oneWayArrowGeo = createChevronGeometry(0.22, 0.28, 0.028);
  private readonly ghostArrowGeo = createChevronGeometry(0.34, 0.42, 0.045);

  // Shared materials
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
    opacity: 0.72
  });
  private readonly ghostInvalidMat = new THREE.MeshBasicMaterial({
    color: 0xef4444,
    transparent: true,
    opacity: 0.72
  });

  constructor() {
    this.group.add(this.builtGroup, this.ghostGroup);
  }

  public rebuild(terrain: TerrainGrid, signalGrid: SignalGrid): void {
    this.builtGroup.clear();
    this.visuals.length = 0;

    for (const sig of signalGrid.getAllSignals()) {
      if (sig.mode === 'twoway' || sig.mode === 'ab') {
        this.addBuiltHead(terrain, sig, sig.edgeA, sig.edgeB, 'ab', sig.redAB);
      }
      if (sig.mode === 'twoway' || sig.mode === 'ba') {
        this.addBuiltHead(terrain, sig, sig.edgeB, sig.edgeA, 'ba', sig.redBA);
      }
      if (sig.mode === 'ab') {
        this.addTrackDirectionMarker(terrain, sig.tx, sig.ty, sig.edgeA, sig.edgeB);
      } else if (sig.mode === 'ba') {
        this.addTrackDirectionMarker(terrain, sig.tx, sig.ty, sig.edgeB, sig.edgeA);
      }
    }
  }

  public sync(signalGrid: SignalGrid, dt: number): void {
    const step = Math.min(1, dt * 10);
    for (const vis of this.visuals) {
      const sig = this.findSignalById(signalGrid, vis.signalId);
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
    affordable: boolean
  ): void {
    this.ghostGroup.clear();
    if (!plan || !terrain.isValidTile(plan.tx, plan.ty)) return;

    const mat = plan.valid && affordable ? this.ghostValidMat : this.ghostInvalidMat;

    if (!plan.valid) {
      // Show red blocked post at center of tile
      const elev = sampleGroundHeight(terrain, plan.tx, plan.ty, 0.5, 0.5);
      const post = this.createGhostMast(mat);
      post.position.set(plan.tx + 0.5, elev, plan.ty + 0.5);
      this.ghostGroup.add(post);
      return;
    }

    const addDirGhost = (enterEdge: EdgeDir, exitEdge: EdgeDir, arrowOffset: number): void => {
      const { u, v, fx, fz } = computeTrackMidpointAndTangent(enterEdge, exitEdge);
      const rx = -fz;
      const rz = fx;

      const postU = u + rx * TRACK_RIGHT_OFFSET;
      const postV = v + rz * TRACK_RIGHT_OFFSET;
      const postElev = sampleGroundHeight(terrain, plan.tx, plan.ty, postU, postV);

      const post = this.createGhostMast(mat);
      post.position.set(plan.tx + postU, postElev, plan.ty + postV);
      post.rotation.y = Math.atan2(fx, fz);
      this.ghostGroup.add(post);

      const arrowU = u + fx * arrowOffset;
      const arrowV = v + fz * arrowOffset;
      const arrowElev = sampleGroundHeight(terrain, plan.tx, plan.ty, arrowU, arrowV);
      const arrow = new THREE.Mesh(this.ghostArrowGeo, mat);
      arrow.position.set(plan.tx + arrowU, arrowElev + 0.14, plan.ty + arrowV);
      arrow.rotation.y = Math.atan2(fx, fz);
      this.ghostGroup.add(arrow);
    };

    const mode: SignalMode = plan.mode;
    if (mode === 'twoway') {
      addDirGhost(plan.edgeA, plan.edgeB, 0.18);
      addDirGhost(plan.edgeB, plan.edgeA, 0.18);
    } else if (mode === 'ab') {
      addDirGhost(plan.edgeA, plan.edgeB, 0);
    } else {
      addDirGhost(plan.edgeB, plan.edgeA, 0);
    }
  }

  public clearGhost(): void {
    this.ghostGroup.clear();
  }

  private findSignalById(signalGrid: SignalGrid, id: number): Signal | undefined {
    for (const s of signalGrid.getAllSignals()) {
      if (s.id === id) return s;
    }
    return undefined;
  }

  private addBuiltHead(
    terrain: TerrainGrid,
    sig: Signal,
    enterEdge: EdgeDir,
    exitEdge: EdgeDir,
    direction: 'ab' | 'ba',
    isRed: boolean
  ): void {
    const { u, v, fx, fz } = computeTrackMidpointAndTangent(enterEdge, exitEdge);
    // Right-hand side normal relative to forward travel (fx, 0, fz)
    const rx = -fz;
    const rz = fx;

    const postU = u + rx * TRACK_RIGHT_OFFSET;
    const postV = v + rz * TRACK_RIGHT_OFFSET;
    const groundY = sampleGroundHeight(terrain, sig.tx, sig.ty, postU, postV);

    const root = new THREE.Group();
    root.position.set(sig.tx + postU, groundY, sig.ty + postV);
    root.rotation.y = Math.atan2(fx, fz);

    // Concrete plinth extending slightly below ground for clean slope seating
    const plinth = new THREE.Mesh(this.plinthGeo, this.plinthMat);
    plinth.position.y = -0.04;
    root.add(plinth);

    const mast = new THREE.Mesh(this.mastGeo, this.mastMat);
    mast.position.y = 0.38;
    root.add(mast);

    const finial = new THREE.Mesh(this.finialGeo, this.whiteMat);
    finial.position.y = 0.76;
    finial.rotation.y = Math.PI * 0.25;
    root.add(finial);

    const lampBox = new THREE.Mesh(this.lampBoxGeo, this.mastMat);
    lampBox.position.set(0.01, 0.63, 0);
    root.add(lampBox);

    const lensMat = isRed ? this.redLensMat : this.greenLensMat;
    // -Z faces the approaching train; +Z keeps aspect readable from rotated camera views
    const frontLens = new THREE.Mesh(this.lensGeo, lensMat);
    frontLens.position.set(0.01, 0.63, -0.04);
    const backLens = new THREE.Mesh(this.lensGeo, lensMat);
    backLens.position.set(0.01, 0.63, 0.04);
    root.add(frontLens, backLens);

    // Semaphore blade pivot extending along local +X (out over the track)
    const armPivot = new THREE.Group();
    armPivot.position.set(0.02, 0.63, -0.025);

    const blade = new THREE.Mesh(this.bladeGeo, this.bladeMat);
    blade.position.set(0.11, 0, 0);
    const stripe = new THREE.Mesh(this.stripeGeo, this.whiteMat);
    stripe.position.set(0.16, 0, 0);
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
    tx: number,
    ty: number,
    enterEdge: EdgeDir,
    exitEdge: EdgeDir
  ): void {
    const { u, v, fx, fz } = computeTrackMidpointAndTangent(enterEdge, exitEdge);
    const groundY = sampleGroundHeight(terrain, tx, ty, u, v);
    const marker = new THREE.Mesh(this.oneWayArrowGeo, this.oneWayArrowMat);
    marker.position.set(tx + u, groundY + 0.09, ty + v);
    marker.rotation.y = Math.atan2(fx, fz);
    this.builtGroup.add(marker);
  }

  private createGhostMast(mat: THREE.Material): THREE.Group {
    const g = new THREE.Group();
    const mast = new THREE.Mesh(this.mastGeo, mat);
    mast.position.y = 0.38;
    const blade = new THREE.Mesh(this.bladeGeo, mat);
    blade.position.set(0.13, 0.63, 0);
    g.add(mast, blade);
    return g;
  }
}
