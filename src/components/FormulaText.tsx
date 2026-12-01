import type { ReactNode } from 'react';

const FORMULA_RE = /(C[_ ]?[12]|V[_ ]?[12]|\\cdot|\\times|·|×|\*|=)/gi;

function normalizeAssistantText(text: string): string {
  return text
    // Gemini puede enviar el salto de línea Markdown como una barra invertida.
    .replace(/\\[ \t]*(?:\r?\n|$)/g, '\n')
    .replace(/\\\*/g, '•')
    .replace(/\*\*/g, '');
}

function cleanMathText(text: string): string {
  return text
    .replace(/\$\$?/g, '')
    .replace(/\\text\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:mathbf|mathrm|displaystyle)\{([^{}]*)\}/g, '$1')
    .replace(/\\(?:left|right)\b/g, '')
    .replace(/\\+(?:cdot|times)/g, '×')
    .replace(/\\%/g, '%')
    .replace(/\\+/g, '\\')
    .trim();
}

function readLatexGroup(text: string, start: number): { value: string; end: number } | null {
  if (text[start] !== '{') return null;
  let depth = 0;
  for (let index = start; index < text.length; index += 1) {
    if (text[index] === '{') depth += 1;
    if (text[index] === '}') depth -= 1;
    if (depth === 0) return { value: text.slice(start + 1, index), end: index + 1 };
  }
  return null;
}

function renderMath(text: string): ReactNode[] {
  const normalized = cleanMathText(text);
  const fractionIndex = normalized.search(/\\frac\s*/i);
  if (fractionIndex < 0) return renderMathTokens(normalized);

  const commandEnd = fractionIndex + normalized.slice(fractionIndex).search(/\{/);
  const numerator = readLatexGroup(normalized, commandEnd);
  const denominator = numerator ? readLatexGroup(normalized, numerator.end) : null;
  if (!numerator || !denominator) return renderMathTokens(normalized);

  return [
    ...renderMath(normalized.slice(0, fractionIndex)),
    <span key={`fraction-${fractionIndex}`} className="chatbot-formula__fraction">
      <span className="chatbot-formula__numerator">{renderMath(numerator.value)}</span>
      <span className="chatbot-formula__denominator">{renderMath(denominator.value)}</span>
    </span>,
    ...renderMath(normalized.slice(denominator.end)),
  ];
}

function renderMathTokens(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let cursor = 0;
  for (const match of text.matchAll(FORMULA_RE)) {
    const start = match.index ?? 0;
    if (start > cursor) parts.push(text.slice(cursor, start));
    const token = match[0];
    const normalized = token.replace(/\\cdot|\\times/g, '·').replace(/C[_ ]?([12])/i, 'C$1').replace(/V[_ ]?([12])/i, 'V$1').replace('*', '×');
    if (/^[CV][12]$/i.test(normalized)) {
      parts.push(<span key={`${start}-var`} className="chatbot-formula__variable">{normalized[0]}<sub>{normalized[1]}</sub></span>);
    } else if (/^[=·×]$/.test(normalized)) {
      parts.push(<span key={`${start}-operator`} className="chatbot-formula__operator">{normalized}</span>);
    } else {
      parts.push(<span key={`${start}-formula`} className="chatbot-formula__token">{normalized}</span>);
    }
    cursor = start + token.length;
  }
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function renderFormulaLine(line: string): ReactNode[] {
  const cleanLine = cleanMathText(line);
  const fraction = cleanLine.match(/^(.*?)(?:\(([^()]+)\)|([A-Za-z0-9_.% ]+(?:\s*[·×*]\s*[A-Za-z0-9_.% ]+)*))\s*\/\s*([A-Za-z0-9_.%]+)(.*)$/);

  if (!fraction) return renderMath(cleanLine);

  const [, before, parenthesizedNumerator, plainNumerator, denominator, after] = fraction;
  return [
    ...renderMath(before),
    <span key="fraction" className="chatbot-formula__fraction">
      <span className="chatbot-formula__numerator">{renderMath(parenthesizedNumerator ?? plainNumerator)}</span>
      <span className="chatbot-formula__denominator">{renderMath(denominator)}</span>
    </span>,
    ...renderMath(after),
  ];
}

export function FormulaText({ text }: { text: string }) {
  const lines = normalizeAssistantText(text).split('\n');
  return (
    <>
      {lines.map((line, index) => {
        const trimmed = line.trim();
        const isFormulaLine = /(?:C\s*[__]?[12]|V\s*[__]?[12]|\\frac|\\cdot|C1·V1|C1 V1)/i.test(trimmed);
        return (
          <span key={`${index}-${line}`} className={isFormulaLine ? 'chatbot-formula chatbot-formula--line' : undefined}>
            {isFormulaLine ? renderFormulaLine(line) : renderMath(cleanMathText(line))}
            {index < lines.length - 1 && <br />}
          </span>
        );
      })}
    </>
  );
}
