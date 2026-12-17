export const behavior = {
  label: "Live-Datenstand",
  mounts: ["data-status"],
  config: {
    layerId: "1a280682159-layer-11",
    mountId: "data-status"
  }
};

export default async function install(app) {
  const mount = app.getMount(app.config.mountId);
  const layer = app.layers[app.config.layerId];
  const label = document.createElement("span");
  label.textContent = "DATENSTAND · wird geladen…";
  mount.replaceChildren(label);
  if (!layer || typeof layer.createQuery !== "function") {
    label.textContent = "DATENSTAND · Zugpositionslayer nicht verfügbar";
    return;
  }
  let disposed = false;
  let timer = null;
  function update() {
    if (disposed) return;
    const now = new Date().toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    label.replaceChildren();
    const lead = document.createTextNode("DATENSTAND · ");
    const time = document.createElement("strong");
    time.textContent = now;
    label.append(lead, time);
  }
  update();
  timer = setInterval(update, 30000);
  app.onCleanup(() => {
    disposed = true;
    clearInterval(timer);
    mount.replaceChildren();
  });
}
