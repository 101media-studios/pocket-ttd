# PocketTTD Architecture

Pocket Transport Tycoon (`PocketTTD`) is a mobile-first isometric low-poly 3D transport management game built with **TypeScript**, **Vite**, **Three.js**, and **HTML/CSS bottom-sheet UI**.

## Core Architectural Invariants

1. **Single Source of Truth for Economy (`src/data/economy.ts`):** All prices, build/demolish costs, refunds, vehicle running costs, cargo payout rates, loan interest, and town structure multipliers live exclusively in `src/data/economy.ts`.
2. **Strict Headless Simulation (`src/core/`):** Simulation modules contain zero `three`, `window`, or DOM imports so game state remains deterministic and decoupled from rendering and UI.
3. **Plug-and-Play Entity Registries (`src/data/<domain>/`):** Vehicles, industries, town structures, cargos, and trees are defined declaratively in domain registries with barrel `index.ts` exports.
4. **Thin Bootstrap (`src/main.ts`):** `main.ts` only initializes WebGL, `GameSession`, `HudController`, `TouchController`, and the `animate` loop (~175 lines).
5. **Multilingual i18n (`src/i18n/`):** English (`en.ts`) is the primary dictionary and Finnish (`fi.ts`) mirrors every key.

---

## Directory Structure

### `src/app/` — Application Orchestration
- **`GameSession.ts`**: Owns active world grids, simulation systems, Three.js mesh controllers, monthly simulation ticks, level-crossing warning activation, and map regeneration.
- **`BuildController.ts`**: Handles build/terraform/demolish ghost previews, cost checks, door-to-door road auto-connections, and commits for rail, road, tunnel, signal, and town tools.

### `src/core/` — Headless Simulation
- **`world/`**
  - `TerrainGrid.ts`: Corner heightmap, 4-bit slope masks, and terraforming plans.
  - `MapGen.ts`: Procedural river valleys, forests, towns, and initial industries.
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
  - `StationCargoSystem.ts`: Unified catchment cargo pools (`+stationId` for rail stations, `-stopId` for road stops), industry output distribution, town house/center passenger & mail generation, and distance/time-decay delivery payouts.
  - `NamingSystem.ts`: Procedural town- and industry-aware naming for industries, rail stations, bus stops, and freight bays.

### `src/render/` — Isometric Three.js Diorama
- `IsoCamera.ts`, `TerrainMesh.ts`, `TreeMesh.ts`, `RailMesh.ts`, `RoadMesh.ts`, `RoadStopMesh.ts`, `RoadVehicleMesh.ts`, `TunnelMesh.ts`, `StationMesh.ts`, `SignalMesh.ts`, `TrainMesh.ts`, `CrashMesh.ts`, `IndustryMesh.ts`, `TownMesh.ts`.

### `src/ui/` — Mobile Bottom-Sheet HUD
- `HudController.ts`: Toolbar/modal state orchestration and live DOM status updates.
- `HudView.ts`: Top status bar, contextual badges, build confirmation bar, and sub-menu toolbars.
- `ModalWiring.ts`: Event listeners for all bottom-sheet modals.
- `MapTapHandler.ts`: Map tap dispatcher (door-to-door road snapping, build previews, order picking, vehicle/entity inspection).
- `TouchController.ts`: Touch/mouse pan, pinch zoom, and ground raycasting.
- Modals: `DepotModal.ts`, `RoadDepotModal.ts`, `TrainModal.ts`, `RoadVehicleModal.ts`, `FleetModal.ts`, `EntityInfoModal.ts`, `FinanceModal.ts`.
