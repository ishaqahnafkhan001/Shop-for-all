const pad = value => String(value).padStart(2, '0');

export function localMinute(date) {
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function scheduleTime(value, now = Date.now()) {
    if (!value) return { error: 'Choose a publication date and time.' };
    const date = new Date(value);
    if (!Number.isFinite(date.getTime()) || localMinute(date) !== value) {
        return { error: 'Choose a valid local time. This time may fall in a daylight saving change.' };
    }
    if (date.getTime() <= now) return { error: 'Choose a future date and time.' };
    if (date.getTime() - now > 365 * 86400000) return { error: 'Choose a date within the next 365 days.' };
    return { publishAt: date.toISOString() };
}

export const formatSchedule = value => new Date(value).toLocaleString([], {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short'
});
