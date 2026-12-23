import { useEffect, useRef, useState, type FormEvent } from "react";
import { AppShell } from "../../../shared/layout/AppShell";
import {
  createBankAccount,
  deleteBankAccount,
  getBankAccounts,
  updateBankAccount,
} from "../api/bankAccountsApi";
import { DEFAULT_BANK_ACCOUNT_KEY, type BankAccount } from "../types";

export function ConfigurationPage() {
  const [accounts, setAccounts] = useState<BankAccount[]>([]);
  const [defaultAccountId, setDefaultAccountId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [addDialogOpen, setAddDialogOpen] = useState(false);
  const addNameInputRef = useRef<HTMLInputElement>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [accountToDelete, setAccountToDelete] = useState<BankAccount | null>(null);
  const [newName, setNewName] = useState("");
  const [newBankAccount, setNewBankAccount] = useState("");
  const [editingAccountNumber, setEditingAccountNumber] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [editingBankAccount, setEditingBankAccount] = useState("");

  useEffect(() => {
    if (!addDialogOpen) return;
    setNewName("");
    setNewBankAccount("");
    setActionError(null);
    window.requestAnimationFrame(() => addNameInputRef.current?.focus());
  }, [addDialogOpen]);

  useEffect(() => {
    if (!addDialogOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) setAddDialogOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [addDialogOpen, saving]);

  useEffect(() => {
    if (!accountToDelete) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && deletingId === null) {
        setAccountToDelete(null);
        setActionError(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [accountToDelete, deletingId]);

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const data = await getBankAccounts();
        if (!active) return;
        setAccounts(data);
        try {
          const storedDefaultId = window.localStorage.getItem(
            DEFAULT_BANK_ACCOUNT_KEY,
          );
          if (storedDefaultId && data.some((account) => account.bank_account === storedDefaultId)) {
            setDefaultAccountId(storedDefaultId);
          } else if (storedDefaultId) {
            window.localStorage.removeItem(DEFAULT_BANK_ACCOUNT_KEY);
          }
        } catch {
          setActionError("No se pudo leer la cuenta bancaria predeterminada guardada en este dispositivo.");
        }
      } catch (error) {
        if (active) {
          setLoadError(
            error instanceof Error ? error.message : "No se pudieron cargar las cuentas bancarias.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setActionError(null);
    setMessage(null);
    try {
      const created = await createBankAccount({
        name: newName,
        bank_account: newBankAccount,
      });
      setAccounts((current) =>
        [...current, created].sort((first, second) =>
          first.name.localeCompare(second.name),
        ),
      );
      setNewName("");
      setNewBankAccount("");
      setAddDialogOpen(false);
      setMessage("Cuenta bancaria agregada.");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "No se pudo agregar la cuenta bancaria.",
      );
    } finally {
      setSaving(false);
    }
  }

  function beginEdit(account: BankAccount) {
    setEditingAccountNumber(account.bank_account);
    setEditingName(account.name);
    setEditingBankAccount(account.bank_account);
    setActionError(null);
    setMessage(null);
  }

  async function handleUpdate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (editingAccountNumber === null) return;
    setSaving(true);
    setActionError(null);
    setMessage(null);
    try {
      const updated = await updateBankAccount(editingAccountNumber, {
        name: editingName,
        bank_account: editingBankAccount,
      });
      setAccounts((current) =>
        current
          .map((account) =>
            account.bank_account === editingAccountNumber ? updated : account,
          )
          .sort((first, second) => first.name.localeCompare(second.name)),
      );
      if (defaultAccountId === editingAccountNumber) {
        window.localStorage.setItem(DEFAULT_BANK_ACCOUNT_KEY, updated.bank_account);
        setDefaultAccountId(updated.bank_account);
      }
      setEditingAccountNumber(null);
      setMessage("Cuenta bancaria actualizada.");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "No se pudo actualizar la cuenta bancaria.",
      );
    } finally {
      setSaving(false);
    }
  }

  function handleSetDefault(account: BankAccount) {
    setActionError(null);
    setMessage(null);
    try {
      window.localStorage.setItem(DEFAULT_BANK_ACCOUNT_KEY, account.bank_account);
      setDefaultAccountId(account.bank_account);
      setMessage(`${account.name} ahora es la cuenta bancaria predeterminada en este dispositivo.`);
    } catch {
      setActionError("No se pudo guardar la cuenta bancaria predeterminada en este navegador.");
    }
  }

  async function handleDelete(account: BankAccount) {
    if (accounts.length <= 1 || account.bank_account === defaultAccountId) return;
    setDeletingId(account.bank_account);
    setActionError(null);
    setMessage(null);
    try {
      await deleteBankAccount(account.bank_account);
      setAccounts((current) =>
        current.filter((item) => item.bank_account !== account.bank_account),
      );
      setAccountToDelete(null);
      setMessage("Cuenta bancaria eliminada.");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "No se pudo eliminar la cuenta bancaria.",
      );
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <AppShell title="Configuración">
      <div className="content-card configuration-card">
        <div className="content-card-header">
          <div>
            <p className="eyebrow">Configuración de la aplicación</p>
            <h2>Configuración</h2>
          </div>
        </div>

        <section className="configuration-section" aria-labelledby="bank-accounts-title">
          <div className="configuration-section-heading">
            <div>
              <h3 id="bank-accounts-title">Cuentas bancarias</h3>
              <p>Administra las cuentas bancarias disponibles para los pagos.</p>
            </div>
            <button
              type="button"
              onClick={() => setAddDialogOpen(true)}
              disabled={loading || loadError !== null}
            >
              <span className="configuration-add-icon" aria-hidden="true">+</span>
              Agregar cuenta bancaria
            </button>
          </div>

          {loadError ? (
            <p className="table-message error" role="alert">{loadError}</p>
          ) : loading ? (
            <p className="table-message" role="status">Cargando cuentas bancarias..</p>
          ) : accounts.length === 0 ? (
            <div className="empty-table">
              <span className="configuration-empty-icon" aria-hidden="true">&#x25A4;</span>
              <p>Aún no hay cuentas bancarias</p>
              <span>Agrega una cuenta bancaria para que esté disponible en la aplicación.</span>
            </div>
          ) : (
            <div className="bank-accounts-table">
              <table aria-label="Cuentas bancarias">
                <thead>
                  <tr>
                    <th scope="col">Nombre</th>
                    <th scope="col">Cuenta</th>
                    <th scope="col">Predeterminada</th>
                    <th scope="col" className="configuration-actions-heading">Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {accounts.map((account) => (
                    <tr key={account.bank_account}>
                      {editingAccountNumber === account.bank_account ? (
                        <td colSpan={4}>
                          <form className="configuration-edit-form" onSubmit={(event) => void handleUpdate(event)}>
                            <label>
                              <span className="visually-hidden">Nombre</span>
                              <input value={editingName} onChange={(event) => setEditingName(event.target.value)} required maxLength={120} disabled={saving} />
                            </label>
                            <label>
                              <span className="visually-hidden">Cuenta</span>
                              <input value={editingBankAccount} onChange={(event) => setEditingBankAccount(event.target.value)} required maxLength={100} disabled={saving} />
                            </label>
                            <span className="configuration-edit-default">{account.bank_account === defaultAccountId ? "Predeterminada" : <>&mdash;</>}</span>
                            <span className="bank-account-actions">
                              <button type="submit" disabled={saving}>Guardar</button>
                              <button type="button" className="ghost" onClick={() => setEditingAccountNumber(null)} disabled={saving}>Cancelar</button>
                            </span>
                          </form>
                        </td>
                      ) : (
                        <>
                          <td>
                            <span className="configuration-account-name">
                              <svg className="configuration-bank-icon" viewBox="0 0 24 24" aria-hidden="true">
                                <path d="M3 9h18M5 9v9m4-9v9m6-9v9m4-9v9M3 21h18M12 3 2 8h20L12 3Z" />
                              </svg>
                              <strong>{account.name}</strong>
                            </span>
                          </td>
                          <td className="bank-account-number">{account.bank_account}</td>
                          <td>
                            {account.bank_account === defaultAccountId ? (
                              <span className="default-bank-badge"><span aria-hidden="true">&#10003;</span> Predeterminada</span>
                            ) : (
                              <button type="button" className="ghost" onClick={() => handleSetDefault(account)} disabled={saving || deletingId !== null}>
                                Establecer como predeterminada
                              </button>
                            )}
                          </td>
                          <td className="bank-account-actions configuration-actions-cell">
                            <button type="button" className="ghost configuration-action-button" onClick={() => beginEdit(account)} disabled={saving || deletingId !== null}>
                              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m14 5 5 5M4 20l4.5-1 10-10a2.12 2.12 0 0 0-3-3l-10 10L4 20Z" /></svg>
                              Editar
                            </button>
                            <button
                              type="button"
                              className="ghost danger-ghost configuration-action-button"
                              onClick={() => { setActionError(null); setAccountToDelete(account); }}
                              disabled={accounts.length <= 1 || account.bank_account === defaultAccountId || saving || deletingId !== null}
                              title={account.bank_account === defaultAccountId ? "Elige otra cuenta predeterminada antes de eliminar esta." : accounts.length <= 1 ? "Debe quedar al menos una cuenta bancaria." : undefined}
                            >
                              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M5 7l1 14h12l1-14M9 7V4h6v3" /></svg>
                              {deletingId === account.bank_account ? <>Eliminando&#x2026;</> : "Eliminar"}
                            </button>
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {actionError && !addDialogOpen && <p className="table-message error" role="alert">{actionError}</p>}
          {message && (
            <div className="configuration-success" role="status">
              <span className="configuration-success-icon" aria-hidden="true">&#10003;</span>
              <span>{message}</span>
              <button type="button" aria-label="Ocultar aviso" onClick={() => setMessage(null)}>&#215;</button>
            </div>
          )}
        </section>
      </div>

      {addDialogOpen && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !saving) {
              setAddDialogOpen(false);
              setActionError(null);
            }
          }}
        >
          <section
            className="dialog configuration-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-bank-account-title"
          >
            <div className="dialog-header">
              <div>
                <p className="eyebrow">Cuentas bancarias</p>
                <h2 id="add-bank-account-title">Agregar cuenta bancaria</h2>
              </div>
              <button
                type="button"
                className="dialog-close"
                aria-label="Cerrar diálogo"
                onClick={() => {
                  setAddDialogOpen(false);
                  setActionError(null);
                }}
                disabled={saving}
              >
                x
              </button>
            </div>
            <form className="dialog-form" onSubmit={(event) => void handleAdd(event)}>
              <label>
                Nombre
                <input
                  ref={addNameInputRef}
                  value={newName}
                  onChange={(event) => setNewName(event.target.value)}
                  required
                  maxLength={120}
                  disabled={saving}
                />
              </label>
              <label>
                Cuenta
                <input
                  value={newBankAccount}
                  onChange={(event) => setNewBankAccount(event.target.value)}
                  required
                  maxLength={100}
                  disabled={saving}
                />
              </label>
              {actionError && <p className="error" role="alert">{actionError}</p>}
              <div className="dialog-actions">
                <button
                  type="button"
                  className="ghost"
                  onClick={() => {
                    setAddDialogOpen(false);
                    setActionError(null);
                  }}
                  disabled={saving}
                >
                  Cancelar
                </button>
                <button type="submit" disabled={saving}>
                  {saving ? "Guardando…" : "Agregar cuenta bancaria"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {accountToDelete && (
        <div
          className="dialog-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && deletingId === null) setAccountToDelete(null);
          }}
        >
          <section
            className="dialog configuration-dialog"
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="delete-bank-account-title"
            aria-describedby="delete-bank-account-description"
          >
            <div className="dialog-header">
              <div>
                <p className="eyebrow">Cuentas bancarias</p>
                <h2 id="delete-bank-account-title">Eliminar cuenta bancaria</h2>
              </div>
            </div>
            <p id="delete-bank-account-description">
              ¿Seguro que quieres eliminar <strong>{accountToDelete.name}</strong> ({accountToDelete.bank_account})?
            </p>
            {actionError && <p className="error" role="alert">{actionError}</p>}
            <div className="dialog-actions">
              <button type="button" className="ghost" onClick={() => { setAccountToDelete(null); setActionError(null); }} disabled={deletingId !== null}>
                Cancelar
              </button>
              <button
                type="button"
                className="ghost danger-ghost"
                onClick={() => void handleDelete(accountToDelete)}
                disabled={deletingId !== null}
              >
                {deletingId === accountToDelete.bank_account ? "Eliminando…" : "Eliminar cuenta"}
              </button>
            </div>
          </section>
        </div>
      )}
    </AppShell>
  );
}
