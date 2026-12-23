// src/screens/onboarding/tasteOptions.js
// The interests shown on step 2 of onboarding.
//
// This was a list of drink types — cocktails, wine, whisky, beer, sake,
// natural wine, tequila — eight of twelve options. It was the most
// drinks-forward screen in the product and it was the SECOND thing a new
// member ever saw, which set the expectation that this is an app about what
// you drink rather than where you go and who with.
//
// These are about places and moments instead, which is what the feed, Explore
// and the Places pillar are actually built around. "Zero-proof" is gone too:
// it only read as a category because the list around it was alcohol, and a
// people-first list does not need to carve out an exception.
//
// The `key` values are saved into user.drinks.tastes and drive Explore's
// editorial sections and suggestions when an account is too new for real
// signal.

const OPTIONS = [
  { key: 'rooftops',     label: 'Rooftops & views',   icon: 'sunny-outline' },
  { key: 'food',         label: 'Somewhere to eat',   icon: 'restaurant-outline' },
  { key: 'live_music',   label: 'Live music',         icon: 'musical-notes-outline' },
  { key: 'coffee_tea',   label: 'Coffee & tea',       icon: 'cafe-outline' },
  { key: 'travel',       label: 'Travel',             icon: 'compass-outline' },
  { key: 'hosting',      label: 'Hosting',            icon: 'people-outline' },
  { key: 'art_culture',  label: 'Art & culture',      icon: 'color-palette-outline' },
  { key: 'outdoors',     label: 'Outdoors',           icon: 'leaf-outline' },
  { key: 'markets',      label: 'Markets',            icon: 'basket-outline' },
  { key: 'late_nights',  label: 'Late nights',        icon: 'moon-outline' },
  { key: 'neighbourhood',label: 'My neighbourhood',   icon: 'home-outline' },
  { key: 'hidden_gems',  label: 'Hidden gems',        icon: 'sparkles-outline' },
];

export default OPTIONS;
