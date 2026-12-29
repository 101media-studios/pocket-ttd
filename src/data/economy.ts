export const ECONOMY = {
  startingCash: 18400,

  rail: {
    trackTile: 60,
    bridges: {
      wood: 180,
      steel: 320,
      concrete: 480
    },
    stationTile: 150,
    depot: 350
  },

  terrain: {
    terraformCorner: 80,
    clearTree: 25
  },

  demolish: {
    railTile: 25,
    bridgeTile: 40,
    station: 120,
    depot: 90
  }
} as const;
