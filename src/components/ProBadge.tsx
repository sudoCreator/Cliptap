import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, SPACING, FONTS, SIZES } from '../constants/theme';

const ProBadge: React.FC = () => {
  return (
    <LinearGradient
      colors={['#FFD700', '#FFA500']}
      style={styles.badge}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 0 }}
    >
      <Text style={styles.badgeText}>PRO</Text>
    </LinearGradient>
  );
};

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs / 2,
    borderRadius: 10,
    marginLeft: SPACING.xs,
  },
  badgeText: {
    fontSize: SIZES.xs,
    fontWeight: 'bold',
    color: 'white',
    fontFamily: FONTS.bold,
  },
});

export default ProBadge;