'use strict';

// Never probe an inherited URI or suggest a shared test target.
console.error('Legacy Docker test setup retired. Set SFA_TEST_MONGOD to a trusted MongoDB 7 binary and run npm run test:integration:local.');
process.exitCode = 1;
