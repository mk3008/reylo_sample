import { DatabaseSync } from "node:sqlite";
import findBook from "./find-book.sql";
import insertBook from "./insert-book.sql";

using db = new DatabaseSync("books.sqlite");
const params = { id: 2, title: "The Silmarillion" };

db.exec("BEGIN");
try {
  const inserted = insertBook.runSync(db, params);
  console.log("books RETURNING:", inserted);

  const duplicate = insertBook.trySync(db, params);
  if (duplicate.error?.code !== "SQLITE_CONSTRAINT_PRIMARYKEY") {
    throw new Error("Expected a duplicate book ID.", { cause: duplicate.error });
  }
  console.log("books duplicate:", duplicate.error.code);
} finally {
  db.exec("ROLLBACK");
}

console.log("books after ROLLBACK:", findBook.runSync(db, { id: params.id }));
