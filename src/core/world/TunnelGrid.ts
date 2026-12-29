import { ECONOMY } from '../../data/economy';
import type { EdgeDir } from '../rail/Pathfinder';
import { RailGrid } from '../rail/RailGrid';
import { StationGrid } from '../rail/StationGrid';
import { BridgeGrid } from './BridgeGrid';
import { TerrainGrid } from './TerrainGrid';

export type TunnelAxis = 'x' | 'y';

export const MAX_TUNNEL_LENGTH = 22;

export interface TunnelSpan {
  id: number;
  axis: TunnelAxis;
  /** Normalized start portal (startX <= endX and startY <= endY) */
  startX: number;
  startY: number;
  /** Normalized end portal */
  endX: number;
  endY: number;
  /** Track floor elevation matching the outer edge of both portals */
  elevation: number;
}

export interface TunnelPortalInfo {
  tunnel: TunnelSpan;
  role: 'start' | 'end';
  /** Edge facing outside the hillside where surface tracks connect */
  outerEdge: EdgeDir;
  /** Edge facing inside the mountain bore */
  innerEdge: EdgeDir;
}

export type TunnelInvalidReason =
  | 'not_slope'
  | 'no_exit'
  | 'too_long'
  | 'water'
  | 'blocked_portal'
  | 'blocked_exit'
  | 'tunnel_conflict';

export interface TunnelPlan {
  valid: boolean;
  reason?: TunnelInvalidReason;
  axis: TunnelAxis;
  /** Entrance tile tapped by the player */
  entranceX: number;
  entranceY: number;
  /** Exit tile on the far side of the hill */
  exitX: number;
  exitY: number;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  elevation: number;
  length: number;
  totalCost: number;
}

interface SlopeOrientation {
  axis: TunnelAxis;
  outerEdge: EdgeDir;
  innerEdge: EdgeDir;
  dx: number;
  dy: number;
  baseElev: number;
}

/**
 * Detects if (tx, ty) is a clean 1-level straight slope rising into a hill.
 */
function detectPortalSlope(
  terrain: TerrainGrid,
  tx: number,
  ty: number
): SlopeOrientation | null {
  if (!terrain.isValidTile(tx, ty) || terrain.isWaterTile(tx, ty)) return null;
  const { nw, ne, se, sw } = terrain.getTileCorners(tx, ty);
  const minH = Math.min(nw, ne, se, sw);
  const maxH = Math.max(nw, ne, se, sw);
  if (maxH - minH !== 1) return null;

  // West-facing slope rising East (+X)
  if (nw === minH && sw === minH && ne === maxH && se === maxH) {
    return {
      axis: 'x',
      outerEdge: 'W',
      innerEdge: 'E',
      dx: 1,
      dy: 0,
      baseElev: minH
    };
  }
  // East-facing slope rising West (-X)
  if (ne === minH && se === minH && nw === maxH && sw === maxH) {
    return {
      axis: 'x',
      outerEdge: 'E',
      innerEdge: 'W',
      dx: -1,
      dy: 0,
      baseElev: minH
    };
  }
  // North-facing slope rising South (+Y)
  if (nw === minH && ne === minH && sw === maxH && se === maxH) {
    return {
      axis: 'y',
      outerEdge: 'N',
      innerEdge: 'S',
      dx: 0,
      dy: 1,
      baseElev: minH
    };
  }
  // South-facing slope rising North (-Y)
  if (sw === minH && se === minH && nw === maxH && ne === maxH) {
    return {
      axis: 'y',
      outerEdge: 'S',
      innerEdge: 'N',
      dx: 0,
      dy: -1,
      baseElev: minH
    };
  }

  return null;
}

export class TunnelGrid {
  public readonly width: number;
  public readonly height: number;
  private readonly tunnels = new Map<number, TunnelSpan>();
  private readonly portalMap = new Map<number, number>();
  private nextTunnelId = 1;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
  }

  public isValid(tx: number, ty: number): boolean {
    return tx >= 0 && ty >= 0 && tx < this.width && ty < this.height;
  }

  public getAllTunnels(): TunnelSpan[] {
    return Array.from(this.tunnels.values());
  }

  public getTunnelById(id: number): TunnelSpan | undefined {
    return this.tunnels.get(id);
  }

  public getSpanLength(span: TunnelSpan): number {
    return span.axis === 'x'
      ? span.endX - span.startX + 1
      : span.endY - span.startY + 1;
  }

  public getPortalAt(tx: number, ty: number): TunnelPortalInfo | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    const id = this.portalMap.get(ty * this.width + tx);
    if (id === undefined) return undefined;
    const tunnel = this.tunnels.get(id);
    if (!tunnel) return undefined;

    const isStart = tx === tunnel.startX && ty === tunnel.startY;
    if (tunnel.axis === 'x') {
      return {
        tunnel,
        role: isStart ? 'start' : 'end',
        outerEdge: isStart ? 'W' : 'E',
        innerEdge: isStart ? 'E' : 'W'
      };
    }
    return {
      tunnel,
      role: isStart ? 'start' : 'end',
      outerEdge: isStart ? 'N' : 'S',
      innerEdge: isStart ? 'S' : 'N'
    };
  }

  public hasPortalAt(tx: number, ty: number): boolean {
    return this.getPortalAt(tx, ty) !== undefined;
  }

  public getOppositePortal(
    tunnel: TunnelSpan,
    tx: number,
    ty: number
  ): { tx: number; ty: number; outerEdge: EdgeDir; innerEdge: EdgeDir } {
    const isStart = tx === tunnel.startX && ty === tunnel.startY;
    if (tunnel.axis === 'x') {
      return isStart
        ? { tx: tunnel.endX, ty: tunnel.endY, outerEdge: 'E', innerEdge: 'W' }
        : { tx: tunnel.startX, ty: tunnel.startY, outerEdge: 'W', innerEdge: 'E' };
    }
    return isStart
      ? { tx: tunnel.endX, ty: tunnel.endY, outerEdge: 'S', innerEdge: 'N' }
      : { tx: tunnel.startX, ty: tunnel.startY, outerEdge: 'N', innerEdge: 'S' };
  }

  /**
   * Returns any tunnel (portal or underground interior) whose footprint covers (tx, ty)
   * at approximately `elev` (within 0.35 height units).
   */
  public getTunnelAtElevation(
    tx: number,
    ty: number,
    elev: number
  ): TunnelSpan | undefined {
    if (!this.isValid(tx, ty)) return undefined;
    for (const tun of this.tunnels.values()) {
      if (Math.abs(tun.elevation - elev) > 0.35) continue;
      if (
        tx >= tun.startX &&
        tx <= tun.endX &&
        ty >= tun.startY &&
        ty <= tun.endY
      ) {
        return tun;
      }
    }
    return undefined;
  }

  /**
   * Returns true when world pose (wx, wz, elev) is inside a tunnel bore past the
   * stone portal mouth, so renderers can hide cars and suppress smoke puffs underground.
   */
  public isPoseUnderground(wx: number, wz: number, elev: number): boolean {
    const tx = Math.floor(wx);
    const ty = Math.floor(wz);
    const tun = this.getTunnelAtElevation(tx, ty, elev);
    if (!tun) return false;

    if (tun.axis === 'x') {
      const minW = tun.startX + 0.44;
      const maxW = tun.endX + 0.56;
      return wx > minW && wx < maxW;
    }
    const minW = tun.startY + 0.44;
    const maxW = tun.endY + 0.56;
    return wz > minW && wz < maxW;
  }

  /**
   * Checks whether terraforming tile (tx, ty) to a new minimum corner height `newTileMinH`
   * is safe: portal tiles are completely locked, and interior tiles must retain >= 1 level
   * of earth cover above any underground tunnel.
   */
  public allowsTileTerraform(tx: number, ty: number, newTileMinH: number): boolean {
    if (this.hasPortalAt(tx, ty)) return false;
    for (const tun of this.tunnels.values()) {
      if (
        tx >= tun.startX &&
        tx <= tun.endX &&
        ty >= tun.startY &&
        ty <= tun.endY
      ) {
        if (newTileMinH < tun.elevation + 1) return false;
      }
    }
    return true;
  }

  public planTunnelFromEntrance(
    tx: number,
    ty: number,
    terrain: TerrainGrid,
    railGrid: RailGrid,
    bridgeGrid: BridgeGrid,
    stationGrid: StationGrid,
    hasSignalAt?: (x: number, y: number) => boolean,
    isExternalBuildingAt?: (x: number, y: number) => boolean
  ): TunnelPlan {
    const makeInvalid = (
      reason: TunnelInvalidReason,
      axis: TunnelAxis = 'x',
      exitX = tx,
      exitY = ty,
      elev = terrain.isValidTile(tx, ty) ? terrain.getTileMinHeight(tx, ty) : 0
    ): TunnelPlan => {
      const startX = Math.min(tx, exitX);
      const endX = Math.max(tx, exitX);
      const startY = Math.min(ty, exitY);
      const endY = Math.max(ty, exitY);
      const length = axis === 'x' ? endX - startX + 1 : endY - startY + 1;
      return {
        valid: false,
        reason,
        axis,
        entranceX: tx,
        entranceY: ty,
        exitX,
        exitY,
        startX,
        startY,
        endX,
        endY,
        elevation: elev,
        length,
        totalCost: length * ECONOMY.rail.tunnelTile
      };
    };

    if (!terrain.isValidTile(tx, ty)) {
      return makeInvalid('not_slope');
    }
    if (terrain.isWaterTile(tx, ty)) {
      return makeInvalid('water');
    }

    const isPortalTileBlocked = (px: number, py: number): boolean =>
      this.hasPortalAt(px, py) ||
      railGrid.hasTrack(px, py) ||
      bridgeGrid.hasBridgeAt(px, py) ||
      stationGrid.hasStructureAt(px, py) ||
      Boolean(hasSignalAt?.(px, py)) ||
      Boolean(isExternalBuildingAt?.(px, py));

    if (isPortalTileBlocked(tx, ty)) {
      return makeInvalid('blocked_portal');
    }

    const slope = detectPortalSlope(terrain, tx, ty);
    if (!slope) {
      return makeInvalid('not_slope');
    }

    const baseElev = slope.baseElev;
    const hasUndergroundConflict = (cx: number, cy: number): boolean => {
      if (this.hasPortalAt(cx, cy)) return true;
      for (const other of this.tunnels.values()) {
        if (
          cx >= other.startX &&
          cx <= other.endX &&
          cy >= other.startY &&
          cy <= other.endY &&
          Math.abs(other.elevation - baseElev) < 1
        ) {
          return true;
        }
      }
      return false;
    };

    if (hasUndergroundConflict(tx, ty)) {
      return makeInvalid('tunnel_conflict', slope.axis);
    }

    for (let dist = 1; dist < MAX_TUNNEL_LENGTH; dist++) {
      const cx = tx + slope.dx * dist;
      const cy = ty + slope.dy * dist;

      if (!terrain.isValidTile(cx, cy)) {
        const clampX = Math.max(0, Math.min(terrain.width - 1, cx));
        const clampY = Math.max(0, Math.min(terrain.height - 1, cy));
        return makeInvalid('no_exit', slope.axis, clampX, clampY, baseElev);
      }

      if (terrain.isWaterTile(cx, cy)) {
        return makeInvalid('water', slope.axis, cx, cy, baseElev);
      }

      if (hasUndergroundConflict(cx, cy)) {
        return makeInvalid('tunnel_conflict', slope.axis, cx, cy, baseElev);
      }

      const cMin = terrain.getTileMinHeight(cx, cy);
      if (cMin >= baseElev + 1) {
        // Still underground inside the mountain
        continue;
      }

      // Reached baseElev on the far side of the hill: verify matching opposite slope
      const exitSlope = detectPortalSlope(terrain, cx, cy);
      if (
        !exitSlope ||
        exitSlope.axis !== slope.axis ||
        exitSlope.baseElev !== baseElev ||
        exitSlope.outerEdge !== slope.innerEdge
      ) {
        return makeInvalid('no_exit', slope.axis, cx, cy, baseElev);
      }

      if (isPortalTileBlocked(cx, cy)) {
        return makeInvalid('blocked_exit', slope.axis, cx, cy, baseElev);
      }

      const startX = Math.min(tx, cx);
      const endX = Math.max(tx, cx);
      const startY = Math.min(ty, cy);
      const endY = Math.max(ty, cy);
      const length = dist + 1;

      return {
        valid: true,
        axis: slope.axis,
        entranceX: tx,
        entranceY: ty,
        exitX: cx,
        exitY: cy,
        startX,
        startY,
        endX,
        endY,
        elevation: baseElev,
        length,
        totalCost: length * ECONOMY.rail.tunnelTile
      };
    }

    const farX = Math.max(
      0,
      Math.min(terrain.width - 1, tx + slope.dx * (MAX_TUNNEL_LENGTH - 1))
    );
    const farY = Math.max(
      0,
      Math.min(terrain.height - 1, ty + slope.dy * (MAX_TUNNEL_LENGTH - 1))
    );
    return makeInvalid('too_long', slope.axis, farX, farY, baseElev);
  }

  public applyTunnelPlan(plan: TunnelPlan): TunnelSpan | null {
    if (!plan.valid) return null;
    const id = this.nextTunnelId++;
    const span: TunnelSpan = {
      id,
      axis: plan.axis,
      startX: plan.startX,
      startY: plan.startY,
      endX: plan.endX,
      endY: plan.endY,
      elevation: plan.elevation
    };
    this.tunnels.set(id, span);
    this.portalMap.set(span.startY * this.width + span.startX, id);
    this.portalMap.set(span.endY * this.width + span.endX, id);
    return span;
  }

  public removeTunnel(id: number): boolean {
    const span = this.tunnels.get(id);
    if (!span) return false;
    this.portalMap.delete(span.startY * this.width + span.startX);
    this.portalMap.delete(span.endY * this.width + span.endX);
    this.tunnels.delete(id);
    return true;
  }

  public clear(): void {
    this.tunnels.clear();
    this.portalMap.clear();
    this.nextTunnelId = 1;
  }
}
