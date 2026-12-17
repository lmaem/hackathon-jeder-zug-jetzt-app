export const behavior = {
  label: "Zuglagen-Quiz öffnen",
  mounts: ["quiz-launcher"],
  config: { mountId: "quiz-launcher" }
};

export default async function install(app) {
  const mount = app.getMount(app.config.mountId);
  let hintTimer = null;
  let previousViewpoint = null;

  const quizButton = document.createElement("calcite-button");
  quizButton.setAttribute("appearance", "solid");
  quizButton.setAttribute("kind", "brand");
  quizButton.setAttribute("scale", "m");
  quizButton.setAttribute("icon-start", "train-travel-mode");
  quizButton.textContent = "Zug-Quiz";
  quizButton.setAttribute("aria-label", "Quiz zur Live-Zuglage öffnen");

  const hint = document.createElement("div");
  hint.className = "quiz-repeat-hint";
  hint.textContent = "Nochmal? Klicke hier!";
  hint.hidden = true;

  const returnButton = document.createElement("calcite-button");
  returnButton.className = "quiz-return-view";
  returnButton.setAttribute("kind", "brand");
  returnButton.setAttribute("appearance", "solid");
  returnButton.setAttribute("scale", "m");
  returnButton.setAttribute("icon-start", "undo");
  returnButton.textContent = "Zurück zur vorherigen Ansicht";
  returnButton.hidden = true;

  const hideReturn = () => {
    returnButton.hidden = true;
    previousViewpoint = null;
  };
  const showRepeatHint = () => {
    clearTimeout(hintTimer);
    const rect = quizButton.getBoundingClientRect();
    hint.style.left = `${rect.left + rect.width / 2}px`;
    hint.style.top = `${rect.bottom + 8}px`;
    hint.hidden = false;
    hintTimer = setTimeout(() => { hint.hidden = true; }, 4000);
  };
  const onQuizClosed = (event) => {
    previousViewpoint = event.detail?.viewpoint ?? null;
    returnButton.hidden = !previousViewpoint;
    if (!previousViewpoint) return;
    requestAnimationFrame(() => {
      const popup = document.querySelector(".esri-popup");
      const rect = popup?.getBoundingClientRect();
      if (rect && rect.width > 0 && rect.height > 0) {
        returnButton.style.left = `${rect.left + rect.width / 2}px`;
        returnButton.style.top = `${Math.max(8, rect.top - 44)}px`;
      } else {
        returnButton.style.left = "50vw";
        returnButton.style.top = "72px";
      }
    });
    if (previousViewpoint) showRepeatHint();
  };
  const onQuizOpen = () => {
    hideReturn();
    document.dispatchEvent(new CustomEvent("nova-open-train-quiz"));
  };
  const onReturn = async () => {
    if (!previousViewpoint) return;
    const target = previousViewpoint;
    hideReturn();
    app.view.closePopup();
    document.dispatchEvent(new CustomEvent("nova-quiz-return"));
    await app.view.goTo(target, { duration: 600 });
  };
  const onMapBackground = () => hideReturn();

  quizButton.addEventListener("click", onQuizOpen);
  returnButton.addEventListener("click", onReturn);
  document.addEventListener("nova-quiz-closed", onQuizClosed);
  document.addEventListener("nova-map-background-click", onMapBackground);
  mount.replaceChildren(quizButton, hint, returnButton);

  app.onCleanup(() => {
    quizButton.removeEventListener("click", onQuizOpen);
    returnButton.removeEventListener("click", onReturn);
    document.removeEventListener("nova-quiz-closed", onQuizClosed);
    document.removeEventListener("nova-map-background-click", onMapBackground);
    clearTimeout(hintTimer);
    mount.replaceChildren();
  });
}
