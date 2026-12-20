# GGS オセロAI大会

[大会ごとのJSON](data/tournaments/) を [更新ツール](tools/update.py) で検証し、サイトが読み込む `tournaments.js` を生成します。更新には Python 3.11 以降を使います。外部パッケージは不要です。

## まず1月大会を更新する

1. [2027-01.json](data/tournaments/2027-01.json) で確定した項目だけ編集します。開始日時は日本時間なら `"2027-01-23T21:00:00+09:00"` のように書きます。この日時は記入例です。
2. このリポジトリのルートで次のコマンドを実行します。

```powershell
python tools/update.py build
python tools/update.py check
```

3. [index.html](index.html) をブラウザで開くか、開いているページを再読み込みします。差分は `git diff -- data/tournaments tournaments.js` で確認できます。JSONと生成された `tournaments.js` を一緒にコミットします。

`tournaments.js` は直接編集しないでください。初期表示はブラウザの第一言語が日本語なら日本語、それ以外なら英語です。手動切り替えは同じURLで行えます。

## 自動更新の呼び出し方

`new`、`patch`、`import-run` は、入力を検証して大会JSONと表示用ファイルを両方更新します。どのコマンドも `--dry-run` を付けると、書き込まずに更新後の大会JSONを標準出力に返します。成功時の終了コードは0です。失敗時は標準エラー出力を確認し、公開処理を止めてください。更新は1件ずつ順番に実行してください。

| 操作 | コマンド例 |
| --- | --- |
| 新しい総当たり戦を仮登録する | `python tools/update.py new 2027-02 --minutes 1` |
| JSONファイルの項目だけ変更する | `python tools/update.py patch 2027-01 changes.json` |
| UTF-8のJSONを標準入力から渡す | `python tools/update.py patch 2027-01 -` |
| 手で編集した大会JSONを反映する | `python tools/update.py build` |
| 全件を検証し、生成漏れがないか確認する | `python tools/update.py check` |

大会IDは `YYYY-MM` または `2027-02-a` のような英数字・ハイフンを使います。ファイル名と `id` は同じにします。告知から終了後まで大会URLは `index.html#event/2027-01` のままです。

`patch` は最上位のキーごとに置き換えます。省略したキーは保持します。たとえば以下の入力では、日時や結果を変更せずに参加者と募集案内を更新します。配列は差分ではなく全件を渡してください。

```json
{
  "notice": { "ja": "参加受付を開始しました。", "en": "Registration is open." },
  "participants": [{ "name": "Example Engine" }]
}
```

## 参加者一覧とアピール文書

[data/players.json](data/players.json) にAIごとに1件登録します。GGSのID（`ggs`）とAI名（`name`）は別項目です。作者名は `author`、AIと作者のサイトはそれぞれ `website` と `authorWebsite` に設定します。サイトはHTTPSのみで、日英別のURLも使えます。Egaroucidの登録例を参照してください。

国籍は `nationality` に登録します。例えば `{"ggs":"exampleAI","nationality":{"ja":"日本","en":"Japan"}}` のように、AI名が未登録のIDにも設定できます。省略すると一覧と詳細の両方で「–」を表示します。

各大会の `participants` にはその回のAI名だけを登録します。共通名簿に載せただけで特定の大会にエントリーされることはありません。

結果の取り込み時に、外部主催の大会も含めてGGS IDを大文字・小文字を区別せず名簿と照合します。初参加のIDにも自動で詳細ページができ、各ページの「大会成績」に新しい順で結果が並びます。名簿への追記は不要です。AI名や作者、マシンを補足する場合は同じIDを `players.json` に登録してください。

### 文書・マシンの履歴を追加する

次は架空のID `exampleAI` での例です。開発者から受け取った公開用のファイルと、記録する日付を指定します。

```powershell
python tools/update.py add-document exampleAI 2027-01-15 "C:\Documents\profile.pdf"
python tools/update.py add-machine exampleAI 2027-01-15 "CPU / GPU / RAM"
python tools/update.py check
```

- `add-document` はPDF・TXT・MDを `profiles/<GGS ID>/` に日付入りのファイル名でコピーします。同日中の追加は連番で保存し、旧版は残します。元ファイルの変更は自動では取り込みません。改訂版を受け取るたびに実行してください。
- `add-machine` は使用マシンの記録を追加します。記録日はその構成を確認した日です。
- どちらも共通名簿と `tournaments.js` を更新します。名簿の直接編集後は `python tools/update.py build` を実行します。文書ファイルも忘れずにコミットしてください。
- 一覧には最新のマシンを表示します。アピール文書は参加者の詳細ページ `index.html#player/exampleAI` に掲載し、マシンと文書の全履歴を新しい順に確認できます。文書の年月日が各版へのリンクです。
- 版ごとに異なる固定URLがある場合は `documents` 配列に `{"date":"2027-01-15","url":"https://example.org/2027-01-15.pdf"}` を追加できます。日英別のURLも使えます。外部文書を長期保存する場合は、手元に保存したファイルを `add-document` で登録してください。

## GGS_Tournament_Operation から取り込む

このリポジトリと `GGS_Tournament_Operation` を同じ親フォルダに置きます。Operationの既定の更新先はローカルです。公開配信時に「Webに自動公開（GitHubにpush）」を選ぶと、対象大会のJSONと `tournaments.js` をOperationがコミットしてWebの `main` にpushします。更新ツール単体ではGit操作を行いません。

### 2026年12月19日の試験運用

1. [index.html](index.html) を直接ブラウザで開きます。以前から開いていたページは一度再読み込みしてください。以降は表示中のタブが15秒ごとにデータの変更を確認します。
2. Operation の `start_stream.cmd` を起動し、「Web大会」で `2026-12` を選びます。開始時刻が日本時間の17時であることを確認し、Brunoさん（HCyrano）から案内されたトーナメントIDを半角数字で入力します。
3. 「GGSに接続（Webのみ）」を押すと、GGS_Stream で実際の大会を観戦します。GGSが大会情報を返すとIDが反映されます。最終順位の反映が完了するまで起動しておきます。OBS・YouTube・BGMは使いません。
4. YouTubeで公開配信もする場合は、手順3の代わりに Operation で本番・`public` を選びます。自動公開する場合は「Webに自動公開（GitHubにpush）」にチェックを入れてから「本番の準備を開始」を押します。配信準備後に大会ID、配信開始確認後にURL、最終順位の取得後に結果を取り込みます。テスト・非公開・限定公開の配信では更新しません。

「開始日時で自動照合」は、開始日時が一致する結果未掲載の大会が1件だけある場合に使えます。開始時刻が未定の大会は大会を選択してから確定時刻を入力します。Web更新に失敗しても配信は続きます。Operation のログを確認してください。

### YouTube配信と大会結果

公開配信のURLは `youtube` に `https://www.youtube.com/watch?v=動画ID` の形で保存します。ホームの「配信を見る」から大会ページの動画に移動できます。終了後も大会結果の表の下で同じ動画を再生できます。[大会結果](https://othello-tournament.nyanyan.dev/#results) には終了した大会のうち直近の動画を表示します。

大会結果の表には左から順位とGGS ID、全体成績、BF、対戦相手別の成績が並びます。横スクロール時は順位とIDだけを固定します。「BF」から計算方法に、GGS IDから参加者の詳細に移動できます。表への直接リンクは `#event/2026-12/matchups` のように指定してください。勝率は、不戦勝を除き引き分けを0.5勝として計算します。

公開サイトでは開始1時間前から開始24時間後まで、結果が未登録の間は表示中のタブで約30秒ごとに変更を確認します。pushからPagesの反映までの時間もかかります。

公開サイトではYouTubeを直接埋め込みます。`file://` で開いた場合は、[YouTubeが必要とする参照元](https://developers.google.com/youtube/terms/required-minimum-functionality#embedded-player-api-client-identity-and-credentials)を送るため、公開サイトの `player.html` を経由して同じ動画を埋め込みます。ドメインを変える場合は `site.js` のプレーヤーURLも変更してください。

### 実行記録からの再取り込み

Operation のログに表示された実行フォルダを指定します。次のフォルダ名は例です。

```powershell
$run = '..\GGS_Tournament_Operation\.runtime\GGS WEB 31 abcdef12'
python tools/update.py import-run 2026-12 "$run" --dry-run
python tools/update.py import-run 2026-12 "$run" --require-results
python tools/update.py check
```

- IDのみを反映するときは `--require-results` を外します。`results.txt` の日英の順位、名前、勝敗、勝ち点、平均石差が一致した場合に取り込みます。平均石差は照合用に残し、順位表には勝ち点とBFを表示します。
- 同じフォルダの `web-results.json` からBFと対戦表を取り込みます。大会IDや参加者名、各AIの合計が順位表と一致するかを検証します。旧形式の実行記録からは順位表のみ取り込み、すでに登録したBFと対戦表は保持します。
- 公開配信のURLも取り込むときは `--public-video` を付けます。古い `session.json` は公開範囲の記録がないため、取り込み前に公開配信かを確認してください。
- 登録済みの大会ID・開催月・開始日時・結果と矛盾する場合は取り込みません。訂正するときは正しい記録を確認し、該当項目を `patch` で変更します。同じ記録を取り込んでも重複しません。
- 実行記録全体、認証情報、OBSの設定、配信概要欄はサイトへコピーしません。

## 公開用データの項目

| 項目 | 書き方 |
| --- | --- |
| `month`、`name` | 開催月を `YYYY-MM` で指定します。大会名は月から自動生成します。任意の `name` で変更できます。 |
| `start` | 開始日時を時差付きで入力します。未定は `null`。ホームには日本語版でJST、英語版でUTCだけを表示します。大会案内・結果一覧と大会詳細にはUTC、JST、パリ（CET／CEST）、ニューヨーク（EST／EDT）の順に現地の日付と時刻を表示します。夏時間は開催日時から判定し、日本語版だけJSTを太字にします。 |
| `deadline` | 申込締切を時差付きで入力します。未定は `null`。日本語では日本時間、英語ではUTCで表示します。 |
| `format`、`minutes`、`tentative` | 対戦方式、各自の持ち時間（分）、予定かどうか。確定したら `tentative` を `false` にします。 |
| `extraSeconds` | 追加時間がある大会で指定する秒数。 |
| `threads` | 各AIがシンクロ戦の2局で同時に使える合計スレッド数。正の整数で指定します。新規登録時と省略時は8です。変更する場合は `new` の `--threads` または `patch` を使い、配信用の `stream.conditions` も合わせてください。 |
| `external` | 外部主催の大会の主催者名と大会サイト。主催欄にリンクを表示し、参加方法・参加者紹介は掲載しません。書式は [2026-12.json](data/tournaments/2026-12.json) を参照。`form` は `null` にします。 |
| `stream` | Operation に読み込む配信用の `format` と `conditions`。公開できる文面だけを指定します。 |
| `rules`、`notice` | 追加ルールは `[[{"ja":"開始局面","en":"Starting position"},"s8r14"]]` のように項目と内容の組で指定します。補足文は `notice` に書きます。 |
| `form` | 申込先が未設定の場合は `null`。大会一覧では申込先を設定した大会があるときだけ参加申込欄を表示します。 |
| `participants` | この回の参加者を `[{"name":"Example Engine"}]` の形式で登録します。開発者名と文書は共通名簿を優先します。 |
| `results` | 未発表は `null`。開始時刻から結果の登録まではホームの「開催中」に表示します。結果を登録すると「大会結果」に移り、大会詳細に順位表、一覧に優勝AIが表示されます。 |
| `matchups` | 1組につき1件、`{"a":"PlayerA","b":"PlayerB","wins":2,"draws":1,"losses":0}` の形式で、aから見た戦績を書きます。逆向きは表示時に計算します。対戦記録がない大会では省略します。 |
| `ggsId`、`youtube` | GGSの数字のIDと公開配信URL。運営ツールから取り込めます。 |

公開文は共通の文字列または `{"ja":"日本語","en":"English"}` で指定できます。連絡先や編集用URLを含めず、公開する項目だけを渡してください。

手動で結果を入力する場合は確定順位順に並べます。`points` を省略すると勝数と引き分け数の半分を足した値になります。GGS順位表の角括弧内の値が `bf` です。不戦勝は `wins` に含め、その数を `byes` にも記録します。平均石差の `average` は省略できます。

```json
{
  "results": [
    { "rank": 1, "name": "Example A", "wins": 2, "draws": 1, "losses": 0, "points": 2.5, "average": 1.5 },
    { "rank": 2, "name": "Example B", "wins": 0, "draws": 1, "losses": 2, "points": 0.5, "average": -1.5 }
  ]
}
```

## テストと公開

`node tests/rules.cjs` で2局の同時再生、終局時の石数、時計の例、日英切り替えと大会要項を確認できます。`node tests/results.cjs` で12月大会の結果と参加者ページの大会成績を確認できます。

PlaywrightとChromeがある環境では `node tests/broadcast.cjs` で配信開始、日英切り替え、最終順位更新時のプレーヤー維持を確認できます。テストはブラウザへの応答を模擬し、外部通信も大会データの書き換えも行いません。

`python -m unittest discover -s tests -v` で一時フォルダ内のサンプルを使って検証できます。サイトの公開時は `index.html`、`style.css`、`site.js`、`tournaments.js`、`player.html` と掲載するアピール文書に加え、アイコンの `favicon.ico`、`assets/icon-192.png`、`apple-touch-icon.png` も配置します。更新ツールはGitへのコミット、プッシュ、外部公開を行いません。

## 参照資料

- トップページの[GGSB](https://github.com/Nyanyan/GGSB/releases)の観戦画面は、[公式のデモ画像](https://github.com/Nyanyan/GGSB/blob/main/docs/arena.png)を `assets/ggsb-arena.png` として配置しています。
- [GGS公式配布ソース](https://skatgame.net/mburo/ggs/) の `GGS-12-2026.tar.gz` を参照。時計の図は `Service/GameLib/src/` の `Game.C`（192–200行で局別の時計を選択、1080–1148行で計時停止）、`GAME_Clock.C`（207–222行で消費時間を反映）、`Match.C`（454–493行で着手を保留し、同期時に次の時計を開始して通知）に基づきます。パスと空きマスの扱いは `Service/Othello/src/OthelloImpl.C`、勝ち点は `Service/TD/src/Tournament.C` の `CTDRanking::Demipoints` を参照。
- 順位とBF（Break Fraction）は同ソースの `Service/TD/src/odkstream.C`（360–377行、`rules tiebreak`）、`Tournament.C`（92–122行、916–945行、1214–1303行）を参照。GGSは勝ち点、内部の `bq` の順に比較し、`bq / 4` を小数第4位まで表示します。シンクロ戦の試合結果は2局の石差の平均（`Service/GameLib/src/Match.C`）、8×8の最大石差は64（`Service/GDK/src/OsObjects.C`）。通常の終局なら、各試合の `(1 + 試合結果 / 64) / 2` は2局で取った石数を128で割った値と同じです。
- [HCyranoの2026年大会結果](https://hcyrano.github.io/GGS-Tournaments/#/archive/2026)と[対戦記録の形式・勝点](https://github.com/HCyrano/GGS-Tournaments#readme)
- [シンクロ戦のルールと大会例](https://qiita.com/Nyanyan_Cube/items/e104595c48e6ac67475b)
- [Egaroucid](https://www.egaroucid.nyanyan.dev/ja/) のヘッダーとフッター
