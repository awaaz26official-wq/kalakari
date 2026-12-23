'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface TicketCardProps {
  code: string;
  eventId?: string;
  guestName?: string;
  status?: string;
}

// Exact layout ratios on /ticket-bg.jpg (16:9 image with light gray border around the ticket)
const QR_BOX = {
  centerX: 0.822, // Centered between dashed perforation (~0.718) and right notch (~0.925)
  topY: 0.228, // Just below top ticket edge (~0.172)
  widthPct: 0.16, // Square QR fits cleanly above right-stub hiker (~0.625)
};

export default function TicketCard({ code, eventId, guestName, status }: TicketCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [downloading, setDownloading] = useState(false);

  const payload = JSON.stringify(eventId ? { code, event_id: eventId } : { code });
  const qrLabel = (guestName && guestName.trim()) || code;

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(payload, {
      width: 420,
      margin: 1,
      color: { dark: '#1a120c', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [payload]);

  const handleDownload = async () => {
    if (!qrDataUrl || downloading) return;
    setDownloading(true);
    try {
      const loadImage = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });

      const [bg, qr] = await Promise.all([loadImage('/ticket-bg.jpg'), loadImage(qrDataUrl)]);

      // Crop excess light-gray top/bottom margins slightly for a crisp downloadable ticket
      const cropTop = Math.round(bg.naturalHeight * 0.14);
      const cropHeight = Math.round(bg.naturalHeight * 0.72);
      const canvas = document.createElement('canvas');
      canvas.width = bg.naturalWidth;
      canvas.height = cropHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.drawImage(bg, 0, cropTop, bg.naturalWidth, cropHeight, 0, 0, canvas.width, canvas.height);

      const boxSize = Math.round(bg.naturalWidth * QR_BOX.widthPct);
      const boxX = Math.round(bg.naturalWidth * QR_BOX.centerX - boxSize / 2);
      const boxY = Math.round(bg.naturalHeight * QR_BOX.topY - cropTop);
      const pad = Math.max(8, Math.round(boxSize * 0.05));
      const labelH = Math.round(boxSize * 0.16);
      const radius = Math.round(boxSize * 0.07);

      const cardW = boxSize;
      const cardH = boxSize + labelH;

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = 'rgba(255,255,255,0.97)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, cardW, cardH, radius);
      ctx.fill();
      ctx.restore();

      ctx.drawImage(qr, boxX + pad, boxY + pad, boxSize - pad * 2, boxSize - pad * 2);

      ctx.fillStyle = '#1f140d';
      ctx.font = `800 ${Math.max(12, Math.round(boxSize * 0.085))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(qrLabel, boxX + cardW / 2, boxY + boxSize + labelH * 0.42 - pad * 0.4);

      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `kalakari-ticket-${code}.png`;
      a.click();
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="ticket-showcase">
      <div className="ticket-frame">
        <div className="ticket-crop">
          <img
            src="/ticket-bg.jpg"
            alt="Kalakari Hike X Scavenger Hunt ticket"
            className="ticket-bg-img"
          />
          {qrDataUrl && (
            <div
              className="ticket-qr-slot"
              style={{
                left: `${QR_BOX.centerX * 100}%`,
                top: `${QR_BOX.topY * 100}%`,
                width: `${QR_BOX.widthPct * 100}%`,
              }}
            >
              <img src={qrDataUrl} alt={`QR code for ${code}`} />
              <span className="ticket-qr-code-text">{qrLabel}</span>
            </div>
          )}
        </div>
      </div>

      <div className="ticket-meta-bar">
        <div className="ticket-meta-info">
          <span className="item-title">
            {guestName || 'Preview Ticket'}{' '}
            {status && <span className={`badge ${status}`}>{status}</span>}
          </span>
          <span className="item-meta">Code: {code}</span>
        </div>
        <div className="ticket-meta-actions">
          <button
            type="button"
            className="btn-outline"
            onClick={handleDownload}
            disabled={!qrDataUrl || downloading}
          >
            {downloading ? 'Preparing...' : 'Download PNG'}
          </button>
        </div>
      </div>
    </div>
  );
}
