'use strict';

try {
    const config = require('../config/ai').readAiConfig();
    if (config.accountingVersion === 2 && (!config.apiKey || !config.spendingPolicy)) {
        throw new Error('AI requires an explicit spending policy and credentials.');
    }
    console.log(config.accountingVersion === 2 ? 'AI configuration present. Provider qualification is separate.' : 'AI disabled.');
} catch (error) {
    console.error(error.message);
    process.exitCode = 1;
}
