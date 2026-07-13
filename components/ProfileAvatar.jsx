import { Image } from 'expo-image';
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { COLORS } from '../constants/theme';
import { getProfileImageBase64, profileImageToDataUri } from '../lib/profileImage';

/**
 * @param {{
 *   profile?: Record<string, unknown> | null,
 *   initials: string,
 *   size?: number,
 *   style?: import('react-native').ViewStyle,
 *   textStyle?: import('react-native').TextStyle,
 *   filled?: boolean,
 * }} props
 */
export function ProfileAvatar({
  profile,
  initials,
  size = 40,
  style,
  textStyle,
  filled = false,
}) {
  const uri = profileImageToDataUri(getProfileImageBase64(profile));
  const radius = size / 2;

  if (uri) {
    return (
      <Image
        source={{ uri }}
        style={[{ width: size, height: size, borderRadius: radius }, style]}
        contentFit="cover"
        accessibilityLabel="Profile photo"
      />
    );
  }

  return (
    <View
      style={[
        styles.placeholder,
        {
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor: filled ? COLORS.primary : '#E8EEF5',
        },
        style,
      ]}
    >
      <Text
        style={[
          styles.initials,
          {
            fontSize: size * 0.35,
            color: filled ? COLORS.white : COLORS.primary,
          },
          textStyle,
        ]}
      >
        {initials}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  placeholder: { justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  initials: { fontWeight: 'bold' },
});
