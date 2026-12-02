const TAX_RATE_KEY = 'flower-cad:last-tax-rate';

/** The tax rate typed on the last purchase, pre-filled on the next one. Blank if never set. */
export function getLastTaxRate(): string {
  try {
    return localStorage.getItem(TAX_RATE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setLastTaxRate(ratePercent: number): void {
  try {
    localStorage.setItem(TAX_RATE_KEY, String(ratePercent));
  } catch {
    // Storage can be unavailable (private browsing); the form just starts blank next time.
  }
}

const LAST_BACKUP_KEY = 'flower-cad:last-backup-at';

/** When a backup file was last saved from this device. Blank if never. */
export function getLastBackupAt(): string {
  try {
    return localStorage.getItem(LAST_BACKUP_KEY) ?? '';
  } catch {
    return '';
  }
}

export function setLastBackupAt(isoTime: string): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, isoTime);
  } catch {
    // Storage can be unavailable; the page then just shows "Never".
  }
}
