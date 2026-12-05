%
O9008 (KAIJU SAFETY ALERTS - LIMITS FROM THE MACHINE PROFILE)
(/ EDITOR DEMO ONLY - INTENTIONAL WARNINGS - DO NOT RUN ON A MACHINE)
(/ This example brings its own machine: KAIJU safety example lathe.)
(/ The bottom bar shows it while this file is open. Your other programs)
(/ keep your current machine, and a copy saved elsewhere uses yours too.)
(/ The limits on its Safety tab:)
(/   Tool change: minimum Z100 in work coordinates.)
(/   Maximum cutting feed: 500 mm/min.)
(/   Spindle warning RPM: 3000. The machine cap is 4000 RPM.)
(/   Constant surface speed needs a programmed RPM limit, G50 S.)
(/   Cuts are checked for a stopped main spindle and live tool.)
(/ Open the Problems panel: each section has one yellow warning.)
(/ KAIJU Quick Toggles > Safety Alerts turns them all off and on.)

(- 1 - TOOL CHANGE TOO CLOSE TO THE PART)
G21 G18 G40 G99
G00 X200.000 Z150.000
T0101
G00 X60.000 Z50.000
T0202
(/ T0101 indexes at Z150, clear of the minimum. T0202 indexes at Z50.)
(/ Fix: retract first, such as G00 Z150.000 before T0202.)

(- 2 - CONSTANT SURFACE SPEED WITHOUT AN RPM LIMIT)
G96 S150 M03
G50 S3500
(/ The spindle runs in CSS before G50 S3500 sets a limit.)
(/ Fix: move G50 S3500 above G96 S150 M03.)

(- 3 - CSS SPEED ABOVE THE WARNING RPM)
G00 X40.000 Z2.000
G01 Z0.000 F0.100
G01 X10.000
(/ Facing to X10 at 150 m/min needs 4775 RPM; G50 S3500 caps it at 3500.)
(/ That is still above the 3000 RPM warning. Fix: G50 S3000.)

(- 4 - CUTTING FEED ABOVE THE LIMIT)
G00 X40.000 Z2.000
G97 S2000 M03
G01 Z-20.000 F0.300
(/ 0.3 mm/rev at 2000 RPM is 600 mm/min, above the 500 mm/min limit.)
(/ Fix: F0.250 is 500 mm/min.)

(- 5 - FIXED SPINDLE SPEED ABOVE THE WARNING RPM)
G00 X40.000 Z2.000
S3600 M03
G01 Z-10.000 F0.100
(/ S3600 is checked as programmed, before the 4000 RPM cap.)
(/ Fix: S3000 or less.)

(- 6 - CUTTING WITH THE MAIN SPINDLE STOPPED)
M05
G01 Z-15.000 F0.100
(/ M05 stops the spindle and the next feed move cuts anyway.)
(/ Fix: restart the spindle, or retract with G00 instead.)

(- 7 - CUTTING WITH THE LIVE TOOL STOPPED)
G00 X200.000 Z150.000
T0303
G98
G00 X40.000 Z2.000
M13 S1500
G01 X30.000 F100.000
M15
G01 X20.000
(/ T0303 indexes at Z150, clear of the minimum.)
(/ M13 starts the live tool and the first cut is fine. M15 stops it.)
(/ Fix: cut before M15, or start the live tool again.)

G00 X200.000 Z150.000
M30
%
