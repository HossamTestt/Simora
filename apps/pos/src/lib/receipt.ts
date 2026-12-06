import db from './db/schema';

function getInstallTag(): string {
  if (typeof localStorage !== 'undefined') {
    const existing = localStorage.getItem('simora_pos_install_tag');
    if (existing) return existing;
    const tag = Math.random().toString(36).substring(2, 6).toUpperCase();
    localStorage.setItem('simora_pos_install_tag', tag);
    return tag;
  }
  return 'POS1';
}

/**
 * Generates a gap-free sequential receipt number per device/install:
 * Format: {devicePrefix}-{installTag}-{00001}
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
  return `${devicePrefix}-${getInstallTag()}-${padded}`;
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
