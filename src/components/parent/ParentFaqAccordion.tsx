import { useState } from 'react';
import { ChevronDown, HelpCircle } from 'lucide-react';
import { PARENT_FAQS } from './parentData.ts';

export function ParentFaqAccordion() {
  const [faqSectionOpen, setFaqSectionOpen] = useState(false);
  const [openFaqIndex, setOpenFaqIndex] = useState<number | null>(null);

  return (
    <section className="card-soft rounded-3xl overflow-hidden">
      <button
        type="button"
        onClick={() => setFaqSectionOpen((v) => !v)}
        aria-expanded={faqSectionOpen}
        className="w-full px-6 sm:px-8 py-5 flex items-center justify-between gap-4 text-left hover:bg-[#F5F9FF] transition-colors cursor-pointer"
      >
        <span className="font-display text-lg sm:text-xl font-bold text-[#0F2140] flex items-center gap-2.5">
          <HelpCircle className="w-5 h-5 text-[#2563EB] shrink-0" />
          <span>Ota-onalar uchun ko‘p beriladigan savollar (FAQ)</span>
        </span>
        <ChevronDown
          className={`w-5 h-5 text-slate-500 transition-transform shrink-0 ${
            faqSectionOpen ? 'rotate-180' : ''
          }`}
        />
      </button>

      {faqSectionOpen && (
        <div className="px-6 sm:px-8 pb-6 divide-y divide-[#E6EEF7] border-t border-[#E6EEF7]">
          {PARENT_FAQS.map((item, idx) => {
            const isOpen = openFaqIndex === idx;
            return (
              <div key={item.q} className="py-3.5">
                <button
                  type="button"
                  onClick={() => setOpenFaqIndex(isOpen ? null : idx)}
                  aria-expanded={isOpen}
                  className="w-full flex items-center justify-between gap-3 text-left text-sm font-bold text-[#10203A] cursor-pointer"
                >
                  <span>{item.q}</span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                      isOpen ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {isOpen && (
                  <p className="mt-2 text-sm text-[#425470] leading-relaxed">
                    {item.a}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
