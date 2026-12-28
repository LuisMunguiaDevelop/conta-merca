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

/** The favor balance only changes through the favor functions, never by editing the client. */
export type UpdateClientInput = {
  name: string;
  phone: string;
};
