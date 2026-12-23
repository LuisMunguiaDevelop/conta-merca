import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Product, ProductInput } from "../types";

type ProductDialogProps = {
  product: Product | null;
  submitting: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (input: ProductInput) => Promise<void>;
};

export function ProductDialog({ product, submitting, error, onClose, onSubmit }: ProductDialogProps) {
  const nameRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [unitPrice, setUnitPrice] = useState("");
  const editing = product !== null;

  useEffect(() => {
    if (!product) {
      setName("");
      setUnitPrice("");
    } else {
      setName(product.name);
      setUnitPrice(String(product.unit_price));
    }
    window.requestAnimationFrame(() => nameRef.current?.focus());
  }, [product?.id, editing]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [submitting, onClose]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const parsedPrice = Number(unitPrice);
    if (!name.trim() || !Number.isFinite(parsedPrice) || parsedPrice < 0) return;
    await onSubmit({ name: name.trim(), unit_price: parsedPrice });
  }

  return (
    <div className="dialog-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !submitting) onClose();
    }}>
      <section className="dialog inventory-product-dialog" role="dialog" aria-modal="true" aria-labelledby="product-dialog-title">
        <div className="dialog-header inventory-product-dialog-header">
          <div>
            <p className="eyebrow">{editing ? `Producto #${product.id}` : "Nuevo producto"}</p>
            <h2 id="product-dialog-title">{editing ? "Editar producto" : "Agregar producto"}</h2>
          </div>
          <button type="button" className="dialog-close" aria-label="Cerrar" onClick={onClose} disabled={submitting}>×</button>
        </div>
        <form className="dialog-form inventory-product-form" onSubmit={handleSubmit}>
          <label>
            Nombre
            <input ref={nameRef} type="text" value={name} onChange={(event) => setName(event.target.value)} required maxLength={160} placeholder="Ej. Playera" disabled={submitting} />
          </label>
          <label>
            Precio unitario (USD)
            <span className="inventory-price-input">
              <span aria-hidden="true">$</span>
              <input type="number" min="0" step="0.01" inputMode="decimal" value={unitPrice} onChange={(event) => setUnitPrice(event.target.value)} required placeholder="0.00" disabled={submitting} />
            </span>
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="dialog-actions">
            <button type="button" className="ghost" onClick={onClose} disabled={submitting}>Cancelar</button>
            <button type="submit" disabled={submitting || !name.trim() || !unitPrice || !Number.isFinite(Number(unitPrice)) || Number(unitPrice) < 0}>
              {submitting ? "Guardando…" : editing ? "Guardar cambios" : "Agregar producto"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
