import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Plus, Trash2, X } from 'lucide-react';
import type { ClassLevel, Question, QuestionOption, QuestionType } from '../../types/cbt';
import { apiFetch } from '../../utils/api';
import { compressImageToDataUrl } from '../../utils/imageCompressor';
import { MathRenderer } from '../MathRenderer';
import { SafeImage } from '../SafeImage';

interface QuestionEditorModalProps {
  token: string;
  initialQuestion?: Question | null;
  onSaved: () => void;
  onClose: () => void;
}

const SD_SUBJECTS = [
  'Matematika',
  'IPAS',
  'Bahasa Indonesia',
  'Pendidikan Pancasila',
  'PAI & Budi Pekerti',
  'Bahasa Inggris',
  'SBdP',
  'PJOK',
];

const CLASS_LEVELS: ClassLevel[] = ['Kelas 1', 'Kelas 2', 'Kelas 3', 'Kelas 4', 'Kelas 5', 'Kelas 6'];
const CHOICE_KEYS = ['A', 'B', 'C', 'D', 'E'];

const QUICK_MATH_SNIPPETS = [
  { label: 'Pecahan a/b', code: '$\\frac{1}{2}$' },
  { label: 'Pangkat x²', code: '$5^2$' },
  { label: 'Akar √x', code: '$\\sqrt{16}$' },
  { label: 'Kali ×', code: '$\\times$' },
  { label: 'Bagi ÷', code: '$\\div$' },
  { label: 'Derajat °', code: '$90^{\\circ}$' },
  { label: 'Luas cm²', code: '$\\text{cm}^2$' },
];

function createDefaultChoiceOptions(): QuestionOption[] {
  return [
    { key: 'A', text: '' },
    { key: 'B', text: '' },
    { key: 'C', text: '' },
    { key: 'D', text: '' },
  ];
}

function createDefaultMatchingPairs(): QuestionOption[] {
  return [
    { key: '1', text: '', matchText: '' },
    { key: '2', text: '', matchText: '' },
    { key: '3', text: '', matchText: '' },
  ];
}

function parseComplexKeys(raw?: string): string[] {
  if (!raw) return ['A'];
  const parts = raw
    .split(',')
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  return parts.length > 0 ? parts : ['A'];
}

export function QuestionEditorModal({
  token,
  initialQuestion,
  onSaved,
  onClose,
}: QuestionEditorModalProps) {
  const [subject, setSubject] = useState(initialQuestion?.subject || 'Matematika');
  const [classLevel, setClassLevel] = useState<ClassLevel>(initialQuestion?.classLevel || 'Kelas 5');
  const [type, setType] = useState<QuestionType>(initialQuestion?.type || 'multiple_choice');
  const [prompt, setPrompt] = useState(initialQuestion?.prompt || '');
  const [imageUrl, setImageUrl] = useState<string | null>(initialQuestion?.imageUrl || null);
  const [isRtl, setIsRtl] = useState(initialQuestion?.isRtl || false);
  const [points, setPoints] = useState(initialQuestion?.points || 10);
  const [correctAnswer, setCorrectAnswer] = useState(initialQuestion?.correctAnswer || 'A');
  const [complexCorrectKeys, setComplexCorrectKeys] = useState<string[]>(() =>
    initialQuestion?.type === 'complex_multiple_choice'
      ? parseComplexKeys(initialQuestion.correctAnswer)
      : ['A']
  );
  const [options, setOptions] = useState<QuestionOption[]>(() => {
    if (initialQuestion?.options && initialQuestion.options.length > 0) {
      return initialQuestion.options;
    }
    return createDefaultChoiceOptions();
  });

  const [uploadingImage, setUploadingImage] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleTypeChange = (nextType: QuestionType) => {
    setType(nextType);
    setError(null);
    if (nextType === 'true_false') {
      setOptions([
        { key: 'A', text: 'Benar' },
        { key: 'B', text: 'Salah' },
      ]);
      setCorrectAnswer('A');
    } else if (nextType === 'matching') {
      const hasMatchingShape = options.length >= 2 && options.every((o) => 'matchText' in o);
      if (!hasMatchingShape) {
        setOptions(createDefaultMatchingPairs());
      } else {
        setOptions(options.map((o, idx) => ({ ...o, key: String(idx + 1), matchText: o.matchText || '' })));
      }
    } else if (nextType === 'multiple_choice' || nextType === 'complex_multiple_choice') {
      const isCurrentlyChoice =
        (type === 'multiple_choice' || type === 'complex_multiple_choice') && options.length >= 2;
      if (!isCurrentlyChoice) {
        setOptions(createDefaultChoiceOptions());
      } else {
        setOptions(options.slice(0, 5).map((o, idx) => ({ key: CHOICE_KEYS[idx], text: o.text, imageUrl: o.imageUrl })));
      }
      if (nextType === 'multiple_choice') {
        setCorrectAnswer((prev) => (CHOICE_KEYS.includes(prev) ? prev : complexCorrectKeys[0] || 'A'));
      } else {
        setComplexCorrectKeys((prev) => (prev.length > 0 ? prev : [correctAnswer || 'A']));
      }
    }
  };

  const handleAddChoiceOption = () => {
    if (options.length >= CHOICE_KEYS.length) return;
    const nextKey = CHOICE_KEYS[options.length];
    setOptions([...options, { key: nextKey, text: '' }]);
  };

  const handleRemoveChoiceOption = (removeIdx: number) => {
    if (options.length <= 2) return;
    const removedKey = options[removeIdx].key;
    const next = options
      .filter((_, idx) => idx !== removeIdx)
      .map((opt, idx) => ({ ...opt, key: CHOICE_KEYS[idx] }));
    setOptions(next);

    if (type === 'multiple_choice') {
      if (correctAnswer === removedKey || !next.some((o) => o.key === correctAnswer)) {
        setCorrectAnswer(next[0].key);
      }
    } else if (type === 'complex_multiple_choice') {
      const remaining = complexCorrectKeys.filter((k) => k !== removedKey && next.some((o) => o.key === k));
      setComplexCorrectKeys(remaining.length > 0 ? remaining : [next[0].key]);
    }
  };

  const handleAddMatchingPair = () => {
    if (options.length >= 6) return;
    setOptions([...options, { key: String(options.length + 1), text: '', matchText: '' }]);
  };

  const handleRemoveMatchingPair = (removeIdx: number) => {
    if (options.length <= 2) return;
    const next = options
      .filter((_, idx) => idx !== removeIdx)
      .map((opt, idx) => ({ ...opt, key: String(idx + 1) }));
    setOptions(next);
  };

  const toggleComplexKey = (key: string) => {
    setComplexCorrectKeys((prev) => {
      if (prev.includes(key)) {
        return prev.filter((k) => k !== key);
      }
      return [...prev, key].sort();
    });
  };

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploadingImage(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      const res = await apiFetch<{ url: string }>('/api/uploads', {
        method: 'POST',
        token,
        body: { dataUrl },
      });
      setImageUrl(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah gambar.');
    } finally {
      setUploadingImage(false);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!prompt.trim()) {
      setError('Teks soal tidak boleh kosong.');
      return;
    }

    let payloadOptions: QuestionOption[] = [];
    let payloadCorrectAnswer = correctAnswer;

    if (type === 'essay') {
      payloadOptions = [];
      payloadCorrectAnswer = '';
    } else if (type === 'matching') {
      const filledPairs = options
        .filter((o) => o.text.trim() !== '' && (o.matchText || '').trim() !== '')
        .map((o, idx) => ({
          key: String(idx + 1),
          text: o.text.trim(),
          matchText: (o.matchText || '').trim(),
        }));
      if (filledPairs.length < 2) {
        setError('Soal menjodohkan minimal harus memiliki 2 pasangan pernyataan kiri dan jawaban kanan.');
        return;
      }
      payloadOptions = filledPairs;
      payloadCorrectAnswer = JSON.stringify(
        Object.fromEntries(filledPairs.map((p) => [p.key, p.matchText]))
      );
    } else if (type === 'complex_multiple_choice') {
      const filled = options
        .filter((o) => o.text.trim() !== '' || o.imageUrl)
        .map((o, idx) => ({ ...o, key: CHOICE_KEYS[idx] }));
      if (filled.length < 2) {
        setError('Minimal harus ada 2 pilihan jawaban yang terisi.');
        return;
      }
      const validKeys = new Set(filled.map((o) => o.key));
      const chosenCorrect = complexCorrectKeys.filter((k) => validKeys.has(k)).sort();
      if (chosenCorrect.length === 0) {
        setError('Pilih minimal 1 kunci jawaban benar pada Pilihan Ganda Kompleks.');
        return;
      }
      payloadOptions = filled;
      payloadCorrectAnswer = chosenCorrect.join(',');
    } else {
      const filled = options
        .filter((o) => o.text.trim() !== '' || o.imageUrl)
        .map((o, idx) => ({ ...o, key: CHOICE_KEYS[idx] }));
      if (filled.length < 2) {
        setError('Minimal harus ada 2 pilihan jawaban yang terisi.');
        return;
      }
      const fallbackKey = filled[0].key;
      payloadOptions = filled;
      payloadCorrectAnswer = filled.some((o) => o.key === correctAnswer) ? correctAnswer : fallbackKey;
    }

    setSaving(true);
    try {
      const bodyPayload = {
        subject,
        classLevel,
        type,
        prompt,
        imageUrl,
        isRtl,
        options: payloadOptions,
        correctAnswer: payloadCorrectAnswer,
        points,
      };
      if (initialQuestion) {
        await apiFetch(`/api/admin/questions/${initialQuestion.id}`, {
          method: 'PUT',
          token,
          body: bodyPayload,
        });
      } else {
        await apiFetch('/api/admin/questions', {
          method: 'POST',
          token,
          body: bodyPayload,
        });
      }
      onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menyimpan soal.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="max-h-[92vh] w-full max-w-4xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <h3 className="font-display text-lg font-bold text-slate-900">
            {initialQuestion ? 'Edit Soal SD' : 'Tambah Soal Baru SD'}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-5">
          {error && (
            <div className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-800">
              {error}
            </div>
          )}

          {/* Metadata Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Mata Pelajaran</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {SD_SUBJECTS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kelas</label>
              <select
                value={classLevel}
                onChange={(e) => setClassLevel(e.target.value as ClassLevel)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                {CLASS_LEVELS.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tipe Soal</label>
              <select
                value={type}
                onChange={(e) => handleTypeChange(e.target.value as QuestionType)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              >
                <option value="multiple_choice">Pilihan Ganda (A–E)</option>
                <option value="complex_multiple_choice">Pilihan Ganda Kompleks</option>
                <option value="matching">Menjodohkan</option>
                <option value="true_false">Benar / Salah</option>
                <option value="essay">Esai / Uraian</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Bobot Poin</label>
              <input
                type="number"
                min={1}
                max={100}
                value={points}
                onChange={(e) => setPoints(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono-tabular"
              />
            </div>
          </div>

          {/* Prompt Editor + Live KaTeX Preview */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-semibold text-slate-700">
                  Pertanyaan Soal (gunakan <code>$...$</code> untuk rumus matematika)
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={isRtl}
                    onChange={(e) => setIsRtl(e.target.checked)}
                    className="rounded border-slate-300"
                  />
                  Teks Arab (Kanan-ke-Kiri)
                </label>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_MATH_SNIPPETS.map((snip) => (
                  <button
                    key={snip.label}
                    type="button"
                    onClick={() => setPrompt((prev) => `${prev}${prev ? ' ' : ''}${snip.code}`)}
                    className="rounded border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-sky-50 hover:border-sky-300"
                  >
                    + {snip.label}
                  </button>
                ))}
              </div>

              <textarea
                rows={5}
                required
                dir={isRtl ? 'rtl' : 'ltr'}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder={
                  type === 'matching'
                    ? 'Contoh: Jodohkan nama bangun datar di sebelah kiri dengan sifatnya di sebelah kanan!'
                    : type === 'complex_multiple_choice'
                    ? 'Contoh: Pilihlah 2 atau lebih pernyataan yang benar tentang sifat air!'
                    : 'Contoh: Hasil dari $\\frac{1}{2} + \\frac{1}{4}$ adalah ...'
                }
                className="w-full rounded-lg border border-slate-300 p-3 text-sm focus:border-sky-600 focus:outline-none"
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-700">Pratinjau Tampilan Siswa</div>
              <div className="min-h-[146px] rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-sm text-slate-900">
                {prompt.trim() ? (
                  <MathRenderer text={prompt} isRtl={isRtl} />
                ) : (
                  <span className="text-slate-400">Pratinjau teks &amp; rumus akan muncul di sini...</span>
                )}
              </div>
            </div>
          </div>

          {/* Image Upload */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-slate-800">Gambar Pendukung Soal (Opsional)</div>
                <div className="text-[11px] text-slate-500">
                  Otomatis dikompresi agar ringan diakses 100+ siswa secara bersamaan.
                </div>
              </div>
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800">
                  <ImagePlus className="h-4 w-4" />
                  {uploadingImage ? 'Mengompresi...' : 'Pilih / Unggah Gambar'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleImageUpload}
                    className="hidden"
                  />
                </label>
                {imageUrl && (
                  <button
                    type="button"
                    onClick={() => setImageUrl(null)}
                    className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus Gambar
                  </button>
                )}
              </div>
            </div>
            {imageUrl && (
              <div className="mt-3">
                <SafeImage src={imageUrl} alt="Pratinjau gambar soal" className="max-h-48 rounded border border-slate-200 bg-white p-1" />
              </div>
            )}
          </div>

          {/* Options Editor: Multiple Choice (A-E), Complex Multiple Choice, True/False */}
          {(type === 'multiple_choice' || type === 'complex_multiple_choice' || type === 'true_false') && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    {type === 'complex_multiple_choice'
                      ? 'Pilihan Jawaban (A–E) & Centang Semua Jawaban Benar'
                      : 'Pilihan Jawaban & Kunci Jawaban Benar'}
                  </div>
                  {type === 'complex_multiple_choice' && (
                    <div className="text-[11px] text-sky-700">
                      Siswa dapat memilih lebih dari 1 jawaban. Centang kotak di sebelah kiri opsi yang benar.
                    </div>
                  )}
                </div>

                {type !== 'true_false' && options.length < CHOICE_KEYS.length && (
                  <button
                    type="button"
                    onClick={handleAddChoiceOption}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Pilihan {CHOICE_KEYS[options.length]}
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {options.map((opt, idx) => {
                  const isChecked =
                    type === 'complex_multiple_choice'
                      ? complexCorrectKeys.includes(opt.key)
                      : correctAnswer === opt.key;
                  return (
                    <div key={opt.key} className="flex items-center gap-3">
                      <label className="flex items-center gap-1.5 shrink-0 cursor-pointer">
                        {type === 'complex_multiple_choice' ? (
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => toggleComplexKey(opt.key)}
                            className="h-4 w-4 rounded text-emerald-600"
                          />
                        ) : (
                          <input
                            type="radio"
                            name="correctAnswer"
                            checked={isChecked}
                            onChange={() => setCorrectAnswer(opt.key)}
                            className="h-4 w-4 text-emerald-600"
                          />
                        )}
                        <span className="w-6 text-center font-mono-tabular text-xs font-bold text-slate-700">
                          {opt.key}
                        </span>
                      </label>
                      <input
                        type="text"
                        value={opt.text}
                        disabled={type === 'true_false'}
                        onChange={(e) => {
                          const next = [...options];
                          next[idx] = { ...next[idx], text: e.target.value };
                          setOptions(next);
                        }}
                        placeholder={`Isi jawaban ${opt.key} (mendukung rumus $...$)`}
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100"
                      />
                      {type !== 'true_false' && options.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveChoiceOption(idx)}
                          title={`Hapus pilihan ${opt.key}`}
                          className="rounded-lg border border-rose-200 p-2 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Matching Pairs Editor */}
          {type === 'matching' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-800">
                    Pasangan Menjodohkan (Pernyataan Kiri ↔ Jawaban Kanan)
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Masukkan pasangan yang benar pada tiap baris. Saat ujian, pilihan kanan akan diacak otomatis.
                  </div>
                </div>
                {options.length < 6 && (
                  <button
                    type="button"
                    onClick={handleAddMatchingPair}
                    className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Tambah Pasangan
                  </button>
                )}
              </div>

              <div className="space-y-2.5">
                {options.map((opt, idx) => (
                  <div key={opt.key} className="grid grid-cols-1 sm:grid-cols-12 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5">
                    <div className="sm:col-span-1 font-mono-tabular text-xs font-bold text-slate-600 text-center">
                      #{idx + 1}
                    </div>
                    <div className="sm:col-span-5">
                      <input
                        type="text"
                        value={opt.text}
                        onChange={(e) => {
                          const next = [...options];
                          next[idx] = { ...next[idx], text: e.target.value };
                          setOptions(next);
                        }}
                        placeholder={`Pernyataan Kiri ${idx + 1} (mendukung $...$)`}
                        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-1 text-center text-xs font-bold text-sky-700">↔</div>
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        value={opt.matchText || ''}
                        onChange={(e) => {
                          const next = [...options];
                          next[idx] = { ...next[idx], matchText: e.target.value };
                          setOptions(next);
                        }}
                        placeholder={`Pasangan Benar ${idx + 1}`}
                        className="w-full rounded-lg border border-emerald-300 bg-white px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="sm:col-span-1 flex justify-end">
                      {options.length > 2 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveMatchingPair(idx)}
                          title="Hapus pasangan"
                          className="rounded-lg border border-rose-200 bg-white p-2 text-rose-600 hover:bg-rose-50"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving || uploadingImage}
              className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-bold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Soal'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
