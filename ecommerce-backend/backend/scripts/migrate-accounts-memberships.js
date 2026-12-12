'use strict';

// Retain the historical command so old runbooks stop before opening a database.
// A matching email is never evidence that a legacy user owns an account.
console.error(
    'IDENTITY_REVIEW_REQUIRED: automatic account linking is retired. ' +
    'Use the read-only identity review and obtain individual ownership verification.'
);
process.exitCode = 1;
