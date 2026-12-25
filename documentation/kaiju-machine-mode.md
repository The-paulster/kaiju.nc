# KAIJU Machine Mode

**Sources:** `src/kaijuMachineMode/` and shared `src/MetaMachineMode.js`

## Responsibility

The Machine Mode feature owns the editor commands, user notifications, and
right-side machine/profile and Alias status indicators. `MetaMachineMode` owns
the shared per-document state, workspace persistence, Settings fallback,
conservative automatic machine inference, and change event consumed by other
features.

**One current machine.** Every program is analysed as the current machine
(`kaijuNC.machineProfiles.defaultProfile`, shown as "Current machine").
`MetaMachineMode.setCurrentMachine` sets it and clears per-program machine
choices (backed up once under `kaijuMachineMode.profilesByDocument.backup`).
`migrateToCurrentMachine` runs once on activation: if no machine was chosen but
programs had per-file machines, the most-used one becomes current. The
per-program selection API (`setMachineProfile`, `setMachineMode`,
`setGCodeDialect`) remains for compatibility and tests but no UI calls it; the
legacy Machine Mode and G-code profile commands are hidden from the Command
Palette and menus. Per-program work offsets are unchanged.

**Example machines.** A program in the packaged `examples/` folder with a
`kaiju-machine/1` file of the same name beside it
(`08-safety-alerts.nc` and `08-safety-alerts.kaiju-machine.json`) is analysed
as that machine. `getMachineModeForDocument` reads the file once
(`parseMachineFile`), uses it instead of the current machine and any
per-program choice, and returns `exampleMachine: true`. The match is by path,
so a copy saved anywhere else uses the current machine. The example machine is
never added to the user's machines. The bottom bar appends `· example` and
says so in the tooltip; the picker's prompt says the chosen machine is for the
user's other programs; the machine page opens on the user's current machine
with a notice. A machine file that can't be parsed is a profile error.

The bottom-bar machine item (`describeMachineStatus`) shows
`$(tools) <short name or name> · <Mill | Lathe Ø | Lathe R>`, or
`Generic · Auto (<type>)`. When a non-generic machine's type disagrees with a
confident `inferMachineModeForDocument` result it shows a warning background
and `· mill program?` / `· lathe program?`; an unusable profile shows an error
background. The tooltip is an identity card (control, G-code profile, preset,
source, default G54, toolsetter offset, program offset override) with command
links. Clicking opens **KAIJU: Select Machine** (`machinePicker.js`).

**Presets and sharing.** `src/MetaMachinePresets/*.kaiju-machine.json` are
data-only presets in the shared `kaiju-machine/1` format
(`{ format, machine, preset? }`; presets add
`preset.{id, version, confidence, sources}` and never contain work offsets).
`MetaMachineMode` owns `makeMachineFromPreset`, `makeMachineFile`,
`parseMachineFile` (plain-language rejection of invalid, newer-format or
oversized files; warnings for unknown fields and uninstalled G-code profiles)
and `saveMachineFromFile` (adds a machine with its own codes under a unique
ID, or replaces one in place by `replaceId`). Machines carry optional identity
fields: `shortName`, `control`, `source`, `checked`, `basedOn`, `revision`.
`machinePicker.js` adds Select, Add from preset, Import, Export, Copy and Paste,
and lists shop machines from `kaijuNC.machineProfiles.shopFolder`
(default `.kaiju/machines`). Updating a machine from a file keeps the offsets the file
leaves out (`missingOffsets`). `revision` rises only on export, above any file at the
target or in the shop folder that holds the same machine with other content; saving
never raises it, so a user's own changes don't hide the shop's next revision. The picker
says so when a shop file differs but isn't newer. Imports always preview and never switch machine.
Exports ask whether to include work offsets and the toolsetter offset, and never
add personal details. Export and Copy refuse a machine that can't be read, with the reason.

Codes belong to the machine: `gCodeDialectId` names a built-in set and the
optional `bindings` holds the differences from it. `codeNames` holds what Sense calls the
machine's codes, by operation, apart from the codes so that a name is never a changed code.

## Machine profiles

**KAIJU Machine Profile** opens from **KAIJU Machine** in the G-code editor context menu. Each reusable machine profile
contains its machine type, selected G-code profile, G0 rapid rate (program
units/minute), tool-change and extra-station seconds, and C-axis coordinate
and disengagement-reset behavior. Automatic machine type uses the existing
shared conservative detection.

The **Machine** tab contains machine type, G-code profile, C-axis behavior,
and **Requires semicolons**. That checkbox supplies Reconstructor's default
for adding semicolons after code and before comments; the format command can
still explicitly override it. The **Timing** tab contains rapid/tool timings
and an add/remove list of custom M-code durations in seconds.
Beside Requires semicolons, **Requires % delimiters** adds standalone `%` lines
at the start and end when Reconstructor or Format Document runs. It defaults
off for Generic Machine and existing custom profiles. New and Duplicate copy
the setting from their source profile; saving and program selection use the
shared `requiresPercentDelimiters` Boolean field.
The tool timing fields include brief explanations: tool change is the base
time, and extra-station seconds are added for each indexing step beyond an
adjacent move (a three-step move adds two extra-station charges).
Leading-zero spellings such as M05 and M5 identify the same event; duplicate entries are
rejected. Profiles created before these fields existed load with semicolons
off and an empty custom-timing list. The page does not show the source path.

**Subprogram numbers** (`subprogramNumbers`, `program` or `repeatsFirst`) and **M97**
(`m97LocalCall`, default off) say how calls are written; `MetaSubprograms` reads them.
The FANUC presets use `repeatsFirst` (B-64484EN/03, p. 274-275).
`getMotionOptions(document)` gives the current machine's options for `MetaMotionEngine`.

**Subprogram folder** (`subprogramFolder`, Machine tab, empty by default) is where
`MetaSubprograms` looks last for a called program. It belongs to one computer: machine
files never hold it, one in a file isn't used, and updating a machine from a file keeps
it. **Browse…** asks the host for a folder.

**Empty macros** (`emptyMacros`, Machine tab) is `empty` (an empty macro isn't 0, the
default) or `zero`. Trace reads it with `getEmptyMacros(document)`; motion consumers
read it from the motion options.

**ROUND in a position** (`roundInWords`, Machine tab) is `inputStep` (FANUC and Haas, the
default) or `wholeNumber` (Mitsubishi and LinuxCNC). The motion options carry it as
`wordRounding`, worked out from it, the program's units and the machine type
(`getWordRounding`), and `MetaMacroEngine` applies it.

**G53 without G0 or G1** (`g53Motion`, Machine tab) is `rapid` (FANUC, the default) or
`modal` (Mitsubishi and LinuxCNC). `getActiveMotionCode` in `MetaMotionEngine` applies it.

**Scaling steps (G51)** (`scalingSteps`, Machine tab) is `hundredThousandth`, `thousandth`,
`factor` (Haas) or `unset`, the default: read as 0.00001, with a note. The motion options carry it
as `scaling.unit`, and `MetaMotionTransforms` applies it. `scaling` itself is only for files
written by hand (`perAxis`, `x`, `y`, `z`).

**Rotary axes (mill)** (`rotaryAxes`, Machine tab, empty by default) is an ordered list of
`{ letter, carries, axis, pivot, positive, min, max, rapidRate }`. `MetaKinematics.normalizeRotaryAxes`
checks it, for the page, machine files and settings alike. The page edits two axes, and keeps an axis
direction it can't show. `pivot` is in machine coordinates and is converted with the machine's
other lengths for an inch program.

Where controls differ, a row is named for what it changes and each choice says what
happens, with the makers in brackets.

**Signed angles** (`signedAngles`, Machine tab, default off) is FANUC's NAT parameter
(6004 bit 0). Off, `ASIN` gives 270 to 90 and two-argument `ATAN` 0 to 360; on, -90
to 90 and -180 to 180. It is part of the motion options, and `MetaMacroEngine` applies
it (see [meta.md](meta.md)); Sense reads it with `getSignedAngles(document)` from
`kaijuSense/options.js`.

**Usable macros** (`usableMacros`, Machine tab) is text such as `1-33, 100-199, 1001-`,
or empty for no check. `MetaMacroEngine.parseMacroRanges` owns the format; saving
rewrites the list in its standard spelling and refuses a part it can't read. Alert
consumes it.

The **Safety** tab stores signed tool change Z limits (`toolChangeZ` and
`toolChangeMaxZ`) in program units. Either bound can be null. The frame
(`toolChangeZFrame`, **Check Z in**) is `work` (the work offset active at the
change, the default for existing profiles), `G54` to `G59` (that offset,
whichever is active), or `machine`. `maxCuttingFeed` uses `cuttingFeedUnits`
(`mm` or `inch`) per minute. `spindleWarningRpm` is a separate warning threshold
from the machine RPM cap. Positive values enable the feed and RPM checks.
`requireCssLimit`, `warnMillSpindleStopped`, `warnLatheSpindleStopped` and
`warnLiveToolStopped` default to off. The profile fields are saved, copied and
shared with the machine and consumed by Alert.

**Codes that aren't moves** (`nonMotionCodes`, Machine tab, under **Tailstock and machine commands**) is text such as
`G325, M25`; missing or empty means none. `MetaMachineCommands` owns the format.
Saving and importing refuse an entry that isn't a G or M code, is bound on
Controls or Cycles, or has a fixed meaning. A stored list that is invalid stays
editable, makes that machine unavailable, and doesn't stop other machines saving.
The page edits the list as rows of **Code**, **Name** and **Group** with a
**+ Add code** button; the rows are written back as the `nonMotionCodes` text
and `nonMotionCodeLabels`, an object such as
`{ "M80": { "name": "Open door", "group": "Door" } }`. Both are optional per code:
a name is at most 60 characters, a group at most 30. A label for a code that isn't
listed is dropped; one that isn't text is refused. Older machines and files
without the field have no names, and older KAIJU versions ignore it. Codes that
share a group are modal on the Sense bar; see Data access contracts.
The two code lists point at each other without sharing a value: a custom timing
on the Timing tab shows the name of a listed code, and a listed code's row shows
its time (`4 s on Timing`), which opens the Timing tab. Times are still entered
and saved only as `customTimes`.

**Turret position after a code** is optional, for one listed G-code (`afterCode`).
`afterX`/`afterY`/`afterZ` are G53 positions in the machine's X convention and
`afterU`/`afterV`/`afterW` shift X/Y/Z; null leaves the axis. `afterXWord` and so
on name a word on the block that gives the value instead, with the number as the
fallback when the word is missing. X with U, Y with V, or Z with W is refused.
These are validated and read with the list above.

**Rapid rate units** (`rapidRateUnits`, Timing tab) is `program` (the
default: the program's units per minute), `mm` or `inch`; fixed units are
converted for `G20`/`G21` programs. The machine's lengths have no unit setting.
`getMachineModeForDocument` finds the program's first `G20`/`G21` (`getProgramUnits`, its
first 500 lines) and gives `motionOptions` the lengths from
`MetaMachineUnits.withProgramUnitLengths`; `machineProfile` keeps them as entered.

**A ; in the middle of a line** (`semicolonMode`, Machine tab) is
`endOfBlock` (FANUC, Haas; the default) or `comment` (LinuxCNC, Mach). Trace reads it through
`getSemicolonMode(document)`; motion consumers read it from the motion
options. See Meta.

**Block delete** (`kaijuNC.machineProfiles.blockDelete`) is the operator's
switch, not a machine profile field: it isn't saved, shared or exported with a
machine. `getBlockDeleteEnabled(document)` supplies Trace, and
`motionOptions.blockDelete` supplies the shared motion consumers. It is toggled
from Quick Toggles.

**Generic Machine** is the immutable starting profile. Two more built-ins,
**Generic Mill** (`genericMill`) and **Generic Lathe** (`genericLathe`, Lathe
Diameter), are Generic Machine with a fixed type and no inference; the bottom
bar shows the usual `· lathe program?` / `· mill program?` mismatch on them.
`MetaMachineMode` owns the list (`BUILT_IN_MACHINE_IDS`, `isBuiltInMachineId`):
built-ins are read-only, can't be deleted, exported or copied as files, and
their IDs are reserved. **New** asks for a name
and offers **Copy settings from** any existing profile; **Duplicate** preselects
the current profile as the source. Copies are independent, and don't take the short name,
the checked mark or the revision, which say which machine the original is. **Delete** asks first and takes effect on save; if it
removes the current machine, Generic Machine becomes current. **Save machines**
writes custom profiles to `kaijuNC.machineProfiles.customProfiles` and confirms
**Machines saved.** New and changed machines must be valid; a machine whose codes
are unavailable doesn't block the others, and is kept as stored while untouched.
Machines can also change while a page is open: on another program's page, in the picker or
through an import. A page without unsaved edits shows the new list (`machines` message);
one with edits keeps them and adds machines created since. A save compares the page with
the list it started from (`mergeMachines`) and writes only the fields, machines and
deletions made on that page. If a machine was changed in both places, the notice names it.
A field that can't be read stops the save, opens its tab and is named in the notice.
`kaijuNC.machineProfiles.manage` opens for the program passed to it, the active one, the
last active one, or any open one, so it also works from the KAIJU Settings page.
The coordinate-setting row's `workOffsetWrite` (write rule and P-to-frame
map) is edited in a detail row under it on the Controls tab
(`offsetDetailHtml`, `applyOffsetField`). The old editor's command,
`kaijuNC.gCodeDialect.manage`, is hidden from the Command Palette and opens the
Controls tab.
**Controls and Cycles tabs** (`bindingTable.js`) put the keybinding table on the
machine page. The client function is injected with `Function.prototype.toString`
(one source for the logic) and edits the selected machine's own codes.
Drafts are kept per machine and built-in set; Duplicate copies them. Rows show the FANUC / ISO
reference, a changed marker and Reset; a G10 row's write settings count as a change.
Taking another function's code clears it there with an Undo notice, whichever tab that
function is on, and so does resetting a whole tab. Each tab's Undo restores only the rows
its last change touched; a search box and mill/lathe tabs (Automatic machines
only) filter rows; cycle rows show their support level and an allowlisted Codex
link. Codes are saved inside the machine.

**Use this machine** saves pending edits and makes the selected machine the
current machine for every program (`setCurrentMachine`), visibly confirming it.

Until a machine profile is explicitly applied or a default explicitly chosen,
Generic Machine preserves legacy Settings and saved machine-mode selections.
Applying Generic Machine explicitly uses its displayed settings. Its type and codes
always come from `kaijuNC.chronoblade.machineMode` and
`kaijuNC.gCodeDialect.defaultProfile`, chosen explicitly or not, and the machine page
shows those. Existing
Machine Mode commands remain available; selecting one returns that program to
legacy mode selection. The separate G-code editor can override a program's
G-code choice without changing the reusable machine definition. An override
also retains a machine inherited from the default as the program's saved
machine selection, so changing that default later does not detach it; applying a
machine again restores its G-code choice.

If a machine names a built-in set that doesn't exist, the editor retains the
machine and marks its codes unavailable. Choose a built-in set before saving. An unavailable controller is never replaced by FANUC / ISO; its table
has no bindings and motion analysis is unavailable until repaired.

The C-coordinate choices are **Wrap angle to 0–360°** and **Continuous angle
(can exceed 360°)**. Continuous angles retain signed multi-turn positions.
Absolute travel separately selects the programmed signed angle (the default),
shortest equivalent route, or positive/negative equivalent route. A shortest
route from C350 to C10 travels +20 degrees; direct travel is -340 degrees.
Equivalent-route choices also apply to multi-turn absolute targets; use H or
G91 C to retain an explicit signed multi-turn sweep. A 180-degree shortest-route
tie chooses positive travel. Polar interpolation bypasses these angular rules.
Numeric travel limits are not currently defined. The optional reset uses the
G-code profile's mode-off binding and resets C to zero. Motion interpretation
stays in `MetaMotionEngine`. Machine profiles supply all Chronoblade rapid/tool timings and custom M-code
durations. The report shows read-only values and an Edit shortcut to the
Timing tab; separate report timing presets and overrides are not used. Rotary G0 timing remains
unknown unless a C-axis rapid rate is configured.

The **Timing** tab also supplies optional X/Y/Z rapid rates (physical axis
units/minute) and a C rapid rate (degrees/minute). Blank linear rates use the
base G0 rate; blank C rates leave rotary rapid time unknown. With configured
linear axis rates or a rotary rapid, elapsed time is the longest moving-axis
travel/rate time. Zero is an unknown rate for a moving axis. With no axis rates,
ordinary linear G0 keeps the legacy distance/base-rate calculation. These are
constant-speed timing estimates without acceleration. **G0 path** (`rapidPath`) is
`straight`, the default, or `independent`: each axis goes at its own rate until it
arrives, and the shared path has the bends.

**Turret station count** and **Turret indexing** select shortest, increasing,
or decreasing station-number routes, including wrap-around. Station count zero
retains the existing absolute station-number-gap model. The circular model
applies when both stations are within 1 through the configured count; otherwise
the previous gap estimate is retained.

**Rotary feed interpretation** (C on a lathe, A, B and C on a mill) defaults to one linear unit per
degree, combined by vector length with physical X/Y/Z travel. Alternatives are a
configured units-per-degree scale, physical swept distance, or linear-axis
distance only. Linear-only pure C motion has unknown time. Physical G1 rotary
length/time integrates the swept path independently of drawing sample count, and is unknown on a
mill. The Haas mill preset uses it: Haas's F is a surface speed at Setting 34's or 79's diameter;
rotary G2/G3 timing remains unknown.

The **Machine** tab includes CSS units (by the program's G20 or G21, m/min, or
ft/min), a maximum spindle
RPM (zero means unspecified), and startup feed/plane/distance/spindle modes.
The machine RPM cap combines with a positive programmed spindle limit using
the lower value, for both fixed RPM and CSS timing. It does not invent a G50
command or supply an unspecified spindle speed. Startup feed defaults to the
machine type; other defaults are Absolute and Fixed RPM.
Program commands override startup modes through the shared dialect bindings.
The stored startup plane `xy`, which every machine starts with, means the machine
type's own plane: X-Y on a mill and X-Z on a lathe (`getStartupPlane` in the
Motion Engine).

## Connections

The **Offsets** tab defines G54-G59 X/Y/Z/C frame origins relative to G53
machine zero. Linear values use machine units and the profile's X programming
convention; C values use degrees. Missing values default to zero. Copies keep
independent offsets. Shared motion consumers use these defaults, with saved
per-program offsets taking precedence. Vision's Apply saves that shared
override; Reset to defaults removes it and returns to the selected machine.
Existing saved Vision offsets remain readable and migrate on the next save.
Changing work frames alone changes coordinates without creating a motion.

**Reference positions (G30)** in **Offsets** (`referencePositions`, such as
`{ "2": { "z": -20 } }`) are machine coordinates for P2 to P4, with blank axes left out.
They stay in a machine file exported without offsets. `MetaMotionEngine` reads them.

**Shared work reference shift** in **Offsets** accepts signed X/Y/Z values for
machines where every tool uses a common touch-off reference. It adds to all
G54–G59 origins, including saved program overrides and programmed offset writes.
G53 addresses machine coordinates directly. Each axis defaults to zero and
uses machine units, with X in the profile's radius or diameter convention.
For example, enter Z +320 when the G54 offset is Z −220 and the shared
touch-off puts work Z0 at machine Z +100.

- Reads and writes shared state only through `MetaMachineMode`.
- Lists available controller profiles from `MetaGCodeDialect`.
- Reads Alias feature state solely to present the adjacent Alias indicator.
- Chronoblade, Vision, Sense, and Alert independently read
  `getMachineModeForDocument(document)`; they do not scrape the status bar.
- Uses `MetaGCodeDialect` to compile each machine's codes before any
  feature can select or interpret them.

## Machine codes

Edit codes on the machine page's **Controls** and **Cycles** tabs. Built-in
profiles are read-only: the first edit gives the machine its own copy.

Each profile has independent **Mill bindings** and **Lathe bindings**. A row
names a stable KAIJU function; its binding cell accepts `G98`, or `G50 S` when
the operation requires and reads a companion `S` word. The maximum spindle speed clamp
always reads its `S` (`argumentWord` in its operation definition), so `G50` there means `G50 S`. A blank cell means the
function is unbound. Assigning a G word clears the previous function bound to
that word in the same machine table; only coordinate system setting and the maximum spindle speed clamp can share
one (lathe `G50`). C-axis mode on/off rows instead accept
M words, with `M45`/`M46` bound in both built-in lathe profiles. Mill rows
leave these operations unbound. This prevents a source block from
acquiring two controller meanings.

**Save machines** writes the differences into the machine in
`kaijuNC.machineProfiles.customProfiles`.

The saved shape is intentionally declarative:

```json
{
  "id": "lathe-3",
  "gCodeDialectId": "fanucIso",
  "bindings": {
    "lathe": {
      "feed.perMinute": { "letter": "G", "code": 198, "requiredWords": [] },
      "transform.rotationOn": null
    }
  }
}
```

A missing operation keeps the built-in code; `null` means it's unbound. Users should normally use the editor rather than edit this JSON
directly.

The built-in FANUC / ISO profile uses G94/G95 for mill feed/min and feed/rev,
while its lathe table uses G98/G99. Those words remain independent of the mill
table's G98/G99 canned-cycle return meanings.
The `M45`/`M46` defaults are KAIJU interpretation defaults for the two built-in
lathe profiles, not a claim that all FANUC-controlled machines use those M codes.

## Work coordinate bindings

General Mill bindings and Lathe bindings include Work coordinate system 1 through
Work coordinate system 6, pre-bound to G54 through G59 in both built-in profiles
and inherited by existing custom profiles. Copy a built-in profile to edit them.
Explicit null unbinds a selector; assigning its word elsewhere follows the existing
collision rule. Rebinding changes the selector word, while offsets remain stored
under the corresponding G54-G59 work-frame slots. Vision, Chronoblade and Sense
consume the same profile-resolved selection. Frame selection alone creates no motion.

**Programmable data input (offsets)** accepts a work-offset write binding such as `G10 L2 P`.
The binding editor exposes the write rule and a comma-separated map such as
`P1=G54, P2=G55`. The map targets the same stable slots as the work frame selectors.
The built-in FANUC / ISO and DMG MORI tables bind `G10 L2` with `P1`–`P6`
mapped to G54–G59. The FANUC / ISO tables and DMG MORI **Mill** table replace
the specified X/Y/Z offsets under G90 and add under G91. DMG MORI **Lathe**
uses X/Z for replacement and U/W for increments. Custom profiles can also
choose **Always replace** for X/Y/Z.

A plain `G10` binding keeps coordinate-setting recognition without applying a
write. This also preserves the behavior of saved custom tables that already
contain a plain binding. Existing tables that omit the row inherit the default.
The saved binding holds `workOffsetWrite` with `l`, `rule`
(`modal`, `absolute`, or `latheAddresses`), and optional `targets`
(a map from positive integer P values to G54–G59, defaulting to P1–P6).

The same row can also describe how the control writes tool offset data, such
as `G10 L10 P5 R0.8 Q3`: under the P map, **Tool offsets** takes the L value,
an optional **Wear L** for wear offsets written in the same layout, the nose
radius letter and the tip direction letter. An empty L means this control's
format isn't known; an empty Wear L means wear lines aren't read; typing into
any field with no L starts at L10. Only the built-in DMG MORI **Lathe** table
has one (`L10`, wear `L11`, `R`, `Q`). The saved binding holds
`toolOffsetWrite` with `l`, optional `wearL`, `radius` and `direction`: the two
letters differ, are not G, M, N, O, P or L, and the L values differ from each
other and from the work-offset write's L. Changing the G10 code or its work-offset L keeps it.

## Canned cycle bindings

Canned cycles have their own section with independent Milling cycles and Lathe cycles tabs, separate from general Mill bindings and Lathe bindings. A Canned cycles Codex link sits directly beneath the cycle tabs; individual entries also have Codex links. The cycle list shows common G commands and implementation status, alongside cycle-cancel and return-plane bindings. FANUC / ISO pre-binds runtime milling entries; copying it preserves these defaults. Existing custom tables inherit new mill slots unless explicitly unbound or claimed by an existing word assignment. FANUC / ISO also binds the FANUC lathe entries; other makers' are left to the presets and the user. The cycles a machine has a code for are listed first, in an order that stays while codes are edited (`readCycleOrder`). Actual profile bindings determine interpretation; the common command is informational. See [shared cycle ownership](canned-cycles.md).

The machine's cycle parameters (`peckClearance`, `chipBreakRetract` and, for a lathe, `threadPullOut` in leads) are above the list. A lead is the same in both units, so `threadPullOut` isn't converted for an inch program.

The user's own cycles are files (see [cycles made of files](canned-cycles.md#cycles-made-of-files)).
`cycleFiles.js` finds them in the shop folder of each open folder and in the machines' subprogram folders,
reads them again when one is saved or changes on disk, and gives them to `MetaGCodeDialect.setCustomCycles`.
A card that can't be used is named in one message, with a button that opens it. **KAIJU: Make Your Own Canned
Cycle…** (`kaijuNC.cycle.new`, also **make your own** on the Cycles tab) copies one of KAIJU's under a new name and
never writes over a file. On the Cycles tab the user's cycles have **Open its files** instead of a Codex link, and a cycle
whose files are gone is listed only while the machine has a code for it.

## Automatic inference

With `kaijuNC.chronoblade.machineMode` set to its default **Automatic** value,
an unassigned program is inspected outside comments and angle-bracket text.
Strong turning evidence such as CSS (`G96`/`G97`), `G50 S...`, turning cycles,
diameter/radius programming, U/W moves, or four-digit tool calls selects a
lathe profile; `G08` selects Lathe (Radius), unless its block has a `P` word (FANUC's
look-ahead control, `G08 P1` and `G08 P0`). Strong milling evidence such as
`G43`/`G49`, combined milling-style cycle/tool-change/Y-axis use selects Mill.
Words may be packed with no spaces (`T1M6`, `G0X0.Y0.`); a word starts after
any non-letter, and `G7.1`/`G8.1` are not read as diameter/radius programming.
`M6` alone, with nothing that points to a lathe, falls back to Mill: a main program often
leaves the cutting to the files it calls. Other ambiguous programs retain the prior
Lathe (Diameter) fallback. The status item
marks a confident inferred result with **(Auto)** in its tooltip. A saved program selection or
a specific setting always overrides inference.

## Boundary

Presentation and command workflow stay here. Machine geometry defaults,
document-keyed persistence, selected dialect identity, and change notification
stay in Meta. Adding another consumer must not add feature-specific UI back to
`MetaMachineMode`.


When enabled through `kaijuNC.fileSettings.showInContextMenu` (default off), **KAIJU File Settings** appears under **KAIJU Help & Settings** in the editor context menu. Its separate feature presents a read-only snapshot of the program configuration and remains available from the Command Palette; see [File Settings](kaiju-file-settings.md).

## Profile errors and save scope

Profile resolution validates machine entries independently: an invalid unrelated
entry cannot replace the selected machine. Missing or invalid selected machines
and missing controllers expose `profileError`, retain their requested identity,
and show **Profile unavailable** in the status bar and Alert. Vision and
Chronoblade replace the report with a repair message and **Open Profiles** action;
Sense suppresses motion/modal results. Restoring or selecting a valid profile
restores analysis. Generic/FANUC defaults still apply when no explicit selection
exists. `getMachineProfileState(document)` gives the machines that can be read and, by
ID, the reason for each that can't; the picker lists both, and choosing a machine uses the
same list. Invalid machine JSON can be repaired through the editor's Open Settings
action; strict save validation prevents accidentally overwriting invalid entries.

The machine page preserves the existing Workspace Folder, Workspace, or User
scope, in that order, and shows **Saved in**. A machine saved in a workspace is also
made current in that scope, so other folders keep their own current machine. After saving it rereads effective
configuration and reports shadowing by another layer instead of claiming success.
`MetaMachineMode` owns scope selection.
