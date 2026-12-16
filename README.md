# GGS オセロAI大会

ブラウザで [index.html](index.html) を開くと、ローカルで確認できます。ビルドは不要です。Webサーバーに置く場合は `index.html`、`style.css`、`site.js`、`tournaments.js` と `assets/` を同じ階層に置きます。アピール文書をサイト内に保存した場合はそのフォルダも含めます。

初期表示はブラウザの第一言語が日本語なら日本語、それ以外なら英語です。ヘッダーで切り替えると、同じURLで表示言語だけが変わります。ページの再読み込みでブラウザの言語設定に戻ります。

## 大会を告知する

[tournaments.js](tournaments.js) の配列に1大会分のオブジェクトを追加します。新しい大会は、1月のデータを複製して `id` と `month` を変更し、前回のフォーム・参加者・結果を消してから編集してください。以下は書き方の例です。開催日時や条件は仮の値です。

```js
{
  id: '2027-02',
  month: '2027-02',
  start: '2027-02-20T17:00:00+09:00',
  format: { ja: '総当たり戦', en: 'Round robin' },
  minutes: 1,
  tentative: false,
  rules: [
    [{ ja: '開始局面', en: 'Starting position' }, 's8r14'],
    [{ ja: 'スレッド数', en: 'Threads' }, { ja: '最大8', en: 'Up to 8' }],
  ],
  form: null,
  deadline: null,
  participants: [],
  results: null,
},
```

- `id` は英数字とハイフンで、ほかの大会と重ならないようにします。大会詳細のURLは `index.html#event/2027-01` の形式です。結果を掲載した後も同じURLを使います。
- `month` は開催月です。同じ月に複数の大会を開く場合などは、`name: { ja: '2月大会 A', en: 'February Tournament A' }` で名前を指定できます。
- `start`（開始日時）と `deadline`（申込締切）は未定なら `null` にします。決まったら例のように時差を含めて入力します。日本語では日本時間、英語ではUTCで表示します。
- `tentative: true` にすると個別ルールに予定である旨を表示します。確定後は `false` にします。大会に関する補足は `notice: { ja: '…', en: '…' }` で追加できます。

## 参加申し込みを受け付ける

主催者のGoogleフォームを回答可能にしたら、`form: null` の `null` を、引用符で囲んだ回答者向けURLに置き換えます。これで「参加方法」と大会詳細の両方に申込リンクが出ます。編集用URLや回答一覧は掲載しないでください。

`deadline` または `start` を過ぎるとリンクが非表示になります。フォーム自体の受付終了はGoogleフォーム側で設定してください。フォームの回答をサイトに自動転載する機能はありません。

## 参加者とアピール文書を掲載する

掲載用に受け取った内容を大会ごとの `participants` に追記します。開発者名、紹介文、文書リンクは省略できます。文書は `profiles/` 内のファイルか、公開済みのHTTPSリンクを指定します。共通の文書なら `document: 'profiles/example.pdf'` のように1つだけ指定できます。

```js
participants: [
  {
    name: 'Example Engine',
    author: 'Example Team',
    profile: { ja: '紹介文', en: 'Engine description' },
    document: { ja: 'profiles/example-ja.pdf', en: 'profiles/example-en.pdf' },
  },
],
```

## 結果を掲載する

開始時刻を過ぎると大会は「過去の大会結果」に移り、結果待ちと表示されます。確定した順位順に `results` を記入すると、大会詳細に順位表、結果一覧に優勝AIが表示されます。勝点は勝数と引き分け数の半分を足した値です。別の配点の場合は各行に `points` を指定できます。

```js
results: [
  { rank: 1, name: 'Example A', wins: 2, draws: 1, losses: 0 },
  { rank: 2, name: 'Example B', wins: 0, draws: 1, losses: 2 },
],
```

## 参照資料

- [HCyranoの2026年大会結果](https://hcyrano.github.io/GGS-Tournaments/#/archive/2026)と[対戦記録の形式・勝点](https://github.com/HCyrano/GGS-Tournaments#readme)
- [シンクロ戦のルールと大会例](https://qiita.com/Nyanyan_Cube/items/e104595c48e6ac67475b)
- [Egaroucid](https://www.egaroucid.nyanyan.dev/ja/) のヘッダーとフッター
