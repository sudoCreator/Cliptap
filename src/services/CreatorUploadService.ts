import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system';
import { FirebaseService } from './FirebaseService';
import { AnalyticsService } from './AnalyticsService';
import { EnhancedAudioEngine } from './EnhancedAudioEngine';

interface UploadProgress {
  soundId: string;
  progress: number;
  status: 'uploading' | 'processing' | 'completed' | 'failed';
  error?: string;
}

interface SoundMetadata {
  title: string;
  description?: string;
  tags: string[];
  category: string;
  duration: number;
  isPublic: boolean;
  allowRemix: boolean;
  language?: string;
  region?: string;
}

interface CreatorStats {
  totalUploads: number;
  totalPlays: number;
  totalShares: number;
  totalLikes: number;
  followers: number;
  monthlyRevenue: number;
  trendingRank: number;
}

export class CreatorUploadService {
  private firebaseService: FirebaseService;
  private analyticsService: AnalyticsService;
  private audioEngine: EnhancedAudioEngine;
  private uploadProgress: Map<string, UploadProgress> = new Map();

  constructor(
    firebaseService: FirebaseService,
    analyticsService: AnalyticsService,
    audioEngine: EnhancedAudioEngine
  ) {
    this.firebaseService = firebaseService;
    this.analyticsService = analyticsService;
    this.audioEngine = audioEngine;
  }

  async selectAndUploadSound(userId: string): Promise<string> {
    try {
      // Pick audio file
      const result = await DocumentPicker.getDocumentAsync({
        type: 'audio/*',
        copyToCacheDirectory: true
      });

      if (result.type === 'cancel') {
        throw new Error('User cancelled file selection');
      }

      const soundId = this.generateSoundId();
      const fileUri = result.uri;
      const fileName = result.name || 'untitled.mp3';

      // Validate file
      await this.validateAudioFile(fileUri);

      // Create upload progress tracker
      const progress: UploadProgress = {
        soundId,
        progress: 0,
        status: 'uploading'
      };
      this.uploadProgress.set(soundId, progress);

      // Upload to Firebase Storage
      const downloadUrl = await this.uploadToStorage(fileUri, soundId, (progressValue) => {
        progress.progress = progressValue;
        this.uploadProgress.set(soundId, progress);
      });

      // Process audio (convert to optimal format)
      progress.status = 'processing';
      this.uploadProgress.set(soundId, progress);

      const audioMetadata = await this.processAudio(fileUri);

      // Create sound document in Firestore
      const soundData = {
        id: soundId,
        creatorId: userId,
        title: this.extractTitleFromFilename(fileName),
        description: '',
        tags: [],
        category: 'uncategorized',
        duration: audioMetadata.duration,
        audioUrl: downloadUrl,
        waveformUrl: '', // Will be generated
        thumbnailUrl: '', // Will be generated
        isPublic: false, // Start as private until published
        allowRemix: true,
        status: 'processing',
        createdAt: new Date(),
        updatedAt: new Date(),
        playCount: 0,
        shareCount: 0,
        likeCount: 0,
        remixCount: 0,
        language: 'en',
        region: 'global'
      };

      await this.firebaseService.createSoundDocument(soundId, soundData);

      // Generate waveform and thumbnail
      const waveformData = await this.generateWaveform(fileUri);
      const thumbnailUrl = await this.generateThumbnail(soundId);

      // Update sound document
      await this.firebaseService.updateSoundDocument(soundId, {
        waveformUrl: waveformData.url,
        thumbnailUrl,
        status: 'ready'
      });

      progress.status = 'completed';
      progress.progress = 100;
      this.uploadProgress.set(soundId, progress);

      // Log upload success
      await this.analyticsService.logEvent('sound_upload_completed', {
        soundId,
        userId,
        duration: audioMetadata.duration,
        fileSize: result.size || 0,
        timestamp: Date.now()
      });

      return soundId;

    } catch (error) {
      const soundId = this.generateSoundId();
      const progress: UploadProgress = {
        soundId,
        progress: 0,
        status: 'failed',
        error: error.message
      };
      this.uploadProgress.set(soundId, progress);

      await this.analyticsService.logEvent('sound_upload_failed', {
        soundId,
        userId,
        error: error.message,
        timestamp: Date.now()
      });

      throw error;
    }
  }

  async publishSound(
    soundId: string,
    userId: string,
    metadata: SoundMetadata
  ): Promise<void> {
    try {
      // Update sound with metadata
      await this.firebaseService.updateSoundDocument(soundId, {
        ...metadata,
        isPublic: true,
        status: 'published',
        publishedAt: new Date(),
        updatedAt: new Date()
      });

      // Update creator stats
      await this.updateCreatorStats(userId, 'upload');

      // Add to trending calculation queue
      await this.firebaseService.addToTrendingQueue(soundId);

      // Log publish event
      await this.analyticsService.logEvent('sound_published', {
        soundId,
        userId,
        category: metadata.category,
        tags: metadata.tags,
        allowRemix: metadata.allowRemix,
        timestamp: Date.now()
      });

    } catch (error) {
      await this.analyticsService.logEvent('sound_publish_failed', {
        soundId,
        userId,
        error: error.message,
        timestamp: Date.now()
      });
      throw error;
    }
  }

  async getCreatorStats(userId: string): Promise<CreatorStats> {
    const stats = await this.firebaseService.getCreatorStats(userId);
    
    // Calculate monthly revenue (simplified)
    const monthlyRevenue = stats.totalPlays * 0.001; // $0.001 per play
    
    return {
      totalUploads: stats.totalUploads || 0,
      totalPlays: stats.totalPlays || 0,
      totalShares: stats.totalShares || 0,
      totalLikes: stats.totalLikes || 0,
      followers: stats.followers || 0,
      monthlyRevenue,
      trendingRank: stats.trendingRank || 0
    };
  }

  async getCreatorDashboard(userId: string): Promise<any> {
    const [stats, sounds, earnings] = await Promise.all([
      this.getCreatorStats(userId),
      this.firebaseService.getCreatorSounds(userId),
      this.getEarningsData(userId)
    ]);

    return {
      stats,
      sounds,
      earnings,
      recentActivity: await this.getRecentActivity(userId),
      performance: await this.getPerformanceData(userId)
    };
  }

  private async validateAudioFile(fileUri: string): Promise<void> {
    const fileInfo = await FileSystem.getInfoAsync(fileUri);
    
    if (!fileInfo.exists) {
      throw new Error('File does not exist');
    }

    if (fileInfo.size && fileInfo.size > 50 * 1024 * 1024) {
      throw new Error('File size exceeds 50MB limit');
    }

    // Check duration (simplified - in real app would use audio processing)
    const duration = await this.getAudioDuration(fileUri);
    if (duration > 300) { // 5 minutes max
      throw new Error('Audio duration exceeds 5 minutes limit');
    }
  }

  private async uploadToStorage(
    fileUri: string,
    soundId: string,
    onProgress: (progress: number) => void
  ): Promise<string> {
    // Simulate upload progress
    for (let i = 0; i <= 100; i += 10) {
      onProgress(i);
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    // In real implementation, this would upload to Firebase Storage
    // and return the download URL
    return `https://storage.cliptap.app/sounds/${soundId}.mp3`;
  }

  private async processAudio(fileUri: string): Promise<{ duration: number }> {
    // Simulate audio processing
    // In real implementation, this would:
    // 1. Convert to optimal format (MP3 128kbps)
    // 2. Normalize audio levels
    // 3. Extract duration and metadata
    
    const duration = await this.getAudioDuration(fileUri);
    
    return { duration };
  }

  private async getAudioDuration(fileUri: string): Promise<number> {
    // Simulate duration extraction
    // In real implementation, would use audio processing library
    return Math.random() * 120 + 10; // 10-130 seconds
  }

  private async generateWaveform(fileUri: string): Promise<{ url: string; data: number[] }> {
    // Simulate waveform generation
    // In real implementation, would analyze audio and generate waveform data
    const waveformData = Array.from({ length: 100 }, () => Math.random());
    
    return {
      url: `https://storage.cliptap.app/waveforms/${this.generateSoundId()}.json`,
      data: waveformData
    };
  }

  private async generateThumbnail(soundId: string): Promise<string> {
    // Generate a visual thumbnail for the sound
    // In real implementation, would create a branded image with sound info
    return `https://storage.cliptap.app/thumbnails/${soundId}.png`;
  }

  private extractTitleFromFilename(filename: string): string {
    return filename
      .replace(/\.[^/.]+$/, '') // Remove extension
      .replace(/[-_]/g, ' ') // Replace dashes and underscores with spaces
      .replace(/\b\w/g, l => l.toUpperCase()); // Capitalize words
  }

  private generateSoundId(): string {
    return `sound_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  private async updateCreatorStats(userId: string, action: 'upload' | 'play' | 'share' | 'like'): Promise<void> {
    const updateData: any = {
      updatedAt: new Date()
    };

    switch (action) {
      case 'upload':
        updateData.totalUploads = this.firebaseService.incrementValue(1);
        break;
      case 'play':
        updateData.totalPlays = this.firebaseService.incrementValue(1);
        break;
      case 'share':
        updateData.totalShares = this.firebaseService.incrementValue(1);
        break;
      case 'like':
        updateData.totalLikes = this.firebaseService.incrementValue(1);
        break;
    }

    await this.firebaseService.updateCreatorStats(userId, updateData);
  }

  private async getEarningsData(userId: string): Promise<any> {
    // Simulate earnings calculation
    const stats = await this.getCreatorStats(userId);
    
    return {
      totalEarnings: stats.totalPlays * 0.001,
      monthlyEarnings: stats.monthlyRevenue,
      lastMonthEarnings: stats.monthlyRevenue * 0.8,
      projectedEarnings: stats.monthlyRevenue * 1.2
    };
  }

  private async getRecentActivity(userId: string): Promise<any[]> {
    // Get recent activity (plays, shares, likes, follows)
    return [
      {
        type: 'play',
        soundTitle: 'Funny Laugh',
        count: 150,
        timestamp: new Date(Date.now() - 3600000)
      },
      {
        type: 'share',
        soundTitle: 'Epic Fail',
        count: 25,
        timestamp: new Date(Date.now() - 7200000)
      },
      {
        type: 'follow',
        username: 'SoundLover23',
        timestamp: new Date(Date.now() - 10800000)
      }
    ];
  }

  private async getPerformanceData(userId: string): Promise<any> {
    // Get performance metrics for creator's sounds
    return {
      topPerformingSounds: [
        { title: 'Funny Laugh', plays: 5000, trend: '+15%' },
        { title: 'Epic Fail', plays: 3200, trend: '+8%' },
        { title: 'Dramatic Chipmunk', plays: 1800, trend: '-3%' }
      ],
      audienceDemographics: {
        ageGroups: { '18-24': 35, '25-34': 28, '35-44': 20, '45+': 17 },
        regions: { 'US': 45, 'UK': 15, 'CA': 12, 'AU': 8, 'Other': 20 }
      },
      engagementMetrics: {
        averagePlayTime: 0.85,
        shareRate: 0.12,
        likeRate: 0.23
      }
    };
  }

  getUploadProgress(soundId: string): UploadProgress | undefined {
    return this.uploadProgress.get(soundId);
  }

  async deleteSound(soundId: string, userId: string): Promise<void> {
    try {
      // Delete from storage
      await this.firebaseService.deleteSoundFromStorage(soundId);
      
      // Delete from Firestore
      await this.firebaseService.deleteSoundDocument(soundId);
      
      // Update creator stats
      await this.updateCreatorStats(userId, 'upload'); // Decrease count
      
      await this.analyticsService.logEvent('sound_deleted', {
        soundId,
        userId,
        timestamp: Date.now()
      });
    } catch (error) {
      await this.analyticsService.logEvent('sound_delete_failed', {
        soundId,
        userId,
        error: error.message,
        timestamp: Date.now()
      });
      throw error;
    }
  }
}