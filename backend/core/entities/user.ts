export type UserRole = "admin" | "cashier";

export type User = {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: string;
};

export type AuthCredential = User & {
  passwordHash: string;
};

export type RegisterUserInput = {
  name: string;
  email: string;
  password: string;
  role?: UserRole;
};

export type LoginInput = {
  email: string;
  password: string;
};

export type AuthSession = {
  token: string;
  user: User;
  expiresAt: string;
};

