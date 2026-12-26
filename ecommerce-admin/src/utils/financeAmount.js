import money from '@scaleup/storefront-theme/money';

// A finance operator enters the amount shown on a receipt, independently
// of the stored liability. Never round a mismatch into a valid collection.
export const parseFinanceAmount = value => {
    if (typeof value !== 'string') return null;
    try {
        return money.parseTaka(value) || null;
    } catch {
        return null;
    }
};

export const formatFinanceAmount = paisa => {
    if (!Number.isSafeInteger(paisa) || paisa < 0) return 'Unavailable';
    const digits = String(paisa).padStart(3, '0');
    return 'BDT ' + digits.slice(0, -2) + '.' + digits.slice(-2);
};
