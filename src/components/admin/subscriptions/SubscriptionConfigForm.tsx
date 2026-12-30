import { Bot } from 'lucide-react';
import type { BotDisplayConfig } from '../types';

interface SubscriptionConfigFormProps {
  cfg: BotDisplayConfig;
  busy: boolean;
  onUpdate: (patch: Partial<BotDisplayConfig>) => void;
  onSave: () => Promise<void>;
}

export function SubscriptionConfigForm({
  cfg,
  busy,
  onUpdate,
  onSave,
}: SubscriptionConfigFormProps) {
  return (
    <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6">
      <div className="flex items-start gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#EEF2FF] text-[#4F46E5] flex items-center justify-center shrink-0">
          <Bot className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-[16px] font-bold text-[#0F1E3A]">
            Telegram obuna bot sozlamalari (maxfiy kalitlarsiz)
          </h3>
          <p className="text-[12.5px] text-[#5B6B82]">
            Karta raqami, bot @username va tizim rejimini shu yerdan boshqaring. Bot tokenlari faqat server Secrets bo‘limida saqlanadi.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-4">
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Asosiy bot (@username)
          <input
            type="text"
            value={cfg.botUsername}
            onChange={(e) => onUpdate({ botUsername: e.target.value })}
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Obuna boti (@username)
          <input
            type="text"
            value={cfg.subBotUsername}
            onChange={(e) => onUpdate({ subBotUsername: e.target.value })}
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Telegram kanal (@username)
          <input
            type="text"
            value={cfg.channelUsername}
            onChange={(e) => onUpdate({ channelUsername: e.target.value })}
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          To‘lov karta raqami (sayt va botda ko‘rinadi)
          <input
            type="text"
            value={cfg.cardNumber}
            onChange={(e) => onUpdate({ cardNumber: e.target.value })}
            placeholder="8600 0000 0000 0000"
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Karta egasi
          <input
            type="text"
            value={cfg.cardHolder}
            onChange={(e) => onUpdate({ cardHolder: e.target.value })}
            placeholder="ISM FAMILIYA"
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Admin Telegram ID lari (vergul bilan)
          <input
            type="text"
            value={cfg.adminTelegramIds}
            onChange={(e) => onUpdate({ adminTelegramIds: e.target.value })}
            placeholder="123456789, 987654321"
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Chegirma promo kodi
          <input
            type="text"
            value={cfg.discountCode}
            onChange={(e) => onUpdate({ discountCode: e.target.value.toUpperCase() })}
            placeholder="Masalan: PMUSTOZ20"
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Chegirma foizi (%, 0 = o‘chirilgan)
          <input
            type="number"
            min={0}
            max={70}
            value={cfg.discountPercent}
            onChange={(e) => {
              const val = Math.floor(Number(e.target.value) || 0);
              onUpdate({ discountPercent: Math.max(0, Math.min(70, val)) });
            }}
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A] tabular-nums"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Avtomatik yopilish sanasi
          <input
            type="date"
            value={cfg.autoCloseDate}
            onChange={(e) => onUpdate({ autoCloseDate: e.target.value })}
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="flex items-center gap-2.5 text-[13px] font-semibold text-[#0F1E3A] md:col-span-3 pt-1 cursor-pointer">
          <input
            type="checkbox"
            checked={cfg.systemClosed}
            onChange={(e) => onUpdate({ systemClosed: e.target.checked })}
            className="h-4 w-4 rounded border-[#CBD5E1]"
          />
          Saytni yopiq rejimga o‘tkazish (obuna majburiy)
        </label>
      </div>

      <button
        type="button"
        disabled={busy}
        onClick={() => void onSave()}
        className="px-4 py-2 rounded-xl bg-[#0F62FE] text-white text-[13px] font-semibold hover:bg-[#0B53D6] cursor-pointer"
      >
        Sozlamalarni saqlash
      </button>
    </div>
  );
}
