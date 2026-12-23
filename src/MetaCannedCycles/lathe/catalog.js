// Recognised entries: bindable, but without a behaviour script yet. Their
// blocks never move the tool; reports mark the cycle as not simulated.
// `modal` entries stay on, so a later block with only a position runs them again.
// "face" cycles drill along Z and "side" ones along X, and both leave the tool over
// the hole; "turning" cycles end where they started. `shared: false` keeps a code
// that means something else on other lathes out of the built-in tables: a machine
// or preset binds it.
module.exports = [
  {
    "id": "cycle.lathe.fanuc.finishing",
    "label": "Finishing - FANUC",
    "mode": "lathe",
    "commonCode": 70,
    "support": "Recognised",
    "recognised": true
  },
  {
    "id": "cycle.lathe.fanuc.roughingTwoBlock",
    "label": "OD/ID roughing, two-block - FANUC",
    "mode": "lathe",
    "commonCode": 71,
    "support": "Recognised",
    "recognised": true
  },
  {
    "id": "cycle.lathe.fanuc.facingTwoBlock",
    "label": "Facing roughing, two-block - FANUC",
    "mode": "lathe",
    "commonCode": 72,
    "support": "Recognised",
    "recognised": true
  },
  {
    "id": "cycle.lathe.fanuc.patternTwoBlock",
    "label": "Pattern roughing, two-block - FANUC",
    "mode": "lathe",
    "commonCode": 73,
    "support": "Recognised",
    "recognised": true
  },
  {
    "id": "cycle.lathe.fanuc.faceGroovingTwoBlock",
    "label": "Face peck drilling / grooving, two-block - FANUC",
    "mode": "lathe",
    "commonCode": 74,
    "support": "Recognised",
    "recognised": true
  },
  {
    "id": "cycle.lathe.fanuc.groovingTwoBlock",
    "label": "OD/ID peck grooving, two-block - FANUC",
    "mode": "lathe",
    "commonCode": 75,
    "support": "Recognised",
    "recognised": true
  },
  {
    "id": "cycle.lathe.fanuc.threadingTwoBlock",
    "label": "Threading, two-block - FANUC",
    "mode": "lathe",
    "commonCode": 76,
    "support": "Recognised",
    "recognised": true
  },
  {
    "id": "cycle.lathe.fanuc.faceDrilling",
    "label": "Face drilling - FANUC",
    "mode": "lathe",
    "commonCode": 83,
    "support": "Recognised",
    "recognised": true,
    "modal": "face"
  },
  {
    "id": "cycle.lathe.fanuc.faceTapping",
    "label": "Face tapping - FANUC",
    "mode": "lathe",
    "commonCode": 84,
    "support": "Recognised",
    "recognised": true,
    "modal": "face"
  },
  {
    "id": "cycle.lathe.fanuc.faceBoring",
    "label": "Face boring - FANUC",
    "mode": "lathe",
    "commonCode": 85,
    "support": "Recognised",
    "recognised": true,
    "modal": "face"
  },
  {
    "id": "cycle.lathe.fanuc.sideDrilling",
    "label": "Side drilling - FANUC",
    "mode": "lathe",
    "commonCode": 87,
    "support": "Recognised",
    "recognised": true,
    "modal": "side"
  },
  {
    "id": "cycle.lathe.fanuc.sideTapping",
    "label": "Side tapping - FANUC",
    "mode": "lathe",
    "commonCode": 88,
    "support": "Recognised",
    "recognised": true,
    "modal": "side"
  },
  {
    "id": "cycle.lathe.fanuc.sideBoring",
    "label": "Side boring - FANUC",
    "mode": "lathe",
    "commonCode": 89,
    "support": "Recognised",
    "recognised": true,
    "modal": "side"
  },
  {
    "id": "cycle.lathe.fanuc.turning",
    "label": "OD/ID turning, single pass - FANUC system A",
    "shortLabel": "Turning cycle",
    "mode": "lathe",
    "commonCode": 90,
    "support": "Recognised",
    "recognised": true,
    "modal": "turning",
    "shared": false
  },
  {
    "id": "cycle.lathe.fanuc.threading",
    "label": "Threading, single pass - FANUC system A",
    "shortLabel": "Threading cycle",
    "mode": "lathe",
    "commonCode": 92,
    "support": "Recognised",
    "recognised": true,
    "modal": "turning",
    "shared": false
  },
  {
    "id": "cycle.lathe.fanuc.facing",
    "label": "Facing, single pass - FANUC system A",
    "shortLabel": "Facing cycle",
    "mode": "lathe",
    "commonCode": 94,
    "support": "Recognised",
    "recognised": true,
    "modal": "turning",
    "shared": false
  },
  {
    "id": "cycle.lathe.haas.drilling",
    "label": "Drilling - Haas",
    "mode": "lathe",
    "commonCode": 81,
    "support": "Recognised",
    "recognised": true,
    "modal": "face",
    "shared": false
  },
  {
    "id": "cycle.lathe.haas.spotDrilling",
    "label": "Spot drilling - Haas",
    "mode": "lathe",
    "commonCode": 82,
    "support": "Recognised",
    "recognised": true,
    "modal": "face",
    "shared": false
  },
  {
    "id": "cycle.lathe.haas.stopBoring",
    "label": "Boring, spindle stop - Haas",
    "mode": "lathe",
    "commonCode": 86,
    "support": "Recognised",
    "recognised": true,
    "modal": "face",
    "shared": false
  },
  {
    "id": "cycle.lathe.haas.dwellBoring",
    "label": "Boring, dwell - Haas",
    "mode": "lathe",
    "commonCode": 89,
    "support": "Recognised",
    "recognised": true,
    "modal": "face",
    "shared": false
  }
];
