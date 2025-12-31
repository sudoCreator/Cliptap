import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  SafeAreaView,
  StyleSheet,
  View,
  Text,
  TouchableOpacity,
  Animated,
  Easing,
  Alert,
  Modal,
  StatusBar,
  Platform
} from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import Swipeable from 'react-native-gesture-handler/Swipeable';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Video } from 'expo-av';
import QRCode from 'react-native-qrcode-svg';

// Import all services
import { FirebaseService } from './src/services/FirebaseService';
import { AnalyticsService } from './src/services/AnalyticsService';
import { EnhancedAudioEngine } from './src/services/EnhancedAudioEngine';
import { ShareService } from './src/services/ShareService';
import { TrendingAlgorithm } from './src/services/TrendingAlgorithm';
import { ProSubscriptionService } from './src/services/ProSubscriptionService';
import { RecommendationEngine } from './src/services/RecommendationEngine';
import { SocialFeatures } from './src/services/SocialFeatures';
import { PerformanceOptimizer } from './src/services/PerformanceOptimizer';
import { CreatorUploadService } from './src/services/CreatorUploadService';
import { PublicAPI } from './src/services/PublicAPI';
import { LocalizationService } from './src/services/LocalizationService';
import { ComplianceService } from './src/services/ComplianceService';

// Import components
import SoundVisualizer from './src/components/SoundVisualizer';
import CategoryFilter from './src/components/CategoryFilter';
import ProBadge from './src/components/ProBadge';
import ViralStats from './src/components/ViralStats';
import CreatorDashboard from './src/components/CreatorDashboard';
import LanguageSelector from './src/components/LanguageSelector';

// Import constants
import { COLORS, SPACING, FONTS, SIZES } from './src/constants/theme';
import { CATEGORIES } from './src/constants/categories';

interface Sound {
  id: string;
  title: string;
  audioUrl: string;
  category: string;
  duration: number;
  creatorName?: string;
  playCount?: number;
  isSponsored?: boolean;
  isPro?: boolean;
}

interface AppState {
  currentSound: Sound | null;
  isPlaying: boolean;
  isLoading: boolean;
  showQRModal: boolean;
  showCreatorModal: boolean;
  showLanguageModal: boolean;
  viralCoefficient: number;
  soundsShared: number;
  friendsJoined: number;
  isProUser: boolean;
  selectedCategory: string;
  currentLanguage: string;
  currentRegion: string;
}

const App: React.FC = () => {
  // Initialize all services
  const firebaseService = useRef(new FirebaseService()).current;
  const analyticsService = useRef(new AnalyticsService()).current;
  const audioEngine = useRef(new EnhancedAudioEngine(firebaseService, analyticsService)).current;
  const shareService = useRef(new ShareService(firebaseService, analyticsService)).current;
  const trendingAlgorithm = useRef(new TrendingAlgorithm(firebaseService, analyticsService)).current;
  const subscriptionService = useRef(new ProSubscriptionService(firebaseService, analyticsService)).current;
  const recommendationEngine = useRef(new RecommendationEngine(firebaseService, analyticsService)).current;
  const socialFeatures = useRef(new SocialFeatures(firebaseService, analyticsService)).current;
  const performanceOptimizer = useRef(new PerformanceOptimizer(firebaseService, analyticsService)).current;
  const creatorUploadService = useRef(new CreatorUploadService(firebaseService, analyticsService, audioEngine)).current;
  const publicAPI = useRef(new PublicAPI(firebaseService, analyticsService)).current;
  const localizationService = useRef(new LocalizationService(firebaseService, analyticsService)).current;
  const complianceService = useRef(new ComplianceService(firebaseService, analyticsService, localizationService)).current;

  // App state
  const [state, setState] = useState<AppState>({
    currentSound: null,
    isPlaying: false,
    isLoading: false,
    showQRModal: false,
    showCreatorModal: false,
    showLanguageModal: false,
    viralCoefficient: 1.0,
    soundsShared: 0,
    friendsJoined: 0,
    isProUser: false,
    selectedCategory: 'all',
    currentLanguage: 'en',
    currentRegion: 'US'
  });

  // Animation refs
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const slideAnim = useRef(new Animated.Value(0)).current;

  // Initialize app
  useEffect(() => {
    initializeApp();
  }, []);

  const initializeApp = async () => {
    try {
      // Initialize all services
      await Promise.all([
        firebaseService.initialize(),
        analyticsService.initialize(),
        audioEngine.initialize(),
        performanceOptimizer.initialize(),
        localizationService.initialize(),
        complianceService.initialize()
      ]);

      // Check user authentication and subscription status
      const user = await firebaseService.getCurrentUser();
      if (user) {
        const isPro = await subscriptionService.isProSubscriber();
        setState(prev => ({ ...prev, isProUser: isPro }));
      }

      // Load user preferences
      const [language, region] = await Promise.all([
        localizationService.detectAndSetLanguage(),
        localizationService.detectAndSetRegion()
      ]);

      setState(prev => ({
        ...prev,
        currentLanguage: localizationService.getCurrentLanguage(),
        currentRegion: localizationService.getCurrentRegion()
      }));

      // Load initial sound
      loadNextSound();

      // Start performance monitoring
      performanceOptimizer.startMemoryMonitoring();

      // Log app initialization
      await analyticsService.logEvent('app_initialized', {
        platform: Platform.OS,
        language: state.currentLanguage,
        region: state.currentRegion,
        timestamp: Date.now()
      });

    } catch (error) {
      console.error('Failed to initialize app:', error);
      Alert.alert('Error', 'Failed to initialize app. Please restart.');
    }
  };

  const loadNextSound = async (category?: string) => {
    setState(prev => ({ ...prev, isLoading: true }));
    
    try {
      let sound: Sound;
      
      if (category && category !== 'all') {
        sound = await audioEngine.getSoundByCategory(category);
      } else {
        // Use recommendation engine for personalized content
        const user = await firebaseService.getCurrentUser();
        if (user) {
          sound = await recommendationEngine.getPersonalizedRecommendation(user.id);
        } else {
          sound = await audioEngine.getNextSound();
        }
      }

      setState(prev => ({
        ...prev,
        currentSound: sound,
        isLoading: false
      }));

      // Preload next sound
      audioEngine.preloadNextSound();

    } catch (error) {
      console.error('Failed to load sound:', error);
      setState(prev => ({ ...prev, isLoading: false }));
    }
  };

  const handleTap = async () => {
    if (!state.currentSound || state.isLoading) return;

    try {
      setState(prev => ({ ...prev, isPlaying: true }));
      
      // Haptic feedback
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      
      // Start pulse animation
      startPulseAnimation();
      
      // Play sound
      await audioEngine.playSound(state.currentSound);
      
      // Update analytics
      await analyticsService.logEvent('sound_played', {
        soundId: state.currentSound.id,
        category: state.currentSound.category,
        isPro: state.currentSound.isPro,
        isSponsored: state.currentSound.isSponsored,
        timestamp: Date.now()
      });

      // Update social features
      const user = await firebaseService.getCurrentUser();
      if (user) {
        await socialFeatures.recordInteraction(user.id, state.currentSound.id, 'play');
      }

      // Stop animation after sound completes
      setTimeout(() => {
        setState(prev => ({ ...prev, isPlaying: false }));
        stopPulseAnimation();
      }, state.currentSound.duration * 1000);

    } catch (error) {
      console.error('Failed to play sound:', error);
      setState(prev => ({ ...prev, isPlaying: false }));
    }
  };

  const handleShare = async () => {
    if (!state.currentSound) return;

    try {
      // Generate share video
      const videoPath = await shareService.generateShareVideo(
        state.currentSound,
        state.viralCoefficient
      );

      // Share using native share sheet
      await shareService.shareContent(
        state.currentSound,
        videoPath,
        state.viralCoefficient
      );

      // Update viral metrics
      setState(prev => ({
        ...prev,
        soundsShared: prev.soundsShared + 1,
        viralCoefficient: prev.viralCoefficient + 0.1
      }));

      // Log share event
      await analyticsService.logEvent('sound_shared', {
        soundId: state.currentSound.id,
        shareType: 'native',
        viralCoefficient: state.viralCoefficient,
        timestamp: Date.now()
      });

    } catch (error) {
      console.error('Failed to share:', error);
    }
  };

  const handleQRShare = () => {
    setState(prev => ({ ...prev, showQRModal: true }));
  };

  const handleCategoryChange = (category: string) => {
    setState(prev => ({ ...prev, selectedCategory: category }));
    loadNextSound(category);
  };

  const handleCreatorUpload = () => {
    setState(prev => ({ ...prev, showCreatorModal: true }));
  };

  const handleLanguageChange = () => {
    setState(prev => ({ ...prev, showLanguageModal: true }));
  };

  const startPulseAnimation = () => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 1.2,
          duration: 300,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 300,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true
        })
      ])
    ).start();
  };

  const stopPulseAnimation = () => {
    pulseAnim.setValue(1);
  };

  const renderMainButton = () => {
    const buttonScale = state.isPlaying ? pulseAnim : 1;
    
    return (
      <Animated.View style={[styles.mainButton, { transform: [{ scale: buttonScale }] }]}>
        <TouchableOpacity
          onPress={handleTap}
          disabled={state.isLoading || state.isPlaying}
          style={styles.buttonTouchable}
        >
          <LinearGradient
            colors={state.isPlaying ? ['#FF6B6B', '#FF8E8E'] : ['#4ECDC4', '#44A08D']}
            style={styles.buttonGradient}
          >
            <Text style={styles.buttonText}>
              {state.isLoading
                ? 'Loading...'
                : state.isPlaying
                ? 'Playing...'
                : localizationService.translate('tap.to.play')}
            </Text>
          </LinearGradient>
        </TouchableOpacity>
      </Animated.View>
    );
  };

  const renderSoundInfo = () => {
    if (!state.currentSound) return null;

    return (
      <View style={styles.soundInfo}>
        <Text style={styles.soundTitle} numberOfLines={1}>
          {state.currentSound.title}
        </Text>
        <View style={styles.soundMeta}>
          <Text style={styles.soundCategory}>
            {state.currentSound.category}
          </Text>
          {state.currentSound.isSponsored && (
            <View style={styles.sponsoredBadge}>
              <Text style={styles.sponsoredText}>Sponsored</Text>
            </View>
          )}
          {state.currentSound.isPro && state.isProUser && (
            <ProBadge />
          )}
        </View>
        {state.currentSound.creatorName && (
          <Text style={styles.creatorName}>
            by {state.currentSound.creatorName}
          </Text>
        )}
      </View>
    );
  };

  const renderBottomToolbar = () => {
    return (
      <View style={styles.bottomToolbar}>
        <TouchableOpacity onPress={handleShare} style={styles.toolbarButton}>
          <Text style={styles.toolbarButtonText}>📤</Text>
        </TouchableOpacity>
        
        <TouchableOpacity onPress={handleQRShare} style={styles.toolbarButton}>
          <Text style={styles.toolbarButtonText}>📱</Text>
        </TouchableOpacity>
        
        {state.isProUser && (
          <TouchableOpacity onPress={handleCreatorUpload} style={styles.toolbarButton}>
            <Text style={styles.toolbarButtonText}>⬆️</Text>
          </TouchableOpacity>
        )}
        
        <TouchableOpacity onPress={handleLanguageChange} style={styles.toolbarButton}>
          <Text style={styles.toolbarButtonText}>🌐</Text>
        </TouchableOpacity>
      </View>
    );
  };

  const renderQRModal = () => {
    if (!state.currentSound) return null;

    return (
      <Modal
        visible={state.showQRModal}
        transparent
        animationType="fade"
        onRequestClose={() => setState(prev => ({ ...prev, showQRModal: false }))}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.qrModal}>
            <Text style={styles.qrTitle}>Share with QR Code</Text>
            <QRCode
              value={`https://cliptap.app/sound/${state.currentSound!.id}`}
              size={200}
              color="black"
              backgroundColor="white"
            />
            <TouchableOpacity
              onPress={() => setState(prev => ({ ...prev, showQRModal: false }))}
              style={styles.closeButton}
            >
              <Text style={styles.closeButtonText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    );
  };

  return (
    <GestureHandlerRootView style={styles.container}>
      <StatusBar barStyle="light-content" backgroundColor={COLORS.background} />
      
      <SafeAreaView style={styles.safeArea}>
        {/* Header */}
        <View style={styles.header}>
          <Text style={styles.title}>ClipTap</Text>
          <Text style={styles.tagline}>
            {localizationService.translate('app.tagline')}
          </Text>
        </View>

        {/* Viral Stats */}
        <ViralStats
          coefficient={state.viralCoefficient}
          soundsShared={state.soundsShared}
          friendsJoined={state.friendsJoined}
        />

        {/* Category Filter */}
        <CategoryFilter
          categories={CATEGORIES}
          selectedCategory={state.selectedCategory}
          onCategoryChange={handleCategoryChange}
        />

        {/* Main Content */}
        <View style={styles.mainContent}>
          {renderMainButton()}
          {renderSoundInfo()}
          
          {/* Sound Visualizer */}
          {state.currentSound && (
            <SoundVisualizer
              sound={state.currentSound}
              isPlaying={state.isPlaying}
            />
          )}
        </View>

        {/* Bottom Toolbar */}
        {renderBottomToolbar()}

        {/* Modals */}
        {renderQRModal()}

        {/* Creator Dashboard Modal */}
        <Modal
          visible={state.showCreatorModal}
          animationType="slide"
          onRequestClose={() => setState(prev => ({ ...prev, showCreatorModal: false }))}
        >
          <CreatorDashboard
            creatorUploadService={creatorUploadService}
            onClose={() => setState(prev => ({ ...prev, showCreatorModal: false }))}
          />
        </Modal>

        {/* Language Selector Modal */}
        <Modal
          visible={state.showLanguageModal}
          transparent
          animationType="fade"
          onRequestClose={() => setState(prev => ({ ...prev, showLanguageModal: false }))}
        >
          <LanguageSelector
            localizationService={localizationService}
            onLanguageChange={(lang) => {
              setState(prev => ({ ...prev, currentLanguage: lang }));
            }}
            onClose={() => setState(prev => ({ ...prev, showLanguageModal: false }))}
          />
        </Modal>
      </SafeAreaView>
    </GestureHandlerRootView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  safeArea: {
    flex: 1,
  },
  header: {
    alignItems: 'center',
    paddingVertical: SPACING.md,
  },
  title: {
    fontSize: SIZES.xxl,
    fontWeight: 'bold',
    color: COLORS.text,
    fontFamily: FONTS.bold,
  },
  tagline: {
    fontSize: SIZES.md,
    color: COLORS.textSecondary,
    fontFamily: FONTS.regular,
    marginTop: SPACING.xs,
  },
  mainContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
  },
  mainButton: {
    width: 200,
    height: 200,
    borderRadius: 100,
    marginBottom: SPACING.xl,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOffset: { width: 0, height: 10 },
        shadowOpacity: 0.3,
        shadowRadius: 20,
      },
      android: {
        elevation: 10,
      },
    }),
  },
  buttonTouchable: {
    flex: 1,
    borderRadius: 100,
  },
  buttonGradient: {
    flex: 1,
    borderRadius: 100,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonText: {
    fontSize: SIZES.lg,
    fontWeight: 'bold',
    color: 'white',
    fontFamily: FONTS.bold,
  },
  soundInfo: {
    alignItems: 'center',
    marginBottom: SPACING.xl,
  },
  soundTitle: {
    fontSize: SIZES.xl,
    fontWeight: 'bold',
    color: COLORS.text,
    fontFamily: FONTS.bold,
    marginBottom: SPACING.xs,
  },
  soundMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm,
  },
  soundCategory: {
    fontSize: SIZES.sm,
    color: COLORS.textSecondary,
    fontFamily: FONTS.regular,
  },
  sponsoredBadge: {
    backgroundColor: COLORS.accent,
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs / 2,
    borderRadius: 12,
  },
  sponsoredText: {
    fontSize: SIZES.xs,
    color: 'white',
    fontFamily: FONTS.bold,
  },
  creatorName: {
    fontSize: SIZES.sm,
    color: COLORS.textSecondary,
    fontFamily: FONTS.regular,
    marginTop: SPACING.xs,
  },
  bottomToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  toolbarButton: {
    padding: SPACING.sm,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
  },
  toolbarButtonText: {
    fontSize: SIZES.lg,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  qrModal: {
    backgroundColor: 'white',
    borderRadius: 20,
    padding: SPACING.xl,
    alignItems: 'center',
  },
  qrTitle: {
    fontSize: SIZES.lg,
    fontWeight: 'bold',
    marginBottom: SPACING.lg,
    color: COLORS.text,
  },
  closeButton: {
    marginTop: SPACING.lg,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
    backgroundColor: COLORS.primary,
    borderRadius: 20,
  },
  closeButtonText: {
    color: 'white',
    fontWeight: 'bold',
  },
});

export default App;