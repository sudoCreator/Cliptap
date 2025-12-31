import { FirebaseService } from './FirebaseService';
import { AnalyticsService } from './AnalyticsService';

interface APIKey {
  key: string;
  name: string;
  createdAt: Date;
  lastUsed?: Date;
  usageCount: number;
  rateLimit: number;
  permissions: string[];
}

interface APIRequest {
  endpoint: string;
  method: string;
  apiKey: string;
  timestamp: Date;
  responseTime: number;
  status: number;
  userAgent?: string;
  ip?: string;
}

interface APISound {
  id: string;
  title: string;
  description?: string;
  duration: number;
  category: string;
  tags: string[];
  audioUrl: string;
  waveformUrl: string;
  thumbnailUrl: string;
  creatorId: string;
  creatorName: string;
  playCount: number;
  shareCount: number;
  likeCount: number;
  createdAt: Date;
  isPublic: boolean;
  allowRemix: boolean;
}

interface APIResponse<T> {
  success: boolean;
  data?: T;
  error?: string;
  metadata?: {
    total?: number;
    page?: number;
    limit?: number;
    hasMore?: boolean;
  };
}

export class PublicAPI {
  private firebaseService: FirebaseService;
  private analyticsService: AnalyticsService;
  private apiKeys: Map<string, APIKey> = new Map();

  constructor(
    firebaseService: FirebaseService,
    analyticsService: AnalyticsService
  ) {
    this.firebaseService = firebaseService;
    this.analyticsService = analyticsService;
  }

  async initialize(): Promise<void> {
    // Load existing API keys from Firebase
    const keys = await this.firebaseService.getAllAPIKeys();
    keys.forEach(key => {
      this.apiKeys.set(key.key, key);
    });

    await this.analyticsService.logEvent('public_api_initialized', {
      apiKeyCount: keys.length,
      timestamp: Date.now()
    });
  }

  async generateAPIKey(
    name: string,
    permissions: string[] = ['read'],
    rateLimit: number = 1000
  ): Promise<string> {
    const key = this.generateUniqueKey();
    const apiKey: APIKey = {
      key,
      name,
      createdAt: new Date(),
      usageCount: 0,
      rateLimit,
      permissions
    };

    // Store in Firebase
    await this.firebaseService.storeAPIKey(apiKey);
    
    // Cache locally
    this.apiKeys.set(key, apiKey);

    await this.analyticsService.logEvent('api_key_generated', {
      key,
      name,
      permissions,
      rateLimit,
      timestamp: Date.now()
    });

    return key;
  }

  async validateAPIKey(key: string): Promise<boolean> {
    const apiKey = this.apiKeys.get(key);
    
    if (!apiKey) {
      return false;
    }

    // Check if key is active and not expired
    // In real implementation, would check expiration date
    
    return true;
  }

  async checkRateLimit(key: string): Promise<boolean> {
    const apiKey = this.apiKeys.get(key);
    
    if (!apiKey) {
      return false;
    }

    // In real implementation, would check actual usage against rate limit
    // For now, simulate rate limiting
    const usage = await this.firebaseService.getAPIUsageCount(key, 'hour');
    
    return usage < apiKey.rateLimit;
  }

  async logAPIRequest(request: APIRequest): Promise<void> {
    // Store request in Firebase for analytics
    await this.firebaseService.logAPIRequest(request);
    
    // Update API key usage
    const apiKey = this.apiKeys.get(request.apiKey);
    if (apiKey) {
      apiKey.usageCount++;
      apiKey.lastUsed = new Date();
      
      await this.firebaseService.updateAPIKeyUsage(request.apiKey, {
        usageCount: apiKey.usageCount,
        lastUsed: apiKey.lastUsed
      });
    }

    await this.analyticsService.logEvent('api_request', {
      endpoint: request.endpoint,
      method: request.method,
      status: request.status,
      responseTime: request.responseTime,
      timestamp: request.timestamp.getTime()
    });
  }

  // API Endpoints Implementation

  async getSounds(
    apiKey: string,
    options: {
      page?: number;
      limit?: number;
      category?: string;
      tags?: string[];
      sortBy?: 'plays' | 'shares' | 'likes' | 'created' | 'trending';
      sortOrder?: 'asc' | 'desc';
      search?: string;
    } = {}
  ): Promise<APIResponse<APISound[]>> {
    const startTime = Date.now();
    
    try {
      // Validate API key
      if (!await this.validateAPIKey(apiKey)) {
        throw new Error('Invalid API key');
      }

      // Check rate limit
      if (!await this.checkRateLimit(apiKey)) {
        throw new Error('Rate limit exceeded');
      }

      // Get sounds from Firebase
      const sounds = await this.firebaseService.getPublicSounds(options);
      
      // Convert to API format
      const apiSounds: APISound[] = sounds.map(sound => ({
        id: sound.id,
        title: sound.title,
        description: sound.description,
        duration: sound.duration,
        category: sound.category,
        tags: sound.tags,
        audioUrl: sound.audioUrl,
        waveformUrl: sound.waveformUrl,
        thumbnailUrl: sound.thumbnailUrl,
        creatorId: sound.creatorId,
        creatorName: sound.creatorName || 'Unknown',
        playCount: sound.playCount || 0,
        shareCount: sound.shareCount || 0,
        likeCount: sound.likeCount || 0,
        createdAt: sound.createdAt,
        isPublic: sound.isPublic,
        allowRemix: sound.allowRemix
      }));

      // Log successful request
      await this.logAPIRequest({
        endpoint: '/sounds',
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: 200
      });

      return {
        success: true,
        data: apiSounds,
        metadata: {
          total: apiSounds.length,
          page: options.page || 1,
          limit: options.limit || 20,
          hasMore: apiSounds.length >= (options.limit || 20)
        }
      };

    } catch (error) {
      await this.logAPIRequest({
        endpoint: '/sounds',
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: error.message === 'Rate limit exceeded' ? 429 : 400
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  async getSound(
    apiKey: string,
    soundId: string
  ): Promise<APIResponse<APISound>> {
    const startTime = Date.now();
    
    try {
      if (!await this.validateAPIKey(apiKey)) {
        throw new Error('Invalid API key');
      }

      const sound = await this.firebaseService.getSoundById(soundId);
      
      if (!sound || !sound.isPublic) {
        throw new Error('Sound not found');
      }

      const apiSound: APISound = {
        id: sound.id,
        title: sound.title,
        description: sound.description,
        duration: sound.duration,
        category: sound.category,
        tags: sound.tags,
        audioUrl: sound.audioUrl,
        waveformUrl: sound.waveformUrl,
        thumbnailUrl: sound.thumbnailUrl,
        creatorId: sound.creatorId,
        creatorName: sound.creatorName || 'Unknown',
        playCount: sound.playCount || 0,
        shareCount: sound.shareCount || 0,
        likeCount: sound.likeCount || 0,
        createdAt: sound.createdAt,
        isPublic: sound.isPublic,
        allowRemix: sound.allowRemix
      };

      await this.logAPIRequest({
        endpoint: `/sounds/${soundId}`,
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: 200
      });

      return {
        success: true,
        data: apiSound
      };

    } catch (error) {
      await this.logAPIRequest({
        endpoint: `/sounds/${soundId}`,
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: error.message === 'Sound not found' ? 404 : 400
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  async getTrendingSounds(
    apiKey: string,
    options: {
      limit?: number;
      timeframe?: 'hour' | 'day' | 'week' | 'month';
      category?: string;
    } = {}
  ): Promise<APIResponse<APISound[]>> {
    const startTime = Date.now();
    
    try {
      if (!await this.validateAPIKey(apiKey)) {
        throw new Error('Invalid API key');
      }

      const trendingSounds = await this.firebaseService.getTrendingSounds(options);
      
      const apiSounds: APISound[] = trendingSounds.map(sound => ({
        id: sound.id,
        title: sound.title,
        description: sound.description,
        duration: sound.duration,
        category: sound.category,
        tags: sound.tags,
        audioUrl: sound.audioUrl,
        waveformUrl: sound.waveformUrl,
        thumbnailUrl: sound.thumbnailUrl,
        creatorId: sound.creatorId,
        creatorName: sound.creatorName || 'Unknown',
        playCount: sound.playCount || 0,
        shareCount: sound.shareCount || 0,
        likeCount: sound.likeCount || 0,
        createdAt: sound.createdAt,
        isPublic: sound.isPublic,
        allowRemix: sound.allowRemix
      }));

      await this.logAPIRequest({
        endpoint: '/trending',
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: 200
      });

      return {
        success: true,
        data: apiSounds,
        metadata: {
          total: apiSounds.length,
          timeframe: options.timeframe || 'day'
        }
      };

    } catch (error) {
      await this.logAPIRequest({
        endpoint: '/trending',
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: 400
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  async getCategories(apiKey: string): Promise<APIResponse<string[]>> {
    const startTime = Date.now();
    
    try {
      if (!await this.validateAPIKey(apiKey)) {
        throw new Error('Invalid API key');
      }

      const categories = await this.firebaseService.getSoundCategories();

      await this.logAPIRequest({
        endpoint: '/categories',
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: 200
      });

      return {
        success: true,
        data: categories
      };

    } catch (error) {
      await this.logAPIRequest({
        endpoint: '/categories',
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: 400
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  async getStats(apiKey: string): Promise<APIResponse<any>> {
    const startTime = Date.now();
    
    try {
      if (!await this.validateAPIKey(apiKey)) {
        throw new Error('Invalid API key');
      }

      const stats = await this.firebaseService.getPlatformStats();

      await this.logAPIRequest({
        endpoint: '/stats',
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: 200
      });

      return {
        success: true,
        data: stats
      };

    } catch (error) {
      await this.logAPIRequest({
        endpoint: '/stats',
        method: 'GET',
        apiKey,
        timestamp: new Date(),
        responseTime: Date.now() - startTime,
        status: 400
      });

      return {
        success: false,
        error: error.message
      };
    }
  }

  async revokeAPIKey(key: string): Promise<void> {
    // Remove from Firebase
    await this.firebaseService.deleteAPIKey(key);
    
    // Remove from local cache
    this.apiKeys.delete(key);

    await this.analyticsService.logEvent('api_key_revoked', {
      key,
      timestamp: Date.now()
    });
  }

  async getAPIKeyUsage(key: string, timeframe: 'day' | 'week' | 'month' = 'day'): Promise<any> {
    return await this.firebaseService.getAPIUsage(key, timeframe);
  }

  private generateUniqueKey(): string {
    const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    let key = '';
    for (let i = 0; i < 32; i++) {
      key += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    return `ct_${key}`;
  }

  getActiveKeys(): APIKey[] {
    return Array.from(this.apiKeys.values());
  }
}