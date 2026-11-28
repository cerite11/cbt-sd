import { useEffect, useRef } from 'react';
import katex from 'katex';

interface MathFormulaProps {
  tex: string;
  displayMode: boolean;
}

function MathFormula({ tex, displayMode }: MathFormulaProps) {
  const containerRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    katex.render(tex, containerRef.current, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  }, [tex, displayMode]);

  return (
    <span
      ref={containerRef}
      dir="ltr"
      className={displayMode ? 'my-2 block overflow-x-auto py-1 text-center' : 'inline-block align-middle'}
    />
  );
}

interface MathRendererProps {
  text: string;
  isRtl?: boolean;
  className?: string;
}

export function MathRenderer({ text, isRtl = false, className = '' }: MathRendererProps) {
  const segments: Array<{ kind: 'text' | 'inline' | 'block'; content: string }> = [];
  const regex = /(\$\$[\s\S]+?\$\$|\$[^$\n]+?\$)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIdx) {
      segments.push({ kind: 'text', content: text.slice(lastIdx, match.index) });
    }
    const raw = match[0];
    if (raw.startsWith('$$') && raw.endsWith('$$')) {
      segments.push({ kind: 'block', content: raw.slice(2, -2).trim() });
    } else {
      segments.push({ kind: 'inline', content: raw.slice(1, -1).trim() });
    }
    lastIdx = regex.lastIndex;
  }

  if (lastIdx < text.length) {
    segments.push({ kind: 'text', content: text.slice(lastIdx) });
  }

  return (
    <div
      dir={isRtl ? 'rtl' : 'ltr'}
      className={`${isRtl ? 'font-arabic text-right' : ''} whitespace-pre-wrap break-words ${className}`}
    >
      {segments.map((seg, idx) => {
        if (seg.kind === 'text') {
          return <span key={idx}>{seg.content}</span>;
        }
        return <MathFormula key={idx} tex={seg.content} displayMode={seg.kind === 'block'} />;
      })}
    </div>
  );
}
