'use strict';

const { connectTestDatabase, verifyActiveFixture } = require('./ownedMongo.cjs');
const { startTestServer } = require('./launchSafetyHarness');
const Attempt = require('../../models/CheckoutAttempt');
const mongoose = require('mongoose');

process.once('message', async ({ handoff, point }) => {
    await connectTestDatabase(handoff);
    await verifyActiveFixture();
    if (point === 'mock-accepted') {
        const { claimNextJob } = require('../../services/jobQueueService');
        const adapter = require('../../services/orders/dispatchAdapter');
        const { processCourierJob } = require('../../services/courierJobService');
        // The synthetic provider records acceptance independently of the
        // local worker. The process exits before the adapter can return.
        adapter.submit = async (_, intent) => {
            await mongoose.connection.db.collection('_mock_carrier').insertOne({
                _id: intent.operationId, accepted: true
            });
            process.exit(84);
        };
        await processCourierJob(await claimNextJob({ queues: ['courier'] }));
        process.exit(85);
    }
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
