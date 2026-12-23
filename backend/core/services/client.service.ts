import type {
  Client,
  CreateClientInput,
  UpdateClientInput,
} from "../entities/client.js";
import type { ClientRepository } from "../ports/client.repository.js";

export class ClientService {
  constructor(private readonly clientRepository: ClientRepository) {}

  getClients(): Promise<Client[]> {
    return this.clientRepository.findAll();
  }

  getClientById(id: string): Promise<Client | null> {
    this.validateId(id);
    return this.clientRepository.findById(id.trim());
  }

  insertClient(input: CreateClientInput): Promise<Client> {
    const validated = this.validateClientInput(input);
    return this.clientRepository.insert(validated);
  }

  updateClient(
    id: string,
    input: UpdateClientInput,
  ): Promise<Client | null> {
    this.validateId(id);
    const validated = this.validateClientInput(input);
    return this.clientRepository.update(id.trim(), validated);
  }

  deleteClient(id: string): Promise<boolean> {
    this.validateId(id);
    return this.clientRepository.delete(id.trim());
  }

  private validateId(id: string): void {
    const trimmed = id.trim();
    if (!/^[1-9]\d*$/.test(trimmed)) {
      throw new Error("Client id must be a positive integer.");
    }
  }

  private validateClientInput(
    input: CreateClientInput,
  ): CreateClientInput {
    const name = input.name.trim();
    const phone = input.phone.trim();
    const favorBalance = input.favorBalance.trim();

    if (!name) {
      throw new Error("Client name is required.");
    }

    if (!/^(?:0|[1-9]\d*)(?:\.\d{1,12})?$/.test(favorBalance)) {
      throw new Error(
        "Favor balance must be a non-negative numeric value.",
      );
    }

    return { name, phone, favorBalance };
  }
}
