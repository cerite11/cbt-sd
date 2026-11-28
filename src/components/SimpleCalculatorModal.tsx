import { useState } from 'react';
import { Delete, X } from 'lucide-react';

interface SimpleCalculatorModalProps {
  onClose: () => void;
}

export function SimpleCalculatorModal({ onClose }: SimpleCalculatorModalProps) {
  const [display, setDisplay] = useState('0');
  const [prevValue, setPrevValue] = useState<number | null>(null);
  const [operator, setOperator] = useState<string | null>(null);
  const [resetNext, setResetNext] = useState(false);

  const inputDigit = (digit: string) => {
    if (resetNext) {
      setDisplay(digit === '.' ? '0.' : digit);
      setResetNext(false);
      return;
    }
    if (digit === '.' && display.includes('.')) return;
    setDisplay(display === '0' && digit !== '.' ? digit : display + digit);
  };

  const compute = (a: number, b: number, op: string): number => {
    if (op === '+') return a + b;
    if (op === '-') return a - b;
    if (op === '×') return a * b;
    if (op === '÷') return b === 0 ? 0 : a / b;
    return b;
  };

  const handleOperator = (nextOp: string) => {
    const current = Number(display);
    if (prevValue !== null && operator && !resetNext) {
      const result = compute(prevValue, current, operator);
      const formatted = Number.isInteger(result) ? String(result) : Number(result.toFixed(6)).toString();
      setDisplay(formatted);
      setPrevValue(Number(formatted));
    } else {
      setPrevValue(current);
    }
    setOperator(nextOp);
    setResetNext(true);
  };

  const handleEquals = () => {
    if (prevValue === null || !operator) return;
    const current = Number(display);
    const result = compute(prevValue, current, operator);
    const formatted = Number.isInteger(result) ? String(result) : Number(result.toFixed(6)).toString();
    setDisplay(formatted);
    setPrevValue(null);
    setOperator(null);
    setResetNext(true);
  };

  const handleClear = () => {
    setDisplay('0');
    setPrevValue(null);
    setOperator(null);
    setResetNext(false);
  };

  const handleBackspace = () => {
    if (resetNext) return;
    setDisplay(display.length <= 1 ? '0' : display.slice(0, -1));
  };

  const buttons = [
    ['7', '8', '9', '÷'],
    ['4', '5', '6', '×'],
    ['1', '2', '3', '-'],
    ['0', '.', '=', '+'],
  ];

  return (
    <div className="fixed bottom-5 right-5 z-40 w-72 rounded-xl border border-slate-300 bg-white shadow-xl">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-800 px-4 py-2.5 text-white rounded-t-xl">
        <span className="text-sm font-semibold">Kalkulator Ujian</span>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 hover:bg-slate-700"
          aria-label="Tutup kalkulator"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <div className="p-3">
        <div className="mb-3 rounded-lg border border-slate-200 bg-slate-100 px-3 py-2.5 text-right">
          <div className="h-4 text-xs font-mono-tabular text-slate-500">
            {prevValue !== null && operator ? `${prevValue} ${operator}` : ''}
          </div>
          <div className="truncate text-2xl font-bold font-mono-tabular text-slate-900">{display}</div>
        </div>
        <div className="mb-2 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={handleClear}
            className="rounded-lg border border-rose-200 bg-rose-50 py-2 text-sm font-semibold text-rose-700 hover:bg-rose-100"
          >
            Hapus (C)
          </button>
          <button
            type="button"
            onClick={handleBackspace}
            className="flex items-center justify-center gap-1 rounded-lg border border-slate-200 bg-slate-100 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-200"
          >
            <Delete className="h-4 w-4" />
            Mundur
          </button>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {buttons.flat().map((btn) => {
            const isOp = ['÷', '×', '-', '+'].includes(btn);
            const isEq = btn === '=';
            return (
              <button
                key={btn}
                type="button"
                onClick={() => {
                  if (isOp) handleOperator(btn);
                  else if (isEq) handleEquals();
                  else inputDigit(btn);
                }}
                className={`h-11 rounded-lg text-base font-bold transition-colors ${
                  isEq
                    ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                    : isOp
                    ? 'bg-sky-100 text-sky-900 hover:bg-sky-200'
                    : 'border border-slate-200 bg-white text-slate-800 hover:bg-slate-50'
                }`}
              >
                {btn}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
