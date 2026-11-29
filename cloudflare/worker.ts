import type { D1Database } from "@cloudflare/workers-types";
import findBook from "../find-book.sql";

export default {
  async fetch(request: Request, env: { DB: D1Database }): Promise<Response> {
    const match = /^\/books\/([1-9]\d*)$/.exec(new URL(request.url).pathname);
    if (request.method !== "GET" || !match) {
      return Response.json(null, { status: 404 });
    }

    const id = Number(match[1]);
    if (!Number.isSafeInteger(id)) {
      return Response.json(null, { status: 400 });
    }

    const book = await findBook.run(env.DB, { id });
    return Response.json(book, { status: book ? 200 : 404 });
  },
};
