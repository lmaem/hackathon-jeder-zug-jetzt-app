export const behavior = {
  label: "Hinweis zum Kartenchat",
  mounts: ["chat-launcher-hint"],
  config: { mountId: "chat-launcher-hint" }
};

export default async function install(app) {
  const mount = app.getMount(app.config.mountId);
  const hint = document.createElement("div");
  hint.className = "chat-launcher-hint";
  const icon = document.createElement("calcite-icon");
  icon.setAttribute("icon", "arrow-up-right");
  icon.setAttribute("scale", "s");
  const text = document.createElement("span");
  text.textContent = "Frag die KI zu deiner Karte! Klicke auf das Chat-Symbol";
  hint.append(text, icon);
  const examples = document.createElement("ul");
  examples.className = "chat-question-examples";
  for (const question of [
    "Welcher Zug ist aktuell am meisten verspätet?",
    "Wo befindet sich RE1?",
    "Zeige verspätete S-Bahnen.",
    "Welche Züge sind in Nordrhein-Westfalen unterwegs?"
  ]) {
    const item = document.createElement("li");
    item.textContent = question;
    examples.append(item);
  }
  const root = document.createElement("div");
  root.className = "chat-hint-with-examples";
  root.append(hint, examples);
  mount.replaceChildren(root);
  app.onCleanup(() => mount.replaceChildren());
}
