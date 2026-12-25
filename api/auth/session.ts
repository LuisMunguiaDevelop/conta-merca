import type { IncomingMessage, ServerResponse } from "node:http";
import { handler } from "../../backend/bff/server.js";

export default async function session(
  request: IncomingMessage,
  response: ServerResponse,
) {
  request.url = "/api/auth/session";
  await handler(request, response);
}
