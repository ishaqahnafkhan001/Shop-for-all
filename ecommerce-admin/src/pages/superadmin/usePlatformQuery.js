import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import API from '../../api/api';
import useDebouncedValue from '../../hooks/useDebouncedValue.js';

// The overview links into a filtered queue. Keep its status in sync with
// browser navigation, while leaving free-text searches out of the URL.
export function useStatusFilters(statuses, limit) {
    const [params, setParams] = useSearchParams();
    const status = statuses.includes(params.get('status')) ? params.get('status') : 'all';
    const [query, setFilters] = useState({ page: 1, limit, search: '' });
    const filters = useMemo(() => ({ ...query, status }), [query, status]);
    const setStatus = value => {
        setFilters(previous => ({ ...previous, page: 1 }));
        setParams(value === 'all' ? {} : { status: value }, { replace: true });
    };
    return { filters, setFilters, setStatus };
}

// Only display results for the current request. A failed read must never
// look like a healthy platform, an empty queue, or a report with zero totals.
export default function usePlatformQuery(endpoint, params) {
    const [revision, setRevision] = useState(0);
    const [result, setResult] = useState(null);
    const debounced = useDebouncedValue(params, 300);

    useEffect(() => {
        const controller = new AbortController();
        const request = { endpoint, params: debounced, revision };
        API.get(endpoint, { params: debounced, signal: controller.signal })
            .then(({ data }) => {
                if (!controller.signal.aborted) {
                    setResult({ ...request, response: data?.success && data.data != null ? data : null });
                }
            })
            .catch(() => {
                if (!controller.signal.aborted) setResult({ ...request, response: null });
            });
        return () => controller.abort();
    }, [endpoint, debounced, revision]);

    const loading = result?.endpoint !== endpoint || result?.params !== params || result?.revision !== revision;
    return {
        loading,
        response: loading ? null : result.response,
        registry: result?.response?.registry,
        revision,
        refresh: () => setRevision(previous => previous + 1)
    };
}
