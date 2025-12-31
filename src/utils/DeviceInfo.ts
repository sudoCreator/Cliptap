import DeviceInfo from 'react-native-device-info';
import { Platform } from 'react-native';

export class DeviceInfo {
  private static instance: DeviceInfo;
  private uniqueId: string;

  private constructor() {
    this.uniqueId = this.generateUniqueId();
  }

  static getInstance(): DeviceInfo {
    if (!DeviceInfo.instance) {
      DeviceInfo.instance = new DeviceInfo();
    }
    return DeviceInfo.instance;
  }

  static getUniqueId(): string {
    try {
      // Try to get actual device ID first
      return DeviceInfo.getUniqueIdSync();
    } catch (error) {
      // Fallback to generated ID
      return DeviceInfo.getInstance().uniqueId;
    }
  }

  static getPlatform(): 'ios' | 'android' | 'unknown' {
    return Platform.OS as 'ios' | 'android' | 'unknown';
  }

  static getVersion(): string {
    try {
      return DeviceInfo.getVersion();
    } catch (error) {
      return '1.0.0';
    }
  }

  static getBuildNumber(): string {
    try {
      return DeviceInfo.getBuildNumber();
    } catch (error) {
      return '1';
    }
  }

  static getDeviceName(): string {
    try {
      return DeviceInfo.getDeviceNameSync();
    } catch (error) {
      return 'Unknown Device';
    }
  }

  static getSystemVersion(): string {
    try {
      return DeviceInfo.getSystemVersion();
    } catch (error) {
      return 'Unknown';
    }
  }

  static getManufacturer(): string {
    try {
      return DeviceInfo.getManufacturerSync();
    } catch (error) {
      return 'Unknown';
    }
  }

  static getModel(): string {
    try {
      return DeviceInfo.getModel();
    } catch (error) {
      return 'Unknown';
    }
  }

  static getDeviceType(): 'Handset' | 'Tablet' | 'Tv' | 'unknown' {
    try {
      return DeviceInfo.getDeviceType();
    } catch (error) {
      return 'unknown';
    }
  }

  static isTablet(): boolean {
    try {
      return DeviceInfo.isTablet();
    } catch (error) {
      return false;
    }
  }

  static getDeviceLocale(): string {
    try {
      return DeviceInfo.getDeviceLocale();
    } catch (error) {
      return 'en-US';
    }
  }

  static getTimezone(): string {
    try {
      return DeviceInfo.getTimezone();
    } catch (error) {
      return 'UTC';
    }
  }

  static async getInstallationDate(): Promise<Date> {
    try {
      const timestamp = await DeviceInfo.getFirstInstallTime();
      return new Date(timestamp);
    } catch (error) {
      return new Date();
    }
  }

  static async getLastUpdateDate(): Promise<Date> {
    try {
      const timestamp = await DeviceInfo.getLastUpdateTime();
      return new Date(timestamp);
    } catch (error) {
      return new Date();
    }
  }

  static getDeviceInfo(): Record<string, any> {
    return {
      uniqueId: this.getUniqueId(),
      platform: this.getPlatform(),
      version: this.getVersion(),
      buildNumber: this.getBuildNumber(),
      deviceName: this.getDeviceName(),
      systemVersion: this.getSystemVersion(),
      manufacturer: this.getManufacturer(),
      model: this.getModel(),
      deviceType: this.getDeviceType(),
      isTablet: this.isTablet(),
      locale: this.getDeviceLocale(),
      timezone: this.getTimezone(),
    };
  }

  private generateUniqueId(): string {
    // Generate a unique ID for this session
    // In a real app, you'd want to persist this to AsyncStorage
    const timestamp = Date.now().toString(36);
    const random = Math.random().toString(36).substr(2, 9);
    return `${timestamp}-${random}`;
  }

  // Privacy compliance
  static isTrackingEnabled(): boolean {
    // This would check user privacy settings
    // For now, assume tracking is enabled
    return true;
  }

  static async requestTrackingPermission(): Promise<boolean> {
    // This would request tracking permission on iOS 14+
    // For now, return true
    return true;
  }

  // GDPR compliance
  static async resetTrackingIdentifier(): Promise<void> {
    // This would reset the advertising ID
    // Implementation depends on platform-specific libraries
  }
}