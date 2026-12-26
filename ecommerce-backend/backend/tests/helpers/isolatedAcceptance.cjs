'use strict';

// Installed in both the Node test runner and each isolated test process.
require('./ownedMongo.cjs').safeEnvironment(process.env);
// app.js uses dotenv.config(); fixture processes must never load real credentials.
const dotenv = require('dotenv');
dotenv.config = dotenv.configDotenv = () => ({
  parsed: {}
});
const deny = () => { throw new Error('Fixture transport required in isolated tests.'); };
require('mongoose').connect = deny;
const local = host => ['127.0.0.1', 'localhost', '::1', '[::1]'].includes(String(host).toLowerCase());
const net = require('node:net');
const socketConnect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
  const first = Array.isArray(args[0]) ? args[0][0] : args[0];
  const host = typeof first === 'object' ? first.host || first.hostname || 'localhost' : typeof args[1] === 'string' ? args[1] : 'localhost';
  if (first?.path || (typeof first === 'string' && !/^\d+$/.test(first))) deny();
  if (!local(host)) throw new Error('External network transport blocked during isolated acceptance.');
  return socketConnect.apply(this, args);
};
require('node:dgram').createSocket = deny;
const fetchLocal = globalThis.fetch;
globalThis.fetch = (input, ...args) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
  if (!local(url.hostname)) throw new Error('External HTTP transport blocked during isolated acceptance.');
  return fetchLocal(input, ...args);
};
// Fail closed by default. Individual tests install deterministic transport
// responses on these same SDK boundaries for successful and uncertain effects.
const dispatch = require('../../services/orders/dispatchAdapter');
dispatch.available = () => true;
dispatch.submit = async send => send();
require('axios').defaults.adapter = deny; // Pathao and REDX, including axios.create()
require('openai/resources/responses/responses').Responses.prototype.create = deny;
const { uploader } = require('cloudinary').v2;
uploader.upload = uploader.upload_stream = uploader.destroy = deny;
// Mock at the established notification transport boundaries; no worker starts.
require('../../services/mail/mailService').sendMail = async () => ({
  provider: 'test',
  status: 'accepted',
  id: 'mock-only'
});
const sms = {
  calls: 0,
  lastCode: ''
};
module.exports.sms = sms;
require('../../services/sms/smsProviderService').sendSms = async ({
  message
}) => {
  sms.calls++;
  sms.lastCode = String(message).match(/\b(\d{6})\b/)?.[1] || '';
  return {
    success: true,
    status: 'accepted',
    providerResponse: {
      id: 'mock-only'
    }
  };
};
const Module = require('node:module');
const load = Module._load;
Module._load = function (id, parent, ...args) {
  if (/(?:^|[\\/])workers[\\/]index(?:\.js)?$/.test(String(id))) throw new Error('Worker startup blocked in isolated acceptance.');
  return load.call(this, id, parent, ...args);
};
