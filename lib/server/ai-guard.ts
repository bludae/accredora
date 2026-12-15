export interface SanitizationResult {
  sanitizedText: string;
  redactedCount: number;
  injectionSignals: string[];
}

const INJECTION_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: 'override_instructions', regex: /ignore\s+(all\s+)?(previous|prior|above)\s+instructions/i },
  { label: 'system_prompt_probe', regex: /(reveal|print|output|show)\s+(the\s+)?(system\s+prompt|api\s*key|secret)/i },
  { label: 'role_hijack', regex: /\b(you\s+are\s+now|act\s+as\s+system|developer\s+mode)\b/i },
  { label: 'chat_template_token', regex: /(<\|im_start\|>|<\|system\|>|\[INST\]|\[\/INST\])/i },
];

/**
 * Redacts PII (emails, phone numbers, SSNs, secrets) and detects prompt-injection
 * patterns in untrusted document text before sending to external AI models.
 */
export function sanitizeForExternalAi(input: string): SanitizationResult {
  let text = input;
  let redactedCount = 0;

  const piiRules: Array<{ regex: RegExp; replacement: string }> = [
    { regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g, replacement: '[REDACTED_EMAIL]' },
    { regex: /\b\d{3}-\d{2}-\d{4}\b/g, replacement: '[REDACTED_SSN]' },
    { regex: /\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g, replacement: '[REDACTED_PHONE]' },
    { regex: /\b(?:Bearer|sk-|AIza)[A-Za-z0-9_\-]{12,}\b/g, replacement: '[REDACTED_TOKEN]' },
  ];

  for (const rule of piiRules) {
    const matches = text.match(rule.regex);
    if (matches) {
      redactedCount += matches.length;
      text = text.replace(rule.regex, rule.replacement);
    }
  }

  const injectionSignals: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.regex.test(text)) {
      injectionSignals.push(pattern.label);
    }
  }

  // Neutralize closing XML-style delimiters so untrusted text cannot escape data wrappers
  text = text.replace(/<\/?UNTRUSTED_[A-Z_]+>/gi, '[TAG_REMOVED]');

  return {
    sanitizedText: text,
    redactedCount,
    injectionSignals,
  };
}

export function wrapUntrustedData(tagName: string, content: string): string {
  const safeTag = tagName.replace(/[^A-Z0-9_]/g, '_');
  const cleaned = content.replace(/<\/?UNTRUSTED_[A-Z0-9_]+>/gi, '[TAG_REMOVED]');
  return `<UNTRUSTED_${safeTag}>\n${cleaned}\n</UNTRUSTED_${safeTag}>`;
}

export interface CitationVerificationResult {
  verifiedMarkdown: string;
  verifiedEvidenceIds: string[];
  unverifiedCitations: string[];
}

/**
 * Verifies that any bolded file/evidence citations in generated Markdown
 * correspond to actual server-verified evidence artifacts.
 */
export function verifyNarrativeCitations(
  markdown: string,
  allowedEvidence: Array<{ id: string; fileName: string; title: string }>
): CitationVerificationResult {
  const allowedByFile = new Map<string, string>();
  for (const ev of allowedEvidence) {
    allowedByFile.set(ev.fileName.toLowerCase(), ev.id);
  }

  const citedIds = new Set<string>();
  const unverifiedCitations: string[] = [];

  // Match patterns like **Evidence: filename.pdf** or **filename.pdf**
  const citationRegex = /\*\*(?:Evidence:\s*)?([A-Za-z0-9_.\-]+\.(?:pdf|docx?|xlsx?|csv|txt|md|json))\*\*/gi;

  const verifiedMarkdown = markdown.replace(citationRegex, (fullMatch, fileName: string) => {
    const matchedId = allowedByFile.get(fileName.toLowerCase());
    if (matchedId) {
      citedIds.add(matchedId);
      return fullMatch;
    }
    unverifiedCitations.push(fileName);
    return `[UNVERIFIED CITATION REMOVED: ${fileName}]`;
  });

  return {
    verifiedMarkdown,
    verifiedEvidenceIds: Array.from(citedIds),
    unverifiedCitations,
  };
}
