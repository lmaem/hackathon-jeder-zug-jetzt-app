export const behavior = {
  label: "Interaktives Zuglagen-Quiz",
  mounts: ["train-quiz"],
  config: {
    layerId: "1a280682159-layer-11",
    mountId: "train-quiz"
  }
};

export default async function install(app) {
  const mount = app.getMount(app.config.mountId);
  const layer = app.layers[app.config.layerId];
  if (!layer || typeof layer.createQuery !== "function") return;
  const panel = mount.closest("article");
  const region = mount.closest("#app-region-right");
  const overviewPanel = document.querySelector("#app-mount-train-delay-monitor")?.closest("article");
  const layerView = await app.view.whenLayerView(layer);
  const regionTitle = document.querySelector("#app-region-right > h2 span");
  const regionHeading = document.querySelector("#app-region-right > h2");
  const overviewTitle = regionTitle?.textContent ?? "Gesamtlage";
  const quizCloseControl = document.createElement("calcite-action");
  quizCloseControl.className = "quiz-panel-close";
  quizCloseControl.setAttribute("icon", "x");
  quizCloseControl.setAttribute("text", "Quiz schließen");
  quizCloseControl.setAttribute("scale", "s");
  let highlight = null;
  let disposed = false;
  let request = 0;
  let completionTimer = null;
  let quizStartViewpoint = null;
  let lastQuestionIndex = -1;

  const close = async () => {
    ++request;
    clearTimeout(completionTimer);
    completionTimer = null;
    document.dispatchEvent(new CustomEvent("nova-quiz-closed", {
      detail: { viewpoint: quizStartViewpoint }
    }));
    mount.replaceChildren();
    if (panel) panel.hidden = true;
    if (overviewPanel) overviewPanel.hidden = false;
    if (regionTitle) regionTitle.textContent = overviewTitle;
    quizCloseControl.remove();
    if (regionHeading) regionHeading.querySelector(".app-region-fold")?.removeAttribute("hidden");
    if (region) region.dataset.quizOpen = "false";
    document.dispatchEvent(new CustomEvent("nova-quiz-repeat-hint"));
  };
  quizCloseControl.addEventListener("click", close);
  const optionLabel = (feature) => {
    const a = feature.attributes;
    const line = String(a.linie ?? "Zug");
    const lastStop = String(a.last_stop ?? "unbekannt");
    const nextStop = String(a.next_stop ?? "unbekannt");
    return `${line} (zwischen ${lastStop} und ${nextStop})`;
  };
  const delayMinutes = (feature) => Math.max(0, Math.round(Number(feature.attributes.delay_s ?? 0) / 60));
  const uniqueAnswers = (features) => {
    const unique = [];
    const seen = new Set();
    for (const feature of features) {
      const label = optionLabel(feature);
      if (!seen.has(label)) {
        seen.add(label);
        unique.push(feature);
      }
      if (unique.length === 4) break;
    }
    return unique;
  };
  const selectCatalogQuestion = (features) => {
    const catalogs = [
      {
        question: "Welcher Zug ist aktuell am meisten verspätet?",
        ordered: [...features].sort((a, b) => delayMinutes(b) - delayMinutes(a))
      },
      {
        question: "Welcher Zug ist aktuell am pünktlichsten?",
        ordered: [...features].sort((a, b) => delayMinutes(a) - delayMinutes(b))
      },
      {
        question: "Welcher Zug hat aktuell die geringste positive Verspätung?",
        ordered: [...features].filter((feature) => delayMinutes(feature) > 0)
          .sort((a, b) => delayMinutes(a) - delayMinutes(b))
      },
      {
        question: "Welcher Zug ist aktuell am zweitstärksten verspätet?",
        ordered: [...features].sort((a, b) => delayMinutes(b) - delayMinutes(a)).slice(1)
      },
      {
        question: "Welcher Zug ist aktuell am zweitpünktlichsten?",
        ordered: [...features].sort((a, b) => delayMinutes(a) - delayMinutes(b)).slice(1)
      },
      {
        question: "Welcher Zug hat aktuell mindestens 30 Minuten Verspätung und liegt am weitesten vorn?",
        ordered: [...features].filter((feature) => delayMinutes(feature) >= 30)
          .sort((a, b) => delayMinutes(b) - delayMinutes(a))
      },
      {
        question: "Welcher Zug hat aktuell weniger als 5 Minuten Verspätung?",
        ordered: [...features].filter((feature) => delayMinutes(feature) < 5)
          .sort((a, b) => delayMinutes(a) - delayMinutes(b))
      },
      {
        question: "Welcher Zug hat aktuell zwischen 5 und 15 Minuten Verspätung?",
        ordered: [...features].filter((feature) => delayMinutes(feature) >= 5 && delayMinutes(feature) <= 15)
          .sort((a, b) => delayMinutes(b) - delayMinutes(a))
      },
      {
        question: "Welcher Zug ist aktuell auf dem Weg zum alphabetisch ersten nächsten Halt?",
        ordered: [...features].sort((a, b) => String(a.attributes.next_stop ?? "").localeCompare(String(b.attributes.next_stop ?? ""), "de"))
      },
      {
        question: "Welcher Zug kommt aus dem alphabetisch ersten letzten Halt?",
        ordered: [...features].sort((a, b) => String(a.attributes.last_stop ?? "").localeCompare(String(b.attributes.last_stop ?? ""), "de"))
      },
      {
        question: "Welcher Zug hat aktuell die höchste Verspätung unter den angezeigten Antwortmöglichkeiten?",
        ordered: [...features].sort((a, b) => delayMinutes(b) - delayMinutes(a))
      },
      {
        question: "Welcher Zug hat aktuell die niedrigste Verspätung unter den angezeigten Antwortmöglichkeiten?",
        ordered: [...features].sort((a, b) => delayMinutes(a) - delayMinutes(b))
      },
      {
        question: "Welcher Zug startet aktuell am weitesten oben in der nach Verspätung sortierten Lage?",
        ordered: [...features].sort((a, b) => delayMinutes(b) - delayMinutes(a))
      },
      {
        question: "Welcher Zug liegt aktuell am Ende der nach Verspätung sortierten Lage?",
        ordered: [...features].sort((a, b) => delayMinutes(a) - delayMinutes(b))
      },
      {
        question: "Welcher Zug ist aktuell unter den vier verfügbaren Antworten am wenigsten verspätet?",
        ordered: [...features].sort((a, b) => delayMinutes(a) - delayMinutes(b))
      }
    ].filter((entry) => uniqueAnswers(entry.ordered).length >= 2);
    if (!catalogs.length) return null;
    const next = (lastQuestionIndex + 1) % catalogs.length;
    lastQuestionIndex = next;
    const chosen = catalogs[next];
    const answers = uniqueAnswers(chosen.ordered);
    return { question: chosen.question, correct: answers[0], answers };
  };

  async function open() {
    const current = ++request;
    quizStartViewpoint = app.view.viewpoint.clone();
    if (panel) panel.hidden = false;
    if (overviewPanel) overviewPanel.hidden = true;
    if (regionTitle) regionTitle.textContent = "Quiz: Live-Zuglage";
    if (regionHeading) {
      const fold = regionHeading.querySelector(".app-region-fold");
      if (fold) fold.hidden = true;
      regionHeading.querySelectorAll(".quiz-panel-close").forEach((control) => control.remove());
      regionHeading.append(quizCloseControl);
    }
    if (region) region.dataset.quizOpen = "true";
    const loading = document.createElement("p");
    loading.textContent = "Quiz wird aus den aktuellen Zugdaten erstellt…";
    mount.replaceChildren(loading);
    try {
      const query = layer.createQuery();
      query.where = "delay_s IS NOT NULL";
      query.outFields = [layer.objectIdField, "trip_id", "linie", "last_stop", "next_stop", "delay_s"];
      query.returnGeometry = true;
      query.num = 100;
      const { features } = await layer.queryFeatures(query);
      if (disposed || current !== request) return;
      const quiz = selectCatalogQuestion(features);
      if (!quiz) {
        loading.textContent = "Für das Quiz sind aktuell nicht genügend Zugdaten verfügbar.";
        return;
      }
      const root = document.createElement("div");
      root.className = "train-quiz";
      const top = document.createElement("div");
      top.className = "train-quiz-top";
      const question = document.createElement("strong");
      question.textContent = quiz.question;
      top.append(question);
      const answerGroup = document.createElement("div");
      answerGroup.className = "train-quiz-answers";
      const feedback = document.createElement("calcite-notice");
      feedback.open = false;
      const feedbackText = document.createElement("div");
      feedbackText.slot = "message";
      feedback.append(feedbackText);
      const trainRun = document.createElement("div");
      trainRun.className = "quiz-train-run";
      const trainIcon = document.createElement("calcite-icon");
      trainIcon.setAttribute("icon", "train-travel-mode");
      trainIcon.setAttribute("scale", "m");
      trainRun.append(trainIcon);
      for (const answer of [...quiz.answers].sort((a, b) => optionLabel(a).localeCompare(optionLabel(b), "de"))) {
        const button = document.createElement("calcite-button");
        button.setAttribute("appearance", "outline");
        button.setAttribute("kind", "neutral");
        button.setAttribute("width", "full");
        const answerInfo = document.createElement("div");
        answerInfo.className = "quiz-answer-info";
        answerInfo.style.width = "100%";
        answerInfo.style.marginRight = "auto";
        answerInfo.style.textAlign = "left";
        const a = answer.attributes;
        const line = document.createElement("div");
        line.className = "quiz-answer-line";
        line.textContent = String(a.linie ?? "Zug");
        const route = document.createElement("div");
        route.className = "quiz-answer-route";
        route.append(
          document.createTextNode("(zwischen "),
          (() => { const stop = document.createElement("strong"); stop.textContent = String(a.last_stop ?? "unbekannt"); return stop; })(),
          document.createTextNode(" und "),
          (() => { const stop = document.createElement("strong"); stop.textContent = String(a.next_stop ?? "unbekannt"); return stop; })(),
          document.createTextNode(")")
        );
        answerInfo.append(line, route);
        button.append(answerInfo);
        button.addEventListener("click", async () => {
          if (disposed || current !== request) return;
          if (answer !== quiz.correct) {
            button.setAttribute("kind", "danger");
            feedbackText.textContent = "Noch nicht richtig – versuche es erneut.";
            feedback.setAttribute("kind", "danger");
            feedback.open = true;
            return;
          }
          for (const child of answerGroup.children) child.disabled = true;
          button.setAttribute("kind", "success");
          feedbackText.textContent = `Richtig! ${optionLabel(quiz.correct)} hat aktuell ${delayMinutes(quiz.correct)} Minuten Verspätung.`;
          feedback.setAttribute("kind", "success");
          feedback.open = true;
          const track = trainRun.getBoundingClientRect();
          trainIcon.style.left = `${track.left}px`;
          trainIcon.style.top = `${track.top + 2}px`;
          trainRun.classList.remove("is-running");
          void trainRun.offsetWidth;
          trainRun.classList.add("is-running");
          highlight?.remove();
          highlight = layerView.highlight(quiz.correct);
          await app.view.goTo({ target: quiz.correct.geometry, scale: 25000 }, { duration: 600 });
          app.view.openPopup({ features: [quiz.correct], location: quiz.correct.geometry });
          completionTimer = setTimeout(close, 3550);
        });
        answerGroup.append(button);
      }
      root.append(top, answerGroup, feedback, trainRun);
      mount.replaceChildren(root);
    } catch (error) {
      if (current === request && !disposed) {
        loading.textContent = "Das Quiz konnte nicht erstellt werden.";
        app.reportError(error);
      }
    }
  }

  const clearQuizSelection = () => {
    highlight?.remove();
    highlight = null;
    app.view.closePopup();
    quizStartViewpoint = null;
  };
  const onOpen = () => { void open(); };
  const onClose = () => close();
  document.addEventListener("nova-open-train-quiz", onOpen);
  document.addEventListener("nova-close-train-quiz", onClose);
  document.addEventListener("nova-quiz-return", clearQuizSelection);
  document.addEventListener("nova-map-background-click", clearQuizSelection);
  close();
  app.onCleanup(() => {
    disposed = true;
    clearTimeout(completionTimer);
    document.removeEventListener("nova-open-train-quiz", onOpen);
    document.removeEventListener("nova-close-train-quiz", onClose);
    document.removeEventListener("nova-quiz-return", clearQuizSelection);
    document.removeEventListener("nova-map-background-click", clearQuizSelection);
    quizCloseControl.removeEventListener("click", close);
    highlight?.remove();
    mount.replaceChildren();
  });
}
