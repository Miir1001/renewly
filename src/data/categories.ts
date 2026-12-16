import type { CategoryId } from '../lib/types';

export interface Category {
  id: CategoryId;
  name: string;
  /** Ionicons glyph name. */
  icon: string;
  color: string;
}

export const CATEGORIES: Category[] = [
  { id: 'entertainment', name: 'Entertainment', icon: 'film-outline', color: '#E05B60' },
  { id: 'music', name: 'Music & Audio', icon: 'musical-notes-outline', color: '#26A269' },
  { id: 'productivity', name: 'Productivity', icon: 'briefcase-outline', color: '#3478F6' },
  { id: 'ai', name: 'AI tools', icon: 'sparkles-outline', color: '#8E5CF7' },
  { id: 'cloud', name: 'Cloud storage', icon: 'cloud-outline', color: '#2FA8D5' },
  { id: 'fitness', name: 'Fitness', icon: 'barbell-outline', color: '#E5A33B' },
  { id: 'education', name: 'Education', icon: 'school-outline', color: '#5856D6' },
  { id: 'news', name: 'News & Reading', icon: 'newspaper-outline', color: '#8A6D3B' },
  { id: 'gaming', name: 'Gaming', icon: 'game-controller-outline', color: '#D4508A' },
  { id: 'utilities', name: 'Utilities', icon: 'construct-outline', color: '#6B7785' },
  { id: 'other', name: 'Other', icon: 'ellipsis-horizontal-circle-outline', color: '#777F8B' },
];

export function getCategory(id: CategoryId): Category {
  return CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[CATEGORIES.length - 1];
}
