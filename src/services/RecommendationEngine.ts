import { Sound, UserProfile } from '../types';
import { FirebaseService } from './FirebaseService';
import { Analytics } from './Analytics';
import { DeviceInfo } from '../utils/DeviceInfo';

export interface RecommendationFactors {
  userInteractions: number;    // User's historical engagement
  similarityScore: number;     // Content similarity
  trendingScore: number;       // Current viral potential
  recencyScore: number;        // How new the content is
  socialScore: number;         // Friends' engagement
  sponsoredScore: number;      // Sponsored content weight
}

export interface CollaborativeFilteringResult {
  soundId: string;
  score: number;
  reason: 'user_similarity' | 'item_similarity';
}

export interface ContentBasedResult {
  soundId: string;
  score: number;
  features: string[];
}

export class RecommendationEngine {
  private static instance: RecommendationEngine;
  private firebaseService: FirebaseService;
  private analytics: Analytics;
  private userInteractionCache: Map<string, Map<string, number>> = new Map();
  private similarityCache: Map<string, string[]> = new Map();
  
  // Algorithm weights
  private readonly weights = {
    collaborative: 0.4,    // User similarity
    contentBased: 0.3,     // Content similarity  
    trending: 0.2,         // Current viral potential
    recency: 0.1           // How new the content is
  };

  private constructor() {
    this.firebaseService = new FirebaseService();
    this.analytics = new Analytics();
  }

  static getInstance(): RecommendationEngine {
    if (!RecommendationEngine.instance) {
      RecommendationEngine.instance = new RecommendationEngine();
    }
    return RecommendationEngine.instance;
  }

  async initialize(): Promise<void> {
    try {
      console.log('RecommendationEngine: Initializing...');
      
      // Pre-compute user similarities for performance
      await this.precomputeUserSimilarities();
      
      // Pre-compute content similarities
      await this.precomputeContentSimilarities();
      
      console.log('RecommendationEngine: Initialization complete');
      
    } catch (error) {
      console.error('RecommendationEngine: Initialization failed:', error);
      throw error;
    }
  }

  /**
   * Get personalized sound recommendations for a user
   */
  async getPersonalizedRecommendations(
    userId: string, 
    limit: number = 10,
    excludeIds: string[] = []
  ): Promise<Sound[]> {
    try {
      const startTime = Date.now();
      
      // Get user's interaction history
      const userInteractions = await this.getUserInteractions(userId);
      
      // Get candidate sounds (excluding already played and excluded)
      const candidateSounds = await this.getCandidateSounds(userId, excludeIds);
      
      // Score each candidate sound
      const scoredCandidates = await Promise.all(
        candidateSounds.map(async (sound) => {
          const score = await this.calculateRecommendationScore(userId, sound, userInteractions);
          return { sound, score };
        })
      );
      
      // Sort by score and return top results
      const recommendations = scoredCandidates
        .sort((a, b) => b.score - a.score)
        .slice(0, limit)
        .map(item => item.sound);
      
      // Track recommendation performance
      const endTime = Date.now();
      await this.trackRecommendations(userId, recommendations, endTime - startTime);
      
      return recommendations;
      
    } catch (error) {
      console.error('RecommendationEngine: Get personalized recommendations failed:', error);
      // Fallback to trending sounds
      return this.getTrendingFallback(limit, excludeIds);
    }
  }

  /**
   * Calculate comprehensive recommendation score
   */
  private async calculateRecommendationScore(
    userId: string,
    sound: Sound,
    userInteractions: Map<string, number>
  ): Promise<number> {
    try {
      const factors = await this.calculateFactors(userId, sound, userInteractions);
      
      // Weighted sum of all factors
      const finalScore = 
        factors.userInteractions * this.weights.collaborative +
        factors.similarityScore * this.weights.contentBased +
        factors.trendingScore * this.weights.trending +
        factors.recencyScore * this.weights.recency;
      
      // Apply social and sponsored boosts
      const boostedScore = finalScore * 
        (1 + factors.socialScore) * 
        (1 + factors.sponsoredScore);
      
      return Math.max(0, Math.min(1, boostedScore));
      
    } catch (error) {
      console.error('RecommendationEngine: Calculate score failed:', error);
      return sound.trendScore || 0;
    }
  }

  /**
   * Calculate individual recommendation factors
   */
  private async calculateFactors(
    userId: string,
    sound: Sound,
    userInteractions: Map<string, number>
  ): Promise<RecommendationFactors> {
    return {
      userInteractions: await this.calculateUserInteractionScore(userId, sound, userInteractions),
      similarityScore: await this.calculateSimilarityScore(userId, sound),
      trendingScore: this.calculateTrendingScore(sound),
      recencyScore: this.calculateRecencyScore(sound),
      socialScore: await this.calculateSocialScore(userId, sound),
      sponsoredScore: this.calculateSponsoredScore(sound)
    };
  }

  /**
   * Collaborative Filtering: Find users with similar tastes
   */
  private async calculateUserInteractionScore(
    userId: string,
    sound: Sound,
    userInteractions: Map<string, number>
  ): Promise<number> {
    try {
      // If user hasn't interacted with this sound, find similar users
      if (!userInteractions.has(sound.id)) {
        const similarUsers = await this.findSimilarUsers(userId, 10);
        const similarUserInteractions = await this.getSimilarUserInteractions(similarUsers, sound.id);
        return similarUserInteractions;
      }
      
      // If user has interacted, use their history
      const interactionCount = userInteractions.get(sound.id) || 0;
      return Math.min(1, interactionCount / 10); // Normalize to 0-1
      
    } catch (error) {
      console.error('Calculate user interaction score failed:', error);
      return 0;
    }
  }

  /**
   * Content-Based Filtering: Find sounds similar to user's preferences
   */
  private async calculateSimilarityScore(userId: string, sound: Sound): Promise<number> {
    try {
      // Get user's favorite sounds
      const favoriteSounds = await this.getUserFavoriteSounds(userId);
      
      if (favoriteSounds.length === 0) {
        return 0;
      }
      
      // Calculate similarity based on:
      // - Category similarity
      // - Tag similarity  
      // - Usage pattern similarity
      let totalSimilarity = 0;
      
      for (const favoriteSound of favoriteSounds) {
        let similarity = 0;
        
        // Category similarity (50% weight)
        if (favoriteSound.category === sound.category) {
          similarity += 0.5;
        }
        
        // Tag similarity (30% weight)
        const commonTags = this.getCommonTags(favoriteSound.tags || [], sound.tags || []);
        similarity += (commonTags.length / Math.max(favoriteSound.tags?.length || 1, sound.tags?.length || 1)) * 0.3;
        
        // Trending similarity (20% weight)
        const trendingDiff = Math.abs((favoriteSound.trendScore || 0) - (sound.trendScore || 0));
        similarity += (1 - trendingDiff) * 0.2;
        
        totalSimilarity += similarity;
      }
      
      return totalSimilarity / favoriteSounds.length;
      
    } catch (error) {
      console.error('Calculate similarity score failed:', error);
      return 0;
    }
  }

  /**
   * Calculate trending score component
   */
  private calculateTrendingScore(sound: Sound): number {
    // Normalize trend score to 0-1
    return Math.min(1, (sound.trendScore || 0));
  }

  /**
   * Calculate recency score component
   */
  private calculateRecencyScore(sound: Sound): number {
    const now = new Date();
    const ageInHours = (now.getTime() - sound.createdAt.getTime()) / (1000 * 60 * 60);
    
    // Higher score for newer content
    if (ageInHours < 1) return 1.0;
    if (ageInHours < 6) return 0.8;
    if (ageInHours < 24) return 0.6;
    if (ageInHours < 72) return 0.4;
    return 0.2;
  }

  /**
   * Calculate social score based on friends' interactions
   */
  private async calculateSocialScore(userId: string, sound: Sound): number {
    try {
      // Get user's friends
      const friends = await this.getUserFriends(userId);
      
      if (friends.length === 0) {
        return 0;
      }
      
      // Count how many friends interacted with this sound
      const friendInteractions = await this.getFriendInteractions(friends, sound.id);
      
      // Normalize by number of friends
      return Math.min(0.3, friendInteractions / friends.length);
      
    } catch (error) {
      console.error('Calculate social score failed:', error);
      return 0;
    }
  }

  /**
   * Calculate sponsored content score
   */
  private calculateSponsoredScore(sound: Sound): number {
    return sound.isSponsored ? 0.1 : 0; // Small boost for sponsored content
  }

  /**
   * Collaborative filtering: Find similar users
   */
  private async findSimilarUsers(userId: string, limit: number): Promise<string[]> {
    try {
      // Get all users who have interacted with similar sounds
      const userInteractions = await this.getUserInteractions(userId);
      const similarUsers = new Map<string, number>();
      
      for (const [soundId, interactionCount] of userInteractions) {
        const soundInteractors = await this.getSoundInteractors(soundId);
        
        for (const otherUserId of soundInteractors) {
          if (otherUserId !== userId) {
            const currentScore = similarUsers.get(otherUserId) || 0;
            similarUsers.set(otherUserId, currentScore + interactionCount);
          }
        }
      }
      
      // Return top similar users
      return Array.from(similarUsers.entries())
        .sort(([,a], [,b]) => b - a)
        .slice(0, limit)
        .map(([userId]) => userId);
      
    } catch (error) {
      console.error('Find similar users failed:', error);
      return [];
    }
  }

  /**
   * Get user's interaction history
   */
  private async getUserInteractions(userId: string): Promise<Map<string, number>> {
    try {
      // Check cache first
      if (this.userInteractionCache.has(userId)) {
        return this.userInteractionCache.get(userId)!;
      }
      
      // Get from Firebase
      const interactions = await this.firebaseService.getUserInteractions(userId);
      const interactionMap = new Map<string, number>();
      
      interactions.forEach(interaction => {
        interactionMap.set(interaction.soundId, interaction.count || 1);
      });
      
      // Cache for performance
      this.userInteractionCache.set(userId, interactionMap);
      
      return interactionMap;
      
    } catch (error) {
      console.error('Get user interactions failed:', error);
      return new Map();
    }
  }

  /**
   * Get candidate sounds for recommendation
   */
  private async getCandidateSounds(userId: string, excludeIds: string[]): Promise<Sound[]> {
    try {
      // Get trending sounds from last 7 days
      const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      
      const sounds = await this.firebaseService.getSoundsSince(since, 200);
      
      // Filter out sounds user has already interacted with
      const userInteractions = await this.getUserInteractions(userId);
      
      return sounds.filter(sound => 
        !userInteractions.has(sound.id) && 
        !excludeIds.includes(sound.id)
      );
      
    } catch (error) {
      console.error('Get candidate sounds failed:', error);
      return [];
    }
  }

  /**
   * Pre-compute user similarities for performance
   */
  private async precomputeUserSimilarities(): Promise<void> {
    try {
      // This would run periodically to compute user similarity matrix
      // For now, we'll compute on-demand
      console.log('User similarities will be computed on-demand for now');
      
    } catch (error) {
      console.error('Precompute user similarities failed:', error);
    }
  }

  /**
   * Pre-compute content similarities
   */
  private async precomputeContentSimilarities(): Promise<void> {
    try {
      // Get all sounds
      const sounds = await this.firebaseService.getAllSounds();
      
      // Compute similarity matrix
      for (let i = 0; i < sounds.length; i++) {
        const similarities: string[] = [];
        
        for (let j = 0; j < sounds.length; j++) {
          if (i !== j) {
            const similarity = this.calculateContentSimilarity(sounds[i], sounds[j]);
            if (similarity > 0.7) { // Threshold for similarity
              similarities.push(sounds[j].id);
            }
          }
        }
        
        this.similarityCache.set(sounds[i].id, similarities);
      }
      
      console.log(`Pre-computed similarities for ${sounds.length} sounds`);
      
    } catch (error) {
      console.error('Precompute content similarities failed:', error);
    }
  }

  /**
   * Calculate content similarity between two sounds
   */
  private calculateContentSimilarity(sound1: Sound, sound2: Sound): number {
    let similarity = 0;
    
    // Category similarity (50% weight)
    if (sound1.category === sound2.category) {
      similarity += 0.5;
    }
    
    // Tag similarity (30% weight)
    const commonTags = this.getCommonTags(sound1.tags || [], sound2.tags || []);
    const maxTags = Math.max(sound1.tags?.length || 0, sound2.tags?.length || 0);
    if (maxTags > 0) {
      similarity += (commonTags.length / maxTags) * 0.3;
    }
    
    // Duration similarity (20% weight)
    const durationDiff = Math.abs(sound1.duration - sound2.duration);
    const maxDuration = Math.max(sound1.duration, sound2.duration);
    if (maxDuration > 0) {
      similarity += (1 - durationDiff / maxDuration) * 0.2;
    }
    
    return similarity;
  }

  /**
   * Get common tags between two sound arrays
   */
  private getCommonTags(tags1: string[], tags2: string[]): string[] {
    const set1 = new Set(tags1);
    const set2 = new Set(tags2);
    return Array.from(set1).filter(tag => set2.has(tag));
  }

  /**
   * Fallback to trending sounds if recommendation fails
   */
  private async getTrendingFallback(limit: number, excludeIds: string[]): Promise<Sound[]> {
    try {
      const trendingAlgorithm = (await import('./TrendingAlgorithm')).TrendingAlgorithm.getInstance();
      return await trendingAlgorithm.getTrendingSounds(limit);
      
    } catch (error) {
      console.error('Trending fallback failed:', error);
      return [];
    }
  }

  /**
   * Track recommendation performance
   */
  private async trackRecommendations(
    userId: string, 
    recommendations: Sound[], 
    calculationTime: number
  ): Promise<void> {
    try {
      await this.analytics.trackEvent('recommendations_generated', {
        userId,
        recommendationCount: recommendations.length,
        calculationTime,
        soundIds: recommendations.map(s => s.id)
      });
      
    } catch (error) {
      console.error('Track recommendations failed:', error);
    }
  }

  /**
   * Track user interaction with recommendation
   */
  async trackRecommendationInteraction(
    userId: string,
    soundId: string,
    action: 'play' | 'share' | 'save' | 'skip',
    recommendationScore: number
  ): Promise<void> {
    try {
      await this.analytics.trackEvent('recommendation_interaction', {
        userId,
        soundId,
        action,
        recommendationScore,
        timestamp: new Date().toISOString()
      });
      
      // Update user interaction cache
      const interactions = this.userInteractionCache.get(userId) || new Map();
      interactions.set(soundId, action === 'play' ? 1 : 0.5);
      this.userInteractionCache.set(userId, interactions);
      
    } catch (error) {
      console.error('Track recommendation interaction failed:', error);
    }
  }

  /**
   * Get recommendation explanation for a specific sound
   */
  async getRecommendationExplanation(
    userId: string,
    soundId: string
  ): Promise<string> {
    try {
      const sound = await this.firebaseService.getSoundById(soundId);
      if (!sound) {
        return 'Sound not found';
      }
      
      const userInteractions = await this.getUserInteractions(userId);
      const factors = await this.calculateFactors(userId, sound, userInteractions);
      
      // Determine primary reason
      const maxFactor = Math.max(
        factors.userInteractions * this.weights.collaborative,
        factors.similarityScore * this.weights.contentBased,
        factors.trendingScore * this.weights.trending,
        factors.recencyScore * this.weights.recency
      );
      
      if (maxFactor === factors.userInteractions * this.weights.collaborative) {
        return 'Recommended based on your listening history';
      } else if (maxFactor === factors.similarityScore * this.weights.contentBased) {
        return 'Similar to sounds you enjoy';
      } else if (maxFactor === factors.trendingScore * this.weights.trending) {
        return 'Trending with users like you';
      } else {
        return 'New and popular content';
      }
      
    } catch (error) {
      console.error('Get recommendation explanation failed:', error);
      return 'Recommended for you';
    }
  }

  /**
   * Get user's favorite sounds (highly interacted with)
   */
  private async getUserFavoriteSounds(userId: string): Promise<Sound[]> {
    try {
      const interactions = await this.getUserInteractions(userId);
      const favoriteSoundIds = Array.from(interactions.entries())
        .filter(([, count]) => count >= 3) // At least 3 interactions
        .map(([soundId]) => soundId)
        .slice(0, 20); // Top 20 favorites
      
      return await this.firebaseService.getSoundsByIds(favoriteSoundIds);
      
    } catch (error) {
      console.error('Get user favorite sounds failed:', error);
      return [];
    }
  }

  /**
   * Get user's friends (users with similar tastes)
   */
  private async getUserFriends(userId: string): Promise<string[]> {
    try {
      // For now, return similar users as "friends"
      return await this.findSimilarUsers(userId, 20);
      
    } catch (error) {
      console.error('Get user friends failed:', error);
      return [];
    }
  }

  /**
   * Get friend interactions with a specific sound
   */
  private async getFriendInteractions(friendIds: string[], soundId: string): Promise<number> {
    try {
      let totalInteractions = 0;
      
      for (const friendId of friendIds) {
        const interactions = await this.getUserInteractions(friendId);
        if (interactions.has(soundId)) {
          totalInteractions += interactions.get(soundId)!;
        }
      }
      
      return totalInteractions;
      
    } catch (error) {
      console.error('Get friend interactions failed:', error);
      return 0;
    }
  }

  /**
   * Get users who interacted with a specific sound
   */
  private async getSoundInteractors(soundId: string): Promise<string[]> {
    try {
      // This would query Firebase for users who interacted with this sound
      // For now, return empty array
      return [];
      
    } catch (error) {
      console.error('Get sound interactors failed:', error);
      return [];
    }
  }

  /**
   * Get similar user interactions with a sound
   */
  private async getSimilarUserInteractions(similarUsers: string[], soundId: string): Promise<number> {
    try {
      let totalInteractions = 0;
      
      for (const similarUser of similarUsers) {
        const interactions = await this.getUserInteractions(similarUser);
        if (interactions.has(soundId)) {
          totalInteractions += interactions.get(soundId)!;
        }
      }
      
      // Normalize by number of similar users
      return totalInteractions / similarUsers.length;
      
    } catch (error) {
      console.error('Get similar user interactions failed:', error);
      return 0;
    }
  }

  /**
   * Cleanup function
   */
  cleanup(): void {
    this.userInteractionCache.clear();
    this.similarityCache.clear();
  }
}

// Recommendation analytics helper
export class RecommendationAnalytics {
  static async trackRecommendationSuccess(
    userId: string,
    soundId: string,
    score: number,
    action: string
  ): Promise<void> {
    console.log(`Recommendation success: ${userId} -> ${soundId} (${score}) -> ${action}`);
    
    // Track recommendation effectiveness
    // In a real app, this would send to analytics service
  }
  
  static async trackAlgorithmPerformance(
    calculationTime: number,
    recommendationCount: number,
    cacheHitRate: number
  ): Promise<void> {
    console.log(`Algorithm performance: ${calculationTime}ms, ${recommendationCount} recs, ${cacheHitRate}% cache hit`);
    
    // Track algorithm efficiency for optimization
  }
  
  static calculateDiversityScore(recommendations: Sound[]): number {
    // Calculate how diverse the recommendations are
    const categories = new Set(recommendations.map(s => s.category));
    const tags = new Set(recommendations.flatMap(s => s.tags || []));
    
    return (categories.size + tags.size) / (recommendations.length * 2);
  }
  
  static calculateSerendipityScore(
    recommendations: Sound[],
    userHistory: string[]
  ): number {
    // Calculate how surprising the recommendations are
    const novelRecommendations = recommendations.filter(s => !userHistory.includes(s.id));
    return novelRecommendations.length / recommendations.length;
  }
}