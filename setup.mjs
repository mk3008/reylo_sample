import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync("books.sqlite");

db.exec(`
  CREATE TABLE IF NOT EXISTS books (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL
  ) STRICT;

  INSERT OR IGNORE INTO books (id, title) VALUES (1, 'The Hobbit');
`);
db.close();
