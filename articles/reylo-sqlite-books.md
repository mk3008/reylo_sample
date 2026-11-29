---
title: "ReyloはORMを終わらせるか"
emoji: "📚"
type: "tech"
topics: ["sql", "sqlite", "typescript", "cloudflare"]
published: false
---

## はじめに

10月下旬、Zodの作者のColin McDonnellが、`.sql` ファイルから型を推論できたとXに投稿しました。

https://x.com/colinhacks/status/2113145042454134986

なにやら凄そうな話なので、纏めてみます。

### 話さないこと

ReyloはTypeScript 7.1（11/29時点でBeta）、とりわけ、Content Mapperとの関係性が深いのですが、本記事では省略いたします。

### 本記事で使用したソースコード

 [サンプルとセットアップ手順](https://github.com/mk3008/reylo_sample)

DB環境はSQliteで、以下のテーブル定義を使用しています。


## 新しい開発体験

まずSQLを書きます。テーブルは `books` だけ。IDで本を1冊取ってくるだけのSQLです。

```sql:find-book.sql
SELECT title
FROM books
WHERE id = :id;
```

次にTypeScriptを書きます。

```ts:main.ts
import { DatabaseSync } from "node:sqlite";
import findBook from "./find-book.sql";

using db = new DatabaseSync("books.sqlite", { readOnly: true });
const book = findBook.runSync(db, { id: 1 });
console.log(book?.title);
```

これで動きます。スキーマモデル、データモデルは一切定義していません。

であるにもかかわらず、`book` の型は `{ title: string } | null` です。`any`ではありません。

sqlcのようにコンパイルもしていません。


- **スキーマモデルレス**。テーブル定義をアプリ側のモデルに書き写さない。
- **データモデルレス**。クエリの引数や戻り値の型を手書きしない。
- **DSLレス**。クエリは普段のSQLで書く。

ここまでは本が1冊取れただけです。面白いのは、ここからSQLを変えたときです。

ここでSQLの1行目を `SELECT id || ' ' || title AS book_title` に変えてみます。上がSQL、真ん中がTypeScript、下がコンソールです。

![SQLを編集するとTypeScriptのエラーと補完候補が変わり、再実行で出力も変わる](https://raw.githubusercontent.com/mk3008/reylo_sample/ecd04bf734782104b41de76d1bbf4bfaa53159fb/images/reylo-live-type-inference.gif)

まだTypeScriptは触っていません。SQLを変えたところで、`book?.title` に赤線が出ます。

![SQLを変えた直後、古いtitleの参照にエラーが出る](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/frames/reylo-live-type-inference/02-type-error.png)

では `book?.` の続きを入力します。補完に出てきたのは、さっきSQLに書いた `book_title` です。

![TypeScript側の補完にbook_titleが現れる](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/frames/reylo-live-type-inference/03-intellisense.png)

補完から `book_title` を選んで再実行すると、`The Hobbit` が `1 The Hobbit` になりました。

では、`runSync()` はなぜ1件だと分かるのでしょうか。

`WHERE id = :id` は主キーで探すので、見つかっても1件です。`WHERE title LIKE :book` に変えると、複数件に当たる可能性があります。呼び出すメソッドは同じ `runSync()` のままですが、戻り値は配列になります。 [件数が変わるGIF](https://raw.githubusercontent.com/mk3008/reylo_sample/ecd04bf734782104b41de76d1bbf4bfaa53159fb/images/reylo-like-cardinality.gif) · [SQLiteでの件数推論](https://reylo.dev/docs/sqlite#cardinality)

## 登録とロールバック

書き込みも試します。やることは3つです。

1. トランザクションを開始し、`INSERT … RETURNING` で登録した行を受け取る。
2. 同じIDで登録し、主キー制約違反を `.trySync()` の戻り値で受け取る。
3. ロールバックして、最初に登録した本を検索する。

最後に `null` が出ます。1件目の登録も取り消されています。

![登録行、重複エラー、ロールバック後のnullが順に出る](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/reylo-insert-rollback.gif)

同じ接続で何度も検索するときは、`findBook.with(db)` で接続を先に渡しておくと、呼び出すたびに渡すのは `{ id: 1 }` のような引数だけです。 [INSERTのコード](https://github.com/mk3008/reylo_sample/blob/main/insert-rollback.ts) · [withのコード](https://github.com/mk3008/reylo_sample/blob/main/find-books-with.ts)

## マイグレーション

ここまで変えていたのはクエリです。では、DBの列名を変えたらどうなるのでしょうか。

11月24日（日本時間）にXで紹介されたReylo Migrateを使って、`title` 列そのものを `book_title` に変えます。 [Reylo Migrateの告知](https://x.com/colinhacks/status/2124920303650529704)

GIFでは目標の `schema.sql` を編集し、`reylo migrate new` で変更SQLを生成して、`reylo migrate dev` でローカルDBに適用しました。最初のデモでは、SQLを書き換えるとすぐにTypeScriptに赤線が出ました。今回は、変更SQLの適用後にVS Codeをリロードすると、古い列名を使うSQLにエラーが出ました。あとはSQLとTypeScriptを直して実行します。

![DDLを編集し、変更SQLを適用してからVS Code、SQL、TypeScriptを更新する](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/reylo-column-rename-migration.gif)

普段は、私ならローカルDBを先に変えます。その場でクエリを試せるからです。変更が決まったら `reylo db introspect` でDDLを取り出し、既存のマイグレーション履歴が表す状態との差分から変更SQLを作ります。別のSQLite DBで試すと、ローカルで実施済みの変更は `migrate dev` が適用済みとして記録し、同じ履歴を空の検証用DBにも適用できました。

CIではGitに入れた変更SQLを検証用DBに適用して、型チェックとテストを実行します。本番にはリリース時に同じ変更SQLを適用します。手動でもCI/CDでも流れは同じです。Reyloで直接適用するDBなら `migrate deploy --dry-run` で事前に確認でき、D1ではWranglerで検証環境に適用してから本番に進めます。 [Reylo Migrate CLI](https://reylo.dev/docs/migrate/cli) · [D1のマイグレーション](https://developers.cloudflare.com/d1/reference/migrations/)

障害時にアプリだけ戻せるよう、たとえば列名変更は「新列の追加とデータ移行 → アプリの切り替え → 旧列の削除」と段階を分けられます。D1のTime TravelでDBを戻す場合は、その時点より後の正常な書き込みも戻る点に注意が要ります。 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

## Cloudflare D1

ここまで `.sql` を直接importしてきました。Cloudflare Workersでも同じように書けるのでしょうか。

Node版では `reylo/register` が実行時にSQLファイルを読みます。D1版は `reylo/vite` を使い、SQLをビルド時に組み込みます。TypeScript側のimportは同じです。

![D1版をビルドし、ローカルWorkerのbooks/1からThe Hobbitを取得する](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/reylo-cloudflare-d1.gif)

`npm run d1:build` を実行し、ローカルWorkerの `/books/1` が `{"title":"The Hobbit"}` を返すところまで確認しました。生成したWorkerには `node:fs` の参照がなく、クエリを実行するReyloのコードはバンドルに入ります。Vite以外ではSQLからTypeScriptを生成する方法もあり、生成したコードは `reylo` をimportします。 [D1版の実行手順](https://github.com/mk3008/reylo_sample#run-the-same-query-on-cloudflare-d1) · [Reyloのコード生成](https://reylo.dev/docs/typescript#codegen)

## Reylo vs ORM

私がORMに期待するのは、型付きでクエリを書けることと、書いている途中に補完が出ることです。では、Reyloでも同じことができたでしょうか。

たとえばPrisma Clientでは、モデルをもとに型付きのクエリAPIが用意されます。リレーションをまとめて操作したり、検索条件をオブジェクトとして組み立てたりするのに便利です。Reyloでは手元のDBとSQLが型の出どころで、`SELECT` に並べた列がクエリごとの戻り値になります。たとえばDBの列名を変えても、SQLで元の名前をエイリアスにすれば、呼び出し側の型を保てます。PrismaにもSQLを型付きで扱うTypedSQLがあります。 [Prisma ORM](https://www.prisma.io/docs/orm/v6/overview/introduction/what-is-prisma) · [Prisma TypedSQL](https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/typedsql)

気になるのは、SQLを書くときの補完です。TypeScript側に型が付いても、SQLを書くときに毎回テーブル定義を見に行くのは面倒です。今回のサンプルでは、SQLite対応のVS Code拡張をDBにつなぐと `books.` のあとに列名が出ました。SQL単体の検査には `reylo analyze` が使えます。TypeScriptを書く前に、構文の間違いや存在しない列への参照を確かめられます。 [サンプルの補完スクリーンショット](https://github.com/mk3008/reylo_sample/blob/main/images/sqlite-completion-columns.png) · [Reylo CLI](https://reylo.dev/docs/cli#reylo-analyze)

`:id` のように入力値を渡すだけなら、SQLの形は固定したままで済みます。PostgreSQLでもReyloでは `:id` と書けて、ドライバーに渡す際に `$1` などに変換されます。SQLインジェクション対策の基本は、このようにSQLと入力値を分けて渡すことです。一方で、リクエストごとに `SELECT` の列や `JOIN` 自体を組み立てたいなら、クエリビルダーのほうが自然な場面もありそうです。 [ReyloのPostgreSQLリファレンス](https://reylo.dev/docs/postgres) · [動的な絞り込み](https://reylo.dev/docs/inference#dynamic-filtering)

## Reylo vs AI

SQLも型定義もAIに書いてもらえばいいのでは？

コードを書くだけなら、それで済むと思います。では、AIに「戻り値を `title` から `book_title` に変えて」と頼んだあと、修正漏れはどう見つけるのでしょうか。

これは最初のGIFと同じです。人間ならVS Codeの赤線で気づきます。AIなら型チェックを実行すれば、どこに `book.title` が残っているか分かります。`LIKE` に変えたときに呼び出し側がまだ1件を想定していた場合も同じです。誰がコードを書いても、SQLとTypeScriptが揃っているかをCIで確かめられます。

もちろん「意図した本が取れるか」は、データを使ったテストで確かめたいところです。

## 使ってみて

ReyloはORMを終わらせるか。

リレーションをまとめて更新したいときや、条件に応じてクエリを組み立てたいときは、ORMの便利さがあります。私なら、まずは書きたいSQLが決まっているところからReyloを使ってみます。

今回一番面白かったのは、SQLを1行変えただけで、TypeScriptの直す場所が見えたことです。本を1冊取ってくるだけでも、この違いは体感できました。

[最小サンプルと再現手順](https://github.com/mk3008/reylo_sample)
