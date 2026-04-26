import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ImageBackground } from 'react-native';

interface PromoCardProps {
  title: string;
  description: string;
  code?: string;
  discount: string;
  backgroundColor?: string;
  onPress?: () => void;
}

export function PromoCard({
  title,
  description,
  code,
  discount,
  backgroundColor = '#1A1A2E',
  onPress,
}: PromoCardProps) {
  return (
    <TouchableOpacity
      style={[styles.container, { backgroundColor }]}
      onPress={onPress}
      activeOpacity={0.9}
      disabled={!onPress}
    >
      <View style={styles.content}>
        <View style={styles.left}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.description}>{description}</Text>
          {code && (
            <View style={styles.codeContainer}>
              <Text style={styles.codeLabel}>Code: </Text>
              <Text style={styles.code}>{code}</Text>
            </View>
          )}
        </View>
        <View style={styles.right}>
          <Text style={styles.discount}>{discount}</Text>
          <Text style={styles.discountLabel}>OFF</Text>
        </View>
      </View>
      <View style={styles.decoration}>
        <View style={styles.circle1} />
        <View style={styles.circle2} />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: 20,
    overflow: 'hidden',
    marginVertical: 8,
  },
  content: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
  },
  left: {
    flex: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FFF',
    marginBottom: 4,
  },
  description: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 12,
  },
  codeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  codeLabel: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.7)',
  },
  code: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#FFF',
  },
  right: {
    alignItems: 'center',
    marginLeft: 16,
  },
  discount: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#FFF',
  },
  discountLabel: {
    fontSize: 14,
    color: 'rgba(255,255,255,0.8)',
    fontWeight: '600',
  },
  decoration: {
    position: 'absolute',
    right: -20,
    top: -20,
  },
  circle1: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: 'rgba(255,255,255,0.1)',
    position: 'absolute',
    right: 0,
    top: 0,
  },
  circle2: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: 'rgba(255,255,255,0.05)',
    position: 'absolute',
    right: 40,
    top: 60,
  },
});
