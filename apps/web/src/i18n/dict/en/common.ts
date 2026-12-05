import type { common as es } from "../es/common";
export const common: typeof es = {
  appName: "K-AI",
  save: "Save", saving: "Saving…", cancel: "Cancel", back: "Back", close: "Close", delete: "Delete",
  edit: "Edit", continue: "Continue", loading: "Loading…", retry: "Try again", copy: "Copy", copied: "Copied",
  share: "Share", send: "Send", sending: "Sending…", yes: "Yes", no: "No", today: "Today", yesterday: "Yesterday",
  kcal: "kcal", grams: "g", errorGeneric: "Something went wrong. Please try again.",
  meal: { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner", snack: "Snack" },
  macros: { protein: "Protein", carbs: "Carbs", fat: "Fat" },
  nav: { today: "Today", diary: "Diary", scan: "Scan", progress: "Progress", profile: "Profile" },
  language: "Language",
  failed: { title: "Something went wrong", body: "We couldn’t load this screen. Try again; if it keeps failing, come back later.", ref: "Reference:" },
  updated: { title: "The app was updated", body: "Reload to use the new version. Nothing was lost.", reload: "Reload" },
  medicalDisclaimer: "K-AI is not medical advice. Consult a health professional.",
};
