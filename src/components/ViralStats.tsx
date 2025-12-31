import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { COLORS, SPACING, FONTS, SIZES } from '../constants/theme';

interface ViralStatsProps {
  coefficient: number;
  soundsShared: number;
  friendsJoined: number;
}

const ViralStats: React.FC<ViralStatsProps> = ({
  coefficient,
  soundsShared,
  friendsJoined
}) => {
  return (
    <View style={styles.container}>
      <LinearGradient
        colors={[COLORS.primary, COLORS.secondary]}
        style={styles.gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
      >
        <View style={styles.statRow}>
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{coefficient.toFixed(1)}x</Text>
            <Text style={styles.statLabel}>Viral Score</Text>
          </View>
          
          <View style={styles.statDivider} />
          
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{soundsShared}</Text>
            <Text style={styles.statLabel}>Sounds Shared</Text>
          </View>
          
          <View style={styles.statDivider} />
          
          <View style={styles.statItem}>
            <Text style={styles.statValue}>{friendsJoined}</Text>
            <Text style={styles.statLabel}>Friends Joined</Text>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.md,
    borderRadius: 15,
    overflow: 'hidden',
  },
  gradient: {
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  statItem: {
    alignItems: 'center',
    flex: 1,
  },
  statValue: {
    fontSize: SIZES.xl,
    fontWeight: 'bold',
    color: 'white',
    fontFamily: FONTS.bold,
  },
  statLabel: {
    fontSize: SIZES.xs,
    color: 'rgba(255, 255, 255, 0.8)',
    fontFamily: FONTS.regular,
    marginTop: SPACING.xs / 2,
  },
  statDivider: {
    width: 1,
    height: 30,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
});

export default ViralStats;