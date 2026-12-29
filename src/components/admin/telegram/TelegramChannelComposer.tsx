import { useMemo, useRef, useState } from 'react';
import { Bell, Check, Copy, Download, Image as ImageIcon, Search, Send, Shuffle } from 'lucide-react';
import type { Question, Subject } from '../../../types';
import type { BotDisplayConfig } from '../types';
import { drawWrappedText, LETTERS, SUBJECT_LABELS } from './telegramHelpers.ts';
import { PLATFORM_CONFIG } from '../../../lib/platformConfig.ts';

interface TelegramChannelComposerProps {
  questions: Question[];
  botConfig: BotDisplayConfig;
  busy: string | null;
  initialQuestionId?: string | null;
  onPostJson: (key: string, url: string, body: Record<string, unknown>, okMsg: string) => Promise<void>;
  onSendLegacyReminder: () => void;
}

export function TelegramChannelComposer({
  questions,
  botConfig,
  busy,
  initialQuestionId,
  onPostJson,
  onSendLegacyReminder,
}: TelegramChannelComposerProps) {
  const [channelTarget, setChannelTarget] = useState(
    botConfig.channelUsername || botConfig.channelId || PLATFORM_CONFIG.channelUsername,
  );
  const [sendMode, setSendMode] = useState<'quiz' | 'post'>('quiz');
  const [subjectFilter, setSubjectFilter] = useState<'all' | Subject>('all');
  const [questionQuery, setQuestionQuery] = useState('');
  const [selectedQId, setSelectedQId] = useState<string>(initialQuestionId || questions[0]?.id || '');
  const [postText, setPostText] = useState(
    'Hurmatli ota-onalar va o‘quvchilar! Bugungi Prezident maktabi mashq savollari platformada yangilandi.\n\nObuna faqat Telegram bot orqali: ' +
      (botConfig.subBotUsername || PLATFORM_CONFIG.subBotUsername),
  );
  const [copiedKey, setCopiedKey] = useState('');
  const [cardPreviewUrl, setCardPreviewUrl] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const filteredQuestions = useMemo(() => {
    const q = questionQuery.trim().toLowerCase();
    return questions.filter((item) => {
      if (subjectFilter !== 'all' && item.subject !== subjectFilter) return false;
      if (!q) return true;
      return (
        item.prompt.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [questionQuery, questions, subjectFilter]);

  const selectedQuestion = useMemo(() => {
    return (
      filteredQuestions.find((q) => q.id === selectedQId) ||
      questions.find((q) => q.id === selectedQId) ||
      filteredQuestions[0] ||
      null
    );
  }, [filteredQuestions, questions, selectedQId]);

  const copyText = (key: string, value: string) => {
    navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(''), 1800);
  };

  const generateSolutionCardPng = (): string => {
    if (!selectedQuestion) return '';
    const canvas = canvasRef.current || document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return '';

    const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, '#0F1E3A');
    grad.addColorStop(1, '#1246A6');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1080);

    ctx.fillStyle = 'rgba(255,255,255,0.06)';
    ctx.beginPath();
    ctx.arc(980, 110, 220, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(80, 1020, 180, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.beginPath();
    ctx.roundRect(64, 96, 952, 888, 36);
    ctx.fill();

    ctx.fillStyle = '#0F62FE';
    ctx.font = '700 28px system-ui, sans-serif';
    ctx.fillText('PM-USTOZ  ·  IZOHLI YECHIM', 112, 168);

    ctx.fillStyle = '#E6F0FF';
    ctx.beginPath();
    ctx.roundRect(720, 134, 248, 48, 24);
    ctx.fill();
    ctx.fillStyle = '#0F62FE';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText(SUBJECT_LABELS[selectedQuestion.subject] || 'Matematika', 754, 166);

    ctx.fillStyle = '#0F1E3A';
    ctx.font = '700 34px system-ui, sans-serif';
    let y = drawWrappedText(ctx, selectedQuestion.prompt, 112, 250, 856, 48, 5);
    y += 28;

    selectedQuestion.options.slice(0, 4).forEach((opt, i) => {
      const isCorrect = i === selectedQuestion.correctIndex;
      ctx.fillStyle = isCorrect ? '#E6F7EE' : '#F4F8FD';
      ctx.strokeStyle = isCorrect ? '#16A34A' : '#DCE6F5';
      ctx.lineWidth = isCorrect ? 3 : 2;
      ctx.beginPath();
      ctx.roundRect(112, y, 856, 68, 18);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = isCorrect ? '#15803D' : '#1E293B';
      ctx.font = `${isCorrect ? '700' : '600'} 26px system-ui, sans-serif`;
      const label = `${LETTERS[i]}) ${opt}${isCorrect ? '  ✓' : ''}`;
      ctx.fillText(label.slice(0, 52), 140, y + 43);
      y += 84;
    });

    y += 18;
    ctx.fillStyle = '#FFFBEB';
    ctx.strokeStyle = '#FDE68A';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(112, y, 856, Math.max(150, 920 - y), 22);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#B45309';
    ctx.font = '700 22px system-ui, sans-serif';
    ctx.fillText('YECHIM IZOHI:', 142, y + 42);
    ctx.fillStyle = '#334155';
    ctx.font = '500 24px system-ui, sans-serif';
    drawWrappedText(
      ctx,
      selectedQuestion.explanation || 'Javobni ketma-ket hisob-kitob va mantiqiy tahlil orqali topamiz.',
      142,
      y + 82,
      796,
      36,
      5,
    );

    ctx.fillStyle = '#64748B';
    ctx.font = '600 21px system-ui, sans-serif';
    ctx.fillText(`Kanal: ${botConfig.channelUsername || PLATFORM_CONFIG.channelUsername}`, 112, 956);
    ctx.fillText(`Obuna bot: ${botConfig.subBotUsername || PLATFORM_CONFIG.subBotUsername}`, 560, 956);

    const dataUrl = canvas.toDataURL('image/png');
    setCardPreviewUrl(dataUrl);
    return dataUrl;
  };

  const downloadCardPng = () => {
    const url = cardPreviewUrl || generateSolutionCardPng();
    if (!url) return;
    const link = document.createElement('a');
    link.href = url;
    link.download = `pm-ustoz-yechim-${selectedQuestion?.id || 'card'}.png`;
    link.click();
  };

  const handleSendQuiz = () => {
    if (!selectedQuestion) return;
    void onPostJson(
      'quiz',
      '/api/admin/telegram/send-quiz',
      {
        chatId: channelTarget,
        questionId: selectedQuestion.id,
        question: selectedQuestion.prompt,
        options: selectedQuestion.options,
        correctIndex: selectedQuestion.correctIndex,
        explanation: selectedQuestion.explanation,
      },
      `«Kun savoli» Quiz ${channelTarget} kanaliga yuborildi!`,
    );
  };

  const handleSendPost = () => {
    void onPostJson(
      'post',
      '/api/admin/telegram/send-post',
      { chatId: channelTarget, text: postText },
      `E’lon ${channelTarget} kanaliga yuborildi!`,
    );
  };

  const handleSendCardPhoto = () => {
    const dataUrl = cardPreviewUrl || generateSolutionCardPng();
    if (!dataUrl || !selectedQuestion) return;
    const caption = `Izohli yechim — ${SUBJECT_LABELS[selectedQuestion.subject]}\n\nTo‘g‘ri javob: ${LETTERS[selectedQuestion.correctIndex]}) ${selectedQuestion.options[selectedQuestion.correctIndex]}\n\nObuna: ${botConfig.subBotUsername}`;
    void onPostJson(
      'card',
      '/api/admin/telegram/send-post',
      { chatId: channelTarget, text: caption, imageDataUrl: dataUrl },
      `Izohli yechim kartasi ${channelTarget} kanaliga yuborildi!`,
    );
  };

  const handlePickRandom = () => {
    if (filteredQuestions.length === 0) return;
    const rnd = filteredQuestions[Math.floor(Math.random() * filteredQuestions.length)];
    setSelectedQId(rnd.id);
    setCardPreviewUrl('');
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
      <canvas ref={canvasRef} className="hidden" />

      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6 flex flex-col">
        <div className="flex items-center justify-between gap-2 mb-4">
          <h3 className="text-[16px] font-bold text-[#0F1E3A]">
            Telegram kanalga «Kun savoli» va e’lonlar
          </h3>
          <div className="inline-flex rounded-xl border border-[#D4E0F0] bg-[#F4F8FD] p-1">
            <button
              type="button"
              onClick={() => setSendMode('quiz')}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold cursor-pointer ${
                sendMode === 'quiz' ? 'bg-[#0F62FE] text-white' : 'text-[#3B4C66]'
              }`}
            >
              Kun savoli (Quiz)
            </button>
            <button
              type="button"
              onClick={() => setSendMode('post')}
              className={`px-2.5 py-1 rounded-lg text-[12px] font-semibold cursor-pointer ${
                sendMode === 'post' ? 'bg-[#0F62FE] text-white' : 'text-[#3B4C66]'
              }`}
            >
              E’lon yuborish
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
          <label className="text-[11.5px] font-semibold text-[#5B6B82]">
            Kanal @username yoki Chat ID
            <input
              type="text"
              value={channelTarget}
              onChange={(e) => setChannelTarget(e.target.value)}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
            />
          </label>
          <label className="text-[11.5px] font-semibold text-[#5B6B82]">
            Fan filtri
            <select
              value={subjectFilter}
              onChange={(e) => setSubjectFilter(e.target.value as 'all' | Subject)}
              className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A] bg-white"
            >
              <option value="all">Barcha fanlar ({questions.length})</option>
              <option value="matematika">Matematika</option>
              <option value="mantiq">Mantiq</option>
              <option value="ingliz_tili">Ingliz tili</option>
            </select>
          </label>
        </div>

        {sendMode === 'quiz' ? (
          <>
            <label className="relative block mb-2">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={questionQuery}
                onChange={(e) => setQuestionQuery(e.target.value)}
                placeholder={`Savol qidirish (${filteredQuestions.length} ta)...`}
                className="w-full h-9 pl-8 pr-3 rounded-xl border border-[#D4E0F0] bg-[#F8FAFD] text-[12.5px] text-[#0F1E3A]"
              />
            </label>

            <div className="flex gap-2 mb-3">
              <select
                value={selectedQuestion?.id || ''}
                onChange={(e) => {
                  setSelectedQId(e.target.value);
                  setCardPreviewUrl('');
                }}
                className="flex-1 min-w-0 px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A] bg-white"
              >
                {filteredQuestions.slice(0, 120).map((q) => (
                  <option key={q.id} value={q.id}>
                    [{SUBJECT_LABELS[q.subject]}] {q.prompt.slice(0, 75)}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handlePickRandom}
                title="Tasodifiy savol"
                className="px-3 rounded-xl border border-[#D4E0F0] bg-[#F8FBFF] hover:bg-[#EBF3FF] text-[#0F62FE] cursor-pointer"
              >
                <Shuffle className="h-4 w-4" />
              </button>
            </div>

            {selectedQuestion && (
              <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-3.5 text-[13px] mb-4">
                <div className="font-bold text-[#0F1E3A] mb-2">{selectedQuestion.prompt}</div>
                <div className="space-y-1">
                  {selectedQuestion.options.slice(0, 4).map((opt, idx) => (
                    <div
                      key={idx}
                      className={`text-[12.5px] px-2.5 py-1 rounded-lg ${
                        idx === selectedQuestion.correctIndex
                          ? 'bg-[#E6F7EE] text-[#15803D] font-bold'
                          : 'text-[#475569]'
                      }`}
                    >
                      {LETTERS[idx]}) {opt}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-auto flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy === 'quiz' || !selectedQuestion}
                onClick={handleSendQuiz}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F62FE] text-white text-[13px] font-semibold hover:bg-[#0B53D6] disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                Kanalga Quiz yuborish
              </button>
              {selectedQuestion && (
                <button
                  type="button"
                  onClick={() =>
                    copyText(
                      'quiz',
                      `${selectedQuestion.prompt}\n${selectedQuestion.options
                        .map((o, i) => `${LETTERS[i]}) ${o}`)
                        .join('\n')}\n\nTo‘g‘ri javob: ${LETTERS[selectedQuestion.correctIndex]}\nIzoh: ${selectedQuestion.explanation}`,
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-white text-[12.5px] font-semibold text-[#1A2B4B] cursor-pointer"
                >
                  {copiedKey === 'quiz' ? <Check className="h-3.5 w-3.5 text-[#16A34A]" /> : <Copy className="h-3.5 w-3.5" />}
                  Matnni nusxalash
                </button>
              )}
              <button
                type="button"
                onClick={onSendLegacyReminder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-[#FEFCE8] text-[12.5px] font-semibold text-[#854D0E] cursor-pointer"
              >
                <Bell className="h-3.5 w-3.5" />
                20:00 eslatmasi
              </button>
            </div>
          </>
        ) : (
          <>
            <textarea
              rows={6}
              value={postText}
              onChange={(e) => setPostText(e.target.value)}
              className="w-full rounded-xl border border-[#D4E0F0] p-3 text-[13px] text-[#0F1E3A] mb-3"
            />
            <button
              type="button"
              disabled={busy === 'post'}
              onClick={handleSendPost}
              className="mt-auto self-start inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F62FE] text-white text-[13px] font-semibold hover:bg-[#0B53D6] cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              E’lonni kanalga yuborish
            </button>
          </>
        )}
      </div>

      <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6 flex flex-col">
        <div className="flex items-start gap-3 mb-4">
          <div className="h-10 w-10 rounded-xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center shrink-0">
            <ImageIcon className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-[16px] font-bold text-[#0F1E3A]">
              «Izohli yechim» — Telegram posti va kartasi
            </h3>
            <p className="text-[12.5px] text-[#5B6B82]">
              Tanlangan savoldan toza 1080×1080 PNG karta tayyorlab yuklab oling yoki kanalga yuboring.
            </p>
          </div>
        </div>

        <div className="flex-1 rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-3 flex items-center justify-center min-h-[210px] mb-4 overflow-hidden">
          {cardPreviewUrl ? (
            <img src={cardPreviewUrl} alt="Izohli yechim kartasi" className="max-h-60 rounded-lg shadow-sm" />
          ) : (
            <div className="text-center text-[13px] text-[#6C7E98]">
              Karta ko‘rinishini yaratish uchun «Karta tayyorlash» tugmasini bosing.
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!selectedQuestion}
            onClick={generateSolutionCardPng}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-[#F8FBFF] hover:bg-[#EBF3FF] text-[12.5px] font-semibold text-[#0F1E3A] cursor-pointer"
          >
            <ImageIcon className="h-3.5 w-3.5 text-[#0F62FE]" />
            Karta tayyorlash
          </button>
          <button
            type="button"
            disabled={!selectedQuestion}
            onClick={downloadCardPng}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-white text-[12.5px] font-semibold text-[#1A2B4B] cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            PNG yuklab olish
          </button>
          <button
            type="button"
            disabled={!selectedQuestion || busy === 'card'}
            onClick={handleSendCardPhoto}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0F62FE] text-white text-[12.5px] font-semibold hover:bg-[#0B53D6] cursor-pointer"
          >
            <Send className="h-3.5 w-3.5" />
            Guruhga / kanalga yuborish
          </button>
        </div>
      </div>
    </div>
  );
}
