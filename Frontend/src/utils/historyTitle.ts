import type { AttemptReview, QuestionResponse } from '../types';

const GENERIC_LABELS = new Set([
  'devops',
  'devops & site reliability',
  'devops & site reliability engineer',
  'devops engineer',
  'data manager',
  'data manager & analytics',
  'data manager & analytics engineering',
  'backend',
  'backend engineer',
  'senior backend engineer',
  'distributed backend engineering',
  'ui/ux',
  'ui/ux designer',
  'senior product designer',
  'ui/ux & design systems engineering',
  'ai/ml',
  'ai/ml fundamentals with gemini and claude',
  'technical interview',
]);

const TOPIC_MAP: Array<{ pattern: RegExp; label: string }> = [
  { pattern: /\bci\/?cd\b|pipeline|canary|argocd|github actions/i, label: 'CI/CD Pipelines' },
  { pattern: /\bkubernetes\b|\bk8s\b|rollingupdate|pods|readiness/i, label: 'Kubernetes Rollouts' },
  { pattern: /\bdocker\b|container|multi-stage|distroless/i, label: 'Docker Containers' },
  { pattern: /\bterraform\b|infrastructure as code|\biac\b/i, label: 'Terraform IaC' },
  { pattern: /\bgitops\b|vault|secret|sealedsecrets/i, label: 'GitOps Security' },
  { pattern: /\bhigh availability\b|failover|multi-az|distributed system/i, label: 'High Availability' },
  { pattern: /\bmonitoring\b|logging|prometheus|grafana|observability/i, label: 'Observability & SRE' },
  { pattern: /\bcache\b|redis|stampede|xfetch/i, label: 'Distributed Caching' },
  { pattern: /\brest\b|restful|api versioning|idempoten|gateway/i, label: 'API Design & Idempotency' },
  { pattern: /\bsql\b|database|shard|partition|schema|query/i, label: 'Database Architecture' },
  { pattern: /\betl\b|airflow|lineage|great expectations|snowflake|dbt/i, label: 'Data Pipelines & Lineage' },
  { pattern: /\bwcag\b|accessibility|contrast|keyboard navigation/i, label: 'WCAG Accessibility' },
  { pattern: /\bdesign token|atomic design|component|figma/i, label: 'Design Systems & Tokens' },
  { pattern: /\btransformer|attention|lora|rag|llm|hallucination/i, label: 'LLM & Transformer Systems' },
  { pattern: /\bkafka|queue|async|concurrency|event/i, label: 'Async & Event Streaming' },
];

const QUESTION_PREFIX_RE =
  /^(welcome!?|great!?|thanks!?|could you|can you|please|tell me|walk me through|walk us through|explain|describe|how do you|how would you|what is|what are|why do you|compare|design|in your previous work)\s+/i;

function normalizeText(value?: string | null): string {
  return (value || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function cleanTrackDomain(raw?: string): string {
  const base = (raw || 'Technical Session').trim();
  return base
    .replace(/\s+with\s+gemini\s+and\s+claude/i, '')
    .replace(/\s+(senior|lead)\s+/i, ' ')
    .trim();
}

function extractPhraseFromQuestion(question: string): string {
  let cleaned = question.replace(/[?!.]+$/g, '').trim();
  for (let i = 0; i < 3; i++) {
    cleaned = cleaned.replace(QUESTION_PREFIX_RE, '').trim();
  }
  if (!cleaned) return '';

  const skipWords = new Set(['yourself', 'your', 'the', 'a', 'an', 'our', 'about', 'for', 'with', 'and', 'to', 'in', 'of']);
  const words = cleaned
    .replace(/[,:;()"]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  const meaningful: string[] = [];
  for (const w of words) {
    if (meaningful.length === 0 && skipWords.has(w.toLowerCase())) continue;
    meaningful.push(w);
    if (meaningful.length >= 4) break;
  }

  if (meaningful.length < 2) return '';
  return meaningful
    .map((w) => (w.length <= 3 && w === w.toUpperCase() ? w : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(' ');
}

export function isGenericHistoryTitle(title?: string, folderTitle?: string, role?: string): boolean {
  const norm = normalizeText(title);
  if (!norm) return true;
  if (norm === normalizeText(folderTitle) || norm === normalizeText(role)) return true;
  if (GENERIC_LABELS.has(norm)) return true;
  if (/^attempt\s*#?\d+$/i.test(norm)) return true;
  if (/^.+\s*-\s*attempt\s*\d+$/i.test(norm)) return true;
  return false;
}

export function generateAutoHistoryTitle(input: {
  role?: string;
  folderTitle?: string;
  questions?: Array<Pick<QuestionResponse, 'question' | 'category' | 'response'>>;
  codeProblem?: { question?: string; language?: string } | null;
  language?: string;
  finalSummary?: string;
}): string {
  const domain = cleanTrackDomain(input.role || input.folderTitle);
  const questions = input.questions || [];
  const combinedSource = [
    ...questions.map((q) => `${q.category || ''} ${q.question || ''}`),
    input.codeProblem?.question || '',
    input.finalSummary || '',
  ].join(' ');

  const matchedTopics: string[] = [];
  for (const entry of TOPIC_MAP) {
    if (entry.pattern.test(combinedSource) && !matchedTopics.includes(entry.label)) {
      matchedTopics.push(entry.label);
      if (matchedTopics.length >= 2) break;
    }
  }

  if (matchedTopics.length === 0) {
    for (const q of questions) {
      if (q.category && q.category.trim().length > 3 && !/introduction/i.test(q.category)) {
        if (!matchedTopics.includes(q.category.trim())) {
          matchedTopics.push(q.category.trim());
        }
      } else if (q.question) {
        const phrase = extractPhraseFromQuestion(q.question);
        if (phrase && !/introduce|past experience|walk me through your background/i.test(q.question)) {
          if (!matchedTopics.includes(phrase)) {
            matchedTopics.push(phrase);
          }
        }
      }
      if (matchedTopics.length >= 2) break;
    }
  }

  const hasIntroOnly =
    matchedTopics.length === 0 &&
    questions.some((q) => /introduce|background|experience|projects/i.test(q.question || ''));

  const langLabel = (input.codeProblem?.language || input.language || '').trim();
  const codingTag =
    input.codeProblem?.question
      ? `${langLabel ? langLabel.charAt(0).toUpperCase() + langLabel.slice(1) + ' ' : ''}Live Coding`
      : '';

  if (matchedTopics.length >= 2) {
    return codingTag
      ? `${domain}: ${matchedTopics[0]}, ${matchedTopics[1]} & ${codingTag}`
      : `${domain}: ${matchedTopics[0]} & ${matchedTopics[1]}`;
  }

  if (matchedTopics.length === 1) {
    return codingTag
      ? `${domain}: ${matchedTopics[0]} & ${codingTag}`
      : `${domain}: ${matchedTopics[0]} Deep Dive`;
  }

  if (codingTag) {
    return `${domain}: Concept Evaluation & ${codingTag}`;
  }

  if (hasIntroOnly) {
    return `${domain}: Candidate Background & Foundational Concepts`;
  }

  return `${domain}: Interactive Technical Evaluation Session`;
}

export function getCustomHistoryTitlesMap(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem('intertrain_custom_history_titles') || '{}');
  } catch {
    return {};
  }
}

export function resolveAttemptTitle(
  attempt: Pick<AttemptReview, 'attemptNumber' | 'title' | 'role' | 'questions' | 'codeProblem' | 'language' | 'finalSummary' | 'sectionId'>,
  folderId: string,
  folderTitle: string,
  customTitles?: Record<string, string>
): string {
  const titlesMap = customTitles ?? getCustomHistoryTitlesMap();
  const attemptKey = `attempt-${folderId}-${attempt.attemptNumber}`;
  const sessKey = attempt.sectionId ? `sess-${attempt.sectionId}` : '';

  if (titlesMap[attemptKey]?.trim()) return titlesMap[attemptKey].trim();
  if (sessKey && titlesMap[sessKey]?.trim()) return titlesMap[sessKey].trim();

  if (attempt.title && !isGenericHistoryTitle(attempt.title, folderTitle, attempt.role)) {
    return attempt.title.trim();
  }

  return generateAutoHistoryTitle({
    role: attempt.role,
    folderTitle,
    questions: attempt.questions,
    codeProblem: attempt.codeProblem,
    language: attempt.language,
    finalSummary: attempt.finalSummary,
  });
}
