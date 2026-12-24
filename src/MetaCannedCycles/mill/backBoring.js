const { simulatedCycle } = require("./common");
// G87: rapid past the part to R, feed up to Z, dwell P, rapid out to the initial level.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.backBoring",
  "label": "Back boring - FANUC",
  "commonCode": 87
}, { isBackBoring: true });
