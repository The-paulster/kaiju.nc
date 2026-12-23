const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const source = fs.readFileSync(path.join(__dirname, "../src/kaijuChronoblade/webview.js"), "utf8");
const context = vm.createContext({});
function loadHelper(name) {
	const marker = `\t\tfunction ${name}(`;
	const start = source.indexOf(marker);
	const end = source.indexOf("\n\t\t}", start) + "\n\t\t}".length;
	assert.ok(start >= 0 && end > start, name);
	vm.runInContext(source.slice(start, end), context);
}
loadHelper("groupRepeatedLabelSections");
const group = context.groupRepeatedLabelSections;

function sections(labels) {
	let total = 0;
	return labels.map(([line, name, seconds], sectionId) => {
		total += seconds;
		return {
			label: {
				sectionId,
				accumulatedLabelTimeSeconds: total,
				row: { type: "label", sourceLineNumber: line, instruction: name, labelTotalTimeSeconds: seconds }
			},
			rows: []
		};
	});
}

test("Chronoblade groups consecutive occurrences and sums their actual times", () => {
	const result = group(sections([[103, "N103", 1], [103, "N103", 2], [103, "N103", 4]]));
	assert.equal(result.length, 1);
	assert.equal(result[0].patternLength, 1);
	assert.equal(result[0].repeatCount, 3);
	assert.equal(result[0].timeSeconds, 7);
	assert.equal(result[0].accumulatedLabelTimeSeconds, 7);
	assert.equal(result[0].sections.length, 3);
});

test("Chronoblade groups repeated label sequences and leaves unrelated sections alone", () => {
	const cycle = [[102, "N102", 1], [103, "N103", 2], [104, "N104", 3]];
	const result = group(sections([...cycle, ...cycle, [105, "N105", 5]]));
	assert.equal(result.length, 2);
	assert.equal(result[0].patternLength, 3);
	assert.equal(result[0].repeatCount, 2);
	assert.equal(result[0].timeSeconds, 12);
	assert.equal(result[0].accumulatedLabelTimeSeconds, 12);
	assert.equal(result[1].label.row.instruction, "N105");
});

test("Chronoblade keeps distinct source labels and nonconsecutive visits separate", () => {
	const result = group(sections([[10, "N103", 1], [20, "N103", 2], [30, "N104", 3], [10, "N103", 4]]));
	assert.equal(result.length, 4);
	assert.ok(result.every(item => item.kind !== "group"));
});

test("Chronoblade group expansion retains each label occurrence and motion row", () => {
	loadHelper("rebuildVisibleRows");
	const sourceSections = sections([[102, "N102", 1], [103, "N103", 2], [102, "N102", 3], [103, "N103", 4]]);
	context.chronobladeData = { rows: sourceSections.flatMap((section, index) => [
		section.label.row,
		{ type: "motion", instruction: "G1", timeSeconds: index + 1 }
	]) };
	context.groupLabelsInput = { checked: true };
	context.hideZeroTimeLabelsInput = { checked: false };
	context.collapsedSections = new Set();
	context.expandedGroups = new Set();
	context.tableWrap = null;
	context.renderVirtualRows = () => {};
	context.rebuildVisibleRows();
	assert.equal(context.visibleRows.length, 1);
	assert.equal(context.visibleRows[0].patternLength, 2);
	assert.equal(context.visibleRows[0].repeatCount, 2);
	context.expandedGroups.add(context.visibleRows[0].id);
	context.rebuildVisibleRows();
	assert.equal(context.visibleRows.filter(row => row.kind === "label").length, 4);
	assert.equal(context.visibleRows.filter(row => row.kind === "row").length, 4);
	assert.equal(context.visibleRows.at(-1).accumulatedTimeSeconds, 10);
});

test("Chronoblade label totals include the time before the first label, and keep their names when labels are added", () => {
	const label = (line, instruction, labelTotalTimeSeconds) => ({ type: "label", sourceLineNumber: line, instruction, labelTotalTimeSeconds });
	const rebuild = rows => {
		context.chronobladeData = { rows };
		context.rebuildVisibleRows();
		return [...context.visibleRows].filter(row => row.kind === "label").map(row => [row.sectionId, row.accumulatedLabelTimeSeconds]);
	};
	context.groupLabelsInput = { checked: false };
	const program = [{ type: "motion", timeSeconds: 7 }, { type: "motion", timeSeconds: null }, label(3, "N10", 60), { type: "motion", timeSeconds: 60 }, label(5, "N20", 1), label(3, "N10", 2)];
	const before = rebuild(program);
	assert.deepEqual(before.map(([, total]) => total), [67, 68, 70]);
	const after = rebuild([program[0], label(2, "N5", 1), ...program.slice(2)]);
	assert.deepEqual(after.slice(1).map(([id]) => id), before.map(([id]) => id));
	assert.equal(new Set(after.map(([id]) => id)).size, 4);
});

test("Chronoblade never shows 60 seconds", () => {
	const page = vm.createContext({});
	for (const [name, indent] of [["formatVirtualTime", "\t\t"], ["formatChronobladeMetricTime", ""]]) {
		const start = source.indexOf(`\n${indent}function ${name}(`);
		vm.runInContext(source.slice(start, source.indexOf(`\n${indent}}`, start) + indent.length + 2), page);
	}
	const cases = [[0, "0.00 s"], [59.994, "59.99 s"], [59.998, "1 min 0.0 s"], [60, "1 min 0.0 s"], [119.94, "1 min 59.9 s"], [119.97, "2 min 0.0 s"], [125.4, "2 min 5.4 s"], [3599.99, "60 min 0.0 s"]];
	for (const [seconds, text] of cases) {
		assert.equal(page.formatVirtualTime(seconds), text);
		assert.equal(page.formatChronobladeMetricTime(seconds), text.replace("min", "m"));
	}
});

test("Chronoblade group row shows label names while keeping the count separate", () => {
	loadHelper("renderVirtualGroupRow");
	loadHelper("renderVirtualSectionTime");
	context.expandedGroups = new Set();
	context.escapeHtml = text => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;");
	context.escapeAttribute = context.escapeHtml;
	context.formatVirtualSignificant = text => text;
	context.formatVirtualTime = seconds => `${seconds} s`;
	context.formatVirtualAccumulatedTime = seconds => `${seconds} s`;
	const sourceSections = sections([[123, "N123", 1], [123, "N123", 2]]);
	for (const section of sourceSections) section.label.row.comment = "(CIRCLE MILLING LOOP)";
	const html = context.renderVirtualGroupRow(group(sourceSections)[0]);
	assert.match(html, /class="group-label-names">N123 \(CIRCLE MILLING LOOP\)<\/code>/);
	assert.match(html, /class="group-repeat-count">×2<\/code>/);
	assert.match(html, /title="Expand repeated labels: N123 \(CIRCLE MILLING LOOP\)"/);
});
