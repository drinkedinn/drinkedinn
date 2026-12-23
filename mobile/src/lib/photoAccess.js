// src/lib/photoAccess.js
// Whether the photo library may be opened.
//
// On iOS the library picker runs in its own process and hands the app only the
// photo the member chooses, so it needs no photo-library permission at all
// (expo-image-picker's launchImageLibraryAsync checks none). Asking anyway put
// up "would like full access to your Photo Library" before every pick: a
// request for far more than the app ever reads, and one App Review questions.
//
// Android keeps its request. On Android 13+ it resolves at once without a
// prompt; on 12 and older it is the storage permission the manifest caps at
// API 32.

import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

export async function ensureLibraryAccess() {
  if (Platform.OS === 'ios') return { granted: true };
  return ImagePicker.requestMediaLibraryPermissionsAsync();
}
