import { useEffect, useState } from "react";
import { AppShell } from "../../../shared/layout/AppShell";
import { formatDate } from "../../../shared/utils/formatDate";
import { createSellDate, getSellDates } from "../api/sellDatesApi";
import { AddSellDateDialog } from "../components/AddSellDateDialog";
import type { SellDate } from "../types";

export function SellDatesPage() {
  const [sellDates, setSellDates] = useState<SellDate[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;

    async function loadSellDates() {
      try {
        const data = await getSellDates();
        if (active) setSellDates(data);
      } catch (error) {
        if (active) {
          setLoadError(
            error instanceof Error ? error.message : "Couldn't load sell dates.",
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    void loadSellDates();
    return () => {
      active = false;
    };
  }, []);

  async function handleAddSellDate(date: string, changeValue: number) {
    setSubmitting(true);
    setSubmitError(null);

    try {
      const created = await createSellDate(date, changeValue);
      setSellDates((current) =>
        [...current, created].sort(
          (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
        ),
      );
      setDialogOpen(false);
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Couldn't register the sell date.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AppShell title="Sell dates">
      <div className="content-card">
        <div className="content-card-header">
          <div>
            <p className="eyebrow">Sales management</p>
            <h2>Sell dates</h2>
          </div>
          <button type="button" onClick={() => setDialogOpen(true)}>
            Register sell date
          </button>
        </div>

        {loading ? (
          <p className="table-message" role="status">Loading sell dates…</p>
        ) : loadError ? (
          <p className="table-message error" role="alert">{loadError}</p>
        ) : sellDates.length === 0 ? (
          <div className="empty-table">
            <p>No sell dates yet</p>
            <span>Register your first sell date to get started.</span>
          </div>
        ) : (
          <div className="sell-dates-table" role="table" aria-label="Sell dates">
            <div className="sell-date-row table-head" role="row">
              <span role="columnheader">Date</span>
              <span role="columnheader">Change value (MXN per USD)</span>
            </div>
            {sellDates.map((sellDate) => (
              <div className="sell-date-row" role="row" key={sellDate.id}>
                <span role="cell">{formatDate(sellDate.date)}</span>
                <span role="cell">
                  {sellDate.change_value === null
                    ? "—"
                    : sellDate.change_value.toLocaleString("es-MX", {
                        style: "currency",
                        currency: "MXN",
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 4,
                      })}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <AddSellDateDialog
        open={dialogOpen}
        submitting={submitting}
        error={submitError}
        onClose={() => {
          if (submitting) return;
          setDialogOpen(false);
          setSubmitError(null);
        }}
        onSubmit={handleAddSellDate}
      />
    </AppShell>
  );
}
