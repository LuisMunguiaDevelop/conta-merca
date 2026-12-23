import type {
  Client,
  CreateClientInput,
  UpdateClientInput,
} from "../entities/client.js";

export interface ClientRepository {
  findAll(): Promise<Client[]>;
  findById(id: string): Promise<Client | null>;
  insert(input: CreateClientInput): Promise<Client>;
  update(id: string, input: UpdateClientInput): Promise<Client | null>;
  delete(id: string): Promise<boolean>;
}
