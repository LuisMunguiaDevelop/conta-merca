import type { IncomingMessage, ServerResponse } from "node:http";
import { handler } from "../../backend/bff/server.js";

export default async function logout(
  request: IncomingMessage,
  response: ServerResponse,
) {
  request.url = "/api/auth/logout";
  await handler(request, response);
}
