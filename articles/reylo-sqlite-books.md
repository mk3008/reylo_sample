---
title: "ReyloはORMを終わらせるか"
emoji: "📚"
type: "tech"
topics: ["sql", "sqlite", "typescript", "cloudflare"]
published: false
---

## はじめに

10月下旬、Zodの作者のColin McDonnellが、`.sql` ファイルからの型推論を実現したとXに投稿しました。最後の一言が「ORMs are toast」です。 [Xの投稿](https://x.com/colinhacks/status/2113145042454134986)

SQLをそのまま書いて、ORMで得られるような型や補完が手に入るなら、開発はどう変わるんでしょうか。Reyloを使って、SQLiteにある本を1冊取ってくるところから試しました。

この記事ではTypeScript 7.1そのものやContent Mapperの仕組みは解説しません。`.sql` の直接importにはTypeScript 7.1が必要です。撮影ではプレビュー版とVS CodeのTypeScript Native Preview拡張を使いました。 [サンプルとセットアップ手順](https://github.com/mk3008/reylo_sample)

## 新しい開発体験

使うのは、`id` と `title` を持つ `books` テーブルだけです。まずIDで1冊取ってきます。

```sql:find-book.sql
SELECT title
FROM books
WHERE id = :id;
```

```ts:main.ts
import { DatabaseSync } from "node:sqlite";
import findBook from "./find-book.sql";

using db = new DatabaseSync("books.sqlite", { readOnly: true });
const book = findBook.runSync(db, { id: 1 });
console.log(book?.title);
```

`book` の型は `{ title: string } | null` です。DBにあるテーブル定義をアプリ用に写さないので**スキーマモデルレス**。クエリの引数や戻り値の型も手書きしないので**データモデルレス**。クエリには普段のSQLを書くので**DSLレス**。この3つが、この小さな例に揃っています。

ここでSQLの1行目を `SELECT id || ' ' || title AS book_title` に変えてみます。上がSQL、真ん中がTypeScript、下がコンソールです。

![SQLを編集するとTypeScriptのエラーと補完候補が変わり、再実行で出力も変わる](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/reylo-live-type-inference.gif)

SQLを編集した時点で、TypeScriptの `book?.title` にエラーが出ました。

![SQLを変えた直後、古いtitleの参照にエラーが出る](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/frames/reylo-live-type-inference/02-type-error.png)

補完には、さっきSQLに書いた `book_title` がもう出ています。参照を書き換えて実行すると、出力は `The Hobbit` から `1 The Hobbit` に変わります。

![TypeScript側の補完にbook_titleが現れる](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/frames/reylo-live-type-inference/03-intellisense.png)

列名だけでなく件数も変わります。主キーに対する `WHERE id = :id` なら最大1件。`WHERE title LIKE :book` にすると複数件にマッチし得るので、同じ `runSync()` の戻り値が配列に変わります。 [件数が変わるGIF](https://github.com/mk3008/reylo_sample/blob/main/images/reylo-like-cardinality.gif) · [SQLiteでの件数推論](https://reylo.dev/docs/sqlite#cardinality)

## 登録とロールバック

検索だけでなく、`INSERT … RETURNING` でも戻り値が型付きで返ってきます。トランザクションを開始し、1件目のINSERTで登録行を取得。次に同じIDでINSERTすると、`.trySync()` が主キー制約違反を値として返します。最後にロールバックしてから検索すると `null` になり、1件目の登録も取り消されたことが分かります。

![登録行、重複エラー、ロールバック後のnullが順に出る](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/reylo-insert-rollback.gif)

同じ接続で何度も検索するときは、`findBook.with(db)` で接続を先に渡しておくと、呼び出すたびに渡すのは `{ id: 1 }` のような引数だけです。 [INSERTのコード](https://github.com/mk3008/reylo_sample/blob/main/insert-rollback.ts) · [withのコード](https://github.com/mk3008/reylo_sample/blob/main/find-books-with.ts)

## マイグレーション

11月24日（日本時間）にはReylo MigrateもXで紹介されました。今度はエイリアスだけ変えるのではなく、DBの `title` 列そのものを `book_title` に改名します。 [Reylo Migrateの告知](https://x.com/colinhacks/status/2124920303650529704)

GIFでは目標の `schema.sql` を編集し、`reylo migrate new` で変更SQLを生成して、`reylo migrate dev` でローカルDBに適用しました。今回の環境では、DBの変更後にVS Codeをリロードすると古い列名を使うSQLにエラーが出ました。そのあとSQLとTypeScriptを直して再実行しています。

![DDLを編集し、変更SQLを適用してからVS Code、SQL、TypeScriptを更新する](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/reylo-column-rename-migration.gif)

普段の開発なら、私なら先にローカルDBを変えて試します。変更が決まったら `reylo db introspect` でDDLを取り出し、既存のマイグレーション履歴が表す状態との差分から変更SQLを作ります。別のSQLite DBで試すと、ローカルで実施済みの変更は `migrate dev` が適用済みとして記録し、同じ履歴を空の検証用DBにも適用できました。

CIではGitに入れた変更SQLを検証用DBに適用して、型チェックとテストを実行します。本番にはリリース時に同じ変更SQLを適用します。手動でもCI/CDでも流れは同じです。Reyloで直接適用するDBなら `migrate deploy --dry-run` で事前に確認でき、D1ではWranglerで検証環境に適用してから本番に進めます。 [Reylo Migrate CLI](https://reylo.dev/docs/migrate/cli) · [D1のマイグレーション](https://developers.cloudflare.com/d1/reference/migrations/)

障害時にアプリだけ戻せるよう、たとえば列名変更は「新列の追加とデータ移行 → アプリの切り替え → 旧列の削除」と段階を分けられます。D1のTime TravelでDBを戻す場合は、その時点より後の正常な書き込みも戻る点に注意が要ります。 [D1 Time Travel](https://developers.cloudflare.com/d1/reference/time-travel/)

## Cloudflare D1

Node版は実行時に `reylo/register` がSQLファイルを読みます。D1版では `.sql` を直接importしたまま、`reylo/vite` でビルドに組み込みます。これならWorkerは実行時にSQLファイルを読まずに済みます。

![D1版をビルドし、ローカルWorkerのbooks/1からThe Hobbitを取得する](https://raw.githubusercontent.com/mk3008/reylo_sample/a5d97fae5571e3790018c64ef66111f83b2bc40b/images/reylo-cloudflare-d1.gif)

`npm run d1:build` を実行し、ローカルWorkerの `/books/1` が `{"title":"The Hobbit"}` を返すところまで確認しました。生成したWorkerには `node:fs` の参照がなく、クエリを実行するReyloのコードはバンドルに入ります。Vite以外ではSQLからTypeScriptを生成する方法もあり、生成したコードは `reylo` をimportします。 [D1版の実行手順](https://github.com/mk3008/reylo_sample#run-the-same-query-on-cloudflare-d1) · [Reyloのコード生成](https://reylo.dev/docs/typescript#codegen)

## Reylo vs ORM

Prisma Clientのようなモデル中心のORMでは、モデルをもとに型付きのクエリAPIが用意されます。リレーションをまとめて操作したり、検索条件をオブジェクトとして組み立てたりするのに便利です。Reyloでは手元のDBとSQLが型の出どころで、`SELECT` に並べた列がクエリごとの戻り値になります。たとえばDBの列名を変えても、SQLで元の名前をエイリアスにすれば、呼び出し側の型を保てます。PrismaにもSQLを型付きで扱うTypedSQLがあります。 [Prisma ORM](https://www.prisma.io/docs/orm/v6/overview/introduction/what-is-prisma) · [Prisma TypedSQL](https://www.prisma.io/docs/orm/v7/prisma-client/using-raw-sql/typedsql)

SQLを書いている途中の補完は気になるところです。今回のサンプルでも、SQLite対応のVS Code拡張をDBにつなぐと `books.` のあとに列名が出ました。SQL単体の検査には `reylo analyze` が使えます。TypeScriptを書く前に、構文の間違いや存在しない列への参照を確かめられます。 [サンプルの補完スクリーンショット](https://github.com/mk3008/reylo_sample/blob/main/images/sqlite-completion-columns.png) · [Reylo CLI](https://reylo.dev/docs/cli#reylo-analyze)

`:id` のように入力値を渡すだけなら、SQLの形は固定したままで済みます。PostgreSQLでもReyloでは `:id` と書けて、ドライバーに渡す際に `$1` などに変換されます。SQLインジェクション対策の基本は、このようにSQLと入力値を分けて渡すことです。一方で、リクエストごとに `SELECT` の列や `JOIN` 自体を組み立てたいなら、クエリビルダーのほうが自然な場面もありそうです。 [ReyloのPostgreSQLリファレンス](https://reylo.dev/docs/postgres) · [動的な絞り込み](https://reylo.dev/docs/inference#dynamic-filtering)

## Reylo vs AI

「SQLも型定義もAIに書いてもらえばいいのでは？」と考えると、手書きする量を減らせることだけでは、Reyloを入れる理由として弱い気がします。

最初のGIFで面白かったのは、SQLを書き換えたら壊れた箇所がすぐ分かったことです。人間ならVS Codeの赤線や補完で気づきます。AIも型チェックを実行すれば、取り残した `book.title` を見つけられます。`LIKE` に変えたときに呼び出し側がまだ1件を想定していた場合も同じです。誰がコードを書いても、SQLとTypeScriptが揃っているかをCIで確かめられます。

もちろん「意図した本が取れるか」は、データを使ったテストで確かめたいところです。

## 使ってみて

ORMを終わらせるかは、アプリの作り方次第だと思います。私なら、読み書きしたいSQLが見えていて、モデルをもう一つ管理する手間を減らしたいところからReyloを試します。SQLを直接書くこと自体は、これまでもできました。今回新しかったのは、SQLを一行変えたその場で、TypeScriptのどこを直せばいいかまで見えたことです。

[最小サンプルと再現手順](https://github.com/mk3008/reylo_sample)
