# Pocket Transport Tycoon (PocketTTD) — Architecture (v0.7.0)

Mobile-first isometric low-poly 3D transport & infrastructure management game inspired by *Transport Tycoon Deluxe*, built with **Vite**, **TypeScript**, **Three.js**, dark-glass **HTML/CSS** bottom-sheet UI, multilingual **i18n** (`en`, `fi`, `fa` RTL), and **PWA** support.

---

## Core Architectural Principles

1. **Single Source of Truth for Economy & Balance (`src/data/economy.ts`):**
   - Zero prices, refunds, running costs, upkeep rates, cargo payout curves, ship propulsion/overload curves, mine reserve base counts, idle factory closure timers, Town Council parameters, or power grid tariffs live inside simulation logic (`src/core/`), renderers (`src/render/`), UI (`src/ui/`), or entity catalogs.
   - All financial and balance numbers are centralized in `src/data/economy.ts` and read via typed helper selectors.
2. **Small, Single-Feature Modularity:**
   - Modules target ~150–350 lines with one clear responsibility per file. Orchestration, UI building, event wiring, and simulation sub-mechanics are split into focused files rather than monolithic classes.
3. **Plug-and-Play Declarative Registries (`src/data/<domain>/`):**
   - Vehicles (trains, road vehicles, ships), cargos, land & offshore natural deposits, industries (land & marine offshore sites, including custom `.glb` assets under `public/models/industries/`), and town archetypes/buildings are defined as self-contained data records.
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
    ├── style.css                    # Portrait-first dark-glass HUD, bottom sheets, overlays & RTL rules
    │
    ├── app/                         # Application orchestration layer
    │   ├── GameSession.ts           # Central game state container, meshes & map rebuild
    │   ├── SessionNaming.ts         # Multimodal hub (rail/road/dock) & industry naming + catchment refresh
    │   ├── MonthlyTickRunner.ts     # Monthly upkeep, power, industry lifecycle, 1950+ oil unlock & town tick
    │   ├── BuildController.ts       # Ghost previews, immediate terraform & build commits
    │   ├── DemolishController.ts    # Single-tile & area demolish execution with safety checks
    │   ├── AreaDemolish.ts          # Two-tap rectangular area demolish planner (rail, road, water, power)
    │   └── NotificationLog.ts       # Persistent alert & update log with unread counter
    │
    ├── i18n/                        # Typed localization & formatting
    │   ├── index.ts                 # t(key, params), locale cycle (EN -> FI -> FA), RTL & formatters
    │   └── locales/
    │       ├── en.ts                # Primary English dictionary (schema source of truth)
    │       ├── fi.ts                # Finnish dictionary
    │       └── fa.ts                # Persian (RTL) dictionary
    │
    ├── data/                        # Declarative registries & centralized balance
    │   ├── economy.ts               # SINGLE SOURCE OF TRUTH for money, ship physics, lifecycle & power
    │   ├── cargos.ts                # Land & maritime cargo metadata (fish, tuna, whale, crude_oil, etc.)
    │   ├── deposits.ts              # Era-gated land & offshore deposits (discoveryYear) & INDUSTRY_SPACING
    │   ├── trees.ts                 # Tree species & elevation bands
    │   ├── worldGen.ts              # Map scale counts (64..512) & placement parameters
    │   ├── vehicles/                # Modular rail, road & maritime vehicle catalogs
    │   │   ├── types.ts
    │   │   ├── railLocomotives.ts
    │   │   ├── railWagons.ts
    │   │   ├── roadVehicles.ts
    │   │   ├── ships.ts             # Ferries, cargo barges, fishing trawlers, whalers & 1950+ oil tankers
    │   │   └── index.ts
    │   ├── industries/              # Land & offshore (`placementOnWater`) industry definitions
    │   │   ├── types.ts
    │   │   ├── primaryIndustries.ts # Forest, Coal Mine, Coastal Fishery, Tuna Shoal, Whaling, 1950+ Oil Rig
    │   │   ├── processingIndustries.ts # Sawmill, Coal Power Plant, 1950+ Oil Refinery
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
    │   │   ├── MapGen.ts            # Procedural river valley, archipelago, delta & coastline generation
    │   │   ├── TreeSystem.ts        # Forests, clearing costs & blocked-aware monthly tree spread
    │   │   ├── BridgeGrid.ts        # Multi-tile rail & road bridge spans (freely navigable underneath by ships)
    │   │   ├── TunnelGrid.ts        # Rail & road tunnel portals and underground bores
    │   │   └── DemolishSystem.ts    # Tile demolish planner (full station track cleanup, protects industries)
    │   ├── rail/
    │   │   ├── RailGrid.ts          # 6-bit TTD track masks
    │   │   ├── RailPlanner.ts       # Two-tap rail route builder, slope/road-crossing rules & auto-bridges
    │   │   ├── StationGrid.ts       # Auto-merging 1-6 tile stations & 4-dir single-door rail depots
    │   │   ├── Pathfinder.ts        # Directed Trackdir switch & depot pathfinding
    │   │   └── SignalGrid.ts        # Flood-fill signal blocks, occupancy & 1-way/2-way aspects
    │   ├── road/
    │   │   ├── RoadGrid.ts          # 4-bit road masks & level crossing warning lights
    │   │   ├── RoadPlanner.ts       # Road route builder, bridges & level crossings
    │   │   ├── RoadDepotGrid.ts     # 4-dir auto-connecting road vehicle depots
    │   │   ├── RoadPathfinder.ts    # Directed BFS road exit routing through bridges & tunnels
    │   │   └── RoadStopGrid.ts      # Drive-through bus stops & 4-dir freight loading bays
    │   ├── water/
    │   │   ├── WaterStructureGrid.ts # 2-tile shore+water Docks, 4-dir floating Shipyards & waypoint Buoys
    │   │   └── ShipPathfinder.ts    # 8-directional A* open-water pathfinder (no corner clipping, under-bridge)
    │   ├── power/
    │   │   ├── PowerGrid.ts         # 4-bit power line masks, 1x1 substations & flood-fill network IDs
    │   │   ├── PowerPlanner.ts      # Slope/road/rail/river-crossing A* power line planner with corridor bias
    │   │   └── PowerSimulation.ts   # Fuel-driven MW generation, town/factory electrification & utility revenue
    │   ├── vehicles/
    │   │   ├── Orders.ts            # Route orders, CargoLot provenance & Load/Full Load/Unload/Transfer actions
    │   │   ├── TrainSystem.ts       # Consist assembly, slope physics, trail kinematics, signals & collisions
    │   │   ├── RoadVehicleSystem.ts # Buses & trucks, level crossing stops, orders & annual finances
    │   │   └── ShipSystem.ts        # Weight-to-power ship propulsion, dock/buoy/offshore-site orders & finances
    │   └── economy/
    │       ├── TerminalRegistry.ts  # Mode-agnostic terminal & offshore reference namespaces (rail/road/water)
    │       ├── StationCargoSystem.ts # Shared hub catchments, FIFO cargo lots & feeder transfer payouts
    │       ├── IndustrySystem.ts    # Land & offshore industry placement, conversion & transport grace
    │       ├── IndustryLifecycle.ts # Finite mine/whale/oil depletion, tapering, idle factory timers & council hooks
    │       ├── ResourceDepositSystem.ts # Land & seabed deposits, era reveal & mine/rig claiming
    │       ├── TownSystem.ts        # Archetype street layouts (1x2..3x3 blocks), growth & civic structures
    │       ├── TownCouncil.ts       # Hidden town council: owner margins, idle drain, cross-subsidy & triage
    │       ├── TownTreasurySystem.ts # Town wealth ($0 floor), donations & autonomous new industry investments
    │       ├── NamingSystem.ts      # Localized town-relative industry, station, stop & dock naming
    │       └── FinanceSystem.ts     # Cash, loans, rail/road/ship delivery income, utility income & ledgers
    │
    ├── render/                      # Three.js orthographic low-poly diorama renderers
    │   ├── IsoCamera.ts             # Orthographic isometric camera (pan, pinch-zoom, 90° rotation)
    │   ├── ModelCache.ts            # Async GLTFLoader cache & footprint auto-fitting for .glb models
    │   ├── TerrainMesh.ts           # Flat-shaded terrain surface, grid overlay & tile/area/corner cursors
    │   ├── TerrainSkirtBuilder.ts   # 4-sided diorama soil/bedrock cross-section walls & tile-scoped water mesh
    │   ├── TreeMesh.ts              # InstancedMesh conifer & broadleaf forests
    │   ├── DepositMesh.ts           # Low-poly 3D geological survey markers for discovered deposits
    │   ├── PowerMesh.ts             # Shoulder-offset wooden pylons, sagged wires, substations & status lamps
    │   ├── RailMesh.ts              # Concentric curved rails, sleepers, ballast & rail bridges
    │   ├── RoadMesh.ts              # Road surfaces, center stripes, road bridges & crossing flashers
    │   ├── RoadStopMesh.ts          # Bus shelters & 4-dir freight bays
    │   ├── RoadVehicleMesh.ts       # Road depots & procedural buses/trucks
    │   ├── WaterStructureMesh.ts    # Stone-quay harbor docks with cranes, floating shipyards & navigation buoys
    │   ├── ShipMesh.ts              # Low-poly ferries, barges, trawlers, whalers, tankers & V-wakes
    │   ├── TunnelMesh.ts            # Stone tunnel portals & ghost span previews
    │   ├── StationMesh.ts           # Variable-length rail platforms, canopies & engine sheds
    │   ├── SignalMesh.ts            # Animated mechanical semaphores & directional ghost arrows
    │   ├── IndustryMesh.ts          # Land (.glb + procedural) & offshore marine (fisheries, whales, oil rigs)
    │   ├── TownMesh.ts              # 20+ era/archetype town buildings & civic structures
    │   ├── TrainMesh.ts             # Procedural locomotives, cargo wagons & rising steam puffs
    │   └── CrashMesh.ts             # Temporary collision fire & smoke particle renderer
    │
    └── ui/                          # Dark-glass mobile HUD, bottom-sheet modals & 2D map overlays
        ├── TouchController.ts       # Pointer pan, pinch zoom & water-surface-aware raycast tap dispatch
        ├── MapTapHandler.ts         # Tool-aware map tap router (build, area demolish, immediate terraform, inspect)
        ├── MapLabelsOverlay.ts      # Two-tier zoom-aware clickable map nameplates (towns/industries + terminals)
        ├── FloatingTextOverlay.ts   # Projected floating red -$amount cost popups near spending actions
        ├── HudController.ts         # Top-level HUD controller & live in-place DOM status updater
        ├── HudToolbarWiring.ts      # Sub-menu (Rail, Road, Water, Power, Civic), labels & notifications wiring
        ├── HudView.ts               # Top bar, top-center toast stack & active modal sheet composition
        ├── HudBadgeBuilder.ts       # Context-sensitive tile/area/cost/error badge & confirm button state
        ├── HudToolbarBuilder.ts     # Expandable domain sub-toolbars & scrollable main thumb bar HTML
        ├── ModalWiring.ts           # Rail/road/ship depot, notifications, entity donation/subsidy & finance wiring
        ├── VehicleModalWiring.ts    # Fleet list, train window, road vehicle & ship order modal wiring
        ├── NotificationModal.ts     # Scrollable critical alert & update history drawer
        ├── EntityInfoModal.ts       # Industry, town, deposit, substation, station, stop & dock sheets
        ├── DepotModal.ts            # Rail depot workshop & engine/wagon catalog sheet
        ├── RoadDepotModal.ts        # Road depot garage & tabbed bus/truck purchase sheet
        ├── ShipDepotModal.ts        # Shipyard slipway & tabbed ferry/cargo/fishing/tanker catalog sheet
        ├── TrainModal.ts            # Train consist, live slope/signal status & route orders sheet
        ├── RoadVehicleModal.ts      # Road vehicle status & multimodal stop orders sheet
        ├── ShipModal.ts             # Ship holds, weight/power status & dock/buoy/offshore-site orders sheet
        ├── FleetModal.ts            # Company-wide rail, road & maritime fleet overview sheet
        └── FinanceModal.ts          # Multi-year income (Rail, Road, Ships, Power), expenses & loan controls
```

---

## Key Simulation Data Flows

- **Multimodal Cargo & Feeder Transfers:** `TerminalRegistry` groups touching rail stations, road stops, and harbor docks into unified hub pools in `StationCargoSystem`. `CargoLot` packets preserve origin coordinates and timestamps across `Transfer` hops so feeder trucks, barges, and mainline trains split revenue cleanly according to `ECONOMY.payout`.
- **Maritime Propulsion & Direct Offshore Harvesting:** `ShipSystem` compares total ship mass (`hullWeightTons + cargo × weightTonsPerUnit`) against `powerHp` (`ECONOMY.shipOperation.powerPerTonIdeal`). Underpowered coastal trawlers bog down and burn extra fuel when loaded with heavy `tuna`, motivating upgrades to deep-sea trawlers and steam whalers. Ships harvest directly from offshore marine industries (`MARINE_SITE_REF_OFFSET`) without requiring shore docks at sea, and navigate via 8-dir A* (`ShipPathfinder`) and optional waypoint buoys.
- **Living Resource & Industry Cycle (1930–1950+):** `ResourceDepositSystem` seeds era-gated land and seabed deposits (`discoveryYear`), revealing offshore oil fields and unlocking `oil_rig` + `oil_refinery` + `ship_tanker_oil_1950` in 1950. Finite reserves deplete and taper via `IndustryLifecycle`, while whale migration grounds occasionally respawn if depleted.
- **Town Ownership & Hidden Town Council:** Towns own local industries (`ownerTownId`), earn production margins, and bear monthly idle-factory drain down to a `$0` floor. `TownCouncil` cross-subsidizes idle factories in wealthy towns up to an archetype-based patience limit, prioritizes power plants, and triages crises immediately when the player donates to a town.
- **Fuel-Driven Power Grid:** `PowerGrid` connects `1×1` substations via `PowerPlanner` lines across slopes, roads, rails, and narrow rivers. Each month `PowerSimulation` burns delivered fuel from connected power plants (`0` fuel = `0 MW`), distributes megawatts to towns and processing factories, and credits utility sales revenue.
