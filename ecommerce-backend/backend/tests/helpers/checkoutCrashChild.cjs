'use strict';

const { connectTestDatabase, verifyActiveFixture } = require('./ownedMongo.cjs');
const { startTestServer } = require('./launchSafetyHarness');
const Attempt = require('../../models/CheckoutAttempt');
const mongoose = require('mongoose');

process.once('message', async ({ handoff, point }) => {
    await connectTestDatabase(handoff);
    await verifyActiveFixture();
    // Abrupt process exit without draining the request, closing the session,
    // running application hooks or sending an HTTP acknowledgement.
    const client = mongoose.connection.getClient();
    client.monitorCommands = true;
    client.on('commandStarted', ({ command }) => {
        if (command.startTransaction) process.send({ lsid: command.lsid.id.toString('hex') });
    });
    if (point === 'prepared') {
        Attempt.findOneAndUpdate = () => process.exit(81);
    } else if (point === 'commit') {
        client.on('commandStarted', event => {
            if (event.commandName === 'commitTransaction') process.nextTick(() => process.exit(82));
        });
    } else if (point === 'acknowledgement') {
        Attempt.updateOne = () => process.exit(83);
    } else throw Error('Invalid injection point');
    const { baseUrl } = await startTestServer();
    process.send(baseUrl);
});
