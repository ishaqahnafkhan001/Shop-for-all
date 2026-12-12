const mongoose = require('mongoose');
const { verifyRuntime } = require('../migrations/schema');
const { verifyPrivileges } = require('../migrations/privileges');

mongoose.set('bufferCommands', false);

const connectDB = async (open = mongoose.connect.bind(mongoose),
    mongoUri = process.env.MONGO_URI || process.env.MONGODB_URI) => {

    if (!mongoUri) throw new Error('MONGO_URI is not configured. For a new disposable database use npm run dev:isolated.');
    try {

        const conn = await open(mongoUri, {
            autoIndex: false,
            autoCreate: false,
            readPreference: 'primary',
            serverSelectionTimeoutMS: 10000,
            connectTimeoutMS: 10000
        });
        await verifyPrivileges(conn.connection.db);
        await verifyRuntime(conn.connection.db);

        console.log('MongoDB connected. Schema verified.');
    } catch (error) {
        if (['SCHEMA_REVIEW_REQUIRED', 'DATABASE_ROLE_REVIEW_REQUIRED'].includes(error.code)) throw error;
        throw new Error('Database unavailable. Check configuration, credentials, connectivity and schema readiness.');
    }
};

module.exports = connectDB;
