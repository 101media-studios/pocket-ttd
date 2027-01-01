import { getAvailableTownStructures } from '../data/towns';
import {
  formatSignalDirectionLabel,
  SIGNAL_MODES,
  type SignalMode,
  type SignalPlan
} from '../core/rail/SignalGrid';
import { t } from '../i18n';
import type { HudBadgeState } from './HudBadgeBuilder';
import type { HudRenderContext } from './HudView';

function formatSignalModeButtonLabel(mode: SignalMode, plan: SignalPlan | null): string {
  if (plan && plan.valid) {
    return formatSignalDirectionLabel(plan.edgeA, plan.edgeB, mode);
  }
  switch (mode) {
    case 'twoway':
      return t('signals.modeTwoWay');
    case 'ab':
      return t('signals.modeOneWayA');
    case 'ba':
      return t('signals.modeOneWayB');
  }
}

export function buildHudToolbarsHtml(c: HudRenderContext, badge: HudBadgeState): string {
  const showStopKindBtn = c.toolMode === 'road_stop';
  const showAxisBtn =
    c.toolMode === 'station' ||
    c.toolMode === 'depot' ||
    c.toolMode === 'road_depot' ||
    (c.toolMode === 'road_stop' && c.roadStopKind === 'freight_bay') ||
    c.toolMode === 'ship_depot' ||
    c.toolMode === 'dock' ||
    c.toolMode === 'signal';
  const showLenBtn = c.toolMode === 'station';

  const axisLabel =
    c.toolMode === 'depot' ||
    c.toolMode === 'road_depot' ||
    c.toolMode === 'road_stop' ||
    c.toolMode === 'ship_depot' ||
    c.toolMode === 'dock'
      ? c.depotDir
      : c.toolMode === 'signal'
        ? formatSignalModeButtonLabel(
            SIGNAL_MODES[c.signalModeIndex],
            c.pendingSignalPlan
          )
        : c.buildAxis.toUpperCase();

  const stopKindLabel =
    c.roadStopKind === 'bus_stop'
      ? `🚌 ${t('roads.busStopShort')}`
      : `📦 ${t('roads.cargoStopShort')}`;

  const townStructures = getAvailableTownStructures(c.currentYear);

  return `
    <div class="${badge.badgeClass}">${badge.badgeText}</div>
    ${
      badge.showConfirmBar || showAxisBtn || showStopKindBtn
        ? `<div class="hud-row">
            ${showStopKindBtn ? `<button id="btn-stop-kind" class="hud-btn">${stopKindLabel}</button>` : ''}
            ${showAxisBtn ? `<button id="btn-axis" class="hud-btn">⇄ ${axisLabel}</button>` : ''}
            ${showLenBtn ? `<button id="btn-len" class="hud-btn">📏 ${c.stationLength}</button>` : ''}
            ${
              badge.showConfirmBar
                ? `<button id="btn-build" class="hud-btn ${c.toolMode === 'demolish' ? 'cancel' : 'build'}" ${badge.canConfirm ? '' : 'disabled'}>${badge.confirmLabel}</button>
                   <button id="btn-cancel" class="hud-btn">✕</button>`
                : ''
            }
          </div>`
        : ''
    }
    ${
      c.railMenuOpen
        ? `<div class="hud-row">
            <button id="btn-rail" class="hud-btn ${c.toolMode === 'rail' ? 'active' : ''}">🛤 ${t('tools.track')}</button>
            <button id="btn-tunnel" class="hud-btn ${c.toolMode === 'tunnel' ? 'active' : ''}">🚇 ${t('tools.tunnel')}</button>
            <button id="btn-station" class="hud-btn ${c.toolMode === 'station' ? 'active' : ''}">🏛 ${t('tools.station')}</button>
            <button id="btn-depot" class="hud-btn ${c.toolMode === 'depot' ? 'active' : ''}">🏭 ${t('tools.depot')}</button>
            <button id="btn-signal" class="hud-btn ${c.toolMode === 'signal' ? 'active' : ''}">🚦 ${t('tools.signal')}</button>
          </div>`
        : ''
    }
    ${
      c.roadMenuOpen
        ? `<div class="hud-row">
            <button id="btn-road" class="hud-btn ${c.toolMode === 'road' ? 'active' : ''}">🛣 ${t('tools.road')}</button>
            <button id="btn-road-stop" class="hud-btn ${c.toolMode === 'road_stop' ? 'active' : ''}">🚏 ${t('tools.station')}</button>
            <button id="btn-road-depot" class="hud-btn ${c.toolMode === 'road_depot' ? 'active' : ''}">🏭 ${t('tools.depot')}</button>
            <button id="btn-road-tunnel" class="hud-btn ${c.toolMode === 'road_tunnel' ? 'active' : ''}">🚇 ${t('tools.tunnel')}</button>
            <button id="btn-crossing-light" class="hud-btn ${c.toolMode === 'crossing_light' ? 'active' : ''}">🚨 ${t('tools.crossingLight')}</button>
          </div>`
        : ''
    }
    ${
      c.waterMenuOpen
        ? `<div class="hud-row">
            <button id="btn-dock" class="hud-btn ${c.toolMode === 'dock' ? 'active' : ''}">⚓ ${t('water.dockTool')}</button>
            <button id="btn-ship-depot" class="hud-btn ${c.toolMode === 'ship_depot' ? 'active' : ''}">🏭 ${t('water.depotTool')}</button>
            <button id="btn-buoy" class="hud-btn ${c.toolMode === 'buoy' ? 'active' : ''}">🛟 ${t('water.buoyTool')}</button>
          </div>`
        : ''
    }
    ${
      c.powerMenuOpen
        ? `<div class="hud-row">
            <button id="btn-power-line" class="hud-btn ${c.toolMode === 'power_line' ? 'active' : ''}">⚡ ${t('power.lineTool')}</button>
            <button id="btn-substation" class="hud-btn ${c.toolMode === 'substation' ? 'active' : ''}">🔌 ${t('power.substationTool')}</button>
          </div>`
        : ''
    }
    ${
      c.townMenuOpen
        ? `<div class="hud-row">
            ${townStructures
              .map(
                (s) =>
                  `<button class="hud-btn ${c.toolMode === 'town_build' && c.activeTownStructId === s.id ? 'active' : ''}" data-town-tool="${s.id}">${s.icon} ${t(s.nameKey)}</button>`
              )
              .join('')}
          </div>`
        : ''
    }
    <div class="toolbar-scroll">
      <button id="btn-rail-menu" class="hud-btn ${c.railMenuOpen ? 'active' : ''}">🛤 ${t('tools.rail')}</button>
      <button id="btn-road-menu" class="hud-btn ${c.roadMenuOpen ? 'active' : ''}">🛣 ${t('tools.road')}</button>
      <button id="btn-water-menu" class="hud-btn ${c.waterMenuOpen ? 'active' : ''}">⚓ ${t('water.menu')}</button>
      <button id="btn-power-menu" class="hud-btn ${c.powerMenuOpen ? 'active' : ''}">⚡ ${t('power.menu')}</button>
      <button id="btn-town-menu" class="hud-btn ${c.townMenuOpen ? 'active' : ''}">🏙 ${t('tools.town')}</button>
      <button id="btn-demolish" class="hud-btn ${c.toolMode === 'demolish' ? 'active' : ''}">💣</button>
      <button id="btn-raise" class="hud-btn ${c.toolMode === 'raise' ? 'active' : ''}">▲</button>
      <button id="btn-lower" class="hud-btn ${c.toolMode === 'lower' ? 'active' : ''}">▼</button>
      <button id="btn-rotate" class="hud-btn">↻</button>
      <button id="btn-grid" class="hud-btn ${c.gridActive ? 'active' : ''}">#</button>
      <button id="btn-size" class="hud-btn">${c.currentSize}</button>
      <button id="btn-newmap" class="hud-btn">🗺</button>
    </div>
  `;
}
