// Client-safe label maps (no server-only imports).

import { SUBSCRIPTION_CATEGORIES } from "@/lib/validation/subscription";

export const CATEGORY_LABELS: Record<(typeof SUBSCRIPTION_CATEGORIES)[number], string> = {
  STREAMING: "Streaming",
  MUSIC: "Music",
  GAMING: "Gaming",
  FITNESS: "Fitness",
  FOOD: "Food",
  LEARNING: "Learning",
  OTHER: "Other",
};
