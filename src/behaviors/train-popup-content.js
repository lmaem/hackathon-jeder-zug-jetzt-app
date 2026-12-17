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
  const minutes = (seconds) => `${Math.round(Math.abs(Number(seconds ?? 0)) / 60)} Min.`;

  layer.popupEnabled = true;
  layer.popupTemplate = {
    title: "{linie} · Live-Zugposition",
    outFields: ["linie", "trip_id", "last_stop", "next_stop", "delay_s", "section_end_ts", "status", "quality"],
    content: ({ graphic }) => {
      const a = graphic.attributes ?? {};
      const root = document.createElement("div");
      const line = String(a.linie ?? "Zug");
      const lastStop = String(a.last_stop ?? "unbekanntem Halt");
      const nextStop = String(a.next_stop ?? "unbekanntem Halt");
      const delay = Number(a.delay_s);
      const id = String(a.trip_id ?? "unbekannt");
      root.append(
        row(text(line, "#FFFFFF", "700"), text(` · Zugkennung: ${id}`, "#DDE6F5")),
        row(text(`Aktuell zwischen ${lastStop} und ${nextStop}`, "#DDE6F5"))
      );
      if (!Number.isFinite(delay)) {
        root.append(row(text("Verspätung nicht verfügbar", "#DDE6F5", "700")));
      } else if (delay < 60) {
        root.append(row(text("Pünktlich · unter 1 Minute Verspätung", "#79B8FF", "700")));
      } else if (delay < 300) {
        root.append(row(text(`Leicht verspätet · ${minutes(delay)}`, "#F2A541", "700")));
      } else {
        root.append(row(text(`Stark verspätet · ${minutes(delay)}`, "#FF5A5A", "700")));
      }
      const arrivalMs = Number(a.section_end_ts);
      if (Number.isFinite(arrivalMs) && arrivalMs > 0) {
        const mins = Math.max(0, Math.ceil((arrivalMs - Date.now()) / 60000));
        root.append(row(text(`Nächster Halt: ${nextStop} · voraussichtlich in ${mins} Min.`, "#79B8FF", "700")));
      } else {
        root.append(row(text(`Nächster Halt: ${nextStop} · Ankunftszeit nicht verfügbar`, "#DDE6F5")));
      }
      root.append(row(text(`Status: ${String(a.status ?? "unbekannt")} · Datenqualität: ${String(a.quality ?? "unbekannt")}`, "#DDE6F5")));
      return root;
    }
  };
}
