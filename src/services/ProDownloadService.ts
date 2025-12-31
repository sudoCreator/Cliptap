import { RNFS } from 'react-native-fs';
import { Platform } from 'react-native';
import { Sound } from '../types';
import { ProSubscriptionService } from './ProSubscriptionService';
import { FirebaseService } from './FirebaseService';
import { Analytics } from './Analytics';
import { DeviceInfo } from '../utils/DeviceInfo';

export interface DownloadProgress {
  soundId: string;
  progress: number; // 0-100
  totalBytes: number;
  downloadedBytes: number;
  status: 'pending' | 'downloading' | 'completed' | 'failed';
  error?: string;
}

export interface DownloadedSound extends Sound {
  localPath: string;
  downloadDate: Date;
  fileSize: number;
  isDownloaded: boolean;
}

export class ProDownloadService {
  private static instance: ProDownloadService;
  private proSubscriptionService: ProSubscriptionService;
  private firebaseService: FirebaseService;
  private analytics: Analytics;
  private downloadQueue: Map<string, DownloadProgress> = new Map();
  private downloadedSounds: Map<string, DownloadedSound> = new Map();
  private maxConcurrentDownloads = 3;
  private currentDownloads = 0;

  private constructor() {
    this.proSubscriptionService = ProSubscriptionService.getInstance();
    this.firebaseService = new FirebaseService();
    this.analytics = new Analytics();
  }

  static getInstance(): ProDownloadService {
    if (!ProDownloadService.instance) {
      ProDownloadService.instance = new ProDownloadService();
    }
    return ProDownloadService.instance;
  }

  async initialize(): Promise<void> {
    try {
      console.log('ProDownloadService: Initializing...');
      
      // Create downloads directory
      await this.createDownloadsDirectory();
      
      // Load existing downloads
      await this.loadDownloadedSounds();
      
      console.log('ProDownloadService: Initialization complete');
      
    } catch (error) {
      console.error('ProDownloadService: Initialization failed:', error);
      throw error;
    }
  }

  private async createDownloadsDirectory(): Promise<void> {
    try {
      const downloadsDir = this.getDownloadsDirectory();
      const exists = await RNFS.exists(downloadsDir);
      
      if (!exists) {
        await RNFS.mkdir(downloadsDir);
        console.log('ProDownloadService: Created downloads directory');
      }
      
    } catch (error) {
      console.error('ProDownloadService: Create downloads directory failed:', error);
      throw error;
    }
  }

  private getDownloadsDirectory(): string {
    return `${RNFS.DocumentDirectoryPath}/pro_downloads`;
  }

  private async loadDownloadedSounds(): Promise<void> {
    try {
      const downloadsDir = this.getDownloadsDirectory();
      const files = await RNFS.readDir(downloadsDir);
      
      // Filter for audio files
      const audioFiles = files.filter(file => 
        file.name.endsWith('.mp3') || file.name.endsWith('.m4a')
      );
      
      // Load metadata for each downloaded sound
      for (const file of audioFiles) {
        await this.loadDownloadedSoundMetadata(file);
      }
      
      console.log(`ProDownloadService: Loaded ${this.downloadedSounds.size} downloaded sounds`);
      
    } catch (error) {
      console.error('ProDownloadService: Load downloaded sounds failed:', error);
    }
  }

  private async loadDownloadedSoundMetadata(file: any): Promise<void> {
    try {
      const soundId = file.name.replace(/\.(mp3|m4a)$/, '');
      const metadataPath = `${file.path.replace(file.name, '')}${soundId}.json`;
      
      let metadata: any = {};
      
      // Try to load metadata
      if (await RNFS.exists(metadataPath)) {
        const metadataContent = await RNFS.readFile(metadataPath, 'utf8');
        metadata = JSON.parse(metadataContent);
      }
      
      // Get file stats
      const stats = await RNFS.stat(file.path);
      
      // Create downloaded sound object
      const downloadedSound: DownloadedSound = {
        id: soundId,
        title: metadata.title || soundId,
        category: metadata.category || 'unknown',
        audioUrl: `file://${file.path}`,
        useCount: metadata.useCount || 0,
        trendScore: metadata.trendScore || 0,
        createdAt: new Date(metadata.createdAt || Date.now()),
        duration: metadata.duration || 0,
        isSponsored: false,
        
        // Download-specific properties
        localPath: file.path,
        downloadDate: new Date(metadata.downloadDate || stats.modificationTime),
        fileSize: stats.size,
        isDownloaded: true
      };
      
      this.downloadedSounds.set(soundId, downloadedSound);
      
    } catch (error) {
      console.error(`ProDownloadService: Load metadata for ${file.name} failed:`, error);
    }
  }

  /**
   * Download sound for Pro user
   */
  async downloadSound(sound: Sound): Promise<{ success: boolean; error?: string }> {
    try {
      // Check if user has Pro subscription
      if (!this.proSubscriptionService.canDownload()) {
        return { 
          success: false, 
          error: 'Pro subscription required for downloads' 
        };
      }
      
      // Check if already downloaded
      if (this.isDownloaded(sound.id)) {
        return { 
          success: false, 
          error: 'Sound already downloaded' 
        };
      }
      
      // Check concurrent download limit
      if (this.currentDownloads >= this.maxConcurrentDownloads) {
        return { 
          success: false, 
          error: 'Too many concurrent downloads' 
        };
      }
      
      // Add to download queue
      this.addToDownloadQueue(sound);
      
      // Start download
      this.processDownload(sound);
      
      // Track download start
      await this.analytics.trackEvent('pro_download_started', {
        soundId: sound.id,
        title: sound.title,
        deviceId: DeviceInfo.getUniqueId()
      });
      
      return { success: true };
      
    } catch (error: any) {
      console.error('ProDownloadService: Download sound failed:', error);
      
      // Track download failure
      await this.analytics.trackEvent('pro_download_failed', {
        soundId: sound.id,
        error: error.message,
        deviceId: DeviceInfo.getUniqueId()
      });
      
      return { success: false, error: error.message };
    }
  }

  private addToDownloadQueue(sound: Sound): void {
    const progress: DownloadProgress = {
      soundId: sound.id,
      progress: 0,
      totalBytes: 0,
      downloadedBytes: 0,
      status: 'pending'
    };
    
    this.downloadQueue.set(sound.id, progress);
  }

  private async processDownload(sound: Sound): Promise<void> {
    try {
      this.currentDownloads++;
      
      const progress = this.downloadQueue.get(sound.id)!;
      progress.status = 'downloading';
      
      // Download the audio file
      const downloadPath = `${this.getDownloadsDirectory()}/${sound.id}.mp3`;
      
      const downloadResult = await RNFS.downloadFile({
        fromUrl: sound.audioUrl,
        toFile: downloadPath,
        progressDivider: 10, // Update every 10%
        progress: (res) => {
          progress.downloadedBytes = res.bytesWritten;
          progress.totalBytes = res.contentLength || 0;
          progress.progress = Math.round((res.bytesWritten / (res.contentLength || 1)) * 100);
          
          // Emit progress event (would use EventEmitter in real app)
          this.emitProgressUpdate(progress);
        }
      }).promise;
      
      if (downloadResult.statusCode === 200) {
        // Download successful
        await this.completeDownload(sound, downloadPath);
      } else {
        // Download failed
        await this.failDownload(sound.id, `HTTP ${downloadResult.statusCode}`);
      }
      
    } catch (error: any) {
      await this.failDownload(sound.id, error.message);
    } finally {
      this.currentDownloads--;
    }
  }

  private async completeDownload(sound: Sound, filePath: string): Promise<void> {
    try {
      // Get file stats
      const stats = await RNFS.stat(filePath);
      
      // Create downloaded sound object
      const downloadedSound: DownloadedSound = {
        ...sound,
        localPath: filePath,
        downloadDate: new Date(),
        fileSize: stats.size,
        isDownloaded: true
      };
      
      // Save metadata
      await this.saveDownloadMetadata(downloadedSound);
      
      // Add to downloaded sounds
      this.downloadedSounds.set(sound.id, downloadedSound);
      
      // Update download queue
      const progress = this.downloadQueue.get(sound.id)!;
      progress.status = 'completed';
      progress.progress = 100;
      
      // Track successful download
      await this.analytics.trackEvent('pro_download_completed', {
        soundId: sound.id,
        fileSize: stats.size,
        deviceId: DeviceInfo.getUniqueId()
      });
      
      // Update Firebase
      await this.firebaseService.incrementProDownloads(sound.id);
      
      // Emit completion event
      this.emitDownloadComplete(downloadedSound);
      
    } catch (error) {
      console.error('ProDownloadService: Complete download failed:', error);
    }
  }

  private async saveDownloadMetadata(sound: DownloadedSound): Promise<void> {
    try {
      const metadataPath = `${this.getDownloadsDirectory()}/${sound.id}.json`;
      const metadata = {
        id: sound.id,
        title: sound.title,
        category: sound.category,
        useCount: sound.useCount,
        trendScore: sound.trendScore,
        createdAt: sound.createdAt.toISOString(),
        duration: sound.duration,
        downloadDate: sound.downloadDate.toISOString(),
        fileSize: sound.fileSize
      };
      
      await RNFS.writeFile(metadataPath, JSON.stringify(metadata), 'utf8');
      
    } catch (error) {
      console.error('ProDownloadService: Save metadata failed:', error);
    }
  }

  private async failDownload(soundId: string, error: string): Promise<void> {
    try {
      const progress = this.downloadQueue.get(soundId);
      if (progress) {
        progress.status = 'failed';
        progress.error = error;
      }
      
      // Track failure
      await this.analytics.trackEvent('pro_download_failed', {
        soundId,
        error,
        deviceId: DeviceInfo.getUniqueId()
      });
      
      // Clean up partial download
      const filePath = `${this.getDownloadsDirectory()}/${soundId}.mp3`;
      if (await RNFS.exists(filePath)) {
        await RNFS.unlink(filePath);
      }
      
      this.emitDownloadFailed(soundId, error);
      
    } catch (cleanupError) {
      console.error('ProDownloadService: Fail download cleanup failed:', cleanupError);
    }
  }

  /**
   * Get downloaded sound by ID
   */
  getDownloadedSound(soundId: string): DownloadedSound | null {
    return this.downloadedSounds.get(soundId) || null;
  }

  /**
   * Get all downloaded sounds
   */
  getAllDownloadedSounds(): DownloadedSound[] {
    return Array.from(this.downloadedSounds.values());
  }

  /**
   * Check if sound is downloaded
   */
  isDownloaded(soundId: string): boolean {
    return this.downloadedSounds.has(soundId);
  }

  /**
   * Delete downloaded sound
   */
  async deleteDownloadedSound(soundId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const downloadedSound = this.downloadedSounds.get(soundId);
      
      if (!downloadedSound) {
        return { success: false, error: 'Sound not downloaded' };
      }
      
      // Delete audio file
      if (await RNFS.exists(downloadedSound.localPath)) {
        await RNFS.unlink(downloadedSound.localPath);
      }
      
      // Delete metadata
      const metadataPath = `${this.getDownloadsDirectory()}/${soundId}.json`;
      if (await RNFS.exists(metadataPath)) {
        await RNFS.unlink(metadataPath);
      }
      
      // Remove from memory
      this.downloadedSounds.delete(soundId);
      
      // Track deletion
      await this.analytics.trackEvent('pro_download_deleted', {
        soundId,
        deviceId: DeviceInfo.getUniqueId()
      });
      
      return { success: true };
      
    } catch (error: any) {
      console.error('ProDownloadService: Delete downloaded sound failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get download progress for sound
   */
  getDownloadProgress(soundId: string): DownloadProgress | null {
    return this.downloadQueue.get(soundId) || null;
  }

  /**
   * Get all download progress
   */
  getAllDownloadProgress(): DownloadProgress[] {
    return Array.from(this.downloadQueue.values());
  }

  /**
   * Clear all downloads
   */
  async clearAllDownloads(): Promise<{ success: boolean; error?: string }> {
    try {
      const downloadsDir = this.getDownloadsDirectory();
      
      // Delete all files in downloads directory
      const files = await RNFS.readDir(downloadsDir);
      
      for (const file of files) {
        await RNFS.unlink(file.path);
      }
      
      // Clear memory
      this.downloadedSounds.clear();
      this.downloadQueue.clear();
      
      // Track cleanup
      await this.analytics.trackEvent('pro_downloads_cleared', {
        deviceId: DeviceInfo.getUniqueId()
      });
      
      return { success: true };
      
    } catch (error: any) {
      console.error('ProDownloadService: Clear all downloads failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get download statistics
   */
  getDownloadStats(): {
    totalDownloaded: number;
    totalSize: number;
    averageFileSize: number;
  } {
    const sounds = this.getAllDownloadedSounds();
    const totalSize = sounds.reduce((sum, sound) => sum + sound.fileSize, 0);
    
    return {
      totalDownloaded: sounds.length,
      totalSize,
      averageFileSize: sounds.length > 0 ? totalSize / sounds.length : 0
    };
  }

  /**
   * Search downloaded sounds
   */
  searchDownloadedSounds(query: string): DownloadedSound[] {
    const sounds = this.getAllDownloadedSounds();
    const lowercaseQuery = query.toLowerCase();
    
    return sounds.filter(sound => 
      sound.title.toLowerCase().includes(lowercaseQuery) ||
      sound.category.toLowerCase().includes(lowercaseQuery)
    );
  }

  /**
   * Sort downloaded sounds
   */
  sortDownloadedSounds(
    sounds: DownloadedSound[], 
    sortBy: 'title' | 'date' | 'size' | 'trendScore'
  ): DownloadedSound[] {
    return [...sounds].sort((a, b) => {
      switch (sortBy) {
        case 'title':
          return a.title.localeCompare(b.title);
        case 'date':
          return b.downloadDate.getTime() - a.downloadDate.getTime();
        case 'size':
          return b.fileSize - a.fileSize;
        case 'trendScore':
          return (b.trendScore || 0) - (a.trendScore || 0);
        default:
          return 0;
      }
    });
  }

  // Event emitters (would use EventEmitter in real app)
  private emitProgressUpdate(progress: DownloadProgress): void {
    // Emit progress update event
    console.log(`Download progress: ${progress.soundId} - ${progress.progress}%`);
  }

  private emitDownloadComplete(sound: DownloadedSound): void {
    // Emit download complete event
    console.log(`Download completed: ${sound.title}`);
  }

  private emitDownloadFailed(soundId: string, error: string): void {
    // Emit download failed event
    console.log(`Download failed: ${soundId} - ${error}`);
  }

  /**
   * Cleanup function
   */
  cleanup(): void {
    this.downloadQueue.clear();
    this.downloadedSounds.clear();
    this.currentDownloads = 0;
  }
}

// Pro download analytics helper
export class ProDownloadAnalytics {
  static async trackDownloadSuccess(
    soundId: string,
    fileSize: number,
    downloadTime: number
  ): Promise<void> {
    console.log(`Pro download success: ${soundId}, ${fileSize} bytes, ${downloadTime}ms`);
    
    // Track download metrics for optimization
    // In a real app, this would send to analytics service
  }
  
  static async trackDownloadFailure(
    soundId: string,
    error: string,
    retryCount: number
  ): Promise<void> {
    console.log(`Pro download failure: ${soundId}, ${error}, retries: ${retryCount}`);
    
    // Track failure patterns for improvement
  }
  
  static calculateDownloadSpeed(
    fileSize: number,
    downloadTime: number
  ): number {
    // Speed in bytes per second
    return fileSize / (downloadTime / 1000);
  }
  
  static estimateDownloadTime(
    fileSize: number,
    averageSpeed: number
  ): number {
    // Estimated time in milliseconds
    return (fileSize / averageSpeed) * 1000;
  }
}