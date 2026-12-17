export const behavior = {
  label: "Fahrtrichtung der Züge",
  config: { layerId: "1a280682159-layer-11" }
};

export default async function install(app) {
  const layer = app.layers[app.config.layerId];
  if (!layer || typeof layer.createQuery !== "function") return;
  await layer.load();
  const arrow = (color, size) => ({
    type: "simple-marker",
    style: "triangle",
    color,
    size,
    outline: { color: "#FFFFFF", width: 1 }
  });
  layer.labelingInfo = [
    {
      labelExpressionInfo: { expression: "DefaultValue($feature.linie, '')" },
      labelPlacement: "center-center",
      deconflictionStrategy: "none",
      minScale: 0,
      maxScale: 0,
      symbol: {
        type: "text",
        color: "#FFFFFF",
        haloColor: "#10192B",
        haloSize: 0.5,
        xoffset: 0,
        yoffset: 0,
        horizontalAlignment: "center",
        verticalAlignment: "middle",
        font: { family: "Segoe UI", size: 6, weight: "bold" }
      }
    },
    {
      where: "delay_s >= 60",
      labelExpressionInfo: { expression: "var m = Round($feature.delay_s / 60, 0); return '+' + m + IIf(m == 1, ' Minute', ' Minuten');" },
      labelPlacement: "above-center",
      deconflictionStrategy: "none",
      minScale: 0,
      maxScale: 0,
      symbol: { type: "text", color: "#FF5A5A", haloColor: "#10192B", haloSize: 2, yoffset: 0, font: { family: "Segoe UI", size: 12, weight: "bold" } }
    }
  ];
  layer.labelsVisible = true;

  const reactiveUtils = await app.import("esri/core/reactiveUtils");
  let compact = null;
  function adaptDelayLabel() {
    const nextCompact = app.view.scale > 250000;
    if (nextCompact === compact) return;
    compact = nextCompact;
    const classes = layer.labelingInfo.map((labelClass) => labelClass.clone());
    const delayClass = classes.find((labelClass) => labelClass.where === "delay_s >= 60");
    if (!delayClass) return;
    delayClass.symbol = delayClass.symbol.clone();
    delayClass.symbol.font = { ...delayClass.symbol.font, size: compact ? 8 : 12 };
    delayClass.symbol.haloSize = compact ? 1 : 2;
    delayClass.maxScale = 0;
    layer.labelingInfo = classes;
  }
  const scaleHandle = reactiveUtils.when(() => app.view.stationary, adaptDelayLabel, { initial: true });
  app.onCleanup(() => scaleHandle.remove());

  layer.renderer = {
    type: "unique-value",
    valueExpression: "IIf(IsEmpty($feature.delay_s), 'unsicher', IIf($feature.delay_s < 60, 'puenktlich', IIf($feature.delay_s < 300, 'leicht', 'stark')))",
    valueExpressionTitle: "Verspätungsstatus",
    defaultSymbol: arrow("#DDE6F5", 10),
    defaultLabel: "Unsichere Position",
    uniqueValueInfos: [
      { value: "puenktlich", label: "Pünktlich (< 1 min)", symbol: arrow("#79B8FF", 11) },
      { value: "leicht", label: "Leicht verspätet (1–5 min)", symbol: arrow("#F2A541", 11) },
      { value: "stark", label: "Stark verspätet (≥ 5 min)", symbol: arrow("#FF5A5A", 12) },
      { value: "unsicher", label: "Unsichere Position", symbol: arrow([221, 230, 245, 0.55], 10) }
    ],
    visualVariables: [
      {
        type: "rotation",
        field: "bearing",
        rotationType: "geographic",
        legendOptions: { title: "Fahrtrichtung" }
      },
      {
        type: "size",
        valueExpression: "$view.scale",
        stops: [
          { value: 25000, size: 20 },
          { value: 100000, size: 16 },
          { value: 250000, size: 13 },
          { value: 500000, size: 15 },
          { value: 1250000, size: 10 },
          { value: 5000000, size: 8 }
        ],
        legendOptions: { title: "Symbolgröße nach Maßstab" }
      }
    ]
  };
}
