// Monitored-apps catalogue (Shaun, 2026-12-22).
//
// "Monitored" means TIME ONLY: how long the child spends in the app,
// daily limits, downtime and blocking. Beso cannot and will not read
// messages inside these apps — see docs/PRIVACY_AND_ENCRYPTION.md.
// Danger-word alerts come from Beso's own supervised browser/search,
// never from inside TikTok/Messenger/Snapchat/WhatsApp/etc.
//
// Default limits are starting points for a parent to change, not
// recommendations carved in stone: 60 minutes for the main social /
// messaging / video / games / browser apps children live in, 30 for
// lighter or more adult-leaning ones (Reddit, X, BeReal, Threads).
// androidPackage is the app's well-known Android ID, used by the
// future Android usage reporting; iOS uses opaque Family Controls
// tokens chosen by the parent on the child's device, so there is no
// iOS identifier to store here.

const APP_CATALOGUE = [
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

module.exports = { APP_CATALOGUE };
