import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
  Dimensions,
  Platform,
  Alert,
  StatusBar,
  SafeAreaView
} from 'react-native';
import Sound from 'react-native-sound';
import { 
  ShareIcon, 
  CameraIcon, 
  DownloadIcon, 
  SkipIcon,
  PlayIcon,
  TrendingIcon,
  ClockIcon
} from './src/components/Icons';
import { EnhancedAudioEngine } from './src/services/EnhancedAudioEngine';
import { EnhancedShareService } from './src/services/EnhancedShareService';
import { Analytics } from './src/services/Analytics';
import { DeviceInfo } from './src/utils/DeviceInfo';
import { Sound as SoundType } from './src/types';
import { TrendingAlgorithm } from './src/services/TrendingAlgorithm';
import { ClipOfTheHour } from './src/components/ClipOfTheHour';
import { QRCodeService } from './src/services/QRCodeService';

const { width, height } = Dimensions.get('window');

const AppPhase2: React.FC = () => {
  const [currentSound, setCurrentSound] = useState<SoundType | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [useCount, setUseCount] = useState(0);
  const [showClipOfTheHour, setShowClipOfTheHour] = useState(true);
  const [cacheStats, setCacheStats] = useState<any>(null);
  const [trendingScore, setTrendingScore] = useState(0);
  
  // Animation values
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const glowAnim = useRef(new Animated.Value(0)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  
  // Services
  const audioEngine = useRef(new EnhancedAudioEngine()).current;
  const shareService = useRef(new EnhancedShareService()).current;
  const analytics = useRef(new Analytics()).current;
  const trendingAlgorithm = useRef(TrendingAlgorithm.getInstance()).current;
  const qrCodeService = useRef(QRCodeService.getInstance()).current;

  useEffect(() => {
    initializeApp();
    startAnimations();
    
    return () => {
      audioEngine.cleanup();
      trendingAlgorithm.cleanup();
      qrCodeService.cleanup();
    };
  }, []);

  const initializeApp = async () => {
    try {
      console.log('ClipTap Phase 2: Initializing...');
      
      // Initialize all services
      await audioEngine.initialize();
      await analytics.initialize();
      await trendingAlgorithm.initialize();
      
      // Load initial sound
      await loadNextSound();
      
      // Update cache stats
      updateCacheStats();
      
      console.log('ClipTap Phase 2: Initialization complete');
      
    } catch (error) {
      console.error('ClipTap Phase 2: Initialization failed:', error);
      Alert.alert('Error', 'Failed to initialize app. Please restart.');
    }
  };

  const startAnimations = () => {
    // Pulsing animation for main button
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.1,
          duration: 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 1000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    ).start();

    // Glow animation
    Animated.loop(
      Animated.sequence([
        Animated.timing(glowAnim, {
          toValue: 1,
          duration: 2000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(glowAnim, {
          toValue: 0,
          duration: 2000,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    ).start();
  };

  const loadNextSound = async () => {
    try {
      const sound = await audioEngine.getNextSound();
      setCurrentSound(sound);
      setTrendingScore(sound.trendScore || 0);
    } catch (error) {
      console.error('Failed to load next sound:', error);
    }
  };

  const updateCacheStats = () => {
    const stats = audioEngine.getCacheStats();
    setCacheStats(stats);
    
    // Update stats every 30 seconds
    setTimeout(updateCacheStats, 30000);
  };

  const handleTap = async () => {
    if (!currentSound || isPlaying) return;

    setIsPlaying(true);
    
    try {
      // Play current sound
      await audioEngine.playSound(currentSound);
      
      // Track usage
      setUseCount(prev => prev + 1);
      await analytics.trackEvent('sound_play', {
        soundId: currentSound.id,
        useCount: useCount + 1,
        trendingScore: currentSound.trendScore || 0
      });

      // Trigger haptic feedback
      if (Platform.OS === 'ios') {
        // Add haptic feedback
      }

      // Load next sound after a short delay
      setTimeout(async () => {
        await loadNextSound();
        setIsPlaying(false);
      }, 1500);

    } catch (error) {
      console.error('Playback failed:', error);
      setIsPlaying(false);
    }
  };

  const handleShare = async () => {
    if (!currentSound) return;

    try {
      await analytics.trackEvent('share_attempt', {
        soundId: currentSound.id,
        trendingScore: currentSound.trendScore || 0
      });

      const result = await shareService.shareSound(currentSound);
      
      if (result.success) {
        await analytics.trackEvent('share_success', {
          soundId: currentSound.id,
          shareType: result.shareType,
          trendingScore: currentSound.trendScore || 0
        });
        
        // Show success feedback
        showShareSuccess();
      }
    } catch (error) {
      console.error('Share failed:', error);
      Alert.alert('Share Failed', 'Unable to share this sound. Please try again.');
    }
  };

  const showShareSuccess = () => {
    // Brief visual feedback for successful share
    Animated.sequence([
      Animated.timing(fadeAnim, {
        toValue: 0.7,
        duration: 200,
        useNativeDriver: true
      }),
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 200,
        useNativeDriver: true
      })
    ]).start();
  };

  const handleRemix = () => {
    // Placeholder for remix functionality
    Alert.alert('Coming Soon', 'Remix feature will be available in the next update!');
  };

  const handleSave = async () => {
    if (!currentSound) return;

    try {
      await shareService.saveSound(currentSound);
      await analytics.trackEvent('save_sound', {
        soundId: currentSound.id,
        trendingScore: currentSound.trendScore || 0
      });
      
      // Show success feedback
      Alert.alert('Saved', 'Sound saved to your collection!');
    } catch (error) {
      console.error('Save failed:', error);
      Alert.alert('Save Failed', 'Unable to save this sound.');
    }
  };

  const handleNext = () => {
    if (isPlaying) return;
    loadNextSound();
  };

  const handleClipOfTheHourSelect = (sound: SoundType) => {
    setCurrentSound(sound);
    setTrendingScore(sound.trendScore || 0);
    setShowClipOfTheHour(false);
  };

  const toggleClipOfTheHour = () => {
    setShowClipOfTheHour(!showClipOfTheHour);
  };

  const getTrendingColor = (score: number): string => {
    if (score > 0.8) return '#FF0050';
    if (score > 0.5) return '#FF6B35';
    if (score > 0.2) return '#FFD700';
    return '#FFFFFF';
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor="#000000" />
      
      {/* Clip of the Hour */}
      <ClipOfTheHour 
        visible={showClipOfTheHour}
        onSoundSelect={handleClipOfTheHourSelect}
      />
      
      {/* Main Content */}
      <Animated.View 
        style={[
          styles.mainContent,
          { opacity: fadeAnim }
        ]}
      >
        {/* Header with Stats */}
        <View style={styles.header}>
          <TouchableOpacity onPress={toggleClipOfTheHour} style={styles.trendingButton}>
            <TrendingIcon size={20} color={getTrendingColor(trendingScore)} />
            <Text style={styles.trendingText}>
              {showClipOfTheHour ? 'Hide' : 'Show'} Trending
            </Text>
          </TouchableOpacity>
          
          {cacheStats && (
            <View style={styles.cacheStats}>
              <Text style={styles.cacheText}>
                Cache: {cacheStats.hitRate.toFixed(1)}% hit rate
              </Text>
            </View>
          )}
        </View>

        {/* Main Tap Button */}
        <View style={styles.mainButtonContainer}>
          <Animated.View
            style={[
              styles.pulseContainer,
              {
                transform: [{ scale: pulseAnim }],
              },
            ]}
          >
            <TouchableOpacity
              style={styles.mainButton}
              onPress={handleTap}
              disabled={isPlaying}
              activeOpacity={0.8}
            >
              <Animated.View 
                style={[
                  styles.glowEffect,
                  {
                    opacity: glowAnim
                  }
                ]}
              />
              <Text style={styles.mainButtonText}>
                {isPlaying ? 'PLAYING...' : 'TAP FOR A CLIP'}
              </Text>
              {currentSound && (
                <Text style={styles.soundTitle} numberOfLines={1}>
                  {currentSound.title}
                </Text>
              )}
              {trendingScore > 0 && (
                <Text style={[styles.trendingScore, { color: getTrendingColor(trendingScore) }]}>
                  🔥 Trending Score: {(trendingScore * 100).toFixed(0)}
                </Text>
              )}
            </TouchableOpacity>
          </Animated.View>
        </View>

        {/* Bottom Toolbar */}
        <View style={styles.toolbar}>
          <TouchableOpacity style={styles.toolbarButton} onPress={handleRemix}>
            <CameraIcon />
            <Text style={styles.toolbarLabel}>Remix</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={[styles.toolbarButton, styles.shareButton]} 
            onPress={handleShare}
          >
            <ShareIcon />
            <Text style={styles.toolbarLabel}>Share</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.toolbarButton} onPress={handleSave}>
            <DownloadIcon />
            <Text style={styles.toolbarLabel}>Save</Text>
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.toolbarButton} 
            onPress={handleNext}
            disabled={isPlaying}
          >
            <SkipIcon />
            <Text style={styles.toolbarLabel}>Next</Text>
          </TouchableOpacity>
        </View>

        {/* Usage Counter */}
        <View style={styles.usageCounter}>
          <Text style={styles.usageText}>
            Taps today: {useCount}
          </Text>
        </View>
      </Animated.View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  mainContent: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'ios' ? 20 : 10,
    paddingBottom: 10,
  },
  trendingButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  trendingText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 8,
  },
  cacheStats: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
  },
  cacheText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
  mainButtonContainer: {
    flex: 0.8,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  pulseContainer: {
    width: width * 0.8,
    height: width * 0.8,
    borderRadius: width * 0.4,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mainButton: {
    width: width * 0.7,
    height: width * 0.7,
    borderRadius: width * 0.35,
    backgroundColor: '#fff',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#fff',
    shadowOffset: {
      width: 0,
      height: 0,
    },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 10,
    position: 'relative',
  },
  glowEffect: {
    position: 'absolute',
    width: '120%',
    height: '120%',
    borderRadius: width * 0.35,
    backgroundColor: '#FF6B35',
    opacity: 0,
  },
  mainButtonText: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#000',
    marginBottom: 10,
  },
  soundTitle: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
    paddingHorizontal: 20,
    marginBottom: 8,
  },
  trendingScore: {
    fontSize: 12,
    fontWeight: '600',
    textAlign: 'center',
  },
  toolbar: {
    flex: 0.2,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingBottom: Platform.OS === 'ios' ? 30 : 20,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  toolbarButton: {
    alignItems: 'center',
    padding: 10,
  },
  shareButton: {
    transform: [{ scale: 1.2 }],
  },
  toolbarLabel: {
    color: '#fff',
    fontSize: 12,
    marginTop: 5,
    fontWeight: '600',
  },
  usageCounter: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  usageText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
  },
});

export default AppPhase2;