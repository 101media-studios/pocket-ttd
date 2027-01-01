import { getDepositDef } from '../data/deposits';
import { ECONOMY } from '../data/economy';
import { getIndustryDef } from '../data/industries';
import { MARINE_SITE_REF_OFFSET } from '../core/economy/TerminalRegistry';
import type { CouncilEvent } from '../core/economy/TownCouncil';
import { stepPowerMonthly } from '../core/power/PowerSimulation';
import { t } from '../i18n';
import type { GameSession } from './GameSession';

export function runMonthlySessionTick(s: GameSession): void {
  const townMonthlyUpkeep = Math.round(
    s.townSystem.getTotalAnnualStructureUpkeep() / 12
  );
  const trainMonthlyUpkeep = s.trainSystem.consumeMonthlyRunningCosts();
  const roadMonthlyUpkeep = s.roadVehicleSystem.consumeMonthlyRunningCosts();
  const shipMonthlyUpkeep = s.shipSystem.consumeMonthlyRunningCosts();
  const waterInfraMonthlyUpkeep = Math.round(
    (s.waterGrid.getAllDocks().length * ECONOMY.water.dockUpkeepPerYear +
      s.waterGrid.getAllShipDepots().length * ECONOMY.water.depotUpkeepPerYear) /
      12
  );

  const powerTick = stepPowerMonthly(
    s.powerGrid,
    s.industrySystem,
    s.townSystem,
    s.roadGrid,
    true
  );
  if (powerTick.totalRevenue > 0) {
    s.finance.recordUtilityIncome(powerTick.totalRevenue);
  }

  s.finance.recordRunningCosts(
    townMonthlyUpkeep +
      trainMonthlyUpkeep +
      roadMonthlyUpkeep +
      shipMonthlyUpkeep +
      waterInfraMonthlyUpkeep +
      powerTick.monthlyUpkeep
  );
  s.finance.tickMonthlyInterest();
  s.powerMesh.rebuild(s.terrainGrid, s.powerGrid, s.railGrid, s.roadGrid);

  s.elapsedMonths++;
  s.currentMonth++;
  let newYearStarted = false;
  if (s.currentMonth >= 12) {
    s.currentMonth = 0;
    s.currentYear++;
    newYearStarted = true;
    s.finance.onNewYear(s.currentYear);
    s.trainSystem.onNewYear();
    s.roadVehicleSystem.onNewYear();
    s.shipSystem.onNewYear();
  }

  let depositsRevealed = false;
  if (newYearStarted) {
    const discoveredKinds = s.depositSystem.revealDepositsForYear(
      s.currentYear,
      s.isBlockedForWorldGrowth
    );
    if (discoveredKinds.length > 0) {
      depositsRevealed = true;
      const firstDef = getDepositDef(discoveredKinds[0]);
      s.showInfoToast(
        `🧭 ${t('deposits.toastDiscovered', {
          year: s.currentYear,
          resource: t(firstDef.nameKey)
        })}`
      );
    }

    if (s.currentYear === 1950) {
      const rig = s.industrySystem.spawnRandomIndustryOfDef(
        'oil_rig',
        s.terrainGrid,
        s.treeSystem,
        s.mapSeed + 1950,
        s.isBlockedForWorldGrowth
      );
      const ref = s.industrySystem.spawnRandomIndustryOfDef(
        'oil_refinery',
        s.terrainGrid,
        s.treeSystem,
        s.mapSeed + 1951,
        s.isBlockedForWorldGrowth,
        (tx, ty) => s.townSystem.hasTownBuildingAt(tx, ty)
      );
      if (rig || ref) {
        depositsRevealed = true;
      }
    }

    if (
      s.currentYear % 4 === 0 &&
      !s.industrySystem
        .getAllIndustries()
        .some((i) => i.defId === 'whale_grounds' && !i.closed)
    ) {
      if (
        s.industrySystem.spawnRandomIndustryOfDef(
          'whale_grounds',
          s.terrainGrid,
          s.treeSystem,
          s.mapSeed + s.currentYear * 17,
          s.isBlockedForWorldGrowth
        )
      ) {
        depositsRevealed = true;
      }
    }
  }

  const councilEvents: CouncilEvent[] = [];
  const idleAdvisor = s.townTreasury.beginMonthlyCouncilCycle(
    s.townSystem,
    councilEvents
  );
  const lifecycle = s.industrySystem.tickMonthly(s.elapsedMonths, idleAdvisor);

  for (const removedId of lifecycle.removedIndustryIds) {
    s.depositSystem.markIndustryClosed(removedId);
    s.shipSystem.onWaterStopRemoved(MARINE_SITE_REF_OFFSET + removedId);
    if (s.selectedIndustry?.id === removedId) {
      s.selectedIndustry = null;
    }
  }

  for (const cev of councilEvents) {
    if (cev.kind === 'council_subsidized') {
      s.showInfoToast(
        `🏛️ ${t('towns.toastCouncilSubsidized', {
          town: cev.townName,
          industry: cev.industryName
        })}`
      );
    } else if (cev.kind === 'council_cut_losses') {
      s.showAlertToast(
        `🏛️ ${t('towns.toastCouncilCutLosses', {
          town: cev.townName,
          industry: cev.industryName
        })}`
      );
    }
  }

  for (const ev of lifecycle.events) {
    if (ev.kind === 'mine_low') {
      s.showAlertToast(`⚠️ ${t('industries.toastMineLow', { name: ev.industryName })}`);
    } else if (ev.kind === 'mine_depleted') {
      s.depositSystem.markIndustryClosed(ev.industryId);
      s.showAlertToast(`⛏️ ${t('industries.toastMineDepleted', { name: ev.industryName })}`);
    } else if (ev.kind === 'factory_warning') {
      s.showAlertToast(
        `⚠️ ${t('industries.toastFactoryWarn', {
          name: ev.industryName,
          months: ev.monthsLeft ?? 12
        })}`
      );
    } else if (ev.kind === 'factory_closed') {
      s.showAlertToast(`🏚️ ${t('industries.toastFactoryClosed', { name: ev.industryName })}`);
    }
  }

  const tickSeed = s.mapSeed + s.currentYear * 13 + s.currentMonth;

  if (
    s.townSystem.tickMonthly(
      s.currentYear,
      tickSeed,
      s.terrainGrid,
      s.treeSystem,
      s.isBlockedForWorldGrowth,
      s.roadGrid,
      (tx, ty) => s.roadStopGrid.hasStopAt(tx, ty)
    )
  ) {
    s.townMesh.rebuild(s.townSystem);
    s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
    s.roadMesh.rebuild(s.terrainGrid, s.roadGrid, s.bridgeGrid);
  }

  const investments = s.townTreasury.tickMonthly(
    s.currentYear,
    tickSeed + 71,
    s.townSystem,
    s.industrySystem,
    s.depositSystem,
    s.terrainGrid,
    s.treeSystem,
    s.isBlockedForWorldGrowth
  );

  if (
    s.selectedDeposit &&
    (s.selectedDeposit.claimedByIndustryId !== null || s.selectedDeposit.exhausted)
  ) {
    s.selectedDeposit = null;
  }

  if (depositsRevealed || lifecycle.visualsChanged || investments.length > 0) {
    s.refreshNamesAndCatchments();
    s.industryMesh.rebuild(s.industrySystem);
    s.depositMesh.rebuild(s.terrainGrid, s.depositSystem);
    s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
    s.refreshPowerPreviewState();

    for (const inv of investments) {
      const def = getIndustryDef(inv.industry.defId);
      const typeLabel = def ? t(def.nameKey) : inv.industry.name;
      s.showInfoToast(
        `🏗️ ${t('towns.toastInvestedIndustry', {
          town: inv.townName,
          industry: typeLabel
        })}`
      );
    }
  }

  s.stationCargo.tickMonthly(
    s.stationGrid,
    s.industrySystem,
    s.townSystem,
    s.roadStopGrid
  );

  if (
    s.treeSystem.tickMonthlyGrowth(
      s.terrainGrid,
      tickSeed,
      s.isBlockedForWorldGrowth
    )
  ) {
    s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);
  }
}
