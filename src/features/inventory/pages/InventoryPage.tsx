import { useEffect, useMemo, useState } from "react";
import { AppShell } from "../../../shared/layout/AppShell";
import { createProduct, getProducts, updateProduct } from "../api/productsApi";
import { ProductDialog } from "../components/ProductDialog";
import type { Product, ProductInput } from "../types";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export function InventoryPage() {
  const [products, setProducts] = useState<Product[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getProducts().then((data) => {
      if (active) setProducts(data);
    }).catch((error: unknown) => {
      if (active) setLoadError(error instanceof Error ? error.message : "No se pudieron cargar los productos.");
    }).finally(() => {
      if (active) setLoading(false);
    });
    return () => { active = false; };
  }, []);

  const filteredProducts = useMemo(() => {
    const query = search.trim().toLocaleLowerCase();
    if (!query) return products;
    return products.filter((product) =>
      product.name.toLocaleLowerCase().includes(query) || String(product.id).includes(query),
    );
  }, [products, search]);

  async function saveProduct(input: ProductInput) {
    setSubmitting(true);
    setSubmitError(null);
    try {
      if (selectedProduct) {
        const updated = await updateProduct(selectedProduct.id, input);
        setProducts((current) => current.map((item) => item.id === updated.id ? updated : item).sort((a, b) => a.name.localeCompare(b.name)));
      } else {
        const created = await createProduct(input);
        setProducts((current) => [...current, created].sort((a, b) => a.name.localeCompare(b.name)));
      }
      setDialogOpen(false);
      setSelectedProduct(null);
    } catch (error) {
      setSubmitError(error instanceof Error ? error.message : "No se pudo guardar el producto.");
    } finally {
      setSubmitting(false);
    }
  }

  function closeDialog() {
    if (submitting) return;
    setDialogOpen(false);
    setSelectedProduct(null);
    setSubmitError(null);
  }

  return (
    <AppShell title="Inventario">
      <div className="content-card inventory-page-card">
        <div className="content-card-header inventory-page-header">
          <div>
            <p className="eyebrow">Administración de productos</p>
            <h2>Inventario</h2>
          </div>
          <button type="button" className="inventory-add-button" onClick={() => { setSelectedProduct(null); setSubmitError(null); setDialogOpen(true); }}>
            <span aria-hidden="true">+</span>Agregar producto
          </button>
        </div>
        <div className="clients-toolbar inventory-toolbar">
          <label className="search-field">
            <span>Buscar por nombre o ID</span>
            <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nombre o ID del producto" />
          </label>
          <span className="client-count-badge">{filteredProducts.length} {filteredProducts.length === 1 ? "producto" : "productos"}</span>
        </div>
        {loading ? <p className="table-message" role="status">Cargando productos…</p> : loadError ? <p className="table-message error" role="alert">{loadError}</p> : filteredProducts.length === 0 ? (
          <div className="empty-table">
            <p>{search ? "No se encontraron productos" : "Aún no hay productos"}</p>
            <span>{search ? "Prueba con otro nombre o ID." : "Agrega tu primer producto para comenzar."}</span>
          </div>
        ) : (
          <div className="spreadsheet-wrap">
            <table className="inventory-table">
              <thead><tr><th scope="col">ID</th><th scope="col">Nombre</th><th scope="col" className="inventory-price-cell">Precio unitario (USD)</th><th scope="col" className="inventory-action-cell"><span className="inventory-visually-hidden">Editar</span></th></tr></thead>
              <tbody>{filteredProducts.map((product) => (
                <tr
                  key={product.id}
                  className="inventory-row"
                  tabIndex={0}
                  aria-label={`Editar ${product.name}, producto ${product.id}`}
                  onClick={() => { setSelectedProduct(product); setSubmitError(null); }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === " ") {
                      event.preventDefault();
                      setSelectedProduct(product);
                      setSubmitError(null);
                    }
                  }}
                >
                  <td><span className="inventory-id-badge">#{product.id}</span></td>
                  <td className="inventory-product-name">{product.name}</td>
                  <td className="inventory-price-cell">{currency.format(product.unit_price)}</td>
                  <td className="inventory-action-cell"><span aria-hidden="true">✎</span></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
      {dialogOpen && <ProductDialog product={null} submitting={submitting} error={submitError} onClose={closeDialog} onSubmit={saveProduct} />}
      {selectedProduct && <ProductDialog product={selectedProduct} submitting={submitting} error={submitError} onClose={closeDialog} onSubmit={saveProduct} />}
    </AppShell>
  );
}
