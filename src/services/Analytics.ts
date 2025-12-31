import { FirebaseService } from './FirebaseService';
import { DeviceInfo } from '../utils/DeviceInfo';
import { UserAction } from '../types';

export interface AnalyticsEvent {
  name: string;
  properties: Record<string, any>;
  timestamp: Date;
  sessionId: string;
}

export class Analytics {
  private firebaseService: FirebaseService;
  private sessionId: string;
  private eventQueue: AnalyticsEvent[] = [];
  private flushInterval: NodeJS.Timeout | null = null;
  private startTime: number;

  constructor() {
    this.firebaseService = new FirebaseService();
    this.sessionId = this.generateSessionId();
    this.startTime = Date.now();
    
    // Start periodic flush
    this.startFlushInterval();
  }

  async initialize(): Promise<void> {
    try {
      // Track app launch
      await this.trackEvent('app_launch', {
        deviceId: DeviceInfo.getUniqueId(),
        platform: DeviceInfo.getPlatform(),
        appVersion: DeviceInfo.getVersion(),
        timestamp: new Date().toISOString(),
      });

      // Track session start
      await this.trackEvent('session_start', {
        sessionId: this.sessionId,
        deviceId: DeviceInfo.getUniqueId(),
      });
    } catch (error) {
      console.error('Analytics initialization failed:', error);
    }
  }

  async trackEvent(name: string, properties: Record<string, any> = {}): Promise<void> {
    try {
      const event: AnalyticsEvent = {
        name,
        properties: {
          ...properties,
          deviceId: DeviceInfo.getUniqueId(),
          platform: DeviceInfo.getPlatform(),
          appVersion: DeviceInfo.getVersion(),
          sessionId: this.sessionId,
          timestamp: new Date().toISOString(),
        },
        timestamp: new Date(),
        sessionId: this.sessionId,
      };

      // Add to queue
      this.eventQueue.push(event);

      // Flush if queue is getting large
      if (this.eventQueue.length >= 10) {
        await this.flushEvents();
      }
    } catch (error) {
      console.error('Track event failed:', error);
    }
  }

  async trackUserAction(action: Omit<UserAction, 'deviceId'>): Promise<void> {
    try {
      await this.firebaseService.logUserAction(action);
      
      await this.trackEvent(`user_action_${action.actionType}`, {
        soundId: action.soundId,
        sessionId: this.sessionId,
        timestamp: action.timestamp,
      });
    } catch (error) {
      console.error('Track user action failed:', error);
    }
  }

  async trackSoundInteraction(soundId: string, action: 'play' | 'share' | 'save' | 'remix'): Promise<void> {
    await this.trackEvent('sound_interaction', {
      soundId,
      action,
      sessionId: this.sessionId,
    });
  }

  async trackShareAttempt(soundId: string, shareType: 'video' | 'audio'): Promise<void> {
    await this.trackEvent('share_attempt', {
      soundId,
      shareType,
      sessionId: this.sessionId,
    });
  }

  async trackShareSuccess(soundId: string, shareType: 'video' | 'audio', targetApp?: string): Promise<void> {
    await this.trackEvent('share_success', {
      soundId,
      shareType,
      targetApp,
      sessionId: this.sessionId,
    });
  }

  async trackSessionMetrics(): Promise<void> {
    const sessionDuration = Date.now() - this.startTime;
    const tapsCount = this.eventQueue.filter(e => e.name === 'sound_play').length;
    const sharesCount = this.eventQueue.filter(e => e.name === 'share_success').length;

    await this.trackEvent('session_end', {
      sessionDuration,
      tapsCount,
      sharesCount,
      sessionId: this.sessionId,
    });
  }

  private async flushEvents(): Promise<void> {
    if (this.eventQueue.length === 0) return;

    try {
      const eventsToFlush = [...this.eventQueue];
      this.eventQueue = [];

      // In a real app, you might batch these to your analytics service
      // For now, we'll log to Firebase Analytics and our own service
      for (const event of eventsToFlush) {
        try {
          // Log to Firebase Analytics if available
          // await analytics().logEvent(event.name, event.properties);
          
          // Log to our own service
          await this.firebaseService.logUserAction({
            deviceId: DeviceInfo.getUniqueId(),
            actionType: 'analytics_event',
            soundId: event.properties.soundId || 'none',
            timestamp: event.timestamp,
            sessionId: this.sessionId,
          });
        } catch (error) {
          console.error('Failed to flush individual event:', error);
        }
      }
    } catch (error) {
      console.error('Flush events failed:', error);
    }
  }

  private startFlushInterval(): void {
    // Flush events every 30 seconds
    this.flushInterval = setInterval(async () => {
      await this.flushEvents();
    }, 30 * 1000);
  }

  private stopFlushInterval(): void {
    if (this.flushInterval) {
      clearInterval(this.flushInterval);
      this.flushInterval = null;
    }
  }

  private generateSessionId(): string {
    return `session_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }

  async cleanup(): Promise<void> {
    this.stopFlushInterval();
    await this.trackSessionMetrics();
    await this.flushEvents();
  }

  // Viral coefficient calculation
  async calculateViralCoefficient(): Promise<number> {
    try {
      // This would typically be calculated server-side
      // For now, return a simplified calculation
      const shareEvents = this.eventQueue.filter(e => e.name === 'share_success');
      const installEvents = this.eventQueue.filter(e => e.name === 'app_launch');
      
      if (installEvents.length === 0) return 0;
      
      return shareEvents.length / installEvents.length;
    } catch (error) {
      console.error('Calculate viral coefficient failed:', error);
      return 0;
    }
  }

  // Key metrics tracking
  async trackKeyMetrics(): Promise<void> {
    const metrics = {
      dailyActiveUsers: await this.getDailyActiveUsers(),
      sharesPerUser: await this.getSharesPerUser(),
      averageSessionLength: await this.getAverageSessionLength(),
      retentionD7: await this.getRetentionD7(),
      viralCoefficient: await this.calculateViralCoefficient(),
    };

    await this.trackEvent('key_metrics', metrics);
  }

  private async getDailyActiveUsers(): Promise<number> {
    // This would typically query your analytics database
    // For now, return a placeholder
    return 1;
  }

  private async getSharesPerUser(): Promise<number> {
    const shareEvents = this.eventQueue.filter(e => e.name === 'share_success');
    return shareEvents.length;
  }

  private async getAverageSessionLength(): Promise<number> {
    return Date.now() - this.startTime;
  }

  private async getRetentionD7(): Promise<number> {
    // This would typically query your user database
    // For now, return a placeholder
    return 0.25;
  }

  // A/B Testing support
  async trackExperiment(experimentName: string, variant: string, properties: Record<string, any> = {}): Promise<void> {
    await this.trackEvent('experiment_exposure', {
      experimentName,
      variant,
      ...properties,
    });
  }

  async trackExperimentResult(experimentName: string, variant: string, result: string, properties: Record<string, any> = {}): Promise<void> {
    await this.trackEvent('experiment_result', {
      experimentName,
      variant,
      result,
      ...properties,
    });
  }
}