# PocketTTD Architecture

Pocket Transport Tycoon (`PocketTTD`) is a mobile-first isometric low-poly 3D transport management game built with **TypeScript**, **Vite**, **Three.js**, and **HTML/CSS bottom-sheet UI**.

## Core Architectural Invariants

1. **Single Source of Truth for Economy (`src/data/economy.ts`):** All prices, build/demolish costs, refunds, vehicle running costs, cargo payout rates, feeder transfer credit ratios, loan interest, and town structure multipliers live exclusively in `src/data/economy.ts`.
2. **Strict Headless Simulation (`src/core/`):** Simulation modules contain zero `three`, `window`, or DOM imports so game state remains deterministic and decoupled from rendering and UI.
3. **Plug-and-Play Entity Registries (`src/data/<domain>/`):** Vehicles, industries, town structures, cargos, and trees are defined declaratively in domain registries with barrel `index.ts` exports.
4. **Extensible Multimodal Terminal & Feeder Architecture (`TerminalRegistry.ts` + `StationCargoSystem.ts`):** All transport modes (`'rail' | 'road' | 'water' | 'air'`) expose uniform `TerminalFacility` descriptors and use `CargoLot` packets so future docks, ships, and airports plug into multimodal hubs and `Transfer` chains without rewriting economy logic.
5. **Thin Bootstrap (`src/main.ts`):** `main.ts` only initializes WebGL, `GameSession`, `HudController`, `TouchController`, and the `animate` loop.
6. **Multilingual i18n (`src/i18n/`):** English (`en.ts`) is the primary dictionary; Finnish (`fi.ts`) and Persian (`fa.ts`, with full RTL layout) mirror every key.

---

## Directory Structure

### `public/` — Static Assets & 3D Models
- `manifest.json`: PWA web app manifest.
- `models/industries/`: Authored low-poly `.glb` models served at `./models/industries/...` (`Industry_Forest_3x3.glb`, `Industry_Coal_Mine_2x3.glb`, `Industry_Sawmill_2x3.glb`, `Industry_Coal_Power_Plant_3x3.glb`).

### `src/app/` — Application Orchestration
- **`GameSession.ts`**: Owns active world grids, simulation systems, Three.js mesh controllers, monthly simulation ticks, level-crossing warning activation, multimodal station name synchronization, and map regeneration.
- **`BuildController.ts`**: Handles build/terraform/demolish ghost previews, cost checks, door-to-door road auto-connections, and commits for rail, road, tunnel, signal, and town tools.
- `src/app/SessionNaming.ts` & `src/app/MonthlyTickRunner.ts` — Extracted naming/catchment sync and monthly simulation tick orchestration.

### `src/data/` — Declarative Game Data & Economy
- `economy.ts`: Single source of truth for all prices, upkeep, payouts, feeder credit ratios, and multipliers.
- `cargos.ts`, `trees.ts`, `worldGen.ts`: Cargo metadata, biome tree bands, and map generation parameters.
- `vehicles/`: Modular vehicle registry (`types.ts`, `railLocomotives.ts`, `railWagons.ts`, `roadVehicles.ts`, `index.ts`).
- `industries/`: Modular industry registry (`types.ts`, `primaryIndustries.ts`, `processingIndustries.ts`, `index.ts`) with footprints, input/output cargos, and `.glb` model metadata.
- `towns/`: Modular town registry (`types.ts`, `archetypes.ts`, `townNames.ts`, `housingEras.ts`, `playerStructures.ts`, `index.ts`) defining 5 terrain-matched town archetypes (`coastal`, `mountain`, `industrial`, `market`, `woodland`), 180 regional town names, 21 zoned buildings, and player-built civic/entertainment structures.
- `src/data/deposits.ts` — Declarative natural resource deposit definitions & elevation bands (reserve multipliers live in `economy.ts`).

### `src/core/` — Headless Simulation
- **`world/`**
  - `TerrainGrid.ts`: Corner heightmap (`WATER_LEVEL = 1`, `MAX_HEIGHT = 12`), 4-bit slope masks, and terraforming plans.
  - `MapGen.ts`: Procedural terrain generator producing broad flat valley plains (`h = 2`), midland plateaus (`h = 3..4`), outer mountain ridges, and smoothed land corners.
  - `TreeSystem.ts`: Biome tree placement, growth, and clearing counts.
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
  - `Orders.ts`: Shared `OrderAction` (`'normal' | 'full_load' | 'unload_only' | 'transfer'`) and `CargoLot` packet schema tracking true origin, boarding hub, and cumulative feeder credits across multi-hop chains.
  - `TrainSystem.ts`: Consist assembly (locomotives + cargo wagons), kinematics, hill traction, block signal stops, packet-based loading/unloading/transfers, and collisions.
  - `RoadVehicleSystem.ts`: Buses and cargo trucks, right-hand lane offsets, BFS stop/depot routing, packet-based loading/unloading/transfers, crossing stops, train-vehicle collisions, and annual profit tracking.
- **`economy/`**
  - `TerminalRegistry.ts`: Mode-agnostic `TerminalFacility` & `TerminalProvider` abstraction (`'rail' | 'road' | 'water' | 'air'`) with built-in rail and road adapters plus `registerTerminalProvider` hook for future ships/aircraft.
  - `StationCargoSystem.ts`: Edge-touching multimodal hub clustering, FIFO `CargoLot` queues, universal `unloadCarrierSlotsAtTerminal` / `loadCarrierSlotsAtTerminal` slot handlers, feeder `Transfer` staging & leg credit accounting, and true origin-to-destination final payout settlement.
  - `IndustrySystem.ts`: Monthly primary output and input-to-output processing chains (`Forest -> Sawmill`, `Coal Mine -> Power Plant`).
  - `TownSystem.ts`: Terrain-aware town archetype detection, 5 structural street-layout generators (`waterfront`, `terrace_spine`, `dense_grid`, `boulevard_cross`, `hamlet_branches`) with BFS connectivity, bus-stop-safe road extension, archetype-weighted road-facing housing, population growth, and player-built civic/entertainment structures.
  - `NamingSystem.ts`: Procedural town- and industry-aware naming for industries, rail stations, bus stops, and freight bays.
  - `FinanceSystem.ts`: Cash, loans, interest, and categorized rail/road ledger.
  - `src/core/economy/IndustryLifecycle.ts` — Mine reserve depletion, low-reserve tapering, idle factory closure countdowns, and subsidies.
  - `src/core/economy/ResourceDepositSystem.ts` — Map mineral/oil deposit placement, claiming, and exhaustion tracking.
  - `src/core/economy/TownTreasurySystem.ts` — Town wealth accumulation, player donations, and autonomous town council industry funding.

### `src/render/` — Isometric Three.js Diorama
- `ModelCache.ts`: Shared `GLTFLoader` asset cache and footprint-fitting helper for `.glb` 3D models.
- `TerrainMesh.ts`: Orthographic terrain surface with submerged `h <= 1` waterbeds, green grassy riverbanks, and water plane aligned above `WATER_LEVEL`.
- `IsoCamera.ts`, `TreeMesh.ts`, `RailMesh.ts`, `RoadMesh.ts`, `RoadStopMesh.ts`, `RoadVehicleMesh.ts`, `TunnelMesh.ts`, `StationMesh.ts`, `SignalMesh.ts`, `TrainMesh.ts`, `CrashMesh.ts`, `IndustryMesh.ts`, `TownMesh.ts`.
- `src/render/TerrainSkirtBuilder.ts` — Diorama perimeter soil/bedrock cross-section walls & tile-scoped water surface mesh builder.
- `src/render/DepositMesh.ts` — Low-poly 3D geological survey markers for unclaimed natural deposits.

### `src/ui/` — Mobile Bottom-Sheet HUD
- `HudController.ts`, `HudView.ts`, `ModalWiring.ts`, `MapTapHandler.ts`, `TouchController.ts`.
- Modals: `DepotModal.ts`, `RoadDepotModal.ts`, `TrainModal.ts`, `RoadVehicleModal.ts`, `FleetModal.ts`, `EntityInfoModal.ts` (including `🏛+🚏` multimodal hub header), `FinanceModal.ts`.
- `src/ui/VehicleModalWiring.ts` — Extracted fleet, train, and road vehicle modal event wiring.
- `src/ui/HudBadgeBuilder.ts` — Tile status badge, deposit inspection summary & build confirmation state builder.
- `src/ui/HudToolbarBuilder.ts` — Sub-menu rows (`Rail`, `Road`, `Civic`) and main bottom toolbar HTML builder.

### `src/i18n/` — Localization
- `index.ts`: Typed `t(key, params)` helper, locale state, and formatters.
- `locales/en.ts`, `locales/fi.ts`, `locales/fa.ts`: Primary English, mirrored Finnish, and mirrored Persian (`fa`, RTL) translation dictionaries.
