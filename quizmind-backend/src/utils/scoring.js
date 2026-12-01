/**
 * Calcule les points d'une réponse, façon Kahoot :
 * bonne réponse = entre 500 (réponse à la dernière seconde) et 1000 (réponse immédiate).
 * Mauvaise réponse ou pas de réponse = 0.
 */
export function computePoints({ correct, elapsedMs, durationMs }) {
  if (!correct) return 0;
  const ratio = Math.min(Math.max(elapsedMs / durationMs, 0), 1);
  return Math.round(1000 * (1 - ratio / 2));
}

/**
 * Mélange les choix d'une question (Fisher-Yates) et recalcule l'indice de la bonne réponse.
 * Évite le biais fréquent des IA qui placent la bonne réponse toujours au même endroit.
 */
export function shuffleChoices(question, rng = Math.random) {
  const correctIndices = question.correctIndices ?? [question.correctIndex];
  const indexed = question.choices.map((text, i) => ({ text, isCorrect: correctIndices.includes(i) }));
  for (let i = indexed.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indexed[i], indexed[j]] = [indexed[j], indexed[i]];
  }
  const shuffledCorrectIndices = indexed.flatMap((choice, i) => (choice.isCorrect ? [i] : []));
  return {
    ...question,
    choices: indexed.map((c) => c.text),
    correctIndices: shuffledCorrectIndices,
    correctIndex: shuffledCorrectIndices[0],
  };
}

export function areChoiceIndicesCorrect(selectedIndices, correctIndices) {
  return selectedIndices.length === correctIndices.length && selectedIndices.every((index) => correctIndices.includes(index));
}
