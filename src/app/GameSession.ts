import * as THREE from 'three';
import { ECONOMY } from '../data/economy';
import { FinanceSystem, type TransportCategory } from '../core/economy/FinanceSystem';
import { IndustrySystem, type IndustryInstance } from '../core/economy/IndustrySystem';
import {
  ResourceDepositSystem,
  type ResourceDeposit
} from '../core/economy/ResourceDepositSystem';
import { StationCargoSystem } from '../core/economy/StationCargoSystem';
import { createWaterTerminalProvider } from '../core/economy/TerminalRegistry';
import {
  TownSystem,
  type Town,
  type TownStructurePlan
} from '../core/economy/TownSystem';
import { TownTreasurySystem } from '../core/economy/TownTreasurySystem';
import { PowerGrid, type Substation } from '../core/power/PowerGrid';
import type { PowerLinePlan } from '../core/power/PowerPlanner';
import { stepPowerMonthly } from '../core/power/PowerSimulation';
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
import { ShipSystem } from '../core/vehicles/ShipSystem';
import { TrainSystem } from '../core/vehicles/TrainSystem';
import {
  WaterStructureGrid,
  type Dock,
  type DockPlan,
  type ShipDepot
} from '../core/water/WaterStructureGrid';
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
import { DepositMesh } from '../render/DepositMesh';
import { IndustryMesh } from '../render/IndustryMesh';
import { IsoCamera } from '../render/IsoCamera';
import { PowerMesh } from '../render/PowerMesh';
import { RailMesh } from '../render/RailMesh';
import { RoadMesh } from '../render/RoadMesh';
import { RoadStopMesh } from '../render/RoadStopMesh';
import { RoadVehicleMesh } from '../render/RoadVehicleMesh';
import { ShipMesh } from '../render/ShipMesh';
import { SignalMesh } from '../render/SignalMesh';
import { StationMesh } from '../render/StationMesh';
import { HEIGHT_SCALE, TerrainMesh } from '../render/TerrainMesh';
import { TownMesh } from '../render/TownMesh';
import { TrainMesh } from '../render/TrainMesh';
import { TreeMesh } from '../render/TreeMesh';
import { TunnelMesh } from '../render/TunnelMesh';
import { WaterStructureMesh } from '../render/WaterStructureMesh';
import type { DepotCatalogTab } from '../ui/DepotModal';
import type { ToolMode } from '../ui/HudView';
import type { RoadDepotCatalogTab } from '../ui/RoadDepotModal';
import type { ShipDepotCatalogTab } from '../ui/ShipDepotModal';
import type { AreaDemolishPlan } from './AreaDemolish';
import { runMonthlySessionTick } from './MonthlyTickRunner';
import { NotificationLog } from './NotificationLog';
import { refreshSessionNamesAndCatchments } from './SessionNaming';

export const MAP_SIZES = [64, 128, 256, 512] as const;
export const SPEEDS = [0, 1, 2, 4] as const;
export const DEPOT_DIRS: readonly DepotDir[] = ['N', 'E', 'S', 'W'];

export interface WaterDemolishTarget {
  kind: 'dock' | 'ship_depot' | 'buoy';
  id: number;
  tx: number;
  ty: number;
  label: string;
}

let activeGameSessionRef: GameSession | null = null;
export function getActiveGameSession(): GameSession | null {
  return activeGameSessionRef;
}

export class GameSession {
  public readonly scene: THREE.Scene;
  public readonly isoCamera: IsoCamera;

  public mapSizeIndex = 1;
  public speedIndex = 1;
  public mapSeed = 193005;
  public currentSize: number = MAP_SIZES[1];
  public currentYear = 1930;
  public currentMonth = 4;
  public elapsedMonths = 0;
  public monthTimer = 0;

  public readonly finance: FinanceSystem;
  public terrainGrid: TerrainGrid;
  public treeSystem: TreeSystem;
  public railGrid: RailGrid;
  public roadGrid: RoadGrid;
  public roadDepotGrid: RoadDepotGrid;
  public roadStopGrid: RoadStopGrid;
  public waterGrid: WaterStructureGrid;
  public powerGrid: PowerGrid;
  public bridgeGrid: BridgeGrid;
  public tunnelGrid: TunnelGrid;
  public stationGrid: StationGrid;
  public signalGrid: SignalGrid;
  public townSystem: TownSystem;
  public industrySystem: IndustrySystem;
  public depositSystem: ResourceDepositSystem;
  public readonly townTreasury = new TownTreasurySystem();
  public readonly notifications = new NotificationLog();
  public readonly stationCargo = new StationCargoSystem();
  public readonly trainSystem = new TrainSystem();
  public readonly roadVehicleSystem = new RoadVehicleSystem();
  public readonly shipSystem = new ShipSystem();

  public terrainMesh: TerrainMesh;
  public treeMesh: TreeMesh;
  public readonly depositMesh = new DepositMesh();
  public readonly powerMesh = new PowerMesh();
  public readonly railMesh = new RailMesh();
  public readonly roadMesh = new RoadMesh();
  public readonly roadStopMesh = new RoadStopMesh();
  public readonly roadVehicleMesh = new RoadVehicleMesh();
  public readonly waterMesh = new WaterStructureMesh();
  public readonly shipMesh = new ShipMesh();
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
  public waterMenuOpen = false;
  public powerMenuOpen = false;
  public townMenuOpen = false;
  public activeTownStructId = 'park';
  public stationLength = 3;
  public selectedTile: { tx: number; ty: number } | null = null;

  public selectedDepot: Depot | null = null;
  public selectedDepotTrainId: number | null = null;
  public depotTab: DepotCatalogTab = 'engines';
  public selectedRoadDepot: RoadDepot | null = null;
  public roadDepotTab: RoadDepotCatalogTab = 'all';
  public selectedShipDepot: ShipDepot | null = null;
  public shipDepotTab: ShipDepotCatalogTab = 'all';

  public fleetModalOpen = false;
  public fleetTab: TransportCategory = 'rail';
  public trainModalOpen = false;
  public selectedTrainId: number | null = null;
  public orderPickMode = false;
  public trainNotice: string | null = null;

  public roadVehicleModalOpen = false;
  public selectedRoadVehicleId: number | null = null;
  public roadOrderPickMode = false;

  public shipModalOpen = false;
  public selectedShipId: number | null = null;
  public shipOrderPickMode = false;

  public financeModalOpen = false;
  public notificationsModalOpen = false;
  public labelsVisible = true;
  public readonly pendingCostPopups: Array<{
    x: number;
    y: number;
    z: number;
    amount: number;
  }> = [];

  public selectedIndustry: IndustryInstance | null = null;
  public selectedStation: Station | null = null;
  public selectedRoadStop: RoadStop | null = null;
  public selectedDock: Dock | null = null;
  public selectedTown: Town | null = null;
  public selectedDeposit: ResourceDeposit | null = null;
  public selectedSubstation: Substation | null = null;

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
  public lastObservedShipCount = 0;

  // Pending build & demolish plans
  public pendingCorner: { cx: number; cy: number } | null = null;
  public pendingTerraform: TerraformPlan | null = null;
  public pendingTerraformCost = 0;
  public pendingTerraformBlockReason: 'track' | 'building' | 'tunnel' | null = null;

  public railStartTile: { tx: number; ty: number } | null = null;
  public pendingRailPlan: RailPlan | null = null;

  public roadStartTile: { tx: number; ty: number } | null = null;
  public pendingRoadPlan: RoadPlan | null = null;

  public powerStartTile: { tx: number; ty: number } | null = null;
  public pendingPowerPlan: PowerLinePlan | null = null;

  public pendingBuildTile: { tx: number; ty: number } | null = null;
  public pendingStationPlan: StationPlan | null = null;
  public pendingDepotValid = false;
  public pendingRoadDepotValid = false;
  public pendingRoadStopValid = false;
  public pendingSubstationValid = false;
  public pendingDockPlan: DockPlan | null = null;
  public pendingShipDepotValid = false;
  public pendingBuoyValid = false;
  public pendingSignalPlan: SignalPlan | null = null;
  public pendingTunnelPlan: TunnelPlan | null = null;
  public pendingCrossingLight: {
    tx: number;
    ty: number;
    valid: boolean;
    reason?: 'not_crossing' | 'exists';
  } | null = null;
  public pendingTownStructPlan: TownStructurePlan | null = null;

  public demolishStartTile: { tx: number; ty: number } | null = null;
  public pendingAreaDemolish: AreaDemolishPlan | null = null;
  public pendingWaterDemolish: WaterDemolishTarget | null = null;
  public pendingDemolish: DemolishPlan | null = null;
  public pendingSignalDemolish: Signal | null = null;
  public pendingTunnelDemolish: TunnelSpan | null = null;
  public pendingRoadDepotDemolish: RoadDepot | null = null;
  public pendingRoadStopDemolish: RoadStop | null = null;
  public pendingCrossingLightDemolish: { tx: number; ty: number } | null = null;
  public pendingRoadDemolish: { tx: number; ty: number } | null = null;
  public pendingSubstationDemolish: Substation | null = null;
  public pendingPowerLineDemolish: { tx: number; ty: number } | null = null;

  constructor(scene: THREE.Scene, aspect: number) {
    activeGameSessionRef = this;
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
    this.waterGrid = new WaterStructureGrid(sz, sz);
    this.powerGrid = new PowerGrid(sz, sz);
    this.bridgeGrid = new BridgeGrid(sz, sz);
    this.tunnelGrid = new TunnelGrid(sz, sz);
    this.stationGrid = new StationGrid(sz, sz);
    this.signalGrid = new SignalGrid(sz, sz);
    this.townSystem = new TownSystem(sz, sz);
    this.industrySystem = new IndustrySystem(sz, sz);
    this.depositSystem = new ResourceDepositSystem(sz, sz);

    // Dynamic adapter always reads current this.waterGrid across map rebuilds
    this.stationCargo.registerTerminalProvider({
      mode: 'water',
      collectFacilities: () => createWaterTerminalProvider(this.waterGrid).collectFacilities()
    });

    this.populateWorldEntities();

    this.terrainMesh = new TerrainMesh(this.terrainGrid);
    this.treeMesh = new TreeMesh(this.terrainGrid, this.treeSystem);
    this.depositMesh.rebuild(this.terrainGrid, this.depositSystem);
    this.powerMesh.rebuild(this.terrainGrid, this.powerGrid, this.railGrid, this.roadGrid);
    this.roadMesh.rebuild(this.terrainGrid, this.roadGrid, this.bridgeGrid);
    this.waterMesh.rebuild(this.waterGrid);
    this.industryMesh.rebuild(this.industrySystem);
    this.townMesh.rebuild(this.townSystem);
    this.treeMesh.rebuild(this.terrainGrid, this.treeSystem);

    this.scene.add(
      this.terrainMesh.group,
      this.treeMesh.group,
      this.depositMesh.group,
      this.powerMesh.group,
      this.railMesh.group,
      this.roadMesh.group,
      this.roadStopMesh.group,
      this.roadVehicleMesh.group,
      this.waterMesh.group,
      this.shipMesh.group,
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

  private populateWorldEntities(): void {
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
      (tx, ty) => this.townSystem.hasTownBuildingAt(tx, ty) || this.roadGrid.hasRoad(tx, ty),
      (tx, ty) => this.townSystem.hasTownBuildingAt(tx, ty)
    );
    this.depositSystem.populateDeposits(
      this.terrainGrid,
      this.mapSeed + 409,
      this.industrySystem,
      this.townSystem,
      this.isBlockedForWorldGrowth,
      this.currentYear
    );
    this.townTreasury.syncTownFields(this.townSystem);
    this.townTreasury.assignInitialOwners(this.townSystem, this.industrySystem);
    this.refreshNamesAndCatchments();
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
    return (
      this.isExternalBuildingAt(tx, ty) ||
      this.isRoadBuildingAt(tx, ty) ||
      this.powerGrid.hasSubstationAt(tx, ty) ||
      this.waterGrid.hasStructureAt(tx, ty)
    );
  };

  public readonly isSurfaceBuildingOrPortalAt = (tx: number, ty: number): boolean => {
    return (
      this.isExternalBuildingAt(tx, ty) ||
      this.tunnelGrid.hasPortalAt(tx, ty) ||
      this.roadGrid.hasRoad(tx, ty) ||
      this.roadDepotGrid.hasDepotAt(tx, ty) ||
      this.roadStopGrid.hasStopAt(tx, ty) ||
      this.powerGrid.hasSubstationAt(tx, ty) ||
      this.waterGrid.hasStructureAt(tx, ty)
    );
  };

  public readonly isBlockedForWorldGrowth = (tx: number, ty: number): boolean => {
    return (
      this.railGrid.hasTrack(tx, ty) ||
      this.roadGrid.hasRoad(tx, ty) ||
      this.roadDepotGrid.hasDepotAt(tx, ty) ||
      this.roadStopGrid.hasStopAt(tx, ty) ||
      this.waterGrid.hasStructureAt(tx, ty) ||
      this.powerGrid.hasAnyPowerAt(tx, ty) ||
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
    refreshSessionNamesAndCatchments(this);
  }

  public refreshPowerPreviewState(): void {
    stepPowerMonthly(
      this.powerGrid,
      this.industrySystem,
      this.townSystem,
      this.roadGrid,
      false
    );
    this.powerMesh.rebuild(this.terrainGrid, this.powerGrid, this.railGrid, this.roadGrid);
  }

  public donateToTown(townId: number, amount: number): boolean {
    const town = this.townSystem.getTownById(townId);
    if (!town || amount <= 0 || !this.finance.recordConstruction(amount)) {
      return false;
    }
    this.spawnCostPopup(town.centerX, town.centerY, amount);
    const triageEvents = this.townTreasury.donateToTown(
      town,
      amount,
      this.industrySystem
    );
    if (triageEvents.length > 0) {
      const first = triageEvents[0];
      this.showInfoToast(
        `🏛️ ${t('towns.toastCouncilRescued', {
          town: first.townName,
          industry: first.industryName
        })}`
      );
    }
    return true;
  }

  public subsidizeFactory(industryId: number): boolean {
    const cost = ECONOMY.industryLifecycle.factorySubsidyCost;
    if (!this.finance.canAfford(cost)) return false;
    if (!this.industrySystem.grantFactorySubsidy(industryId)) return false;
    this.finance.recordConstruction(cost);
    const ind = this.industrySystem.getIndustryById(industryId);
    if (ind) {
      this.spawnCostPopup(
        ind.tx + ind.width * 0.5 - 0.5,
        ind.ty + ind.height * 0.5 - 0.5,
        cost
      );
    }
    return true;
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

  public spawnCostPopup(tx: number, ty: number, amount: number): void {
    if (amount <= 0) return;
    const cx = Math.max(0, Math.min(this.terrainGrid.width - 1, Math.round(tx)));
    const cy = Math.max(0, Math.min(this.terrainGrid.height - 1, Math.round(ty)));
    const elev = this.terrainGrid.getTileCenterHeight(cx, cy);
    this.pendingCostPopups.push({
      x: tx + 0.5,
      y: elev * HEIGHT_SCALE + 0.65,
      z: ty + 0.5,
      amount
    });
  }

  public showRevenueToast(amount: number): void {
    this.revenueToastText = `💰 ${t('finance.deliveredToast', {
      amount: formatCurrency(amount)
    })}`;
    this.revenueToastTimer = 2.6;
  }

  public showInfoToast(message: string): void {
    this.revenueToastText = message;
    this.revenueToastTimer = 4.2;
    this.notifications.push(this.currentYear, this.currentMonth, 'info', message);
  }

  public showAlertToast(message: string): void {
    this.crashToastText = message;
    this.crashToastTimer = 5.2;
    this.notifications.push(this.currentYear, this.currentMonth, 'critical', message);
  }

  public showCrashToast(nameA: string, nameB: string): void {
    const msg = `💥 ${t('orders.crashToast', { a: nameA, b: nameB })}`;
    this.crashToastText = msg;
    this.crashToastTimer = 4.8;
    this.notifications.push(this.currentYear, this.currentMonth, 'critical', msg);
  }

  public showRoadCrashToast(vehicleName: string, trainName: string): void {
    const msg = `💥 ${t('roads.crashToast', {
      v: vehicleName,
      t: trainName
    })}`;
    this.crashToastText = msg;
    this.crashToastTimer = 4.8;
    this.notifications.push(this.currentYear, this.currentMonth, 'critical', msg);
  }

  public advanceOneMonth(): void {
    runMonthlySessionTick(this);
  }

  public rebuildMap(newSeed: number, onBeforeHud: () => void): void {
    const keepGridVisible = this.terrainMesh.isGridVisible();
    this.mapSeed = newSeed;
    this.currentSize = MAP_SIZES[this.mapSizeIndex];
    this.currentYear = 1930;
    this.currentMonth = 4;
    this.elapsedMonths = 0;
    this.monthTimer = 0;
    this.finance.reset(this.currentYear);
    this.townTreasury.clear();
    this.notifications.clear();
    this.notificationsModalOpen = false;
    this.pendingCostPopups.length = 0;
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
    this.waterGrid = new WaterStructureGrid(sz, sz);
    this.powerGrid = new PowerGrid(sz, sz);
    this.bridgeGrid = new BridgeGrid(sz, sz);
    this.tunnelGrid = new TunnelGrid(sz, sz);
    this.stationGrid = new StationGrid(sz, sz);
    this.signalGrid = new SignalGrid(sz, sz);
    this.townSystem = new TownSystem(sz, sz);
    this.industrySystem = new IndustrySystem(sz, sz);
    this.depositSystem = new ResourceDepositSystem(sz, sz);
    this.stationCargo.clear();

    this.populateWorldEntities();

    this.trainSystem.clear();
    this.roadVehicleSystem.clear();
    this.shipSystem.clear();
    this.trainMesh.clear();
    this.roadVehicleMesh.clear();
    this.shipMesh.clear();
    this.crashMesh.clear();

    this.terrainMesh = new TerrainMesh(this.terrainGrid);
    this.terrainMesh.setGridVisible(keepGridVisible);
    this.treeMesh = new TreeMesh(this.terrainGrid, this.treeSystem);
    this.depositMesh.rebuild(this.terrainGrid, this.depositSystem);
    this.powerMesh.rebuild(this.terrainGrid, this.powerGrid, this.railGrid, this.roadGrid);
    this.railMesh.rebuild(this.terrainGrid, this.railGrid, this.bridgeGrid);
    this.roadMesh.rebuild(this.terrainGrid, this.roadGrid, this.bridgeGrid);
    this.roadStopMesh.rebuild(this.roadStopGrid);
    this.roadVehicleMesh.rebuildDepots(this.roadDepotGrid);
    this.waterMesh.rebuild(this.waterGrid);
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
    this.selectedDock = null;
    this.selectedShipDepot = null;
    this.selectedDeposit = null;
    this.selectedSubstation = null;
    this.powerStartTile = null;
    this.pendingPowerPlan = null;
    this.pendingSubstationValid = false;
    this.pendingDockPlan = null;
    this.pendingShipDepotValid = false;
    this.pendingBuoyValid = false;
    this.pendingWaterDemolish = null;
    this.pendingSubstationDemolish = null;
    this.pendingPowerLineDemolish = null;
    this.demolishStartTile = null;
    this.pendingAreaDemolish = null;
    this.selectedTrainId = null;
    this.selectedRoadVehicleId = null;
    this.selectedShipId = null;
    onBeforeHud();
  }
}
