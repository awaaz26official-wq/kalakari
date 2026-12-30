'use client';

import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface TicketCardProps {
  code: string;
  ticketNo?: number;
  eventId?: string;
  guestName?: string;
  status?: string;
  // Optional custom ticket artwork (base64 data URL) uploaded by an admin.
  // The QR position on it is set by CUSTOM_QR below.
  designUrl?: string;
}

// Exact layout ratios on the bundled /ticket-bg.jpg (16:9 image with a light gray
// border around the ticket). Only used when no custom design is supplied.
const QR_BOX = {
  centerX: 0.85,  // left / right
  topY: 0.42,     // upar / neeche
  widthPct: 0.12, // size
};

// QR position on an uploaded (custom) design.
const CUSTOM_QR = {
  centerX: 0.85,  // kam = left, zyada = right
  topY: 0.16,     // kam = upar, zyada = neeche
  widthPct: 0.12, // size
};

export default function TicketCard({ code, ticketNo, eventId, guestName, status, designUrl }: TicketCardProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [downloading, setDownloading] = useState(false);

  const payload = JSON.stringify(eventId ? { code, event_id: eventId } : { code });
  const qrLabel = (guestName && guestName.trim()) || code;
  const isCustom = Boolean(designUrl);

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

      const [bg, qr] = await Promise.all([
        loadImage(designUrl || '/ticket-bg.jpg'),
        loadImage(qrDataUrl),
      ]);

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Custom artwork keeps the whole image; the built-in one is cropped a little.
      const layout = isCustom ? CUSTOM_QR : QR_BOX;
      const cropTop = isCustom ? 0 : Math.round(bg.naturalHeight * 0.14);
      const cropHeight = isCustom ? bg.naturalHeight : Math.round(bg.naturalHeight * 0.72);
      canvas.width = bg.naturalWidth;
      canvas.height = cropHeight;
      ctx.drawImage(bg, 0, cropTop, bg.naturalWidth, cropHeight, 0, 0, canvas.width, canvas.height);

      const boxSize = Math.round(bg.naturalWidth * layout.widthPct);
      const boxX = Math.round(bg.naturalWidth * layout.centerX - boxSize / 2);
      const boxY = Math.round(bg.naturalHeight * layout.topY - cropTop);
      const pad = Math.max(8, Math.round(boxSize * 0.05));
      const labelH = Math.round(boxSize * 0.16);
      const radius = Math.round(boxSize * 0.07);

      ctx.save();
      ctx.shadowColor = 'rgba(0,0,0,0.35)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = 'rgba(255,255,255,0.97)';
      ctx.beginPath();
      ctx.roundRect(boxX, boxY, boxSize, boxSize + labelH, radius);
      ctx.fill();
      ctx.restore();

      ctx.drawImage(qr, boxX + pad, boxY + pad, boxSize - pad * 2, boxSize - pad * 2);

      ctx.fillStyle = '#1f140d';
      ctx.font = `800 ${Math.max(12, Math.round(boxSize * 0.085))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(qrLabel, boxX + boxSize / 2, boxY + boxSize + labelH * 0.42 - pad * 0.4);

      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = `kalakari-ticket-${code}.png`;
      a.click();
    } finally {
      setDownloading(false);
    }
  };

  const slotStyle = (layout: typeof QR_BOX) => ({
    left: `${layout.centerX * 100}%`,
    top: `${layout.topY * 100}%`,
    width: `${layout.widthPct * 100}%`,
  });

  return (
    <div className="ticket-showcase">
      <div className="ticket-frame">
        {isCustom ? (
          <div style={{ position: 'relative' }}>
            <img src={designUrl} alt="Ticket design" className="ticket-bg-img" />
            {qrDataUrl && (
              <div className="ticket-qr-slot" style={slotStyle(CUSTOM_QR)}>
                <img src={qrDataUrl} alt={`QR code for ${code}`} />
                <span className="ticket-qr-code-text">{qrLabel}</span>
              </div>
            )}
          </div>
        ) : (
          <div className="ticket-crop">
            <img
              src="/ticket-bg.jpg"
              alt="Kalakari Hike X Scavenger Hunt ticket"
              className="ticket-bg-img"
            />
            {qrDataUrl && (
              <div className="ticket-qr-slot" style={slotStyle(QR_BOX)}>
                <img src={qrDataUrl} alt={`QR code for ${code}`} />
                <span className="ticket-qr-code-text">{qrLabel}</span>
              </div>
            )}
          </div>
        )}
      </div>

      <div className="ticket-meta-bar">
        <div className="ticket-meta-info">
          <span className="item-title">
            {ticketNo ? `Ticket #${ticketNo} · ` : ''}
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
