import { AuthService } from "../core/services/auth.service.js";
import { NeonAuthRepository } from "../infrastructure/database/auth.repository.js";
import { neonPool } from "../infrastructure/database/neon.js";

const [name, email, password, role = "cashier"] = process.argv.slice(2);

if (!name || !email || !password) {
  console.error(
    "Usage: npm run create-user -- <name> <email> <password> [admin|cashier]",
  );
  process.exitCode = 1;
} else if (role !== "admin" && role !== "cashier") {
  console.error("Role must be admin or cashier.");
  process.exitCode = 1;
} else {
  try {
    const service = new AuthService(new NeonAuthRepository());
    const user = await service.register({
      name,
      email,
      password,
      role,
    });
    console.log(`Created ${user.role} user ${user.email} (${user.id}).`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  } finally {
    await neonPool.end();
  }
}
