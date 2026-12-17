export const behavior = {
  label: "Zugfilter",
  mounts: ["train-filter"],
  config: {
    layerId: "1a280682159-layer-11",
    mountId: "train-filter"
  }
};

export default async function install(app) {
  const mount = app.getMount(app.config.mountId);
  const layer = app.layers[app.config.layerId];
  if (!layer || typeof layer.createQuery !== "function") return;
  await layer.load();
  const layerView = await app.view.whenLayerView(layer);
  const previousFilter = layerView.filter;
  let stateGeometry = null;

  const control = (text, selectLabel) => {
    const row = document.createElement("div");
    row.className = "train-filter-row";
    const toggle = document.createElement("calcite-switch");
    toggle.setAttribute("scale", "s");
    toggle.setAttribute("label", text);
    const label = document.createElement("span");
    label.textContent = text;
    const select = document.createElement("calcite-select");
    select.setAttribute("label", selectLabel);
    select.setAttribute("scale", "s");
    select.hidden = true;
    row.append(toggle, label, select);
    return { row, toggle, select };
  };

  const root = document.createElement("div");
  root.className = "train-filter-control";
  const line = control("Nach Zugnummer filtern", "Zugnummer");
  const type = control("Nach Zugtyp filtern", "Zugtyp");
  root.append(line.row, type.row);
  mount.replaceChildren(root);

  const query = layer.createQuery();
  query.where = "1=1";
  query.outFields = ["linie"];
  query.returnGeometry = false;
  const { features } = await layer.queryFeatures(query);
  const lineValues = [...new Set(features.map((feature) => String(feature.attributes.linie ?? "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "de"));
  for (const value of lineValues) {
    const option = document.createElement("calcite-option");
    option.value = value;
    option.textContent = value;
    line.select.append(option);
  }

  const typeDefinitions = [
    { value: "regional", label: "Regionalverkehr (RE/RB)", where: "linie LIKE 'RE%' OR linie LIKE 'RB%'" },
    { value: "sbahn", label: "S-Bahn", where: "linie LIKE 'S%'" },
    { value: "fern", label: "Fernverkehr (ICE/IC/EC)", where: "linie LIKE 'ICE%' OR linie LIKE 'IC%' OR linie LIKE 'EC%'" },
    { value: "other", label: "Andere Zugtypen", where: "linie NOT LIKE 'RE%' AND linie NOT LIKE 'RB%' AND linie NOT LIKE 'S%' AND linie NOT LIKE 'ICE%' AND linie NOT LIKE 'IC%' AND linie NOT LIKE 'EC%'" }
  ];
  for (const definition of typeDefinitions) {
    const option = document.createElement("calcite-option");
    option.value = definition.value;
    option.textContent = definition.label;
    type.select.append(option);
  }

  const apply = () => {
    const clauses = [];
    if (line.toggle.checked && line.select.value) {
      clauses.push(`linie = '${String(line.select.value).replace(/'/g, "''")}'`);
    }
    if (type.toggle.checked && type.select.value) {
      const definition = typeDefinitions.find((item) => item.value === type.select.value);
      if (definition) clauses.push(`(${definition.where})`);
    }
    const where = clauses.length ? clauses.join(" AND ") : null;
    const labels = [];
    if (line.toggle.checked && line.select.value) labels.push(String(line.select.value));
    if (type.toggle.checked && type.select.value) {
      const definition = typeDefinitions.find((item) => item.value === type.select.value);
      if (definition) labels.push(definition.label);
    }
    document.dispatchEvent(new CustomEvent("nova-train-filter-change", {
      detail: { where, label: labels.join(" · ") }
    }));
    if (!where && !stateGeometry) {
      layerView.filter = previousFilter;
      return;
    }
    layerView.filter = {
      ...(stateGeometry ? { geometry: stateGeometry, spatialRelationship: "intersects" } : {}),
      ...(where ? { where } : {})
    };
  };
  const bind = ({ toggle, select }) => {
    const onToggle = () => { select.hidden = !toggle.checked; apply(); };
    const onSelect = () => apply();
    toggle.addEventListener("calciteSwitchChange", onToggle);
    select.addEventListener("calciteSelectChange", onSelect);
    return () => {
      toggle.removeEventListener("calciteSwitchChange", onToggle);
      select.removeEventListener("calciteSelectChange", onSelect);
    };
  };
  const unbindLine = bind(line);
  const unbindType = bind(type);
  const onStateChange = (event) => {
    stateGeometry = event.detail?.geometry ?? null;
    apply();
  };
  document.addEventListener("nova-state-filter-change", onStateChange);
  app.onCleanup(() => {
    unbindLine();
    unbindType();
    document.removeEventListener("nova-state-filter-change", onStateChange);
    layerView.filter = previousFilter;
    mount.replaceChildren();
  });
}
