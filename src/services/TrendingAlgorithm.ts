import { FirebaseService } from './FirebaseService';
import { Analytics } from './Analytics';
import { Sound } from '../types';

export interface TrendingMetrics {
  soundId: string;
  shareWeight: number;
  remixWeight: number;
  saveWeight: number;
  recencyWeight: number;
  totalScore: number;
  lastCalculated: Date;
}

export interface TrendingConfig {
  shareWeight: number;    // 40% default
  remixWeight: number;    // 30% default
  saveWeight: number;     // 20% default
  recencyWeight: number;  // 10% default
  decayFactor: number;    // How quickly old sounds decay
  trendingWindowHours: number; // How many hours to consider
  minInteractions: number; // Minimum interactions to be trending
}

export class TrendingAlgorithm {
  private static instance: TrendingAlgorithm;
  private firebaseService: FirebaseService;
  private analytics: Analytics;
  private config: TrendingConfig;
  private cache: Map<string, TrendingMetrics> = new Map();
  private lastUpdate: Date = new Date(0);
  private updateInterval: NodeJS.Timeout | null = null;

  private constructor() {
    this.firebaseService = new FirebaseService();
    this.analytics = new Analytics();
    this.config = {
      shareWeight: 0.4,
      remixWeight: 0.3,
      saveWeight: 0.2,
      recencyWeight: 0.1,
      decayFactor: 0.95, // 5% decay per hour
      trendingWindowHours: 24,
      minInteractions: 5
    };
  }

  static getInstance(): TrendingAlgorithm {
    if (!TrendingAlgorithm.instance) {
      TrendingAlgorithm.instance = new TrendingAlgorithm();
    }
    return TrendingAlgorithm.instance;
  }

  async initialize(): Promise<void> {
    try {
      console.log('TrendingAlgorithm: Initializing...');
      
      // Load cached trending data
      await this.loadCachedTrendingData();
      
      // Calculate initial trending sounds
      await this.calculateTrendingSounds();
      
      // Set up periodic updates
      this.setupPeriodicUpdates();
      
      console.log('TrendingAlgorithm: Initialization complete');
      
    } catch (error) {
      console.error('TrendingAlgorithm: Initialization failed:', error);
      throw error;
    }
  }

  private async loadCachedTrendingData(): Promise<void> {
    try {
      // In a real app, you might load this from AsyncStorage or a local database
      // For now, we'll start fresh
      this.cache.clear();
    } catch (error) {
      console.error('TrendingAlgorithm: Failed to load cached trending data:', error);
    }
  }

  private setupPeriodicUpdates(): void {
    // Update trending sounds every hour
    this.updateInterval = setInterval(async () => {
      await this.calculateTrendingSounds();
    }, 60 * 60 * 1000);
    
    // Also update every 15 minutes during peak hours (6 PM - 10 PM)
    const now = new Date();
    const hour = now.getHours();
    if (hour >= 18 && hour <= 22) {
      setTimeout(async () => {
        await this.calculateTrendingSounds();
      }, 15 * 60 * 1000);
    }
  }

  async calculateTrendingSounds(): Promise<Sound[]> {
    try {
      console.log('TrendingAlgorithm: Calculating trending sounds...');
      
      const startTime = Date.now();
      
      // Get sounds from the last 24 hours
      const since = new Date(Date.now() - this.config.trendingWindowHours * 60 * 60 * 1000);
      const trendingSounds = await this.firebaseService.getSoundsSince(since);
      
      // Calculate trending metrics for each sound
      const trendingMetrics: TrendingMetrics[] = [];
      
      for (const sound of trendingSounds) {
        const metrics = await this.calculateSoundMetrics(sound);
        
        if (metrics.totalScore > 0) {
          trendingMetrics.push(metrics);
        }
      }
      
      // Sort by total score
      trendingMetrics.sort((a, b) => b.totalScore - a.totalScore);
      
      // Update cache
      this.cache.clear();
      trendingMetrics.forEach(metrics => {
        this.cache.set(metrics.soundId, metrics);
      });
      
      // Get top 100 trending sounds
      const topSoundIds = trendingMetrics.slice(0, 100).map(m => m.soundId);
      const topSounds = await this.firebaseService.getSoundsByIds(topSoundIds);
      
      // Update Firestore trending collection
      await this.updateTrendingCollection(topSoundIds);
      
      // Track algorithm performance
      const endTime = Date.now();
      await this.trackAlgorithmPerformance({
        calculationTime: endTime - startTime,
        totalSounds: trendingSounds.length,
        trendingSounds: topSounds.length,
        averageScore: trendingMetrics.reduce((sum, m) => sum + m.totalScore, 0) / trendingMetrics.length
      });
      
      console.log(`TrendingAlgorithm: Calculated ${topSounds.length} trending sounds in ${endTime - startTime}ms`);
      
      return topSounds;
      
    } catch (error) {
      console.error('TrendingAlgorithm: Calculate trending sounds failed:', error);
      throw error;
    }
  }

  private async calculateSoundMetrics(sound: Sound): Promise<TrendingMetrics> {
    try {
      // Get interaction counts
      const interactions = await this.firebaseService.getSoundInteractions(sound.id);
      
      // Calculate weights
      const shareWeight = (interactions.shareCount || 0) * this.config.shareWeight;
      const remixWeight = (interactions.remixCount || 0) * this.config.remixWeight;
      const saveWeight = (interactions.saveCount || 0) * this.config.saveWeight;
      
      // Calculate recency weight
      const recencyWeight = this.calculateRecencyWeight(sound.createdAt);
      
      // Apply decay factor for older sounds
      const ageInHours = (Date.now() - sound.createdAt.getTime()) / (1000 * 60 * 60);
      const decayFactor = Math.pow(this.config.decayFactor, ageInHours);
      
      // Calculate total score
      const totalScore = (shareWeight + remixWeight + saveWeight + recencyWeight) * decayFactor;
      
      // Filter out sounds with too few interactions
      const totalInteractions = interactions.shareCount + interactions.remixCount + interactions.saveCount;
      if (totalInteractions < this.config.minInteractions) {
        return {
          soundId: sound.id,
          shareWeight: 0,
          remixWeight: 0,
          saveWeight: 0,
          recencyWeight: 0,
          totalScore: 0,
          lastCalculated: new Date()
        };
      }
      
      return {
        soundId: sound.id,
        shareWeight,
        remixWeight,
        saveWeight,
        recencyWeight,
        totalScore,
        lastCalculated: new Date()
      };
      
    } catch (error) {
      console.error(`TrendingAlgorithm: Calculate metrics for sound ${sound.id} failed:`, error);
      return {
        soundId: sound.id,
        shareWeight: 0,
        remixWeight: 0,
        saveWeight: 0,
        recencyWeight: 0,
        totalScore: 0,
        lastCalculated: new Date()
      };
    }
  }

  private calculateRecencyWeight(createdAt: Date): number {
    const now = new Date();
    const ageInHours = (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60);
    
    // Higher weight for newer sounds
    if (ageInHours < 1) return 1.0 * this.config.recencyWeight;      // 1 hour
    if (ageInHours < 6) return 0.8 * this.config.recencyWeight;      // 6 hours
    if (ageInHours < 12) return 0.6 * this.config.recencyWeight;     // 12 hours
    if (ageInHours < 24) return 0.4 * this.config.recencyWeight;     // 24 hours
    if (ageInHours < 72) return 0.2 * this.config.recencyWeight;     // 3 days
    return 0.1 * this.config.recencyWeight;                          // Older than 3 days
  }

  private async updateTrendingCollection(topSoundIds: string[]): Promise<void> {
    try {
      const hourTimestamp = Math.floor(Date.now() / (1000 * 60 * 60)) * (1000 * 60 * 60);
      
      await this.firebaseService.updateTrendingSounds({
        hourTimestamp,
        soundIds: topSoundIds,
        updatedAt: new Date()
      });
      
    } catch (error) {
      console.error('TrendingAlgorithm: Update trending collection failed:', error);
    }
  }

  async getTrendingSounds(limit: number = 10): Promise<Sound[]> {
    try {
      // Check if cache needs update (older than 1 hour)
      const now = new Date();
      const cacheAge = now.getTime() - this.lastUpdate.getTime();
      
      if (cacheAge > 60 * 60 * 1000) { // 1 hour
        await this.calculateTrendingSounds();
      }
      
      // Get top sounds from cache
      const sortedMetrics = Array.from(this.cache.values())
        .sort((a, b) => b.totalScore - a.totalScore)
        .slice(0, limit);
      
      const soundIds = sortedMetrics.map(m => m.soundId);
      return await this.firebaseService.getSoundsByIds(soundIds);
      
    } catch (error) {
      console.error('TrendingAlgorithm: Get trending sounds failed:', error);
      return [];
    }
  }

  async getClipOfTheHour(): Promise<Sound | null> {
    try {
      const trendingSounds = await this.getTrendingSounds(20);
      
      if (trendingSounds.length === 0) {
        return null;
      }
      
      // Select sound based on current hour to ensure consistency
      const currentHour = new Date().getHours();
      const index = currentHour % trendingSounds.length;
      
      return trendingSounds[index];
      
    } catch (error) {
      console.error('TrendingAlgorithm: Get clip of the hour failed:', error);
      return null;
    }
  }

  async getRisingSounds(limit: number = 5): Promise<Sound[]> {
    try {
      const trendingSounds = await this.getTrendingSounds(50);
      const risingSounds: Sound[] = [];
      
      for (const sound of trendingSounds) {
        const metrics = this.cache.get(sound.id);
        if (metrics && metrics.totalScore > 0.5) {
          risingSounds.push(sound);
        }
        
        if (risingSounds.length >= limit) {
          break;
        }
      }
      
      return risingSounds;
      
    } catch (error) {
      console.error('TrendingAlgorithm: Get rising sounds failed:', error);
      return [];
    }
  }

  async getTrendingByCategory(category: string, limit: number = 10): Promise<Sound[]> {
    try {
      const allTrending = await this.getTrendingSounds(100);
      const categoryTrending = allTrending.filter(sound => sound.category === category);
      
      return categoryTrending.slice(0, limit);
      
    } catch (error) {
      console.error(`TrendingAlgorithm: Get trending by category ${category} failed:`, error);
      return [];
    }
  }

  async updateSoundTrendScore(soundId: string): Promise<void> {
    try {
      const sound = await this.firebaseService.getSoundById(soundId);
      if (!sound) return;
      
      const metrics = await this.calculateSoundMetrics(sound);
      this.cache.set(soundId, metrics);
      
      // Update sound document with new trend score
      await this.firebaseService.updateSoundTrendScore(soundId, metrics.totalScore);
      
    } catch (error) {
      console.error(`TrendingAlgorithm: Update trend score for sound ${soundId} failed:`, error);
    }
  }

  private async trackAlgorithmPerformance(metrics: any): Promise<void> {
    try {
      await this.analytics.trackEvent('trending_algorithm_performance', {
        calculationTime: metrics.calculationTime,
        totalSounds: metrics.totalSounds,
        trendingSounds: metrics.trendingSounds,
        averageScore: metrics.averageScore,
        timestamp: new Date().toISOString()
      });
    } catch (error) {
      console.error('TrendingAlgorithm: Track performance failed:', error);
    }
  }

  getTrendingMetrics(soundId: string): TrendingMetrics | null {
    return this.cache.get(soundId) || null;
  }

  getAllTrendingMetrics(): TrendingMetrics[] {
    return Array.from(this.cache.values());
  }

  updateConfig(newConfig: Partial<TrendingConfig>): void {
    this.config = { ...this.config, ...newConfig };
  }

  getConfig(): TrendingConfig {
    return { ...this.config };
  }

  async cleanup(): Promise<void> {
    if (this.updateInterval) {
      clearInterval(this.updateInterval);
    }
    this.cache.clear();
  }
}

// Trending algorithm analytics
export class TrendingAnalytics {
  static async trackTrendingSound(soundId: string, metrics: TrendingMetrics): Promise<void> {
    console.log(`Sound ${soundId} is trending with score ${metrics.totalScore}`);
    
    // Track detailed metrics for analysis
    // In a real app, this would send to analytics service
  }
  
  static async trackViralSound(soundId: string, viralScore: number): Promise<void> {
    console.log(`Sound ${soundId} has gone viral! Score: ${viralScore}`);
    
    // Track viral sounds for special promotion
    // In a real app, this might trigger push notifications or featured placement
  }
}

// Viral coefficient calculator
export class ViralCoefficientCalculator {
  static async calculateViralCoefficient(shares: number, installs: number): Promise<number> {
    if (installs === 0) return 0;
    return shares / installs;
  }
  
  static async predictViralPotential(soundMetrics: TrendingMetrics): Promise<number> {
    // Predict viral potential based on trending metrics
    const viralScore = soundMetrics.shareWeight * 2 + 
                      soundMetrics.remixWeight * 1.5 + 
                      soundMetrics.saveWeight * 1.2;
    
    return Math.min(viralScore * 10, 1.0); // Normalize to 0-1 scale
  }
}