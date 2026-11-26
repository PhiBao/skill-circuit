export interface FeedbackSettings {
  sound: boolean;
  haptics: boolean;
}

const SETTINGS_KEY = "skill-circuit:feedback-settings:v1";

export const defaultFeedbackSettings: FeedbackSettings = {
  sound: true,
  haptics: true,
};

export function loadFeedbackSettings(): FeedbackSettings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaultFeedbackSettings;
    const parsed = JSON.parse(raw) as Partial<FeedbackSettings>;
    return {
      sound: typeof parsed.sound === "boolean" ? parsed.sound : true,
      haptics: typeof parsed.haptics === "boolean" ? parsed.haptics : true,
    };
  } catch {
    return defaultFeedbackSettings;
  }
}

export function saveFeedbackSettings(settings: FeedbackSettings) {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Feedback remains usable when storage is unavailable.
  }
}
