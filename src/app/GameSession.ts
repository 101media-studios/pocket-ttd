import * as THREE from 'three';
import { ECONOMY } from '../data/economy';
import { getIndustryDef, type IndustryDef } from '../data/industries';
import { FinanceSystem, type TransportCategory } from '../core/economy/FinanceSystem';
import { IndustrySystem, type IndustryInstance } from '../core/economy/IndustrySystem';
import {
  formatIndustryName,
  formatRoadStopName,
  formatStationName,
  type CompassDir,
  type NamingFormatter
} from '../core/economy/NamingSystem';
import { StationCargoSystem } from '../core/economy/StationCargoSystem';
import {
  TownSystem,
  type Town,
  type TownStructurePlan
} from '../core/economy/TownSystem';
import { RailGrid } from '../core/rail/RailGrid';
import type { RailPlan } from '../core/rail/RailPlanner';
import {
  SignalGrid,
  type Signal,
  type SignalPlan
} from '../core/rail/SignalGrid';
import {
  StationGrid,
  type BuildingAxis,
  type Depot,
  type DepotDir,
  type Station,
  type StationPlan
} from '../core/rail/StationGrid';
import { RoadDepotGrid, type RoadDepot } from '../core/road/RoadDepotGrid';
import { RoadGrid } from '../core/road/RoadGrid';
import type { RoadPlan } from '../core/road/RoadPlanner';
import {
  RoadStopGrid,
  type RoadStop,
  type RoadStopKind
} from '../core/road/RoadStopGrid';
import { RoadVehicleSystem } from '../core/vehicles/RoadVehicleSystem';
import { TrainSystem } from '../core/vehicles/TrainSystem';
import { BridgeGrid } from '../core/world/BridgeGrid';
import type { DemolishPlan } from '../core/world/DemolishSystem';
import { generateRiverValleyMap } from '../core/world/MapGen';
import { TerrainGrid, type TerraformPlan } from '../core/world/TerrainGrid';
import { TreeSystem } from '../core/world/TreeSystem';
import {
  TunnelGrid,
  type TunnelPlan,
  type TunnelSpan
} from '../core/world/TunnelGrid';
import { formatCurrency, t } from '../i18n';
import { CrashMesh } from '../render/CrashMesh';
import { IndustryMesh } from '../render/IndustryMesh';
import { IsoCamera } from '../render/IsoCamera';
import { RailMesh } from '../render/RailMesh';
import { RoadMesh } from '../render/RoadMesh';
import { RoadStopMesh } from '../render/RoadStopMesh';
import { RoadVehicleMesh } from '../render/RoadVehicleMesh';
import { SignalMesh } from '../render/SignalMesh';
import { StationMesh } from '../render/StationMesh';
import { TerrainMesh } from '../render/TerrainMesh';
import { TownMesh } from '../render/TownMesh';
import { TrainMesh } from '../render/TrainMesh';
import { TreeMesh } from '../render/TreeMesh';
import { TunnelMesh } from '../render/TunnelMesh';
import type { DepotCatalogTab } from '../ui/DepotModal';
import type { ToolMode } from '../ui/HudView';

export const MAP_SIZES = [64, 128, 256, 512] as const;
export const SPEEDS = [0, 1, 2, 4] as const;
export const DEPOT_DIRS: readonly DepotDir[] = ['N', 'E', 'S', 'W'];

function getCompassLabel(dir: CompassDir): string {
  switch (dir) {
    case 'central':
      return t('naming.compassCentral');
    case 'north':
      return t('naming.compassNorth');
    case 'east':
      return t('naming.compassEast');
    case 'south':
      return t('naming.compassSouth');
    case 'west':
      return t('naming.compassWest');
  }
}

function getIndustryShortLabel(def: IndustryDef): string {
  switch (def.id) {
    case 'forest':
      return t('naming.shortForest');
    case 'sawmill':
      return t('naming.shortSawmill');
    case 'coal_mine':
      return t('naming.shortCoalMine');
    case 'power_plant':
      return t('naming.shortPowerPlant');
    default:
      return t(def.nameKey);
  }
}

const namingFormatter: NamingFormatter = {
  fallbackTown: () => t('naming.fallbackTown'),
  compass: getCompassLabel,
  industryShort: getIndustryShortLabel,
  formatIndustry: (town, industry) => t('naming.industryPattern', { town, industry }),
  formatStationIndustry: (town, industry) =>
    t('naming.stationIndustryPattern', { town, industry }),
  formatStationCompass: (town, compass) =>
    t('naming.stationCompassPattern', { town, compass })
};

export class GameSession {
  public readonly scene: THREE.Scene;
  public readonly isoCamera: IsoCamera;

  public mapSizeIndex = 1;
  public speedIndex = 1;
  public mapSeed = 193005;
  public currentSize: number = MAP_SIZES[1];
  public currentYear = 1930;
  public currentMonth = 4;
  public monthTimer = 0;

  public readonly finance: FinanceSystem;
  public terrainGrid: TerrainGrid;
  public treeSystem: TreeSystem;
  public railGrid: RailGrid;
  public roadGrid: RoadGrid;
  public roadDepotGrid: RoadDepotGrid;
  public roadStopGrid: RoadStopGrid;
  public bridgeGrid: BridgeGrid;
  public tunnelGrid: TunnelGrid;
  public stationGrid: StationGrid;
  public signalGrid: SignalGrid;
  public townSystem: TownSystem;
  public industrySystem: IndustrySystem;
  public readonly stationCargo = new StationCargoSystem();
  public readonly trainSystem = new TrainSystem();
  public readonly roadVehicleSystem = new RoadVehicleSystem();

  public terrainMesh: TerrainMesh;
  public treeMesh: TreeMesh;
  public readonly railMesh = new RailMesh();
  public readonly roadMesh = new RoadMesh();
  public readonly roadStopMesh = new RoadStopMesh();
  public readonly roadVehicleMesh = new RoadVehicleMesh();
  public readonly tunnelMesh = new TunnelMesh();
  public readonly stationMesh = new StationMesh();
  public readonly signalMesh = new SignalMesh();
  public readonly industryMesh = new IndustryMesh();
  public readonly townMesh = new TownMesh();
  public readonly trainMesh = new TrainMesh();
  public readonly crashMesh = new CrashMesh();

  // UI & tool state
  public toolMode: ToolMode = 'inspect';
  public buildAxis: BuildingAxis = 'x';
  public depotDirIndex = 1;
  public roadStopKind: RoadStopKind = 'bus_stop';
  public signalModeIndex = 0;
  public railMenuOpen = false;
  public roadMenuOpen = false;
  public townMenuOpen = false;
  public activeTownStructId = 'park';
  public stationLength = 3;
  public selectedTile: { tx: number; ty: number } | null = null;

  public selectedDepot: Depot | null = null;
  public selectedDepotTrainId: number | null = null;
  public depotTab: DepotCatalogTab = 'engines';
  public selectedRoadDepot: RoadDepot | null = null;

  public fleetModalOpen = false;
  public fleetTab: TransportCategory = 'rail';
  public trainModalOpen = false;
  public selectedTrainId: number | null = null;
  public orderPickMode = false;
  public trainNotice: string | null = null;

  public roadVehicleModalOpen = false;
  public selectedRoadVehicleId: number | null = null;
  public roadOrderPickMode = false;

  public financeModalOpen = false;

  public selectedIndustry: IndustryInstance | null = null;
  public selectedStation: Station | null = null;
  public selectedRoadStop: RoadStop | null = null;
  public selectedTown: Town | null = null;

  public revenueToastText: string | null = null;
  public revenueToastTimer = 0;
  public crashToastText: string | null = null;
  public crashToastTimer = 0;

  public lastStationWaiting = -1;
  public lastObservedOrderIdx = -1;
  public lastObservedInDepot = false;
  public lastObservedCargoTotal = -1;
  public lastObservedStalled = false;
  public lastObservedWaitingSignal = false;
  public lastObservedDeadlock = false;
  public lastObservedCrashed = false;
  public lastObservedTrainCount = 0;
  public lastObservedRoadCount = 0;

  // Pending build & demolish plans
  public pendingCorner: { cx: number; cy: number } | null = null;
  public pendingTerraform: TerraformPlan | null = null;
  public pendingTerraformCost = 0;
  public pendingTerraformBlockReason: 'track' | 'building' | 'tunnel' | null = null;

  public railStartTile: { tx: number; ty: number } | null = null;
  public pendingRailPlan: RailPlan | null = null;

  public roadStartTile: { tx: number; ty: number } | null = null;
  public pendingRoadPlan: RoadPlan | null = null;

  public pendingBuildTile: { tx: number; ty: number } | null = null;
  public pendingStationPlan: StationPlan | null = null;
  public pendingDepotValid = false;
  public pendingRoadDepotValid = false;
  public pendingRoadStopValid = false;
  public pendingSignalPlan: SignalPlan | null = null;
  public pendingTunnelPlan: TunnelPlan | null = null;
  public pendingCrossingLight: {
    tx: number;
    ty: number;
    valid: boolean;
    reason?: 'not_crossing' | 'exists';
  } | null = null;
  public pendingTownStructPlan: TownStructurePlan | null = null;

  public pendingDemolish: DemolishPlan | null = null;
  public pendingSignalDemolish: Signal | null = null;
  public pendingTunnelDemolish: TunnelSpan | null = null;
  public pendingRoadDepotDemolish: RoadDepot | null = null;
  public pendingRoadStopDemolish: RoadStop | null = null;
  public pendingCrossingLightDemolish: { tx: number; ty: number } | null = null;
  public pendingRoadDemolish: { tx: number; ty: number } | null = null;

  constructor(scene: THREE.Scene, aspect: number) {
    this.scene = scene;
    this.finance = new FinanceSystem(this.currentYear);

    const sz = this.currentSize;
    this.terrainGrid = generateRiverValleyMap(sz, sz, this.mapSeed);
    this.treeSystem = new TreeSystem(sz, sz);
    this.treeSystem.populateInitialForests(this.terrainGrid, this.mapSeed);
    this.railGrid = new RailGrid(sz, sz);
    this.roadGrid = new RoadGrid(sz, sz);
    this.roadDepotGrid = new RoadDepotGrid(sz, sz);
    this.roadStopGrid = new RoadStopGrid(sz, sz);
    this.bridgeGrid = new BridgeGrid(sz, sz);
    this.tunnelGrid = new TunnelGrid(sz, sz);
    this.stationGrid = new StationGrid(sz, sz);
    this.signalGrid = new SignalGrid(sz, sz);
    this.townSystem = new TownSystem(sz, sz);
    this.industrySystem = new IndustrySystem(sz, sz);

    this.townSystem.populateInitialTowns(
      this.terrainGrid,
      this.treeSystem,
      this.mapSeed,
      this.currentYear,
      undefined,
      this.roadGrid
    );
    this.industrySystem.populateInitialIndustries(
      this.terrainGrid,
      this.treeSystem,
      this.mapSeed,
      this.currentYear,
      (tx, ty) => this.townSystem.hasTownBuildingAt(tx, ty) || this.roadGrid.hasRoad(tx, ty)
    );
    this.refreshNamesAndCatchments();

    this.terrainMesh = new TerrainMesh(this.terrainGrid);
    this.treeMesh = new TreeMesh(this.terrainGrid, this.treeSystem);
    this.roadMesh.rebuild(this.terrainGrid, this.roadGrid, this.bridgeGrid);
    this.industryMesh.rebuild(this.industrySystem);
    this.townMesh.rebuild(this.townSystem);
    this.treeMesh.rebuild(this.terrainGrid, this.treeSystem);

    this.scene.add(
      this.terrainMesh.group,
      this.treeMesh.group,
      this.railMesh.group,
      this.roadMesh.group,
      this.roadStopMesh.group,
      this.roadVehicleMesh.group,
      this.tunnelMesh.group,
      this.stationMesh.group,
      this.signalMesh.group,
      this.industryMesh.group,
      this.townMesh.group,
      this.trainMesh.group,
      this.crashMesh.group
    );

    this.isoCamera = new IsoCamera(sz, sz, aspect);
  }

  public readonly isExternalBuildingAt = (tx: number, ty: number): boolean => {
    return (
      this.industrySystem.hasIndustryAt(tx, ty) ||
      this.townSystem.hasTownBuildingAt(tx, ty)
    );
  };

  public readonly isRoadBuildingAt = (tx: number, ty: number): boolean => {
    return (
      this.roadDepotGrid.hasDepotAt(tx, ty) ||
      this.roadStopGrid.getStopAt(tx, ty)?.kind === 'freight_bay'
    );
  };

  public readonly isBlockingBuildingAt = (tx: number, ty: number): boolean => {
    return this.isExternalBuildingAt(tx, ty) || this.isRoadBuildingAt(tx, ty);
  };

  public readonly isSurfaceBuildingOrPortalAt = (tx: number, ty: number): boolean => {
    return (
      this.isExternalBuildingAt(tx, ty) ||
      this.tunnelGrid.hasPortalAt(tx, ty) ||
      this.roadGrid.hasRoad(tx, ty) ||
      this.roadDepotGrid.hasDepotAt(tx, ty) ||
      this.roadStopGrid.hasStopAt(tx, ty)
    );
  };

  public readonly isBlockedForWorldGrowth = (tx: number, ty: number): boolean => {
    return (
      this.railGrid.hasTrack(tx, ty) ||
      this.roadGrid.hasRoad(tx, ty) ||
      this.roadDepotGrid.hasDepotAt(tx, ty) ||
      this.roadStopGrid.hasStopAt(tx, ty) ||
      this.bridgeGrid.hasBridgeAt(tx, ty) ||
      this.tunnelGrid.hasPortalAt(tx, ty) ||
      this.stationGrid.hasStructureAt(tx, ty) ||
      this.industrySystem.hasIndustryAt(tx, ty) ||
      this.townSystem.hasTownBuildingAt(tx, ty)
    );
  };

  public getCurrentDay(): number {
    const dayInMonth = Math.min(
      29,
      Math.floor((this.monthTimer / ECONOMY.secondsPerMonthAt1x) * 30)
    );
    return this.currentYear * 360 + this.currentMonth * 30 + dayInMonth;
  }

  public refreshNamesAndCatchments(): void {
    // 1. Update multimodal clusters and catchments first so linked stations share names
    this.stationCargo.refreshCatchments(
      this.stationGrid,
      this.industrySystem,
      this.townSystem,
      this.roadStopGrid
    );

    const industries = this.industrySystem.getAllIndustries();
    for (const ind of industries) {
      const def = getIndustryDef(ind.defId);
      if (!def) continue;
      this.industrySystem.setIndustryName(
        ind.id,
        formatIndustryName(
          ind.tx,
          ind.ty,
          ind.width,
          ind.height,
          def,
          this.townSystem,
          namingFormatter
        )
      );
    }

    const usedStopNames = new Set<string>();
    const clusterNames = new Map<number, string>();

    for (const st of this.stationGrid.getAllStations()) {
      const poolId = this.stationCargo.getCanonicalPoolId(st.id);
      const existingClusterName = clusterNames.get(poolId);
      if (existingClusterName) {
        this.stationGrid.setStationName(st.id, existingClusterName);
        continue;
      }
      const name = formatStationName(
        st,
        this.townSystem,
        industries,
        getIndustryDef,
        usedStopNames,
        namingFormatter
      );
      usedStopNames.add(name);
      clusterNames.set(poolId, name);
      this.stationGrid.setStationName(st.id, name);
    }

    for (const sp of this.roadStopGrid.getAllStops()) {
      const poolId = this.stationCargo.getCanonicalPoolId(-sp.id);
      const existingClusterName = clusterNames.get(poolId);
      if (existingClusterName) {
        this.roadStopGrid.setStopName(sp.id, existingClusterName);
        continue;
      }
      const name = formatRoadStopName(
        sp,
        this.townSystem,
        industries,
        getIndustryDef,
        usedStopNames,
        namingFormatter
      );
      usedStopNames.add(name);
      clusterNames.set(poolId, name);
      this.roadStopGrid.setStopName(sp.id, name);
    }
  }

  public refreshSignals(): void {
    this.signalGrid.pruneInvalidSignals(
      this.railGrid,
      this.bridgeGrid,
      this.stationGrid,
      this.tunnelGrid
    );
    this.signalGrid.recomputeBlocks(
      this.railGrid,
      this.bridgeGrid,
      this.stationGrid,
      this.tunnelGrid
    );
    this.signalGrid.updateOccupancy(this.trainSystem.getAllTrains(), this.tunnelGrid);
    this.signalMesh.rebuild(
      this.terrainGrid,
      this.signalGrid,
      this.terrainMesh.terrainSurface
    );
  }

  public updateCrossingLightStates(): void {
    const lights = this.roadGrid.getAllCrossingLights();
    if (lights.length === 0) return;

    const trains = this.trainSystem.getAllTrains();
    const warnDistSq = 2.6 * 2.6;

    for (const light of lights) {
      const cx = light.tx + 0.5;
      const cz = light.ty + 0.5;
      let active = false;
      for (const tr of trains) {
        if (tr.inDepot) continue;
        for (const car of tr.cars) {
          if (this.tunnelGrid.isPoseUnderground(car.x, car.z, car.elev)) continue;
          const dx = car.x - cx;
          const dz = car.z - cz;
          if (dx * dx + dz * dz <= warnDistSq) {
            active = true;
            break;
          }
        }
        if (active) break;
      }
      light.activeRed = active;
    }
  }

  public showRevenueToast(amount: number): void {
    this.revenueToastText = `💰 ${t('finance.deliveredToast', {
      amount: formatCurrency(amount)
    })}`;
    this.revenueToastTimer = 2.6;
  }

  public showCrashToast(nameA: string, nameB: string): void {
    this.crashToastText = `💥 ${t('orders.crashToast', { a: nameA, b: nameB })}`;
    this.crashToastTimer = 4.8;
  }

  public showRoadCrashToast(vehicleName: string, trainName: string): void {
    this.crashToastText = `💥 ${t('roads.crashToast', {
      v: vehicleName,
      t: trainName
    })}`;
    this.crashToastTimer = 4.8;
  }

  public advanceOneMonth(): void {
    const townMonthlyUpkeep = Math.round(
      this.townSystem.getTotalAnnualStructureUpkeep() / 12
    );
    const trainMonthlyUpkeep = this.trainSystem.consumeMonthlyRunningCosts();
    const roadMonthlyUpkeep = this.roadVehicleSystem.consumeMonthlyRunningCosts();
    this.finance.recordRunningCosts(
      townMonthlyUpkeep + trainMonthlyUpkeep + roadMonthlyUpkeep
    );
    this.finance.tickMonthlyInterest();

    this.currentMonth++;
    if (this.currentMonth >= 12) {
      this.currentMonth = 0;
      this.currentYear++;
      this.finance.onNewYear(this.currentYear);
      this.trainSystem.onNewYear();
      this.roadVehicleSystem.onNewYear();
    }

    this.industrySystem.tickMonthly();
    const tickSeed = this.mapSeed + this.currentYear * 13 + this.currentMonth;

    if (
      this.townSystem.tickMonthly(
        this.currentYear,
        tickSeed,
        this.terrainGrid,
        this.treeSystem,
        this.isBlockedForWorldGrowth,
        this.roadGrid,
        (tx, ty) => this.roadStopGrid.hasStopAt(tx, ty)
      )
    ) {
      this.townMesh.rebuild(this.townSystem);
      this.treeMesh.rebuild(this.terrainGrid, this.treeSystem);
      this.roadMesh.rebuild(this.terrainGrid, this.roadGrid, this.bridgeGrid);
    }

    this.stationCargo.tickMonthly(
      this.stationGrid,
      this.industrySystem,
      this.townSystem,
      this.roadStopGrid
    );

    if (
      this.treeSystem.tickMonthlyGrowth(
        this.terrainGrid,
        tickSeed,
        this.isBlockedForWorldGrowth
      )
    ) {
      this.treeMesh.rebuild(this.terrainGrid, this.treeSystem);
    }
  }

  public rebuildMap(newSeed: number, onBeforeHud: () => void): void {
    const keepGridVisible = this.terrainMesh.isGridVisible();
    this.mapSeed = newSeed;
    this.currentSize = MAP_SIZES[this.mapSizeIndex];
    this.currentYear = 1930;
    this.currentMonth = 4;
    this.monthTimer = 0;
    this.finance.reset(this.currentYear);
    this.revenueToastText = null;
    this.revenueToastTimer = 0;
    this.crashToastText = null;
    this.crashToastTimer = 0;

    this.scene.remove(this.terrainMesh.group, this.treeMesh.group);
    this.terrainMesh.dispose();
    this.treeMesh.dispose();

    const sz = this.currentSize;
    this.terrainGrid = generateRiverValleyMap(sz, sz, this.mapSeed);
    this.treeSystem = new TreeSystem(sz, sz);
    this.treeSystem.populateInitialForests(this.terrainGrid, this.mapSeed);
    this.railGrid = new RailGrid(sz, sz);
    this.roadGrid = new RoadGrid(sz, sz);
    this.roadDepotGrid = new RoadDepotGrid(sz, sz);
    this.roadStopGrid = new RoadStopGrid(sz, sz);
    this.bridgeGrid = new BridgeGrid(sz, sz);
    this.tunnelGrid = new TunnelGrid(sz, sz);
    this.stationGrid = new StationGrid(sz, sz);
    this.signalGrid = new SignalGrid(sz, sz);
    this.townSystem = new TownSystem(sz, sz);
    this.industrySystem = new IndustrySystem(sz, sz);
    this.stationCargo.clear();

    this.townSystem.populateInitialTowns(
      this.terrainGrid,
      this.treeSystem,
      this.mapSeed,
      this.currentYear,
      undefined,
      this.roadGrid
    );
    this.industrySystem.populateInitialIndustries(
      this.terrainGrid,
      this.treeSystem,
      this.mapSeed,
      this.currentYear,
      (tx, ty) => this.townSystem.hasTownBuildingAt(tx, ty) || this.roadGrid.hasRoad(tx, ty)
    );
    this.refreshNamesAndCatchments();

    this.trainSystem.clear();
    this.roadVehicleSystem.clear();
    this.trainMesh.clear();
    this.roadVehicleMesh.clear();
    this.crashMesh.clear();

    this.terrainMesh = new TerrainMesh(this.terrainGrid);
    this.terrainMesh.setGridVisible(keepGridVisible);
    this.treeMesh = new TreeMesh(this.terrainGrid, this.treeSystem);
    this.railMesh.rebuild(this.terrainGrid, this.railGrid, this.bridgeGrid);
    this.roadMesh.rebuild(this.terrainGrid, this.roadGrid, this.bridgeGrid);
    this.roadStopMesh.rebuild(this.roadStopGrid);
    this.roadVehicleMesh.rebuildDepots(this.roadDepotGrid);
    this.tunnelMesh.rebuild(this.tunnelGrid);
    this.stationMesh.rebuild(this.stationGrid);
    this.signalMesh.rebuild(
      this.terrainGrid,
      this.signalGrid,
      this.terrainMesh.terrainSurface
    );
    this.industryMesh.rebuild(this.industrySystem);
    this.townMesh.rebuild(this.townSystem);
    this.scene.add(this.terrainMesh.group, this.treeMesh.group);

    this.isoCamera.setMapBounds(sz, sz);
    this.selectedTile = null;
    this.selectedTrainId = null;
    this.selectedRoadVehicleId = null;
    onBeforeHud();
  }
}
