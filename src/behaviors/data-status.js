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
  label.className = "data-status-label";
  const heading = document.createElement("span");
  heading.className = "data-status-heading";
  heading.textContent = "DATENSTAND";
  const dateTime = document.createElement("span");
  dateTime.className = "data-status-date-time";
  const date = document.createElement("span");
  date.className = "data-status-date";
  const time = document.createElement("strong");
  time.className = "data-status-time";
  dateTime.append(date, time);
  label.append(heading, dateTime);
  mount.replaceChildren(label);
  if (!layer || typeof layer.createQuery !== "function") {
    label.textContent = "DATENSTAND · Zugpositionslayer nicht verfügbar";
    return;
  }
  let disposed = false;
  let timer = null;
  function update() {
    if (disposed) return;
    const now = new Date();
    date.textContent = now.toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
    time.textContent = now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  }
  update();
  timer = setInterval(update, 30000);
  app.onCleanup(() => {
    disposed = true;
    clearInterval(timer);
    mount.replaceChildren();
  });
}
