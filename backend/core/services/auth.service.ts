import {
  pbkdf2Sync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import type {
  AuthSession,
  LoginInput,
  RegisterUserInput,
  User,
  UserRole,
} from "../entities/user.js";
import type { AuthRepository } from "../ports/auth.repository.js";

const PASSWORD_ITERATIONS = 210_000;
const PASSWORD_KEY_LENGTH = 64;
const SESSION_DURATION_MS = 8 * 60 * 60 * 1000;

export class AuthService {
  constructor(private readonly authRepository: AuthRepository) {}

  register(input: RegisterUserInput): Promise<User> {
    const name = input.name.trim();
    const email = input.email.trim().toLowerCase();
    const role: UserRole = input.role ?? "cashier";

    if (!name) {
      throw new Error("User name is required.");
    }
    if (!this.isValidEmail(email)) {
      throw new Error("A valid email is required.");
    }
    if (input.password.length < 8) {
      throw new Error("Password must contain at least 8 characters.");
    }
    if (role !== "admin" && role !== "cashier") {
      throw new Error("Invalid user role.");
    }

    return this.authRepository
      .insertUser({
        name,
        email,
        password: input.password,
        role,
        passwordHash: this.hashPassword(input.password),
      })
      .then((credential) => this.toPublicUser(credential));
  }

  async login(input: LoginInput): Promise<AuthSession> {
    const email = input.email.trim().toLowerCase();
    if (!this.isValidEmail(email)) {
      throw new Error("A valid email is required.");
    }

    const credential = await this.authRepository.findCredentialByEmail(email);
    if (!credential || !this.verifyPassword(input.password, credential.passwordHash)) {
      throw new Error("Invalid email or password.");
    }

    const token = randomBytes(32).toString("base64url");
    const tokenHash = this.hashToken(token);
    const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

    await this.authRepository.insertSession(
      credential.id,
      tokenHash,
      expiresAt,
    );

    return {
      token,
      user: this.toPublicUser(credential),
      expiresAt: expiresAt.toISOString(),
    };
  }

  async validateSession(token: string): Promise<User | null> {
    if (!token) {
      return null;
    }

    const session = await this.authRepository.findSessionByTokenHash(
      this.hashToken(token),
    );
    if (!session) {
      return null;
    }

    if (new Date(session.expiresAt).getTime() <= Date.now()) {
      await this.authRepository.deleteSessionByTokenHash(session.tokenHash);
      return null;
    }

    return session.user;
  }

  logout(token: string): Promise<boolean> {
    if (!token) {
      return Promise.resolve(false);
    }
    return this.authRepository.deleteSessionByTokenHash(this.hashToken(token));
  }

  hashToken(token: string): string {
    return pbkdf2Sync(token, "auth-session", 1000, 32, "sha256").toString("hex");
  }

  private isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  }

  private hashPassword(password: string): string {
    const salt = randomBytes(16).toString("hex");
    const hash = pbkdf2Sync(
      password,
      salt,
      PASSWORD_ITERATIONS,
      PASSWORD_KEY_LENGTH,
      "sha256",
    ).toString("hex");
    return `pbkdf2$${PASSWORD_ITERATIONS}$${salt}$${hash}`;
  }

  private verifyPassword(password: string, storedHash: string): boolean {
    const parts = storedHash.split("$");
    if (parts.length !== 4 || parts[0] !== "pbkdf2") {
      return false;
    }

    const iterations = Number(parts[1]);
    const salt = parts[2];
    const expectedHex = parts[3];
    if (!iterations || !salt || !expectedHex) {
      return false;
    }

    const expected = Buffer.from(expectedHex, "hex");
    const actual = pbkdf2Sync(
      password,
      salt,
      iterations,
      expected.length,
      "sha256",
    );

    return expected.length === actual.length &&
      timingSafeEqual(expected, actual);
  }

  private toPublicUser<T extends User>(user: T): User {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    };
  }
}
