const { createInterface } = require('node:readline/promises');
const { Writable } = require('node:stream');
const bcrypt = require('bcryptjs');
const Joi = require('joi');
const mongoose = require('mongoose');
const Account = require('../models/Account');
const User = require('../models/User');
const Audit = require('../models/PlatformAuditLog');
const { identityFields, createSuperAdminIdentity } = require('../services/superAdmin/registrationIdentity');

// One reserved audit document per database serializes competing first-admin attempts.
const bootstrapAuditId = new mongoose.Types.ObjectId('000000000000000000000001');
const alreadyCreated = 'First-admin setup is closed. Use an existing Super Admin to invite another one.';

async function bootstrapSuperAdmin(input) {
    const { value, error } = Joi.object(identityFields).required().validate(input);
    if (error) throw new Error(error.details[0].message);
    const passwordHash = await bcrypt.hash(value.password, 12);
    try {
        await mongoose.connection.transaction(async session => {
            if (await Account.exists({ platformRole: 'SuperAdmin' }).session(session)
                || await User.exists({ role: 'SuperAdmin' }).session(session)
                || await Audit.exists({ _id: bootstrapAuditId }).session(session)) {
                throw new Error(alreadyCreated);
            }
            const account = await createSuperAdminIdentity({ fullName: value.fullName, email: value.email, passwordHash }, session);
            await Audit.create([{
                _id: bootstrapAuditId, actorModel: 'Account', actor_id: account._id, actorRole: 'SuperAdmin',
                actorEmail: value.email, action: 'platform.super_admin.bootstrapped', severity: 'critical',
                entityType: 'Account', entityId: account._id, entityLabel: value.email,
                message: 'Created the first Super Admin from the backend console.'
            }], { session });
        });
    } catch (err) {
        if (err.code === 11000) throw new Error('Setup conflicted with an existing account or a concurrent setup. No additional admin was created.');
        throw err;
    }
    return value.email;
}

async function main() {
    require('dotenv').config({ quiet: true });
    const uri = process.env.MONGO_URI || process.env.MONGODB_URI;
    if (!uri) throw new Error('Configure the production backend database connection first.');
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Open an interactive backend terminal to enter a password privately.');
    await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
    await Promise.all([Account.init(), User.init(), Audit.init()]);
    console.log('Creating the first Super Admin in ' + mongoose.connection.host + '/' + mongoose.connection.name);
    let hidden = false;
    const output = new Writable({ write(chunk, encoding, done) {
        if (!hidden) process.stdout.write(chunk, encoding);
        done();
    } });
    const terminal = createInterface({ input: process.stdin, output, terminal: true, historySize: 0 });
    const cancel = new AbortController();
    terminal.on('SIGINT', () => cancel.abort());
    terminal.on('close', () => cancel.abort());
    const ask = prompt => terminal.question(prompt, { signal: cancel.signal });
    const secret = async prompt => {
        process.stdout.write(prompt);
        hidden = true;
        try { return await ask(''); }
        finally { hidden = false; process.stdout.write('\n'); }
    };
    try {
        const email = await ask('Admin email: ');
        const fullName = await ask('Full name: ');
        const password = await secret('New password (at least 12 characters): ');
        if (password !== await secret('Confirm password: ')) throw new Error('The passwords do not match.');
        console.log('Created Super Admin ' + await bootstrapSuperAdmin({ email, fullName, password }) + '. Sign in at /login.');
    } finally { terminal.close(); }
}

if (require.main === module) {
    main().catch(err => {
        console.error(err.name === 'AbortError' ? 'Setup cancelled.' : err.message);
        process.exitCode = 1;
    }).finally(() => mongoose.disconnect());
}

module.exports = { bootstrapSuperAdmin };
