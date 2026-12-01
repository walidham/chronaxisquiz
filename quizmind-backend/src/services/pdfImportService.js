import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { HttpError } from '../utils/httpError.js';

const MAX_PAGES = 100;
const MAX_TEXT_LENGTH = 1_000_000;
const MAX_QUESTIONS = 100;

function normalizeText(text) {
  return text
    .replace(/\s+/g, ' ')
    .replace(/\s+([,.;?!:])/g, '$1')
    .replace(/\s+([-–])\s+/g, '$1')
    .trim();
}

function isQuestionStart(line) {
  return line.text.match(/^Question\s+(\d+)\s+of\s+\d+\b/i);
}

function parseQuestionBlock(block) {
  const prompt = [];
  const choices = [];
  const explanation = [];
  let readingExplanation = false;

  for (const line of block.lines) {
    if (/^correct\s*:?\s*$/i.test(line.text)) {
      readingExplanation = true;
      continue;
    }
    if (readingExplanation) {
      explanation.push(line.text);
      continue;
    }

    const choiceMatch = line.text.match(/^[\u2022\u25cf\u25aa\u25e6\uf0b7]\s*(.+)$/u);
    if (choiceMatch) {
      choices.push({ text: choiceMatch[1], runs: line.runs });
    } else if (choices.length) {
      choices[choices.length - 1].text += ` ${line.text}`;
      choices[choices.length - 1].runs.push(...line.runs);
    } else {
      prompt.push(line.text);
    }
  }

  const text = normalizeText(prompt.join(' '));
  const answerChoices = choices.map((choice) => normalizeText(choice.text));
  if (text.length < 5 || text.length > 500) {
    throw new HttpError(422, `Question ${block.number} : l’énoncé doit contenir entre 5 et 500 caractères.`);
  }
  if (answerChoices.length < 2 || answerChoices.length > 8) {
    throw new HttpError(422, `Question ${block.number} : entre 2 et 8 choix sont requis pour l’import.`);
  }
  if (answerChoices.some((choice) => !choice || choice.length > 200)) {
    throw new HttpError(422, `Question ${block.number} : chaque choix doit contenir entre 1 et 200 caractères.`);
  }
  if (new Set(answerChoices.map((choice) => choice.toLocaleLowerCase())).size !== answerChoices.length) {
    throw new HttpError(422, `Question ${block.number} : le PDF contient des choix en double.`);
  }

  const keyedChoices = choices.map((choice) => block.numberFont && choice.runs.some((run) => run.fontName === block.numberFont));
  const correctIndices = keyedChoices.every(Boolean)
    ? []
    : keyedChoices.reduce((indices, isKeyed, index) => (isKeyed ? [...indices, index] : indices), []);
  const multiplePrompt = /\b(select|choose)\s+(all|two|three|four|\d+)\b|\ball that apply\b/i.test(text);
  const type = correctIndices.length > 1 || (!correctIndices.length && multiplePrompt) ? 'multiple' : 'single';

  const explanationText = normalizeText(explanation.join(' '));
  return {
    question: {
      text,
      choices: answerChoices,
      type,
      correctIndices,
      duration: 20,
      explanation: explanationText.slice(0, 500),
    },
    explanationTruncated: explanationText.length > 500,
  };
}

export function parseQuestionLines(lines) {
  const blocks = [];
  let current;

  for (const line of lines) {
    const match = isQuestionStart(line);
    if (match) {
      if (current) blocks.push(current);
      const numberRun = line.runs.find((run) => run.text.trim() === match[1]);
      current = { number: match[1], numberFont: numberRun?.fontName, lines: [] };
    } else if (current && line.text) {
      current.lines.push(line);
    }
  }
  if (current) blocks.push(current);

  if (!blocks.length) {
    throw new HttpError(422, 'Aucune question détectée. Le PDF doit contenir du texte sélectionnable et des questions au format « Question N of M ».');
  }
  if (blocks.length > MAX_QUESTIONS) {
    throw new HttpError(422, `Ce PDF contient ${blocks.length} questions ; la limite est de ${MAX_QUESTIONS}.`);
  }

  const parsedBlocks = blocks.map(parseQuestionBlock);
  const questionNumbers = blocks.map((block) => Number(block.number));
  if (questionNumbers.some((number) => !Number.isSafeInteger(number))) {
    throw new HttpError(422, 'Le PDF contient un numéro de question invalide.');
  }
  if (new Set(questionNumbers).size !== questionNumbers.length) {
    throw new HttpError(422, 'Le PDF contient des numéros de question en double.');
  }
  const firstQuestionNumber = Math.min(...questionNumbers);
  const lastQuestionNumber = Math.max(...questionNumbers);
  const missingQuestionNumbers = [];
  const missingQuestionCount = lastQuestionNumber - firstQuestionNumber + 1 - questionNumbers.length;
  if (missingQuestionCount > 0 && lastQuestionNumber - firstQuestionNumber <= 1000) {
    const presentNumbers = new Set(questionNumbers);
    for (let number = firstQuestionNumber; number <= lastQuestionNumber; number += 1) {
      if (!presentNumbers.has(number)) missingQuestionNumbers.push(number);
    }
  }

  return {
    questions: parsedBlocks.map(({ question }) => question),
    missingQuestionNumbers,
    missingQuestionCount,
    truncatedExplanations: parsedBlocks.filter(({ explanationTruncated }) => explanationTruncated).length,
  };
}

function collectPageLines(content) {
  const byY = new Map();
  for (const item of content.items) {
    const text = item.str?.trim();
    if (!text) continue;
    const y = Math.round(item.transform[5] * 2) / 2;
    if (!byY.has(y)) byY.set(y, []);
    byY.get(y).push({ text, fontName: item.fontName });
  }

  return [...byY.entries()]
    .sort(([a], [b]) => b - a)
    .map(([, runs]) => ({
      text: normalizeText(runs.map((run) => run.text).join(' ')),
      runs,
    }));
}

function detectLanguage(text) {
  if (/[\u0600-\u06ff]/u.test(text)) return 'ar';
  const english = (text.match(/\b(the|and|which|what|select|following|scrum|product|team)\b/gi) || []).length;
  const french = (text.match(/\b(le|la|les|des|une|qui|est|choix|question|suivant)\b/gi) || []).length;
  return french > english ? 'fr' : 'en';
}

export async function extractPdfQuiz(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 5 || !buffer.subarray(0, 1024).includes(Buffer.from('%PDF-'))) {
    throw new HttpError(400, 'Le fichier envoyé ne semble pas être un PDF valide.');
  }

  const loadingTask = getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
    standardFontDataUrl: new URL('../../node_modules/pdfjs-dist/standard_fonts/', import.meta.url).href,
  });
  let document;
  try {
    document = await loadingTask.promise;
  } catch (error) {
    if (error.name === 'PasswordException') throw new HttpError(400, 'Ce PDF est protégé par mot de passe.');
    if (['InvalidPDFException', 'FormatError'].includes(error.name)) {
      throw new HttpError(400, 'Impossible de lire ce PDF. Vérifiez que le fichier n’est pas endommagé.');
    }
    throw error;
  }

  try {
    if (document.numPages > MAX_PAGES) {
      throw new HttpError(413, `Le PDF dépasse la limite de ${MAX_PAGES} pages.`);
    }

    const lines = [];
    let textLength = 0;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const pageLines = collectPageLines(content);
      textLength += pageLines.reduce((total, line) => total + line.text.length, 0);
      if (textLength > MAX_TEXT_LENGTH) {
        throw new HttpError(413, 'Le texte extrait du PDF dépasse la limite autorisée.');
      }
      lines.push(...pageLines);
      page.cleanup();
    }

    const { questions, missingQuestionNumbers, missingQuestionCount, truncatedExplanations } = parseQuestionLines(lines);
    const sourceText = lines.map((line) => line.text).join(' ');
    const unansweredCount = questions.filter((question) => question.correctIndices.length === 0).length;
    const warnings = [];
    if (missingQuestionCount) {
      const gapDescription = missingQuestionNumbers.length
        ? `questions absentes : ${missingQuestionNumbers.join(', ')}`
        : `${missingQuestionCount} numéro(s) de question absent(s)`;
      warnings.push(`Numérotation non continue dans le PDF ; ${gapDescription}.`);
    }
    if (unansweredCount) {
      warnings.push(`Aucune réponse correcte détectée pour ${unansweredCount} question(s) : indiquez-les dans l’éditeur avant d’enregistrer.`);
    }
    if (truncatedExplanations) {
      warnings.push(`L’explication de ${truncatedExplanations} question(s) a été raccourcie à 500 caractères.`);
    }

    return { questions, language: detectLanguage(sourceText), warnings };
  } finally {
    await document.destroy();
  }
}
