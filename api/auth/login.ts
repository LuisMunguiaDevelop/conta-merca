import type { IncomingMessage, ServerResponse } from "node:http";
import { handler } from "../../backend/bff/server.js";

export default async function login(
  request: IncomingMessage,
  response: ServerResponse,
) {
  request.url = "/api/auth/login";
  await handler(request, response);
}
