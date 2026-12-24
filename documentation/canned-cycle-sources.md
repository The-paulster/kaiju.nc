# Canned cycle sources

Which canned cycles exist, what each control maker calls them, and what the manuals
say they do. For whoever adds a cycle to `MetaCannedCycles`; ownership and contracts
are in [Canned cycles](canned-cycles.md).

Collected on 2026-12-23. Sequences are paraphrased: check the manual before writing a
behaviour script. **Worked out** marks a number calculated here from the manual's rule,
not printed in the manual. A dash in a table means the cycle wasn't found in the manual
read, not that the control can't do it.

## Manuals

### Read from the maker's own site

| Maker | Manual |
| --- | --- |
| Haas | [Mill NGC operator's manual, 2022](https://haascnc.com/content/dam/haascnc/en/service/manual/operator/english---mill-ngc---operator's-manual---2022.pdf), [Lathe NGC operator's manual, 2022](https://haascnc.com/content/dam/haascnc/en/service/manual/operator/english---lathe-ngc---operator's-manual---2022.pdf) |
| Mitsubishi | M800/M80/E80/C80: [mill, IB-1501277-T](https://dl.mitsubishielectric.com/dl/fa/document/manual/cnc/ib1501277(eng)/ib1501277-1501278engt.pdf), [lathe, IB-1501275-U](https://dl.mitsubishielectric.com/dl/fa/document/manual/cnc/ib1501275(eng)/ib1501275-1501276engu.pdf) |
| Siemens | 840D sl/828D [Job Planning, 03/2013](https://cache.industry.siemens.com/dl/files/038/70265038/att_80019/v1/PGAsl_0313_en_en-US.pdf), [Cycles, 11/2006](https://cache.industry.siemens.com/dl/files/633/109443633/att_829767/v1/PGZ_1106_en.pdf), [ISO Milling, 04/2007](https://cache.industry.siemens.com/dl/files/188/28755188/att_27502/v1/PGM_0407_en.pdf), SINUMERIK ONE [NC programming, 07/2025](https://cache.industry.siemens.com/dl/files/089/109994089/att_1338998/v1/ONE_ncprogramming_progr_man_0725_en-US.pdf), 802D sl [Cylindrical grinding, 11/2012](https://cache.industry.siemens.com/dl/files/676/80964676/att_72961/v1/802Dsl_BPRS_1112_en_en-US.pdf), [Operate turning overview, 12/2021](https://static.dc.siemens.com/cnc4you/CNC-Downloads/ONE_Operate_Turning_offer_ov_1221_en-US.pdf) |
| Heidenhain | [TNC 640 machining cycles, 10/2022](https://content.heidenhain.de/doku/tnc_guide/pdf_files/TNC640/34059x-17/zyklen_bearbeitung/1303406-22.pdf), [CNC PILOT 640 (lathe), 12/2019](https://content.heidenhain.de/doku/dp_mp620/pdf/CP640/68894x-07/1079662-26.pdf), [TNC7 machining cycles, 09/2024](https://content.heidenhain.de/doku/tnc_guide/pdf_files/TNC7/81762x-19/zyklen_bearbeitung/1358775-23.pdf), [TNC 320 cycles, 12/2011](https://content.heidenhain.de/doku/tnc_guide/pdf_files/TNC320/340551-05/zyklen/679_220-21.pdf) (older cycles) |
| NUM | Flexium [programming, M00018EN-03](https://www.num.com/fileadmin/documents/Manuals/Flexium/M00018EN-03_Flexium_Programming_manual.pdf); Flexium+ [cylindrical grinding, M00049EN-01](https://www.num.com/fileadmin/documents/Manuals/FlexiumPlus/M00049EN-01_FlexiumPlus_Cylindrical_Grinding_Programming_manual.pdf), [surface grinding, M00050EN-00](https://www.num.com/fileadmin/documents/Manuals/FlexiumPlus/M00050EN-00_FlexiumPlus_Surface_Grinding_Programming_manual.pdf); NUMgear [hobbing, M00048EN-00](https://www.num.com/fileadmin/documents/Manuals/FlexiumPlus/M00048EN-00_FlexiumPlus_NUMgear_Hobbing_Instruction_manual.pdf), [shaping, M00063EN-00](https://www.num.com/fileadmin/documents/Manuals/FlexiumPlus/M00063EN-00_FlexiumPlus_NUMgear_Shaping_Instruction_manual.pdf), [threaded-wheel grinding, M00058EN-00](https://www.num.com/fileadmin/documents/Manuals/FlexiumPlus/M00058EN-00_FlexiumPlus_NUMgear_TWG_Instruction_manual.pdf); [NUMAFORM, 938678/A](https://www.num.com/fileadmin/documents/Manuals/NUM_CNC_7xx/programming/0101938678_a_NUMAFORM_Shape_and_Mould_Machining_Cycle_Programming.pdf); [polygon cutting, 938952/0](https://www.num.com/fileadmin/documents/Manuals/Series_1000_Specific/938952_NUM_1020_1040_1060_Polygon_Cutting_Manual.pdf) |
| Hurco | [WinMax Mill programming, 704-0116-501, 2015](https://global.hurco.com/media/Manuals/WinMax_Mill_Programming.pdf) |
| Centroid | [Mill G and M codes](https://www.centroidcnc.com/centroid_diy/downloads/centroid_G_and_M_codes.pdf), [Lathe G and M codes](https://www.centroidcnc.com/centroid_diy/downloads/centroid_lathe_G_and_M_codes.pdf) |
| Anilam | [6000i user's manual, 627785-21](https://heidenhain.us/acu-rite.com/pdf/anilam/ANILAM_6000i_Support/627785-21%20Ver%2002.pdf) |
| Beckhoff | [TwinCAT 3 CNC milling cycles, TF5293](https://download.beckhoff.com/download/Document/automation/twincat3/TF5293_tc3_cnc_cycles_millingbase_en.pdf) |
| Mach4 | [Mill](https://www.machsupport.com/wp-content/uploads/2014/05/Mach4%20Mill%20GCode%20Manual.pdf), [Lathe](https://www.machsupport.com/wp-content/uploads/2014/05/Mach4%20Lathe%20GCode%20Manual.pdf) |
| LinuxCNC | [G-code reference](https://linuxcnc.org/docs/html/gcode/g-code.html) |
| Tormach, grblHAL, MASSO | [Tormach](https://tormach.com/canned-cycles-reference), [grblHAL](https://github.com/grblHAL/core/wiki/Additional-G--and-M-codes), [MASSO](https://docs.masso.com.au/supported-g-codes) code lists |
| EMCO | [WinNC for FANUC 31i Turn](https://www.emco-world.com/fileadmin/pim/EMCO_WinNC_for_Fanuc31i_Turn_EN_1847_C_01.pdf), a training version of FANUC's cycles |

### Read from copies on other sites

Match the document number against your own copy before relying on a detail.

| Maker | Manual |
| --- | --- |
| FANUC | 0i-F mill B-64604EN-2/01, 0i-F lathe B-64604EN-1/01, 0i-F parameters B-64610EN/01, MANUAL GUIDE i B-63874EN/05, 30i/31i/32i-B common volume B-64484EN/03 (macros, subprograms, coordinates; no drilling cycles) |
| Mazak | Mazatrol Matrix EIA/ISO, H740PB0030E |
| Syntec | Mill programming manual 8.20, Lathe programming guide |
| NUM | 1020/1040/1050/1060 M operator manual, 938821/2 |
| Fagor | 8055 M examples manual, Ref. 0112; [8055 M/EN programming, Ref. 1402](https://dmscncrouters.com/wp-content/uploads/2016/05/Fagor-CNC-8055-Programming-Manual-English.pdf); [8055 T programming, soft V01.3x](https://aceronline.net/vufiqaq/2023/06/man_8055t_prg.pdf) |
| Haas, older lathes | [SL series, 96-8700 Rev L, 2005](https://web.mae.ufl.edu/designlab/TA/Manuals/Haas%20SL-10%20Operator%20Manual.pdf) |
| Acu-Rite | [3500i user's manual](https://archive.org/download/manualsonline-id-bab91939-15aa-45ca-bfbc-3d2b51687718/bab91939-15aa-45ca-bfbc-3d2b51687718.pdf) |
| Roland | MDX-40A NC code reference |

Pictures of the cycle pages, grouped by cycle type, are kept locally in
`private-references/canned-cycle-pages/index.html`. That folder isn't in git, because the manuals
belong to their makers.

KAIJU's own drawings of every cycle style found, each with its steps and the controls known to use it,
are in the Codex, in `codex/canned-cycles/library/`. The scripts that draw them are in `tools/cycle-pictures/`.

### Lists only

Okuma: code names from [Helman CNC's mill](https://www.helmancnc.com/okuma-mill-g-and-m-codes/)
and [lathe](https://www.helmancnc.com/okuma-lathe-g-and-m-codes/) lists. No Okuma manual was
read, so treat Okuma entries as pointers.

### Not read

A second search checked every manual above code by code. These could still hold cycles that aren't listed here:

- **Behind a login or closed to automatic reading:** Fagor 8060, 8065 and 8070, Allen-Bradley 9/Series, Okuma, OSAI,
  Traub, Acramatic, Milltronics.
- **Nothing usable found:** Mazak Smooth, Brother, GSK, Delta, Citizen, Bosch Rexroth MTX, Weihong, Selca, Fidia, D.Electron,
  UCCNC, PathPilot lathe. Mach3 Turn was found but not read.
- **Not searched:** Fadal, Dynapath, Bridgeport, Makino, Toshiba Tosnuc, Yasnac, Kitamura, ECS, KND, HNC, Biesse, Homag, Star,
  Hitachi Seiki, Mori Seiki, FANUC 15.
- **Named by the maker, motion not described:** Acramatic 2100 `G88` "Web Drill / Bore", Mazak Smooth Gear Milling, float reaming
  and orbit machining, Okuma keyway cycles `G190` and `G191`.

## Types of cycle

### Holes

| Type | FANUC | Haas | Mitsubishi | Mazak | Siemens | Heidenhain | Others |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Drill | G81 | G81 | G81 | G81 | CYCLE81 | 200 | G81 nearly everywhere |
| Drill, dwell | G82 | G82 | G82 | G82 | CYCLE82 | 203 | G82 nearly everywhere |
| Peck, full retract | G83 | G83 | G83 | G83 | CYCLE83 | 203, 205 | G83 nearly everywhere |
| Peck, chip break | G73 | G73 | G73 | G73 | CYCLE83 | 203, 205 | Anilam and Hurco BNC G87, NUM G87 with `EP` |
| Peck, wait instead of backing off | - | - | - | - | CYCLE83 | - | NUM G87 |
| Pecks that start softly each time | - | - | - | - | CYCLE830 | - | |
| Pecks that shrink | - | G73/G83 `I J K` | - | - | CYCLE83 | 203, 205 | Anilam G87 `I J K` |
| Slower near the bottom | - | - | - | G73, G82, G83 `I J` | - | - | |
| Centre to a diameter | - | - | - | - | - | 240 | |
| Deep hole, gun drill | - | - | - | - | - | 241 | |
| Tap | G84 | G84 | G84 | G84, G84.2 | CYCLE84, CYCLE840 | 206, 207 | Hurco BNC G88 |
| Tap, left hand | G74 | G74 | G74 | G74, G84.3 | CYCLE84 | 207 | Hurco ISNC G74 |
| Tap in pecks | G84/G74 with `Q` | - | G84/G74 with `Q` | - | - | 209 | Siemens ISO G84/G74; Okuma G272, G273 |
| Ream or bore, feed out | G85 | G85 | G85 | G85 | CYCLE85 | 201 | |
| Bore, stop, rapid out | G86 | G86 | G86 | G86 | - | - | Hurco ISNC G86 |
| Bore, orient, shift off | G76 | G76 | G76 | G75, G76 | CYCLE86 | 202 | Hurco BNC G86, NUM G86 |
| Bore, dwell, feed out | G89 | G89 | G89 | G89 | CYCLE89 | - | |
| Bore, stop, wait for the operator | G88 | - | G88 | G88 | CYCLE87, CYCLE88 | - | Hurco ISNC G88 |
| Back bore | G87 | G77 | G87 | G87 | - | 204 | Hurco ISNC, Syntec and Mach4 G87 |
| Back spot face | - | - | - | G77 | - | - | |
| Bore, then face the bottom by hand | - | - | - | - | - | - | NUM G88 |
| Chamfer the hole edge | - | - | G185 on lathes | G71.1, G72.1 | - | - | |
| Mill the hole in a helix | - | - | - | - | - | 208 | Beckhoff helical drill milling |
| Mill a thread | - | - | G187 | - | CYCLE70, CYCLE78 | 262 to 265, 267 | Anilam G181 |
| Punch tap: groove down, thread in a short turn, out along the groove | - | - | G84.5, G84.6, G84.8; left hand G74.5, G74.6, G74.8 | - | - | - | |
| Drill and thread in one helix | - | - | - | G130 | - | 265 | |
| Thread with a single-point tool | - | - | - | - | - | - | NUM G31 |
| Finish bore, tool backs up before it leaves | - | - | - | G75, G78, G79 | - | - | |

### Hole patterns

| Type | Haas | Mitsubishi | Mazak mill | Syntec | Siemens | Heidenhain | Fagor 8055 | Anilam | FANUC MANUAL GUIDE i |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Circle | G70 | G34 | G34.1 | G134 | HOLES2 | 220 | G63 | G79 | G1215 |
| Arc | G71 | G36 | G36 | G136 | HOLES2 | 220 | G64 | G79 | G1216, G1217 |
| Line | G72 | G35 | G35 | G135 | HOLES1 | - | G60 | - | G1211, G1212 |
| Grid | - | G37.1 | G37.1 | G137.1 | CYCLE801 | 221 | G62 | G179 | G1213 |
| Slanted grid | - | - | - | - | CYCLE801 | - | G62 | - | - |
| Rectangle or slanted outline | - | - | - | - | CYCLE801 | - | G61 | - | G1214 |
| Any points | - | - | - | - | CYCLE802 | - | - | - | G1210 |
| Data matrix code | - | - | - | - | - | 224 | - | - | - |

- Mazak lathes and mill-turns use G234.1, G235, G236 and G237.1 for the same patterns.
- Mitsubishi, Mazak and Syntec use the same words, so one implementation can serve all three.
- Standard FANUC G-code has no pattern cycle: `G91` with `K` repeats makes lines, and
  `G72.1`/`G72.2` copy a subprogram by rotating or shifting it (FANUC mill, 5.8).

### Milling

| Type | Codes |
| --- | --- |
| Circular pocket | Haas and Mach4 G12/G13, Mitsubishi G75 (one finishing circle), Anilam G77, Fagor G88, Siemens POCKET4, Heidenhain 252, Okuma G336/G337 |
| Rectangular pocket | Anilam G78, Fagor G87, NUM G45, Siemens POCKET3, Heidenhain 251 |
| Any-shape pocket | Haas G150, NUM G46, Fagor G66 to G68, Anilam G169, Siemens CYCLE63/64, Heidenhain 14 with 20 to 24 |
| What a bigger cutter left | Siemens CYCLE63, Heidenhain 22 and 272, Beckhoff SysMillContourResidual |
| Pilot holes for a pocket | Siemens CYCLE64, Heidenhain 21, NUM G46 `NU10`, Beckhoff SysMillContourPreDrilling |
| Adaptive clearing | Heidenhain 271 to 274 and 277 |
| Boss or stud | Siemens CYCLE76, 77, 79; Heidenhain 256, 257, 258; Beckhoff spigot cycles |
| Boss of any shape | Siemens CYCLE63, FANUC MANUAL GUIDE i G1080 to G1083, Beckhoff SysMillContourSpigot |
| Outline | Siemens CYCLE72, Heidenhain 25, 270 and 276 (3D), Anilam G175, FANUC MANUAL GUIDE i G1060 to G1071 |
| Cylinder surface | Heidenhain 27, 28, 29, 39; FANUC MANUAL GUIDE i `ZC` and `XA` planes |
| Gears | Heidenhain 285 with 286 (hobbing) or 287 (skiving), 880; Mazak and Mitsubishi G114.3, FANUC G81.4 hobbing mode; NUMgear hobbing, shaping and threaded-wheel grinding |
| Surfaces | Heidenhain 231 (four corners, older controls), NUM NUMAFORM H6060.7 and H7070.8, Hurco 3D Mold and Swept Surface |
| Broaching a keyway | Haas G156, mill and lathe |
| Turning on a mill | Heidenhain 291, 292 |
| Slot | Siemens SLOT1, SLOT2, CYCLE899; Heidenhain 253, 254, 275 |
| Face | Siemens CYCLE61, Heidenhain 232 and 233, Anilam G170 |
| Engraving | Haas G47, Siemens CYCLE60, Heidenhain 225, Anilam G190 |

### Turning

| Type | FANUC (system A) | Siemens | Heidenhain CNC PILOT | Okuma | Others |
| --- | --- | --- | --- | --- | --- |
| One box pass | G90 | - | - | - | |
| One thread pass | G92 | - | G32, G33 | G31, G32, G33 | |
| One facing pass | G94 | - | - | - | |
| Rough out a plain corner | - | CYCLE951 | G81, G82 | - | |
| Rough a contour along Z | G71 | CYCLE95 | G810 | G85 | LinuxCNC G71 |
| Rough a contour along X | G72 | CYCLE95 | G820 | G85 with G82 | LinuxCNC G72 |
| Repeat the contour shape | G73 | - | G83, G830 | G86 | |
| Finish the contour | G70 | CYCLE95 | G890 | G87 | LinuxCNC G70 |
| Face groove or peck | G74 | CYCLE930 | G860, G866 | G74 | |
| Diameter groove, cut off | G75 | CYCLE930, CYCLE92 | G860, G866 | G73 | |
| Turn with a groove tool | - | CYCLE952 | G869 | - | FANUC MANUAL GUIDE i G1130 to G1138 |
| Thread in passes | G76 | CYCLE99 | G31 | G71, G72 | LinuxCNC G76 |
| Chain of threads | - | CYCLE98 | - | G88 | |
| Undercut | - | CYCLE940 | G85 | - | |
| Thread along a shape | - | - | G31 | - | Heidenhain TNC 640 830 |
| Turn with the tool tilting | - | - | - | - | Heidenhain TNC 640 882, 883 |
| Drill, tap, bore on the face | G83, G84, G85 | CYCLE81 to 89 | G71, G73, G74 | G181 to G189 | Haas G81 to G86 and G89 |
| Drill, tap, bore on the side | G87, G88, G89 | CYCLE81 to 89 | G71, G73, G74 | G181 to G189 | Haas G241 to G249 |

More lathe motions, each with a page in the Codex:

| Type | Codes |
| --- | --- |
| Thread on the face | Fagor G87, NUM G33 with `EA90`, Siemens CYCLE99 as "face thread" |
| Two tools on one thread | Mitsubishi G76.2 |
| Recut an old thread | Fagor G86 with `K W`, NUM G33 with `EZ EX EC` |
| Slots around the part, on the side or the face | Fagor G62, G63 |
| Spiral slot | Heidenhain CNC PILOT helical slot milling |
| Flats while the part keeps turning | FANUC, Mazak and Mitsubishi G51.2, NUM polygon cutting (turned); Haas SL G77 (milled) |
| Two turrets at once | Mitsubishi G15, FANUC G68, Mazak balanced cutting, Siemens CYCLE952 |
| Feeding in tiny steps to break the chip | Mitsubishi G08.5 |

Haas, Centroid, Mach4 and Mazak lathes use the FANUC system A numbers for G70 to G76, G90, G92 and G94.

### Grinding and dressing

| Type | FANUC mill | FANUC lathe | Heidenhain | Siemens | NUM Flexium+ |
| --- | --- | --- | --- | --- | --- |
| Move in at each end | G75, G79 | G71 | 1041 with 1051 | CYCLE4071, 4075, 4079; 802D CYCLE415 | G206, G207, G220 with `EC1` |
| Same, stopped by a gauge | G77 | G72 | - | CYCLE4072, 4077; 802D CYCLE415 | - |
| Move in while crossing | G78 | G73 | - | CYCLE4073, 4078 | G206, G207, G220 with `EC0` |
| Same, stopped by a gauge | - | G74 | - | CYCLE4074 | - |
| Up-and-down stroke on top of other moves | - | - | 1000 to 1002 | - | - |
| Bore or cylinder, slow or fast stroke | - | - | 1021, 1022 | - | - |
| Along a shape | - | - | 1025 | - | G208, G209 |
| Shaft, straight in | - | - | - | 802D CYCLE410 | G200, G201 |
| Shaft, plunges side by side | - | - | - | 802D CYCLE411 | G200 with `EZ` |
| Shaft, in with a side-to-side stroke | - | - | 1042, 1053 | 802D CYCLE410, 411 | G204, G205 |
| Diameter and shoulder with an angled wheel | - | - | - | 802D CYCLE413, 451 | G202, G203 |
| Shoulder | - | - | 1041 with 1051 | 802D CYCLE412, 452 | G212 to G215 |
| Taper | - | - | - | 802D CYCLE405 | G210, G211 |
| Corner radius, alone or with diameter and shoulder | - | - | - | 802D CYCLE414 | G216, G217 |
| Flat face with a sideways step | - | - | - | - | G222 |
| Dress the wheel | `L` in the cycles above | - | 1010 to 1012, 1015 to 1018 | CYCLE495; 802D CYCLE416, 430 | G240, G245 |

FANUC mill p. 98-109, FANUC lathe p. 121-128, Heidenhain TNC 640 p. 694-750. On FANUC these
codes are for grinding machines. The lathe numbers are for code systems A and B; system C is one higher.

## FANUC lathe code systems

The same cycles have different numbers in FANUC's three code systems (FANUC lathe, G-code
list). The behaviour is one entry; only the binding changes.

| Cycle | System A | System B | System C |
| --- | --- | --- | --- |
| Box turning | G90 | G77 | G20 |
| Single threading | G92 | G78 | G21 |
| Box facing | G94 | G79 | G24 |
| Finishing | G70 | G70 | G72 |
| Roughing along Z | G71 | G71 | G73 |
| Roughing along X | G72 | G72 | G74 |
| Pattern repeating | G73 | G73 | G75 |
| Face peck | G74 | G74 | G76 |
| Diameter peck | G75 | G75 | G77 |
| Threading in passes | G76 | G76 | G78 |

- Syntec lathes use the system C numbers.
- Mitsubishi supports several code lists, with `G77`/`G78`/`G79` or `G90`/`G92`/`G94`.
- Mitsubishi mills with turning use `G174` box turning, `G175` threading and `G176` facing.
- Mazak mills with turning add 200: `G290`, `G292`, `G294`, and `G270` to `G276`.

## How the words differ

| Control | Depth | Retract plane | Peck | Dwell at the bottom | Repeats |
| --- | --- | --- | --- | --- | --- |
| FANUC | Z | R | Q | P, milliseconds | K |
| Haas | Z | R | Q, or I J K | P, seconds | L |
| Mitsubishi | Z | R | Q | P, decimals ignored | L |
| Mazak | Z | R | Q | P, time or spindle turns | L; K for lathe `G87` to `G89` |
| Hurco ISNC | Z | R | Q | P: `P5` is 5 ms, `P5.` is 5 s | K or L |
| Syntec | Z | R | Q | P, seconds | K |
| Centroid | Z | R | Q | P, seconds | K |
| Mach4 | Z | R | Q | P, seconds | L |
| Fagor 8055 | **I** | **Z** | I, with J | K | N |
| Anilam | Z | R | I | D, seconds | - |

- Hurco BNC `G83` uses three unsigned, incremental Z words: total depth, first peck, other pecks.
- Anilam `P` is the final return height, not a dwell. Its `G83` pecks are evened out so they're all equal.
- Centroid sets the retract in the program: `G10 P73 R.1` for `G73`, `G10 P83 R.05` for `G83`.
- Siemens cycles take a list of values in brackets, and Heidenhain cycles take numbered Q parameters.
- LinuxCNC `G83` re-enters 0.254 mm (0.010 in) above the last depth; Anilam `G83` uses 0.02 in.

## Peck variants

| Variant | Rule | Source |
| --- | --- | --- |
| Constant | Each peck is Q | FANUC G73, G83 |
| Shrinking | First I, then J less each time, never under K | Haas G73/G83, Anilam G87 |
| Shrinking by amount or factor | A decrement, or a factor when negative | Siemens CYCLE83 |
| Shrinking with a floor | Decrement Q212, floor Q205 | Heidenhain 203, 205 |
| Chip break, with a full retract every so often | Pecks of Q, full retract after K of depth | Haas G73 with K and Q; Anilam G87 `U` |
| Slow finish | Last I of depth at J percent of the feed | Mazak G73, G82, G83 |
| Evened out | Number of pecks rounded up, all equal | Anilam G83 |

Haas examples and settings: mill manual p. 350-351 and 359-360. Setting 22 is the clearance;
Setting 52 lifts the `G83` retract above R.

## Threading infeed variants

| Variant | Source |
| --- | --- |
| Equal chip area: depth is first cut x sqrt(n) | FANUC G76, Mitsubishi G76, Haas G76 `P1`, Mach4 `K0`, Siemens CYCLE99, CNC PILOT types 0 and 4 |
| Equal depth each pass | FANUC Series 10/11 format `P3`, Haas `P3`, Mach4 `K2`, Siemens CYCLE99, CNC PILOT types 1, 3 and 5 |
| Alternate flanks, equal area | FANUC Series 10/11 format `P2`, Haas `P2`, Mach4 `K1`, MANUAL GUIDE i `STAG.A` |
| Alternate flanks, equal depth | FANUC Series 10/11 format `P4` (lathe p. 275), Haas `P4`, Mach4 `K3`, MANUAL GUIDE i `STAG.D` |
| Straight in, both edges | FANUC, Mitsubishi and Haas with angle 0, LinuxCNC `Q0`, MANUAL GUIDE i `BOTH.A`, `BOTH.D` |
| Adjustable: 1.0 is equal depth, 2.0 is equal area | LinuxCNC G76 `R` |
| Last cut split into 1/2, 1/4, 1/8, 1/8 | CNC PILOT types 2 and 6 |

## How a roughing cycle finds its contour

| Control | How |
| --- | --- |
| FANUC, Haas, Mitsubishi, Mazak, Centroid | `P` and `Q` name the first and last N block, right after the cycle |
| Okuma | A name after `N`, with the shape between `G81` (or `G82`) and `G80` |
| LinuxCNC | A subroutine number in `Q` |
| Siemens | A contour or subprogram name |

## NUM cycle words

From the Flexium programming manual, p. 210-250.

| Word | Meaning |
| --- | --- |
| `ER` | Height it rapids to and returns to |
| `EH` | Height where the feed starts |
| `EF` | Wait, or the feed out in `G85` |
| `ES` | Number of equal pecks or passes |
| `EP` | How far it backs off after a peck; in `G86`, the shift off the wall |

## Rules shared by FANUC drilling cycles

FANUC mill p. 38-41.

- Order: position, rapid to R, machine the hole, act at the bottom, return to R,
  rapid to the initial level (`G98` only).
- The initial level doesn't change while `G99` is active.
- `K` repeats apply to their own block only, 0 to 9999, whole numbers. They need
  `G91` to step along; in `G90` they drill the same hole again. Haas and Mitsubishi
  mills use `L`.
- A block without X, Y, Z, R or another axis drills nothing.
- `Q` is shared: the peck depth of `G73`/`G83` is also the shift of `G76`/`G87`.
- An M code in the block runs once, at the first positioning move.
- The drilling axis is always Z unless parameter 5101 bit 0 is set. With it set,
  `G18` drills along Y and `G19` along X.
- `G80` clears R, Z and the other drilling data.

FANUC mill p. 71 has a full program with 13 holes, `G98`/`G99` changes and `G91 ... K2`.

## Mill cycles in detail

### Back boring: FANUC `G87`, Haas `G77`

FANUC mill p. 65-66; Haas mill p. 353-355. Mitsubishi and Hurco ISNC also use `G87`.

1. Position in X/Y at the initial level and stop the spindle at its fixed angle.
2. Shift by Q, away from the tool tip.
3. Rapid down to R, which is **below** the part.
4. Shift back by Q and start the spindle.
5. Feed **up** to Z.
6. Stop at the fixed angle and shift by Q. The figure shows the P dwell at Z.
7. Rapid up to the initial level, shift back, start the spindle.

- `G99` isn't used. Haas always returns to the initial level.
- Shift direction: FANUC parameter 5148, Haas Setting 27. Haas can use `I`/`J` instead of Q.
- R is below Z, so the engine's "Z must be below R" check must not apply.
- Example, Haas O60077: `G77 Z-1. R-1.6 Q0.1 F10.` on a 1 in thick part.

### Hole pattern examples

A drilling cycle must be active. The pattern only supplies positions, with rapids between them.

- Haas (mill p. 348-349): `I` radius or spacing, `J` start angle, `K` angle step (`G71`), `L` holes.
  Circles centre on the current position. Start the cycle with `L0` so nothing is drilled there.
- Mitsubishi (mill p. 430-433): `X Y` centre or start, `I` radius or spacing, `J` angle, `K` holes;
  `P` is the angle step in `G36` and the X count in `G37.1`. Negative `K` in `G34` goes clockwise.
  `J` without a decimal point is in 0.001 degrees.
- Angles run counterclockwise from +X in both.
- Example, Haas O60701: `G81 G98 Z-1. R0.1 F15. L0`, then `G70 I5. J15. L12`.
  Worked out: first holes at X4.8296 Y1.2941 and X3.5355 Y3.5355.
- Example, Mitsubishi p. 430: `G90 G34 X200. Y100. I100. J20. K6`.
  Worked out: first hole X293.969 Y134.202, last X276.604 Y35.721.

### Circular pocket: Haas `G12` (CW), `G13` (CCW)

Haas mill p. 320-322.

- One pass: `I` is the finished radius. Several passes: `I` first radius, `Q` stepover,
  `K` finished radius.
- `L` with `G91` repeats at deeper Z.
- Cutter compensation is built in and needs a `D`. `D0` programs the tool centre.
- Starts at the circle's centre. Examples O60121 and O60131.
- The text doesn't give the lead-in and lead-out arcs, so those need a machine or a better figure.

## Lathe single-pass cycles, G-code system A

FANUC lathe p. 34-50; Haas lathe p. 354-355.

| Move | `G90` turning | `G92` threading | `G94` facing |
| --- | --- | --- | --- |
| 1 | Rapid to X | Rapid to X | Rapid to Z |
| 2 | Feed to Z | Thread to Z, with a chamfer at the end | Feed to X |
| 3 | **Feed** back to start X | **Rapid** back to start X | **Feed** back to start Z |
| 4 | Rapid to start Z | Rapid to start Z | Rapid to start X |

- `R` is the taper, a radius value, added to the end point at move 1. Haas uses `I`.
- `G92` `F` is the lead. `Q` shifts the start angle in 0.001°, without a decimal point.
- Modal: a following block with only `X` repeats the cycle at the new diameter.
  X/U, Z/W and R are shared by all three codes.
- In this mode, a block with no move also runs the cycle again (p. 49).
- Any other group 01 code cancels it.
- Chamfer length is parameter 5130 in tenths of the lead; the angle is parameter 5131, where 0 means 45°.
- Example, p. 49: `G90 U-8. W-66. F0.4`, then `U-16.`, `U-24.`, `U-32.`

In systems B and C, `G90` is absolute positioning, so this behaviour must be tied to system A.

## Lathe drilling cycles

FANUC lathe p. 90-102.

| Face, along Z | Side, along X | Cycle |
| --- | --- | --- |
| `G83` | `G87` | Drill or peck drill |
| `G84` | `G88` | Tap |
| `G85` | `G89` | Bore; returns to R at **twice** the feed |

- Without `Q` it's plain drilling. With `Q`, parameter 5101 bit 2 chooses:
  0 is chip-break pecks (retract 5114), 1 is full retract (clearance 5115).
- So lathe `G83` can behave like mill `G73`. `G83.5` and `G83.6` choose explicitly.
- `Q` is written without a decimal point (`Q5000`) and must be in each block that pecks.
- `R` is a radius value, measured from the initial level in the manual's example (`R-5.0`).
- `K` is a whole number of repeats, 0 to 9999, so `K3` is right without a decimal point.
- System A always returns to the initial level; `G98`/`G99` are feed modes there.
- The M code for C-axis clamping comes from parameter 5110, with a dwell from 5111.
- Example, p. 95: `G0 X50. C0.`, `G83 Z-40. R-5. Q5000 F5. M31`, then `C90. Q5000 M31`.

Haas (lathe p. 347, 383 on) uses `G83` with `I J K` pecks and `L` repeats, and has its own
side cycles, `G241` to `G249`, where R and X are diameters.

## Lathe multiple repetitive cycles

FANUC lathe p. 51-89. In the two-block form, the block with `P` and `Q` (or an axis for
`G74` to `G76`) does the cutting. The other only sets values that stay in effect.

### `G71` roughing, `G72` facing

FANUC lathe p. 52-69; Haas lathe p. 327-329.

- First block: `U` depth of cut (`W` in `G72`) and `R` escape. Both are radius values.
- Second block: `P`/`Q` contour, `U` (diameter) and `W` finishing stock, `F S T`.
- Each pass: move in by the depth of cut, feed along Z, leave at 45° by the escape
  amount, rapid back. Then one pass along the contour with the stock left on.
- `G0` or `G1` in the `P` block decides whether the move in is rapid or feed.
- F, S and T inside the contour are ignored here and used by `G70`.
- Type I: the `P` block names X only, and the contour must be monotonic in both axes.
- Type II: the `P` block names X and Z (`W0` counts). Pockets are allowed, Z must
  still be monotonic, and passes follow the contour instead of leaving at 45°.
- Alarms: PS0064 and PS0329 not monotonic, PS0065 no `G0`/`G1` in the `P` block,
  PS0325 X doesn't move in the `P` block, or `G41`/`G42` inside the contour.
- One-block form (Haas): `D` is the depth of cut; `I` and `K` are extra roughing stock.
- Less than one depth of cut left over is cut as a thinner layer (Mitsubishi lathe p. 387), and a layer that lands on a
  flat goes on along it to the wall (Mitsubishi's figure, p. 402).
- Mitsubishi lathe p. 386-403, as delivered: the layers start above the shape's first point, level with its last one
  (parameter 1271 bit 5 at 0); the shape decides the side of the stock (1273 bit 2 at 0); `H0` leaves hollows for the
  last pass, and `H1` follows the shape after every layer and pulls away along Z (1272 bit 0 at 0).
- Example, `G72` and `G70`: FANUC lathe p. 76.

### `G73` pattern repeating

FANUC lathe p. 70-73; Haas lathe p. 333.

- First block: `U` and `W` total shift, `R` number of passes. Haas: `I`, `K`, `D`.
- Cuts the whole contour each pass, shifted a little less each time.
- Example, p. 77: `G73 U14. W14. R3`, then `G73 P014 Q019 U4. W2. F0.3 S0180`.
  Worked out: passes shifted by 16, 9 and 2 mm. Even steps over R-1 are inferred
  from the figure and from Haas describing `I` as first cut to last.

### `G74` face pecking, `G75` groove pecking

FANUC lathe p. 78-81; Haas lathe p. 335 on.

- First block: `R` return amount. Second: `X Z`, `P` step in X, `Q` step in Z, `R` relief, `F`.
- Peck and return until the end depth, move away by the relief, rapid back, step over, repeat.
- `P` and `Q` have no decimal point and are radius values.
- Without X and P, `G74` is plain peck drilling. Without Z and Q, `G75` is a cut-off. The sign of the relief is then the
  way it goes: plus is X+ in `G74` and Z+ in `G75` (FANUC p. 78, 80; Mazak p. 14-22, 14-25).
- Haas examples O60741, O60742, O60751 and O60752.

### `G76` threading

FANUC lathe p. 82-87; Mitsubishi lathe p. 416-420; Haas lathe p. 341-344.

- First block: `P` is finishing passes, chamfer in tenths of the lead, and tool angle, two
  digits each. `Q` is the smallest cut and `R` the finishing allowance.
- Second block: `X Z` end point, `R` taper, `P` thread height, `Q` first cut, `F` lead.
- `P` and `Q` have no decimal point and are radius values. FANUC allows angles 80, 60, 55, 30, 29 and 0.
- Depth after pass n is first cut × √n, never less than the smallest cut per pass, down to
  the thread height minus the finishing allowance. The finishing passes take the rest.
- Each pass starts further along Z, toward the thread, by its depth times the tangent of half the angle (Mitsubishi
  p. 416-420, Mazak p. 14-27, Syntec p. 103). The finishing passes stay where the last roughing pass was and go
  straight in (FANUC fig. 4.2.7 (b), p. 83, and the same three).
- Mitsubishi draws the same √n rule. Haas states it as `D*sqrt(N)`.
- Example, p. 87: `G76 P011060 Q100 R200`, then `G76 X60.64 Z25.0 P3680 Q1800 F6.0`.
  Worked out: depths 1.8, 2.546, 3.118 and 3.48, then 3.68; diameters 64.4, 62.908,
  61.764, 61.04 and 60.64. The last agrees with the programmed X.
- Haas is one block: `K` height, `D` first cut, `A` angle, `P1` to `P4` infeed style.
  Example O60761: `G76 X0.913 Z-0.85 K0.042 D0.0115 F0.0714`.
  Worked out: 14 passes if Setting 86 is 0.

## Same code, different cycle

| Code | Meanings |
| --- | --- |
| `G70`, `G71`, `G72` | FANUC lathe roughing and finishing; Haas mill hole patterns; LinuxCNC roughing with a subroutine; inch and metric on Anilam, Syntec and FANUC system C (`G70`, `G71`) |
| `G73` | Mill chip-break pecks; lathe pattern repeating; Fagor pattern rotation; Anilam draft pocket |
| `G76` | Mill fine boring; lathe threading; Anilam hole milling; Okuma lathe rounding |
| `G77` | Haas mill back boring; Mazak mill back spot facing; FANUC system B turning; Anilam circular pocket |
| `G79` | FANUC system B facing; Mazak mill boring; Anilam bolt circle; Fagor change of cycle values |
| `G81` to `G87` | Mill drilling and boring; on Okuma lathes, contour definition, roughing and finishing |
| `G83` | Mill full-retract pecks; on FANUC lathes the peck style is a parameter |
| `G87` | FANUC back boring; NUM, Anilam and Hurco BNC chip break; Fagor rectangular pocket; lathe side drilling |
| `G88` | FANUC manual boring; Hurco BNC rigid tapping; Fagor circular pocket; NUM bore and face by hand; lathe side tapping |
| `G34`, `G35`, `G36` | Mitsubishi and Mazak mill patterns; FANUC lathe threading |
| `G81` | Drilling; hobbing on FANUC mills set up for gears; Fagor lathe corner roughing |
| `G181` | Okuma lathe drilling; Anilam thread milling |
| `G187` | Mitsubishi thread milling; Haas accuracy control |

LinuxCNC accepts `G87` and `G88` but doesn't implement them, and calls its own `G71`/`G72` fragile.

## Machine settings the cycles need

| Setting | FANUC parameter | Haas |
| --- | --- | --- |
| Chip-break retract | 5114 | Setting 22 |
| Peck clearance | 5115 | Setting 22 |
| Lathe `G83`/`G87` peck style | 5101 bit 2 | |
| Shift direction for `G76`/`G87` | 5148 | Setting 27 |
| Thread chamfer length and angle | 5130, 5131 | Settings 95, 96 |
| `G71`/`G72` depth and escape | 5132, 5133 | |
| `G73` shift and passes | 5135, 5136, 5137 | |
| `G74`/`G75` return amount | 5139 | Setting 22 |
| `G76` smallest cut, allowance, finishing passes, angle | 5140, 5141, 5142, 5143 | Settings 99, 86 |

## Not built yet in KAIJU

Compared with the FANUC, Haas and Mitsubishi manuals:

- The shifts by `Q` in `G76` and `G87`, whose direction is a machine setting.
- Mitsubishi's dwell at the bottom in `G73` and `G86` (mill p. 360, the table of cycles).
- Drilling along Y or X in `G18`/`G19`, with FANUC parameter 5101 bit 0 on.
- Tapping in pecks on a mill (`G84` with `Q`), and pocket cycles.

## Still open

- `G53` inside a drilling cycle. None of these manuals settles it; FANUC's common volume,
  B-64604EN, should.
- Whether the sqrt(n) sequence of `G76` carries on after a pass held at the smallest cut.
- The lathe manuals of Siemens (ISO turning) and Tormach: neither could be downloaded.
- Mach4's lathe `R`: its word list calls it a distance (p. 39), and every example uses it as a place (p. 41). KAIJU takes a place.
- Fagor `G66`, `G68` and `G69`, whose shape is named with `S` and `E` and can hold Fagor's own `G36`, `G39`, `G08` and `G09`; LinuxCNC `G70`
  to `G72`, whose shape is a subroutine; and NUM's cycles, whose words have two letters. KAIJU has no card for these, nor for
  Mitsubishi `G76.2`, `G185` and `G187` and Haas `G77`. Each has a Codex page that says why.
- Okuma's cycle words, from an Okuma manual.
- How NUM `G89` comes out: the steps say rapid (Flexium p. 233), the table on p. 241 says feed.
