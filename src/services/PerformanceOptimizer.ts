import { Platform } from 'react-native';
import { FirebaseService } from './FirebaseService';
import { AnalyticsService } from './AnalyticsService';

interface PerformanceMetrics {
  memoryUsage: number;
  fps: number;
  loadTime: number;
  networkLatency: number;
  batteryLevel?: number;
  timestamp: number;
}

interface OptimizationConfig {
  enableMemoryOptimization: boolean;
  enableFPSMonitoring: boolean;
  enableNetworkOptimization: boolean;
  enableBatteryOptimization: boolean;
  lowMemoryThreshold: number;
  targetFPS: number;
  maxCacheSize: number;
}

export class PerformanceOptimizer {
  private firebaseService: FirebaseService;
  private analyticsService: AnalyticsService;
  private metrics: PerformanceMetrics[] = [];
  private optimizationConfig: OptimizationConfig;
  private fpsMonitorInterval?: NodeJS.Timeout;
  private memoryCheckInterval?: NodeJS.Timeout;
  private isLowMemoryMode = false;

  constructor(
    firebaseService: FirebaseService,
    analyticsService: AnalyticsService
  ) {
    this.firebaseService = firebaseService;
    this.analyticsService = analyticsService;
    
    this.optimizationConfig = {
      enableMemoryOptimization: true,
      enableFPSMonitoring: true,
      enableNetworkOptimization: true,
      enableBatteryOptimization: true,
      lowMemoryThreshold: 100, // MB
      targetFPS: 60,
      maxCacheSize: 15
    };
  }

  async initialize(): Promise<void> {
    if (this.optimizationConfig.enableMemoryOptimization) {
      this.startMemoryMonitoring();
    }
    
    if (this.optimizationConfig.enableFPSMonitoring) {
      this.startFPSMonitoring();
    }
    
    if (this.optimizationConfig.enableBatteryOptimization) {
      this.startBatteryMonitoring();
    }

    // Log initialization
    await this.analyticsService.logEvent('performance_optimizer_initialized', {
      config: this.optimizationConfig,
      platform: Platform.OS,
      timestamp: Date.now()
    });
  }

  private startMemoryMonitoring(): void {
    this.memoryCheckInterval = setInterval(async () => {
      try {
        const memoryUsage = await this.getMemoryUsage();
        
        if (memoryUsage > this.optimizationConfig.lowMemoryThreshold) {
          if (!this.isLowMemoryMode) {
            this.isLowMemoryMode = true;
            await this.enterLowMemoryMode();
          }
        } else {
          if (this.isLowMemoryMode) {
            this.isLowMemoryMode = false;
            await this.exitLowMemoryMode();
          }
        }

        this.recordMetric({
          memoryUsage,
          fps: 0,
          loadTime: 0,
          networkLatency: 0,
          timestamp: Date.now()
        });
      } catch (error) {
        console.error('Memory monitoring error:', error);
      }
    }, 5000); // Check every 5 seconds
  }

  private startFPSMonitoring(): void {
    let lastFrameTime = Date.now();
    let frames = 0;

    const checkFPS = () => {
      frames++;
      const now = Date.now();
      
      if (now - lastFrameTime >= 1000) {
        const fps = frames;
        frames = 0;
        lastFrameTime = now;

        this.recordMetric({
          memoryUsage: 0,
          fps,
          loadTime: 0,
          networkLatency: 0,
          timestamp: now
        });

        // Trigger optimization if FPS is too low
        if (fps < this.optimizationConfig.targetFPS * 0.7) {
          this.optimizeForLowFPS();
        }
      }

      if (this.fpsMonitorInterval) {
        requestAnimationFrame(checkFPS);
      }
    };

    this.fpsMonitorInterval = setInterval(() => {}, 1000); // Keep the interval reference
    requestAnimationFrame(checkFPS);
  }

  private async startBatteryMonitoring(): Promise<void> {
    if (Platform.OS === 'android') {
      // Android battery monitoring would require native module
      // For now, we'll simulate battery optimization
      const batteryLevel = await this.getBatteryLevel();
      
      if (batteryLevel && batteryLevel < 0.2) {
        await this.enableBatteryOptimization();
      }
    }
  }

  private async getMemoryUsage(): Promise<number> {
    // Simulate memory usage retrieval
    // In real implementation, this would use native modules
    return Math.random() * 150 + 50; // Simulate 50-200MB usage
  }

  private async getBatteryLevel(): Promise<number | null> {
    // Simulate battery level retrieval
    // In real implementation, this would use native modules
    return Math.random();
  }

  private async enterLowMemoryMode(): Promise<void> {
    console.log('Entering low memory mode');
    
    // Reduce cache size
    await this.reduceCacheSize();
    
    // Lower audio quality
    await this.lowerAudioQuality();
    
    // Disable non-essential animations
    await this.disableAnimations();

    await this.analyticsService.logEvent('low_memory_mode_activated', {
      timestamp: Date.now(),
      memoryUsage: await this.getMemoryUsage()
    });
  }

  private async exitLowMemoryMode(): Promise<void> {
    console.log('Exiting low memory mode');
    
    // Restore normal operations
    await this.restoreNormalOperations();

    await this.analyticsService.logEvent('low_memory_mode_deactivated', {
      timestamp: Date.now(),
      memoryUsage: await this.getMemoryUsage()
    });
  }

  private async optimizeForLowFPS(): Promise<void> {
    console.log('Optimizing for low FPS');
    
    // Simplify UI rendering
    await this.simplifyRendering();
    
    // Reduce animation complexity
    await this.reduceAnimationComplexity();

    await this.analyticsService.logEvent('fps_optimization_triggered', {
      timestamp: Date.now()
    });
  }

  private async enableBatteryOptimization(): Promise<void> {
    console.log('Enabling battery optimization');
    
    // Reduce background tasks
    await this.reduceBackgroundTasks();
    
    // Lower network frequency
    await this.optimizeNetworkUsage();

    await this.analyticsService.logEvent('battery_optimization_enabled', {
      timestamp: Date.now()
    });
  }

  private async reduceCacheSize(): Promise<void> {
    // Simulate cache reduction
    console.log('Reducing cache size');
  }

  private async lowerAudioQuality(): Promise<void> {
    // Simulate audio quality reduction
    console.log('Lowering audio quality');
  }

  private async disableAnimations(): Promise<void> {
    // Simulate animation disable
    console.log('Disabling animations');
  }

  private async restoreNormalOperations(): Promise<void> {
    // Simulate restoration
    console.log('Restoring normal operations');
  }

  private async simplifyRendering(): Promise<void> {
    // Simulate rendering simplification
    console.log('Simplifying rendering');
  }

  private async reduceAnimationComplexity(): Promise<void> {
    // Simulate animation complexity reduction
    console.log('Reducing animation complexity');
  }

  private async reduceBackgroundTasks(): Promise<void> {
    // Simulate background task reduction
    console.log('Reducing background tasks');
  }

  private async optimizeNetworkUsage(): Promise<void> {
    // Simulate network optimization
    console.log('Optimizing network usage');
  }

  private recordMetric(metric: Partial<PerformanceMetrics>): void {
    const fullMetric: PerformanceMetrics = {
      memoryUsage: metric.memoryUsage || 0,
      fps: metric.fps || 0,
      loadTime: metric.loadTime || 0,
      networkLatency: metric.networkLatency || 0,
      batteryLevel: metric.batteryLevel,
      timestamp: metric.timestamp || Date.now()
    };

    this.metrics.push(fullMetric);
    
    // Keep only last 100 metrics
    if (this.metrics.length > 100) {
      this.metrics.shift();
    }

    // Upload to Firebase periodically (every 10 metrics)
    if (this.metrics.length % 10 === 0) {
      this.uploadMetrics();
    }
  }

  private async uploadMetrics(): Promise<void> {
    try {
      const batchMetrics = this.metrics.splice(0, 10); // Take first 10 metrics
      
      await this.firebaseService.uploadPerformanceMetrics(batchMetrics);
      
      await this.analyticsService.logEvent('performance_metrics_uploaded', {
        metricCount: batchMetrics.length,
        timestamp: Date.now()
      });
    } catch (error) {
      console.error('Failed to upload metrics:', error);
      // Put metrics back if upload fails
      // In real implementation, we'd implement retry logic
    }
  }

  async getAverageMetrics(timeWindow: number = 60000): Promise<PerformanceMetrics | null> {
    const now = Date.now();
    const windowStart = now - timeWindow;
    
    const windowMetrics = this.metrics.filter(m => m.timestamp >= windowStart);
    
    if (windowMetrics.length === 0) {
      return null;
    }

    return {
      memoryUsage: windowMetrics.reduce((sum, m) => sum + m.memoryUsage, 0) / windowMetrics.length,
      fps: windowMetrics.reduce((sum, m) => sum + m.fps, 0) / windowMetrics.length,
      loadTime: windowMetrics.reduce((sum, m) => sum + m.loadTime, 0) / windowMetrics.length,
      networkLatency: windowMetrics.reduce((sum, m) => sum + m.networkLatency, 0) / windowMetrics.length,
      batteryLevel: windowMetrics.reduce((sum, m) => sum + (m.batteryLevel || 0), 0) / windowMetrics.length,
      timestamp: now
    };
  }

  async cleanup(): Promise<void> {
    if (this.memoryCheckInterval) {
      clearInterval(this.memoryCheckInterval);
    }
    
    if (this.fpsMonitorInterval) {
      clearInterval(this.fpsMonitorInterval);
    }

    // Upload any remaining metrics
    if (this.metrics.length > 0) {
      await this.uploadMetrics();
    }

    await this.analyticsService.logEvent('performance_optimizer_cleanup', {
      timestamp: Date.now(),
      finalMetricCount: this.metrics.length
    });
  }

  updateConfig(newConfig: Partial<OptimizationConfig>): void {
    this.optimizationConfig = { ...this.optimizationConfig, ...newConfig };
  }

  getCurrentConfig(): OptimizationConfig {
    return { ...this.optimizationConfig };
  }

  isInLowMemoryMode(): boolean {
    return this.isLowMemoryMode;
  }
}