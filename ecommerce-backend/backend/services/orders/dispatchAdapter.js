'use strict';

// No authorized provider contract exists for production dispatch. Only the
// network-isolated acceptance preload installs a transport for these calls.
// The adapter, not a request body or an arbitrary HTTP failure, must attest
// that the provider definitively rejected this exact operation.
module.exports = {
    available: () => false,
    submit: async () => { throw new Error('Courier dispatch is unavailable.'); }
};
