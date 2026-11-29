import { DatabaseSync } from "node:sqlite";
import findBook from "./find-book.sql";

using db = new DatabaseSync("books.sqlite", { readOnly: true });
const book = findBook.runSync(db, { id: 1 });
console.log(book?.title);
