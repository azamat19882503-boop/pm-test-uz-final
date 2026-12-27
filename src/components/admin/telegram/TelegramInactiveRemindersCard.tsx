import { useEffect, useMemo, useState } from 'react';
import { Bell, Check, Clock, RefreshCw, Search, Users } from 'lucide-react';
import { ADMIN_PAGE_SIZE, AdminPagination } from '../AdminPagination.tsx';
import { formatLastActiveUz, type InactiveRecipient } from './telegramHelpers.ts';

interface InactiveCheckState {
  totalEligible: number;
  skippedActive: number;
  skippedCooldown: number;
  checkedAt: number;
}

interface TelegramInactiveRemindersCardProps {
  totalLinked: number;
  activeRecent: number;
  inactiveList: InactiveRecipient[];
  inactiveCheck: InactiveCheckState | null;
  lastInactiveReminderAt?: number | null;
  lastInactiveReminderCount?: number;
  busy: string | null;
  onCheck: () => void;
  onSend: () => void;
}

export function TelegramInactiveRemindersCard({
  totalLinked,
  activeRecent,
  inactiveList,
  inactiveCheck,
  lastInactiveReminderAt,
  lastInactiveReminderCount,
  busy,
  onCheck,
  onSend,
}: TelegramInactiveRemindersCardProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);

  const filteredList = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return inactiveList;
    return inactiveList.filter(
      (item) =>
        item.name.toLowerCase().includes(q) ||
        item.chatId.toLowerCase().includes(q),
    );
  }, [inactiveList, searchQuery]);

  useEffect(() => {
    setPage(1);
  }, [searchQuery, inactiveList.length]);

  const safePage = Math.min(page, Math.max(1, Math.ceil(filteredList.length / ADMIN_PAGE_SIZE)));
  const pageItems = useMemo(() => {
    const start = (safePage - 1) * ADMIN_PAGE_SIZE;
    return filteredList.slice(start, start + ADMIN_PAGE_SIZE);
  }, [filteredList, safePage]);

  return (
    <div className="rounded-2xl border border-[#DCE6F5] bg-white p-5 sm:p-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-[#EEF2FF] text-[#4338CA] flex items-center justify-center shrink-0">
            <Clock className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-[16px] font-bold text-[#0F1E3A]">
              48 soatlik mashq eslatmasi (avtomatik tekshiruv)
            </h3>
            <p className="text-[12.5px] text-[#5B6B82]">
              Oxirgi 48 soat ichida test ishlamagan va Telegram ID ulangan o‘quvchilarga do‘stona xabar va saytga kirish tugmasini yuboradi (24 soatlik qayta yubormaslik himoyasi bilan).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 shrink-0">
          <button
            type="button"
            disabled={busy === 'inactive_check' || busy === 'inactive_send'}
            onClick={onCheck}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#D4E0F0] bg-[#F8FBFF] hover:bg-[#EBF3FF] text-[12.5px] font-semibold text-[#0F1E3A] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#0F62FE] ${busy === 'inactive_check' ? 'animate-spin' : ''}`} />
            Ro‘yxatni tekshirish
          </button>
          <button
            type="button"
            disabled={busy === 'inactive_send' || busy === 'inactive_check'}
            onClick={onSend}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4338CA] text-white text-[12.5px] font-semibold hover:bg-[#3730A3] disabled:opacity-60 cursor-pointer"
          >
            <Bell className="h-3.5 w-3.5" />
            {busy === 'inactive_send'
              ? 'Yuborilmoqda...'
              : 'Faol bo‘lmagan o‘quvchilarga eslatma yuborish'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-3.5 flex items-center gap-3">
          <Users className="h-5 w-5 text-[#0F62FE] shrink-0" />
          <div>
            <div className="text-[11.5px] font-semibold text-[#5B6B82]">Telegram ulangan jami</div>
            <div className="text-[22px] font-extrabold text-[#0F1E3A] tabular-nums leading-tight">
              {totalLinked}
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-[#E2EAF5] bg-[#F8FBFF] p-3.5 flex items-center gap-3">
          <Check className="h-5 w-5 text-[#15803D] shrink-0" />
          <div>
            <div className="text-[11.5px] font-semibold text-[#5B6B82]">So‘nggi 48 soatda faol</div>
            <div className="text-[22px] font-extrabold text-[#15803D] tabular-nums leading-tight">
              {activeRecent}
            </div>
          </div>
        </div>
        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3.5 flex items-center gap-3">
          <Clock className="h-5 w-5 text-[#B45309] shrink-0" />
          <div>
            <div className="text-[11.5px] font-semibold text-[#92400E]">48+ soat faol bo‘lmagan</div>
            <div className="text-[22px] font-extrabold text-[#B45309] tabular-nums leading-tight">
              {inactiveCheck ? inactiveCheck.totalEligible : inactiveList.length}
            </div>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[#E2EAF5] bg-[#FAFCFF] p-3.5 mb-3">
        <div className="text-[11.5px] font-bold text-[#475569] mb-1">
          Yuboriladigan xabar matni (tugma bilan):
        </div>
        <p className="text-[13px] text-[#0F1E3A] leading-relaxed">
          «Salom, [Ism]! Bugungi 5 ta qiziqarli mantiq va matematika masalasi seni kutmoqda. Bilimingni mustahkamlash uchun hoziroq boshla!»
        </p>
      </div>

      {inactiveList.length > 0 && (
        <div className="space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="text-[12px] font-bold text-[#475569]">
              Navbatdagi o‘quvchilar ({filteredList.length})
            </span>
            <label className="relative block w-full sm:w-60">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Ism yoki Telegram ID..."
                className="w-full h-8 pl-8 pr-3 rounded-xl border border-[#D4E0F0] bg-[#F8FAFD] text-[12px] text-[#0F1E3A]"
              />
            </label>
          </div>

          {pageItems.length === 0 ? (
            <div className="py-4 text-center text-[12.5px] text-[#64748B] rounded-xl border border-dashed border-[#D4E0F0]">
              Qidiruv bo‘yicha o‘quvchi topilmadi.
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-[12px]">
              {pageItems.map((item) => (
                <span
                  key={item.chatId}
                  className="px-2.5 py-1 rounded-lg border border-[#E2EAF5] bg-white text-[#1A2B4B] font-medium"
                >
                  {item.name}{' '}
                  <span className="text-[#94A3B8] text-[11px]">({item.source === 'bot' ? 'Bot' : 'Sayt'})</span> ·{' '}
                  <span className="text-[#64748B]">{formatLastActiveUz(item.lastActiveMs)}</span>
                </span>
              ))}
            </div>
          )}

          <AdminPagination
            page={safePage}
            totalItems={filteredList.length}
            onPageChange={setPage}
            itemLabel="nafar o‘quvchi"
          />
        </div>
      )}

      {(lastInactiveReminderAt || inactiveCheck) && (
        <div className="mt-3 text-[12px] text-[#5B6B82] flex flex-wrap gap-x-4 gap-y-1">
          {lastInactiveReminderAt && (
            <span>
              Oxirgi yuborilgan: {new Date(lastInactiveReminderAt).toLocaleString('uz-UZ')} ({lastInactiveReminderCount || 0} ta)
            </span>
          )}
          {inactiveCheck && (
            <span>
              Tekshirildi: {new Date(inactiveCheck.checkedAt).toLocaleTimeString('uz-UZ')} (24 soat ichida yuborilgan: {inactiveCheck.skippedCooldown})
            </span>
          )}
        </div>
      )}
    </div>
  );
}
