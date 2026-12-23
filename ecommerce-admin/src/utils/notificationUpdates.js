// Invalidation carries no tenant data. Each subscriber reloads its authorized view.
const updates = new EventTarget();

export function notificationsChanged() {
    updates.dispatchEvent(new Event('changed'));
}

export function watchNotificationChanges(refresh) {
    updates.addEventListener('changed', refresh);
    return () => updates.removeEventListener('changed', refresh);
}
