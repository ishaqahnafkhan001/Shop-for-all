const mongoose = require('mongoose');
const { verifyRuntime } = require('../migrations/schema');

mongoose.set('bufferCommands', false);

const connectDB = async (open = mongoose.connect.bind(mongoose),
    mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI) => {

    try {
        if (!mongoUri) {
            throw new Error('MONGO_URI is not configured');
        }

        const conn = await open(mongoUri, {
            autoIndex: false,
            autoCreate: false,
            serverSelectionTimeoutMS: 10000,
            connectTimeoutMS: 10000
        });
        await verifyRuntime(conn.connection.db);

        console.log('MongoDB connected. Schema verified.');
    } catch (error) {
        if (error.code === 'SCHEMA_REVIEW_REQUIRED') throw error;
        throw new Error('Database unavailable. Check configuration, credentials, connectivity and schema readiness.');
    }
};

module.exports = connectDB;
