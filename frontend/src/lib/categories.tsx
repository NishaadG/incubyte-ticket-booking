import { Drama, Music, Presentation, Trophy, type LucideIcon } from 'lucide-react';
import type { Category } from '../api/types';

/** Each category's gradient and icon (docs/DESIGN.md, A#38): events have no images. */
export const CATEGORY_STYLE: Record<Category, { label: string; gradient: string; Icon: LucideIcon }> = {
  concert: { label: 'Concert', gradient: 'from-violet-500 to-fuchsia-500', Icon: Music },
  conference: { label: 'Conference', gradient: 'from-sky-500 to-indigo-500', Icon: Presentation },
  sports: { label: 'Sports', gradient: 'from-emerald-500 to-lime-500', Icon: Trophy },
  theatre: { label: 'Theatre', gradient: 'from-rose-500 to-amber-500', Icon: Drama },
};
