import Sound from 'react-native-sound';
import { Sound as SoundType, AudioCacheItem, AppConfig } from '../types';
import { DeviceInfo } from '../utils/DeviceInfo';
import { FirebaseService } from './FirebaseService';
import { Analytics } from './Analytics';
import { NetInfo } from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';

export class EnhancedAudioEngine {
  private currentSound: Sound | null = null;
  private cache: Map<string, AudioCacheItem> = new Map();
  private cacheSize = 15; // Increased from 10 for better UX
  private preloadQueue: string[] = [];
  private trendingQueue: string[] = [];
  private sponsoredQueue: string[] = [];
  private firebaseService: FirebaseService;
  private analytics: Analytics;
  private cacheWarmingInterval: NodeJS.Timeout | null = null;
  private networkStatus: boolean = true;
  private cacheStats = {
    hits: 0,
    misses: 0,
    evictions: 0,
    downloads: 0
  };

  constructor() {
    this.firebaseService = new FirebaseService();
    this.analytics = new Analytics();
    Sound.setCategory('Playback');
    this.setupNetworkMonitoring();
    this.loadCacheStats();
  }

  async initialize(): Promise<void> {
    try {
      console.log('EnhancedAudioEngine: Initializing...');
      
      // Load cache from storage
      await this.loadCacheFromStorage();
      
      // Start cache warming
      this.startCacheWarming();
      
      // Preload initial sounds
      await this.preloadSounds();
      
      // Set up periodic cache management
      this.setupPeriodicCacheManagement();
      
      console.log('EnhancedAudioEngine: Initialization complete');
      
    } catch (error) {
      console.error('EnhancedAudioEngine: Initialization failed:', error);
      await this.analytics.trackEvent('audio_engine_init_failed', {
        error: error.message,
        deviceId: DeviceInfo.getUniqueId()
      });
      throw error;
    }
  }

  private setupNetworkMonitoring(): void {
    NetInfo.addEventListener(state => {
      this.networkStatus = state.isConnected ?? false;
      
      if (this.networkStatus) {
        this.resumeDownloads();
      } else {
        this.pauseDownloads();
      }
    });
  }

  private async loadCacheFromStorage(): Promise<void> {
    try {
      const cachedData = await AsyncStorage.getItem('audio_cache_metadata');
      if (cachedData) {
        const cacheData = JSON.parse(cachedData);
        
        // Validate and restore cache items
        for (const [soundId, cacheItem] of Object.entries(cacheData)) {
          if (await this.validateCacheItem(cacheItem as AudioCacheItem)) {
            this.cache.set(soundId, cacheItem as AudioCacheItem);
          }
        }
        
        console.log(`EnhancedAudioEngine: Restored ${this.cache.size} items from storage`);
      }
    } catch (error) {
      console.error('EnhancedAudioEngine: Failed to load cache from storage:', error);
    }
  }

  private async saveCacheToStorage(): Promise<void> {
    try {
      const cacheData = Object.fromEntries(this.cache);
      await AsyncStorage.setItem('audio_cache_metadata', JSON.stringify(cacheData));
    } catch (error) {
      console.error('EnhancedAudioEngine: Failed to save cache to storage:', error);
    }
  }

  private async validateCacheItem(cacheItem: AudioCacheItem): Promise<boolean> {
    try {
      const { RNFS } = await import('react-native-fs');
      return await RNFS.exists(cacheItem.localPath);
    } catch (error) {
      return false;
    }
  }

  private startCacheWarming(): void {
    // Warm cache every 30 minutes
    this.cacheWarmingInterval = setInterval(async () => {
      await this.performCacheWarming();
    }, 30 * 60 * 1000);
    
    // Initial warming after 5 seconds
    setTimeout(async () => {
      await this.performCacheWarming();
    }, 5000);
  }

  private async performCacheWarming(): Promise<void> {
    if (!this.networkStatus) return;
    
    try {
      console.log('EnhancedAudioEngine: Performing cache warming...');
      
      // Get trending sounds
      const trendingSounds = await this.firebaseService.getTrendingSounds(20);
      
      // Get sponsored sounds
      const sponsoredSound = await this.firebaseService.getActiveSponsoredSound();
      
      // Update queues
      this.trendingQueue = trendingSounds.map(s => s.id);
      if (sponsoredSound) {
        this.sponsoredQueue = [sponsoredSound.id];
      }
      
      // Prioritize sponsored sounds (10% chance)
      const shouldIncludeSponsored = Math.random() < 0.1;
      const soundsToCache = shouldIncludeSponsored && this.sponsoredQueue.length > 0
        ? [...this.sponsoredQueue, ...this.trendingQueue.slice(0, 14)]
        : this.trendingQueue.slice(0, 15);
      
      // Add to preload queue
      this.preloadQueue = [...new Set([...this.preloadQueue, ...soundsToCache])];
      
      // Process queue
      await this.processPreloadQueue();
      
      console.log('EnhancedAudioEngine: Cache warming complete');
      
    } catch (error) {
      console.error('EnhancedAudioEngine: Cache warming failed:', error);
    }
  }

  private async preloadSounds(): Promise<void> {
    try {
      // Get initial trending sounds
      const trendingSounds = await this.firebaseService.getTrendingSounds(this.cacheSize);
      
      // Queue them for preloading
      for (const sound of trendingSounds) {
        if (!this.cache.has(sound.id)) {
          this.preloadQueue.push(sound.id);
        }
      }
      
      // Start preloading
      await this.processPreloadQueue();
      
    } catch (error) {
      console.error('EnhancedAudioEngine: Preload sounds failed:', error);
    }
  }

  private async processPreloadQueue(): Promise<void> {
    if (this.preloadQueue.length === 0 || !this.networkStatus) return;
    
    const soundId = this.preloadQueue.shift();
    if (!soundId) return;
    
    // Skip if already cached
    if (this.cache.has(soundId)) {
      return this.processPreloadQueue();
    }
    
    try {
      // Get sound data
      const soundData = await this.firebaseService.getSoundById(soundId);
      if (!soundData) {
        return this.processPreloadQueue();
      }
      
      // Download and cache
      await this.cacheAudioFile(soundData);
      
      // Track successful download
      this.cacheStats.downloads++;
      
      // Continue processing queue
      return this.processPreloadQueue();
      
    } catch (error) {
      console.error(`EnhancedAudioEngine: Failed to preload sound ${soundId}:`, error);
      
      // Re-queue for later retry
      if (!this.preloadQueue.includes(soundId)) {
        this.preloadQueue.push(soundId);
      }
      
      return this.processPreloadQueue();
    }
  }

  private async cacheAudioFile(sound: SoundType): Promise<string> {
    const { RNFS } = await import('react-native-fs');
    
    try {
      // Create cache directory
      const cacheDir = `${RNFS.DocumentDirectoryPath}/audio_cache`;
      const dirExists = await RNFS.exists(cacheDir);
      if (!dirExists) {
        await RNFS.mkdir(cacheDir);
      }

      // Download file with retry logic
      const localPath = `${cacheDir}/${sound.id}.mp3`;
      let retryCount = 0;
      const maxRetries = 3;
      
      while (retryCount < maxRetries) {
        try {
          const downloadResult = await RNFS.downloadFile({
            fromUrl: sound.audioUrl,
            toFile: localPath,
            background: true,
            discretionary: true,
            cacheable: false, // We handle caching ourselves
          }).promise;

          if (downloadResult.statusCode === 200) {
            // Add to cache
            const cacheItem: AudioCacheItem = {
              soundId: sound.id,
              localPath,
              downloadedAt: new Date(),
              lastUsed: new Date(),
            };
            
            this.cache.set(sound.id, cacheItem);
            await this.saveCacheToStorage();
            
            // Manage cache size
            await this.manageCacheSize();
            
            return localPath;
          } else {
            throw new Error(`Download failed with status: ${downloadResult.statusCode}`);
          }
        } catch (error) {
          retryCount++;
          if (retryCount >= maxRetries) {
            throw error;
          }
          // Wait before retry
          await new Promise(resolve => setTimeout(resolve, 1000 * retryCount));
        }
      }
      
      throw new Error('Max retries exceeded');
      
    } catch (error) {
      console.error(`EnhancedAudioEngine: Failed to cache audio file for ${sound.id}:`, error);
      throw error;
    }
  }

  private async manageCacheSize(): Promise<void> {
    if (this.cache.size <= this.cacheSize) return;

    // Find least recently used items
    const cacheArray = Array.from(this.cache.entries());
    cacheArray.sort(([, a], [, b]) => a.lastUsed.getTime() - b.lastUsed.getTime());

    // Remove oldest items
    const itemsToRemove = cacheArray.slice(0, this.cache.size - this.cacheSize);
    for (const [soundId] of itemsToRemove) {
      await this.removeFromCache(soundId);
      this.cacheStats.evictions++;
    }
  }

  private async removeFromCache(soundId: string): Promise<void> {
    const cacheItem = this.cache.get(soundId);
    if (cacheItem) {
      const { RNFS } = await import('react-native-fs');
      
      try {
        await RNFS.unlink(cacheItem.localPath);
        this.cache.delete(soundId);
        await this.saveCacheToStorage();
      } catch (error) {
        console.error(`EnhancedAudioEngine: Failed to remove cached file for ${soundId}:`, error);
      }
    }
  }

  async getNextSound(): Promise<SoundType> {
    try {
      // Try to get trending sound first
      const trendingSounds = await this.firebaseService.getTrendingSounds(20);
      
      if (trendingSounds.length > 0) {
        // Weight selection towards more popular sounds
        const weightedSounds = this.weightSoundSelection(trendingSounds);
        const selectedSound = this.selectWeightedSound(weightedSounds);
        
        if (selectedSound) {
          // Ensure it's cached or cache it now
          if (!this.cache.has(selectedSound.id)) {
            await this.cacheAudioFile(selectedSound);
          }
          
          // Update cache stats
          if (this.cache.has(selectedSound.id)) {
            this.cacheStats.hits++;
            this.cache.get(selectedSound.id)!.lastUsed = new Date();
          } else {
            this.cacheStats.misses++;
          }
          
          return selectedSound;
        }
      }

      // Fallback to random sound
      const fallbackSound = await this.firebaseService.getRandomSound();
      if (!fallbackSound) {
        throw new Error('No sounds available');
      }

      return fallbackSound;
      
    } catch (error) {
      console.error('EnhancedAudioEngine: Get next sound failed:', error);
      throw error;
    }
  }

  private weightSoundSelection(sounds: SoundType[]): Array<{sound: SoundType, weight: number}> {
    return sounds.map(sound => {
      // Weight by trend score, use count, and recency
      const trendWeight = sound.trendScore || 0;
      const useWeight = sound.useCount * 0.1; // Use count has lower weight
      const recencyWeight = this.calculateRecencyWeight(sound.createdAt);
      
      const totalWeight = trendWeight + useWeight + recencyWeight;
      return { sound, weight: Math.max(totalWeight, 0.1) };
    });
  }

  private calculateRecencyWeight(createdAt: Date): number {
    const now = new Date();
    const ageInHours = (now.getTime() - createdAt.getTime()) / (1000 * 60 * 60);
    
    // Higher weight for newer sounds, decay over time
    if (ageInHours < 24) return 1.0;
    if (ageInHours < 72) return 0.5;
    if (ageInHours < 168) return 0.2; // 1 week
    return 0.05;
  }

  private selectWeightedSound(weightedSounds: Array<{sound: SoundType, weight: number}>): SoundType | null {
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

  async playSound(sound: SoundType): Promise<void> {
    return new Promise(async (resolve, reject) => {
      try {
        // Stop current sound if playing
        if (this.currentSound) {
          this.currentSound.stop();
          this.currentSound.release();
        }

        // Get local path or use remote URL
        let audioPath = sound.audioUrl;
        const cacheItem = this.cache.get(sound.id);
        if (cacheItem) {
          audioPath = cacheItem.localPath;
          cacheItem.lastUsed = new Date();
          await this.saveCacheToStorage();
        }

        // Create new sound instance
        this.currentSound = new Sound(audioPath, '', async (error) => {
          if (error) {
            console.error('EnhancedAudioEngine: Failed to load sound:', error);
            
            // If cached file failed, try remote URL
            if (cacheItem && audioPath === cacheItem.localPath) {
              console.log('EnhancedAudioEngine: Trying remote URL after cache failure');
              this.currentSound = new Sound(sound.audioUrl, '', (remoteError) => {
                if (remoteError) {
                  reject(remoteError);
                  return;
                }
                this.playLoadedSound(sound, resolve, reject);
              });
            } else {
              reject(error);
              return;
            }
          } else {
            this.playLoadedSound(sound, resolve, reject);
          }
        });

        // Set volume
        this.currentSound.setVolume(1.0);
        
      } catch (error) {
        console.error('EnhancedAudioEngine: Play sound failed:', error);
        reject(error);
      }
    });
  }

  private playLoadedSound(sound: SoundType, resolve: () => void, reject: (error: any) => void): void {
    if (!this.currentSound) {
      reject(new Error('Sound not loaded'));
      return;
    }

    this.currentSound.play((success) => {
      if (success) {
        // Update play count
        this.firebaseService.incrementPlayCount(sound.id);
        
        // Track analytics
        this.analytics.trackSoundInteraction(sound.id, 'play');
        
        // Preload next sound
        this.preloadNextSound();
        
        resolve();
      } else {
        reject(new Error('Playback failed'));
      }
    });
  }

  private preloadNextSound(): void {
    // Add a random trending sound to preload queue
    setTimeout(async () => {
      try {
        const trendingSounds = await this.firebaseService.getTrendingSounds(5);
        if (trendingSounds.length > 0) {
          const randomSound = trendingSounds[Math.floor(Math.random() * trendingSounds.length)];
          if (!this.cache.has(randomSound.id) && !this.preloadQueue.includes(randomSound.id)) {
            this.preloadQueue.push(randomSound.id);
            this.processPreloadQueue();
          }
        }
      } catch (error) {
        console.error('EnhancedAudioEngine: Preload next sound failed:', error);
      }
    }, 1000);
  }

  private setupPeriodicCacheManagement(): void {
    // Daily cache cleanup
    setInterval(async () => {
      await this.cleanupOldCacheItems();
    }, 24 * 60 * 60 * 1000);
    
    // Hourly cache stats save
    setInterval(async () => {
      await this.saveCacheStats();
    }, 60 * 60 * 1000);
  }

  private async cleanupOldCacheItems(): Promise<void> {
    const now = new Date();
    const maxAge = 7 * 24 * 60 * 60 * 1000; // 7 days
    let cleanedCount = 0;

    for (const [soundId, cacheItem] of this.cache.entries()) {
      if (now.getTime() - cacheItem.downloadedAt.getTime() > maxAge) {
        await this.removeFromCache(soundId);
        cleanedCount++;
      }
    }
    
    if (cleanedCount > 0) {
      console.log(`EnhancedAudioEngine: Cleaned up ${cleanedCount} old cache items`);
    }
  }

  private async loadCacheStats(): Promise<void> {
    try {
      const statsData = await AsyncStorage.getItem('audio_cache_stats');
      if (statsData) {
        this.cacheStats = JSON.parse(statsData);
      }
    } catch (error) {
      console.error('EnhancedAudioEngine: Failed to load cache stats:', error);
    }
  }

  private async saveCacheStats(): Promise<void> {
    try {
      await AsyncStorage.setItem('audio_cache_stats', JSON.stringify(this.cacheStats));
    } catch (error) {
      console.error('EnhancedAudioEngine: Failed to save cache stats:', error);
    }
  }

  private resumeDownloads(): void {
    console.log('EnhancedAudioEngine: Network connection restored, resuming downloads');
    this.processPreloadQueue();
  }

  private pauseDownloads(): void {
    console.log('EnhancedAudioEngine: Network connection lost, pausing downloads');
  }

  async cleanup(): Promise<void> {
    if (this.currentSound) {
      this.currentSound.stop();
      this.currentSound.release();
    }
    
    if (this.cacheWarmingInterval) {
      clearInterval(this.cacheWarmingInterval);
    }
    
    await this.saveCacheStats();
    await this.saveCacheToStorage();
  }

  getCacheStats() {
    return {
      size: this.cache.size,
      maxSize: this.cacheSize,
      hits: this.cacheStats.hits,
      misses: this.cacheStats.misses,
      evictions: this.cacheStats.evictions,
      downloads: this.cacheStats.downloads,
      hitRate: this.cacheStats.hits / (this.cacheStats.hits + this.cacheStats.misses) || 0,
      items: Array.from(this.cache.keys())
    };
  }

  async exportCacheStats(): Promise<void> {
    const stats = this.getCacheStats();
    await this.analytics.trackEvent('cache_stats', stats);
  }
}