// Role: small live pictures for the KAIJU Settings page. These run in the
// webview (injected with Function.prototype.toString) and redraw from the
// current setting values, so changing a value changes the picture at once.
// Colours follow the VS Code theme; KAIJU's toolpath colours match Vision.

// defaults: package.json setting defaults by full key, used while a value is
// blank or invalid; a picture's own fallback applies only without one.
function settingsPictures(defaults = {}, palette = {}) {
	const value = (values, key, fallback) => {
		const raw = values["kaijuNC." + key];
		const number = raw === "" || raw === null || raw === undefined ? NaN : Number(raw);
		if (Number.isFinite(number)) return number;
		const configured = Number(defaults["kaijuNC." + key]);
		return Number.isFinite(configured) ? configured : fallback;
	};
	const svg = (width, height, body, label) => "<svg viewBox=\"0 0 " + width + " " + height + "\" width=\"" + width + "\" height=\"" + height
		+ "\" role=\"img\" aria-label=\"" + label + "\" xmlns=\"http://www.w3.org/2000/svg\" font-family=\"var(--vscode-editor-font-family, monospace)\">" + body + "</svg>";

	function pathStyle(values) {
		const line = Math.max(0.2, value(values, "vision.lineThickness", 1)) * 2;
		const arrow = Math.max(0.2, value(values, "vision.arrowSize", 1));
		const end = Math.max(1, value(values, "vision.endpointSize", 4));
		const start = Math.max(1, value(values, "vision.startPointSize", 4));
		const font = Math.max(6, value(values, "vision.labelFontSize", 11));
		const head = 7 * arrow;
		return svg(280, 120,
			"<line x1=\"28\" y1=\"92\" x2=\"120\" y2=\"30\" stroke=\"" + palette.RAPID_COLOR + "\" stroke-width=\"" + line + "\" stroke-dasharray=\"6 5\"/>"
			+ "<path d=\"M120 30 L250 30\" stroke=\"" + palette.CUT_COLOR + "\" stroke-width=\"" + line + "\" fill=\"none\"/>"
			+ "<path d=\"M" + (190 - head) + " " + (30 - head * 0.6) + " L190 30 L" + (190 - head) + " " + (30 + head * 0.6) + "\" fill=\"none\" stroke=\"" + palette.CUT_COLOR + "\" stroke-width=\"" + line + "\"/>"
			+ "<circle cx=\"28\" cy=\"92\" r=\"" + start + "\" fill=\"#6A9955\"/>"
			+ "<circle cx=\"120\" cy=\"30\" r=\"" + end + "\" fill=\"currentColor\"/>"
			+ "<circle cx=\"250\" cy=\"30\" r=\"" + end + "\" fill=\"currentColor\"/>"
			+ "<text x=\"250\" y=\"" + (30 + end + font + 2) + "\" font-size=\"" + font + "\" fill=\"currentColor\" text-anchor=\"middle\">L12</text>"
			+ "<text x=\"34\" y=\"112\" font-size=\"10\" fill=\"currentColor\" opacity=\".7\">rapid</text>"
			+ "<text x=\"150\" y=\"20\" font-size=\"10\" fill=\"currentColor\" opacity=\".7\">cut</text>",
			"Toolpath preview: a dashed rapid and a cut, with end points, a start point and a label");
	}

	// "zRightXUp" -> horizontal axis Z pointing right, vertical axis X pointing up.
	function orientation(values, key) {
		const text = String(values[key] || "");
		const match = /^([xyz])(Right|Left)([XYZ])(Up|Down)$/.exec(text);
		if (!match) return "";
		const horizontal = match[1].toUpperCase(), right = match[2] === "Right", vertical = match[3], up = match[4] === "Up";
		const cx = 70, cy = 70, size = 48;
		const hx = right ? cx + size : cx - size, vy = up ? cy - size : cy + size;
		const arrowHead = (x, y, dx, dy) => "<path d=\"M" + x + " " + y + " L" + (x - dx * 8 - dy * 5) + " " + (y - dy * 8 + dx * 5) + " L" + (x - dx * 8 + dy * 5) + " " + (y - dy * 8 - dx * 5) + " Z\" fill=\"currentColor\"/>";
		return svg(150, 140,
			"<line x1=\"" + cx + "\" y1=\"" + cy + "\" x2=\"" + hx + "\" y2=\"" + cy + "\" stroke=\"currentColor\" stroke-width=\"2\"/>" + arrowHead(hx, cy, right ? 1 : -1, 0)
			+ "<line x1=\"" + cx + "\" y1=\"" + cy + "\" x2=\"" + cx + "\" y2=\"" + vy + "\" stroke=\"currentColor\" stroke-width=\"2\"/>" + arrowHead(cx, vy, 0, up ? -1 : 1)
			+ "<text x=\"" + (hx + (right ? 4 : -14)) + "\" y=\"" + (cy + 4) + "\" font-size=\"14\" font-weight=\"700\" fill=\"currentColor\">" + horizontal + "</text>"
			+ "<text x=\"" + (cx + 6) + "\" y=\"" + (vy + (up ? 4 : 12)) + "\" font-size=\"14\" font-weight=\"700\" fill=\"currentColor\">" + vertical + "</text>"
			+ "<circle cx=\"" + cx + "\" cy=\"" + cy + "\" r=\"3\" fill=\"#6A9955\"/>",
			horizontal + " points " + (right ? "right" : "left") + ", " + vertical + " points " + (up ? "up" : "down"));
	}

	function statusBar(values) {
		const verbose = values["kaijuNC.sense.statusBarVerbose"] !== false;
		const colours = values["kaijuNC.sense.statusBarSyntaxColors"] !== false;
		const machineColour = values["kaijuNC.display.statusBarModeColors"] !== false;
		const left = (verbose ? ["G00 (Rapid)", "G90 (Absolute)", "G54"] : ["G00", "G90", "G54"]);
		const codeColours = [palette.RAPID_COLOR, "#c586c0", "#4ec9b0"];
		let x = 8;
		let body = "<rect width=\"420\" height=\"26\" fill=\"var(--vscode-statusBar-background, #007acc)\"/>";
		left.forEach((text, index) => {
			body += "<text x=\"" + x + "\" y=\"17\" font-size=\"11\" fill=\"" + (colours ? codeColours[index] : "var(--vscode-statusBar-foreground, #fff)") + "\">" + text + "</text>";
			x += text.length * 6.6 + 12;
		});
		body += "<text x=\"412\" y=\"17\" font-size=\"11\" text-anchor=\"end\" fill=\"" + (machineColour ? "#CE9178" : "var(--vscode-statusBar-foreground, #fff)") + "\">⚙ Lathe 3 · Lathe Ø</text>";
		return svg(420, 26, body, "Bottom bar preview: modal codes on the left, the current machine on the right");
	}

	function warpaint(values) {
		const intensity = Math.max(0, Math.min(1, value(values, "warpaint.backgroundIntensity", 0.05)));
		const enabled = values["kaijuNC.warpaint.enabled"] !== false;
		const rows = [["T01 M06", "#ff5f5f"], ["G01 X40. F480.", "#ff5f5f"], ["T02 M06", "#4fc3ff"], ["G03 X-6. I-6. J0.", "#4fc3ff"]];
		let body = "";
		rows.forEach(([text, colour], index) => {
			const y = index * 20;
			if (enabled) body += "<rect x=\"0\" y=\"" + y + "\" width=\"260\" height=\"20\" fill=\"" + colour + "\" fill-opacity=\"" + intensity + "\"/>"
				+ "<rect x=\"0\" y=\"" + y + "\" width=\"3\" height=\"20\" fill=\"" + colour + "\"/>";
			body += "<text x=\"10\" y=\"" + (y + 14) + "\" font-size=\"11\" fill=\"currentColor\">" + text + "</text>";
		});
		return svg(260, 80, body, "Warpaint preview: each tool's lines tinted in its colour");
	}

	function arcTolerance(values) {
		const tolerance = value(values, "alerts.illegalArcs.tolerance");
		return svg(300, 130,
			"<line x1=\"40\" y1=\"100\" x2=\"260\" y2=\"100\" stroke=\"currentColor\" stroke-dasharray=\"4 4\" opacity=\".6\"/>"
			+ "<path d=\"M40 100 A110 110 0 0 1 260 100\" fill=\"none\" stroke=\"" + palette.CUT_COLOR + "\" stroke-width=\"2.5\"/>"
			+ "<line x1=\"150\" y1=\"100\" x2=\"150\" y2=\"-10\" stroke=\"currentColor\" opacity=\".35\"/>"
			+ "<circle cx=\"40\" cy=\"100\" r=\"4\" fill=\"currentColor\"/><circle cx=\"260\" cy=\"100\" r=\"4\" fill=\"currentColor\"/>"
			+ "<text x=\"150\" y=\"118\" font-size=\"11\" text-anchor=\"middle\" fill=\"currentColor\">chord</text>"
			+ "<text x=\"205\" y=\"40\" font-size=\"11\" fill=\"currentColor\">R</text>"
			+ "<text x=\"150\" y=\"128\" font-size=\"10\" text-anchor=\"middle\" fill=\"currentColor\" opacity=\".75\">half the chord may exceed R by up to " + tolerance + "</text>",
			"An arc over a chord: the radius must reach at least half the chord, within the tolerance");
	}

	return { pathStyle, orientation, statusBar, warpaint, arcTolerance };
}

module.exports = { settingsPictures };
