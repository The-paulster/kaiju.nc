# KAIJU.NC Japanese glossary

The words every Japanese translation in KAIJU.NC uses, so one idea gets one
name in every feature. Not shipped in the extension (see `.vscodeignore`).
Update it when a reviewer prefers a different word, then follow it everywhere.

## House style

- Messages, notes and explanations: polite form (です・ます), ending in 「。」.
- Buttons, menu items, labels, column heads and options: short noun phrases,
  no final 「。」. Commands read as actions (「…を開く」, 「…を切り替え」).
- Keep half-width digits, units (mm, mm/min, RPM, °), and ASCII punctuation
  inside code. Use full-width 「（）」 around Japanese text and half-width
  `()` around codes, as in 「早送り (G00)」.
- Keep a half-width space between a Latin word and Japanese only where VS Code
  does (「KAIJU Vision を開く」); no space between digits and Japanese counters.
- Never translate: G/M/T/S/F/H/D/N/O words and numbers, macro variables (#100),
  GOTO, WHILE, DO, END, IF, THEN, ELSE, axis letters, setting IDs
  (`kaijuNC.…`), command IDs, file names, controller and machine maker names
  (FANUC, Mitsubishi, DMG MORI, Okuma, …), placeholders such as `{0}` or `{count}`,
  anything in `backticks`, codicons such as `$(tools)`, and link targets.
- Feature names stay in English as brand names: KAIJU.NC, KAIJU Sense, Vision,
  Chronoblade, Codex, Coil, Alias, Alert, Trace, Decomposition, Orphan Killer,
  Rangefinder, Reconstructor, Warpaint, N Map, Macro Hunter, Quick Toggles.
  Their descriptions are translated.
- Never put Japanese into text that becomes part of a G-code program
  (inserted code, Decomposition output, formatter output, comments KAIJU
  writes into a program): controllers may reject it.

## Machining and G-code terms (FANUC / JIS usage)

| English | Japanese |
| --- | --- |
| G-code / program | Gコード / プログラム |
| block | ブロック |
| sequence number (N) | シーケンス番号 |
| program number (O) | プログラム番号 |
| rapid / rapid traverse (G00) | 早送り |
| linear interpolation / feed (G01) | 直線補間 / 切削送り |
| circular interpolation, arc (G02/G03) | 円弧補間, 円弧 |
| clockwise / counterclockwise | 時計回り / 反時計回り |
| helical interpolation, helix | ヘリカル補間, ヘリカル |
| spiral | スパイラル |
| dwell | ドウェル |
| feed rate | 送り速度 |
| feed per minute / per revolution | 毎分送り / 毎回転送り |
| spindle speed / RPM | 主軸回転数 |
| constant surface speed (CSS) | 周速一定制御 |
| spindle speed limit | 主軸最高回転数制限 |
| plane selection | 平面選択 |
| absolute / incremental | アブソリュート / インクリメンタル |
| inch / metric | インチ / メトリック |
| work coordinate system / work offset | ワーク座標系 / ワークオフセット |
| machine coordinate system | 機械座標系 |
| tool length compensation | 工具長補正 |
| cutter (tool radius) compensation | 工具径補正 |
| tool nose radius compensation | 刃先R補正 |
| canned cycle | 固定サイクル |
| drilling cycle / peck drilling | ドリルサイクル / ペックドリル |
| tapping | タッピング |
| return level (initial / R point) | 復帰点（イニシャル点 / R点） |
| modal / modal state | モーダル / モーダル状態 |
| modal group | モーダルグループ |
| macro / macro variable | マクロ / マクロ変数 |
| custom macro | カスタムマクロ |
| local / common / system variable | ローカル変数 / コモン変数 / システム変数 |
| subprogram / call / return | サブプログラム / 呼び出し / 復帰 |
| optional block skip (block delete) | オプショナルブロックスキップ |
| optional stop | オプショナルストップ |
| tool change | 工具交換 |
| turret / station | タレット / ステーション |
| live tool / driven tool | 回転工具 |
| C axis / polar coordinate interpolation | C軸 / 極座標補間 |
| cylindrical interpolation | 円筒補間 |
| polar coordinates | 極座標指令 |
| mill / lathe / mill-turn | マシニング（ミル） / 旋盤 / 複合加工機 |
| diameter / radius programming | 直径指定 / 半径指定 |
| coolant | クーラント |
| cutting time / cycle time | 切削時間 / サイクルタイム |
| toolpath | 工具経路 |
| chord / tolerance | 弦 / 許容差 |
| stock | 素材 |
| controller / control | NC装置 |
| machine (profile) | 機械（プロファイル） |
| alias | エイリアス |
| alarm / warning / error | アラーム / 警告 / エラー |
| execution trace | 実行トレース |
| occurrence (one pass through a line) | 実行回 |
| program end (M30) | プログラム終了 |

## General UI words

| English | Japanese |
| --- | --- |
| Settings | 設定 |
| Open / Close | 開く / 閉じる |
| Show / Hide | 表示 / 非表示 |
| On / Off | オン / オフ |
| Enable / Disable | 有効にする / 無効にする |
| Reset | リセット |
| Insert | 挿入 |
| Apply / Save | 適用 / 保存 |
| Copy / Paste / Export / Import | コピー / 貼り付け / エクスポート / インポート |
| Edit / Add / Remove / Delete | 編集 / 追加 / 削除 / 削除 |
| Default | 既定 |
| Unknown | 不明 |
| Current | 現在の |
| Selection | 選択範囲 |
| Line | 行 |
| Total | 合計 |
| Distance | 距離 |
| Time | 時間 |

## From YGM-ES (tooling vocabulary)

Reviewed translations from the YGM-ES project's Japanese catalog. Use these
wherever KAIJU.NC names the same thing.

| English | Japanese |
| --- | --- |
| Tool properties | 工具属性 |
| Add ISO internal turning holder | ISO内径旋削用ホルダーを追加 |
| Internal or external | 内径用／外径用 |
| Add ISO internal turning holder / boring bar | ISO内径旋削用ホルダー／ボーリングバーを追加 |
| Manufacturer | メーカー |
| Cylindrical shank | 丸シャンク |
| Cutting head designation | 切削部の呼び記号 |
| Accepted insert | 対応インサート |
| Description | 説明 |
| Cancel | キャンセル |
| Accept and create tool | 確定して工具を登録 |
| Add ISO external turning holder | ISO外径旋削用ホルダーを追加 |
| Select turning holder type | 旋削工具ホルダーの種類を選択 |
| Tool classes | 工具クラス |
| ISO turning tool holder | ISO旋削工具ホルダー |
| Internal or external? | 内径用または外径用？ |
| External turning holder | 外径旋削用ホルダー |
| Internal turning holder / boring bar | 内径旋削用ホルダー／ボーリングバー |
| Round | 円形 |
| Sharp cutting edges | シャープ切れ刃 |
| Rounded cutting edges | 丸ホーニング切れ刃 |
| Chamfered cutting edges | 面取り切れ刃 |
| Chamfered and rounded cutting edges | 面取りおよび丸ホーニング切れ刃 |
| Double-chamfered cutting edge | 二段面取り切れ刃 |
| Double-chamfered and rounded cutting edge | 二段面取りおよび丸ホーニング切れ刃 |
| Right-hand insert; one feed direction | 右勝手インサート（送り方向は一方向） |
| Left-hand insert; one feed direction | 左勝手インサート（送り方向は一方向） |
| Neutral insert; both feed directions | 勝手なしインサート（両送り方向） |
| other angle | その他の角度 |
| other clearance | その他の逃げ角 |
| sharp corner; no corner radius | シャープコーナー（コーナー半径なし） |
| round insert with a metric diameter | メートル系直径の丸形インサート |
| Top clamping (insert without hole) | 上面クランプ（穴なしインサート） |
| Top and hole clamping (insert with hole) | 上面・穴クランプ（穴付きインサート） |
| Hole clamping (pin through insert hole) | 穴クランプ（ピンをインサート穴に通して固定） |
| Screw clamping through insert hole | インサート穴を通すねじクランプ |
| Right hand | 右勝手 |
| Left hand | 左勝手 |
| Neutral | 勝手なし |
| Special tool length (specified separately) | 特殊工具長さ（別途指定） |
| Tool classification | 工具クラス |
| Complete designation | 完全呼び記号 |
| Identity | 識別情報 |
| Insert shape | インサート形状 |
| Normal clearance | 法線逃げ角 |
| Insert tolerance class | インサート公差等級 |
| Insert mounting style | インサート取付け形式 |
| Cutting-edge length / insert size | 切れ刃長さ／インサートサイズ |
| Insert thickness | インサート厚さ |
| Corner configuration | コーナー形状 |
| Insert hand | インサート勝手 |
| Manufacturer grade | メーカー材種 |
| Insert interface code - machine side | インサートインターフェースコード - 機械側 |
| Catalogue and optional data | カタログ・任意情報 |
| Shank construction | シャンク構造 |
| Shank diameter | シャンク径 |
| Tool length code | 工具長さコード |
| Clamping method | クランプ方式 |
| Holder style | ホルダー形状 |
| Insert clearance | インサート逃げ角 |
| Holder hand | ホルダー勝手 |
| Insert size | インサートサイズ |
| Connection code - machine side | 機械側接続コード |
| Connection type - machine side | 機械側接続形式 |
| Connection variant - machine side | 機械側接続形式番号 |
| Connection unit/precision code - machine side | 機械側接続単位／精度コード |
| Connection size code - machine side | 機械側接続サイズコード |
| Connection tolerance class - machine side | 機械側接続公差等級 |
| MS connection | 機械側接続 |
| WS connection | ワーク側接続 |
| Holder designation | ホルダー呼び記号 |
| Shank height | シャンク高さ |
| Shank width | シャンク幅 |
| Record | レコード |
| Active | 有効 |
| fixing specified separately | 取付け方法は別途指定 |
| fixing hole | 取付け穴あり |
| hole not required | 取付け穴不要 |
