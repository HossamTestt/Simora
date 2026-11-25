import db from './db/schema';

/**
 * Generates a strictly gap-free sequential receipt number per device:
 * Format: {devicePrefix}-{00001}
 */
export async function nextReceiptNumber(devicePrefix: string): Promise<string> {
  const key = `receipt_seq_${devicePrefix}`;
  let nextSeq = 1;

  await db.transaction('rw', db.metadata, async () => {
    const existing = await db.metadata.get(key);
    if (existing && typeof existing.value === 'number') {
      nextSeq = existing.value + 1;
    }
    await db.metadata.put({ key, value: nextSeq });
  });

  const padded = String(nextSeq).padStart(5, '0');
  return `${devicePrefix}-${padded}`;
}

export async function nextReturnNumber(devicePrefix: string): Promise<string> {
  const key = `return_seq_${devicePrefix}`;
  let nextSeq = 1;

  await db.transaction('rw', db.metadata, async () => {
    const existing = await db.metadata.get(key);
    if (existing && typeof existing.value === 'number') {
      nextSeq = existing.value + 1;
    }
    await db.metadata.put({ key, value: nextSeq });
  });

  const padded = String(nextSeq).padStart(5, '0');
  return `RET-${devicePrefix}-${padded}`;
}
