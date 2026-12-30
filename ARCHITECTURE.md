# PocketTTD Architecture

PocketTTD is a browser-based, mobile-friendly isometric transport simulation built with **TypeScript**, **Vite**, and **Three.js**. The codebase is strictly separated into simulation logic (`core`), static registries (`data`), application state/controllers (`app`), 3D rendering (`render`), and HTML/DOM UI (`ui`).

---

## High-Level Directory Structure

```text
src/
├── main.ts                # WebGL/Three.js bootstrap, TouchController wiring & main animation loop
├── style.css              # Mobile-first HUD, bottom sheets, and modal styling
├── app/                   # Application-level state & build/demolish orchestration
│   ├── GameSession.ts     # Central state container, monthly ticks, map rebuilds & crossing light updates
│   └── BuildController.ts # Ghost previews & commit handlers for all build, terraform, and demolish tools
├── core/                  # Pure simulation logic (no Three.js or DOM dependencies)
│   ├── economy/           # Finance, industries, towns, cargo pools, and naming
│   ├── rail/              # Rail grid, route planner, pathfinder, block signals, stations & rail depots
│   ├── road/              # Road grid, route planner, road depots, and bus/freight stops
│   ├── vehicles/          # TrainSystem, RoadVehicleSystem, and shared order types
│   └── world/             # Terrain, map generation, trees, bridges, tunnels, and demolition
├── data/                  # Static game balance & extensible content registries
│   ├── cargos.ts          # Cargo definitions (passengers, timber, coal, goods)
│   ├── economy.ts         # Construction costs, vehicle prices, upkeep, and delivery payout formulas
│   ├── worldGen.ts        # Map generation parameters
│   ├── trees.ts           # Tree species and clearing costs
│   ├── industries/        # Primary & processing industry definitions
│   ├── towns/             # Housing eras & player-buildable civic structures
│   └── vehicles/          # Locomotives, wagons, and road vehicle specs
├── render/                # Three.js isometric camera, terrain, infrastructure & vehicle meshes
├── ui/                    # HUD rendering, modal templates, event wiring & touch input
└── i18n/                  # Localization engine with English (en) and Finnish (fi) locales
```

---

## Core Architectural Layers

### 1. Bootstrap & Simulation Loop (`src/main.ts`)
`main.ts` (~4.7 KB) is intentionally minimal. It initializes the Three.js `WebGLRenderer`, lighting, `GameSession`, `HudController`, and `TouchController`, then drives the `requestAnimationFrame` loop:
1. Advances toast timers and the monthly calendar (`session.advanceOneMonth()`).
2. Ticks `TrainSystem` and `RoadVehicleSystem` using `simDt = dt * speed`.
3. Updates level crossing warning lights (`updateCrossingLightStates`) and block signal occupancy.
4. Synchronizes all dynamic 3D meshes (`TrainMesh`, `RoadVehicleMesh`, `CrashMesh`, `SignalMesh`, `RoadMesh`).
5. Triggers lightweight live DOM updates via `hud.updateLiveDom(...)`.

### 2. Application Layer (`src/app/`)
* **`GameSession.ts`:** Holds all active grids, systems, 3D mesh instances, active tool/modal state, and pending build plans. Handles monthly upkeep, annual rollovers (`onNewYear`), dynamic station/industry naming, and full map regeneration (`rebuildMap`).
* **`BuildController.ts`:** Encapsulates all preview (`previewBuilding`, `previewCorner`) and commit (`commitBuilding`, `commitRail`, `commitRoad`, `commitTerraform`, `commitDemolish`) workflows, keeping `main.ts` and UI modules free of construction side effects.

### 3. Simulation Core (`src/core/`)
* **World (`core/world/`):**
  * `TerrainGrid` & `MapGen`: Heightmap tiles with slope masks, water detection, and corner-based terraforming.
  * `BridgeGrid` & `TunnelGrid`: Shared infrastructure supporting both `rail` and `road` modes, including portal checks and underground elevation sampling.
  * `TreeSystem` & `DemolishSystem`: Forest growth, clearing costs, and unified tile demolition.
* **Rail (`core/rail/`):**
  * `RailGrid` & `RailPlanner`: 6-bit track connectivity, automatic bridge/slope planning, and station/depot integration.
  * `Pathfinder` & `SignalGrid`: Graph traversal, block signal partitioning, two-way / one-way aspects, and occupancy tracking.
  * `StationGrid`: Multi-tile rail stations and directional rail depots.
* **Road (`core/road/`):**
  * `RoadGrid` & `RoadPlanner`: 4-bit orthogonal road network, level crossings with rail, and animated crossing warning lights.
  * `RoadDepotGrid`: Directional road depots (`N/E/S/W`) that automatically form T-junctions with adjacent existing roads.
  * `RoadStopGrid`: Supports two distinct stop types:
    * **Bus Stops (`bus_stop`):** Drive-through stops placed directly on straight road tiles.
    * **Freight Bays (`freight_bay`):** Separate off-road loading bays placed on flat empty land with directional entry and automatic road connection.
* **Vehicles (`core/vehicles/`):**
  * `TrainSystem`: Multi-car physics, hill stalling, signal obedience, station loading/unloading, orders, and train-to-train crash handling.
  * `RoadVehicleSystem`: Buses and cargo trucks with right-hand lane offsets, crossing-light stops, train-vs-road-vehicle collision handling, stop servicing, route orders, and annual income/running-cost tracking.
* **Economy (`core/economy/`):**
  * `FinanceSystem`: Cash, loans, interest, construction expenses, running costs, and delivery income broken down by transport category (`rail`, `road`, `ship`, `air`).
  * `IndustrySystem`, `TownSystem`, `StationCargoSystem`, `NamingSystem`: Production chains, organic town growth, player civic buildings, catchment cargo pools, and localized entity naming.

### 4. Rendering (`src/render/`)
Each domain has a dedicated Three.js mesh manager with `rebuild(...)` for static geometry and `sync(...)` for per-frame animations, plus translucent ghost previews for placement tools:
* **Terrain & World:** `IsoCamera`, `TerrainMesh`, `TreeMesh`, `TunnelMesh`, `TownMesh`, `IndustryMesh`
* **Rail:** `RailMesh`, `StationMesh`, `SignalMesh`, `TrainMesh`, `CrashMesh`
* **Road:** `RoadMesh` (including flashing crossing lights), `RoadStopMesh` (bus shelters & freight bays), `RoadVehicleMesh` (depots & vehicles)

### 5. User Interface (`src/ui/`)
The UI is built with lightweight, zero-framework HTML templates rendered into `#ui-root`:
* **`HudView.ts`:** Pure HTML template builder for the top status bar, context-sensitive tile/error badges, confirm bar, tool submenus (`Rail`, `Road`, `Civic`), and active bottom-sheet modals.
* **`HudController.ts`:** Coordinates `HudView` rendering, toolbar actions, modal transitions, and throttled live DOM updates (vehicle speeds, status, and waiting cargo).
* **`ModalWiring.ts`:** Attaches DOM event listeners for all modals (`DepotModal`, `RoadDepotModal`, `TrainModal`, `RoadVehicleModal`, `FleetModal`, `FinanceModal`, `EntityInfoModal`).
* **`MapTapHandler.ts` & `TouchController.ts`:** Translates screen taps/clicks into tile or world coordinates for building, demolishing, order-picking, and inspecting entities.

---

## Build & Deployment
* **Bundler:** Vite (`vite.config.ts`) + TypeScript (`tsconfig.json`).
* **CI/CD:** `.github/workflows/deploy.yml` builds and deploys the `main` branch automatically to GitHub Pages.