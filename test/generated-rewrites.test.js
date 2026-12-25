// Generated mill programs written another way: the path has to stay the same, and Alert has
// to find nothing wrong with them. See generated-programs.test.js.
const test = require("node:test");
const { makeDocument } = require("./helpers");
const { checkPrograms, makeSeeds, writeWithMacros, writeAnotherWay, writeAsFlow, readAlert, readPath } = require("./generated-checks");
const motion = require("../src/MetaMotionEngine");
const { buildExecutionTrace } = require("../src/MetaExecutionTrace");
const { formatDocumentText, getFormattingOptions } = require("../src/kaijuReconstructor/formatter");

const read = (text, options) => readPath(text, options, motion, makeDocument);

test("macro variables, expressions, comments and another order of words draw the same path", () => {
	checkPrograms(makeSeeds(0.25, 200000), program => [writeWithMacros, writeAnotherWay].flatMap(rewrite => {
		const { text, lineOf } = rewrite(program);
		return read(program.text, program.options).differences(read(text, program.options), lineOf).map(problem => `${rewrite.name}: ${problem}`);
	}));
});

test("loops, subprograms and jumps draw what the program written out in full does", () => {
	checkPrograms(makeSeeds(0.25, 300000), program => {
		const { text, written, lineOf } = writeAsFlow(program);
		const executionTrace = buildExecutionTrace(makeDocument(text), { includeExecutionEntries: true });
		return read(written, program.options).differences(read(text, { ...program.options, executionTrace }), lineOf);
	});
});

test("Alert finds nothing wrong with a correct program, in one line or in a loop", () => {
	// What KAIJU can't be sure of, and says so.
	const isNote = /adds its R to the rotation|isn't worked out|equally near/;
	const alert = (text, options) => readAlert(text, options, motion, makeDocument, buildExecutionTrace);
	checkPrograms(makeSeeds(0.25, 400000), program => {
		const { arcs, others, transforms } = alert(program.text, program.options);
		const { text, written } = writeAsFlow(program), [full, flow] = [written, text].map(source => alert(source, program.options));
		return [
			...arcs, ...others, ...transforms.filter(({ message }) => !isNote.test(message)).map(({ line, message }) => `line ${line}: ${message}`),
			// A loop's second pass can bend an arc out of shape, and then both ways of writing it have to say so.
			...(Boolean(full.arcs.length) === Boolean(flow.arcs.length) ? [] : [`${full.arcs.length} arcs are wrong written out, and ${flow.arcs.length} in loops: ${[...full.arcs, ...flow.arcs][0]}`])
		];
	});
});

test("Format Document keeps the path", () => {
	checkPrograms(makeSeeds(0.25, 500000), program => {
		const formatted = formatDocumentText(program.text, getFormattingOptions(makeDocument(program.text), {}));
		return read(program.text, program.options).differences(read(formatted, program.options));
	});
});
