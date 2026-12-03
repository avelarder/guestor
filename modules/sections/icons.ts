import { Armchair } from "lucide-react";
import { Baby } from "lucide-react";
import { Bath } from "lucide-react";
import { BedDouble } from "lucide-react";
import { Bike } from "lucide-react";
import { Briefcase } from "lucide-react";
import { Car } from "lucide-react";
import { CookingPot } from "lucide-react";
import { DoorOpen } from "lucide-react";
import { Dumbbell } from "lucide-react";
import { Flame } from "lucide-react";
import { House } from "lucide-react";
import { KeyRound } from "lucide-react";
import { Lamp } from "lucide-react";
import { MapPin } from "lucide-react";
import { Package } from "lucide-react";
import { Shirt } from "lucide-react";
import { Sofa } from "lucide-react";
import { Sun } from "lucide-react";
import { Trash2 } from "lucide-react";
import { Trees } from "lucide-react";
import { Tv } from "lucide-react";
import { Utensils } from "lucide-react";
import { WashingMachine } from "lucide-react";
import { Waves } from "lucide-react";
import { Wine } from "lucide-react";
import type { LucideIcon } from "lucide-react";

import type { SectionKind } from "./schema";

export const SECTION_ICONS = {
  "bed-double": BedDouble,
  bath: Bath,
  "cooking-pot": CookingPot,
  utensils: Utensils,
  sofa: Sofa,
  armchair: Armchair,
  tv: Tv,
  lamp: Lamp,
  baby: Baby,
  shirt: Shirt,
  "door-open": DoorOpen,
  briefcase: Briefcase,
  wine: Wine,
  car: Car,
  "washing-machine": WashingMachine,
  dumbbell: Dumbbell,
  waves: Waves,
  trees: Trees,
  flame: Flame,
  bike: Bike,
  sun: Sun,
  "trash-2": Trash2,
  package: Package,
  "key-round": KeyRound,
  "map-pin": MapPin,
  house: House,
} as const;

export type SectionIconKey = keyof typeof SECTION_ICONS;

export const SECTION_ICON_KEYS = Object.keys(SECTION_ICONS) as SectionIconKey[];

export function isSectionIconKey(value: string): value is SectionIconKey {
  return value in SECTION_ICONS;
}

export const DEFAULT_ICON: Record<SectionKind, SectionIconKey> = {
  inside: "house",
  outside: "trees",
};

export function resolveSectionIcon(
  icon: string | null,
  kind: SectionKind,
): LucideIcon {
  if (icon !== null && isSectionIconKey(icon)) {
    return SECTION_ICONS[icon];
  }
  return SECTION_ICONS[DEFAULT_ICON[kind]];
}
