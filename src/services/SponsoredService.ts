import { Sound, SponsoredSound } from '../types';
import { FirebaseService } from './FirebaseService';
import { Analytics } from './Analytics';

export interface SponsoredDisplayConfig {
  maxFrequency: number; // Max 1 sponsored sound per 10 taps
  priorityBoost: number; // Priority multiplier for sponsored sounds
  labelText: string; // "FEATURED" label
  labelColor: string; // Yellow (#FFD700)
  sponsorNameRequired: boolean;
}

export class SponsoredService {
  private static instance: SponsoredService;
  private firebaseService: FirebaseService;
  private analytics: Analytics;
  private config: SponsoredDisplayConfig;
  private userSponsoredCount: Map<string, number> = new Map();
  private lastSponsoredShown: Map<string, Date> = new Map();

  private constructor() {
    this.firebaseService = new FirebaseService();
    this.analytics = new Analytics();
    this.config = {
      maxFrequency: 10, // 1 sponsored per 10 taps
      priorityBoost: 2.0, // 2x priority
      labelText: 'FEATURED',
      labelColor: '#FFD700',
      sponsorNameRequired: true
    };
  }

  static getInstance(): SponsoredService {
    if (!SponsoredService.instance) {
      SponsoredService.instance = new SponsoredService();
    }
    return SponsoredService.instance;
  }

  async initialize(): Promise<void> {
    try {
      console.log('SponsoredService: Initializing...');
      
      // Load user sponsored interaction history
      await this.loadUserSponsoredHistory();
      
      console.log('SponsoredService: Initialization complete');
      
    } catch (error) {
      console.error('SponsoredService: Initialization failed:', error);
      throw error;
    }
  }

  private async loadUserSponsoredHistory(): Promise<void> {
    try {
      // In a real app, this would load from AsyncStorage or server
      // For now, we start fresh but track during session
    } catch (error) {
      console.error('SponsoredService: Failed to load user sponsored history:', error);
    }
  }

  /**
   * Get sponsored sound with frequency capping
   */
  async getSponsoredSound(deviceId: string): Promise<Sound | null> {
    try {
      // Check frequency capping
      const userCount = this.userSponsoredCount.get(deviceId) || 0;
      const lastShown = this.lastSponsoredShown.get(deviceId);
      const now = new Date();
      
      // Apply frequency capping: max 1 sponsored per 10 taps
      if (userCount >= this.config.maxFrequency) {
        return null;
      }
      
      // Get active sponsored sounds
      const sponsoredSounds = await this.firebaseService.getActiveSponsoredSounds();
      
      if (sponsoredSounds.length === 0) {
        return null;
      }
      
      // Select sponsored sound based on priority and rotation
      const selectedSound = await this.selectSponsoredSound(sponsoredSounds, deviceId);
      
      if (selectedSound) {
        // Track sponsored impression
        await this.trackSponsoredImpression(deviceId, selectedSound.id);
        
        // Update user tracking
        this.userSponsoredCount.set(deviceId, userCount + 1);
        this.lastSponsoredShown.set(deviceId, now);
        
        // Add sponsored metadata
        selectedSound.isSponsored = true;
        selectedSound.sponsorName = selectedSound.sponsorName || 'Featured Partner';
      }
      
      return selectedSound;
      
    } catch (error) {
      console.error('SponsoredService: Get sponsored sound failed:', error);
      return null;
    }
  }

  private async selectSponsoredSound(
    sponsoredSounds: Sound[], 
    deviceId: string
  ): Promise<Sound | null> {
    try {
      if (sponsoredSounds.length === 0) {
        return null;
      }
      
      // Get sound details for sponsored sounds
      const soundPromises = sponsoredSounds.map(async (sponsored) => {
        const sound = await this.firebaseService.getSoundById(sponsored.soundId);
        if (sound) {
          sound.priority = sponsored.priority || 1;
          sound.sponsorName = sponsored.sponsorName;
          sound.isSponsored = true;
        }
        return sound;
      });
      
      const sounds = (await Promise.all(soundPromises)).filter(Boolean) as Sound[];
      
      if (sounds.length === 0) {
        return null;
      }
      
      // Apply priority weighting
      const weightedSounds = sounds.map(sound => ({
        sound,
        weight: sound.priority || 1
      }));
      
      // Select based on weighted random selection
      return this.selectWeightedSound(weightedSounds);
      
    } catch (error) {
      console.error('SponsoredService: Select sponsored sound failed:', error);
      return null;
    }
  }

  private selectWeightedSound(weightedSounds: Array<{sound: Sound, weight: number}>): Sound | null {
    if (weightedSounds.length === 0) return null;
    
    const totalWeight = weightedSounds.reduce((sum, item) => sum + item.weight, 0);
    let random = Math.random() * totalWeight;
    
    for (const item of weightedSounds) {
      random -= item.weight;
      if (random <= 0) {
        return item.sound;
      }
    }
    
    return weightedSounds[weightedSounds.length - 1].sound;
  }

  /**
   * Check if sound should be shown as sponsored
   */
  shouldShowSponsored(deviceId: string): boolean {
    const userCount = this.userSponsoredCount.get(deviceId) || 0;
    return userCount < this.config.maxFrequency;
  }

  /**
   * Track sponsored sound interaction
   */
  async trackSponsoredInteraction(
    deviceId: string, 
    soundId: string, 
    actionType: 'play' | 'share' | 'save' | 'click'
  ): Promise<void> {
    try {
      // Track in analytics
      await this.analytics.trackEvent('sponsored_interaction', {
        deviceId,
        soundId,
        actionType,
        timestamp: new Date().toISOString()
      });
      
      // Update sponsored metrics in Firestore
      await this.firebaseService.incrementSponsoredMetrics(soundId, actionType);
      
      // Track revenue potential for clicks
      if (actionType === 'click') {
        await this.trackSponsoredClick(deviceId, soundId);
      }
      
    } catch (error) {
      console.error('SponsoredService: Track sponsored interaction failed:', error);
    }
  }

  private async trackSponsoredClick(deviceId: string, soundId: string): Promise<void> {
    try {
      // Track click for revenue calculation
      await this.analytics.trackEvent('sponsored_click', {
        deviceId,
        soundId,
        value: 0.05, // $0.05 per click (example)
        currency: 'USD'
      });
      
    } catch (error) {
      console.error('SponsoredService: Track sponsored click failed:', error);
    }
  }

  private async trackSponsoredImpression(deviceId: string, soundId: string): Promise<void> {
    try {
      await this.analytics.trackEvent('sponsored_impression', {
        deviceId,
        soundId,
        timestamp: new Date().toISOString()
      });
      
    } catch (error) {
      console.error('SponsoredService: Track sponsored impression failed:', error);
    }
  }

  /**
   * Get sponsored sound with premium priority (for Pro users)
   */
  async getPremiumSponsoredSound(deviceId: string): Promise<Sound | null> {
    try {
      // Pro users get higher quality sponsored content
      const sponsoredSounds = await this.firebaseService.getPremiumSponsoredSounds();
      
      if (sponsoredSounds.length === 0) {
        return null;
      }
      
      const sound = await this.selectSponsoredSound(sponsoredSounds, deviceId);
      
      if (sound) {
        sound.isPremiumSponsored = true;
        sound.sponsorTier = 'premium';
      }
      
      return sound;
      
    } catch (error) {
      console.error('SponsoredService: Get premium sponsored sound failed:', error);
      return null;
    }
  }

  /**
   * Reset sponsored frequency for user (daily)
   */
  resetSponsoredFrequency(deviceId: string): void {
    this.userSponsoredCount.set(deviceId, 0);
    this.lastSponsoredShown.set(deviceId, new Date(0));
  }

  /**
   * Get sponsored analytics for reporting
   */
  async getSponsoredAnalytics(dateRange: { start: Date; end: Date }): Promise<any> {
    try {
      const analytics = await this.firebaseService.getSponsoredAnalytics(dateRange);
      
      return {
        totalImpressions: analytics.totalImpressions || 0,
        totalClicks: analytics.totalClicks || 0,
        totalShares: analytics.totalShares || 0,
        clickThroughRate: analytics.totalClicks / analytics.totalImpressions || 0,
        shareRate: analytics.totalShares / analytics.totalImpressions || 0,
        revenue: analytics.totalClicks * 0.05, // $0.05 per click
        topPerformingSounds: analytics.topPerformingSounds || [],
        dateRange
      };
      
    } catch (error) {
      console.error('SponsoredService: Get sponsored analytics failed:', error);
      return {
        totalImpressions: 0,
        totalClicks: 0,
        totalShares: 0,
        clickThroughRate: 0,
        shareRate: 0,
        revenue: 0,
        topPerformingSounds: [],
        dateRange
      };
    }
  }

  /**
   * Update sponsored sound performance metrics
   */
  async updateSponsoredPerformance(soundId: string, metrics: {
    impressions?: number;
    clicks?: number;
    shares?: number;
    revenue?: number;
  }): Promise<void> {
    try {
      await this.firebaseService.updateSponsoredPerformance(soundId, metrics);
      
    } catch (error) {
      console.error('SponsoredService: Update sponsored performance failed:', error);
    }
  }

  /**
   * Get sponsored display configuration
   */
  getDisplayConfig(): SponsoredDisplayConfig {
    return { ...this.config };
  }

  /**
   * Update sponsored display configuration
   */
  updateDisplayConfig(newConfig: Partial<SponsoredDisplayConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  /**
   * Check if sound is sponsored
   */
  isSponsoredSound(sound: Sound): boolean {
    return sound.isSponsored === true;
  }

  /**
   * Get sponsor label for sound
   */
  getSponsorLabel(sound: Sound): string {
    if (this.isSponsoredSound(sound)) {
      return this.config.labelText;
    }
    return '';
  }

  /**
   * Get sponsor color for sound
   */
  getSponsorColor(sound: Sound): string {
    if (this.isSponsoredSound(sound)) {
      return this.config.labelColor;
    }
    return '#FFFFFF';
  }

  /**
   * Cleanup function
   */
  cleanup(): void {
    this.userSponsoredCount.clear();
    this.lastSponsoredShown.clear();
  }
}

// Sponsored sound display component
export class SponsoredDisplay {
  static getSponsoredStyles(sound: Sound) {
    if (sound.isSponsored) {
      return {
        backgroundColor: '#FFD70020',
        borderColor: '#FFD700',
        borderWidth: 2,
        shadowColor: '#FFD700',
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: 0.3,
        shadowRadius: 10,
      };
    }
    return {};
  }
  
  static getSponsoredBadge(sound: Sound) {
    if (sound.isSponsored) {
      return {
        text: 'FEATURED',
        color: '#FFD700',
        backgroundColor: '#000000',
      };
    }
    return null;
  }
}

// Revenue calculator for sponsored content
export class SponsoredRevenueCalculator {
  static calculateRevenue(clicks: number, impressions: number): number {
    const cpc = 0.05; // $0.05 per click
    const cpm = 2.00; // $2.00 per 1000 impressions
    
    const clickRevenue = clicks * cpc;
    const impressionRevenue = (impressions / 1000) * cpm;
    
    return clickRevenue + impressionRevenue;
  }
  
  static calculateEffectiveCPM(revenue: number, impressions: number): number {
    if (impressions === 0) return 0;
    return (revenue / impressions) * 1000;
  }
  
  static calculateClickThroughRate(clicks: number, impressions: number): number {
    if (impressions === 0) return 0;
    return (clicks / impressions) * 100;
  }
}