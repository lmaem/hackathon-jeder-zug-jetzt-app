export const behavior = {
  label: "Bundeslandkarte filtern",
  mounts: ["state-filter"],
  config: {
    mountId: "state-filter",
    boundaryLayerId: "1a280b13fd3-layer-65",
    filterLayerIds: [
      "1a2805906ee-layer-4",
      "1a2805906f0-layer-5",
      "1a2805906f1-layer-6",
      "1a2805906f2-layer-7",
      "1a2805906f2-layer-8",
      "1a2805906f3-layer-9",
      "1a280682159-layer-11"
    ]
  }
};

export default async function install(app) {
  const mount = app.getMount(app.config.mountId);
  const boundaryLayer = app.layers[app.config.boundaryLayerId];
  if (!boundaryLayer || typeof boundaryLayer.createQuery !== "function") return;
  await boundaryLayer.load();

  // The boundary layer supplies selection geometry; it is not itself a map theme.
  boundaryLayer.visible = false;
  boundaryLayer.popupEnabled = false;
  const layers = app.config.filterLayerIds.map((id) => app.layers[id]).filter(Boolean);
  const layerViews = await Promise.all(layers.map((layer) => app.view.whenLayerView(layer)));
  const previousFilters = layerViews.map((layerView) => layerView.filter);

  const root = document.createElement("div");
  root.className = "state-filter-control";
  const mode = document.createElement("calcite-segmented-control");
  mode.setAttribute("scale", "s");
  mode.setAttribute("label", "Kartenausdehnung");
  mode.value = "all";
  const allMode = document.createElement("calcite-segmented-control-item");
  allMode.value = "all";
  allMode.textContent = "Ganz Deutschland";
  allMode.checked = true;
  const stateMode = document.createElement("calcite-segmented-control-item");
  stateMode.value = "state";
  stateMode.textContent = "Bundesland";
  mode.append(allMode, stateMode);
  const select = document.createElement("calcite-select");
  select.setAttribute("label", "Bundesland auswählen");
  select.setAttribute("scale", "s");
  select.hidden = true;
  root.append(mode, select);
  mount.replaceChildren(root);

  const query = boundaryLayer.createQuery();
  query.where = "1=1";
  query.outFields = [boundaryLayer.objectIdField, "GEN"];
  query.returnGeometry = false;
  query.orderByFields = ["GEN ASC"];
  const result = await boundaryLayer.queryFeatures(query);
  for (const feature of result.features) {
    const name = String(feature.attributes.GEN ?? "").trim();
    const objectId = feature.attributes[boundaryLayer.objectIdField];
    if (!name || objectId == null) continue;
    const option = document.createElement("calcite-option");
    option.value = String(objectId);
    option.textContent = name;
    select.append(option);
  }

  let generation = 0;
  const apply = async () => {
    const current = ++generation;
    if (mode.value === "all") {
      layerViews.forEach((layerView, index) => { layerView.filter = previousFilters[index]; });
      document.dispatchEvent(new CustomEvent("nova-state-filter-change", {
        detail: { name: "Deutschland", geometry: null }
      }));
      const viewpoint = app.map.initialViewProperties?.viewpoint;
      if (viewpoint) await app.view.goTo(viewpoint, { duration: 500 });
      return;
    }
    const objectId = Number(select.value);
    const { features } = await boundaryLayer.queryFeatures({
      objectIds: [objectId],
      outFields: [boundaryLayer.objectIdField, "GEN"],
      returnGeometry: true
    });
    const state = features[0];
    if (!state?.geometry || current !== generation) return;
    layerViews.forEach((layerView) => {
      layerView.filter = { geometry: state.geometry, spatialRelationship: "intersects" };
    });
    document.dispatchEvent(new CustomEvent("nova-state-filter-change", {
      detail: { name: String(state.attributes.GEN ?? "Bundesland"), geometry: state.geometry }
    }));
    await app.view.goTo(state.geometry, { duration: 500 });
  };
  const onSelectChange = () => { void apply(); };
  const onModeChange = () => {
    select.hidden = mode.value !== "state";
    void apply();
  };
  select.addEventListener("calciteSelectChange", onSelectChange);
  mode.addEventListener("calciteSegmentedControlChange", onModeChange);
  app.onCleanup(() => {
    ++generation;
    select.removeEventListener("calciteSelectChange", onSelectChange);
    mode.removeEventListener("calciteSegmentedControlChange", onModeChange);
    layerViews.forEach((layerView, index) => { layerView.filter = previousFilters[index]; });
    mount.replaceChildren();
  });
}
