/**
 * Lucide icons standing in for the emoji the app used to show: project icons and issue reactions.
 *
 * Project icons are stored as `lucide:<key>`. Projects saved before the switch hold an emoji; those
 * map onto the matching icon, so nothing needs migrating. Reactions keep their stored emoji (other
 * clients read them) and only render as icons.
 */

import type { LucideIcon } from "lucide-react";
import {
  Briefcase,
  ChartLine,
  CircleCheck,
  Code,
  Compass,
  Database,
  Eye,
  FileText,
  Flame,
  Frown,
  Globe,
  Hand,
  Handshake,
  Heart,
  Layers,
  Megaphone,
  Monitor,
  Package,
  PartyPopper,
  Rocket,
  Settings,
  ShoppingBag,
  Smartphone,
  Smile,
  SmilePlus,
  ThumbsDown,
  ThumbsUp,
  Trophy,
  Truck,
} from "lucide-react";

export interface IconChoice {
  key: string;
  label: string;
  icon: LucideIcon;
}

export const PROJECT_ICON_PREFIX = "lucide:";

export const PROJECT_ICONS: readonly IconChoice[] = [
  { key: "rocket", label: "Rocket", icon: Rocket },
  { key: "smartphone", label: "Mobile app", icon: Smartphone },
  { key: "monitor", label: "Web app", icon: Monitor },
  { key: "globe", label: "Website", icon: Globe },
  { key: "code", label: "Code", icon: Code },
  { key: "database", label: "Data", icon: Database },
  { key: "layers", label: "Platform", icon: Layers },
  { key: "settings", label: "Operations", icon: Settings },
  { key: "shopping-bag", label: "Commerce", icon: ShoppingBag },
  { key: "truck", label: "Logistics", icon: Truck },
  { key: "package", label: "Product", icon: Package },
  { key: "chart-line", label: "Analytics", icon: ChartLine },
  { key: "megaphone", label: "Marketing", icon: Megaphone },
  { key: "handshake", label: "Client", icon: Handshake },
  { key: "briefcase", label: "Internal", icon: Briefcase },
  { key: "compass", label: "Research", icon: Compass },
];

/** Emoji saved by earlier builds, with and without the emoji variation selector. */
const LEGACY_PROJECT_EMOJI: Record<string, string> = {
  "\u{1F69A}": "truck",
  "\u{1F4F1}": "smartphone",
  "\u{1F6CD}": "shopping-bag",
  "\u{1F5A5}": "monitor",
  "\u{2699}": "settings",
  "\u{1F680}": "rocket",
  "\u{1F4E6}": "package",
  "\u{1F9ED}": "compass",
};

export const projectIconValue = (key: string): string => `${PROJECT_ICON_PREFIX}${key}`;

/** The icon a stored project icon value stands for, or undefined for sprite names and empty values. */
export function projectIconChoice(value: string | undefined): IconChoice | undefined {
  if (value === undefined || value === "") return undefined;
  const key = value.startsWith(PROJECT_ICON_PREFIX)
    ? value.slice(PROJECT_ICON_PREFIX.length)
    : LEGACY_PROJECT_EMOJI[value.replace(/\u{FE0F}/gu, "")];
  return PROJECT_ICONS.find((choice) => choice.key === key);
}

/** Reactions: the stored emoji and the icon shown for it. */
export const REACTIONS: readonly (IconChoice & { emoji: string })[] = [
  { emoji: "\u{1F44D}", key: "thumbs-up", label: "Thumbs up", icon: ThumbsUp },
  { emoji: "\u{1F44E}", key: "thumbs-down", label: "Thumbs down", icon: ThumbsDown },
  { emoji: "\u{1F604}", key: "smile", label: "Smile", icon: Smile },
  { emoji: "\u{1F389}", key: "party", label: "Celebrate", icon: PartyPopper },
  { emoji: "\u{1F615}", key: "frown", label: "Confused", icon: Frown },
  { emoji: "\u{2764}\u{FE0F}", key: "heart", label: "Heart", icon: Heart },
  { emoji: "\u{1F680}", key: "rocket", label: "Rocket", icon: Rocket },
  { emoji: "\u{1F440}", key: "eyes", label: "Looking", icon: Eye },
  { emoji: "\u{1F64C}", key: "hands", label: "Well done", icon: Hand },
  { emoji: "\u{1F525}", key: "fire", label: "On fire", icon: Flame },
  { emoji: "\u{1F4AF}", key: "hundred", label: "Top", icon: Trophy },
  { emoji: "\u{2705}", key: "done", label: "Done", icon: CircleCheck },
];

const normalizeEmoji = (emoji: string): string => emoji.replace(/\u{FE0F}/gu, "");

/** The icon for a stored reaction; anything unrecognised gets a generic one. */
export function reactionChoice(emoji: string): IconChoice {
  return (
    REACTIONS.find((reaction) => normalizeEmoji(reaction.emoji) === normalizeEmoji(emoji)) ?? {
      key: "other",
      label: "Reaction",
      icon: SmilePlus,
    }
  );
}
