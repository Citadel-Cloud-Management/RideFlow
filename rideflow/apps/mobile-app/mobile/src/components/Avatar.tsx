import React from 'react';
import { View, Image, Text, StyleSheet, ViewStyle } from 'react-native';

interface AvatarProps {
  source?: string | null;
  name?: string;
  size?: 'small' | 'medium' | 'large' | 'xlarge';
  style?: ViewStyle;
  showBadge?: boolean;
  badgeColor?: string;
}

export function Avatar({
  source,
  name,
  size = 'medium',
  style,
  showBadge = false,
  badgeColor = '#22C55E',
}: AvatarProps) {
  const getInitials = (name: string) => {
    const parts = name.split(' ');
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return name.substring(0, 2).toUpperCase();
  };

  const sizeStyles = {
    small: { width: 32, height: 32, borderRadius: 16, fontSize: 12 },
    medium: { width: 48, height: 48, borderRadius: 24, fontSize: 16 },
    large: { width: 64, height: 64, borderRadius: 32, fontSize: 20 },
    xlarge: { width: 96, height: 96, borderRadius: 48, fontSize: 28 },
  };

  const sizeStyle = sizeStyles[size];

  return (
    <View style={[styles.container, { width: sizeStyle.width, height: sizeStyle.height }, style]}>
      {source ? (
        <Image
          source={{ uri: source }}
          style={[styles.image, { borderRadius: sizeStyle.borderRadius }]}
        />
      ) : (
        <View
          style={[
            styles.placeholder,
            { borderRadius: sizeStyle.borderRadius },
          ]}
        >
          <Text style={[styles.initials, { fontSize: sizeStyle.fontSize }]}>
            {name ? getInitials(name) : '?'}
          </Text>
        </View>
      )}
      {showBadge && (
        <View style={[styles.badge, { backgroundColor: badgeColor }]} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  placeholder: {
    width: '100%',
    height: '100%',
    backgroundColor: '#E5E7EB',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: {
    fontWeight: '600',
    color: '#6B7280',
  },
  badge: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: '#FFF',
  },
});
