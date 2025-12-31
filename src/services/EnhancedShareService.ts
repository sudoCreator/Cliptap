import Share from 'react-native-share';
import { Sound, ShareResult, VideoGenerationOptions } from '../types';
import { FirebaseService } from './FirebaseService';
import { Analytics } from './Analytics';
import { QRCodeService } from './QRCodeService';
import { FFmpegKit } from 'ffmpeg-kit-react-native';
import { RNFS } from 'react-native-fs';
import { Platform } from 'react-native';

export class EnhancedShareService {
  private firebaseService: FirebaseService;
  private analytics: Analytics;
  private qrCodeService: QRCodeService;

  constructor() {
    this.firebaseService = new FirebaseService();
    this.analytics = new Analytics();
    this.qrCodeService = QRCodeService.getInstance();
  }

  async shareSound(sound: Sound): Promise<ShareResult> {
    try {
      // Track share attempt
      await this.analytics.trackShareAttempt(sound.id, 'video');
      
      // Generate QR code for app download
      const qrCodeResult = await this.qrCodeService.generateAppDownloadQRCode();
      if (!qrCodeResult.success || !qrCodeResult.path) {
        console.warn('Failed to generate QR code, continuing without it');
      }

      // Generate enhanced video with QR code
      const videoPath = await this.generateEnhancedShareVideo({
        sound,
        includeWaveform: true,
        includeQRCode: qrCodeResult.success,
        qrCodePath: qrCodeResult.path,
        watermarkText: 'Tap for more sounds: cliptap.app',
        aspectRatio: '9:16',
        includeSoundInfo: true,
        includeTrendingBadge: sound.trendScore > 0.5,
        socialMediaOptimized: true
      });

      // Share options optimized for viral spread
      const shareOptions = {
        title: `${sound.title} - ClipTap`,
        message: this.generateShareMessage(sound),
        url: `file://${videoPath}`,
        type: 'video/mp4',
        subject: `Check out this sound on ClipTap: ${sound.title}`,
        failOnCancel: false
      };

      // Present share sheet
      const shareResult = await Share.open(shareOptions);

      // Track successful share
      if (shareResult.success) {
        await this.firebaseService.incrementShareCount(sound.id, 'video');
        await this.analytics.trackShareSuccess(sound.id, 'video', shareResult.message);
        
        // Track viral metrics
        await this.trackViralMetrics(sound.id, shareResult.message);
      }

      return {
        success: shareResult.success,
        shareType: 'video'
      };
      
    } catch (error: any) {
      // User cancelled share
      if (error.message?.includes('User did not share')) {
        return {
          success: false,
          error: 'User cancelled'
        };
      }

      console.error('EnhancedShareService: Share sound failed:', error);
      
      // Fallback to audio-only share
      return this.shareAudioOnly(sound);
    }
  }

  private generateShareMessage(sound: Sound): string {
    const messages = [
      `🔥 Just found this on ClipTap: "${sound.title}"`,
      `💯 This sound is everything! "${sound.title}"`,
      `😂 Can't stop tapping this: "${sound.title}"`,
      `📱 Found on ClipTap: "${sound.title}"`,
      `✨ Obsessed with this sound: "${sound.title}"`
    ];
    
    // Randomly select message for A/B testing
    return messages[Math.floor(Math.random() * messages.length)];
  }

  private async trackViralMetrics(soundId: string, targetApp?: string): Promise<void> {
    try {
      // Track which apps are driving the most shares
      await this.analytics.trackEvent('viral_share', {
        soundId,
        targetApp: targetApp || 'unknown',
        timestamp: new Date().toISOString()
      });
      
      // Track potential viral coefficient contributors
      if (targetApp?.toLowerCase().includes('tiktok') || targetApp?.toLowerCase().includes('instagram')) {
        await this.analytics.trackEvent('high_viral_potential_share', {
          soundId,
          platform: targetApp,
          multiplier: 1.5 // These platforms have higher viral potential
        });
      }
      
    } catch (error) {
      console.error('EnhancedShareService: Track viral metrics failed:', error);
    }
  }

  private async shareAudioOnly(sound: Sound): Promise<ShareResult> {
    try {
      const shareOptions = {
        title: sound.title,
        message: this.generateShareMessage(sound),
        url: sound.audioUrl,
        type: 'audio/mpeg',
      };

      const shareResult = await Share.open(shareOptions);

      if (shareResult.success) {
        await this.firebaseService.incrementShareCount(sound.id, 'audio');
        await this.analytics.trackShareSuccess(sound.id, 'audio', shareResult.message);
      }

      return {
        success: shareResult.success,
        shareType: 'audio'
      };
      
    } catch (error: any) {
      if (error.message?.includes('User did not share')) {
        return {
          success: false,
          error: 'User cancelled'
        };
      }

      console.error('EnhancedShareService: Audio-only share failed:', error);
      return {
        success: false,
        error: error.message || 'Share failed'
      };
    }
  }

  async generateEnhancedShareVideo(options: any): Promise<string> {
    const { 
      sound, 
      includeQRCode, 
      qrCodePath,
      includeSoundInfo,
      includeTrendingBadge,
      socialMediaOptimized
    } = options;
    
    try {
      // Create temporary directory
      const tempDir = `${RNFS.DocumentDirectoryPath}/temp_share_enhanced`;
      await RNFS.mkdir(tempDir);

      // Download audio file
      const audioPath = `${tempDir}/audio.mp3`;
      await RNFS.downloadFile({
        fromUrl: sound.audioUrl,
        toFile: audioPath,
      }).promise;

      // Generate enhanced background
      const backgroundPath = await this.createEnhancedVideoBackground({
        tempDir,
        sound,
        includeQRCode,
        qrCodePath,
        includeSoundInfo,
        includeTrendingBadge,
        socialMediaOptimized
      });

      // Generate waveform visualization
      const waveformPath = await this.generateWaveformVisualization(tempDir, audioPath);

      // Create final video
      const outputPath = `${RNFS.DocumentDirectoryPath}/share_enhanced_${sound.id}.mp4`;
      const ffmpegCommand = await this.buildEnhancedVideoCommand({
        backgroundPath,
        audioPath,
        waveformPath,
        qrCodePath: includeQRCode ? qrCodePath : null,
        outputPath,
        sound
      });

      // Execute FFmpeg command
      const session = await FFmpegKit.execute(ffmpegCommand);
      const returnCode = await session.getReturnCode();

      if (returnCode.isValueSuccess()) {
        // Cleanup temporary files
        await this.cleanupTempFiles(tempDir);
        
        return outputPath;
      } else {
        throw new Error(`FFmpeg failed: ${returnCode}`);
      }
      
    } catch (error) {
      console.error('EnhancedShareService: Generate enhanced share video failed:', error);
      throw error;
    }
  }

  private async createEnhancedVideoBackground(options: any): Promise<string> {
    const { 
      tempDir, 
      sound, 
      includeQRCode, 
      qrCodePath,
      includeSoundInfo,
      includeTrendingBadge,
      socialMediaOptimized
    } = options;

    const backgroundPath = `${tempDir}/enhanced_background.png`;
    
    // Create gradient background with text and elements
    let ffmpegCommand = [
      '-f lavfi',
      '-i color=c=black:s=1080x1920',
      '-vf'
    ];

    let filterComplex = '[in]';
    
    // Add gradient background
    filterComplex += 'drawbox=x=0:y=0:w=1080:h=1920:color=gradient@0x000000@0x1a1a1a:fill=1,';
    
    // Add sound title
    if (includeSoundInfo) {
      filterComplex += `drawtext=text='${this.escapeText(sound.title)}':` +
        'fontfile=/system/fonts/Roboto-Bold.ttf:fontsize=64:fontcolor=white:' +
        'x=(w-text_w)/2:y=200:line_spacing=10,';
      
      // Add category tag
      filterComplex += `drawtext=text='${this.escapeText(sound.category.toUpperCase())}':` +
        'fontfile=/system/fonts/Roboto-Regular.ttf:fontsize=32:fontcolor=#FF6B35:' +
        'x=(w-text_w)/2:y=300,';
    }
    
    // Add trending badge
    if (includeTrendingBadge && socialMediaOptimized) {
      filterComplex += 'drawbox=x=50:y=100:w=200:h=60:color=#FF6B35:fill=1:round=30,' +
        "drawtext=text='TRENDING':fontfile=/system/fonts/Roboto-Bold.ttf:fontsize=28:fontcolor=white:" +
        'x=150-text_w/2:y=130,';
    }
    
    // Add QR code if available
    if (includeQRCode && qrCodePath) {
      filterComplex += `movie=${qrCodePath}[qr];[in][qr]overlay=x=W-w-50:y=H-h-150[out]`;
    } else {
      filterComplex += '[out]';
    }
    
    ffmpegCommand.push(`"${filterComplex}"`);
    ffmpegCommand.push('-frames:v 1');
    ffmpegCommand.push(backgroundPath);

    const session = await FFmpegKit.execute(ffmpegCommand.join(' '));
    const returnCode = await session.getReturnCode();

    if (returnCode.isValueSuccess()) {
      return backgroundPath;
    } else {
      throw new Error(`Background generation failed: ${returnCode}`);
    }
  }

  private async generateWaveformVisualization(tempDir: string, audioPath: string): Promise<string> {
    const waveformPath = `${tempDir}/waveform.png`;
    
    // Generate a simple waveform visualization using FFmpeg
    const ffmpegCommand = [
      '-i', audioPath,
      '-filter_complex', 'showwavespic=s=1080x200:colors=white',
      '-frames:v', '1',
      waveformPath
    ].join(' ');

    const session = await FFmpegKit.execute(ffmpegCommand);
    const returnCode = await session.getReturnCode();

    if (returnCode.isValueSuccess()) {
      return waveformPath;
    } else {
      // Return a placeholder if waveform generation fails
      return this.createPlaceholderWaveform(tempDir);
    }
  }

  private async createPlaceholderWaveform(tempDir: string): Promise<string> {
    const placeholderPath = `${tempDir}/placeholder_waveform.png`;
    
    // Create a simple placeholder waveform image
    const ffmpegCommand = [
      '-f lavfi',
      '-i color=c=black:s=1080x200',
      '-vf drawbox=x=0:y=80:w=1080:h=40:color=white:fill=1',
      '-frames:v 1',
      placeholderPath
    ].join(' ');

    const session = await FFmpegKit.execute(ffmpegCommand);
    await session.getReturnCode();
    
    return placeholderPath;
  }

  private async buildEnhancedVideoCommand(options: any): Promise<string> {
    const { 
      backgroundPath, 
      audioPath, 
      waveformPath, 
      qrCodePath, 
      outputPath,
      sound
    } = options;

    // Get audio duration
    const audioInfo = await FFmpegKit.getMediaInformation(audioPath);
    const duration = Math.min((audioInfo.getDuration() || 15000) / 1000, 15);

    let command = [
      '-loop 1',
      `-i ${backgroundPath}`,
      `-i ${audioPath}`,
      '-i', waveformPath,
      '-filter_complex',
    ];

    let filterComplex = '[1:a]showwavespic=s=1080x200:colors=white[wave];';
    filterComplex += '[0:v][wave]overlay=x=0:y=1600[bg];';
    
    if (qrCodePath) {
      filterComplex += `[bg][2:v]overlay=x=W-w-50:y=H-h-150[outv]`;
    } else {
      filterComplex += '[bg][2:v]overlay[outv]';
    }

    command.push(`"${filterComplex}"`);
    command.push('-map [outv]');
    command.push('-map 1:a');
    command.push('-c:v libx264');
    command.push('-c:a aac');
    command.push('-b:a 192k');
    command.push('-shortest');
    command.push('-t', duration.toString());
    command.push('-pix_fmt yuv420p');
    command.push('-vf scale=1080:1920');
    command.push(outputPath);

    return command.join(' ');
  }

  private escapeText(text: string): string {
    return text.replace(/'/g, "\\'").replace(/:/g, '\\:');
  }

  private async cleanupTempFiles(tempDir: string): Promise<void> {
    try {
      await RNFS.unlink(tempDir);
    } catch (error) {
      console.warn('EnhancedShareService: Cleanup temp files failed:', error);
    }
  }

  async saveSound(sound: Sound): Promise<void> {
    try {
      const savedDir = `${RNFS.DocumentDirectoryPath}/saved_sounds`;
      await RNFS.mkdir(savedDir);

      // Download sound file
      const localPath = `${savedDir}/${sound.id}.mp3`;
      await RNFS.downloadFile({
        fromUrl: sound.audioUrl,
        toFile: localPath,
      }).promise;

      // Save metadata
      const metadataPath = `${savedDir}/${sound.id}.json`;
      const metadata = {
        id: sound.id,
        title: sound.title,
        category: sound.category,
        savedAt: new Date().toISOString(),
        trendScore: sound.trendScore,
        useCount: sound.useCount
      };

      await RNFS.writeFile(metadataPath, JSON.stringify(metadata), 'utf8');
      
      // Track save action
      await this.firebaseService.incrementSaveCount(sound.id);
      
    } catch (error) {
      console.error('EnhancedShareService: Save sound failed:', error);
      throw error;
    }
  }

  async getSavedSounds(): Promise<Sound[]> {
    try {
      const savedDir = `${RNFS.DocumentDirectoryPath}/saved_sounds`;
      const exists = await RNFS.exists(savedDir);
      
      if (!exists) {
        return [];
      }

      const files = await RNFS.readDir(savedDir);
      const soundFiles = files.filter(file => file.name.endsWith('.json'));
      
      const sounds: Sound[] = [];
      
      for (const file of soundFiles) {
        try {
          const metadata = JSON.parse(await RNFS.readFile(file.path, 'utf8'));
          sounds.push({
            id: metadata.id,
            title: metadata.title,
            category: metadata.category,
            audioUrl: `file://${savedDir}/${metadata.id}.mp3`,
            useCount: metadata.useCount || 0,
            trendScore: metadata.trendScore || 0,
            createdAt: new Date(metadata.savedAt),
            duration: 0, // Would need to get actual duration
            isSponsored: false
          });
        } catch (error) {
          console.error(`EnhancedShareService: Failed to load saved sound metadata from ${file.name}:`, error);
        }
      }

      return sounds;
    } catch (error) {
      console.error('EnhancedShareService: Get saved sounds failed:', error);
      return [];
    }
  }

  async createShareableLink(sound: Sound): Promise<string> {
    try {
      // Create a deep link that opens the app with this sound
      const deepLink = `cliptap://sound/${sound.id}`;
      
      // In a real app, you might use Firebase Dynamic Links or similar service
      // to create a universal link that works across platforms
      
      return deepLink;
    } catch (error) {
      console.error('EnhancedShareService: Create shareable link failed:', error);
      throw error;
    }
  }

  async trackSharePerformance(soundId: string, shareType: 'video' | 'audio' | 'link'): Promise<void> {
    try {
      await this.analytics.trackEvent('share_performance', {
        soundId,
        shareType,
        timestamp: new Date().toISOString(),
        platform: Platform.OS
      });
    } catch (error) {
      console.error('EnhancedShareService: Track share performance failed:', error);
    }
  }
}