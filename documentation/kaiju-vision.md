# KAIJU Vision

**Sources:** `src/kaijuVision/`

## Responsibility

Vision is the interactive motion-inspection report. It owns the command and
webview lifecycle, canvas/SVG/table rendering, inspection controls, measuring,
work-offset presentation, marker/label layout, including the contextual or persistent
semantic-marker legend, the compact playback entry control, and Vision-specific
options.

Vision's tooltips, legend, position readout, and 3D view controls use the
`kaijuNC.tooltip.background` theme colour. Its dark
default is `#0A0A0A`, and it follows the editor hover background in light themes.

## Controls

The controls are one row of quiet buttons above the plot. **View**, **Offsets** and
**Macro** open their panels under it, one at a time (`setOpenPanel`), and the plot is
drawn again to fit. A pressed or open control says so with `aria-pressed` or
`aria-expanded`, which also gives it its colour.

- View's switches are chips. A tool's or work frame's chip has a box in its colour:
  a click shows or hides it, a double-click shows only that one, and **All** or
  **None** switches a list of more than two.
- **Color by** has **Tool** and **Depth**; with neither, rapids are orange and cuts
  yellow (`getPathColoring`). They exclude each other and are saved per program.
- Depth is a cut's lowest Z, or its lowest X on lathes (`getRowDepth`). Rapids keep
  their colour. The scale runs over the whole program's cuts, whatever is filtered, in
  48 steps, with its key in the plot. On mills it starts at Z0 when most of the
  cutting is below it, so a few moves above the part don't use up the colours.
- Offsets folds away work frames that the program doesn't use and that hold no value.

## Canned cycles

A line KAIJU can't fully read or doesn't follow is never left out silently: its move says why, or an orange not-simulated marker does where nothing is drawn (see `meta.md`).

Basic G17/G90 mill drilling generates rapid/feed/retract motion through the shared cycle module and Motion Engine. Generated rows retain cycle identity and source/Trace occurrence links. Other mill entries retain depth markers with explicit expansion warnings; these are schematic. Lathe references are documented-only.

Report actions use the program and selected lines captured by `MetaReportSource`
when the report opened, whichever editor is active. The program may be in a
background tab; once it is closed, an action warns instead of using another file.
Deleting every line of an isolated block ends Isolate.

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
  substituted instructions; an assignment keeps the macro it sets, with the values
  it read (`#101=5-1`). The Node line control selects that Trace output or
  the authored Source program details, including endpoint and cycle label line
  identifiers; Source program is used for As-written motion.
- Draws `subprogramEnter`/`subprogramLeave` marker rows as a triangle above or below
  the point's own marker. Rows with `external` show and open the other file's line, in
  the table, labels and tooltips (`getVisionLineLabel`: `O2000.nc:4`), whatever its
  language.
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
lathe default remains the configured Z-X view. The points are turned by the C angle `G12.1` was
given at, and `turnedBy` on the row is that angle: a reader that works a coordinate out from the
points, as the playback readout does along an arc, turns it back first.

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
The first C move assumes C0 if no previous angle is known, and goes the way round the machine's
C travel setting says unless C coordinates are continuous. This inspection convention does not infer
other controller-specific indexing, rotary unwind, or spindle engagement
M codes. G1 rotary timing uses the conventional one-linear-unit-per-C-degree
controller-feed model; Vision's distance and path drawing still use physical
swept travel. Rotary G0 is timed where the axis has a rapid rate; G2/G3 timing remains unknown. G12.1 continues to
interpret C as a virtual Cartesian coordinate.

A mill row whose points are on the turned part rather than at its programmed X, Y and Z has
`isPlaced`. `toolAxis` is which way the tool points at its end, `toolAxisPath` the directions on
the way where it turns, and `rotary` the angles at both ends. The page draws the tool as a line of
fixed length on the hovered move and in playback; it doesn't work out any of them itself.

Hovering a move shows its line, tool, speed, length, time and end, and how many
others are under it. The speed is the length over the time, so an inverse-time or
per-revolution feed reads as units per minute. The move is marked in the plot.

**Measure** takes the ends of two moves, within 14 pixels of a click
(`findMoveEnd`), and shows the distance between them and its parts: along the
plane's two axes, or along X, Y and Z in 3D and between the panes of Dual View. On
diameter lathes X is measured as a radius, with the diameter behind it. A third
click starts again; Esc clears the points, then leaves. It is off during playback.

Hovering a merged node shows its combined entries. Clicking that node pins an
interactive, scrollable entry list; clicking elsewhere in the Vision viewport
releases it. Ordinary one-entry nodes retain their hover-only detail.
Vision saves its main display controls, offsets, and macro-value entries per
source program in workspace state; its macro drawer only lists macros present
in that program and in the files its Trace ran (not #1 to #33 of a macro call there,
which come from the arguments). Its optional Live control refreshes the open report after its
source program's passive Trace completes successfully. Turning Live on also
refreshes the report at once, so edits made while it was off appear without
another edit (an unchanged program is not traced again, so no Trace event would
arrive). If the newest Trace is
unsafe or cannot be read, Vision retains the last usable report and shows a
hoverable Live warning explaining that the report is not current. When macro
values are applied in Vision, the Trace made with those values decides this, not
the passive one, which knows nothing of them.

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
hidden during playback with the other static node labels. Each stands on a small
plate in the editor's background colour, so that no path runs through it
(`getWcsNumberBox`). One that would touch another, or whose dot is left out of a
crowd, isn't drawn.
The Offsets panel presents G53-G59 as coordinate frames whose X/Y/Z/C offsets are always applied (C is in degrees). Machine
profile defaults supply unsaved values. Committing an axis value or
changing Ref. reanalyzes the toolpaths. That replaces the page, so `previewOffsets`
waits for a pause in the typing and for the mouse button to come up, which keeps the
click that left the field. The control in use, and what is typed in it, is in the page's
saved state (`offsetPlace`), so typing and the Tab key go on in the new page.
The page sends `offsetsDirty` with its options, so that no other change takes the
preview for saved offsets. Values are shown and sent with at most six decimals.
Apply saves the per-program positions, the single Ref.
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
a five-line execution context (always five lines, where there are so many, so that
the drawing keeps its height) with the active line highlighted, and an optional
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
Each context line has a bar in its tool's colour, and the active line names the
tool. The strip above the scrubber has a part for each stretch of motion with one
tool (`getPlaybackTools`), from the tool change to the next one, as wide as its share
of the events, like the scrubber. Its tooltip has the tool's name and time; a click
goes to its start. The name is the comment on the tool change, or that of the N label
above it.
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
doesn't jump ahead. Isolate keeps only the steps on its lines; Steps then plays every
entry on them, macro lines too (`getNextPlaybackEntry`). The speed is kept in the page's
saved state.

A current-position canvas dot stays at the
last resolved tool position, using orange for rapid, yellow for cutting motion,
lime for tool changes, pink for macro maths, light blue for M commands, red for
spindle changes, green for G41/G42/G43/G44/G46 compensation and purple for
G40/G49 cancellation, and dark blue for flow or other non-motion execution.
It reads the words Trace ran (`effectiveCodeLine`), not comments, and while a cycle
plays it has the color of the move it is on.
The persistent semantic-marker legend includes these
playback-dot colours and meanings; an S word takes precedence over a companion
M word on a combined spindle block. A compact, axis-coloured bottom-of-view
readout shows the active tool position for every axis used anywhere in the
source program or in a file its Trace ran; axes remain visible once encountered and use `—` until a
position is resolved.

C appears in that readout only when one of them commands a C word.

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
  (`externalRun` of `externalRuns`), so a pass chosen there stays in the page. An editor's
  file is matched by path (`getReportUri`): a folder setting can be in other capitals.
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
  made in (`callLines`, from the Trace's call and return entries, also calls in another
  file), so an N block that calls a subprogram has its moves. Linking doesn't use `callLines`.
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
dot returns to true isometric. The free camera fits more than a corner does, so
`leaveIsoCorner` scales the zoom to keep the part's size on screen. While rotating, WebGL rotates one uploaded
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
without widening the view. Programs with no cutting moves fit everything. A part of any
size fills the view; a single place gets a view one unit wide. Zoom goes from 100% to a
view 0.001 units high, or less close where coordinates are large, because SVG holds them
in 32 bits and its marks would leave the path (`limitZoom`).

Nodes merge only when they also agree in depth, except above 4,000 label
points, where they merge by screen position and overlapping markers are thinned.
Above 2,000 rows, the full view is rebuilt 350 ms after a rotation ends.
Isometric scenes use a linear visibility scan instead of the path index.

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
colours, and other inspection state. Pressing **Dual View** again returns to the
saved per-program Plane selection.

Zoom is shared at one real-world scale: both panes use the larger projected fit
extent as their common basis, so equal zoom percentages represent equal units
per pixel. Panning is stored as X/Y/Z world-axis view offsets and projected
into each pane, so moving an axis in one pane moves that same axis in every pane
that displays it without incorrectly coupling unrelated axes. **Fit** clears
all three shared view offsets and restores 100% zoom. The dual-view toggle and
shared-axis selection are webview presentation state; the single-view Plane
remains the per-program saved Vision plane.

Labels, tool-change labels, and compass lettering retain their configured CSS
pixel sizes independently of the shared-world fit and zoom level.

`sizeViewer` gives each pane whole screen pixels and `getCanvasPixels` sizes every canvas
to them, at any display scaling: a stretched canvas has blurred, dimmer lines. Each pane
numbers its own nodes, so a pinned list also records its pane.

## What a crowded view leaves out

The path comes first: what is drawn on it makes room.

- Nodes within the merge distance of a group's first point join that group. A label
  names its first line and how many more there are, such as `L63 +3`. A tool change
  is named by its tool.
- `layoutPointLabels` puts a label below, above, right or left of its node, wherever it
  covers no other label, dot, WCS number or the compass, and leaves it out if there is no such
  place. Markers with a meaning choose first. With more than 45 labels in view each
  has one line, without the position.
- A plain dot shrinks with more than two others within 18 pixels, and is left out
  with seven (`thinCrowdedDots`). Zooming in brings it back, and its move can be
  pointed at and clicked all the same.
- Outside playback there is one direction arrow in a neighbourhood of 46 pixels, on
  the longest move there (`getArrowRows`).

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
of targets, merging and indexing.

Keep the work for a frame independent of the number of moves wherever possible,
and look after a change at a program of 20,000 lines or more:

- With WebGL, plain endpoints (no text, WCS number or marker meaning) are one
  instanced draw instead of an SVG circle each (`isPlainDot`, `entry.dots`).
  `getNodeAt` finds them for tooltips, pinning and clicks, as it finds SVG nodes.
  The Canvas renderer keeps SVG circles.
- Above 2,000 rows a zoom level's labels are built in slices of 8 ms. Until they
  are ready, the last labels for the same plane and options stay, scaled to keep
  their size on screen (`getBackgroundLabelEntry`). Smaller programs build them
  at once.
- A scene's path index is built when a click or the Canvas renderer first looks a
  row up. WebGL draws the whole path without it.
- A hover shows a merged node's first 24 entries, and how many there are. The
  pinned list adds the rest 200 at a time as it is scrolled.

A press on a merged node may start a drag; a click that doesn't move pins it.
The viewer keeps the arrow cursor, for aiming at nodes, and shows the move cursor
only while a drag is under way.
Canvas colours come from the theme, so a theme change redraws.

`getVisionSettingsSnapshot(document)` returns saved panel settings, effective options, the saved reference frame, and normalized macro initial values/overrides for File Settings. It does not build an execution trace or open the report.

The Offsets panel identifies **Using machine defaults**, **Using program
overrides**, or **Preview — not applied**. Input drafts are retained in the open
panel across profile refreshes, including before blur, until Apply saves them or
Reset to machine defaults discards them. They are not saved across panel closure.
Unavailable profiles replace the plot with a repair message and Open Profiles;
saved offsets and drafts are retained for recovery.
