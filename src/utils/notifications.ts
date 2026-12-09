import { NotificationPreferences } from '../types/statuspilot';

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'denied';
  }
  if (Notification.permission === 'granted') return 'granted';
  return Notification.requestPermission();
}

export function triggerStatusPilotNotification(
  title: string,
  body: string,
  prefs: NotificationPreferences,
  category: keyof Omit<NotificationPreferences, 'enabled'>,
): void {
  if (!prefs.enabled || !prefs[category]) return;
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    new Notification(title, {
      body,
      tag: `statuspilot-${category}`,
    });
  } catch {
    // Ignore environments blocking direct Notification constructor
  }
}
