import type { CategoryId } from '../lib/types';

/**
 * Searchable service catalog. Brand logos are not bundled; the app shows a
 * coloured monogram instead. `cancelUrl` is only set where the provider has a
 * stable official account/cancellation page; otherwise users go to `website`.
 *
 * Reference prices are intentionally absent: prices vary by country and change
 * often, so users always enter what they actually pay.
 */
export interface CatalogService {
  id: string;
  name: string;
  category: CategoryId;
  website: string;
  cancelUrl?: string;
  color: string;
}

export const CATALOG: CatalogService[] = [
  { id: 'netflix', name: 'Netflix', category: 'entertainment', website: 'https://www.netflix.com', cancelUrl: 'https://www.netflix.com/cancelplan', color: '#E50914' },
  { id: 'disney-plus', name: 'Disney+', category: 'entertainment', website: 'https://www.disneyplus.com', cancelUrl: 'https://www.disneyplus.com/account', color: '#113CCF' },
  { id: 'youtube-premium', name: 'YouTube Premium', category: 'entertainment', website: 'https://www.youtube.com/premium', cancelUrl: 'https://www.youtube.com/paid_memberships', color: '#FF0000' },
  { id: 'prime-video', name: 'Prime Video', category: 'entertainment', website: 'https://www.primevideo.com', color: '#1A98FF' },
  { id: 'max', name: 'Max', category: 'entertainment', website: 'https://www.max.com', color: '#002BE7' },
  { id: 'apple-tv', name: 'Apple TV+', category: 'entertainment', website: 'https://tv.apple.com', cancelUrl: 'https://support.apple.com/en-us/118428', color: '#1D1D1F' },
  { id: 'spotify', name: 'Spotify', category: 'music', website: 'https://www.spotify.com', cancelUrl: 'https://www.spotify.com/account/subscription/', color: '#1DB954' },
  { id: 'apple-music', name: 'Apple Music', category: 'music', website: 'https://music.apple.com', cancelUrl: 'https://support.apple.com/en-us/118428', color: '#FA243C' },
  { id: 'youtube-music', name: 'YouTube Music', category: 'music', website: 'https://music.youtube.com', cancelUrl: 'https://www.youtube.com/paid_memberships', color: '#FF0000' },
  { id: 'audible', name: 'Audible', category: 'music', website: 'https://www.audible.com', color: '#F8991C' },
  { id: 'notion', name: 'Notion', category: 'productivity', website: 'https://www.notion.so', color: '#191919' },
  { id: 'microsoft-365', name: 'Microsoft 365', category: 'productivity', website: 'https://www.microsoft.com/microsoft-365', cancelUrl: 'https://account.microsoft.com/services', color: '#D83B01' },
  { id: 'adobe-cc', name: 'Adobe Creative Cloud', category: 'productivity', website: 'https://www.adobe.com/creativecloud.html', cancelUrl: 'https://account.adobe.com/plans', color: '#DA1F26' },
  { id: 'figma', name: 'Figma', category: 'productivity', website: 'https://www.figma.com', color: '#A259FF' },
  { id: 'canva', name: 'Canva Pro', category: 'productivity', website: 'https://www.canva.com', color: '#00C4CC' },
  { id: 'chatgpt', name: 'ChatGPT Plus', category: 'ai', website: 'https://chatgpt.com', color: '#10A37F' },
  { id: 'claude', name: 'Claude Pro', category: 'ai', website: 'https://claude.ai', color: '#D97757' },
  { id: 'gemini', name: 'Google AI', category: 'ai', website: 'https://one.google.com', color: '#4285F4' },
  { id: 'github-copilot', name: 'GitHub Copilot', category: 'ai', website: 'https://github.com/features/copilot', cancelUrl: 'https://github.com/settings/billing', color: '#24292F' },
  { id: 'midjourney', name: 'Midjourney', category: 'ai', website: 'https://www.midjourney.com', color: '#0B0B0B' },
  { id: 'icloud', name: 'iCloud+', category: 'cloud', website: 'https://www.icloud.com', cancelUrl: 'https://support.apple.com/en-us/118428', color: '#3693F3' },
  { id: 'google-one', name: 'Google One', category: 'cloud', website: 'https://one.google.com', cancelUrl: 'https://one.google.com/settings', color: '#1A73E8' },
  { id: 'dropbox', name: 'Dropbox', category: 'cloud', website: 'https://www.dropbox.com', cancelUrl: 'https://www.dropbox.com/account/plan', color: '#0061FF' },
  { id: 'onedrive', name: 'OneDrive', category: 'cloud', website: 'https://www.microsoft.com/microsoft-365/onedrive', cancelUrl: 'https://account.microsoft.com/services', color: '#0078D4' },
  { id: 'strava', name: 'Strava', category: 'fitness', website: 'https://www.strava.com', color: '#FC4C02' },
  { id: 'gym', name: 'Gym membership', category: 'fitness', website: '', color: '#E5A33B' },
  { id: 'duolingo', name: 'Duolingo Max', category: 'education', website: 'https://www.duolingo.com', color: '#58CC02' },
  { id: 'coursera', name: 'Coursera Plus', category: 'education', website: 'https://www.coursera.org', color: '#0056D2' },
  { id: 'medium', name: 'Medium', category: 'news', website: 'https://medium.com', color: '#000000' },
  { id: 'xbox-game-pass', name: 'Xbox Game Pass', category: 'gaming', website: 'https://www.xbox.com/xbox-game-pass', cancelUrl: 'https://account.microsoft.com/services', color: '#107C10' },
  { id: 'playstation-plus', name: 'PlayStation Plus', category: 'gaming', website: 'https://www.playstation.com/ps-plus/', color: '#00439C' },
  { id: 'nintendo-online', name: 'Nintendo Switch Online', category: 'gaming', website: 'https://www.nintendo.com/switch/online/', color: '#E60012' },
  { id: '1password', name: '1Password', category: 'utilities', website: 'https://1password.com', color: '#0572EC' },
  { id: 'vpn', name: 'VPN service', category: 'utilities', website: '', color: '#6B7785' },
];

export function getService(id?: string): CatalogService | undefined {
  return id ? CATALOG.find((s) => s.id === id) : undefined;
}

export function searchCatalog(query: string): CatalogService[] {
  const q = query.trim().toLowerCase();
  if (!q) return CATALOG;
  return CATALOG.filter((s) => s.name.toLowerCase().includes(q) || s.category.includes(q));
}
