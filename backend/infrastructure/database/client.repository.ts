import type {
  Client,
  CreateClientInput,
  UpdateClientInput,
} from "../../core/entities/client.js";
import type { ClientRepository } from "../../core/ports/client.repository.js";
import { neonPool } from "./neon.js";

type ClientRow = {
  id: string | number;
  name: string;
  phone: string;
  favor_balance: string | number;
};

export class NeonClientRepository implements ClientRepository {
  async findAll(): Promise<Client[]> {
    const result = await neonPool.query<ClientRow>(
      `SELECT id, name, phone, favor_balance
       FROM public.clients
       ORDER BY id`,
    );

    return result.rows.map((row) => this.mapRow(row));
  }

  async findById(id: string): Promise<Client | null> {
    const result = await neonPool.query<ClientRow>(
      `SELECT id, name, phone, favor_balance
       FROM public.clients
       WHERE id = $1`,
      [id],
    );

    const row = result.rows[0];
    return row ? this.mapRow(row) : null;
  }

  async insert(input: CreateClientInput): Promise<Client> {
    const result = await neonPool.query<ClientRow>(
      `INSERT INTO public.clients (name, phone, favor_balance)
       VALUES ($1, $2, $3)
       RETURNING id, name, phone, favor_balance`,
      [input.name, input.phone, input.favorBalance],
    );

    const row = result.rows[0];
    if (!row) {
      throw new Error("The client insert did not return a record.");
    }

    return this.mapRow(row);
  }

  async update(
    id: string,
    input: UpdateClientInput,
  ): Promise<Client | null> {
    const result = await neonPool.query<ClientRow>(
      `UPDATE public.clients
       SET name = $2, phone = $3, favor_balance = $4
       WHERE id = $1
       RETURNING id, name, phone, favor_balance`,
      [id, input.name, input.phone, input.favorBalance],
    );

    const row = result.rows[0];
    return row ? this.mapRow(row) : null;
  }

  async delete(id: string): Promise<boolean> {
    const result = await neonPool.query(
      "DELETE FROM public.clients WHERE id = $1",
      [id],
    );

    return (result.rowCount ?? 0) > 0;
  }

  private mapRow(row: ClientRow): Client {
    return {
      id: String(row.id),
      name: row.name,
      phone: row.phone,
      favorBalance: String(row.favor_balance),
    };
  }
}
