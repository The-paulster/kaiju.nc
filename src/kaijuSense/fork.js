// Role: watch KAIJU Sense GOTO fork ambiguity and emit non-blocking alerts when
// a formerly forked target resolves to a single N label. Reading labels and
// GOTOs, N-label hovers and navigation belong to nLabels.js.
const vscode = require("vscode");
const { getCommentRanges } = require("../MetaTextRanges");
const { getLabelIndex } = require("./nLabels");

// Long enough that a label being typed isn't taken for the one it passes
// through: N100 is N10 for a moment.
const CHECK_DELAY_MS = 1000;

function registerKaijuSenseFork(context) {
	const snapshots = new Map();
	const pendingChecks = new Map();
	const cancelCheck = document => {
		clearTimeout(pendingChecks.get(getDocumentKey(document)));
		pendingChecks.delete(getDocumentKey(document));
	};
	const capture = document => {
		// A pending check still needs the snapshot from before the edits.
		if (!pendingChecks.has(getDocumentKey(document))) captureSnapshot(document, snapshots);
	};
	const output = vscode.window.createOutputChannel("KAIJU Alert");
	context.subscriptions.push(output);

	if (vscode.window.activeTextEditor) {
		capture(vscode.window.activeTextEditor.document);
	}

	context.subscriptions.push(
		vscode.window.onDidChangeActiveTextEditor(editor => {
			if (editor) {
				capture(editor.document);
			}
		}),
		vscode.workspace.onDidOpenTextDocument(capture),
		vscode.workspace.onDidChangeTextDocument(event => {
			if (event.document.languageId !== "gcode") return;
			cancelCheck(event.document);
			pendingChecks.set(getDocumentKey(event.document), setTimeout(() => {
				cancelCheck(event.document);
				checkForResolvedForks(event.document, snapshots, output);
			}, CHECK_DELAY_MS));
		}),
		vscode.workspace.onDidCloseTextDocument(document => {
			cancelCheck(document);
			snapshots.delete(getDocumentKey(document));
		}),
		{ dispose: () => pendingChecks.forEach(timer => clearTimeout(timer)) }
	);
}

function captureSnapshot(document, snapshots) {
	if (document.languageId !== "gcode") {
		return;
	}

	snapshots.set(getDocumentKey(document), getGotoForkSnapshot(document));
}

function checkForResolvedForks(document, snapshots, output) {
	if (document.languageId !== "gcode") {
		return;
	}

	const documentKey = getDocumentKey(document);
	const previous = snapshots.get(documentKey);
	const current = getGotoForkSnapshot(document);

	snapshots.set(documentKey, current);

	if (!previous) {
		return;
	}

	for (const [key, currentLabel] of current.references) {
		const previousLabel = previous.references.get(key);

		if (!previousLabel || previousLabel.targetCount <= 1 || currentLabel.targetCount !== 1) {
			continue;
		}

		const deletedTarget = findDeletedTarget(previousLabel.targets, currentLabel.targets[0]);
		const detail = formatForkEliminatedDetail(currentLabel, deletedTarget);
		output.appendLine("Kaiju Alert");
		output.appendLine(detail);
		output.appendLine("");

		const showDetails = vscode.l10n.t("Show Details");
		vscode.window.showWarningMessage(vscode.l10n.t("Kaiju Alert: Fork eliminated"), showDetails).then(selection => {
			if (selection === showDetails) {
				output.show(true);
			}
		});
	}
}

// The labels GOTOs go to, by O number and label, so lines added or removed above
// them don't matter.
function getGotoForkSnapshot(document) {
	const references = new Map();

	for (const program of getLabelIndex(document).programs) {
		for (const [label, origins] of program.references) {
			const targets = (program.labels.get(label) || []).map(({ lineNumber }) => ({
				lineNumber,
				text: document.lineAt(lineNumber).text
			}));

			references.set(`${program.number}:${label}`, {
				label,
				origins,
				targetCount: targets.length,
				targets
			});
		}
	}

	return { references };
}

// Edits can move the target that stayed: it is the nearest one with its text.
function findDeletedTarget(previousTargets, target) {
	const sameText = previousTargets.filter(item => item.text === target.text);
	const distance = item => Math.abs(item.lineNumber - target.lineNumber);
	const kept = (sameText.length ? sameText : previousTargets)
		.reduce((nearest, item) => distance(item) < distance(nearest) ? item : nearest);
	return previousTargets.find(item => item !== kept);
}

function formatForkEliminatedDetail({ origins, targets }, deletedTarget) {
	return [
		vscode.l10n.t("Fork eliminated"),
		vscode.l10n.t("Origin:"),
		...origins.map(formatOriginLine),
		vscode.l10n.t("Deleted Target:"),
		formatTargetLine(deletedTarget),
		vscode.l10n.t("Target:"),
		formatTargetLine(targets[0])
	].join("\n");
}

function formatOriginLine(reference) {
	return reference.originLabelText
		? vscode.l10n.t("Line {0} label {1} {2} {3}{4}", reference.lineNumber + 1, reference.originLabelText, reference.kind, reference.targetText, formatComment(reference.text))
		: vscode.l10n.t("Line {0} {1} {2}{3}", reference.lineNumber + 1, reference.kind, reference.targetText, formatComment(reference.text));
}

function formatTargetLine(target) {
	if (!target) {
		return vscode.l10n.t("Line unknown");
	}

	return vscode.l10n.t("Line {0}{1}", target.lineNumber + 1, formatComment(target.text));
}

function formatComment(line) {
	const comment = extractCommentText(line);
	return comment ? ` (${comment})` : "";
}

function extractCommentText(line) {
	return getCommentRanges(line)
		.map(range => cleanCommentText(line.slice(range.start, range.end + 1)))
		.filter(Boolean)
		.join(" ");
}

function cleanCommentText(text) {
	const trimmed = text.trim();

	if (trimmed.startsWith("(") && trimmed.endsWith(")")) {
		return trimmed.slice(1, -1).trim();
	}

	return trimmed;
}

function getDocumentKey(document) {
	return document.uri.toString();
}

module.exports = {
	registerKaijuSenseFork,
	getGotoForkSnapshot
};
