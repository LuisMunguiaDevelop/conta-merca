import { AuthService } from "../core/services/auth.service.js";
import { NeonAuthRepository } from "../infrastructure/database/auth.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const repository = new NeonAuthRepository();
const service = new AuthService(repository);
const testEmail = `auth-test-${Date.now()}@example.com`;
let temporaryUserId: string | null = null;

try {
  const registered = await service.register({
    name: "Usuario temporal",
    email: testEmail,
    password: "Temporal123!",
  });
  temporaryUserId = registered.id;
  console.log("Register result:", registered);

  const session = await service.login({
    email: testEmail,
    password: "Temporal123!",
  });
  if (session.user.id !== registered.id) {
    throw new Error("Login returned a different user.");
  }
  console.log("Login result: session created.");

  const validated = await service.validateSession(session.token);
  if (!validated || validated.id !== registered.id) {
    throw new Error("The created session could not be validated.");
  }
  console.log("Session verification: valid.");

  let invalidLoginRejected = false;
  try {
    await service.login({
      email: testEmail,
      password: "Incorrecta123!",
    });
  } catch {
    invalidLoginRejected = true;
  }
  if (!invalidLoginRejected) {
    throw new Error("Invalid credentials were accepted.");
  }
  console.log("Invalid login verification: rejected.");

  if (!(await service.logout(session.token))) {
    throw new Error("The session could not be removed.");
  }
  if (await service.validateSession(session.token)) {
    throw new Error("A logged-out session is still valid.");
  }
  console.log("Logout verification: session removed.");
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  if (temporaryUserId) {
    await neonPool.query(
      "DELETE FROM public.users WHERE id = $1",
      [temporaryUserId],
    );
    console.log("Test cleanup: temporary user and sessions removed.");
  }
  await neonPool.end();
}
