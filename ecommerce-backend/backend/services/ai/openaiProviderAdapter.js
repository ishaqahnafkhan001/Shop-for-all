const { randomUUID } = require('node:crypto');
const OpenAI = require('openai');
const { getAiConfig } = require('../../config/ai');
const { admitSpend, settleSpend } = require('./spendBudget');
const { hashSnapshot } = require('./aiOperationIdentity');

const providerError = (code, status) => Object.assign(new Error('AI generation is temporarily unavailable.'), { code, status });
const classifyProviderError = (error, signal) => {
    if (signal?.aborted) return signal.reason?.code || 'AI_OPERATION_CANCELLED';
    if (error instanceof OpenAI.APIUserAbortError) return 'AI_OPERATION_CANCELLED';
    if (error instanceof OpenAI.APIConnectionTimeoutError) return 'AI_PROVIDER_TIMEOUT';
    if (error instanceof OpenAI.APIConnectionError) return 'AI_PROVIDER_CONNECTION_FAILED';
    const status = Number(error?.status || 0);
    if (status === 400) return 'AI_PROVIDER_BAD_REQUEST';
    if (status === 401 || status === 403) return 'AI_PROVIDER_AUTH_FAILED';
    if (status === 404) return 'AI_MODEL_NOT_FOUND';
    if (status === 408 || status === 504) return 'AI_PROVIDER_TIMEOUT';
    if (status === 429) return 'AI_PROVIDER_RATE_LIMITED';
    if (status >= 500) return 'AI_PROVIDER_UNAVAILABLE';
    return error?.code?.startsWith('AI_') ? error.code : 'AI_PROVIDER_ERROR';
};
const tokens = (value) => Number.isSafeInteger(value) && value >= 0 ? value : null;
const extractUsage = response => {
    const inputTokens = tokens(response?.usage?.input_tokens);
    const outputTokens = tokens(response?.usage?.output_tokens);
    const reported = tokens(response?.usage?.total_tokens);
    // A total smaller than its known components is not reliable usage.
    const totalTokens = reported >= (inputTokens || 0) + (outputTokens || 0) ? reported : null;
    return { inputTokens, outputTokens, totalTokens };
};
const extractText = (response) => {
    const content = (response?.output || []).filter(item => item.type === 'message').flatMap(item => item.content || []);
    if (content.some(item => item.type === 'refusal')) throw providerError('AI_RESPONSE_REFUSED');
    if (response?.status === 'incomplete') throw providerError('AI_RESPONSE_INCOMPLETE');
    if (response?.status !== 'completed') throw providerError('AI_PROVIDER_UNAVAILABLE');
    return (typeof response.output_text === 'string' ? response.output_text : content
        .filter(item => item.type === 'output_text' && typeof item.text === 'string').map(item => item.text).join('\n')).trim();
};
// Only retain a fact on the line carrying a provider-issued inline citation.
function extractCitedFacts(response) {
    const facts = [];
    if (!response.output?.some(item => item.type === 'web_search_call' && item.status === 'completed')) return facts;
    for (const item of response.output.filter(item => item.type === 'message')) {
        for (const part of item.content || []) {
            if (part.type !== 'output_text') continue;
            for (const cite of part.annotations || []) {
                if (cite.type !== 'url_citation' || !Number.isInteger(cite.start_index) || !Number.isInteger(cite.end_index)
                    || cite.start_index < 0 || cite.end_index <= cite.start_index || cite.end_index > part.text.length) continue;
                let url;
                try { url = new URL(cite.url); } catch { continue; }
                if (url.protocol !== 'https:' || url.username || url.password) continue;
                const start = part.text.lastIndexOf('\n', cite.start_index - 1) + 1;
                const line = part.text.slice(start, cite.start_index).trim();
                const split = line.indexOf(' | ');
                if (split < 1) continue;
                const model = line.slice(0, split).replace(/^(?:[-*] |\d+[.)] )/, '').trim();
                const fact = line.slice(split + 3).trim();
                if (!fact || model.length > 160 || fact.length > 350 || facts.some(entry => entry.fact === fact)) continue;
                facts.push({ model, fact, url: url.href, title: String(cite.title || url.hostname).slice(0, 160) });
                if (facts.length >= 5) return facts;
            }
        }
    }
    return facts;
}

// Responses strict JSON requires every declared property and closed objects.
// Preserve optional feature fields with null instead of inventing their content.
const toStrictSchema = schema => {
    const result = { ...schema };
    if (schema.type === 'object') {
        const required = new Set(schema.required || []);
        result.properties = Object.fromEntries(Object.entries(schema.properties || {}).map(([key, value]) => {
            const child = toStrictSchema(value);
            return [key, required.has(key) ? child : { anyOf: [child, { type: 'null' }] }];
        }));
        result.required = Object.keys(result.properties);
        result.additionalProperties = false;
    }
    if (schema.items) result.items = toStrictSchema(schema.items);
    return result;
};
const awaitWithAbort = (promise, signal) => new Promise((resolve, reject) => {
    const abort = () => {
        signal.removeEventListener('abort', abort);
        reject(signal.reason || providerError('AI_OPERATION_CANCELLED'));
    };
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) abort();
    Promise.resolve(promise).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
});
const reserveAttempt = async (operation, attempt, previous, policy) => {
    if (!operation?.recordId || !operation?.reservation?.shopId) throw providerError('AI_ATTEMPT_NOT_AUTHORIZED');
    const Ledger = require('../../models/AiGenerationRequest');
    const expectedFeature = operation.feature === 'legacy.product_description' ? 'product.content' : operation.feature;
    if (attempt.feature !== expectedFeature) throw providerError('AI_ATTEMPT_NOT_AUTHORIZED');
    const { readReceipt } = require('../billing/planUsageService');
    const receipt = await readReceipt(operation.reservation);
    if (!receipt || String(receipt.owner) !== String(operation.recordId) ||
        receipt.fence !== operation.fence || receipt.state !== 'reserved' || receipt.recovered) {
        throw providerError('AI_ATTEMPT_NOT_AUTHORIZED');
    }
    const filter = {
        _id: operation.recordId, shopId: operation.reservation.shopId, feature: operation.feature,
        accountingVersion: 2, status: 'in_progress', fence: operation.fence,
        $expr: { $gt: ['$deadline', '$$NOW'] },
        attemptBudget: { $elemMatch: { phase: attempt.phase,
            maxOutputTokens: { $gte: attempt.reservedOutputTokens },
            maxToolCalls: { $gte: attempt.reservedToolCalls } } },
        ['attempts.' + (attempt.epoch - 1)]: { $exists: false },
        'attempts.phase': { $ne: attempt.phase }
    };
    if (previous) {
        // Missing usage or an unacknowledged write leaves the earlier
        // reservation intact. It cannot fund another provider request.
        const prefix = 'attempts.' + (previous.epoch - 1) + '.';
        filter[prefix + 'attemptId'] = previous.attemptId;
        filter[prefix + 'outcome'] = 'response';
        filter[prefix + 'inputTokens'] = { $gte: 0 };
        filter[prefix + 'totalTokens'] = { $gte: 0 };
        filter[prefix + 'outputTokens'] = { $gte: 0, $lte: previous.reservedOutputTokens };
        filter[prefix + 'reportedToolCalls'] = { $gte: 0, $lte: previous.reservedToolCalls };
    }
    await admitSpend({ shopId: operation.reservation.shopId, attempt, policy, claim: async session => {
        const result = await Ledger.updateOne(filter, { $push: { attempts: attempt } }, { session });
        if (result.modifiedCount !== 1) throw providerError('AI_ATTEMPT_NOT_AUTHORIZED');
    } });
};

const recordAttempt = async (operation, attempt) => {
    if (!operation?.recordId || !operation?.reservation?.shopId) return;
    const Ledger = require('../../models/AiGenerationRequest');
    await settleSpend({ shopId: operation.reservation.shopId, attempt, record: async session => {
        const result = await Ledger.updateOne({ _id: operation.recordId, shopId: operation.reservation.shopId,
            accountingVersion: 2, attempts: { $elemMatch: { attemptId: attempt.attemptId, endedAt: null } } },
        { $set: { 'attempts.$': attempt } }, { session });
        return result.modifiedCount === 1;
    } });
};

const bindContext = async (operation, snapshot) => {
    if (!operation?.recordId || !operation?.reservation?.shopId) return;
    const Ledger = require('../../models/AiGenerationRequest');
    const contextHash = hashSnapshot(snapshot);
    const write = await Ledger.updateOne({ _id: operation.recordId, shopId: operation.reservation.shopId,
        accountingVersion: 2, status: 'in_progress', fence: operation.fence,
        $expr: { $gt: ['$deadline', '$$NOW'] } }, { $set: { contextHash } });
    if (write.matchedCount !== 1) throw providerError('AI_RESULT_NOT_ACCEPTED');
};

const createProviderSession = ({ operation, signal, config = getAiConfig(), clientFactory, transport,
    onAttempt = attempt => recordAttempt(operation, attempt),
    onAttemptStarted = () => {} } = {}) => {
    signal = signal || operation?.signal;
    const controller = new AbortController();
    const deadline = Math.min(Number(new Date(operation?.deadline || Date.now() + config.operationTimeoutMs)), Date.now() + config.operationTimeoutMs);
    const abort = () => controller.abort(providerError('AI_OPERATION_CANCELLED'));
    if (signal?.aborted) abort();
    else signal?.addEventListener('abort', abort, { once: true });
    const timer = setTimeout(() => controller.abort(providerError('AI_PROVIDER_TIMEOUT')), Math.max(0, deadline - Date.now()));
    const attempts = [];
    const check = (minimumMs = 1) => {
        if (controller.signal.aborted) throw controller.signal.reason;
        if (deadline - Date.now() < minimumMs) throw providerError('AI_PROVIDER_TIMEOUT');
    };
    const generate = async ({ prompt, imagePart, imageParts, schema, temperature, topP, maxOutputTokens, feature, research = false, repair = false, listingContext }) => {
        check();
        if (!config.apiKey) throw providerError('AI_NOT_CONFIGURED');
        const previous = attempts.at(-1);
        const phase = research ? 'research' : repair ? 'repair' : 'draft';
        const validStep = research ? !previous && !repair : repair ? previous?.phase === 'draft' : !previous || previous.phase === 'research';
        if (!validStep || ((research || repair) && feature !== 'product.content') ||
            (previous && previous.outcome !== 'response')) throw providerError('AI_ATTEMPT_LIMIT');
        const reservedOutputTokens = Math.min(maxOutputTokens || config.outputTokens, config.outputTokens);
        if (!Number.isSafeInteger(reservedOutputTokens) || reservedOutputTokens <= 0) throw providerError('AI_ATTEMPT_LIMIT');
        const images = (Array.isArray(imageParts) ? imageParts : imagePart ? [imagePart] : []).slice(0, 3);
        const attempt = { attemptId: randomUUID(), epoch: attempts.length + 1, feature, phase, model: config.model,
            reservedOutputTokens, reservedToolCalls: research ? 3 : 0, reportedToolCalls: null,
            provider: 'openai', modality: images.length ? 'image' : 'text', startedAt: new Date(), endedAt: null,
            outcome: 'unknown', latencyMs: null, statusClass: null, inputTokens: null, outputTokens: null, totalTokens: null };
        // Only explicitly injected clients/transports may run standalone.
        // Normal SDK dispatch always requires a tenant ledger and live quota.
        if (!operation?.recordId && !clientFactory && !transport) throw providerError('AI_ATTEMPT_NOT_AUTHORIZED');
        attempts.push(attempt);
        let admitted = false;
        const attemptController = new AbortController();
        const onAbort = () => attemptController.abort(controller.signal.reason);
        controller.signal.addEventListener('abort', onAbort, { once: true });
        const attemptTimer = setTimeout(() => attemptController.abort(providerError('AI_PROVIDER_TIMEOUT')),
            Math.min(config.attemptTimeoutMs, (deadline - Date.now()) * (research ? 0.5 : 1)));
        try {
            if (attempt.epoch === 1) await awaitWithAbort(bindContext(operation, {
                contract: 5, provider: 'openai', feature, model: config.model, prompt, images,
                schema, temperature, topP, maxOutputTokens, research, listingContext
            }), attemptController.signal);
            if (operation?.recordId) {
                await awaitWithAbort(reserveAttempt(operation, attempt, previous, config.spendingPolicy), attemptController.signal);
            }
            admitted = true;
            await awaitWithAbort(Promise.resolve().then(() => onAttemptStarted({ ...attempt })), attemptController.signal);
            const client = clientFactory ? clientFactory(config.apiKey) : new OpenAI({
                apiKey: config.apiKey, maxRetries: 0, logLevel: 'off', baseURL: 'https://api.openai.com/v1',
                ...(transport && { fetch: transport })
            });
            check();
            if (attemptController.signal.aborted) throw attemptController.signal.reason;
            const content = [{ type: 'input_text', text: prompt }, ...images.map(image => ({ type: 'input_image',
                image_url: `data:${image.mimeType};base64,${image.data}`, detail: 'auto' }))];
            const result = await awaitWithAbort(client.responses.create({ model: config.model, store: false,
                input: [{ role: 'user', content }],
                max_output_tokens: reservedOutputTokens,
                // These short, schema-constrained generations used no reasoning on GPT-4.1 mini.
                ...(!research && config.model === 'gpt-6-luna' ? { reasoning: { effort: 'none' } } : {}),
                ...(research ? {
                    tools: [{ type: 'web_search', search_context_size: 'medium' }],
                    tool_choice: 'required', max_tool_calls: attempt.reservedToolCalls
                } : { text: { format: { type: 'json_schema', name: feature.replace(/[^a-zA-Z0-9_-]/g, '_'), strict: true, schema: toStrictSchema(schema) } } }),
                // Reasoning models do not all support sampling controls. Preserve them only for GPT-4 models.
                ...(/^gpt-4/.test(config.model) ? { temperature, top_p: topP } : {})
            }, { signal: attemptController.signal, timeout: Math.max(1, Math.min(config.attemptTimeoutMs, deadline - Date.now())), maxRetries: 0 }), attemptController.signal);
            check();
            Object.assign(attempt, extractUsage(result), { outcome: 'response', statusClass: '2xx' });
            attempt.reportedToolCalls = Array.isArray(result?.output)
                ? result.output.filter(item => item?.type === 'web_search_call').length : research ? null : 0;
            const text = extractText(result);
            if (!text) throw providerError('AI_RESPONSE_EMPTY');
            return research ? extractCitedFacts(result) : text;
        } catch (error) {
            const code = classifyProviderError(error, attemptController.signal);
            attempt.failureCode = code;
            attempt.outcome = ['AI_PROVIDER_TIMEOUT', 'AI_OPERATION_CANCELLED', 'AI_PROVIDER_CONNECTION_FAILED'].includes(code) ? 'unknown' : 'failed';
            if (Number(error?.status)) attempt.statusClass = `${Math.floor(error.status / 100)}xx`;
            throw providerError(code, Number(error?.status) || undefined);
        } finally {
            clearTimeout(attemptTimer);
            controller.signal.removeEventListener('abort', onAbort);
            attempt.endedAt = new Date();
            attempt.latencyMs = attempt.endedAt - attempt.startedAt;
            // A denied dispatch is not a provider call. If completion telemetry
            // fails, the durable unknown reservation blocks subsequent calls.
            if (!admitted) attempts.pop();
            else await awaitWithAbort(Promise.resolve().then(() => onAttempt({ ...attempt })), controller.signal).catch(() => {});
        }
    };
    return { generate, check, signal: controller.signal, deadline, attempts,
        remainingMs: () => Math.max(0, deadline - Date.now()),
        close: () => { clearTimeout(timer); signal?.removeEventListener('abort', abort); } };
};
const withProviderSession = async (options, run) => {
    const session = createProviderSession(options);
    try {
        session.check();
        const result = await run(session);
        session.check();
        if (result?.meta) result.meta = { ...result.meta, provider: 'openai', operationId: options.operation?.requestId,
            preferenceVersion: options.operation?.preferences?.version || 0, language: options.operation?.preferences?.language || 'auto',
            attemptCount: session.attempts.length,
            providerUsage: session.attempts.map(({ inputTokens, outputTokens, totalTokens, outcome }) => ({ inputTokens, outputTokens, totalTokens, outcome })) };
        return result;
    } finally { session.close(); }
};
module.exports = { createProviderSession, withProviderSession, classifyProviderError, extractUsage, extractText, toStrictSchema, awaitWithAbort };
