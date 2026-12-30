# PocketTTD Architecture

Pocket Transport Tycoon (`PocketTTD`) is a mobile-first isometric low-poly 3D transport management game built with **TypeScript**, **Vite**, **Three.js**, and **HTML/CSS bottom-sheet UI**.

## Core Architectural Invariants

1. **Single Source of Truth for Economy (`src/data/economy.ts`):** All prices, build/demolish costs, refunds, vehicle running costs, cargo payout rates, loan interest, and town structure multipliers live exclusively in `src/data/economy.ts`.
2. **Strict Headless Simulation (`src/core/`):** Simulation modules contain zero `three`, `window`, or DOM imports so game state remains deterministic and decoupled from rendering and UI.
3. **Plug-and-Play Entity Registries (`src/data/<domain>/`):** Vehicles, industries, town structures, cargos, and trees are defined declaratively in domain registries with barrel `index.ts` exports.
4. **Thin Bootstrap (`src/main.ts`):** `main.ts` only initializes WebGL, `GameSession`, `HudController`, `TouchController`, and the `animate` loop.
5. **Multilingual i18n (`src/i18n/`):** English (`en.ts`) is the primary dictionary and Finnish (`fi.ts`) mirrors every key.

---

## Directory Structure

### `src/app/` — Application Orchestration
- **`GameSession.ts`**: Owns active world grids, simulation systems, Three.js mesh controllers, monthly simulation ticks, level-crossing warning activation, multimodal station name synchronization, and map regeneration.
- **`BuildController.ts`**: Handles build/terraform/demolish ghost previews, cost checks, door-to-door road auto-connections, and commits for rail, road, tunnel, signal, and town tools.

### `src/core/` — Headless Simulation
- **`world/`**
  - `TerrainGrid.ts`: Corner heightmap (`WATER_LEVEL = 1`, `MAX_HEIGHT = 12`), 4-bit slope masks, and terraforming plans.
  - `MapGen.ts`: Procedural terrain generator producing broad flat valley plains (`h = 2`), midland plateaus (`h = 3..4`), outer mountain ridges, and smoothed land corners.
  - `TreeSystem.ts`: Biome tree placement, growth, and clearing costs.
  - `BridgeGrid.ts`: Multi-tile rail and road bridges.
  - `TunnelGrid.ts`: Underground rail and road tunnel spans and slope portals.
  - `DemolishSystem.ts`: Universal tile demolition respecting protected map industries.
- **`rail/`**
  - `RailGrid.ts`: 6-bit TTD track bitmasks per tile.
  - `RailPlanner.ts`: Ghost track planner, slope validation, and automatic bridge spans.
  - `StationGrid.ts`: Auto-merging 1–6 tile platforms and 4-direction rail depots.
  - `Pathfinder.ts`: Directed `Trackdir` routing through switches and stations.
  - `SignalGrid.ts`: Flood-fill signal blocks, one-way/two-way semaphores, and occupancy.
- **`road/`**
  - `RoadGrid.ts`: 4-bit road bitmasks and level-crossing warning light state.
  - `RoadPlanner.ts`: Road route planner with automatic bridges, level crossings, and obstacle avoidance.
  - `RoadPathfinder.ts`: BFS shortest-path road router across junctions, bridges, tunnels, depots, stops, and adjacent rail stations.
  - `RoadDepotGrid.ts`: 4-direction road depots with automatic front-road connection.
  - `RoadStopGrid.ts`: Drive-through bus stops on straight roads and separate 4-direction freight loading bays.
- **`vehicles/`**
  - `Orders.ts`: Shared route order definitions.
  - `TrainSystem.ts`: Consist assembly (locomotives + cargo wagons), kinematics, hill traction, block signal stops, station loading/unloading, and crashes.
  - `RoadVehicleSystem.ts`: Buses and cargo trucks, right-hand lane offsets, BFS stop/depot routing, catchment cargo loading/unloading (`Normal`, `Full Load`, `Unload`), crossing stops, train-vehicle collisions, and annual profit tracking.
- **`economy/`**
  - `FinanceSystem.ts`: Cash, loans, interest, and categorized rail/road ledger.
  - `IndustrySystem.ts`: Monthly primary output and input-to-output processing chains (`Forest -> Sawmill`, `Coal Mine -> Power Plant`).
  - `TownSystem.ts`: Town population growth, housing eras, and player-built civic/entertainment structures.
  - `StationCargoSystem.ts`: Unified multimodal station clusters (edge-touching rail stations and road stops share one canonical cargo pool, combined catchment, and processing-industry delivery), industry output distribution, town passenger & mail generation, and distance/time-decay delivery payouts.
  - `NamingSystem.ts`: Procedural town- and industry-aware naming for industries, rail stations, bus stops, and freight bays.

### `src/render/` — Isometric Three.js Diorama
- `TerrainMesh.ts`: Orthographic terrain surface with submerged `h <= 1` waterbeds, green grassy riverbanks, and water plane aligned above `WATER_LEVEL`.
- `IsoCamera.ts`, `TreeMesh.ts`, `RailMesh.ts`, `RoadMesh.ts`, `RoadStopMesh.ts`, `RoadVehicleMesh.ts`, `TunnelMesh.ts`, `StationMesh.ts`, `SignalMesh.ts`, `TrainMesh.ts`, `CrashMesh.ts`, `IndustryMesh.ts`, `TownMesh.ts`.

### `src/ui/` — Mobile Bottom-Sheet HUD
- `HudController.ts`, `HudView.ts`, `ModalWiring.ts`, `MapTapHandler.ts`, `TouchController.ts`.
- Modals: `DepotModal.ts`, `RoadDepotModal.ts`, `TrainModal.ts`, `RoadVehicleModal.ts`, `FleetModal.ts`, `EntityInfoModal.ts` (including `🏛+🚏` multimodal hub header), `FinanceModal.ts`.

V2.0:
# PocketTTD Architecture

Pocket Transport Tycoon (`PocketTTD`) is a mobile-first isometric low-poly 3D transport management game built with **TypeScript**, **Vite**, **Three.js**, and **HTML/CSS bottom-sheet UI**.

## Core Architectural Invariants

1. **Single Source of Truth for Economy (`src/data/economy.ts`):** All prices, build/demolish costs, refunds, vehicle running costs, cargo payout rates, feeder transfer credit ratios, loan interest, and town structure multipliers live exclusively in `src/data/economy.ts`.
2. **Strict Headless Simulation (`src/core/`):** Simulation modules contain zero `three`, `window`, or DOM imports so game state remains deterministic and decoupled from rendering and UI.
3. **Plug-and-Play Entity Registries (`src/data/<domain>/`):** Vehicles, industries, town structures, cargos, and trees are defined declaratively in domain registries with barrel `index.ts` exports.
4. **Extensible Multimodal Terminal & Feeder Architecture (`TerminalRegistry.ts` + `StationCargoSystem.ts`):** All transport modes (`'rail' | 'road' | 'water' | 'air'`) expose uniform `TerminalFacility` descriptors and use `CargoLot` packets so future docks, ships, and airports plug into multimodal hubs and `Transfer` chains without rewriting economy logic.
5. **Thin Bootstrap (`src/main.ts`):** `main.ts` only initializes WebGL, `GameSession`, `HudController`, `TouchController`, and the `animate` loop.
6. **Multilingual i18n (`src/i18n/`):** English (`en.ts`) is the primary dictionary and Finnish (`fi.ts`) mirrors every key.

---

## Directory Structure

### `src/app/` — Application Orchestration
- **`GameSession.ts`**: Owns active world grids, simulation systems, Three.js mesh controllers, monthly simulation ticks, level-crossing warning activation, multimodal station name synchronization, and map regeneration.
- **`BuildController.ts`**: Handles build/terraform/demolish ghost previews, cost checks, door-to-door road auto-connections, and commits for rail, road, tunnel, signal, and town tools.

### `src/core/` — Headless Simulation
- **`world/`**
  - `TerrainGrid.ts`: Corner heightmap (`WATER_LEVEL = 1`, `MAX_HEIGHT = 12`), 4-bit slope masks, and terraforming plans.
  - `MapGen.ts`: Procedural terrain generator producing broad flat valley plains (`h = 2`), midland plateaus (`h = 3..4`), outer mountain ridges, and smoothed land corners.
  - `TreeSystem.ts`, `BridgeGrid.ts`, `TunnelGrid.ts`, `DemolishSystem.ts`.
- **`rail/`**
  - `RailGrid.ts`, `RailPlanner.ts`, `StationGrid.ts`, `Pathfinder.ts`, `SignalGrid.ts`.
- **`road/`**
  - `RoadGrid.ts`, `RoadPlanner.ts`, `RoadPathfinder.ts`, `RoadDepotGrid.ts`, `RoadStopGrid.ts`.
- **`vehicles/`**
  - `Orders.ts`: Shared `OrderAction` (`'normal' | 'full_load' | 'unload_only' | 'transfer'`) and `CargoLot` packet schema tracking true origin, boarding hub, and cumulative feeder credits across multi-hop chains.
  - `TrainSystem.ts`: Consist assembly, hill traction, block signal stops, packet-based loading/unloading/transfers, and collisions.
  - `RoadVehicleSystem.ts`: Buses and cargo trucks, right-hand lane offsets, BFS stop/depot routing, packet-based loading/unloading/transfers, crossing stops, collisions, and annual profit tracking.
- **`economy/`**
  - `TerminalRegistry.ts`: Mode-agnostic `TerminalFacility` & `TerminalProvider` abstraction (`'rail' | 'road' | 'water' | 'air'`) with built-in rail and road adapters plus `registerTerminalProvider` hook for future ships/aircraft.
  - `StationCargoSystem.ts`: Edge-touching multimodal hub clustering, FIFO `CargoLot` queues, universal `unloadCarrierSlotsAtTerminal` / `loadCarrierSlotsAtTerminal` slot handlers, feeder `Transfer` staging & leg credit accounting, and true origin-to-destination final payout settlement.
  - `FinanceSystem.ts`, `IndustrySystem.ts`, `TownSystem.ts`, `NamingSystem.ts`.

### `src/render/` & `src/ui/`
- Orthographic Three.js diorama meshes (`TerrainMesh.ts`, `RailMesh.ts`, `RoadMesh.ts`, `StationMesh.ts`, `TrainMesh.ts`, `RoadVehicleMesh.ts`, etc.) and portrait dark-glass bottom-sheet modals (`DepotModal.ts`, `RoadDepotModal.ts`, `TrainModal.ts`, `RoadVehicleModal.ts`, `FleetModal.ts`, `EntityInfoModal.ts`, `FinanceModal.ts`).
