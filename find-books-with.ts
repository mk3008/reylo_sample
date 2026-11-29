import { DatabaseSync } from "node:sqlite";
import findBook from "./find-book.sql";

using db = new DatabaseSync("books.sqlite", { readOnly: true });
const getBook = findBook.with(db);

console.log((await getBook({ id: 1 }))?.title);
console.log((await getBook({ id: 2 }))?.title);
