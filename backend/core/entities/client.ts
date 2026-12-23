export type Client = {
  id: string;
  name: string;
  phone: string;
  favorBalance: string;
};

export type CreateClientInput = {
  name: string;
  phone: string;
  favorBalance: string;
};

export type UpdateClientInput = {
  name: string;
  phone: string;
  favorBalance: string;
};
