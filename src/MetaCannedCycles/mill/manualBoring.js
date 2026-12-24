const { simulatedCycle } = require("./common");
// G88: feed in, dwell P, spindle stop. The operator moves the tool out, for as long as that
// takes; cycle start then returns it to R or the initial level.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.manualBoring",
  "label": "Boring, manual return - FANUC",
  "commonCode": 88
}, { dwell: true, exit: 'rapid' });
