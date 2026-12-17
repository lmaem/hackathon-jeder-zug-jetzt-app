export const behavior = {
  label: "Übersichts-Heatmap für Verspätungen",
  ownedLayerIds: ["train-delay-heatmap"],
  config: {
    layerId: "1a280682159-layer-11",
    overviewScale: 500000
  }
};

export default async function install(app) {
  const source = app.layers[app.config.layerId];
  if (!source || typeof source.createQuery !== "function") return;
  const reactiveUtils = await app.import("esri/core/reactiveUtils");
  const heatmap = await app.createResultLayer({
    id: "train-delay-heatmap",
    title: "Verspätungsschwerpunkte",
    geometryType: "point",
    fields: [{ name: "delay_minutes", type: "double", alias: "Verspätung (Minuten)" }],
    renderer: {
      type: "heatmap",
      field: "delay_minutes",
      radius: 24,
      minDensity: 0,
      maxDensity: 0.05,
      colorStops: [
        { ratio: 0, color: "rgba(121,184,255,0)" },
        { ratio: 0.16, color: "rgba(121,184,255,0.18)" },
        { ratio: 0.42, color: "rgba(242,165,65,0.38)" },
        { ratio: 0.70, color: "rgba(255,90,90,0.52)" },
        { ratio: 1, color: "rgba(255,50,50,0.64)" }
      ]
    }
  });
  app.map.reorder(heatmap.layer, 0);
  const detailedRenderer = source.renderer.clone();
  const detailedOpacity = source.opacity;
  let disposed = false;
  let refreshTimer = null;
  let lastOverview = null;

  async function refreshHeatmap() {
    const query = source.createQuery();
    query.where = "delay_s >= 60";
    query.outFields = ["delay_s"];
    query.returnGeometry = true;
    query.num = 16000;
    const { features } = await source.queryFeatures(query);
    if (disposed) return;
    await heatmap.replaceFeatures(features.map((feature) => ({
      geometry: feature.geometry,
      // Heat intensity is directly weighted by each train's actual delay in minutes.
      attributes: { delay_minutes: Math.max(1, Number(feature.attributes.delay_s ?? 0) / 60) }
    })));
  }
  function applyScaleRules() {
    const overview = app.view.scale >= app.config.overviewScale;
    if (overview === lastOverview) return;
    lastOverview = overview;
    source.labelsVisible = !overview;
    heatmap.layer.visible = overview;
    if (overview) {
      const overviewRenderer = detailedRenderer.clone();
      for (const info of overviewRenderer.uniqueValueInfos ?? []) {
        info.symbol = info.symbol.clone();
        info.symbol.size = 6;
      }
      if (overviewRenderer.defaultSymbol) {
        overviewRenderer.defaultSymbol = overviewRenderer.defaultSymbol.clone();
        overviewRenderer.defaultSymbol.size = 6;
      }
      source.renderer = overviewRenderer;
      source.opacity = 0.58;
      void refreshHeatmap();
    } else {
      source.renderer = detailedRenderer.clone();
      source.opacity = detailedOpacity;
    }
  }
  const scaleHandle = reactiveUtils.when(() => app.view.stationary, applyScaleRules, { initial: true });
  refreshTimer = setInterval(() => {
    if (lastOverview) void refreshHeatmap();
  }, 30000);
  app.onCleanup(() => {
    disposed = true;
    scaleHandle.remove();
    clearInterval(refreshTimer);
    source.labelsVisible = true;
  });
}
