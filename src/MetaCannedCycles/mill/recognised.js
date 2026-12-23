// Recognised entries: bindable, but without a behaviour script yet. Reports mark them
// as not simulated and never read their words as a move.
// `modal` as in lathe/catalog.js. `leaves` are the axes whose position KAIJU doesn't know
// after a block that runs once. Only a machine or preset binds these codes.
module.exports = [
	['cycle.mill.haas.circularPocketCw', 12, 'Circular pocket milling, CW - Haas', { leaves: ['z'] }],
	['cycle.mill.haas.circularPocketCcw', 13, 'Circular pocket milling, CCW - Haas', { leaves: ['z'] }],
	['cycle.mill.haas.engraving', 47, 'Text engraving - Haas', { leaves: ['x', 'y', 'z'] }],
	['cycle.mill.haas.boltCircle', 70, 'Bolt hole circle - Haas', { leaves: ['x', 'y'] }],
	['cycle.mill.haas.boltArc', 71, 'Bolt hole arc - Haas', { leaves: ['x', 'y'] }],
	['cycle.mill.haas.boltLine', 72, 'Bolt holes along an angle - Haas', { leaves: ['x', 'y'] }],
	['cycle.mill.haas.pocket', 150, 'Pocket milling - Haas', { leaves: ['x', 'y', 'z'] }],
	['cycle.mill.hurco.rigidTapping', 84.2, 'Rigid tapping - Hurco ISNC', { modal: 'face' }],
	['cycle.mill.hurco.leftRigidTapping', 84.3, 'Left-hand rigid tapping - Hurco ISNC', { modal: 'face' }]
].map(([id, commonCode, label, behavior]) => ({ id, label, mode: 'mill', commonCode, support: 'Recognised', recognised: true, shared: false, ...behavior }));
