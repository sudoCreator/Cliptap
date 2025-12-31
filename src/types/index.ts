export interface Sound {
  id: string;
  title: string;
  audioUrl: string;
  category: string;
  useCount: number;
  trendScore: number;
  createdAt: Date;
  duration: number;
  isSponsored?: boolean;
  sponsorName?: string;
}

export interface TrendingData {
  hourTimestamp: number;
  soundIds: string[];
  updatedAt: Date;
}

export interface SponsoredSound {
  soundId: string;
  sponsorName: string;
  startDate: Date;
  endDate: Date;
  priority: number;
}

export interface UserAction {
  deviceId: string;
  actionType: 'play' | 'share' | 'save' | 'remix';
  soundId: string;
  timestamp: Date;
  sessionId?: string;
}

export interface ShareResult {
  success: boolean;
  shareType?: 'video' | 'audio';
  error?: string;
}

export interface AppConfig {
  maxFreeUses: number;
  sponsoredFrequency: number;
  cacheSize: number;
  trendingUpdateInterval: number;
}

export interface VideoGenerationOptions {
  sound: Sound;
  includeWaveform: boolean;
  includeQRCode: boolean;
  watermarkText: string;
  aspectRatio: '9:16' | '16:9';
}

export interface AudioCacheItem {
  soundId: string;
  localPath: string;
  downloadedAt: Date;
  lastUsed: Date;
}

export interface ProFeatures {
  removeAds: boolean;
  unlimitedDownloads: boolean;
  earlyAccess: boolean;
  customWatermarks: boolean;
  priorityRequests: boolean;
}