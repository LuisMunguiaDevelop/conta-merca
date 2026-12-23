import type {
  AuthCredential,
  RegisterUserInput,
  User,
  UserRole,
} from "../entities/user.js";

export type StoredAuthSession = {
  tokenHash: string;
  user: User;
  expiresAt: string;
};

export interface AuthRepository {
  findCredentialByEmail(email: string): Promise<AuthCredential | null>;
  findUserById(id: string): Promise<User | null>;
  insertUser(
    input: RegisterUserInput & { passwordHash: string },
  ): Promise<AuthCredential>;
  insertSession(
    userId: string,
    tokenHash: string,
    expiresAt: Date,
  ): Promise<void>;
  findSessionByTokenHash(tokenHash: string): Promise<StoredAuthSession | null>;
  deleteSessionByTokenHash(tokenHash: string): Promise<boolean>;
}

