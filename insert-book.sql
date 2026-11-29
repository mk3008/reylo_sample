INSERT INTO books (id, title)
VALUES (:id, :title)
RETURNING id, title;
