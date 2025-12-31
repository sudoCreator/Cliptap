import Sound from 'react-native-sound';
import { Sound as SoundType, AudioCacheItem } from '../types';
import { DeviceInfo } from '../utils/DeviceInfo';
import { FirebaseService } from './FirebaseService';

export class AudioEngine {
  private currentSound: Sound | null = null;
  private cache: Map<string, AudioCacheItem> = new Map();
  private cacheSize = 10;
  private firebaseService: FirebaseService;
  private preloadQueue: string[] = [];

  constructor() {
    this.firebaseService = new FirebaseService();
    Sound.setCategory('Playback');
  }

  async initialize(): Promise<void> {
    try {
      // Preload initial sounds
      await this.preloadSounds();
      
      // Set up cache management
      this.setupCacheManagement();
    } catch (error) {
      console.error('AudioEngine initialization failed:', error);
      throw error;
    }
  }

  private async preloadSounds(): Promise<void> {
    try {
      // Get trending sounds from Firebase
      const trendingSounds = await this.firebaseService.getTrendingSounds(this.cacheSize);
      
      // Queue them for preloading
      for (const sound of trendingSounds) {
        this.preloadQueue.push(sound.id);
      }
      
      // Start preloading process
      await this.processPreloadQueue();
    } catch (error) {
      console.error('Preload sounds failed:', error);
    }
  }

  private async processPreloadQueue(): Promise<void> {
    if (this.preloadQueue.length === 0) return;

    const soundId = this.preloadQueue.shift();
    if (!soundId) return;

    try {
      // Check if already cached
      if (this.cache.has(soundId)) {
        return this.processPreloadQueue();
      }

      // Get sound data
      const soundData = await this.firebaseService.getSoundById(soundId);
      if (!soundData) {
        return this.processPreloadQueue();
      }

      // Download and cache the audio file
      await this.cacheAudioFile(soundData);
      
      // Process next item in queue
      return this.processPreloadQueue();
    } catch (error) {
      console.error(`Failed to preload sound ${soundId}:`, error);
      return this.processPreloadQueue();
    }
  }

  private async cacheAudioFile(sound: SoundType): Promise<string> {
    const { RNFS } = await import('react-native-fs');
    
    try {
      // Create cache directory if it doesn't exist
      const cacheDir = `${RNFS.DocumentDirectoryPath}/audio_cache`;
      const dirExists = await RNFS.exists(cacheDir);
      if (!dirExists) {
        await RNFS.mkdir(cacheDir);
      }

      // Download file
      const localPath = `${cacheDir}/${sound.id}.mp3`;
      const downloadResult = await RNFS.downloadFile({
        fromUrl: sound.audioUrl,
        toFile: localPath,
        background: true,
        discretionary: true,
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
        
        // Manage cache size
        await this.manageCacheSize();
        
        return localPath;
      } else {
        throw new Error(`Download failed with status: ${downloadResult.statusCode}`);
      }
    } catch (error) {
      console.error(`Failed to cache audio file for ${sound.id}:`, error);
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
    }
  }

  private async removeFromCache(soundId: string): Promise<void> {
    const cacheItem = this.cache.get(soundId);
    if (cacheItem) {
      const { RNFS } = await import('react-native-fs');
      
      try {
        await RNFS.unlink(cacheItem.localPath);
        this.cache.delete(soundId);
      } catch (error) {
        console.error(`Failed to remove cached file for ${soundId}:`, error);
      }
    }
  }

  async getNextSound(): Promise<SoundType> {
    try {
      // Check if we have sponsored sounds to show
      const sponsoredSound = await this.firebaseService.getActiveSponsoredSound();
      if (sponsoredSound && Math.random() < 0.1) { // 10% chance for sponsored
        return sponsoredSound;
      }

      // Get random trending sound
      const trendingSounds = await this.firebaseService.getTrendingSounds(50);
      if (trendingSounds.length > 0) {
        const randomIndex = Math.floor(Math.random() * trendingSounds.length);
        const selectedSound = trendingSounds[randomIndex];
        
        // Ensure it's cached
        if (!this.cache.has(selectedSound.id)) {
          await this.cacheAudioFile(selectedSound);
        }
        
        return selectedSound;
      }

      // Fallback to getting any available sound
      const fallbackSound = await this.firebaseService.getRandomSound();
      if (!fallbackSound) {
        throw new Error('No sounds available');
      }

      return fallbackSound;
    } catch (error) {
      console.error('Get next sound failed:', error);
      throw error;
    }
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
          // Update last used timestamp
          cacheItem.lastUsed = new Date();
        }

        // Create new sound instance
        this.currentSound = new Sound(audioPath, '', (error) => {
          if (error) {
            console.error('Failed to load sound:', error);
            reject(error);
            return;
          }

          // Play the sound
          this.currentSound?.play((success) => {
            if (success) {
              // Update play count
              this.firebaseService.incrementPlayCount(sound.id);
              resolve();
            } else {
              reject(new Error('Playback failed'));
            }
          });
        });

        // Set volume
        this.currentSound.setVolume(1.0);
      } catch (error) {
        console.error('Play sound failed:', error);
        reject(error);
      }
    });
  }

  private setupCacheManagement(): void {
    // Set up periodic cache cleanup
    setInterval(() => {
      this.cleanupOldCacheItems();
    }, 24 * 60 * 60 * 1000); // Daily cleanup
  }

  private async cleanupOldCacheItems(): Promise<void> {
    const now = new Date();
    const maxAge = 7 * 24 * 60 * 60 * 1000; // 7 days

    for (const [soundId, cacheItem] of this.cache.entries()) {
      if (now.getTime() - cacheItem.downloadedAt.getTime() > maxAge) {
        await this.removeFromCache(soundId);
      }
    }
  }

  async cleanup(): Promise<void> {
    if (this.currentSound) {
      this.currentSound.stop();
      this.currentSound.release();
    }
  }

  getCacheStats(): { size: number; maxSize: number; items: string[] } {
    return {
      size: this.cache.size,
      maxSize: this.cacheSize,
      items: Array.from(this.cache.keys()),
    };
  }
}