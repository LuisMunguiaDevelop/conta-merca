import type {
  AuthCredential,
  RegisterUserInput,
  User,
  UserRole,
} from "../../core/entities/user.js";
import type {
  AuthRepository,
  StoredAuthSession,
} from "../../core/ports/auth.repository.js";
import { neonPool } from "./neon.js";

type UserRow = {
  id: string | number;
  name: string;
  email: string;
  role: UserRole;
  created_at: string | Date;
};

type CredentialRow = UserRow & {
  password_hash: string;
};

type SessionRow = {
  token_hash: string;
  expires_at: string | Date;
  id: string | number;
  name: string;
  email: string;
  role: UserRole;
  created_at: string | Date;
};

export class NeonAuthRepository implements AuthRepository {
  async findCredentialByEmail(email: string): Promise<AuthCredential | null> {
    const result = await neonPool.query<CredentialRow>(
      `SELECT id, name, email, password_hash, role, created_at
       FROM public.users
       WHERE email = $1`,
      [email],
    );

    const row = result.rows[0];
    return row ? this.mapCredential(row) : null;
  }

  async findUserById(id: string): Promise<User | null> {
    const result = await neonPool.query<UserRow>(
      `SELECT id, name, email, role, created_at
       FROM public.users
       WHERE id = $1`,
      [id],
    );

    const row = result.rows[0];
    return row ? this.mapUser(row) : null;
  }

  async insertUser(
    input: RegisterUserInput & { passwordHash: string },
  ): Promise<AuthCredential> {
    const result = await neonPool.query<CredentialRow>(
      `INSERT INTO public.users
         (name, email, password_hash, role)
       VALUES ($1, $2, $3, $4)
       RETURNING id, name, email, password_hash, role, created_at`,
      [input.name, input.email, input.passwordHash, input.role ?? "cashier"],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("The user insert did not return a record.");
    }

    return this.mapCredential(row);
  }

  async insertSession(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void> {
    await neonPool.query(
      `INSERT INTO public.auth_sessions
         (user_id, token_hash, expires_at)
       VALUES ($1, $2, $3)`,
      [userId, tokenHash, expiresAt],
    );
  }

  async findSessionByTokenHash(
    tokenHash: string,
  ): Promise<StoredAuthSession | null> {
    const result = await neonPool.query<SessionRow>(
      `SELECT s.token_hash, s.expires_at,
              u.id, u.name, u.email, u.role, u.created_at
       FROM public.auth_sessions s
       JOIN public.users u ON u.id = s.user_id
       WHERE s.token_hash = $1`,
      [tokenHash],
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }

    return {
      tokenHash: row.token_hash,
      expiresAt: new Date(row.expires_at).toISOString(),
      user: {
        id: String(row.id),
        name: row.name,
        email: row.email,
        role: row.role,
        createdAt: new Date(row.created_at).toISOString(),
      },
    };
  }

  async deleteSessionByTokenHash(tokenHash: string): Promise<boolean> {
    const result = await neonPool.query(
      "DELETE FROM public.auth_sessions WHERE token_hash = $1",
      [tokenHash],
    );
    return (result.rowCount ?? 0) > 0;
  }

  private mapUser(row: UserRow): User {
    return {
      id: String(row.id),
      name: row.name,
      email: row.email,
      role: row.role,
      createdAt: new Date(row.created_at).toISOString(),
    };
  }

  private mapCredential(row: CredentialRow): AuthCredential {
    return {
      ...this.mapUser(row),
      passwordHash: row.password_hash,
    };
  }
}
