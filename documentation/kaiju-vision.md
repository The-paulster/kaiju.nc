# KAIJU Vision

**Sources:** `src/kaijuVision/`

## Responsibility

Vision is the interactive motion-inspection report. It owns the command and
webview lifecycle, canvas/SVG/table rendering, inspection controls, work-offset
presentation, marker/label layout, including the contextual or persistent
semantic-marker legend, the compact playback entry control, and Vision-specific
options.

Vision's tooltips, legend, position readout, and 3D view controls use the
`kaijuNC.tooltip.background` theme colour. Its dark
default is `#0A0A0A`, and it follows the editor hover background in light themes.

## Canned cycles

Basic G17/G90 mill drilling generates rapid/feed/retract motion through the shared cycle module and Motion Engine. Generated rows retain cycle identity and source/Trace occurrence links. Other mill entries retain depth markers with explicit expansion warnings; these are schematic. Lathe references are documented-only.

Report actions use the program and selected lines captured by `MetaReportSource`
when the report opened, whichever editor is active. The program may be in a
background tab; once it is closed, an action warns instead of using another file.

## Connections

- Consumes shared rows, geometry, modal meaning, and tool metadata from
  `MetaMotionEngine`.
- In Trace motion mode, consumes the shared `MetaExecutionTrace` execution
  stream. Its top-level per-program Macro drawer saves missing initial values
  and, when explicitly enabled, substitutes header initialisations before the
  first executable G/M block.
- Passes its enriched `MetaExecutionTrace` snapshot to Decomposition for
  formatted Trace-line node details, without executing the program again.
  Repeated executions show unique generated-document line numbers and fully
  substituted instructions. The Node line control selects that Trace output or
  the authored Source program details, including endpoint and cycle label line
  identifiers; Source program is used for As-written motion.
- Draws `subprogramEnter`/`subprogramLeave` marker rows as a triangle above or below
  the point's own marker. Rows with `external` show and open the other file's line.
- Its options use `MetaMachineMode` defaults.
- Its motion rows and legend use profile-resolved `instruction` and
  `motionDisplayWords` data returned by `MetaMotionEngine`.
- It shares interpretation with Chronoblade and Sense, but provides its own
  inspection-first rendering.

## Boundary

Without applied machine settings, the feature retains its own rapid-rate
setting and uses Generic Machine's rate as the fallback. The removed
Chronoblade rapid-rate setting is no longer read.

Applied machine profiles provide shared rapid-rate and C-axis wrapping/reset
settings through `MetaMachineMode`. Vision uses the resulting shared geometry
and position events. After explicit cancellation, turning geometry uses the C0
lathe plane even when the profile retains C. The dotted connector marks that
projection change; re-engagement restores placement at the retained angle.
Its shared motion options also carry C absolute travel rules, rotary feed
interpretation, axis rapid rates, spindle caps, CSS units, and startup modes.
Physical path distance stays physical when the report's controller feed length
uses a different rule. Axis rapid timing does not change the drawn trajectory.

Vision is not a second G-code parser or a full simulator. It may choose bounded
rendering samples and visual merging, but it must preserve useful inspection
detail—paths, arrows, labels, and tool/section information. Place reusable
motion/geometry changes in Meta and preserve existing report semantics.

For profiles with lathe polar interpolation bindings, Vision displays the
Cartesian face path produced by `MetaMotionEngine`, including sampled polar
linear and arc moves. Select the X-Y plane to inspect that face geometry; the
lathe default remains the configured Z-X view.

The plane value `unrolled` shows cylindrical interpolation laid flat: Z across, and each
point's `s` (distance around, from Meta) up. A row without `s` isn't in that plane. It is
offered only when the report has such rows, is never a configured or Auto default, and
falls back to the machine's plane when a saved choice no longer has any. The playback
readout takes positions from the 3D projection there, so it follows the other moves too.
A row's `machiningMode` is shown in its tooltip and the playback readout.

For physical rotary C paths, use lathe mode and ordinary C moves outside
G12.1. Select X-Y for the face view: X40 C0/C90/C180/C270/C360 traces a circle
of radius 20 in Diameter mode, or 40 in Radius mode. Positive C runs from +X
toward +Y; explicit full turns and simultaneous X/Z moves are sampled. The full
commanded sweep is drawn, then the retained C position is reduced to 0-360
degrees. A rapid C0 after full H360 turns therefore starts from C0 instead of
showing an artificial multi-turn return. C stays an angle in node details and
playback coordinates.
Once resolved, C is included in visible endpoint labels, merged-node summaries,
and hover details, retaining its last value on subsequent linear moves.
C coordinates in hovers and the playback readout use the editor's default
C-axis purple (#C678DD).
Both built-in lathe profiles interpret `M45` as C-axis engagement and `M46` as
cancellation. After `M46`, Vision projects subsequent turning moves on the C0
lathe plane.
Labels and details retain the profile-controlled C coordinate; playback updates
at the cancellation block without drawing a move. The C readout shows
`(Lathe mode; retained)` when reset is disabled, or `(Lathe mode)` when enabled.
`G13.1` cancels polar interpolation separately.
When C cancellation or re-engagement changes the projected position, Vision joins the positions
before and after the reset with a muted, closely dotted connector in both
Source and Trace views. Its tooltip identifies the projection reset. The
connector is not a motion row and contributes no travel or time; rapid moves
retain their longer dashes.
The first C move assumes C0 if no previous angle is known. This inspection convention does not infer
controller-specific shortest-path indexing, rotary unwind, or spindle engagement
M codes. G1 rotary timing uses the conventional one-linear-unit-per-C-degree
controller-feed model; Vision's distance and path drawing still use physical
swept travel. Rotary G0 and G2/G3 timing remains unknown. G12.1 continues to
interpret C as a virtual Cartesian coordinate.

Hovering a merged node shows its combined entries. Clicking that node pins an
interactive, scrollable entry list; clicking elsewhere in the Vision viewport
releases it. Ordinary one-entry nodes retain their hover-only detail.
Vision saves its main display controls, offsets, and macro-value entries per
source program in workspace state; its macro drawer only lists macros present
in that program. Its optional Live control refreshes the open report after its
source program's passive Trace completes successfully. Turning Live on also
refreshes the report at once, so edits made while it was off appear without
another edit (an unchanged program is not traced again, so no Trace event would
arrive). If the newest Trace is
unsafe or cannot be read, Vision retains the last usable report and shows a
hoverable Live warning explaining that the report is not current.

Vision also uses the source program's saved Machine Mode profile, with the
global Machine Mode setting as the fallback. Changing that profile refreshes an
open Vision report and resets only that program's saved Auto-plane choice.

When Live successfully refreshes the report, Vision retains the current plane's
pan and zoom viewport. Fit and selecting a different plane deliberately reset
that viewport.

Changing KAIJU Machine Mode resets the active source program's saved Vision
plane to that machine profile's configured Vision default, while retaining its
other Vision settings. With Vision plane set to Auto, the default settings are
X-Y for Mill and Z-X for both lathe profiles; each profile's default can be
changed independently in Settings.
Refreshing machine settings preserves an open report's chosen plane when its
mill/lathe type is unchanged. A type change still selects that type's default.

The top-level Offsets and Macro controls open their panels directly; Vision has
no intermediate Data menu. Work frames are labelled `WCS1 (G54)` through
`WCS6 (G59)` using the active profile bindings, including custom selector words.
An unbound selector is labelled `WCSn (unbound)`. The same labels appear in the
Offsets panel, assumed-start selector, WCS visibility filters, and motion table.
G53 remains the machine frame; internal frame keys and saved offsets stay unchanged.
View > WCS numbers is off by default and saved per program. It shows 1-6 above
nodes independently of Labels, or M for the machine frame. Merged nodes combine
distinct identifiers, such as 1/2. Node tooltips always show the full bound frame
label; a move's start and end nodes use their respective frames. WCS numbers are
hidden during playback with the other static node labels. Their contrast outline
is 35% thicker than ordinary node text for readability, and their font is 5%
larger than ordinary node text.
The Offsets panel presents G53-G59 as coordinate frames whose X/Y/Z/C offsets are always applied (C is in degrees). Machine
profile defaults supply unsaved values. Committing an axis value or
changing Ref. immediately reanalyzes the toolpaths while retaining the panel
for continued editing. Apply saves the per-program positions, the single Ref.
selection, and the independent Show axes selections. Saved offsets are shared
with Chronoblade; preview edits affect Vision until Apply. G53 is the default
reference. The View panel's Zero lines control is the master visibility switch:
when it is on, every frame selected under Show axes draws axes through its zero
relative to the selected reference.
The expanded View panel also contains the optional Grid control and program-unit
Size field, plus Tools and WCS visibility filters. The grid is off by default,
is anchored to the displayed zero coordinates, and draws behind the toolpath.
G53 is selected under Show axes by default. Reset to machine defaults removes the
per-program values and restores the selected machine profile's offsets and
the G53 reference/visibility defaults.

The selected Ref. row is always X0/Y0/Z0/C0 and its axis fields are disabled.
Selecting another reference rebases every frame around it before recalculating,
so the existing toolpath relationships do not move.
These panel values are presentation coordinates only: preview analysis and
saved offsets retain their G53-relative values. Reopening the panel converts
those values back to the selected reference, including C in degrees.

Offsets also contains an **Assumed start** selector and X/Y/Z fields. It
defaults to G53 X0/Y0/Z0 and supplies Vision's physical tool position before
the first programmed move. The selected frame applies only to those entered
start coordinates; it does not select a modal work frame for the program.

Coordinate-frame offsets affect rendered placement and shared travel/time
calculations when frames change or G53 is used. Vision's table, labels, hovers,
and playback position retain coordinates in each move's active G53-G59 frame.
The shared engine rebases the calculation start into the destination frame,
preserving omitted axes and the physical C angle across frame switches.

At a coordinate-frame switch, Vision renders the move's start using the prior
frame and its destination using the newly active frame. A G53 move therefore
ends at its authored machine-coordinate target rather than inheriting the
previous work offset.

Labels and hovers use the start position's original frame and the destination's
commanded frame. A stop after G53 retains that machine-coordinate endpoint
in the node label, hover, and playback.

A G10 line that matches the machine's tool offset write (see the machine
page) is shown in the motion table as, for example, `G10 L10 P05 writes tool
offset 5: X -120.5, Z 40.2, nose radius 0.8, tip direction 3` (U and W are shown
as adding to X and Z), or `writes tool wear offset 5` for
the wear L. It is reported only: the path is
never offset, and a G10 with an L the profile doesn't describe is still passed
over.

When Vision encounters a bound `G10 L2` write or a work-offset macro, **Motion table** opens the
rows for inspection. The Offsets panel supplies initial values for the
run. Each write applies to later moves, preserves omitted axes and the tool's
physical position, and stays local to the analysis. A selected display reference
uses its starting origin for the whole plot. The motion table flags unresolved
or unsupported writes, including the P0 common shift and extended L20 frames.
The summary shows a warning when a write is skipped.

When the machine profile has a shared work reference shift, the **Offsets**
panel lists it separately. The editable values remain the starting work
offsets. The plotted path and zero lines incorporate the shift using the
selected display reference.

After a non-modal G53 move, or whenever the active work frame changes, Vision
rebases its stored position into the frame used by the next command. An X-only
move therefore preserves the tool's physical Y/Z position rather than treating
the prior frame's numeric values as coordinates in the new frame.

Vision playback is a frozen Trace-backed inspection session, not a machine
simulation. The compact Play control walks existing execution occurrences and
uses the established Source/Trace line mapping. It presents the selected code,
a five-line execution context with the active line highlighted, and an optional
docked right-side macro list with Macro, Alias, and Value columns. Values are
displayed in a dedicated non-clipping Value column. By default they show three
decimal places, retaining up to six when the executed assignment explicitly
defines greater precision. `kaijuNC.vision.playbackMacroSignificantFiguresOnly`
instead trims insignificant zeroes. The list can sort numerically or by most
recently updated macro, and its close button returns the reserved width to
Vision. Its canvas retains completed moves with a fading
trail that advances only when a motion or cycle occurs. Starting playback locks
the current usable Trace snapshot and
suppresses Live refreshes, opens frozen at its first event, and changes the
compact far-right Play control to a red Stop control. Live is an independent,
horizontal refresh checkbox. The zoom readout sits with the simple G0/G1 legend
above the viewer. Stop exits playback and rebuilds ordinary Vision.
Clicking a playback context line focuses and reveals that authored source line
in the G-code editor, even while Trace output is displayed.
Playback must only consume prepared execution data; it must never evaluate
G-code while stepping, playing or scrubbing.

Play runs in real time; Steps is the old stepping. `playback.js` prepares the timed
steps when a session opens: Chronoblade's rows for the same Trace, with the machine's
tool-change, station and timed M-code seconds, so totals agree with its report. Each
timed move is paired, in order, with a Vision move of its execution entry, so a cycle's
moves play one by one. Entries without a step take no time; a step whose time is
unknown takes 0.35 seconds at any speed.

While playing, `playback.cursor` is the entry being run and `playback.progress` how far
it has got; seeking or stepping clears `progress`, which means the entry is done.
The retained path leaves out the entry being run, and the overlay draws its moves up to
the dot. The dot and readout follow the move at an even speed; a frame may pass several
steps. A missing frame counts as at most a quarter of a second, so a hidden tab
doesn't jump ahead. Isolate keeps only the steps on its lines. The speed is kept in the
page's saved state.

A current-position canvas dot stays at the
last resolved tool position, using orange for rapid, yellow for cutting motion,
lime for tool changes, pink for macro maths, light blue for M commands, red for
spindle changes, green for G41/G42/G43/G44/G46 compensation and purple for
G40/G49 cancellation, and dark blue for flow or other non-motion execution.
The persistent semantic-marker legend includes these
playback-dot colours and meanings; an S word takes precedence over a companion
M word on a combined spindle block. A compact, axis-coloured bottom-of-view
readout shows the active tool position for every axis used anywhere in the
source program; axes remain visible once encountered and use `—` until a
position is resolved.

C appears in that readout only when the source program commands a C word.

## Linking with the editor

Vision marks the moves of the lines the editor's caret or selection is on, and
opens the line of a clicked move. `link.js` numbers which run of its line each
Trace row belongs to (`lineRun` of `lineRuns`) and describes what the caret is on;
`webview.js` sends, draws and picks.

- The chosen occurrence of a line is Sense's (`kaijuSense/occurrence.js`): Vision
  reads it, follows its changes, and sets it when a pass is clicked. Runs are
  counted as Sense counts them, so a pass that moved nothing still counts, and an
  occurrence past the last run means the last.
- A row of another file belongs to that file's line and, in the main program, to
  the calling line. Runs of another file's lines are numbered within the report
  (`externalRun` of `externalRuns`), so a pass chosen there stays in the page.
- The chosen run is drawn over the path and the others under it, in opaque
  strokes in both renderers, so marks stay visible while panning. A row shorter
  than 3 pixels is ringed. A selection of every move marks none.
- A click takes the nearest move within 6 pixels; another click at the same place
  takes the next one there. A node takes its own row, and an entry of a pinned
  merged node its row.
- A click on empty space, or Esc, clears the marks, not the chosen occurrence. They
  stay cleared for those lines, through Live refreshes too, until the caret is
  elsewhere, another occurrence is chosen or a move is clicked. A click or Esc that
  releases a pinned list does only that.
- Linking pauses while the program is newer than the report (Live catches up), and
  during playback, which has its own position.

## Isolate

**Isolate** hides every row that isn't on the lines selected in the editor, or
in the N section its caret is in. It applies together with the Tools and WCS lists; N
label rows stay in the table.

- `link.js` decides which lines are meant (`getChosenLines`) and what to call them.
  N sections are `MetaProgramSections`'.
- Rows match lines as linking's do. A row also matches the line of every call it was
  made in (`callLines`, from the Trace's call and return entries), so an N block that
  calls a subprogram has its moves. Linking doesn't use `callLines`.
- The page asks the host, which answers with the lines in the program editor last used
  or a problem: none chosen, or a program newer than the report. Only the page knows
  whether they have rows; lines that would leave nothing to see change nothing.
- The page reports the lines it uses with `setLineFilter`. The host holds them in a
  second report source, so they follow edits, and gives them to every refresh. Running
  KAIJU Vision drops them.
- Applying and clearing fit the view. A position event carries its `lineNumber` so
  that its connector is hidden with its line.

## 3D view

**3D** in the Plane control (value `iso`) draws the same Motion Engine points
through an orthographic camera. The view picker is a small box with a dot on
each of its eight corners: a dot on the upper face views from above that
corner, a dot on the lower face from below, both as a true isometric that fits
the view. The three edges at the picker's bottom-left corner are coloured and
labelled with the axis each runs along, in the compass's axis colours. Mills
stand Z up on an X-Y floor; lathes keep X up with Z running right and do not
apply the 2D axis-direction settings. Choosing 3D is saved per program; the
corner, camera and grid choices are webview presentation state. 3D is never a
configured or Auto default, and Dual View keeps its axis-aligned planes.

The camera follows SolidWorks-style mouse controls. Middle-drag rotates about
the screen's own axes, with the model following the mouse: horizontal drags
turn it about the screen's vertical, vertical drags about its horizontal, so the
part can tumble past any pole. The pivot is the view centre. Ctrl+middle-drag
and left-drag pan; Shift+middle-drag zooms about the point where the drag
started (drag up to zoom in), and the wheel zooms about the cursor. In the 2D
planes the middle button pans, and Shift+middle-drag zooms. Clicking a corner
dot returns to true isometric. While rotating, WebGL rotates one uploaded
copy of the 3D path, and labels, endpoints, arrows and the playback dot are
hidden until release. Without WebGL every frame is reprojected.

The XY, XZ and YZ toggles draw grids spaced by the View panel's grid Size
(widened when too dense, with the drawn spacing shown). They are independent of
the 2D Grid checkbox. **Box** places them on the faces of the visible extents
furthest from the camera. Choosing a WCS used by the program passes them through
its zero and counts from it, using `workFrameOrigins` from `MetaMotionEngine`:
the origin in effect at that frame's first reported move. Later rewrites do not
move the grid. Zero lines use the same origins, and the Offsets panel values for
frames with no reported move.

The grid box and fitted view cover cutting moves, cycles, and rapids within one
cutting span of them. Farther moves, such as a return to machine zero, are drawn
without widening the view. Programs with no cutting moves fit everything.

Nodes merge only when they also agree in depth, except above 4,000 label
points, where they merge by screen position and overlapping markers are thinned.
Above 2,000 rows, the full view is rebuilt 350 ms after a rotation ends and
labels are built in short background slices. Isometric scenes use a linear
visibility scan instead of the path index.

A move with an unresolved axis is drawn at zero on that axis rather than hidden.
Screen lengths are foreshortened and paths keep program paint order; there is no
hidden-line removal. This is path inspection, not stock simulation.

## Dual view

Vision can toggle a synchronized second projection inside the same webview. In
Dual View, the individual Plane control is replaced by **Shared axis**. Vision
derives both panes from that one selection. **X horizontal** shows X-Y and X-Z,
while **X vertical** shows Y-X and Z-X; the same horizontal/vertical choices
are available for Y and Z. The panes consume the same motion rows,
Trace/playback position, visibility, offsets, labels, endpoints, grid, tool
colours, and other inspection state. Pressing **Single View** returns to the
saved per-program Plane selection.

Zoom is shared at one real-world scale: both panes use the larger projected fit
extent as their common basis, so equal zoom percentages represent equal units
per pixel. Panning is stored as X/Y/Z world-axis view offsets and projected
into each pane, so moving an axis in one pane moves that same axis in every pane
that displays it without incorrectly coupling unrelated axes. Fit View clears
all three shared view offsets and restores 100% zoom. The dual-view toggle and
shared-axis selection are webview presentation state; the single-view Plane
remains the per-program saved Vision plane.

Labels, tool-change labels, and compass lettering retain their configured CSS
pixel sizes independently of the shared-world fit and zoom level.

## Rendering and playback performance

Vision uses a retained WebGL renderer for motion paths by default. It keeps
line-edge coverage and playback opacity in a consistent premultiplied-alpha
pipeline. Solid edges and the screen-space rapid-dash mask use fragment
derivatives for a one-device-pixel antialiasing transition at every zoom; rapid
dash position is measured from each fragment's screen coordinate rather than an
interpolated path-distance varying. It keeps
projected segment, colour, and playback-occurrence buffers on the GPU, so pan
updates change only the viewport transform while labels are committed when the
drag ends. Each rapid segment is packed in one canonical direction (left to
right, else top to bottom) with its dash phase measured from the scene origin
along that direction, so moves over the same line, such as an approach and its
retract, dash in step instead of filling each other's gaps. The phases are
reduced from those double-precision distances when the zoom scale changes,
keeping their screen-space pattern stable without rebuilding geometry during
pan. The grid is a WebGL background
pass: it remains visible while panning and preserves the configured program-unit
interval at every zoom level. The
`kaijuNC.vision.renderer`
setting can select the retained
Canvas compatibility renderer for environments where WebGL is unavailable or
unsuitable. SVG remains responsible for sparse labels, markers, zero lines,
grid, compass, and inspection interaction. Per-projection visibility results,
fit bounds and path-bound indexes are reused until the geometry or filters
change. Dual View computes a common units-per-pixel fit for both panes.
The path index preserves draw order and includes segments crossing the viewport.

Playback consumes indexed execution positions and updates macro values
incrementally when stepping forward, retaining checkpoints for backward seeks
and scrubbing. It skips hidden labels and macro-panel HTML work. Non-motion
events reuse the path image while updating the current-position dot and readout.
The Steps interval remains 350 ms.

Retained path chunks preserve the sampled geometry, stroke grouping, dashes
and opacity. Their cache has a 16 MiB estimated allocation budget; each viewport
also retains one image at its current canvas resolution. Projection wrappers
share source-row metadata, arrow calculations retain their latest scale, and
tooltip HTML is generated on demand. The existing label-cache setting remains
in effect, including accounting for generated tooltip HTML. Label prewarming
uses separate cancellable jobs for the projections and yields between batches
of targets, merging and indexing. Initial scene preparation and foreground
cache misses can still require synchronous work.


`getVisionSettingsSnapshot(document)` returns saved panel settings, effective options, the saved reference frame, and normalized macro initial values/overrides for File Settings. It does not build an execution trace or open the report.

The Offsets panel identifies **Using machine defaults**, **Using program
overrides**, or **Preview ? not applied**. Input drafts are retained in the open
panel across profile refreshes, including before blur, until Apply saves them or
Reset to machine defaults discards them. They are not saved across panel closure.
Unavailable profiles replace the plot with a repair message and Open Profiles;
saved offsets and drafts are retained for recovery.
