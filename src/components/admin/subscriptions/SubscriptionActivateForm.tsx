import { useState } from 'react';
import { Plus, UserPlus } from 'lucide-react';
import type { SubPlan } from '../types';
import { PLAN_LABELS } from './subscriptionHelpers.ts';

interface SubscriptionActivateFormProps {
  busy: boolean;
  onActivate: (payload: {
    telegramId: string;
    fullName: string;
    username: string;
    plan: SubPlan;
  }) => Promise<void>;
}

export function SubscriptionActivateForm({ busy, onActivate }: SubscriptionActivateFormProps) {
  const [tgId, setTgId] = useState('');
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [plan, setPlan] = useState<SubPlan>('30d');

  const handleSubmit = async () => {
    await onActivate({ telegramId: tgId, fullName, username, plan });
    setTgId('');
    setFullName('');
    setUsername('');
  };

  return (
    <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6">
      <div className="flex items-start gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-[#0F62FE] text-white flex items-center justify-center shrink-0">
          <UserPlus className="h-5 w-5" />
        </div>
        <div>
          <h3 className="text-[16px] font-bold text-[#0F1E3A]">
            Telegram ID bo‘yicha obuna faollashtirish
          </h3>
          <p className="text-[12.5px] text-[#5B6B82]">
            Foydalanuvchilar obunani faqat Telegram bot orqali olishadi. Faollashtirilganda maxsus <code className="font-mono text-[11.5px]">PM-XXXXXX</code> kirish kodi yaratiladi.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-5 gap-3 items-end">
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Telegram ID *
          <input
            type="text"
            value={tgId}
            onChange={(e) => setTgId(e.target.value.replace(/[^\d]/g, ''))}
            placeholder="Masalan: 123456789"
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Ism-familiya
          <input
            type="text"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Azizbek Karimov"
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          @username (ixtiyoriy)
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder="aziz_k"
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A]"
          />
        </label>
        <label className="text-[11.5px] font-semibold text-[#5B6B82]">
          Obuna tarifi
          <select
            value={plan}
            onChange={(e) => setPlan(e.target.value as SubPlan)}
            className="mt-1 w-full px-3 py-2 rounded-xl border border-[#D4E0F0] text-[13px] text-[#0F1E3A] bg-white"
          >
            {(Object.keys(PLAN_LABELS) as SubPlan[]).map((k) => (
              <option key={k} value={k}>
                {PLAN_LABELS[k]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          disabled={busy || tgId.length < 5}
          onClick={() => void handleSubmit()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#0F62FE] text-white text-[13px] font-semibold hover:bg-[#0B53D6] disabled:opacity-50 cursor-pointer h-[38px]"
        >
          <Plus className="h-4 w-4" />
          Faollashtirish
        </button>
      </div>
    </div>
  );
}
