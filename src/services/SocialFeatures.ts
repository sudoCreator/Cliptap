import { Sound, UserProfile, SoundCollection } from '../types';
import { FirebaseService } from './FirebaseService';
import { Analytics } from './Analytics';
import { DeviceInfo } from '../utils/DeviceInfo';

export interface SocialInteraction {
  userId: string;
  targetUserId: string;
  action: 'follow' | 'unfollow' | 'like' | 'comment' | 'share';
  timestamp: Date;
  metadata?: any;
}

export interface SocialFeedItem {
  id: string;
  type: 'sound_shared' | 'user_followed' | 'collection_created' | 'sound_liked';
  userId: string;
  userName: string;
  userAvatar?: string;
  timestamp: Date;
  data: any;
}

export interface Comment {
  id: string;
  userId: string;
  userName: string;
  userAvatar?: string;
  content: string;
  timestamp: Date;
  likes: number;
  replies: Comment[];
}

export class SocialFeatures {
  private static instance: SocialFeatures;
  private firebaseService: FirebaseService;
  private analytics: Analytics;
  private currentUserId: string;

  private constructor() {
    this.firebaseService = new FirebaseService();
    this.analytics = new Analytics();
    this.currentUserId = DeviceInfo.getUniqueId();
  }

  static getInstance(): SocialFeatures {
    if (!SocialFeatures.instance) {
      SocialFeatures.instance = new SocialFeatures();
    }
    return SocialFeatures.instance;
  }

  async initialize(): Promise<void> {
    try {
      console.log('SocialFeatures: Initializing...');
      
      // Create user profile if doesn't exist
      await this.ensureUserProfile();
      
      console.log('SocialFeatures: Initialization complete');
      
    } catch (error) {
      console.error('SocialFeatures: Initialization failed:', error);
      throw error;
    }
  }

  /**
   * Ensure user profile exists
   */
  private async ensureUserProfile(): Promise<void> {
    try {
      const existingProfile = await this.firebaseService.getUserProfile(this.currentUserId);
      
      if (!existingProfile) {
        const newProfile: UserProfile = {
          userId: this.currentUserId,
          displayName: `User${this.currentUserId.substr(0, 6)}`,
          avatarUrl: this.generateDefaultAvatar(),
          bio: 'Loving viral sounds on ClipTap!',
          followerCount: 0,
          followingCount: 0,
          favoriteSounds: [],
          createdCollections: [],
          joinDate: new Date(),
          isVerified: false
        };
        
        await this.firebaseService.createUserProfile(newProfile);
      }
      
    } catch (error) {
      console.error('Ensure user profile failed:', error);
    }
  }

  /**
   * Generate default avatar URL
   */
  private generateDefaultAvatar(): string {
    // Generate a unique avatar based on user ID
    const colors = ['FF6B35', '4A90E2', '50C878', 'FFD700', '9370DB'];
    const color = colors[Math.floor(Math.random() * colors.length)];
    return `https://ui-avatars.com/api/?name=${this.currentUserId}&background=${color}&color=fff&size=128`;
  }

  /**
   * Follow a user
   */
  async followUser(targetUserId: string): Promise<{ success: boolean; error?: string }> {
    try {
      if (targetUserId === this.currentUserId) {
        return { success: false, error: 'Cannot follow yourself' };
      }
      
      // Check if already following
      const isFollowing = await this.isFollowing(this.currentUserId, targetUserId);
      if (isFollowing) {
        return { success: false, error: 'Already following this user' };
      }
      
      // Create follow relationship
      await this.firebaseService.createFollowRelationship(this.currentUserId, targetUserId);
      
      // Update follower counts
      await this.updateFollowerCounts(this.currentUserId, targetUserId, 'follow');
      
      // Create social feed item
      await this.createSocialFeedItem({
        type: 'user_followed',
        userId: this.currentUserId,
        data: { targetUserId }
      });
      
      // Track analytics
      await this.analytics.trackEvent('user_followed', {
        userId: this.currentUserId,
        targetUserId,
        timestamp: new Date().toISOString()
      });
      
      return { success: true };
      
    } catch (error: any) {
      console.error('Follow user failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Unfollow a user
   */
  async unfollowUser(targetUserId: string): Promise<{ success: boolean; error?: string }> {
    try {
      // Remove follow relationship
      await this.firebaseService.removeFollowRelationship(this.currentUserId, targetUserId);
      
      // Update follower counts
      await this.updateFollowerCounts(this.currentUserId, targetUserId, 'unfollow');
      
      // Track analytics
      await this.analytics.trackEvent('user_unfollowed', {
        userId: this.currentUserId,
        targetUserId,
        timestamp: new Date().toISOString()
      });
      
      return { success: true };
      
    } catch (error: any) {
      console.error('Unfollow user failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Check if user is following another user
   */
  async isFollowing(userId: string, targetUserId: string): Promise<boolean> {
    try {
      return await this.firebaseService.isFollowing(userId, targetUserId);
      
    } catch (error) {
      console.error('Check following status failed:', error);
      return false;
    }
  }

  /**
   * Get user's followers
   */
  async getFollowers(userId: string, limit: number = 50): Promise<UserProfile[]> {
    try {
      const followerIds = await this.firebaseService.getFollowers(userId, limit);
      return await this.firebaseService.getUserProfiles(followerIds);
      
    } catch (error) {
      console.error('Get followers failed:', error);
      return [];
    }
  }

  /**
   * Get users that the user is following
   */
  async getFollowing(userId: string, limit: number = 50): Promise<UserProfile[]> {
    try {
      const followingIds = await this.firebaseService.getFollowing(userId, limit);
      return await this.firebaseService.getUserProfiles(followingIds);
      
    } catch (error) {
      console.error('Get following failed:', error);
      return [];
    }
  }

  /**
   * Update follower counts for both users
   */
  private async updateFollowerCounts(followerId: string, followeeId: string, action: 'follow' | 'unfollow'): Promise<void> {
    try {
      const increment = action === 'follow' ? 1 : -1;
      
      // Update follower's following count
      await this.firebaseService.updateUserProfileField(followerId, 'followingCount', increment);
      
      // Update followee's follower count
      await this.firebaseService.updateUserProfileField(followeeId, 'followerCount', increment);
      
    } catch (error) {
      console.error('Update follower counts failed:', error);
    }
  }

  /**
   * Create a sound collection
   */
  async createCollection(
    name: string,
    description: string,
    soundIds: string[],
    isPublic: boolean = true
  ): Promise<{ success: boolean; collectionId?: string; error?: string }> {
    try {
      const collectionId = `collection_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      const collection: SoundCollection = {
        collectionId,
        userId: this.currentUserId,
        name,
        description,
        soundIds,
        isPublic,
        followerCount: 0,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      
      await this.firebaseService.createSoundCollection(collection);
      
      // Update user's created collections
      await this.firebaseService.addToUserCollections(this.currentUserId, collectionId);
      
      // Create social feed item
      await this.createSocialFeedItem({
        type: 'collection_created',
        userId: this.currentUserId,
        data: { collectionId, name, soundCount: soundIds.length }
      });
      
      // Track analytics
      await this.analytics.trackEvent('collection_created', {
        userId: this.currentUserId,
        collectionId,
        soundCount: soundIds.length,
        isPublic
      });
      
      return { success: true, collectionId };
      
    } catch (error: any) {
      console.error('Create collection failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get user's collections
   */
  async getUserCollections(userId: string): Promise<SoundCollection[]> {
    try {
      return await this.firebaseService.getUserCollections(userId);
      
    } catch (error) {
      console.error('Get user collections failed:', error);
      return [];
    }
  }

  /**
   * Follow a collection
   */
  async followCollection(collectionId: string): Promise<{ success: boolean; error?: string }> {
    try {
      await this.firebaseService.followCollection(this.currentUserId, collectionId);
      
      // Update collection follower count
      await this.firebaseService.updateCollectionField(collectionId, 'followerCount', 1);
      
      // Track analytics
      await this.analytics.trackEvent('collection_followed', {
        userId: this.currentUserId,
        collectionId
      });
      
      return { success: true };
      
    } catch (error: any) {
      console.error('Follow collection failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Add comment to sound
   */
  async addComment(
    soundId: string,
    content: string,
    parentCommentId?: string
  ): Promise<{ success: boolean; commentId?: string; error?: string }> {
    try {
      const commentId = `comment_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
      
      // Get user profile for comment details
      const userProfile = await this.firebaseService.getUserProfile(this.currentUserId);
      
      const comment: Comment = {
        id: commentId,
        userId: this.currentUserId,
        userName: userProfile?.displayName || 'Anonymous',
        userAvatar: userProfile?.avatarUrl,
        content,
        timestamp: new Date(),
        likes: 0,
        replies: []
      };
      
      await this.firebaseService.addComment(soundId, comment, parentCommentId);
      
      // Track analytics
      await this.analytics.trackEvent('comment_added', {
        userId: this.currentUserId,
        soundId,
        commentId,
        hasParent: !!parentCommentId
      });
      
      return { success: true, commentId };
      
    } catch (error: any) {
      console.error('Add comment failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get comments for sound
   */
  async getComments(soundId: string, limit: number = 50): Promise<Comment[]> {
    try {
      return await this.firebaseService.getComments(soundId, limit);
      
    } catch (error) {
      console.error('Get comments failed:', error);
      return [];
    }
  }

  /**
   * Like a comment
   */
  async likeComment(soundId: string, commentId: string): Promise<{ success: boolean; error?: string }> {
    try {
      await this.firebaseService.likeComment(soundId, commentId);
      
      // Track analytics
      await this.analytics.trackEvent('comment_liked', {
        userId: this.currentUserId,
        soundId,
        commentId
      });
      
      return { success: true };
      
    } catch (error: any) {
      console.error('Like comment failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get social feed for user
   */
  async getSocialFeed(limit: number = 50, before?: Date): Promise<SocialFeedItem[]> {
    try {
      // Get user's following list
      const following = await this.getFollowing(this.currentUserId);
      const followingIds = following.map(user => user.userId);
      
      // Get feed items from followed users
      const feedItems = await this.firebaseService.getSocialFeed(followingIds, limit, before);
      
      return feedItems;
      
    } catch (error) {
      console.error('Get social feed failed:', error);
      return [];
    }
  }

  /**
   * Create social feed item
   */
  private async createSocialFeedItem(item: Omit<SocialFeedItem, 'id' | 'timestamp'>): Promise<void> {
    try {
      const feedItem: SocialFeedItem = {
        ...item,
        id: `feed_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        timestamp: new Date()
      };
      
      await this.firebaseService.createSocialFeedItem(feedItem);
      
    } catch (error) {
      console.error('Create social feed item failed:', error);
    }
  }

  /**
   * Share sound with social context
   */
  async shareSoundWithContext(
    sound: Sound,
    context: string = 'social_feed'
  ): Promise<{ success: boolean; error?: string }> {
    try {
      // Create social feed item for the share
      await this.createSocialFeedItem({
        type: 'sound_shared',
        userId: this.currentUserId,
        data: {
          soundId: sound.id,
          soundTitle: sound.title,
          context
        }
      });
      
      // Track analytics
      await this.analytics.trackEvent('sound_shared_social', {
        userId: this.currentUserId,
        soundId: sound.id,
        context
      });
      
      return { success: true };
      
    } catch (error: any) {
      console.error('Share sound with context failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get trending users (most followed)
   */
  async getTrendingUsers(limit: number = 20): Promise<UserProfile[]> {
    try {
      return await this.firebaseService.getTrendingUsers(limit);
      
    } catch (error) {
      console.error('Get trending users failed:', error);
      return [];
    }
  }

  /**
   * Search users
   */
  async searchUsers(query: string, limit: number = 20): Promise<UserProfile[]> {
    try {
      return await this.firebaseService.searchUsers(query, limit);
      
    } catch (error) {
      console.error('Search users failed:', error);
      return [];
    }
  }

  /**
   * Update user profile
   */
  async updateProfile(updates: Partial<UserProfile>): Promise<{ success: boolean; error?: string }> {
    try {
      await this.firebaseService.updateUserProfile(this.currentUserId, updates);
      
      // Track analytics
      await this.analytics.trackEvent('profile_updated', {
        userId: this.currentUserId,
        updates: Object.keys(updates)
      });
      
      return { success: true };
      
    } catch (error: any) {
      console.error('Update profile failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get user statistics
   */
  async getUserStats(userId: string): Promise<{
    followerCount: number;
    followingCount: number;
    soundCount: number;
    collectionCount: number;
  }> {
    try {
      const profile = await this.firebaseService.getUserProfile(userId);
      const collections = await this.getUserCollections(userId);
      
      return {
        followerCount: profile?.followerCount || 0,
        followingCount: profile?.followingCount || 0,
        soundCount: profile?.favoriteSounds?.length || 0,
        collectionCount: collections.length
      };
      
    } catch (error) {
      console.error('Get user stats failed:', error);
      return {
        followerCount: 0,
        followingCount: 0,
        soundCount: 0,
        collectionCount: 0
      };
    }
  }

  /**
   * Get mutual followers (users who follow you and you follow back)
   */
  async getMutualFollowers(userId: string): Promise<UserProfile[]> {
    try {
      const followers = await this.getFollowers(userId);
      const following = await this.getFollowing(userId);
      
      const followerIds = new Set(followers.map(f => f.userId));
      const followingIds = new Set(following.map(f => f.userId));
      
      const mutualIds = Array.from(followerIds).filter(id => followingIds.has(id));
      
      return followers.filter(f => mutualIds.includes(f.userId));
      
    } catch (error) {
      console.error('Get mutual followers failed:', error);
      return [];
    }
  }

  /**
   * Get social suggestions (users to follow)
   */
  async getSocialSuggestions(limit: number = 10): Promise<UserProfile[]> {
    try {
      // Get users followed by people you follow
      const following = await this.getFollowing(this.currentUserId);
      const suggestions = new Set<string>();
      
      for (const user of following) {
        const theirFollowing = await this.getFollowing(user.userId, 20);
        theirFollowing.forEach(f => {
          if (f.userId !== this.currentUserId) {
            suggestions.add(f.userId);
          }
        });
      }
      
      // Remove users you already follow
      const myFollowing = new Set((await this.getFollowing(this.currentUserId)).map(f => f.userId));
      const newSuggestions = Array.from(suggestions).filter(id => !myFollowing.has(id));
      
      // Get user profiles
      return await this.firebaseService.getUserProfiles(newSuggestions.slice(0, limit));
      
    } catch (error) {
      console.error('Get social suggestions failed:', error);
      return [];
    }
  }

  /**
   * Cleanup function
   */
  cleanup(): void {
    // No persistent connections to clean up
  }
}

// Social analytics helper
export class SocialAnalytics {
  static async trackSocialEngagement(
    userId: string,
    action: string,
    targetId: string,
    engagementType: string
  ): Promise<void> {
    console.log(`Social engagement: ${userId} ${action} ${targetId} (${engagementType})`);
    
    // Track social graph growth and engagement
    // In a real app, this would send to analytics service
  }
  
  static async trackNetworkGrowth(
    totalUsers: number,
    totalConnections: number,
    averageClustering: number
  ): Promise<void> {
    console.log(`Network growth: ${totalUsers} users, ${totalConnections} connections, ${averageClustering} clustering`);
    
    // Track social network metrics
  }
  
  static calculateNetworkDensity(followers: number, following: number): number {
    // Simple network density calculation
    return Math.min(followers, following) / Math.max(followers, following);
  }
  
  static calculateInfluenceScore(
    followerCount: number,
    engagementRate: number,
    contentQuality: number
  ): number {
    // Calculate user influence score
    return (followerCount * 0.3) + (engagementRate * 100 * 0.5) + (contentQuality * 0.2);
  }
}