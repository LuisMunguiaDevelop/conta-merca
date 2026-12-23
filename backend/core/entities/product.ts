export type Product = {
  id: string;
  name: string;
  unitPrice: string;
};

export type CreateProductInput = {
  name: string;
  unitPrice: string | number;
};

export type UpdateProductInput = {
  name: string;
  unitPrice: string | number;
};
