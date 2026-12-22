// Monitored-apps catalogue (Shaun, 2026-12-22) — mirror of
// server/catalogue.js; keep the two in step.
//
// "Monitored" means TIME ONLY: how long the child spends in the app,
// daily limits, downtime and blocking. Beso cannot and will not read
// messages inside these apps — see docs/PRIVACY_AND_ENCRYPTION.md.
// Danger-word alerts come from Beso's own supervised browser/search,
// never from inside TikTok/Messenger/Snapchat/WhatsApp/etc.

export interface CatalogueApp {
  appName: string;
  category: 'Social' | 'Messaging' | 'Video' | 'Games' | 'Community' | 'Browser';
  defaultLimitMinutes: number;
  androidPackage: string | null;
}

export const APP_CATALOGUE: CatalogueApp[] = [
  { appName: 'TikTok', category: 'Social', defaultLimitMinutes: 60, androidPackage: 'com.zhiliaoapp.musically' },
  { appName: 'Messenger', category: 'Messaging', defaultLimitMinutes: 60, androidPackage: 'com.facebook.orca' },
  { appName: 'Snapchat', category: 'Social', defaultLimitMinutes: 60, androidPackage: 'com.snapchat.android' },
  { appName: 'WhatsApp', category: 'Messaging', defaultLimitMinutes: 60, androidPackage: 'com.whatsapp' },
  { appName: 'Instagram', category: 'Social', defaultLimitMinutes: 60, androidPackage: 'com.instagram.android' },
  { appName: 'YouTube', category: 'Video', defaultLimitMinutes: 60, androidPackage: 'com.google.android.youtube' },
  { appName: 'Roblox', category: 'Games', defaultLimitMinutes: 60, androidPackage: 'com.roblox.client' },
  { appName: 'Discord', category: 'Community', defaultLimitMinutes: 60, androidPackage: 'com.discord' },
  { appName: 'Telegram', category: 'Messaging', defaultLimitMinutes: 60, androidPackage: 'org.telegram.messenger' },
  { appName: 'Reddit', category: 'Community', defaultLimitMinutes: 30, androidPackage: 'com.reddit.frontpage' },
  { appName: 'X', category: 'Social', defaultLimitMinutes: 30, androidPackage: 'com.twitter.android' },
  { appName: 'BeReal', category: 'Social', defaultLimitMinutes: 30, androidPackage: 'com.bereal.ft' },
  { appName: 'Threads', category: 'Social', defaultLimitMinutes: 30, androidPackage: 'com.instagram.barcelona' },
  { appName: 'Chrome', category: 'Browser', defaultLimitMinutes: 60, androidPackage: 'com.android.chrome' },
  { appName: 'Safari', category: 'Browser', defaultLimitMinutes: 60, androidPackage: null },
];
