export const behavior = {
  label: "Kartenauswahl aufheben",
  interactions: [{
    id: "clear-selection-on-empty-map-click",
    trigger: { type: "map-click" },
    actionId: "clear-map-selection"
  }],
  config: {
    selectableLayerIds: ["1a280682159-layer-11", "1a2805906f2-layer-8"]
  }
};

export default async function install(app) {
  let closeTimer = null;
  const closeSelection = () => {
    closeTimer = null;
    app.view.closePopup();
  };
  const registration = app.actions.register("clear-map-selection", async () => {
    document.dispatchEvent(new CustomEvent("nova-map-background-click"));
    // The map-click interaction is dispatched for the map background. Schedule
    // after the SDK has finished its own click processing, otherwise it can
    // reopen the previous popup after this action returns.
    clearTimeout(closeTimer);
    closeTimer = setTimeout(closeSelection, 0);
    return { cleared: true };
  });
  app.onCleanup(() => {
    registration.remove();
    clearTimeout(closeTimer);
  });
}
