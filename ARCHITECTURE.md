# Pocket Transport Tycoon (PocketTTD) — Architecture (v0.6.0)

Mobile-first isometric low-poly 3D transport & infrastructure management game inspired by *Transport Tycoon Deluxe*, built with **Vite**, **TypeScript**, **Three.js**, dark-glass **HTML/CSS** bottom-sheet UI, multilingual **i18n** (`en`, `fi`, `fa` RTL), and **PWA** support.

---

## Core Architectural Principles

1. **Single Source of Truth for Economy & Balance (`src/data/economy.ts`):**
   - Zero prices, refunds, running costs, upkeep rates, cargo payout curves, mine reserve base counts, idle factory closure timers, or power grid tariffs live inside simulation logic (`src/core/`), renderers (`src/render/`), UI (`src/ui/`), or entity catalogs.
   - All financial and balance numbers are centralized in `src/data/economy.ts` and read via typed helper selectors.
2. **Small, Single-Feature Modularity:**
   - Modules target ~150–350 lines with one clear responsibility per file. Orchestration, UI building, event wiring, and simulation sub-mechanics are split into focused files rather than monolithic classes.
3. **Plug-and-Play Declarative Registries (`src/data/<domain>/`):**
   - Vehicles, cargos, natural deposits, industries (including custom `.glb` assets under `public/models/industries/`, referenced in code as `'models/industries/...'`), and town archetypes/buildings are defined as self-contained data records.
4. **Strict Headless Simulation (`src/core/`):**
   - `src/core/` contains pure TypeScript state and simulation rules with zero `three`, `window`, or DOM imports, keeping game state deterministic and ready for serialization.
5. **Multilingual & RTL Ready (`src/i18n/`):**
   - `en.ts` is the strongly typed primary dictionary mirrored by `fi.ts` (Finnish) and `fa.ts` (Persian with automatic `dir="rtl"` layout and `Vazirmatn` typography).
6. **Semantic Versioning & Automated Releases (`0.x.y`):**
   - `package.json` drives `__APP_VERSION__` in the HUD and, paired with Finnish `CHANGELOG.md` entries, triggers automated GitHub Tag & Release creation.

---

## Directory Structure

```text
pocket-ttd/
├── ARCHITECTURE.md                  # System architecture & module map
├── CHANGELOG.md                     # Finnish release changelog (drives GitHub Releases)
├── README.md
├── package.json                     # Version source of truth (0.x.y -> __APP_VERSION__)
├── vite.config.ts
├── index.html
├── public/
│   ├── manifest.json
│   └── models/industries/           # Custom low-poly .glb industry models
└── src/
    ├── main.ts                      # Thin bootstrap, WebGL setup & animation loop
    ├── style.css                    # Portrait-first dark-glass HUD, bottom sheets & RTL rules
    │
    ├── app/                         # Application orchestration layer
    │   ├── GameSession.ts           # Central game state container, meshes & map rebuild
    │   ├── SessionNaming.ts         # Multimodal hub & industry naming + catchment refresh
    │   ├── MonthlyTickRunner.ts     # Monthly upkeep, power, industry lifecycle, deposits & town tick
    │   ├── BuildController.ts       # Ghost previews & build commits (rail, road, power, civic, terraform)
    │   └── DemolishController.ts    # Universal demolish execution across all infrastructure layers
    │
    ├── i18n/                        # Typed localization & formatting
    │   ├── index.ts                 # t(key, params), locale cycle (EN -> FI -> FA), RTL & formatters
    │   └── locales/
    │       ├── en.ts                # Primary English dictionary (schema source of truth)
    │       ├── fi.ts                # Finnish dictionary
    │       └── fa.ts                # Persian (RTL) dictionary
    │
    ├── data/                        # Declarative registries & centralized balance
    │   ├── economy.ts               # SINGLE SOURCE OF TRUTH for money, lifecycle timers, reserves & power
    │   ├── cargos.ts                # Cargo metadata (icons, colors, i18n keys)
    │   ├── deposits.ts              # Era-gated natural deposits (discoveryYear) & INDUSTRY_SPACING rules
    │   ├── trees.ts                 # Tree species & elevation bands
    │   ├── worldGen.ts              # Map scale counts (64..512) & placement parameters
    │   ├── vehicles/                # Modular rail & road vehicle catalogs
    │   │   ├── types.ts
    │   │   ├── railLocomotives.ts
    │   │   ├── railWagons.ts
    │   │   ├── roadVehicles.ts
    │   │   └── index.ts
    │   ├── industries/              # Primary & processing industry definitions (.glb + procedural)
    │   │   ├── types.ts
    │   │   ├── primaryIndustries.ts
    │   │   ├── processingIndustries.ts
    │   │   └── index.ts
    │   └── towns/                   # 5 terrain-adaptive town archetypes, housing eras, 180 names & civic blocks
    │       ├── types.ts
    │       ├── archetypes.ts
    │       ├── housingEras.ts
    │       ├── playerStructures.ts
    │       ├── townNames.ts
    │       └── index.ts
    │
    ├── core/                        # Pure headless game state & simulation (NO Three.js / DOM)
    │   ├── world/
    │   │   ├── TerrainGrid.ts       # Corner heights, 4-bit slope masks & recursive terraforming plans
    │   │   ├── MapGen.ts            # Procedural river valley & highland terrain generation
    │   │   ├── TreeSystem.ts        # Forests, clearing costs & blocked-aware monthly tree spread
    │   │   ├── BridgeGrid.ts        # Multi-tile rail & road bridge spans
    │   │   ├── TunnelGrid.ts        # Rail & road tunnel portals and underground bores
    │   │   └── DemolishSystem.ts    # Tile demolish planner (protects indestructible map industries)
    │   ├── rail/
    │   │   ├── RailGrid.ts          # 6-bit TTD track masks
    │   │   ├── RailPlanner.ts       # Two-tap rail route builder, slope rules & auto-bridges
    │   │   ├── StationGrid.ts       # Auto-merging 1-6 tile stations & 4-dir single-door rail depots
    │   │   ├── Pathfinder.ts        # Directed Trackdir switch & depot pathfinding
    │   │   └── SignalGrid.ts        # Flood-fill signal blocks, occupancy & 1-way/2-way aspects
    │   ├── road/
    │   │   ├── RoadGrid.ts          # 4-bit road masks & level crossing warning lights
    │   │   ├── RoadPlanner.ts       # Road route builder, bridges & level crossings
    │   │   ├── RoadDepotGrid.ts     # 4-dir auto-connecting road vehicle depots
    │   │   ├── RoadPathfinder.ts    # Directed BFS road exit routing through bridges & tunnels
    │   │   └── RoadStopGrid.ts      # Drive-through bus stops & 4-dir freight loading bays
    │   ├── power/
    │   │   ├── PowerGrid.ts         # 4-bit power line masks, 1x1 substations & flood-fill network IDs
    │   │   ├── PowerPlanner.ts      # Slope/road/rail/river-crossing A* power line route planner
    │   │   └── PowerSimulation.ts   # Fuel-driven MW generation, town/factory electrification & utility revenue
    │   ├── vehicles/
    │   │   ├── Orders.ts            # Route orders, CargoLot provenance & Load/Full Load/Unload/Transfer actions
    │   │   ├── TrainSystem.ts       # Consist assembly, slope physics, trail kinematics, signals & collisions
    │   │   └── RoadVehicleSystem.ts # Buses & trucks, level crossing stops, orders & annual finances
    │   └── economy/
    │       ├── TerminalRegistry.ts  # Mode-agnostic terminal descriptors for multimodal hub clustering
    │       ├── StationCargoSystem.ts # Shared hub catchments, FIFO cargo lots & feeder transfer payouts
    │       ├── IndustrySystem.ts    # Industry placement, spacing checks, input->output conversion & power boost
    │       ├── IndustryLifecycle.ts # Finite mine reserve depletion, tapering, idle factory warnings & subsidies
    │       ├── ResourceDepositSystem.ts # Underground & discovered deposits, era reveal & mine claiming
    │       ├── TownSystem.ts        # Archetype street layouts (1x2..3x3 blocks), growth & civic structures
    │       ├── TownTreasurySystem.ts # Town wealth, player donations & autonomous new mine/factory investments
    │       ├── NamingSystem.ts      # Localized town-relative industry, station & stop naming
    │       └── FinanceSystem.ts     # Cash, loans, transport delivery income, utility income & annual ledgers
    │
    ├── render/                      # Three.js orthographic low-poly diorama renderers
    │   ├── IsoCamera.ts             # Orthographic isometric camera (pan, pinch-zoom, 90° rotation)
    │   ├── ModelCache.ts            # Async GLTFLoader cache & footprint auto-fitting for .glb models
    │   ├── TerrainMesh.ts           # Flat-shaded terrain surface, grid overlay & tile/corner cursors
    │   ├── TerrainSkirtBuilder.ts   # 4-sided diorama soil/bedrock cross-section walls & tile-scoped water mesh
    │   ├── TreeMesh.ts              # InstancedMesh conifer & broadleaf forests
    │   ├── DepositMesh.ts           # Low-poly 3D geological survey markers for discovered deposits
    │   ├── PowerMesh.ts             # Wooden power pylons, sagged wires, substations & status lamps
    │   ├── RailMesh.ts              # Concentric curved rails, sleepers, ballast & rail bridges
    │   ├── RoadMesh.ts              # Road surfaces, center stripes, road bridges & crossing flashers
    │   ├── RoadStopMesh.ts          # Bus shelters & 4-dir freight bays
    │   ├── RoadVehicleMesh.ts       # Road depots & procedural buses/trucks
    │   ├── TunnelMesh.ts            # Stone tunnel portals & ghost span previews
    │   ├── StationMesh.ts           # Variable-length rail platforms, canopies & engine sheds
    │   ├── SignalMesh.ts            # Animated mechanical semaphores & directional ghost arrows
    │   ├── IndustryMesh.ts          # GLB + procedural fallback industry renderer
    │   ├── TownMesh.ts              # 20+ era/archetype town buildings & civic structures
    │   ├── TrainMesh.ts             # Procedural locomotives, cargo wagons & rising steam puffs
    │   └── CrashMesh.ts             # Temporary collision fire & smoke particle renderer
    │
    └── ui/                          # Dark-glass mobile HUD & bottom-sheet modals
        ├── TouchController.ts       # Pointer pan, 2-finger pinch zoom & terrain raycast tap dispatch
        ├── MapTapHandler.ts         # Tool-aware map tap router (build, route, demolish, pick order, inspect)
        ├── HudController.ts         # Top-level HUD controller & live in-place DOM status updater
        ├── HudToolbarWiring.ts      # Sub-menu (Rail, Road, Power, Civic) & toolbar button event listeners
        ├── HudView.ts               # Top bar, toast banners & active modal sheet composition
        ├── HudBadgeBuilder.ts       # Context-sensitive tile/cost/error badge & confirm button state
        ├── HudToolbarBuilder.ts     # Expandable domain sub-toolbars & scrollable main thumb bar HTML
        ├── ModalWiring.ts           # Rail/road depot, entity donation/subsidy & finance modal wiring
        ├── VehicleModalWiring.ts    # Fleet list, train window & road vehicle order modal wiring
        ├── EntityInfoModal.ts       # Industry (reserves/subsidy/MW), town (treasury/power), deposit, substation & station sheets
        ├── DepotModal.ts            # Rail depot workshop & engine/wagon catalog sheet
        ├── RoadDepotModal.ts        # Road depot garage & bus/truck purchase sheet
        ├── TrainModal.ts            # Train consist, live slope/signal status & route orders sheet
        ├── RoadVehicleModal.ts      # Road vehicle status & multimodal stop orders sheet
        ├── FleetModal.ts            # Company-wide rail & road vehicle overview sheet
        └── FinanceModal.ts          # Multi-year income (rail, road, power/utilities), expense ledger & loan controls
```

---

## Key Simulation Data Flows

- **Multimodal Cargo & Feeder Transfers:** `TerminalRegistry` groups touching rail stations and road stops into unified hub pools in `StationCargoSystem`. `CargoLot` packets preserve origin coordinates and timestamps across `Transfer` hops so feeder trucks and mainline trains split revenue cleanly according to `ECONOMY.payout`.
- **Living Resource & Industry Cycle:** `ResourceDepositSystem` seeds era-gated deposits (`discoveryYear`) obeying `INDUSTRY_SPACING`. Wealthy towns (`TownTreasurySystem`, boosted by local deliveries and player donations) autonomously develop nearby discovered deposits into finite-reserve mines or build processing plants. `IndustryLifecycle` tapers and closes exhausted mines and warns/closes long-idle factories unless rescued by deliveries or an emergency subsidy.
- **Fuel-Driven Power Grid:** `PowerGrid` connects `1×1` substations via `PowerPlanner` lines across slopes, roads, rails, and narrow rivers. Each month `PowerSimulation` burns delivered fuel from connected power plants (`0` fuel = `0 MW`), distributes megawatts to substations serving towns (including via connected town streets) and processing factories, credits utility sales revenue to `FinanceSystem.recordUtilityIncome`, and deducts line/substation upkeep.
