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
  const minuteChoiceSet = (value) => {
    const options = [value, Math.max(0, value - 5), value + 5, value + 15];
    return [...new Set(options)].sort((a, b) => a - b).map((minutes) => `${minutes} ${minutes === 1 ? "Minute" : "Minuten"}`);
  };
  const selectCatalogQuestion = (features) => {
    const trainQuestions = [
      ["Welcher Zug ist aktuell am meisten verspätet?", [...features].sort((a, b) => delayMinutes(b) - delayMinutes(a))],
      ["Welcher Zug ist aktuell am pünktlichsten?", [...features].sort((a, b) => delayMinutes(a) - delayMinutes(b))],
      ["Welcher Zug hat aktuell die geringste positive Verspätung?", [...features].filter((feature) => delayMinutes(feature) > 0).sort((a, b) => delayMinutes(a) - delayMinutes(b))],
      ["Welcher Zug hat aktuell mindestens 30 Minuten Verspätung und liegt am weitesten vorn?", [...features].filter((feature) => delayMinutes(feature) >= 30).sort((a, b) => delayMinutes(b) - delayMinutes(a))],
      ["Welcher Zug hat aktuell die höchste Verspätung unter den angezeigten Antwortmöglichkeiten?", [...features].sort((a, b) => delayMinutes(b) - delayMinutes(a))],
      ["Welcher Zug hat aktuell die niedrigste Verspätung unter den angezeigten Antwortmöglichkeiten?", [...features].sort((a, b) => delayMinutes(a) - delayMinutes(b))]
    ];
    const catalogs = trainQuestions
      .filter(([, ordered]) => uniqueAnswers(ordered).length >= 2)
      .map(([question, ordered]) => {
        const answers = uniqueAnswers(ordered);
        return { question, correct: answers[0], answers, kind: "train" };
      });
    const metric = (question, value, suffix, feature) => {
      const offsets = [0, -5, 5, 15];
      const choices = [...new Set(offsets.map((offset) => Math.max(0, value + offset)))]
        .sort((a, b) => a - b)
        .map((item) => `${item}${suffix}`);
      catalogs.push({ kind: "metric", question, choices, correctValue: `${value}${suffix}`, feature });
    };

    const highest = [...features].sort((a, b) => delayMinutes(b) - delayMinutes(a))[0];
    if (highest) metric("Wie lang ist die aktuell längste Verspätung?", delayMinutes(highest), " Minuten", highest);

    const punctualCount = features.filter((feature) => delayMinutes(feature) < 1).length;
    if (features.length) metric("Wie viele Züge sind aktuell pünktlich?", punctualCount, " Züge", features[0]);

    const overThirtyPercent = Math.round((features.filter((feature) => delayMinutes(feature) > 30).length / features.length) * 100);
    if (features.length) metric("Wie viel Prozent der Züge haben eine Verspätung von über 30 Minuten?", overThirtyPercent, " %", features[0]);

    const punctualPercent = Math.round((punctualCount / features.length) * 100);
    if (features.length) metric("Wie viel Prozent der Züge sind aktuell pünktlich?", punctualPercent, " %", features[0]);

    const cologneDusseldorf = features.filter((feature) => {
      const segment = `${feature.attributes.last_stop ?? ""} ${feature.attributes.next_stop ?? ""}`;
      return /Köln Hbf|Düsseldorf Hbf/.test(segment);
    });
    if (cologneDusseldorf.length >= 2) {
      const total = Math.round(cologneDusseldorf.reduce((sum, feature) => sum + Math.max(0, Number(feature.attributes.delay_s ?? 0)), 0) / 60);
      metric("Wie hoch ist die Gesamtverspätung aller Züge auf der Strecke zwischen Köln Hbf und Düsseldorf Hbf?", total, " Minuten", cologneDusseldorf[0]);
    }

    if (!catalogs.length) return null;
    const next = (lastQuestionIndex + 1) % catalogs.length;
    lastQuestionIndex = next;
    return catalogs[next];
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
      feedback.className = "quiz-feedback";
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
      const animateTrainBelowFeedback = () => {
        // Wait for Calcite notice layout before measuring its final bottom edge.
        requestAnimationFrame(() => requestAnimationFrame(() => {
          const track = trainRun.getBoundingClientRect();
          const feedbackBounds = feedback.getBoundingClientRect();
          trainIcon.style.left = `${track.left}px`;
          trainIcon.style.top = `${Math.max(track.top + 2, feedbackBounds.bottom + 12)}px`;
          trainRun.classList.remove("is-running");
          void trainRun.offsetWidth;
          trainRun.classList.add("is-running");
        }));
      };
      const choices = quiz.kind === "metric"
        ? quiz.choices.map((value) => ({ value }))
        : [...quiz.answers].sort((a, b) => optionLabel(a).localeCompare(optionLabel(b), "de"));
      for (const answer of choices) {
        const button = document.createElement("calcite-button");
        button.setAttribute("appearance", "outline");
        button.setAttribute("kind", "neutral");
        button.setAttribute("width", "full");
        if (quiz.kind === "metric") {
          button.textContent = answer.value;
          button.addEventListener("click", async () => {
            if (disposed || current !== request) return;
            if (answer.value !== quiz.correctValue) {
              button.setAttribute("kind", "danger");
              feedbackText.textContent = "Noch nicht richtig – versuche es erneut.";
              feedback.setAttribute("kind", "danger");
              feedback.open = true;
              return;
            }
            for (const child of answerGroup.children) child.disabled = true;
            button.setAttribute("kind", "success");
            feedbackText.textContent = `Richtig! Der gesuchte Wert beträgt ${quiz.correctValue}.`;
            feedback.setAttribute("kind", "success");
            feedback.style.setProperty("--calcite-color-status-success", "#61CB7C");
            feedback.style.background = "rgba(97, 203, 124, 0.16)";
            feedback.open = true;
            animateTrainBelowFeedback();
            highlight?.remove();
            highlight = layerView.highlight(quiz.feature);
            await app.view.goTo({ target: quiz.feature.geometry, scale: 25000 }, { duration: 600 });
            app.view.openPopup({ features: [quiz.feature], location: quiz.feature.geometry });
            completionTimer = setTimeout(close, 3550);
          });
          answerGroup.append(button);
          continue;
        }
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
          animateTrainBelowFeedback();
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
