export const behavior = {
  label: "Live-Verspätungsmonitor",
  mounts: ["train-delay-monitor"],
  config: {
    layerId: "1a280682159-layer-11",
    mountId: "train-delay-monitor"
  }
};

export default async function install(app) {
  const mount = app.getMount(app.config.mountId);
  const layer = app.layers[app.config.layerId];
  const status = document.createElement("p");
  status.setAttribute("role", "status");
  status.style.margin = "0 0 var(--calcite-spacing-sm)";
  status.textContent = "Live-Daten werden vorbereitet…";
  const kpis = document.createElement("section");
  kpis.className = "train-kpi-grid";
  const kpiDefs = [
    ["Aktive Züge", "active"],
    ["≥ 5 min verspätet", "critical"],
    ["Ø Verspätung", "average"],
    ["Gesamtverspätung", "total"]
  ];
  const kpiValues = {};
  for (const [label, key] of kpiDefs) {
    const card = document.createElement("div");
    card.className = "train-kpi";
    const value = document.createElement("strong");
    const caption = document.createElement("span");
    caption.textContent = label;
    card.append(value, caption);
    kpis.append(card);
    kpiValues[key] = value;
  }
  const listControls = document.createElement("div");
  listControls.className = "train-list-controls";
  const viewToggle = document.createElement("calcite-button");
  viewToggle.setAttribute("appearance", "outline");
  viewToggle.setAttribute("kind", "neutral");
  viewToggle.setAttribute("scale", "s");
  viewToggle.setAttribute("icon-start", "view-visible");
  viewToggle.textContent = "Nur Züge in Kartenausdehnung";
  viewToggle.setAttribute("aria-pressed", "false");
  listControls.append(viewToggle);
  const rows = document.createElement("calcite-list");
  rows.setAttribute("label", "Verspätungsdiagramm je Zug");
  rows.setAttribute("selection-mode", "none");
  mount.replaceChildren(status, kpis, listControls, rows);

  if (!layer || typeof layer.createQuery !== "function") {
    status.textContent = "Der Zugpositionslayer ist nicht verfügbar.";
    return;
  }

  const layerView = await app.view.whenLayerView(layer);
  let highlight = null;
  let selectedObjectId = null;
  let listInViewOnly = false;
  let stateGeometry = null;
  let trainWhere = null;
  let trainFilterLabel = "";
  let stateName = "Deutschland";
  const regionTitle = document.querySelector("#app-region-right > h2 span");
  const updateRegionTitle = () => {
    const area = stateName;
    const filterSuffix = trainFilterLabel ? ` (${trainFilterLabel})` : "";
    if (regionTitle) regionTitle.textContent = `Gesamtlage ${area}${filterSuffix}`;
  };
  updateRegionTitle();
  let disposed = false;
  let pending = false;
  let timer = null;
  const fmtMinutes = (seconds) => {
    const sign = seconds < 0 ? "−" : "";
    const minutes = Math.round(Math.abs(seconds) / 60);
    if (minutes > 120) {
      const hours = Math.floor(minutes / 60);
      const rest = minutes % 60;
      return `${sign}${hours} Stunden ${rest} min`;
    }
    return `${sign}${minutes} min`;
  };
  const delayDescription = (seconds) => {
    const minutes = Math.round(Math.abs(seconds) / 60);
    return `Aktuelle Verspätung ${minutes} ${minutes === 1 ? "Minute" : "Minuten"}.`;
  };

  async function refresh() {
    pending = false;
    if (disposed) return;
    try {
      const query = layer.createQuery();
      query.outFields = [layer.objectIdField, "trip_id", "delay_s", "ts", "linie", "last_stop", "next_stop"];
      query.returnGeometry = false;
      query.where = trainWhere || "1=1";
      if (stateGeometry) {
        query.geometry = stateGeometry;
        query.spatialRelationship = "intersects";
      }
      // Keep KPI cards scoped to the active area filters, but optionally narrow
      // only the list to the records currently drawn in the map extent.
      const result = await layer.queryFeatures(query);
      let listResult = result;
      if (listInViewOnly) {
        const listQuery = layer.createQuery();
        listQuery.where = query.where;
        listQuery.geometry = app.view.extent;
        listQuery.spatialRelationship = "intersects";
        listQuery.outFields = query.outFields;
        listQuery.returnGeometry = false;
        // Query the service for the current view extent. LayerView queries can
        // be incomplete while a live FeatureLayerView is still updating.
        listResult = await layer.queryFeatures(listQuery);
      }
      if (disposed) return;
      const collectLatest = (features) => {
        const latest = new Map();
        for (const feature of features) {
          const attrs = feature.attributes;
          const id = String(attrs.trip_id ?? "Unbekannter Zug");
          const stamp = Number(attrs.ts ?? 0);
          const existing = latest.get(id);
          if (!existing || stamp > existing.stamp) {
            latest.set(id, { id, objectId: attrs[layer.objectIdField], stamp, delay: Number(attrs.delay_s ?? 0), line: attrs.linie, lastStop: attrs.last_stop, nextStop: attrs.next_stop });
          }
        }
        return [...latest.values()].sort((a, b) => b.delay - a.delay);
      };
      const overviewTrains = collectLatest(result.features);
      const trains = collectLatest(listResult.features);
      const totalDelay = overviewTrains.reduce((sum, train) => sum + Math.max(0, train.delay), 0);
      const critical = overviewTrains.filter((train) => train.delay >= 300).length;
      const average = overviewTrains.length ? totalDelay / overviewTrains.length : 0;
      kpiValues.active.textContent = String(overviewTrains.length);
      kpiValues.critical.textContent = String(critical);
      kpiValues.average.textContent = fmtMinutes(average);
      kpiValues.total.textContent = fmtMinutes(totalDelay);
      rows.replaceChildren(...trains.map((train) => {
        const item = document.createElement("calcite-list-item");
        const lineName = String(train.line ?? "Zug");
        const lastStop = String(train.lastStop ?? "unbekannt");
        const nextStop = String(train.nextStop ?? "unbekannt");
        item.className = train.delay >= 300 ? "train-delay-critical" : train.delay >= 60 ? "train-delay-warning" : "train-delay-on-time";
        const details = document.createElement("div");
        details.slot = "content";
        details.className = "train-list-details";
        const name = document.createElement("div");
        name.className = "train-list-name";
        name.textContent = lineName;
        const location = document.createElement("div");
        location.className = "train-list-location";
        location.append(
          document.createTextNode("(zwischen "),
          (() => { const stop = document.createElement("strong"); stop.textContent = lastStop; return stop; })(),
          document.createTextNode(" und "),
          (() => { const stop = document.createElement("strong"); stop.textContent = nextStop; return stop; })(),
          document.createTextNode(")")
        );
        const delayText = document.createElement("div");
        delayText.className = train.delay >= 300 ? "train-delay-text train-delay-critical" : train.delay >= 60 ? "train-delay-text train-delay-warning" : "train-delay-text train-delay-on-time";
        delayText.textContent = train.delay >= 60
          ? delayDescription(train.delay)
          : "Der Zug ist aktuell pünktlich.";
        details.append(name, location, delayText);
        item.append(details);
        item.addEventListener("click", async () => {
          if (disposed || train.objectId == null) return;
          if (selectedObjectId === train.objectId) {
            highlight?.remove();
            highlight = null;
            selectedObjectId = null;
            app.view.closePopup();
            const defaultViewpoint = app.map.initialViewProperties?.viewpoint;
            if (defaultViewpoint) {
              await app.view.goTo(defaultViewpoint, { duration: 600 });
            }
            return;
          }
          try {
            const selected = await layer.queryFeatures({
              objectIds: [train.objectId],
              outFields: ["*"],
              returnGeometry: true
            });
            const feature = selected.features[0];
            if (!feature || disposed) return;
            highlight?.remove();
            highlight = layerView.highlight(feature);
            selectedObjectId = train.objectId;
            await app.view.goTo({ target: feature.geometry, scale: 25000 }, { duration: 600 });
            app.view.openPopup({ features: [feature], location: feature.geometry });
          } catch (error) {
            if (!disposed) app.reportError(error);
          }
        });
        return item;
      }));
      if (!trains.length) {
        const empty = document.createElement("calcite-list-item");
        empty.setAttribute("label", "Noch keine Zugmeldungen empfangen");
        rows.replaceChildren(empty);
      }
      status.textContent = "Aktualisiert bei jeder eingehenden Zugmeldung.";
    } catch (error) {
      if (!disposed) {
        status.textContent = "Live-Daten konnten nicht gelesen werden.";
        app.reportError(error);
      }
    }
  }
  function scheduleRefresh() {
    if (pending || disposed) return;
    pending = true;
    timer = setTimeout(refresh, 300);
  }
  const onViewToggle = () => {
    listInViewOnly = !listInViewOnly;
    viewToggle.setAttribute("aria-pressed", String(listInViewOnly));
    viewToggle.setAttribute("kind", listInViewOnly ? "brand" : "neutral");
    viewToggle.textContent = listInViewOnly ? "Züge in Kartenausdehnung" : "Nur Züge in Kartenausdehnung";
    void refresh();
  };
  viewToggle.addEventListener("click", onViewToggle);
  const onStateChange = (event) => {
    stateGeometry = event.detail?.geometry ?? null;
    stateName = String(event.detail?.name ?? "Deutschland");
    updateRegionTitle();
    void refresh();
  };
  const onTrainFilterChange = (event) => {
    trainWhere = event.detail?.where ?? null;
    trainFilterLabel = String(event.detail?.label ?? "");
    updateRegionTitle();
    void refresh();
  };
  document.addEventListener("nova-state-filter-change", onStateChange);
  document.addEventListener("nova-train-filter-change", onTrainFilterChange);
  await refresh();
  timer = setInterval(refresh, 30000);
  app.onCleanup(() => {
    disposed = true;
    highlight?.remove();
    viewToggle.removeEventListener("click", onViewToggle);
    document.removeEventListener("nova-state-filter-change", onStateChange);
    document.removeEventListener("nova-train-filter-change", onTrainFilterChange);
    clearInterval(timer);
    mount.replaceChildren();
  });
}
