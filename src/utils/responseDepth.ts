/** Request-specific guidance is appended after default style and visualization examples. */
export function reportGuidance(request: string): string {
  if (/\b(?:keep (?:it|this) (?:short|brief)|briefly|tl;?dr|summary only|just the (?:answer|summary)|one sentence|in (?:a few|\d{1,2}) words)\b/i.test(request)) return '';
  const parts = request.match(/^\s*\d+[.)]\s+/gm)?.length ?? 0;
  if (parts < 3 && !/\b(?:sophisticated|detailed|comprehensive|in[- ]depth|deep dive|go deeper|thorough|full (?:analysis|report|breakdown)|dashboard|exhaustive|more detail|step.by.step|long[- ]form|elaborate|expand on|at length|in detail|longer|[\d,]{3,} words)\b/i.test(request)) return '';
  return [
    'For this request, prioritize a complete, substantive answer over default brevity. Respect explicit user length and format constraints.',
    'Use as much space as the work needs. Develop complex points in full paragraphs with concrete examples or worked steps. Do not compress the last sections to fit an imagined response limit. Avoid padding or repeating the summary.',
    parts >= 3 ? 'Follow the numbered requests in order. Give each its own identifiable answer.' :
      'Identify each requested outcome, including those listed together in a sentence. Give each a substantive answer.',
    'Lead with the conclusion, then support it with specific evidence. Walk through the important calculation or mechanism, explain what drives the result, discuss consequential exceptions and uncertainty, and connect actions to the findings. Avoid generic filler.',
    'Where data is supplied, reconcile totals and units, compare relevant periods or scenarios and quantify the gaps. Explain assumptions and any missing inputs. For a visual report, pair each major chart with interpretation outside the visual block. The short examples above demonstrate syntax only. Short label limits apply only inside individual fields.',
    'Finish the requested work before optional extras. Check for omitted parts and answer them before ending.',
  ].join('\n');
}

export const resumeInstruction = 'The previous answer hit the output limit. Output only the missing continuation, starting at the exact next character. Preserve whitespace, incomplete words, Markdown fences and JSON. Do not repeat prior text, add a preamble, or reopen an existing fence. Finish the original request.';

type Segment = { text: string; reason?: string };

// Keep one logical chat message. Bound extra provider calls even on repeated cutoffs.
export async function completeAnswer(
  first: Segment,
  resume: (answer: string) => Promise<Segment>,
  signal: AbortSignal,
  emit?: (text: string) => void,
) {
  let {text: answer, reason} = first;
  for (let attempt = 0; attempt < 2 && (reason === 'MAX_TOKENS' || reason === 'length'); attempt++) {
    if (signal.aborted || !answer.trim()) break;
    let next: Segment;
    try {
      next = await resume(answer);
    } catch {
      // A failed follow-up must not restart generation or discard the existing answer.
      break;
    }
    if (signal.aborted || !next.text.trim()) break;
    let addition = next.text;
    if (addition.startsWith(answer)) addition = addition.slice(answer.length);
    else {
      // Some providers echo the last paragraph. Preserve short repeated syntax.
      for (let size = Math.min(2048, answer.length, addition.length); size >= 32; size--) {
        if (answer.endsWith(addition.slice(0,size))) {
          addition = addition.slice(size);
          break;
        }
      }
    }
    if (!addition.trim()) break;
    answer += addition;
    emit?.(addition);
    reason = next.reason;
  }
  const notice = signal.aborted ? '' : cutoffNotice(reason, answer);
  if (notice) emit?.(notice);
  return answer + notice;
}

export function cutoffNotice(reason: string | undefined, answer: string): string {
  if (reason !== 'MAX_TOKENS' && reason !== 'length') return '';
  // Keep the notice visible if a provider stops partway through a fenced visual.
  const open = (answer.match(/^\s*```/gm)?.length ?? 0) % 2;
  return (open ? '\n```' : '') + '\n\n> The model reached its output limit. This reply is incomplete. Send “continue” to pick up here.';
}
