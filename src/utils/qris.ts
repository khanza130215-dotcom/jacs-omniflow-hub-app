export interface DynamicQrisInput {
  baseStaticQris?: string;
  amount: number;
  invoiceRef: string;
}

export interface DynamicQrisResult {
  payload: string;
  isLiveMerchantQris: boolean;
  amount: number;
  invoiceRef: string;
}

export interface EmvTlvEntry {
  tag: string;
  value: string;
}

export const formatTlv = (tag: string, value: string): string => {
  const len = String(value.length).padStart(2, '0');
  return `${tag}${len}${value}`;
};

export const computeCrc16Ccitt = (input: string): string => {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
};

export const parseEmvTlv = (payload: string): EmvTlvEntry[] => {
  const entries: EmvTlvEntry[] = [];
  let cursor = 0;
  const trimmed = payload.trim();

  while (cursor + 4 <= trimmed.length) {
    const tag = trimmed.slice(cursor, cursor + 2);
    const lenStr = trimmed.slice(cursor + 2, cursor + 4);
    const len = parseInt(lenStr, 10);
    if (Number.isNaN(len) || len < 0 || cursor + 4 + len > trimmed.length) {
      return [];
    }
    const value = trimmed.slice(cursor + 4, cursor + 4 + len);
    entries.push({ tag, value });
    cursor += 4 + len;
    if (tag === '63') break;
  }

  return cursor === trimmed.length ? entries : [];
};

const rebuildTag62 = (existingValue: string | undefined, cleanRef: string): string => {
  if (!existingValue) {
    return formatTlv('05', cleanRef);
  }
  const subTags = parseEmvTlv(existingValue);
  if (subTags.length === 0) {
    return formatTlv('05', cleanRef);
  }
  const withoutRef = subTags.filter((entry) => entry.tag !== '05');
  withoutRef.push({ tag: '05', value: cleanRef });
  return withoutRef.map((entry) => formatTlv(entry.tag, entry.value)).join('');
};

/**
 * Generates an EMVCo Dynamic QRIS payload from a merchant's static QRIS string:
 * - Updates tag `01` from `'11'` (static) to `'12'` (dynamic)
 * - Inserts/updates tag `54` (transaction amount)
 * - Updates reference sub-tag in tag `62`
 * - Recomputes CRC16-CCITT checksum in tag `6304`
 *
 * When `baseStaticQris` is absent or invalid, returns structured simulation payload
 * `JACS-QRIS|{invoiceRef}|IDR|{amount}` with `isLiveMerchantQris: false`.
 */
export const buildDynamicQrisPayload = ({
  baseStaticQris,
  amount,
  invoiceRef,
}: DynamicQrisInput): DynamicQrisResult => {
  const lockedAmount = Math.max(0, Math.round(amount || 0));
  const cleanRef =
    (invoiceRef || `INV-${Date.now().toString().slice(-6)}`)
      .replace(/[^A-Za-z0-9-]/g, '')
      .slice(0, 25) || 'JACS-INV';

  const staticTrimmed = (baseStaticQris || '').trim();
  if (staticTrimmed.length >= 20 && staticTrimmed.startsWith('0002')) {
    const parsed = parseEmvTlv(staticTrimmed);
    if (parsed.length >= 4 && parsed.some((t) => t.tag === '00')) {
      const filtered = parsed.filter((entry) => entry.tag !== '63');
      const existingTag62 = filtered.find((entry) => entry.tag === '62')?.value;
      const updatedTag62 = rebuildTag62(existingTag62, cleanRef);
      const amountStr = String(lockedAmount);

      const nextEntries: EmvTlvEntry[] = [];
      let hasTag01 = false;
      let hasTag54 = false;
      let hasTag62 = false;

      for (const entry of filtered) {
        if (entry.tag === '01') {
          nextEntries.push({ tag: '01', value: '12' });
          hasTag01 = true;
        } else if (entry.tag === '54') {
          nextEntries.push({ tag: '54', value: amountStr });
          hasTag54 = true;
        } else if (entry.tag === '62') {
          nextEntries.push({ tag: '62', value: updatedTag62 });
          hasTag62 = true;
        } else {
          nextEntries.push(entry);
          if (entry.tag === '00' && !filtered.some((t) => t.tag === '01')) {
            nextEntries.push({ tag: '01', value: '12' });
            hasTag01 = true;
          }
          if (entry.tag === '53' && !filtered.some((t) => t.tag === '54')) {
            nextEntries.push({ tag: '54', value: amountStr });
            hasTag54 = true;
          }
        }
      }

      if (!hasTag01) {
        nextEntries.splice(1, 0, { tag: '01', value: '12' });
      }
      if (!hasTag54) {
        const idx58 = nextEntries.findIndex((t) => t.tag === '58');
        if (idx58 >= 0) {
          nextEntries.splice(idx58, 0, { tag: '54', value: amountStr });
        } else {
          nextEntries.push({ tag: '54', value: amountStr });
        }
      }
      if (!hasTag62) {
        nextEntries.push({ tag: '62', value: updatedTag62 });
      }

      const rawWithoutCrc =
        nextEntries.map((entry) => formatTlv(entry.tag, entry.value)).join('') + '6304';
      const checksum = computeCrc16Ccitt(rawWithoutCrc);

      return {
        payload: `${rawWithoutCrc}${checksum}`,
        isLiveMerchantQris: true,
        amount: lockedAmount,
        invoiceRef: cleanRef,
      };
    }
  }

  return {
    payload: `JACS-QRIS|${cleanRef}|IDR|${lockedAmount}`,
    isLiveMerchantQris: false,
    amount: lockedAmount,
    invoiceRef: cleanRef,
  };
};
