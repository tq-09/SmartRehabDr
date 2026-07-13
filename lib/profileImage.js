import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

/** Max width/height after resize (keeps Firestore doc under 1 MiB). */
export const PROFILE_IMAGE_MAX_DIMENSION = 256;
export const PROFILE_IMAGE_COMPRESS = 0.65;
/** Base64 character limit (~300 KB image payload). */
export const PROFILE_IMAGE_MAX_BASE64_LENGTH = 400_000;

/**
 * @param {unknown} profile
 * @returns {string | null}
 */
export function getProfileImageBase64(profile) {
  const img = profile && typeof profile === 'object' ? profile.profileImage : null;
  if (typeof img !== 'string' || !img.trim()) return null;
  const trimmed = img.trim();
  if (trimmed.startsWith('data:')) {
    const comma = trimmed.indexOf(',');
    return comma >= 0 ? trimmed.slice(comma + 1) : null;
  }
  return trimmed;
}

/**
 * @param {string | null | undefined} base64
 * @returns {string | null}
 */
export function profileImageToDataUri(base64) {
  if (!base64 || typeof base64 !== 'string') return null;
  const trimmed = base64.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('data:')) return trimmed;
  return `data:image/jpeg;base64,${trimmed}`;
}

/**
 * Pick an image, compress/resize, return raw Base64 (no data-URI prefix).
 * @returns {Promise<string | null>} null if user cancelled
 */
export async function pickCompressProfileImageBase64() {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    const err = new Error('PERMISSION_DENIED');
    err.code = 'PERMISSION_DENIED';
    throw err;
  }

  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
  });

  if (result.canceled || !result.assets?.[0]?.uri) {
    return null;
  }

  const manipulated = await manipulateAsync(
    result.assets[0].uri,
    [{ resize: { width: PROFILE_IMAGE_MAX_DIMENSION, height: PROFILE_IMAGE_MAX_DIMENSION } }],
    { compress: PROFILE_IMAGE_COMPRESS, format: SaveFormat.JPEG, base64: true }
  );

  const base64 = manipulated.base64;
  if (!base64) {
    const err = new Error('ENCODE_FAILED');
    err.code = 'ENCODE_FAILED';
    throw err;
  }
  if (base64.length > PROFILE_IMAGE_MAX_BASE64_LENGTH) {
    const err = new Error('TOO_LARGE');
    err.code = 'TOO_LARGE';
    throw err;
  }

  return base64;
}
