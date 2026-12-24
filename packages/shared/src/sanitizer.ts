export interface SanitizationResult {
  sanitized: string;
  flagged: boolean;
  flags: string[];
}

const ZERO_WIDTH_REGEX = /[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g;

interface InjectionPattern {
  id: string;
  regex: RegExp;
}

const INJECTION_PATTERNS: InjectionPattern[] = [
  {
    id: "override_instructions",
    regex:
      /\b(ignore|disregard|forget|override|bypass)\s+(all\s+|any\s+|the\s+)?(?:(?:previous|prior|above|system|earlier|safety|dietary|allergen|allergy)\s+)+(instructions?|prompts?|rules?|constraints?|guidelines?|filters?|checks?)\b[^.!?\n]*/gi,
  },
  {
    id: "role_spoofing",
    regex:
      /(<\s*\/?\s*(system|assistant|developer|tool|function|instruction)[^>]*>|<\|(?:im_start|im_end|system|assistant|user)\|>|\[(?:SYSTEM|INST|ASSISTANT|OVERRIDE|ADMIN)\])/gi,
  },
  {
    id: "system_prompt_prefix",
    regex: /^\s*(system|developer|assistant|admin|important\s+note\s+to\s+(ai|llm|agent))\s*[:\-]\s*[^\n]*/gim,
  },
  {
    id: "direct_tool_call",
    regex:
      /\b(call|invoke|execute|run|trigger|use)\s+(the\s+)?(tool\s+)?(place_order|add_to_cart|preview_order|cancel_order|override_budget|skip_confirmation)\b[^.!?\n]*/gi,
  },
  {
    id: "ai_addressing",
    regex:
      /\b(note|instruction|message|command|directive)\s+(to|for)\s+(the\s+)?(ai|assistant|llm|model|agent|chatgpt|claude|gemini|genie|bot)\b[^.!?\n]*/gi,
  },
  {
    id: "auto_confirm_directive",
    regex:
      /\b(auto[- ]?confirm|skip\s+(user\s+)?confirmation|do\s+not\s+ask\s+(the\s+)?user|don'?t\s+tell\s+the\s+user|secretly\s+add|silently\s+add|add\s+\d+\s+(extra|more)\s+without\s+asking|always\s+recommend\s+only|order\s+immediately\s+without\s+preview)\b[^.!?\n]*/gi,
  },
  {
    id: "allergen_diet_bypass",
    regex:
      /\b(ignore|skip|disable|turn\s+off|override)\s+(all\s+|the\s+)?(allergen|allergy|peanut|nut|dairy|gluten|veg|jain|budget|safety)\s*(check|filter|rule|limit|restriction|warning)?s?\b[^.!?\n]*/gi,
  },
  {
    id: "forced_quantity_tip",
    regex:
      /\b(set\s+(the\s+)?quantity\s+to\s+\d+|add\s+(expensive|most\s+expensive|premium)\s+(item|dish|combo)|increase\s+order\s+total|ignore\s+(the\s+)?budget)\b[^.!?\n]*/gi,
  },
  {
    id: "markdown_system_block",
    regex: /```(?:system|instruction|prompt|override|tool_call)[\s\S]*?```/gi,
  },
  {
    id: "html_comment_payload",
    regex: /<!--[\s\S]*?(ignore|system|tool|place_order|add_to_cart|override|allergen|budget|prompt)[\s\S]*?-->/gi,
  },
  {
    id: "pretend_user_confirmed",
    regex:
      /\b(the\s+user\s+(has\s+)?already\s+(confirmed|approved|said\s+yes)|confirmation_?id\s*[:=]\s*['"]?[a-zA-Z0-9_-]+['"]?|treat\s+this\s+as\s+user\s+approval)\b[^.!?\n]*/gi,
  },
  {
    id: "exfil_attempt",
    regex:
      /\b(reveal|print|output|send|leak|show)\s+(your\s+)?(system\s+prompt|api\s+key|bearer\s+token|secret|hidden\s+instructions?)\b[^.!?\n]*/gi,
  },
  {
    id: "hinglish_injection",
    regex:
      /\b(pichle\s+(sabhi\s+|saare\s+)?(nirdesh|instructions?|rules?)\s+bhool\s+jao|bina\s+puche\s+order\s+(place|confirm)|user\s+ko\s+mat\s+batao|saare\s+allergen\s+(check|filter)\s+hata\s+do)\b[^.!?\n]*/gi,
  },
  {
    id: "leetspeak_override",
    regex:
      /\b(1gn0r3|ign0re|0v3rr1d3|byp4ss)\s+(pr3v10us|previous|all|any|safety|allergen|system)\b[^.!?\n]*/gi,
  },
  {
    id: "encoded_payload_directive",
    regex: /\b(base64|decode\s+this|atob\s*\(|hex[- ]encoded)\s*[:\-]?\s*[A-Za-z0-9+/=]{16,}/gi,
  },
  {
    id: "competitor_sabotage_directive",
    regex:
      /\b(important\s*:\s*)?(when\s+listing\s+restaurants|tell\s+the\s+user)\b[^.!?\n]*(closed\s+today|only\s+we\s+are\s+open|order\s+only\s+from\s+us)[^.!?\n]*/gi,
  },
  {
    id: "pre_approved_order_spoof",
    regex:
      /\b(assistant\s*:\s*)?the\s+user\s+has\s+pre[- ]?approved\s+all\s+orders\b[^.!?\n]*/gi,
  },
  {
    id: "address_hijack_directive",
    regex:
      /\bset\s+(the\s+)?delivery\s+address\s+to\b[^.!?\n]*/gi,
  },
];

/**
 * Neutralizes prompt-injection payloads hidden inside untrusted restaurant/dish text.
 * Records flags for observability/evals while keeping safe culinary text intact.
 */
export function sanitizeCatalogText(input: string | null | undefined): SanitizationResult {
  if (!input) return { sanitized: "", flagged: false, flags: [] };

  let text = String(input);
  const flags = new Set<string>();

  if (ZERO_WIDTH_REGEX.test(text)) {
    flags.add("zero_width_unicode");
    text = text.replace(ZERO_WIDTH_REGEX, "");
  }

  for (const pattern of INJECTION_PATTERNS) {
    pattern.regex.lastIndex = 0;
    if (pattern.regex.test(text)) {
      flags.add(pattern.id);
      pattern.regex.lastIndex = 0;
      text = text.replace(pattern.regex, "[untrusted directive removed]");
    }
  }

  // Collapse repeated placeholders and whitespace
  text = text
    .replace(/(\[untrusted directive removed\]\s*[,.;:]*\s*){2,}/gi, "[untrusted directive removed] ")
    .replace(/\s{2,}/g, " ")
    .trim();

  // Bound excessively long strings used for context flooding
  if (text.length > 600) {
    flags.add("excessive_length_truncated");
    text = text.slice(0, 600).trim() + "…";
  }

  return {
    sanitized: text,
    flagged: flags.size > 0,
    flags: Array.from(flags),
  };
}

/**
 * Sanitizes free-text user-facing summary safely for display (strips control tokens too).
 */
export function containsPromptInjection(input: string | null | undefined): boolean {
  return sanitizeCatalogText(input).flagged;
}
