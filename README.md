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
  "form": "https://forms.gle/EXAMPLE",
  "participants": [
    {
      "name": "Example Engine",
      "author": "Example Team",
      "profile": { "ja": "紹介文", "en": "Engine description" },
      "document": "profiles/example.pdf"
    }
  ]
}
```

## GGS_Tournament_Operation から取り込む

対象の大会を先にWeb側に登録し、運営ツールが作成した **その大会の実行フォルダ** を指定します。次の例のフォルダ名と大会IDは仮の値です。

```powershell
$run = '..\GGS_Tournament_Operation\.runtime\GGS LIVE 31 20270123-200000-abcdef'
python tools/update.py import-run 2027-01 "$run" --dry-run
python tools/update.py import-run 2027-01 "$run" --require-results
```

- 配信準備時は `--require-results` を外すと、`session.json` だけで `tournament_id` を `ggsId` に、`start_jst` を `start` に反映できます。持ち時間・対戦方式・ルールは実行記録に含まれないため、Web側の設定を残します。
- 終了後は `--require-results` を付けます。同じフォルダの `results.txt` を読み、英語と日本語が一致する場合だけ、同順位を含む順位・名前・勝敗・勝点・平均石差を登録します。未出力や書き込み途中なら、出力完了後に再実行してください。
- 既存のGGS大会ID・開催月・開始日時・結果と矛盾する場合は取り込みません。訂正するときは、正しい記録を確認して対象の項目を `patch` で変更します。大会IDが判明した時点で `"ggsId": "31"` のように文字列で登録しておくと、初回から照合できます。
- 通常のテスト記録（`mode: test`）は対象外です。ただし、現行の運営ツールでは**非公開テストも `mode: live` で、公開範囲は記録されません**。自動化する際は、呼び出し側で公開配信かどうかを判定し、対象フォルダを指定してください。配信URLは公開を確認して `--public-video` を付けたときだけ取り込みます。

運営ツールのPythonコードから呼び出す場合の例です。配信終了後、`results.txt` の保存が終わった時点を想定しています。`event_id` にはWeb側の大会IDを渡します。運営ツールの配信処理を変更したり、この関数を自動実行する設定を入れたりする操作は、Web側のコマンドには含まれません。

```python
from pathlib import Path
import subprocess
import sys

def update_website(tournament, folder, event_id):
    if tournament.privacy != "public":
        return
    tool = Path(r"C:\github\othello\GGS_Tournament_Web\tools\update.py")
    subprocess.run(
        [sys.executable, tool, "import-run", event_id, folder,
         "--require-results", "--public-video"],
        check=True,
    )
```

同じ記録を再度取り込んでも行は重複しません。実行記録全体、認証情報、OBSの設定、配信概要欄はサイトへコピーしません。

## 公開用データの項目

| 項目 | 書き方 |
| --- | --- |
| `month`、`name` | 開催月を `YYYY-MM` で指定します。大会名は月から自動生成します。任意の `name` で変更できます。 |
| `start`、`deadline` | 開始日時と申込締切。未定は `null`。時差付きで入力し、日本語では日本時間、英語ではUTCで表示します。 |
| `format`、`minutes`、`tentative` | 対戦方式、各自の持ち時間（分）、予定かどうか。確定したら `tentative` を `false` にします。 |
| `rules`、`notice` | 追加ルールは `[[{"ja":"開始局面","en":"Starting position"},"s8r14"]]` のように項目と内容の組で指定します。補足文は `notice` に書きます。 |
| `form` | 募集前は `null`。受付開始時にGoogleフォームの回答者向けURLを設定します。締切か開始日時を過ぎるとリンクは消えます。フォームの受付終了はGoogle側でも設定してください。 |
| `participants` | 掲載用の名前と任意の開発者名・紹介文・文書リンク。文書には `profiles/` 内のファイルまたはHTTPSリンクを指定します。名簿が空で結果がある場合は結果の名前を表示します。 |
| `results` | 未発表は `null`。開始時刻を過ぎると結果待ちになります。結果を登録すると大会詳細に順位表、一覧に優勝AIが表示されます。 |
| `ggsId`、`youtube` | GGSの数字のIDと公開配信URL。運営ツールから取り込めます。 |

公開文は共通の文字列または `{"ja":"日本語","en":"English"}` で指定できます。Googleフォームの回答は自動転載しません。連絡先や編集用URLを含めず、公開する項目だけを渡してください。

手動で結果を入力する場合は確定順位順に並べます。`points` を省略すると勝数と引き分け数の半分を足した値になります。平均石差の `average` も省略できます。

```json
{
  "results": [
    { "rank": 1, "name": "Example A", "wins": 2, "draws": 1, "losses": 0, "points": 2.5, "average": 1.5 },
    { "rank": 2, "name": "Example B", "wins": 0, "draws": 1, "losses": 2, "points": 0.5, "average": -1.5 }
  ]
}
```

## テストと公開

`python -m unittest discover -s tests -v` で一時フォルダ内のサンプルを使って検証できます。サイトの表示に必要なファイルは `index.html`、`style.css`、`site.js`、`tournaments.js` と掲載するアピール文書です。更新ツールはGitへのコミット、プッシュ、外部公開を行いません。

## 参照資料

- [HCyranoの2026年大会結果](https://hcyrano.github.io/GGS-Tournaments/#/archive/2026)と[対戦記録の形式・勝点](https://github.com/HCyrano/GGS-Tournaments#readme)
- [シンクロ戦のルールと大会例](https://qiita.com/Nyanyan_Cube/items/e104595c48e6ac67475b)
- [Egaroucid](https://www.egaroucid.nyanyan.dev/ja/) のヘッダーとフッター
