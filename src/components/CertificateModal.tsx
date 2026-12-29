import { useEffect, useRef, useState } from 'react';
import { Award, Check, Download, Lock, Printer, ShieldCheck, X } from 'lucide-react';
import { PREMIUM_FEATURES, type PremiumFeatureInfo } from '../lib/accessControl.ts';
import { ShareButton } from './ShareButton.tsx';
import { PremiumBadge } from './PremiumBadge.tsx';
import { PLATFORM_CONFIG } from '../lib/platformConfig.ts';

export interface CertificateData {
  studentName: string;
  achievementTitle: string;
  scoreLabel: string;
  percent: number;
  dateLabel?: string;
  certificateId?: string;
}

interface CertificateModalProps {
  open: boolean;
  data: CertificateData | null;
  onClose: () => void;
  isPremium?: boolean;
  onOpenSubscription?: (info?: PremiumFeatureInfo) => void;
}

function makeCertificateId(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  const code = (hash % 0xfffff).toString(16).toUpperCase().padStart(5, '0');
  return `PM-${new Date().getFullYear()}-${code}`;
}

function formatUzbekDate(date: Date): string {
  const months = [
    'yanvar',
    'fevral',
    'mart',
    'aprel',
    'may',
    'iyun',
    'iyul',
    'avgust',
    'sentabr',
    'oktabr',
    'noyabr',
    'dekabr',
  ];
  return `${date.getDate()}-${months[date.getMonth()]}, ${date.getFullYear()}-yil`;
}

function drawStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  points = 5,
  color = '#F59E0B',
) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

function drawCornerFlourish(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  sx: number,
  sy: number,
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(sx, sy);
  ctx.strokeStyle = '#D97706';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(0, 120);
  ctx.lineTo(0, 0);
  ctx.lineTo(120, 0);
  ctx.stroke();

  ctx.strokeStyle = '#1D4ED8';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(22, 86);
  ctx.lineTo(22, 22);
  ctx.lineTo(86, 22);
  ctx.stroke();

  ctx.fillStyle = '#0F2140';
  ctx.beginPath();
  ctx.arc(22, 22, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#FBBF24';
  ctx.beginPath();
  ctx.arc(22, 22, 3.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function fitTextFontSize(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  baseSize: number,
  minSize: number,
  fontBuilder: (size: number) => string,
): number {
  let size = baseSize;
  while (size > minSize) {
    ctx.font = fontBuilder(size);
    if (ctx.measureText(text).width <= maxWidth) return size;
    size -= 2;
  }
  return minSize;
}

function drawCertificateCanvas(
  canvas: HTMLCanvasElement,
  params: {
    studentName: string;
    achievementTitle: string;
    scoreLabel: string;
    percent: number;
    dateLabel: string;
    certId: string;
  },
) {
  const W = 2400;
  const H = 1700;
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Royal ivory & soft sky radial background
  const bg = ctx.createRadialGradient(W / 2, H / 2 - 140, 140, W / 2, H / 2, 1380);
  bg.addColorStop(0, '#FFFFFF');
  bg.addColorStop(0.62, '#FFFDF7');
  bg.addColorStop(1, '#EEF4FF');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle corner blue & gold decorative washes
  const leftWash = ctx.createLinearGradient(0, 0, 620, 620);
  leftWash.addColorStop(0, 'rgba(15, 33, 64, 0.08)');
  leftWash.addColorStop(1, 'rgba(15, 33, 64, 0)');
  ctx.fillStyle = leftWash;
  ctx.fillRect(0, 0, 640, 640);

  const rightWash = ctx.createLinearGradient(W, H, W - 620, H - 620);
  rightWash.addColorStop(0, 'rgba(217, 119, 6, 0.11)');
  rightWash.addColorStop(1, 'rgba(217, 119, 6, 0)');
  ctx.fillStyle = rightWash;
  ctx.fillRect(W - 640, H - 640, 640, 640);

  // Subtle celebratory geometric watermark ring behind content
  ctx.save();
  ctx.strokeStyle = 'rgba(217, 119, 6, 0.05)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(W / 2, H / 2 - 20, 560, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(W / 2, H / 2 - 20, 515, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  // Outer navy border
  ctx.strokeStyle = '#0F2140';
  ctx.lineWidth = 22;
  ctx.strokeRect(54, 54, W - 108, H - 108);

  // Inner metallic gold frame
  const goldGrad = ctx.createLinearGradient(0, 0, W, H);
  goldGrad.addColorStop(0, '#B45309');
  goldGrad.addColorStop(0.28, '#FBBF24');
  goldGrad.addColorStop(0.5, '#D97706');
  goldGrad.addColorStop(0.75, '#FDE047');
  goldGrad.addColorStop(1, '#92400E');
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 9;
  ctx.strokeRect(90, 90, W - 180, H - 180);

  ctx.strokeStyle = 'rgba(37, 99, 235, 0.32)';
  ctx.lineWidth = 3;
  ctx.strokeRect(114, 114, W - 228, H - 228);

  // Corner flourishes
  drawCornerFlourish(ctx, 134, 134, 1, 1);
  drawCornerFlourish(ctx, W - 134, 134, -1, 1);
  drawCornerFlourish(ctx, 134, H - 134, 1, -1);
  drawCornerFlourish(ctx, W - 134, H - 134, -1, -1);

  // Top corner diamond jewels
  const corners = [
    [90, 90],
    [W - 90, 90],
    [90, H - 90],
    [W - 90, H - 90],
  ];
  for (const [cx, cy] of corners) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = '#0F2140';
    ctx.fillRect(-18, -18, 36, 36);
    ctx.fillStyle = '#FBBF24';
    ctx.fillRect(-9, -9, 18, 18);
    ctx.restore();
  }

  // Top ceremonial platform banner: PM-Ustoz (pm-test.uz)
  ctx.save();
  const pillW = 1140;
  const pillH = 82;
  const pillX = (W - pillW) / 2;
  const pillY = 186;
  const navyGrad = ctx.createLinearGradient(pillX, pillY, pillX + pillW, pillY);
  navyGrad.addColorStop(0, '#0F2140');
  navyGrad.addColorStop(0.5, '#1B3A70');
  navyGrad.addColorStop(1, '#0F2140');
  ctx.fillStyle = navyGrad;
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 41);
  ctx.fill();

  ctx.strokeStyle = '#FBBF24';
  ctx.lineWidth = 3.5;
  ctx.stroke();

  drawStar(ctx, pillX + 54, pillY + pillH / 2, 16, 7, 5, '#FDE047');
  drawStar(ctx, pillX + pillW - 54, pillY + pillH / 2, 16, 7, 5, '#FDE047');

  ctx.fillStyle = '#FEF08A';
  ctx.font = '800 30px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(`PM-Ustoz (${PLATFORM_CONFIG.siteDomain}) · PREZIDENT MAKTABIGA TAYYORLOV`, W / 2, pillY + pillH / 2 + 1);
  ctx.restore();

  // Three golden stars crest
  drawStar(ctx, W / 2 - 58, 322, 15, 7, 5, '#D97706');
  drawStar(ctx, W / 2, 314, 22, 10, 5, '#F59E0B');
  drawStar(ctx, W / 2 + 58, 322, 15, 7, 5, '#D97706');

  // Main Certificate Title
  ctx.fillStyle = '#0F2140';
  ctx.font = '800 116px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillText('FAXRIY SERTIFIKAT', W / 2, 448);

  // Decorative gold divider with diamond center
  ctx.strokeStyle = goldGrad;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 360, 486);
  ctx.lineTo(W / 2 - 28, 486);
  ctx.moveTo(W / 2 + 28, 486);
  ctx.lineTo(W / 2 + 360, 486);
  ctx.stroke();
  ctx.save();
  ctx.translate(W / 2, 486);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = '#D97706';
  ctx.fillRect(-10, -10, 20, 20);
  ctx.restore();

  // Intro line
  ctx.fillStyle = '#475569';
  ctx.font = '500 38px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Ushbu sertifikat bilimga chanqoq va tirishqoq o‘quvchi', W / 2, 578);

  // Student Name (auto-sized to fit cleanly)
  const safeName = (params.studentName || 'Iste’dodli o‘quvchi').trim();
  const nameSize = fitTextFontSize(
    ctx,
    safeName,
    W - 460,
    108,
    56,
    (sz) => `800 ${sz}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`,
  );
  ctx.fillStyle = '#1D4ED8';
  ctx.font = `800 ${nameSize}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(safeName, W / 2, 718);

  // Gold-tinted underline under student name
  const nameLineGrad = ctx.createLinearGradient(W / 2 - 520, 0, W / 2 + 520, 0);
  nameLineGrad.addColorStop(0, 'rgba(217, 119, 6, 0)');
  nameLineGrad.addColorStop(0.2, '#60A5FA');
  nameLineGrad.addColorStop(0.5, '#D97706');
  nameLineGrad.addColorStop(0.8, '#60A5FA');
  nameLineGrad.addColorStop(1, 'rgba(217, 119, 6, 0)');
  ctx.strokeStyle = nameLineGrad;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(W / 2 - 540, 754);
  ctx.lineTo(W / 2 + 540, 754);
  ctx.stroke();

  // Achievement Description
  ctx.fillStyle = '#334155';
  ctx.font = '600 38px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('ga quyidagi yutuq va yuqori natijasi uchun tantanavor topshiriladi:', W / 2, 838);

  // Achievement title (auto-sized)
  const safeTitle = (params.achievementTitle || 'Prezident maktabi tayyorgarlik sinovi').trim();
  const titleSize = fitTextFontSize(
    ctx,
    safeTitle,
    W - 420,
    56,
    34,
    (sz) => `800 ${sz}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`,
  );
  ctx.fillStyle = '#0F2140';
  ctx.font = `800 ${titleSize}px "Outfit", "Plus Jakarta Sans", system-ui, sans-serif`;
  ctx.fillText(safeTitle, W / 2, 928);

  // Score Badge Box
  const scoreText = `${params.percent}% · ${params.scoreLabel}`;
  const scoreFontSize = fitTextFontSize(
    ctx,
    scoreText,
    920,
    58,
    38,
    (sz) => `800 ${sz}px "IBM Plex Mono", "Plus Jakarta Sans", monospace`,
  );
  const boxW = Math.min(1040, Math.max(760, scoreText.length * 40 + 180));
  const boxH = 152;
  const boxX = (W - boxW) / 2;
  const boxY = 992;
  const boxGrad = ctx.createLinearGradient(boxX, boxY, boxX + boxW, boxY + boxH);
  boxGrad.addColorStop(0, '#EFF6FF');
  boxGrad.addColorStop(0.5, '#FFFFFF');
  boxGrad.addColorStop(1, '#FFFBEB');
  ctx.fillStyle = boxGrad;
  ctx.beginPath();
  ctx.roundRect(boxX, boxY, boxW, boxH, 30);
  ctx.fill();
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 4.5;
  ctx.stroke();

  ctx.fillStyle = '#B45309';
  ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('TO‘PLAGAN BALI VA NATIJASI', W / 2, boxY + 46);

  ctx.fillStyle = '#0F2140';
  ctx.font = `800 ${scoreFontSize}px "IBM Plex Mono", "Plus Jakarta Sans", monospace`;
  ctx.fillText(scoreText, W / 2, boxY + 112);

  // Ribbon tails behind Official Circular Seal
  const sealX = W / 2;
  const sealY = 1358;
  ctx.save();
  ctx.fillStyle = '#1D4ED8';
  ctx.beginPath();
  ctx.moveTo(sealX - 66, sealY + 74);
  ctx.lineTo(sealX - 108, sealY + 190);
  ctx.lineTo(sealX - 58, sealY + 162);
  ctx.lineTo(sealX - 14, sealY + 194);
  ctx.lineTo(sealX - 8, sealY + 82);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = '#0F2140';
  ctx.beginPath();
  ctx.moveTo(sealX + 66, sealY + 74);
  ctx.lineTo(sealX + 108, sealY + 190);
  ctx.lineTo(sealX + 58, sealY + 162);
  ctx.lineTo(sealX + 14, sealY + 194);
  ctx.lineTo(sealX + 8, sealY + 82);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Official Circular Seal (center bottom)
  ctx.save();
  ctx.beginPath();
  ctx.arc(sealX, sealY, 134, 0, Math.PI * 2);
  ctx.fillStyle = '#0F2140';
  ctx.fill();
  ctx.lineWidth = 8;
  ctx.strokeStyle = '#FBBF24';
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sealX, sealY, 108, 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.8)';
  ctx.setLineDash([8, 6]);
  ctx.stroke();
  ctx.setLineDash([]);

  drawStar(ctx, sealX, sealY - 62, 11, 5, 5, '#FDE047');

  ctx.fillStyle = '#FDE047';
  ctx.font = '800 24px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('PM-USTOZ', sealX, sealY - 18);

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 30px "Outfit", system-ui, sans-serif';
  ctx.fillText('TASDIQLANGAN', sealX, sealY + 22);

  ctx.fillStyle = '#93C5FD';
  ctx.font = '700 22px "IBM Plex Mono", monospace';
  ctx.fillText(PLATFORM_CONFIG.siteDomain, sealX, sealY + 58);
  ctx.restore();

  // Left: Date
  ctx.textAlign = 'left';
  ctx.fillStyle = '#64748B';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Berilgan sana:', 228, 1348);
  ctx.fillStyle = '#0F2140';
  ctx.font = '700 34px "Outfit", system-ui, sans-serif';
  ctx.fillText(params.dateLabel, 228, 1402);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(228, 1430);
  ctx.lineTo(740, 1430);
  ctx.stroke();

  // Right: Certificate ID & platform
  ctx.textAlign = 'right';
  ctx.fillStyle = '#64748B';
  ctx.font = '600 26px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Sertifikat raqami:', W - 228, 1348);
  ctx.fillStyle = '#0F2140';
  ctx.font = '700 34px "IBM Plex Mono", monospace';
  ctx.fillText(params.certId, W - 228, 1402);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(W - 740, 1430);
  ctx.lineTo(W - 228, 1430);
  ctx.stroke();

  // Footer platform branding & motto
  ctx.textAlign = 'center';
  ctx.fillStyle = '#0F2140';
  ctx.font = '700 25px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    `PM-Ustoz (${PLATFORM_CONFIG.siteDomain}) — Prezident maktablariga tayyorgarlik platformasi`,
    W / 2,
    1546,
  );
  ctx.fillStyle = '#64748B';
  ctx.font = '500 22px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(
    'Bilim, izlanish va qat’iyat — yuksak marralar sari ishonchli qadam!',
    W / 2,
    1584,
  );
}

export function CertificateModal({
  open,
  data,
  onClose,
  isPremium = true,
  onOpenSubscription,
}: CertificateModalProps) {
  const [nameInput, setNameInput] = useState(data?.studentName || '');
  const [downloadState, setDownloadState] = useState<'idle' | 'saving' | 'done'>('idle');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (data?.studentName) {
      setNameInput(data.studentName);
    }
    setDownloadState('idle');
  }, [data?.studentName, open]);

  const dateLabel = data?.dateLabel || formatUzbekDate(new Date());
  const certId =
    data?.certificateId ||
    makeCertificateId(`${nameInput}|${data?.achievementTitle || ''}|${data?.percent || 0}`);

  useEffect(() => {
    if (!open || !data || !canvasRef.current) return;
    let cancelled = false;
    const render = () => {
      if (cancelled || !canvasRef.current) return;
      drawCertificateCanvas(canvasRef.current, {
        studentName: nameInput.trim() || 'Iste’dodli o‘quvchi',
        achievementTitle: data.achievementTitle,
        scoreLabel: data.scoreLabel,
        percent: data.percent,
        dateLabel,
        certId,
      });
    };
    render();
    if (typeof document !== 'undefined' && document.fonts?.ready) {
      document.fonts.ready.then(render).catch(() => undefined);
    }
    return () => {
      cancelled = true;
    };
  }, [open, data, nameInput, dateLabel, certId]);

  if (!open || !data) return null;

  const triggerDownload = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = 'PM-Ustoz-Sertifikat.png';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleDownloadPng = () => {
    if (!isPremium) {
      onOpenSubscription?.(PREMIUM_FEATURES.certificate);
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas) return;
    setDownloadState('saving');
    // Re-draw fresh frame immediately before export so latest name is always captured
    drawCertificateCanvas(canvas, {
      studentName: nameInput.trim() || 'Iste’dodli o‘quvchi',
      achievementTitle: data.achievementTitle,
      scoreLabel: data.scoreLabel,
      percent: data.percent,
      dateLabel,
      certId,
    });

    const finish = () => {
      setDownloadState('done');
      window.setTimeout(() => setDownloadState('idle'), 2400);
    };

    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob(
        (blob) => {
          if (blob) {
            const blobUrl = URL.createObjectURL(blob);
            triggerDownload(blobUrl);
            window.setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
          } else {
            triggerDownload(canvas.toDataURL('image/png'));
          }
          finish();
        },
        'image/png',
        1.0,
      );
    } else {
      triggerDownload(canvas.toDataURL('image/png'));
      finish();
    }
  };

  const handlePrintPdf = () => {
    if (!isPremium) {
      onOpenSubscription?.(PREMIUM_FEATURES.certificate);
      return;
    }
    window.print();
  };

  const displayName = nameInput.trim() || 'Farzandimiz';
  const telegramShareText = `🎉 Tabriklang! ${displayName} PM-Ustoz (${PLATFORM_CONFIG.siteDomain}) platformasida «${data.achievementTitle}» bo‘yicha ${data.percent}% (${data.scoreLabel}) natija bilan Faxriy Sertifikat oldi!\n\n📅 Sana: ${dateLabel}\n🏅 Sertifikat raqami: ${certId}`;

  return (
    <div className="print-modal-root fixed inset-0 z-50 bg-[#0F2140]/70 backdrop-blur-xs overflow-y-auto p-3 sm:p-6 flex items-center justify-center">
      <div className="bg-white rounded-3xl max-w-4xl w-full border border-[#D6E4F7] shadow-2xl overflow-hidden animate-pm-pop">
        {/* Top controls */}
        <div className="no-print px-5 sm:px-7 py-4 border-b border-[#E2ECF8] bg-gradient-to-r from-[#EFF6FF] via-white to-[#FFFBEB] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FBBF24] to-[#D97706] text-white flex items-center justify-center shadow-sm">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold text-[#0F2140]">
                Shaxsiy Faxriy Sertifikat
              </h2>
              <p className="text-xs text-[#425470]">
                PM-Ustoz ({PLATFORM_CONFIG.siteDomain}) · Ism-familiyani tekshiring, PNG rasm sifatida yuklab oling yoki Telegram’da ulashing.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Yopish"
            className="w-9 h-9 rounded-xl border border-[#D6E4F7] bg-white hover:bg-slate-100 flex items-center justify-center text-[#425470] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Editable Name Input */}
        <div className="no-print px-5 sm:px-7 py-3.5 border-b border-[#E2ECF8] bg-[#F8FBFF] flex flex-col sm:flex-row sm:items-center gap-3">
          <label
            htmlFor="cert-student-name"
            className="text-xs font-bold text-[#0F2140] whitespace-nowrap"
          >
            O‘quvchining ism-familiyasi:
          </label>
          <input
            id="cert-student-name"
            type="text"
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value.slice(0, 48))}
            placeholder="Masalan: Karimov Azizbek"
            className="flex-1 h-10 px-3.5 rounded-xl border border-[#BFD7F5] bg-white text-sm font-semibold text-[#0F2140] focus:outline-none focus:ring-2 focus:ring-[#2563EB]/30 focus:border-[#2563EB]"
          />
        </div>

        {/* Live Certificate Preview (also printable!) */}
        <div className="p-4 sm:p-6 bg-[#EEF3FB] printable-exam-area">
          <div className="rounded-2xl overflow-hidden shadow-[0_20px_50px_-20px_rgba(15,33,64,0.35)] bg-white border border-[#FDE68A] relative">
            <canvas
              ref={canvasRef}
              className="w-full h-auto block"
              aria-label={`PM-Ustoz (${PLATFORM_CONFIG.siteDomain}) faxriy sertifikati`}
            />
          </div>
          <div className="no-print mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-[#425470]">
            <ShieldCheck className="w-4 h-4 text-[#059669]" />
            <span>
              <strong className="text-[#0F2140]">PM-Ustoz ({PLATFORM_CONFIG.siteDomain})</strong> · Rasmiy raqam:{' '}
              <strong className="font-mono text-[#0F2140]">{certId}</strong> · {dateLabel}
            </span>
          </div>
        </div>

        {/* Download / Print / Share Footer */}
        <div className="no-print px-5 sm:px-7 py-4 border-t border-[#E2ECF8] bg-white flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={downloadState === 'saving'}
              onClick={handleDownloadPng}
              className="btn-gold-soft h-11 px-5 rounded-xl text-sm font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-70"
            >
              {!isPremium ? (
                <Lock className="w-4 h-4 shrink-0" />
              ) : downloadState === 'done' ? (
                <Check className="w-4 h-4 text-[#059669]" />
              ) : (
                <Download className="w-4 h-4" />
              )}
              <span>
                {downloadState === 'saving'
                  ? 'Tayyorlanmoqda...'
                  : downloadState === 'done'
                    ? 'Yuklab olindi (PM-Ustoz-Sertifikat.png)'
                    : 'Rasm sifatida yuklab olish (PNG)'}
              </span>
              {!isPremium && <PremiumBadge tone="blue" />}
            </button>
            <button
              type="button"
              onClick={handlePrintPdf}
              className="btn-secondary-soft h-11 px-4 rounded-xl text-sm font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              {!isPremium ? <Lock className="w-4 h-4 text-[#D97706]" /> : <Printer className="w-4 h-4" />}
              <span>PDF / Chop etish</span>
              {!isPremium && <PremiumBadge tone="gold" />}
            </button>
          </div>
          <ShareButton
            mode="telegram"
            variant="telegram"
            shareUrl={PLATFORM_CONFIG.siteUrl}
            label="Telegram'da ulashish"
            text={telegramShareText}
          />
        </div>
      </div>
    </div>
  );
}
