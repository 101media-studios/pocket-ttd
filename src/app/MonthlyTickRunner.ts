import { getIndustryDef } from '../data/industries';
import { t } from '../i18n';
import type { GameSession } from './GameSession';

export function runMonthlySessionTick(s: GameSession): void {
  const townMonthlyUpkeep = Math.round(
    s.townSystem.getTotalAnnualStructureUpkeep() / 12
  );
  const trainMonthlyUpkeep = s.trainSystem.consumeMonthlyRunningCosts();
  const roadMonthlyUpkeep = s.roadVehicleSystem.consumeMonthlyRunningCosts();
  s.finance.recordRunningCosts(
    townMonthlyUpkeep + trainMonthlyUpkeep + roadMonthlyUpkeep
  );
  s.finance.tickMonthlyInterest();

  s.elapsedMonths++;
  s.currentMonth++;
  if (s.currentMonth >= 12) {
    s.currentMonth = 0;
    s.currentYear++;
    s.finance.onNewYear(s.currentYear);
    s.trainSystem.onNewYear();
    s.roadVehicleSystem.onNewYear();
  }

  const lifecycle = s.industrySystem.tickMonthly(s.elapsedMonths);
  for (const removedId of lifecycle.removedIndustryIds) {
    s.depositSystem.markIndustryClosed(removedId);
    if (s.selectedIndustry?.id === removedId) {
      s.selectedIndustry = null;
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

  if (lifecycle.visualsChanged || investments.length > 0) {
    s.refreshNamesAndCatchments();
    s.industryMesh.rebuild(s.industrySystem);
    s.depositMesh.rebuild(s.terrainGrid, s.depositSystem);
    s.treeMesh.rebuild(s.terrainGrid, s.treeSystem);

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
