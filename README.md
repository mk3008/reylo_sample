# Reylo SQLite sample

One SQLite table, one SQL query, and one TypeScript caller. Reylo infers the
query's input and result types from `find-book.sql` and the local SQLite database.
The table definition in `setup.mjs` creates the database schema. The TypeScript
caller needs no book model, separate application schema, or handwritten query
types.

## Run it

With Node.js 24 or later, run these commands from the repository root.

```sh
npm ci
npm run setup
npm run typecheck
npm start
```

`npm start` looks up the book with ID 1 and prints its title.

```text
The Hobbit
```

## Try IntelliSense in VS Code

After installing dependencies and setting up the database, open this repository
as a folder in VS Code. Install the recommended TypeScript Native Preview
extension (`TypeScriptTeam.native-preview`). Trust this workspace and select
**Allow** when VS Code asks to use the workspace's TypeScript. If the prompt
does not appear, run **Developer: Reload Window** from the Command Palette.

In `main.ts`, hover over `book` to see `{ title: string } | null`. Put the
cursor after `book?.` and press **Ctrl+Space** to see `title` in the completion
list.

## Change the SQL

![In VS Code, editing the SQL updates TypeScript IntelliSense. After accepting the new field and rerunning, the console changes from The Hobbit to 1 The Hobbit.](images/reylo-live-type-inference.gif)

1. Edit `find-book.sql` in VS Code. Change `SELECT title` to
   `SELECT id || ' ' || title AS book_title`.
2. Watch the red underline appear under `book?.title` in `main.ts`. In the
   demo, it appeared before saving the SQL, with no terminal command or reload.
3. Use IntelliSense to replace `book?.title` with `book?.book_title`. The
   underline clears. After saving both files, you can run `npm run typecheck`
   and `npm start`. The console now prints `1 The Hobbit`.

## Rename a SQLite column with Reylo Migrate

![The demo edits schema.sql, generates and applies the column rename, reloads VS Code, fixes the SQL and TypeScript, and prints The Hobbit.](images/reylo-column-rename-migration.gif)

The `migration.log` pane shows the recorded commands and their actual output.

Use a fresh copy of the sample with the original `title` column. Set up the
database and run `migrate init` once. It reads the existing SQLite schema and
creates `reylo/schema.sql` and a baseline migration.

```sh
npm ci
npm run setup
npm exec -- reylo migrate init
```

1. **Edit and save the desired schema.** In `reylo/schema.sql`, change
   `title TEXT NOT NULL` to `book_title TEXT NOT NULL`.
2. **Generate and review the migration.** Run the command below and check
   that the new file under `reylo/migrations/` contains
   `ALTER TABLE books RENAME COLUMN title TO book_title;`.

   ```sh
   npm exec -- reylo migrate new rename_book_title --rename books.title=book_title
   ```

3. **Apply it to the development database.** Run `npm exec -- reylo migrate dev`.
   The SQLite column changes when the command succeeds. You can confirm the
   migration with `npm exec -- reylo migrate status`. A fresh
   `npm run typecheck` reports `no such column: title` in `find-book.sql`.
4. **Refresh VS Code.** In this demo, the open editor kept its previous
   diagnostics after the database changed. Run **Developer: Reload Window**
   to see the error in the old query.
5. **Update the query and caller.** Change the query to `SELECT book_title`.
   VS Code updates the diagnostics and TypeScript completion as you edit.
   IntelliSense offers `book_title` for `book`. Replace `book?.title` with
   `book?.book_title`, save both files, then run `npm run typecheck` and
   `npm start`. The existing row still prints `The Hobbit`.

[Reylo Migrate CLI documentation](https://reylo.dev/docs/migrate/cli)

## Match several books with LIKE

![Changing a primary-key lookup to LIKE changes the inferred result from a single book or null to an array.](images/reylo-like-cardinality.gif)

Start from the original sample. In `find-book.sql`, replace `WHERE id = :id`
with `WHERE title LIKE :book`. In `main.ts`, pass `{ book: "The %" }` to
`findBook.runSync`. The previous `book?.title` expression is a type error
because the query now returns `{ title: string }[]`. Print the array to see
all matching titles. The recording uses a copy of the database with a second
book, `The Lord of the Rings`.

## Insert a book and roll back on a duplicate

![The debug console shows the inserted row, the duplicate primary-key error, and a null lookup after rollback.](images/reylo-insert-rollback.gif)

In a fresh sample database created with `npm run setup`, run
`npm run demo:insert`. The first insert returns the new row inside the
transaction. The second insert uses the same ID, and `.trySync()` returns
the primary-key error. The demo rolls back in `finally`, so looking up that
ID returns `null` and the demo can run again.

```text
books RETURNING: { id: 2, title: 'The Silmarillion' }
books duplicate: SQLITE_CONSTRAINT_PRIMARYKEY
books after ROLLBACK: null
```

## Bind a database once with `.with()`

![The TypeScript code binds findBook to the database once, then looks up two IDs and prints both book titles.](images/reylo-with-books.gif)

In [`find-books-with.ts`](find-books-with.ts), `findBook.with(db)` returns an
async function. Call it with `{ id: 1 }` and `{ id: 2 }` to use the same database
for both lookups.

To reproduce the recording, use a fresh copy with a second book at ID 2.

```sh
npm run setup
node --input-type=module -e 'import { DatabaseSync } from "node:sqlite"; using db = new DatabaseSync("books.sqlite"); db.prepare("INSERT INTO books (id, title) VALUES (?, ?)").run(2, "The Lord of the Rings");'
npm run demo:with
```

The console prints `The Hobbit` and then `The Lord of the Rings`.

## Run the same query on Cloudflare D1

![VS Code shows the SQL import, the D1 build and local preview, and The Hobbit returned from /books/1.](images/reylo-cloudflare-d1.gif)

The [Worker](cloudflare/worker.ts) imports [`find-book.sql`](find-book.sql)
directly and runs it with `findBook.run(env.DB, { id })`.

```sh
npm ci
npm run d1:setup
npm run d1:build
npm run d1:preview
```

In another terminal, send a request to the built Worker:

```sh
curl -i http://127.0.0.1:4173/books/1
```

It returns HTTP 200 and `{"title":"The Hobbit"}`. A lookup for `/books/999`
returns HTTP 404 and `null`. The sample uses a local D1 binding and a local
database ID so you can run it without a Cloudflare account.

Use the same `d1:build` step in CI before deploying a Worker. It prepares the
SQLite database that Reylo uses to analyze the SQL. Then [the Vite
config](vite.config.ts) runs `reylo/vite` alongside Cloudflare's plugin,
which puts the query in the Worker bundle. At runtime the query uses the D1
binding without loading a SQL file from the filesystem. The preview command
serves the built bundle, and `d1:setup` applies the sample migration to local D1.

[Reylo Cloudflare D1 documentation](https://reylo.dev/docs/d1)

[Reylo SQLite documentation](https://reylo.dev/docs/sqlite)
