export const behavior = {
  label: "Farbige Zug-Pop-ups",
  config: { layerId: "1a280682159-layer-11" }
};

export default async function install(app) {
  const layer = app.layers[app.config.layerId];
  if (!layer || typeof layer.createQuery !== "function") return;

  const text = (value, color, weight) => {
    const node = document.createElement("span");
    node.textContent = value;
    node.style.color = color;
    if (weight) node.style.fontWeight = weight;
    return node;
  };
  const row = (...nodes) => {
    const node = document.createElement("p");
    node.style.margin = "0 0 8px";
    node.style.lineHeight = "1.4";
    node.append(...nodes);
    return node;
  };
  const delayText = (seconds) => {
    const minutes = Math.round(Math.abs(Number(seconds ?? 0)) / 60);
    return `${minutes} ${minutes === 1 ? "Minute" : "Minuten"}`;
  };
  const dateText = (value) => {
    const time = Number(value);
    return Number.isFinite(time) && time > 0
      ? new Date(time).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short" })
      : "nicht verfügbar";
  };

  layer.popupEnabled = true;
  layer.popupTemplate = {
    title: "{linie} nach {destination}",
    outFields: [
      "linie", "destination", "trip_id", "last_stop", "next_stop", "delay_s",
      "section_end_ts", "status", "qualitaet", "quality", "datenstand", "ts", "bearing"
    ],
    content: async ({ graphic }) => {
      // The clicked map graphic may only carry renderer fields. Read the
      // current record to reliably obtain the human-readable `qualitaet` value.
      const objectId = graphic.attributes?.[layer.objectIdField];
      const result = objectId == null ? { features: [] } : await layer.queryFeatures({
        objectIds: [objectId],
        outFields: ["linie", "destination", "trip_id", "last_stop", "next_stop", "delay_s", "section_end_ts", "status", "qualitaet", "datenstand", "ts"],
        returnGeometry: false
      });
      const a = result.features[0]?.attributes ?? graphic.attributes ?? {};
      const root = document.createElement("div");
      const line = String(a.linie ?? "Zug");
      const destination = String(a.destination ?? "unbekanntes Ziel");
      const lastStop = String(a.last_stop ?? "unbekanntem Halt");
      const nextStop = String(a.next_stop ?? "unbekanntem Halt");
      const delay = Number(a.delay_s);
      const id = String(a.trip_id ?? "unbekannt");
      const sourceQuality = String(a.qualitaet ?? a.quality ?? "unbekannt");
      const segmentRow = row(
        text("Zwischen ", "#DDE6F5"),
        text(lastStop, "#DDE6F5", "700"),
        text(" und ", "#DDE6F5"),
        text(nextStop, "#DDE6F5", "700")
      );
      root.append(
        row(text(line, "#FFFFFF", "700"), text(` → ${destination}`, "#DDE6F5")),
        segmentRow,
        row(text(`Zugkennung: ${id}`, "#DDE6F5"))
      );

      if (!Number.isFinite(delay)) {
        root.append(row(text("Verspätung nicht verfügbar", "#DDE6F5", "700")));
      } else if (delay < 60) {
        root.append(row(text("Pünktlich · unter 1 Minute Verspätung", "#79B8FF", "700")));
      } else if (delay < 300) {
        root.append(row(text(`Leicht verspätet · +${delayText(delay)}`, "#F2A541", "700")));
      } else {
        root.append(row(text(`Stark verspätet · +${delayText(delay)}`, "#FF5A5A", "700")));
      }

      const arrivalMs = Number(a.section_end_ts);
      if (Number.isFinite(arrivalMs) && arrivalMs > 0) {
        const mins = Math.max(0, Math.ceil((arrivalMs - Date.now()) / 60000));
        const arrivalLabel = `${mins} ${mins === 1 ? "Minute" : "Minuten"}`;
        root.append(row(text(`Nächster Halt: ${nextStop} · voraussichtlich in ${arrivalLabel}`, "#79B8FF", "700")));
      } else {
        root.append(row(text(`Nächster Halt: ${nextStop} · Ankunftszeit nicht verfügbar`, "#DDE6F5")));
      }

      root.append(
        row(text(`Status: ${String(a.status ?? "unbekannt")} · Positionsquelle: ${sourceQuality}`, "#DDE6F5")),
        row(text(`Datenstand: ${dateText(a.datenstand ?? a.ts)}`, "#DDE6F5"))
      );
      return root;
    }
  };
}
