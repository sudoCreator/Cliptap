import Share from 'react-native-share';
import { Sound, ShareResult, VideoGenerationOptions } from '../types';
import { FirebaseService } from './FirebaseService';
import { Analytics } from './Analytics';

export class ShareService {
  private firebaseService: FirebaseService;
  private analytics: Analytics;

  constructor() {
    this.firebaseService = new FirebaseService();
    this.analytics = new Analytics();
  }

  async shareSound(sound: Sound): Promise<ShareResult> {
    try {
      // Generate video with waveform and QR code
      const videoPath = await this.generateShareVideo({
        sound,
        includeWaveform: true,
        includeQRCode: true,
        watermarkText: 'Tap for this sound: cliptap.app',
        aspectRatio: '9:16',
      });

      // Share options
      const shareOptions = {
        title: `Check out this sound: ${sound.title}`,
        message: `Just found this on ClipTap! ${sound.title}`,
        url: `file://${videoPath}`,
        type: 'video/mp4',
        subject: `ClipTap: ${sound.title}`,
      };

      // Present share sheet
      const shareResult = await Share.open(shareOptions);

      // Track successful share
      if (shareResult.success) {
        await this.firebaseService.incrementShareCount(sound.id, 'video');
        await this.analytics.trackEvent('share_success', {
          soundId: sound.id,
          shareType: 'video',
          app: shareResult.message,
        });
      }

      return {
        success: shareResult.success,
        shareType: 'video',
      };
    } catch (error: any) {
      // User cancelled share
      if (error.message?.includes('User did not share')) {
        return {
          success: false,
          error: 'User cancelled',
        };
      }

      console.error('Share sound failed:', error);
      
      // Fallback to audio-only share
      return this.shareAudioOnly(sound);
    }
  }

  private async shareAudioOnly(sound: Sound): Promise<ShareResult> {
    try {
      const shareOptions = {
        title: sound.title,
        message: `Just found this on ClipTap! ${sound.title}`,
        url: sound.audioUrl,
        type: 'audio/mpeg',
      };

      const shareResult = await Share.open(shareOptions);

      if (shareResult.success) {
        await this.firebaseService.incrementShareCount(sound.id, 'audio');
        await this.analytics.trackEvent('share_success', {
          soundId: sound.id,
          shareType: 'audio',
          app: shareResult.message,
        });
      }

      return {
        success: shareResult.success,
        shareType: 'audio',
      };
    } catch (error: any) {
      if (error.message?.includes('User did not share')) {
        return {
          success: false,
          error: 'User cancelled',
        };
      }

      console.error('Audio-only share failed:', error);
      return {
        success: false,
        error: error.message || 'Share failed',
      };
    }
  }

  async generateShareVideo(options: VideoGenerationOptions): Promise<string> {
    const { FFmpegKit } = await import('ffmpeg-kit-react-native');
    const { RNFS } = await import('react-native-fs');

    try {
      const { sound, includeWaveform, includeQRCode, watermarkText, aspectRatio } = options;
      
      // Create temporary directory
      const tempDir = `${RNFS.DocumentDirectoryPath}/temp_share`;
      await RNFS.mkdir(tempDir);

      // Download audio file
      const audioPath = `${tempDir}/audio.mp3`;
      await RNFS.downloadFile({
        fromUrl: sound.audioUrl,
        toFile: audioPath,
      }).promise;

      // Generate waveform visualization
      let waveformPath: string | null = null;
      if (includeWaveform) {
        waveformPath = await this.generateWaveformVisualization(tempDir, audioPath);
      }

      // Generate QR code
      let qrCodePath: string | null = null;
      if (includeQRCode) {
        qrCodePath = await this.generateQRCode(tempDir);
      }

      // Create background image
      const backgroundPath = await this.createVideoBackground(
        tempDir,
        sound.title,
        watermarkText,
        waveformPath,
        qrCodePath
      );

      // Generate video using FFmpeg
      const outputPath = `${RNFS.DocumentDirectoryPath}/share_${sound.id}.mp4`;
      
      // Get audio duration
      const audioInfo = await FFmpegKit.getMediaInformation(audioPath);
      const duration = audioInfo.getDuration() || 15000; // Default to 15 seconds

      // Build FFmpeg command
      const ffmpegCommand = this.buildVideoCommand(
        backgroundPath,
        audioPath,
        outputPath,
        duration,
        aspectRatio
      );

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
      console.error('Generate share video failed:', error);
      throw error;
    }
  }

  private async generateWaveformVisualization(tempDir: string, audioPath: string): Promise<string> {
    // This would typically use a waveform generation library
    // For now, create a simple animated waveform visualization
    const waveformPath = `${tempDir}/waveform.png`;
    
    // Create a simple waveform image (in a real app, you'd use a proper waveform generator)
    // This is a placeholder implementation
    
    return waveformPath;
  }

  private async generateQRCode(tempDir: string): Promise<string> {
    const { QRCode } = await import('react-native-qrcode-svg');
    const { RNFS } = await import('react-native-fs');

    try {
      const qrCodePath = `${tempDir}/qrcode.png`;
      
      // Generate QR code for app download
      const qrCodeData = 'https://cliptap.app/download';
      
      // This is a simplified implementation
      // In a real app, you'd generate the actual QR code image
      
      return qrCodePath;
    } catch (error) {
      console.error('Generate QR code failed:', error);
      throw error;
    }
  }

  private async createVideoBackground(
    tempDir: string,
    soundTitle: string,
    watermarkText: string,
    waveformPath?: string | null,
    qrCodePath?: string | null
  ): Promise<string> {
    const { FFmpegKit } = await import('ffmpeg-kit-react-native');
    const { RNFS } = await import('react-native-fs');

    try {
      const backgroundPath = `${tempDir}/background.png`;
      
      // Create a gradient background with text overlay
      const ffmpegCommand = [
        '-f lavfi',
        '-i color=c=black:s=1080x1920',
        '-vf',
        `[in]drawtext=text='${soundTitle}':fontfile=/system/fonts/Roboto-Regular.ttf:fontsize=48:fontcolor=white:x=(w-text_w)/2:y=h/3-24,`,
        `drawtext=text='${watermarkText}':fontfile=/system/fonts/Roboto-Regular.ttf:fontsize=32:fontcolor=white:x=(w-text_w)/2:y=h*2/3[out]`,
        '-frames:v 1',
        backgroundPath,
      ].join(' ');

      const session = await FFmpegKit.execute(ffmpegCommand);
      const returnCode = await session.getReturnCode();

      if (returnCode.isValueSuccess()) {
        return backgroundPath;
      } else {
        throw new Error(`Background generation failed: ${returnCode}`);
      }
    } catch (error) {
      console.error('Create video background failed:', error);
      throw error;
    }
  }

  private buildVideoCommand(
    backgroundPath: string,
    audioPath: string,
    outputPath: string,
    duration: number,
    aspectRatio: string
  ): string {
    const targetDuration = Math.min(duration / 1000, 15); // Max 15 seconds
    
    return [
      '-loop 1',
      `-i ${backgroundPath}`,
      `-i ${audioPath}`,
      '-c:v libx264',
      '-c:a aac',
      '-b:a 192k',
      '-shortest',
      '-t', targetDuration.toString(),
      '-pix_fmt yuv420p',
      '-vf scale=1080:1920', // 9:16 aspect ratio
      outputPath,
    ].join(' ');
  }

  private async cleanupTempFiles(tempDir: string): Promise<void> {
    const { RNFS } = await import('react-native-fs');
    
    try {
      await RNFS.unlink(tempDir);
    } catch (error) {
      console.error('Cleanup temp files failed:', error);
    }
  }

  async saveSound(sound: Sound): Promise<void> {
    try {
      const { RNFS } = await import('react-native-fs');
      
      // Create saved sounds directory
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
      };

      await RNFS.writeFile(metadataPath, JSON.stringify(metadata), 'utf8');
      
      // Track save action
      await this.firebaseService.incrementSaveCount(sound.id);
      
    } catch (error) {
      console.error('Save sound failed:', error);
      throw error;
    }
  }

  async getSavedSounds(): Promise<Sound[]> {
    try {
      const { RNFS } = await import('react-native-fs');
      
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
            useCount: 0,
            trendScore: 0,
            createdAt: new Date(metadata.savedAt),
            duration: 0, // Would need to get actual duration
          });
        } catch (error) {
          console.error(`Failed to load saved sound metadata from ${file.name}:`, error);
        }
      }

      return sounds;
    } catch (error) {
      console.error('Get saved sounds failed:', error);
      return [];
    }
  }
}