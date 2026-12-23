// The picture on the Codex page about making your own cycle: its example, with the variables its macro uses.
const H = require('./holes');
module.exports = () => H({
	title: 'Peck drilling, two sizes', desc: 'The first peck is I deep and every other peck is Q deep.', code: 'G99 G83 X0. Y0. Z-24. R3. I12.|I Q7.5|J F120.', x2: 880, right: [[3, 'G99 ends', 'here']],
	levels: [[14, 'start', 'dim', 'height'], [3, 'R #18', 'R'], [0, 'Z0', 'dim', 'part top'], [-24, 'Z #26', 'Z']], stages: [
		{ m: 'r-1:14>3#1 f-1:3>-9#2 r1:-9>3#3', cut: [33, -9], tool: ['drill', -9], d: 'I_#4:3>-9!I', cap: 'first peck' },
		{ m: 'r-1:3>-7#4 f-1:-7>-16.5#5 r1:-16.5>3', cut: [33, -16.5], was: [[33, -9]], tool: ['drill', -16.5], gap: [[-7, -9, '#29']], d: 'Q_#17:-9>-16.5!J', cap: 'every other peck' },
		{ m: 'r-1:3>-14.5 f-1:-14.5>-24 r1:-24>3#6', cut: [33, -24], was: [[33, -16.5]], tool: ['drill', -24], d: 'Q_#17:-16.5>-24!J', cap: 'last peck' }]
});
