// Role: built-in machine presets. Each preset is one *.kaiju-machine.json file
// in this folder, in the same format as an exported machine, so contributing
// a machine means adding one file. Presets carry no work offsets. This module
// is data only: validation and saving belong to MetaMachineMode.
const fs = require("fs");
const path = require("path");

const MACHINE_FILE_FORMAT = "kaiju-machine/1";
const MACHINE_FILE_EXTENSION = ".kaiju-machine.json";
const CONFIDENCE_LEVELS = Object.freeze(["Verified", "Read", "Seen", "Identified", "Inferred", "Unverified"]);

let presets;

function getMachinePresets() {
	if (!presets) {
		presets = fs.readdirSync(__dirname)
			.filter(name => name.endsWith(MACHINE_FILE_EXTENSION))
			.sort()
			.map(name => {
				const data = JSON.parse(fs.readFileSync(path.join(__dirname, name), "utf8"));
				if (data.format !== MACHINE_FILE_FORMAT || !data.preset || !data.machine) {
					throw new Error(`Machine preset ${name} isn't a ${MACHINE_FILE_FORMAT} preset.`);
				}
				// The file name is bookkeeping, not part of the machine data.
				return Object.freeze(Object.defineProperty({ ...data }, "file", { value: name, enumerable: false }));
			});
	}
	return presets;
}

function getMachinePreset(id) {
	return getMachinePresets().find(preset => preset.preset.id === id);
}

module.exports = { MACHINE_FILE_FORMAT, MACHINE_FILE_EXTENSION, CONFIDENCE_LEVELS, getMachinePresets, getMachinePreset };
