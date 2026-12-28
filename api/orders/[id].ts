import type { IncomingMessage, ServerResponse } from "node:http";
import { handler } from "conta-merca/api-handler";

export default async function api(request: IncomingMessage, response: ServerResponse) {
  await handler(request, response);
}
