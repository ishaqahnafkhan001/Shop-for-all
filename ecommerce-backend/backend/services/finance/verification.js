'use strict';

// No accredited evidence source is connected. Matching a transcription cannot
// authorize a financial fact. Only the owned-replica fixture substitutes a
// verifier. Never accept an attestation flag, digest or URL from the client.
async function verify() { return false; }

module.exports = { verify };
