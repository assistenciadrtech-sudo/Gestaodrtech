import QRCode from 'qrcode';

/**
 * Gerador oficial de BR Code PIX (padrão EMV QRCPS-MPM / Banco Central do Brasil)
 * Funciona 100% offline para geração do payload Copia e Cola + QR Code.
 */

export interface PixPayloadInput {
  pixKey: string;
  merchantName: string;
  merchantCity: string;
  amount?: number;
  txid?: string;
  description?: string;
}

function normalizeAscii(text: string, maxLen: number): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\w\s.\-/@]/g, '')
    .trim()
    .slice(0, maxLen);
}

function formatTlv(id: string, value: string): string {
  const len = String(value.length).padStart(2, '0');
  return `${id}${len}${value}`;
}

export function computeCrc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let bit = 0; bit < 8; bit++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

export function sanitizeTxid(raw?: string): string {
  const clean = (raw || 'GESTAOTECH')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .slice(0, 25);
  return clean || '***';
}

export function buildPixBrCode(input: PixPayloadInput): string {
  const pixKey = input.pixKey.trim();
  const merchantName = normalizeAscii(input.merchantName || 'GESTAOTECH', 25) || 'GESTAOTECH';
  const merchantCity = normalizeAscii(input.merchantCity || 'SAO PAULO', 15).toUpperCase() || 'SAO PAULO';
  const txid = sanitizeTxid(input.txid);

  // 26: Merchant Account Information (GUI br.gov.bcb.pix + Chave + Info Adicional opcional)
  let mai = formatTlv('00', 'br.gov.bcb.pix') + formatTlv('01', pixKey);
  if (input.description) {
    const desc = normalizeAscii(input.description, 40);
    if (desc && mai.length + desc.length + 4 <= 99) {
      mai += formatTlv('02', desc);
    }
  }

  const parts: string[] = [
    formatTlv('00', '01'), // Payload Format Indicator
    formatTlv('26', mai), // Merchant Account Information
    formatTlv('52', '0000'), // Merchant Category Code
    formatTlv('53', '986'), // Transaction Currency (BRL)
  ];

  if (input.amount && input.amount > 0) {
    parts.push(formatTlv('54', input.amount.toFixed(2)));
  }

  parts.push(
    formatTlv('58', 'BR'), // Country Code
    formatTlv('59', merchantName),
    formatTlv('60', merchantCity),
    formatTlv('62', formatTlv('05', txid))
  );

  const withoutCrc = `${parts.join('')}6304`;
  const crc = computeCrc16Ccitt(withoutCrc);
  return `${withoutCrc}${crc}`;
}

export async function generatePixQrDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    width: 280,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#0f172a',
      light: '#ffffff',
    },
  });
}
