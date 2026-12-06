// permissions.ts — the permission checklist for the setup guide.
//
// Every permission here must be turned on ON THE CHILD'S DEVICE, with
// the parent sitting with the child. None of them can be turned on
// remotely from the parent's phone, and none of them can be turned on
// by the app itself — iOS and Android both require the person holding
// the phone to grant them in Settings / the system prompt.
//
// The checklist is data, not a claim: each item has a `howTo` a parent
// can follow, and `checked` starts false. The real app flips `checked`
// by actually querying the permission / native module at setup time;
// in this scaffold the parent ticks each item as they do it, and the
// guide says so honestly. Do not mark a permission as granted unless
// the system says it is.

export type DevicePlatform = 'ios' | 'android';

export interface PermissionItem {
  id: string;
  platform: DevicePlatform;
  /** Short name shown in the checklist. */
  name: string;
  /** Why the app needs it, in plain words. */
  why: string;
  /** Exact steps the parent follows on the child's device. */
  howTo: string;
  /** What still works if this one is off. */
  ifOff: string;
}

export const IOS_PERMISSIONS: PermissionItem[] = [
  {
    id: 'ios-family-sharing',
    platform: 'ios',
    name: 'Apple Family Sharing — parent as organiser / guardian',
    why: 'This is how Apple knows you are the parent. Screen Time controls only work for a child in your Family Sharing group.',
    howTo: 'On the parent iPhone: Settings → Family → add the child (or invite them). The child needs an Apple ID in your family — under-13s get a child Apple ID you create.',
    ifOff: 'Screen Time limits and app blocking cannot be set at all.',
  },
  {
    id: 'ios-screen-time',
    platform: 'ios',
    name: 'Screen Time authorisation (FamilyControls)',
    why: 'Lets the app set time limits and block apps / categories on the child’s iPhone or iPad.',
    howTo: 'On the child’s device, with the parent present: open Connected, Not Consumed → Setup guide → “Turn on Screen Time” → approve with the parent’s Apple ID when asked. The app needs the Family Controls (Distribution) entitlement first — see docs/ENTITLEMENT_REQUEST.md.',
    ifOff: 'No limits, no app blocking. Location and alerts in the supervised browser still work.',
  },
  {
    id: 'ios-location-always',
    platform: 'ios',
    name: 'Location — Always',
    why: 'So the parent can see where the child is, and get arrival alerts for safe places like home and school.',
    howTo: 'On the child’s device: Settings → Privacy & Security → Location Services → Connected, Not Consumed → “Always”. Say yes to background location when asked.',
    ifOff: 'No location on the map, no safe-place arrival alerts.',
  },
  {
    id: 'ios-notifications',
    platform: 'ios',
    name: 'Notifications',
    why: 'So the child sees “time is nearly up” and bedtime warnings on their own phone.',
    howTo: 'On the child’s device: Settings → Notifications → Connected, Not Consumed → Allow Notifications.',
    ifOff: 'The child gets no on-device warnings; limits still apply silently.',
  },
];

export const ANDROID_PERMISSIONS: PermissionItem[] = [
  {
    id: 'android-usage-access',
    platform: 'android',
    name: 'Usage access (UsageStatsManager)',
    why: 'Lets the app see how long each app has been used, so daily and per-app limits work.',
    howTo: 'On the child’s device: Settings → Apps → Special app access → Usage access → Connected, Not Consumed → Allow. The app opens this Settings page for you — you still have to tap Allow yourself.',
    ifOff: 'No usage times, no per-app or daily limits.',
  },
  {
    id: 'android-accessibility',
    platform: 'android',
    name: 'Accessibility service',
    why: 'Lets the app step in the moment a blocked app is opened, and bring the child back to the home screen.',
    howTo: 'On the child’s device: Settings → Accessibility → Installed services / Downloaded apps → Connected, Not Consumed → turn it on and confirm. Google Play only allows this for blocking apps — it must never be used to read other apps.',
    ifOff: 'Blocked apps are not stopped in real time; limits still apply when the app next checks.',
  },
  {
    id: 'android-overlay',
    platform: 'android',
    name: 'Display over other apps (overlay)',
    why: 'Lets the app show the “time is up” screen over a blocked app.',
    howTo: 'On the child’s device: Settings → Apps → Special app access → Display over other apps → Connected, Not Consumed → Allow.',
    ifOff: 'No “time is up” overlay; the child is sent back to the home screen instead.',
  },
  {
    id: 'android-location-always',
    platform: 'android',
    name: 'Location — Allow all the time',
    why: 'So the parent can see where the child is, and get arrival alerts for safe places.',
    howTo: 'On the child’s device: Settings → Location → App permissions → Connected, Not Consumed → “Allow all the time”. Keep the foreground location service on.',
    ifOff: 'No location on the map, no safe-place arrival alerts.',
  },
  {
    id: 'android-notifications',
    platform: 'android',
    name: 'Notifications',
    why: 'So the child sees “time is nearly up” and bedtime warnings on their own phone.',
    howTo: 'On the child’s device: Settings → Notifications → Connected, Not Consumed → Allow.',
    ifOff: 'The child gets no on-device warnings; limits still apply silently.',
  },
];

export function permissionsFor(platform: DevicePlatform): PermissionItem[] {
  return platform === 'ios' ? IOS_PERMISSIONS : ANDROID_PERMISSIONS;
}
