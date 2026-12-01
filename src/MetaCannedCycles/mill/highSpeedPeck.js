const { simulatedCycle } = require('./common');
// G73: pecks of Q with a small chip-break retract.
module.exports = simulatedCycle({
  "id": "cycle.mill.fanuc.highSpeedPeck",
  "label": "High-speed peck drilling - FANUC",
  "commonCode": 73
}, { peck: 'chip', exit: 'rapid' });
