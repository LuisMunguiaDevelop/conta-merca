import { useState } from "react";
import { AppShell } from "../../../shared/layout/AppShell";
import { BulkOrderWizard } from "../components/BulkOrderWizard";
import { WhatsAppOrderImport } from "../components/WhatsAppOrderImport";

type Mode = "manual" | "whatsapp";

function getInitialMode(): Mode {
  const params = new URLSearchParams(window.location.hash.split("?")[1] ?? "");
  return params.get("mode") === "whatsapp" ? "whatsapp" : "manual";
}

export function BulkOrdersPage() {
  const [mode, setMode] = useState<Mode>(getInitialMode);
  // An opened mode stays mounted so switching doesn't lose what was entered.
  const [opened, setOpened] = useState<ReadonlySet<Mode>>(() => new Set([mode]));

  function openMode(nextMode: Mode) {
    setMode(nextMode);
    setOpened((current) => new Set([...current, nextMode]));
  }

  return (
    <AppShell title="Agregar pedidos">
      <div className="bulk-mode-switch" role="group" aria-label="Cómo agregar los pedidos">
        <button type="button" aria-pressed={mode === "whatsapp"} onClick={() => openMode("whatsapp")}>Pegar lista de WhatsApp</button>
        <button type="button" aria-pressed={mode === "manual"} onClick={() => openMode("manual")}>Elegir manualmente</button>
      </div>
      {opened.has("whatsapp") && <div hidden={mode !== "whatsapp"}><WhatsAppOrderImport /></div>}
      {opened.has("manual") && <div hidden={mode !== "manual"}><BulkOrderWizard /></div>}
    </AppShell>
  );
}
