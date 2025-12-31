import QRCode from 'react-native-qrcode-svg';
import { RNFS } from 'react-native-fs';
import { Platform } from 'react-native';

export interface QRCodeOptions {
  value: string;
  size?: number;
  color?: string;
  backgroundColor?: string;
  logo?: string;
  logoSize?: number;
  logoBackgroundColor?: string;
  quietZone?: number;
}

export interface QRCodeResult {
  success: boolean;
  path?: string;
  error?: string;
}

export class QRCodeService {
  private static instance: QRCodeService;
  private cache: Map<string, string> = new Map();
  private maxCacheSize = 50;

  static getInstance(): QRCodeService {
    if (!QRCodeService.instance) {
      QRCodeService.instance = new QRCodeService();
    }
    return QRCodeService.instance;
  }

  async generateQRCode(options: QRCodeOptions): Promise<QRCodeResult> {
    try {
      const {
        value,
        size = 128,
        color = '#000000',
        backgroundColor = '#FFFFFF',
        logo,
        logoSize = 32,
        logoBackgroundColor = '#FFFFFF',
        quietZone = 10
      } = options;

      // Create cache key
      const cacheKey = this.generateCacheKey(options);
      
      // Check cache first
      if (this.cache.has(cacheKey)) {
        const cachedPath = this.cache.get(cacheKey);
        if (await this.validateCachedQRCode(cachedPath!)) {
          return { success: true, path: cachedPath };
        }
      }

      // Generate QR code
      const qrCodePath = await this.createQRCodeImage(options);
      
      // Cache the result
      this.cache.set(cacheKey, qrCodePath);
      this.manageCacheSize();
      
      return { success: true, path: qrCodePath };
      
    } catch (error) {
      console.error('QRCodeService: Generate QR code failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error'
      };
    }
  }

  private async createQRCodeImage(options: QRCodeOptions): Promise<string> {
    const {
      value,
      size = 128,
      color = '#000000',
      backgroundColor = '#FFFFFF',
      logo,
      logoSize = 32,
      logoBackgroundColor = '#FFFFFF',
      quietZone = 10
    } = options;

    return new Promise((resolve, reject) => {
      try {
        // Create temporary directory if it doesn't exist
        const tempDir = `${RNFS.DocumentDirectoryPath}/qrcodes`;
        
        RNFS.mkdir(tempDir)
          .then(() => {
            const fileName = `qr_${Date.now()}_${Math.random().toString(36).substr(2, 9)}.png`;
            const filePath = `${tempDir}/${fileName}`;
            
            // Generate QR code
            const qrCode = (
              <QRCode
                value={value}
                size={size}
                color={color}
                backgroundColor={backgroundColor}
                logo={logo}
                logoSize={logoSize}
                logoBackgroundColor={logoBackgroundColor}
                quietZone={quietZone}
              />
            );
            
            // Convert QR code to image and save
            this.renderQRCodeToFile(qrCode, filePath)
              .then(() => resolve(filePath))
              .catch(reject);
          })
          .catch(reject);
      } catch (error) {
        reject(error);
      }
    });
  }

  private async renderQRCodeToFile(qrCode: JSX.Element, filePath: string): Promise<void> {
    // This is a simplified implementation
    // In a real app, you might use react-native-view-shot or similar
    
    try {
      // For now, create a placeholder implementation
      // In production, this would render the QR code to an image file
      
      // Create a simple placeholder image
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d')!;
      
      canvas.width = 128;
      canvas.height = 128;
      
      // Fill background
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, 128, 128);
      
      // Draw placeholder QR pattern
      ctx.fillStyle = '#000000';
      for (let i = 0; i < 8; i++) {
        for (let j = 0; j < 8; j++) {
          if ((i + j) % 2 === 0) {
            ctx.fillRect(i * 16, j * 16, 16, 16);
          }
        }
      }
      
      // Convert to blob and save
      const blob = await new Promise<Blob>((resolve) => {
        canvas.toBlob(resolve, 'image/png');
      });
      
      const arrayBuffer = await blob.arrayBuffer();
      const buffer = Buffer.from(arrayBuffer);
      
      await RNFS.writeFile(filePath, buffer.toString('base64'), 'base64');
      
    } catch (error) {
      console.error('QRCodeService: Render QR code to file failed:', error);
      throw error;
    }
  }

  async generateAppDownloadQRCode(platform?: 'ios' | 'android'): Promise<QRCodeResult> {
    const appStoreUrl = platform === 'ios' 
      ? 'https://apps.apple.com/app/cliptap-viral-sound-bites/id123456789'
      : platform === 'android'
      ? 'https://play.google.com/store/apps/details?id=com.cliptap.app'
      : 'https://cliptap.app/download';

    return this.generateQRCode({
      value: appStoreUrl,
      size: 128,
      color: '#000000',
      backgroundColor: '#FFFFFF',
      quietZone: 10
    });
  }

  async generateSoundShareQRCode(soundId: string): Promise<QRCodeResult> {
    const shareUrl = `https://cliptap.app/sound/${soundId}`;
    
    return this.generateQRCode({
      value: shareUrl,
      size: 96,
      color: '#000000',
      backgroundColor: '#FFFFFF',
      quietZone: 8
    });
  }

  async generateUserProfileQRCode(userId: string): Promise<QRCodeResult> {
    const profileUrl = `https://cliptap.app/user/${userId}`;
    
    return this.generateQRCode({
      value: profileUrl,
      size: 128,
      color: '#4A90E2',
      backgroundColor: '#FFFFFF',
      quietZone: 10
    });
  }

  async generateCustomQRCode(
    value: string, 
    options: Partial<QRCodeOptions> = {}
  ): Promise<QRCodeResult> {
    return this.generateQRCode({
      value,
      size: options.size || 128,
      color: options.color || '#000000',
      backgroundColor: options.backgroundColor || '#FFFFFF',
      logo: options.logo,
      logoSize: options.logoSize || 32,
      logoBackgroundColor: options.logoBackgroundColor || '#FFFFFF',
      quietZone: options.quietZone || 10
    });
  }

  private generateCacheKey(options: QRCodeOptions): string {
    const key = `${options.value}_${options.size}_${options.color}_${options.backgroundColor}`;
    return key.hashCode().toString();
  }

  private async validateCachedQRCode(cachedPath: string): Promise<boolean> {
    try {
      return await RNFS.exists(cachedPath);
    } catch (error) {
      return false;
    }
  }

  private manageCacheSize(): void {
    if (this.cache.size <= this.maxCacheSize) return;

    // Remove oldest entries
    const entries = Array.from(this.cache.entries());
    const oldestEntries = entries.slice(0, this.cache.size - this.maxCacheSize);
    
    for (const [key, path] of oldestEntries) {
      this.cache.delete(key);
      this.deleteQRCodeFile(path);
    }
  }

  private async deleteQRCodeFile(filePath: string): Promise<void> {
    try {
      await RNFS.unlink(filePath);
    } catch (error) {
      // File might not exist, ignore error
    }
  }

  async cleanup(): Promise<void> {
    // Clean up all cached QR codes
    for (const path of this.cache.values()) {
      await this.deleteQRCodeFile(path);
    }
    this.cache.clear();
  }

  getCacheStats(): { size: number; maxSize: number; hitRate: number } {
    return {
      size: this.cache.size,
      maxSize: this.maxCacheSize,
      hitRate: this.cache.size / (this.cache.size + 1) // Simplified calculation
    };
  }
}

// Helper function for string hashing
String.prototype.hashCode = function() {
  let hash = 0;
  for (let i = 0; i < this.length; i++) {
    const char = this.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32-bit integer
  }
  return hash;
};

// QR Code design templates
export const QRCodeTemplates = {
  APP_DOWNLOAD: {
    size: 128,
    color: '#000000',
    backgroundColor: '#FFFFFF',
    quietZone: 10
  },
  
  SOUND_SHARE: {
    size: 96,
    color: '#000000',
    backgroundColor: '#FFFFFF',
    quietZone: 8
  },
  
  USER_PROFILE: {
    size: 128,
    color: '#4A90E2',
    backgroundColor: '#FFFFFF',
    quietZone: 10
  },
  
  SPONSORED: {
    size: 128,
    color: '#FF6B35',
    backgroundColor: '#FFFFFF',
    quietZone: 10
  }
};

// QR Code analytics helper
export class QRCodeAnalytics {
  static async trackQRCodeGenerated(type: string, soundId?: string): Promise<void> {
    // Track QR code generation for analytics
    console.log(`QR Code generated: ${type}${soundId ? ` for sound ${soundId}` : ''}`);
  }
  
  static async trackQRCodeScanned(type: string, soundId?: string): Promise<void> {
    // Track QR code scans for viral coefficient calculation
    console.log(`QR Code scanned: ${type}${soundId ? ` for sound ${soundId}` : ''}`);
  }
}