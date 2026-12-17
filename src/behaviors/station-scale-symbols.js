export const behavior = {
  label: "Maßstabsabhängige Bahnhofssymbole",
  // Reinstalls after source-map refresh.
  config: {
    layerId: "1a2805906f2-layer-8",
    detailScale: 500000
  }
};

export default async function install(app) {
  const layer = app.layers[app.config.layerId];
  if (!layer) return;
  const reactiveUtils = await app.import("esri/core/reactiveUtils");
  let lastSize = null;

  function apply() {
    const scale = app.view.scale;
    const size = scale <= 100000 ? 10 : scale <= 250000 ? 8 : scale <= app.config.detailScale ? 6 : 5;
    if (size === lastSize) return;
    lastSize = size;
    layer.renderer = {
      type: "simple",
      symbol: {
        type: "simple-marker",
        style: "circle",
        color: scale <= 250000 ? [121, 184, 255, 0.9] : [242, 165, 65, 0.7],
        size,
        outline: { color: "#10192B", width: size >= 6 ? 1 : 0.6 }
      }
    };
  }

  const handle = reactiveUtils.when(() => app.view.stationary, apply, { initial: true });
  app.onCleanup(() => handle.remove());
}
