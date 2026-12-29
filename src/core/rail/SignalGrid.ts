import { ECONOMY } from '../../data/economy';
import type { Train } from '../vehicles/TrainSystem';
import { BridgeGrid } from '../world/BridgeGrid';
import type { TunnelGrid } from '../world/TunnelGrid';
import { edgeToOffset, oppositeEdge, stepTile, type EdgeDir } from './Pathfinder';
import {
  RailGrid,
  TRACK_NE,
  TRACK_NW,
  TRACK_SE,
  TRACK_SW,
  TRACK_X,
  TRACK_Y,
  type TrackBit
} from './RailGrid';
import { StationGrid } from './StationGrid';

export type SignalMode = 'twoway' | 'ab' | 'ba';

export const SIGNAL_MODES: readonly SignalMode[] = ['twoway', 'ab', 'ba'];
/**
 * Tile progress threshold near the entry of a signal tile where trains stop on red,
 * keeping opposing locomotives (~0.65 tiles long) cleanly behind their own signal arms.
 */
export const SIGNAL_STOP_PROGRESS = 0.08;

const ALL_EDGES: readonly EdgeDir[] = ['N', 'E', 'S', 'W'];

export interface Signal {
  id: number;
  tx: number;
  ty: number;
  trackBit: TrackBit;
  edgeA: EdgeDir;
  edgeB: EdgeDir;
  mode: SignalMode;
  /** Signal block ID on the edgeA half of this tile */
  blockA: number;
  /** Signal block ID on the edgeB half of this tile */
  blockB: number;
  /** True when the head governing edgeA -> edgeB sees an occupied blockB */
  redAB: boolean;
  /** True when the head governing edgeB -> edgeA sees an occupied blockA */
  redBA: boolean;
}

export interface SignalPlan {
  valid: boolean;
  reason?: 'no_track' | 'junction' | 'structure' | 'bridge';
  isModifyExisting: boolean;
  tx: number;
  ty: number;
  trackBit: TrackBit;
  edgeA: EdgeDir;
  edgeB: EdgeDir;
  mode: SignalMode;
  cost: number;
}

function edgeToCode(edge: EdgeDir): number {
  switch (edge) {
    case 'N':
      return 0;
    case 'E':
      return 1;
    case 'S':
      return 2;
    case 'W':
      return 3;
  }
}

function codeToEdge(code: number): EdgeDir {
  switch (code & 3) {
    case 0:
      return 'N';
    case 1:
      return 'E';
    case 2:
      return 'S';
    default:
      return 'W';
  }
}

export function getSingleTrackEdges(
  mask: number
): { bit: TrackBit; edgeA: EdgeDir; edgeB: EdgeDir } | null {
  switch (mask) {
    case TRACK_X:
      return { bit: TRACK_X, edgeA: 'W', edgeB: 'E' };
    case TRACK_Y:
      return { bit: TRACK_Y, edgeA: 'N', edgeB: 'S' };
    case TRACK_NW:
      return { bit: TRACK_NW, edgeA: 'W', edgeB: 'N' };
    case TRACK_NE:
      return { bit: TRACK_NE, edgeA: 'N', edgeB: 'E' };
    case TRACK_SE:
      return { bit: TRACK_SE, edgeA: 'E', edgeB: 'S' };
    case TRACK_SW:
      return { bit: TRACK_SW, edgeA: 'S', edgeB: 'W' };
    default:
      return null;
  }
}

export function formatSignalDirectionLabel(
  edgeA: EdgeDir,
  edgeB: EdgeDir,
  mode: SignalMode
): string {
  switch (mode) {
    case 'twoway':
      return `${edgeA} ↔ ${edgeB}`;
    case 'ab':
      return `${edgeA} → ${edgeB}`;
    case 'ba':
      return `${edgeB} → ${edgeA}`;
  }
}

export class SignalGrid {
  public readonly width: number;
  public readonly height: number;
  private readonly signals = new Map<number, Signal>();
  private readonly tileToSignal: Int32Array;
  private readonly edgeBlocks: Int32Array;
  private readonly blockOccupants = new Map<number, Set<number>>();
  private blockCount = 0;
  private nextSignalId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.tileToSignal = new Int32Array(width * height);
    this.edgeBlocks = new Int32Array(width * height * 4);
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getSignalAt(tx: number, ty: number): Signal | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.tileToSignal[ty * this.width + tx];
    return id > 0 ? this.signals.get(id) : undefined;
  }

  public hasSignalAt(tx: number, ty: number): boolean {
    return this.getSignalAt(tx, ty) !== undefined;
  }

  public getAllSignals(): Signal[] {
    return Array.from(this.signals.values());
  }

  public getBlockCount(): number {
    return this.blockCount;
  }

  public getBlockAtTileEdge(tx: number, ty: number, edge: EdgeDir): number {
    if (!this.isValid(tx, ty)) return 0;
    return this.edgeBlocks[((ty * this.width + tx) << 2) | edgeToCode(edge)];
  }

  public isBlockOccupied(blockId: number, ignoreTrainId?: number): boolean {
    if (blockId <= 0) return false;
    const set = this.blockOccupants.get(blockId);
    if (!set || set.size === 0) return false;
    if (ignoreTrainId === undefined) return true;
    for (const id of set) {
      if (id !== ignoreTrainId) return true;
    }
    return false;
  }

  public allowsTravel(
    tx: number,
    ty: number,
    enterEdge: EdgeDir,
    exitEdge: EdgeDir
  ): boolean {
    const sig = this.getSignalAt(tx, ty);
    if (!sig || sig.mode === 'twoway') return true;
    if (sig.mode === 'ab') {
      return enterEdge === sig.edgeA && exitEdge === sig.edgeB;
    }
    return enterEdge === sig.edgeB && exitEdge === sig.edgeA;
  }

  public getProtectedBlockForDirection(
    tx: number,
    ty: number,
    enterEdge: EdgeDir,
    exitEdge: EdgeDir
  ): number {
    const sig = this.getSignalAt(tx, ty);
    if (!sig) return 0;
    if (
      enterEdge === sig.edgeA &&
      exitEdge === sig.edgeB &&
      (sig.mode === 'twoway' || sig.mode === 'ab')
    ) {
      return sig.blockB;
    }
    if (
      enterEdge === sig.edgeB &&
      exitEdge === sig.edgeA &&
      (sig.mode === 'twoway' || sig.mode === 'ba')
    ) {
      return sig.blockA;
    }
    return 0;
  }

  public tryPassSignal(
    tx: number,
    ty: number,
    enterEdge: EdgeDir,
    exitEdge: EdgeDir,
    trainId: number
  ): boolean {
    const sig = this.getSignalAt(tx, ty);
    if (!sig) return true;

    if (!this.allowsTravel(tx, ty, enterEdge, exitEdge)) {
      return false;
    }

    const targetBlock = this.getProtectedBlockForDirection(tx, ty, enterEdge, exitEdge);
    if (targetBlock <= 0) return true;

    if (this.isBlockOccupied(targetBlock, trainId)) {
      return false;
    }

    this.markBlockOccupied(targetBlock, trainId);
    this.refreshAspectsFromOccupants();
    return true;
  }

  public planSignalPlacement(
    tx: number,
    ty: number,
    mode: SignalMode,
    railGrid: RailGrid,
    bridgeGrid: BridgeGrid,
    stationGrid: StationGrid,
    tunnelGrid?: TunnelGrid
  ): SignalPlan {
    const invalidBase: SignalPlan = {
      valid: false,
      isModifyExisting: false,
      tx,
      ty,
      trackBit: TRACK_X,
      edgeA: 'W',
      edgeB: 'E',
      mode,
      cost: ECONOMY.rail.signal
    };

    if (!this.isValid(tx, ty)) {
      return { ...invalidBase, reason: 'no_track' };
    }
    if (bridgeGrid.hasBridgeAt(tx, ty) || tunnelGrid?.hasPortalAt(tx, ty)) {
      return { ...invalidBase, reason: 'bridge' };
    }
    if (stationGrid.hasStructureAt(tx, ty)) {
      return { ...invalidBase, reason: 'structure' };
    }

    const mask = railGrid.getBits(tx, ty);
    if (mask === 0) {
      return { ...invalidBase, reason: 'no_track' };
    }

    const single = getSingleTrackEdges(mask);
    if (!single) {
      return { ...invalidBase, reason: 'junction' };
    }

    const existing = this.getSignalAt(tx, ty);
    const isModifyExisting = existing !== undefined;

    return {
      valid: true,
      isModifyExisting,
      tx,
      ty,
      trackBit: single.bit,
      edgeA: single.edgeA,
      edgeB: single.edgeB,
      mode,
      cost: isModifyExisting ? 0 : ECONOMY.rail.signal
    };
  }

  public applySignalPlan(plan: SignalPlan): Signal | null {
    if (!plan.valid || !this.isValid(plan.tx, plan.ty)) return null;

    const existing = this.getSignalAt(plan.tx, plan.ty);
    if (existing) {
      existing.trackBit = plan.trackBit;
      existing.edgeA = plan.edgeA;
      existing.edgeB = plan.edgeB;
      existing.mode = plan.mode;
      return existing;
    }

    const id = this.nextSignalId++;
    const signal: Signal = {
      id,
      tx: plan.tx,
      ty: plan.ty,
      trackBit: plan.trackBit,
      edgeA: plan.edgeA,
      edgeB: plan.edgeB,
      mode: plan.mode,
      blockA: 0,
      blockB: 0,
      redAB: false,
      redBA: false
    };
    this.signals.set(id, signal);
    this.tileToSignal[plan.ty * this.width + plan.tx] = id;
    return signal;
  }

  public removeSignalAt(tx: number, ty: number): boolean {
    if (!this.isValid(tx, ty)) return false;
    const idx = ty * this.width + tx;
    const id = this.tileToSignal[idx];
    if (id <= 0) return false;
    this.tileToSignal[idx] = 0;
    this.signals.delete(id);
    return true;
  }

  public pruneInvalidSignals(
    railGrid: RailGrid,
    bridgeGrid: BridgeGrid,
    stationGrid: StationGrid,
    tunnelGrid?: TunnelGrid
  ): boolean {
    let removedAny = false;
    for (const sig of Array.from(this.signals.values())) {
      const single = getSingleTrackEdges(railGrid.getBits(sig.tx, sig.ty));
      if (
        !single ||
        bridgeGrid.hasBridgeAt(sig.tx, sig.ty) ||
        tunnelGrid?.hasPortalAt(sig.tx, sig.ty) ||
        stationGrid.hasStructureAt(sig.tx, sig.ty)
      ) {
        this.removeSignalAt(sig.tx, sig.ty);
        removedAny = true;
      } else {
        sig.trackBit = single.bit;
        sig.edgeA = single.edgeA;
        sig.edgeB = single.edgeB;
      }
    }
    return removedAny;
  }

  public recomputeBlocks(
    railGrid: RailGrid,
    bridgeGrid: BridgeGrid,
    stationGrid: StationGrid,
    tunnelGrid?: TunnelGrid
  ): void {
    const totalNodes = this.width * this.height * 4;
    this.edgeBlocks.fill(0);
    const active = new Uint8Array(totalNodes);

    for (let ty = 0; ty < this.height; ty++) {
      for (let tx = 0; tx < this.width; tx++) {
        const base = (ty * this.width + tx) << 2;
        const depot = stationGrid.getDepotAt(tx, ty);
        if (depot) {
          active[base | edgeToCode(depot.dir)] = 1;
          continue;
        }

        const portal = tunnelGrid?.getPortalAt(tx, ty);
        if (portal) {
          active[base | edgeToCode(portal.outerEdge)] = 1;
          continue;
        }

        const bridge = bridgeGrid.getSpanAt(tx, ty);
        if (bridge && bridge.mode === 'rail') {
          if (bridge.axis === 'x') {
            active[base | edgeToCode('W')] = 1;
            active[base | edgeToCode('E')] = 1;
          } else {
            active[base | edgeToCode('N')] = 1;
            active[base | edgeToCode('S')] = 1;
          }
        }

        const mask = railGrid.getBits(tx, ty);
        if (mask === 0) continue;

        if (mask & TRACK_X) {
          active[base | edgeToCode('W')] = 1;
          active[base | edgeToCode('E')] = 1;
        }
        if (mask & TRACK_Y) {
          active[base | edgeToCode('N')] = 1;
          active[base | edgeToCode('S')] = 1;
        }
        if (mask & TRACK_NW) {
          active[base | edgeToCode('W')] = 1;
          active[base | edgeToCode('N')] = 1;
        }
        if (mask & TRACK_NE) {
          active[base | edgeToCode('N')] = 1;
          active[base | edgeToCode('E')] = 1;
        }
        if (mask & TRACK_SE) {
          active[base | edgeToCode('E')] = 1;
          active[base | edgeToCode('S')] = 1;
        }
        if (mask & TRACK_SW) {
          active[base | edgeToCode('S')] = 1;
          active[base | edgeToCode('W')] = 1;
        }
      }
    }

    let nextBlockId = 1;
    const queue: number[] = [];

    for (let startNode = 0; startNode < totalNodes; startNode++) {
      if (!active[startNode] || this.edgeBlocks[startNode] !== 0) continue;

      const blockId = nextBlockId++;
      this.edgeBlocks[startNode] = blockId;
      queue.length = 0;
      queue.push(startNode);

      let head = 0;
      while (head < queue.length) {
        const node = queue[head++];
        const tileIdx = node >> 2;
        const edgeCode = node & 3;
        const tx = tileIdx % this.width;
        const ty = (tileIdx - tx) / this.width;
        const edge = codeToEdge(edgeCode);

        // 1. Cross tile border to neighbor tile's opposite edge
        const [nx, ny] = stepTile(tx, ty, edge);
        if (this.isValid(nx, ny)) {
          const oppNode = ((ny * this.width + nx) << 2) | edgeToCode(oppositeEdge(edge));
          if (active[oppNode] && this.edgeBlocks[oppNode] === 0) {
            this.edgeBlocks[oppNode] = blockId;
            queue.push(oppNode);
          }
        }

        // 2. Link underground tunnel portals directly without touching surface tiles
        const portal = tunnelGrid?.getPortalAt(tx, ty);
        if (portal && tunnelGrid) {
          if (edge === portal.outerEdge) {
            const opp = tunnelGrid.getOppositePortal(portal.tunnel, tx, ty);
            const farNode =
              ((opp.ty * this.width + opp.tx) << 2) | edgeToCode(opp.outerEdge);
            if (active[farNode] && this.edgeBlocks[farNode] === 0) {
              this.edgeBlocks[farNode] = blockId;
              queue.push(farNode);
            }
          }
          continue;
        }

        // 3. Internal tile connections (blocked if a signal splits this tile)
        if (!this.hasSignalAt(tx, ty)) {
          const base = tileIdx << 2;
          for (let c = 0; c < 4; c++) {
            const sib = base | c;
            if (sib !== node && active[sib] && this.edgeBlocks[sib] === 0) {
              this.edgeBlocks[sib] = blockId;
              queue.push(sib);
            }
          }
        }
      }
    }

    this.blockCount = nextBlockId - 1;

    for (const sig of this.signals.values()) {
      sig.blockA = this.getBlockAtTileEdge(sig.tx, sig.ty, sig.edgeA);
      sig.blockB = this.getBlockAtTileEdge(sig.tx, sig.ty, sig.edgeB);
    }
  }

  public updateOccupancy(trains: readonly Train[], tunnelGrid?: TunnelGrid): boolean {
    this.blockOccupants.clear();

    for (const tr of trains) {
      if (tr.inDepot) continue;

      const headElev = tr.cars[0]?.elev;
      const headTun =
        headElev !== undefined
          ? tunnelGrid?.getTunnelAtElevation(tr.tx, tr.ty, headElev)
          : undefined;

      if (headTun) {
        const startOuter: EdgeDir = headTun.axis === 'x' ? 'W' : 'N';
        this.markBlockOccupied(
          this.getBlockAtTileEdge(headTun.startX, headTun.startY, startOuter),
          tr.id
        );
      } else {
        const headEdge = tr.progress <= SIGNAL_STOP_PROGRESS ? tr.enterEdge : tr.exitEdge;
        this.markBlockOccupied(this.getBlockAtTileEdge(tr.tx, tr.ty, headEdge), tr.id);
      }

      for (let i = 0; i < tr.cars.length; i++) {
        const car = tr.cars[i];
        this.markPoseOccupied(car.x, car.z, car.elev, tr.id, tunnelGrid);
        if (i > 0) {
          const prev = tr.cars[i - 1];
          this.markPoseOccupied(
            0.5 * (prev.x + car.x),
            0.5 * (prev.z + car.z),
            0.5 * (prev.elev + car.elev),
            tr.id,
            tunnelGrid
          );
        }
      }
    }

    return this.refreshAspectsFromOccupants();
  }

  public clear(): void {
    this.signals.clear();
    this.tileToSignal.fill(0);
    this.edgeBlocks.fill(0);
    this.blockOccupants.clear();
    this.blockCount = 0;
    this.nextSignalId = 1;
  }

  private refreshAspectsFromOccupants(): boolean {
    let changed = false;
    for (const sig of this.signals.values()) {
      const nextRedAB = this.isBlockOccupied(sig.blockB);
      const nextRedBA = this.isBlockOccupied(sig.blockA);
      if (sig.redAB !== nextRedAB || sig.redBA !== nextRedBA) {
        sig.redAB = nextRedAB;
        sig.redBA = nextRedBA;
        changed = true;
      }
    }
    return changed;
  }

  private markBlockOccupied(blockId: number, trainId: number): void {
    if (blockId <= 0) return;
    let set = this.blockOccupants.get(blockId);
    if (!set) {
      set = new Set<number>();
      this.blockOccupants.set(blockId, set);
    }
    set.add(trainId);
  }

  private markPoseOccupied(
    wx: number,
    wz: number,
    elev: number,
    trainId: number,
    tunnelGrid?: TunnelGrid
  ): void {
    const tx = Math.floor(wx);
    const ty = Math.floor(wz);
    if (!this.isValid(tx, ty)) return;

    // Underground cars mark only the tunnel's block, never surface tracks overhead
    const tun = tunnelGrid?.getTunnelAtElevation(tx, ty, elev);
    if (tun) {
      const startOuter: EdgeDir = tun.axis === 'x' ? 'W' : 'N';
      this.markBlockOccupied(
        this.getBlockAtTileEdge(tun.startX, tun.startY, startOuter),
        trainId
      );
      return;
    }

    const sig = this.getSignalAt(tx, ty);
    if (sig) {
      const u = wx - tx;
      const v = wz - ty;
      const [ax, az] = edgeToOffset(sig.edgeA);
      const [bx, bz] = edgeToOffset(sig.edgeB);
      const dA = (u - ax) * (u - ax) + (v - az) * (v - az);
      const dB = (u - bx) * (u - bx) + (v - bz) * (v - bz);
      this.markBlockOccupied(dA <= dB ? sig.blockA : sig.blockB, trainId);
      return;
    }

    const base = (ty * this.width + tx) << 2;
    for (let i = 0; i < ALL_EDGES.length; i++) {
      const blockId = this.edgeBlocks[base | i];
      if (blockId > 0) {
        this.markBlockOccupied(blockId, trainId);
        return;
      }
    }
  }
}
