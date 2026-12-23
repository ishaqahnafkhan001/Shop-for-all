// Use the server's combined status for completion. An approved document alone
// is not a public seller badge.
export function verificationReminder(status) {
    if (status?.isSuspended) return 'suspended';
    if (status?.isVendorVerified) return 'verified';
    if (status?.status === 'approved') return status.phoneVerified ? 'approvedPhoneVerified' : 'approved';
    if (['pending', 'rejected'].includes(status?.status)) return status.status;
    return status?.phoneVerified ? 'nidOnly' : 'default';
}

export const VERIFICATION_CHANGED = 'vendor-verification-changed';
