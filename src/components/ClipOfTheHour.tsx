import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
  Dimensions,
  Image,
  Platform
} from 'react-native';
import { TrendingAlgorithm } from '../services/TrendingAlgorithm';
import { Sound } from '../types';
import { PlayIcon, TrendingIcon, ClockIcon } from './Icons';

const { width, height } = Dimensions.get('window');

interface ClipOfTheHourProps {
  onSoundSelect?: (sound: Sound) => void;
  visible?: boolean;
}

export const ClipOfTheHour: React.FC<ClipOfTheHourProps> = ({
  onSoundSelect,
  visible = true
}) => {
  const [clipOfTheHour, setClipOfTheHour] = useState<Sound | null>(null);
  const [loading, setLoading] = useState(true);
  const [timeRemaining, setTimeRemaining] = useState<string>('');
  const [showAnimation, setShowAnimation] = useState(false);
  
  // Animation values
  const slideAnim = useState(new Animated.Value(-300))[0];
  const fadeAnim = useState(new Animated.Value(0))[0];
  const pulseAnim = useState(new Animated.Value(1))[0];
  const glowAnim = useState(new Animated.Value(0))[0];

  const trendingAlgorithm = TrendingAlgorithm.getInstance();

  useEffect(() => {
    if (visible) {
      loadClipOfTheHour();
      startAnimations();
      updateTimeRemaining();
      
      // Update time remaining every minute
      const timeInterval = setInterval(updateTimeRemaining, 60000);
      
      // Refresh clip of the hour every hour
      const refreshInterval = setInterval(() => {
        loadClipOfTheHour();
      }, 60 * 60 * 1000);
      
      return () => {
        clearInterval(timeInterval);
        clearInterval(refreshInterval);
      };
    }
  }, [visible]);

  const loadClipOfTheHour = async () => {
    try {
      setLoading(true);
      const sound = await trendingAlgorithm.getClipOfTheHour();
      
      if (sound && sound.id !== clipOfTheHour?.id) {
        // New clip of the hour detected
        setClipOfTheHour(sound);
        setShowAnimation(true);
        
        // Trigger celebration animation
        setTimeout(() => {
          triggerCelebrationAnimation();
          setShowAnimation(false);
        }, 2000);
      } else if (!clipOfTheHour) {
        // No current clip, set the first one
        setClipOfTheHour(sound);
      }
      
      setLoading(false);
    } catch (error) {
      console.error('ClipOfTheHour: Failed to load clip of the hour:', error);
      setLoading(false);
    }
  };

  const startAnimations = () => {
    // Slide in animation
    Animated.timing(slideAnim, {
      toValue: 0,
      duration: 800,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true
    }).start();

    // Fade in animation
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 600,
      delay: 200,
      useNativeDriver: true
    }).start();

    // Continuous pulse animation for trending icon
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.2,
          duration: 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        })
      ])
    ).start();

    // Glow animation
    Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 2000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        }),
        Animated.timing(glowAnim, {
          toValue: 0,
          duration: 2000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        })
      ])
    ).start();
  };

  const triggerCelebrationAnimation = () => {
    // Create celebration particles or confetti effect
    // This would be implemented with a particle system library
    console.log('🎉 New Clip of the Hour!');
  };

  const updateTimeRemaining = () => {
    const now = new Date();
    const nextHour = new Date(now);
    nextHour.setHours(now.getHours() + 1, 0, 0, 0);
    
    const timeDiff = nextHour.getTime() - now.getTime();
    const minutes = Math.floor(timeDiff / (1000 * 60));
    const seconds = Math.floor((timeDiff % (1000 * 60)) / 1000);
    
    setTimeRemaining(`${minutes}:${seconds.toString().padStart(2, '0')}`);
  };

  const handlePlaySound = () => {
    if (clipOfTheHour && onSoundSelect) {
      onSoundSelect(clipOfTheHour);
    }
  };

  const getCategoryColor = (category: string): string => {
    const colors: Record<string, string> = {
      'tiktok_classics': '#FF0050',
      'movie_quotes': '#FFD700',
      'viral_memes': '#00FF88',
      'internet_culture': '#0088FF',
      'tv_shows': '#FF8800'
    };
    return colors[category] || '#FFFFFF';
  };

  if (!visible) {
    return null;
  }

  return (
    <Animated.View 
      style={[
        styles.container,
        {
          transform: [{ translateX: slideAnim }],
          opacity: fadeAnim
        }
      ]}
    >
      {/* Header */}
      <View style={styles.header}>
        <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
          <TrendingIcon size={24} color="#FF6B35" />
        </Animated.View>
        <Text style={styles.headerTitle}>CLIP OF THE HOUR</Text>
        <View style={styles.timeContainer}>
          <ClockIcon size={16} color="#FFFFFF" />
          <Text style={styles.timeText}>{timeRemaining}</Text>
        </View>
      </View>

      {/* Content */}
      {loading ? (
        <View style={styles.loadingContainer}>
          <Text style={styles.loadingText}>Loading trending sound...</Text>
        </View>
      ) : clipOfTheHour ? (
        <View style={styles.content}>
          {/* Sound Info */}
          <View style={styles.soundInfo}>
            <View style={[styles.categoryBadge, { backgroundColor: getCategoryColor(clipOfTheHour.category) }]}>
              <Text style={styles.categoryText}>
                {clipOfTheHour.category.replace('_', ' ').toUpperCase()}
              </Text>
            </View>
            
            <Text style={styles.soundTitle} numberOfLines={2}>
              {clipOfTheHour.title}
            </Text>
            
            <View style={styles.statsContainer}>
              <View style={styles.stat}>
                <Text style={styles.statLabel}>Uses</Text>
                <Text style={styles.statValue}>{clipOfTheHour.useCount || 0}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statLabel}>Trend Score</Text>
                <Text style={styles.statValue}>{(clipOfTheHour.trendScore || 0).toFixed(2)}</Text>
              </View>
            </View>
          </View>

          {/* Play Button */}
          <TouchableOpacity 
            style={styles.playButton} 
            onPress={handlePlaySound}
            activeOpacity={0.8}
          >
            <Animated.View 
              style={[
                styles.playButtonGlow,
                {
                  opacity: glowAnim
                }
              ]}
            />
            <PlayIcon size={32} color="#FFFFFF" />
          </TouchableOpacity>

          {/* Social Proof */}
          <View style={styles.socialProof}>
            <Text style={styles.socialProofText}>
              🔥 Trending now • {clipOfTheHour.useCount || 0} plays this hour
            </Text>
          </View>
        </View>
      ) : (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No trending sounds right now</Text>
          <Text style={styles.emptySubtext}>Check back in a few minutes!</Text>
        </View>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 60 : 40,
    left: 20,
    right: 20,
    backgroundColor: 'rgba(26, 26, 26, 0.95)',
    borderRadius: 16,
    padding: 20,
    borderWidth: 1,
    borderColor: '#FF6B35',
    shadowColor: '#FF6B35',
    shadowOffset: {
      width: 0,
      height: 0,
    },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
    zIndex: 1000,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  headerTitle: {
    color: '#FF6B35',
    fontSize: 16,
    fontWeight: 'bold',
    letterSpacing: 1,
  },
  timeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
  },
  timeText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 4,
  },
  loadingContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    color: '#FFFFFF',
    fontSize: 16,
    opacity: 0.7,
  },
  content: {
    alignItems: 'center',
  },
  soundInfo: {
    alignItems: 'center',
    marginBottom: 20,
  },
  categoryBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginBottom: 12,
  },
  categoryText: {
    color: '#000000',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  soundTitle: {
    color: '#FFFFFF',
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 24,
  },
  statsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    width: '100%',
    maxWidth: 200,
  },
  stat: {
    alignItems: 'center',
  },
  statLabel: {
    color: '#FFFFFF',
    fontSize: 12,
    opacity: 0.7,
    marginBottom: 4,
  },
  statValue: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
  },
  playButton: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#FF6B35',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
    position: 'relative',
  },
  playButtonGlow: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#FF6B35',
    opacity: 0.3,
  },
  socialProof: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
  },
  socialProofText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
  },
  emptyContainer: {
    alignItems: 'center',
    paddingVertical: 40,
  },
  emptyText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 8,
  },
  emptySubtext: {
    color: '#FFFFFF',
    fontSize: 14,
    opacity: 0.7,
  },
});

// Animation utilities
const animateIn = (animation: Animated.Value, toValue: number, duration: number = 300) => {
  return Animated.timing(animation, {
    toValue,
    duration,
    easing: Easing.out(Easing.cubic),
    useNativeDriver: true,
  });
};

const animateOut = (animation: Animated.Value, toValue: number, duration: number = 300) => {
  return Animated.timing(animation, {
    toValue,
    duration,
    easing: Easing.in(Easing.cubic),
    useNativeDriver: true,
  });
};