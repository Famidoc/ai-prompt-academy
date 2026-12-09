/**
 * Verified QR Code matrix for https://famidoc.github.io/ai-prompt-academy/
 * Generated with Error Correction Level M and round-trip verified via jsQR.
 */
export const QR_SIZE = 33;

export const QR_ROWS = [
  '111111100111111011111001001111111',
  '100000100100111111001010101000001',
  '101110101011010111101000001011101',
  '101110101001001010001110101011101',
  '101110101110100100100000101011101',
  '100000101001100111101010001000001',
  '111111101010101010101010101111111',
  '000000001100000100100111000000000',
  '101111100001011101101011101111100',
  '000101010001001000111101001101111',
  '001000111101100110100100000010110',
  '101001011010101100000110110011110',
  '101110100100100000110101110111011',
  '101010001000001111001111101000111',
  '000011110010010001010000011010110',
  '101011010000011010111110111101100',
  '011101111010110001010001110111001',
  '000011011111010011111001001101101',
  '010000111111100111000010010110110',
  '100011000000101101101000000111111',
  '001110101010010110001111010111011',
  '111101000011101101100001001001101',
  '101011111111011110101010010000110',
  '101001011010110100000100001100100',
  '101000111011111101001011111110011',
  '000000001000110010111100100010101',
  '111111100001000110101101101010110',
  '100000101100001010000111100011101',
  '101110101011101000110100111111000',
  '101110101001110111001111110011001',
  '101110101110111001010010101101100',
  '100000100000100010011110010011100',
  '111111101100011001110011110100010'
];

/**
 * Builds an accessible, crisp SVG QR Code with a 4-module white quiet zone.
 */
export function buildAcademyQrSvg() {
  const margin = 4;
  const total = QR_SIZE + margin * 2;
  const rects = [];

  for (let y = 0; y < QR_SIZE; y++) {
    const row = QR_ROWS[y];
    let x = 0;
    while (x < QR_SIZE) {
      if (row[x] === '1') {
        const start = x;
        while (x < QR_SIZE && row[x] === '1') x++;
        rects.push(`<rect x="${start + margin}" y="${y + margin}" width="${x - start}" height="1" />`);
      } else {
        x++;
      }
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${total} ${total}" class="qr-svg" shape-rendering="crispEdges" role="img" aria-label="雲巔咒語學院網址 QR Code">
    <rect width="${total}" height="${total}" fill="#ffffff" />
    <g fill="#111827">${rects.join('')}</g>
  </svg>`;
}

function drawRoundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + width - radius, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + radius);
  ctx.lineTo(x + width, y + height - radius);
  ctx.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  ctx.lineTo(x + radius, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

/**
 * Renders a printable/shareable PNG card containing the academy QR Code and triggers download.
 */
export function downloadAcademyQrCard(url) {
  const W = 900;
  const H = 1120;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Warm paper background
  ctx.fillStyle = '#f8f5ef';
  ctx.fillRect(0, 0, W, H);

  // Decorative outer frame
  ctx.strokeStyle = '#d8cbb8';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 36, W - 72, H - 72);

  // Top accent bar
  ctx.fillStyle = '#c44d34';
  ctx.fillRect(36, 36, W - 72, 12);

  // Titles
  ctx.textAlign = 'center';
  ctx.fillStyle = '#1e2631';
  ctx.font = 'bold 54px "Noto Serif TC", "Noto Sans TC", serif';
  ctx.fillText('雲巔咒語學院', W / 2, 146);

  ctx.fillStyle = '#c44d34';
  ctx.font = 'bold 26px "Noto Sans TC", sans-serif';
  ctx.fillText('AI Prompt Academy · 先練功，再上工', W / 2, 198);

  // White QR container card
  const boxSize = 580;
  const boxX = (W - boxSize) / 2;
  const boxY = 248;
  ctx.save();
  ctx.shadowColor = 'rgba(30, 38, 49, 0.1)';
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  ctx.fillStyle = '#ffffff';
  drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 28);
  ctx.fill();
  ctx.restore();

  ctx.strokeStyle = '#e2d8c8';
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, boxX, boxY, boxSize, boxSize, 28);
  ctx.stroke();

  // Draw crisp QR modules inside white box
  const margin = 4;
  const totalModules = QR_SIZE + margin * 2;
  const qrArea = 492;
  const moduleSize = Math.floor(qrArea / totalModules);
  const actualQrSpan = moduleSize * totalModules;
  const qrOriginX = Math.round(boxX + (boxSize - actualQrSpan) / 2);
  const qrOriginY = Math.round(boxY + (boxSize - actualQrSpan) / 2);

  ctx.fillStyle = '#111827';
  for (let y = 0; y < QR_SIZE; y++) {
    const row = QR_ROWS[y];
    for (let x = 0; x < QR_SIZE; x++) {
      if (row[x] === '1') {
        ctx.fillRect(
          qrOriginX + (x + margin) * moduleSize,
          qrOriginY + (y + margin) * moduleSize,
          moduleSize,
          moduleSize
        );
      }
    }
  }

  // Bottom text & URL
  ctx.fillStyle = '#1e2631';
  ctx.font = 'bold 28px "Noto Sans TC", sans-serif';
  ctx.fillText('手機掃碼，免費看畫學 Prompt', W / 2, 902);

  ctx.fillStyle = '#5c6675';
  ctx.font = '23px "Noto Sans TC", sans-serif';
  ctx.fillText('看圖猜積木 · 活字典閃卡 · 美學雷達 · 咒語工坊', W / 2, 948);

  // URL pill
  const pillW = 680;
  const pillH = 54;
  const pillX = (W - pillW) / 2;
  const pillY = 984;
  ctx.fillStyle = '#f1ece2';
  drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 14);
  ctx.fill();

  ctx.fillStyle = '#c44d34';
  ctx.font = 'bold 23px "JetBrains Mono", monospace';
  ctx.fillText(url, W / 2, pillY + 35);

  const triggerDownload = (href, revokeLater = false) => {
    const link = document.createElement('a');
    link.download = 'ai-prompt-academy-qrcode.png';
    link.href = href;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (revokeLater) {
      setTimeout(() => URL.revokeObjectURL(href), 1500);
    }
  };

  if (canvas.toBlob) {
    canvas.toBlob((blob) => {
      if (!blob) {
        triggerDownload(canvas.toDataURL('image/png'));
        return;
      }
      triggerDownload(URL.createObjectURL(blob), true);
    }, 'image/png');
  } else {
    triggerDownload(canvas.toDataURL('image/png'));
  }
}
