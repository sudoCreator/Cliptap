import { Platform } from 'react-native';
import { FirebaseService } from './FirebaseService';
import { AnalyticsService } from './AnalyticsService';
import { LocalizationService } from './LocalizationService';

interface ComplianceConfig {
  gdpr: {
    enabled: boolean;
    consentRequired: boolean;
    dataProcessingLawfulBasis: string;
    dataRetentionDays: number;
    dataExportEnabled: boolean;
    dataDeletionEnabled: boolean;
  };
  ccpa: {
    enabled: boolean;
    doNotSellRequired: boolean;
    optOutEnabled: boolean;
  };
  coppa: {
    enabled: boolean;
    ageVerificationRequired: boolean;
    parentalConsentRequired: boolean;
  };
  ageRestriction: {
    minimumAge: number;
    verificationRequired: boolean;
  };
  contentModeration: {
    autoModerationEnabled: boolean;
    communityGuidelinesUrl: string;
    reportThreshold: number;
  };
}

interface UserConsent {
  userId: string;
  gdpr?: {
    marketing: boolean;
    analytics: boolean;
    personalization: boolean;
    timestamp: Date;
    ip?: string;
  };
  ccpa?: {
    doNotSell: boolean;
    optOut: boolean;
    timestamp: Date;
  };
  termsAccepted: boolean;
  privacyPolicyAccepted: boolean;
  ageVerified: boolean;
  parentalConsent?: boolean;
  timestamp: Date;
}

interface DataExport {
  userId: string;
  exportDate: Date;
  data: {
    profile: any;
    sounds: any[];
    interactions: any[];
    analytics: any[];
    settings: any;
  };
  format: 'json' | 'csv';
  downloadUrl?: string;
}

interface ContentModerationResult {
  isApproved: boolean;
  confidence: number;
  violations: string[];
  suggestedAction: 'approve' | 'flag' | 'reject';
  reviewNeeded: boolean;
}

export class ComplianceService {
  private firebaseService: FirebaseService;
  private analyticsService: AnalyticsService;
  private localizationService: LocalizationService;
  private config: ComplianceConfig;
  private userConsents: Map<string, UserConsent> = new Map();

  constructor(
    firebaseService: FirebaseService,
    analyticsService: AnalyticsService,
    localizationService: LocalizationService
  ) {
    this.firebaseService = firebaseService;
    this.analyticsService = analyticsService;
    this.localizationService = localizationService;
    
    // Default compliance configuration
    this.config = {
      gdpr: {
        enabled: true,
        consentRequired: true,
        dataProcessingLawfulBasis: 'consent',
        dataRetentionDays: 365,
        dataExportEnabled: true,
        dataDeletionEnabled: true
      },
      ccpa: {
        enabled: true,
        doNotSellRequired: true,
        optOutEnabled: true
      },
      coppa: {
        enabled: true,
        ageVerificationRequired: true,
        parentalConsentRequired: true
      },
      ageRestriction: {
        minimumAge: 13,
        verificationRequired: true
      },
      contentModeration: {
        autoModerationEnabled: true,
        communityGuidelinesUrl: 'https://cliptap.app/guidelines',
        reportThreshold: 3
      }
    };
  }

  async initialize(): Promise<void> {
    // Load compliance configuration from Firebase
    const remoteConfig = await this.firebaseService.getComplianceConfig();
    
    if (remoteConfig) {
      this.config = { ...this.config, ...remoteConfig };
    }

    // Load user consents
    await this.loadUserConsents();

    await this.analyticsService.logEvent('compliance_initialized', {
      gdprEnabled: this.config.gdpr.enabled,
      ccpaEnabled: this.config.ccpa.enabled,
      coppaEnabled: this.config.coppa.enabled,
      timestamp: Date.now()
    });
  }

  async checkRegionalCompliance(region: string): Promise<Partial<ComplianceConfig>> {
    const regionConfig: Partial<ComplianceConfig> = {};

    switch (region) {
      case 'EU':
      case 'GDPR':
        regionConfig.gdpr = {
          enabled: true,
          consentRequired: true,
          dataProcessingLawfulBasis: 'consent',
          dataRetentionDays: 365,
          dataExportEnabled: true,
          dataDeletionEnabled: true
        };
        break;
      
      case 'US-CA':
      case 'CCPA':
        regionConfig.ccpa = {
          enabled: true,
          doNotSellRequired: true,
          optOutEnabled: true
        };
        break;
      
      case 'US':
        regionConfig.coppa = {
          enabled: true,
          ageVerificationRequired: true,
          parentalConsentRequired: true
        };
        break;
    }

    return regionConfig;
  }

  async getUserConsent(userId: string): Promise<UserConsent | null> {
    let consent = this.userConsents.get(userId);
    
    if (!consent) {
      // Load from Firebase
      consent = await this.firebaseService.getUserConsent(userId);
      
      if (consent) {
        this.userConsents.set(userId, consent);
      }
    }

    return consent;
  }

  async updateUserConsent(userId: string, consent: Partial<UserConsent>): Promise<void> {
    const existingConsent = await this.getUserConsent(userId) || {
      userId,
      termsAccepted: false,
      privacyPolicyAccepted: false,
      ageVerified: false,
      timestamp: new Date()
    };

    const updatedConsent: UserConsent = {
      ...existingConsent,
      ...consent,
      timestamp: new Date()
    };

    // Store in Firebase
    await this.firebaseService.updateUserConsent(userId, updatedConsent);
    
    // Update local cache
    this.userConsents.set(userId, updatedConsent);

    await this.analyticsService.logEvent('user_consent_updated', {
      userId,
      gdpr: !!updatedConsent.gdpr,
      ccpa: !!updatedConsent.ccpa,
      termsAccepted: updatedConsent.termsAccepted,
      privacyPolicyAccepted: updatedConsent.privacyPolicyAccepted,
      timestamp: Date.now()
    });
  }

  async isGDPRConsentRequired(userId: string): Promise<boolean> {
    const userRegion = await this.firebaseService.getUserRegion(userId);
    const isEU = this.isEURegion(userRegion);
    
    return isEU && this.config.gdpr.enabled && this.config.gdpr.consentRequired;
  }

  async isCCPARequired(userId: string): Promise<boolean> {
    const userRegion = await this.firebaseService.getUserRegion(userId);
    const isCalifornia = userRegion === 'US-CA';
    
    return isCalifornia && this.config.ccpa.enabled;
  }

  async isCOPPARequired(userId: string, birthDate?: Date): Promise<boolean> {
    if (!birthDate) {
      return this.config.coppa.enabled && this.config.coppa.ageVerificationRequired;
    }

    const age = this.calculateAge(birthDate);
    return age < 13 && this.config.coppa.enabled;
  }

  async requestDataExport(userId: string): Promise<DataExport> {
    // Check if user has the right to data export
    const consent = await this.getUserConsent(userId);
    const userRegion = await this.firebaseService.getUserRegion(userId);
    
    if (!this.config.gdpr.dataExportEnabled && this.isEURegion(userRegion)) {
      throw new Error('Data export not enabled for this region');
    }

    // Collect all user data
    const userData = await this.collectUserData(userId);
    
    const dataExport: DataExport = {
      userId,
      exportDate: new Date(),
      data: userData,
      format: 'json'
    };

    // Generate download URL (in real implementation, would upload to secure storage)
    dataExport.downloadUrl = await this.generateDownloadUrl(dataExport);

    // Store export record
    await this.firebaseService.storeDataExport(dataExport);

    await this.analyticsService.logEvent('data_export_requested', {
      userId,
      dataSize: JSON.stringify(userData).length,
      timestamp: Date.now()
    });

    return dataExport;
  }

  async requestDataDeletion(userId: string): Promise<void> {
    const consent = await this.getUserConsent(userId);
    const userRegion = await this.firebaseService.getUserRegion(userId);
    
    if (!this.config.gdpr.dataDeletionEnabled && this.isEURegion(userRegion)) {
      throw new Error('Data deletion not enabled for this region');
    }

    // Schedule data for deletion (GDPR requires deletion within 30 days)
    const deletionDate = new Date();
    deletionDate.setDate(deletionDate.getDate() + 30);

    await this.firebaseService.scheduleDataDeletion(userId, deletionDate);

    await this.analyticsService.logEvent('data_deletion_requested', {
      userId,
      scheduledDate: deletionDate,
      timestamp: Date.now()
    });
  }

  async moderateContent(content: {
    type: 'sound' | 'text' | 'image';
    content: any;
    userId: string;
    metadata?: any;
  }): Promise<ContentModerationResult> {
    if (!this.config.contentModeration.autoModerationEnabled) {
      return {
        isApproved: true,
        confidence: 1.0,
        violations: [],
        suggestedAction: 'approve',
        reviewNeeded: false
      };
    }

    // Simulate AI-powered content moderation
    const result = await this.performContentAnalysis(content);

    await this.analyticsService.logEvent('content_moderated', {
      contentType: content.type,
      userId: content.userId,
      isApproved: result.isApproved,
      violations: result.violations,
      confidence: result.confidence,
      timestamp: Date.now()
    });

    return result;
  }

  async handleReport(
    contentId: string,
    contentType: 'sound' | 'user' | 'comment',
    reporterId: string,
    reason: string,
    details?: string
  ): Promise<void> {
    const report = {
      contentId,
      contentType,
      reporterId,
      reason,
      details,
      timestamp: new Date(),
      status: 'pending'
    };

    // Store report
    await this.firebaseService.storeReport(report);

    // Check if content should be auto-flagged
    const reportCount = await this.firebaseService.getReportCount(contentId);
    
    if (reportCount >= this.config.contentModeration.reportThreshold) {
      await this.flagContent(contentId, contentType, 'auto_moderation');
    }

    await this.analyticsService.logEvent('content_reported', {
      contentId,
      contentType,
      reporterId,
      reason,
      timestamp: Date.now()
    });
  }

  async getPrivacySettings(userId: string): Promise<any> {
    const consent = await this.getUserConsent(userId);
    const userRegion = await this.firebaseService.getUserRegion(userId);
    
    const settings = {
      dataCollection: {
        analytics: consent?.gdpr?.analytics ?? true,
        personalization: consent?.gdpr?.personalization ?? true,
        marketing: consent?.gdpr?.marketing ?? false
      },
      dataSharing: {
        thirdParty: false,
        advertising: false
      },
      locationTracking: false,
      pushNotifications: true
    };

    // Apply regional requirements
    if (await this.isGDPRConsentRequired(userId)) {
      settings.dataCollection.analytics = consent?.gdpr?.analytics ?? false;
      settings.dataCollection.personalization = consent?.gdpr?.personalization ?? false;
    }

    if (await this.isCCPARequired(userId)) {
      settings.dataSharing.thirdParty = false;
      settings.dataSharing.advertising = false;
    }

    return settings;
  }

  async updatePrivacySettings(userId: string, settings: any): Promise<void> {
    const consent = await this.getUserConsent(userId) || {
      userId,
      termsAccepted: false,
      privacyPolicyAccepted: false,
      ageVerified: false,
      timestamp: new Date()
    };

    // Update GDPR consent if applicable
    if (await this.isGDPRConsentRequired(userId)) {
      consent.gdpr = {
        analytics: settings.dataCollection?.analytics ?? false,
        personalization: settings.dataCollection?.personalization ?? false,
        marketing: settings.dataCollection?.marketing ?? false,
        timestamp: new Date()
      };
    }

    await this.updateUserConsent(userId, consent);

    await this.analyticsService.logEvent('privacy_settings_updated', {
      userId,
      settings,
      timestamp: Date.now()
    });
  }

  async getComplianceStatus(userId: string): Promise<any> {
    const consent = await this.getUserConsent(userId);
    const userRegion = await this.firebaseService.getUserRegion(userId);
    
    const status = {
      gdpr: {
        compliant: true,
        consentRequired: await this.isGDPRConsentRequired(userId),
        consentGiven: !!consent?.gdpr,
        dataExportAvailable: this.config.gdpr.dataExportEnabled,
        dataDeletionAvailable: this.config.gdpr.dataDeletionEnabled
      },
      ccpa: {
        compliant: true,
        required: await this.isCCPARequired(userId),
        optOutGiven: consent?.ccpa?.optOut ?? false
      },
      coppa: {
        compliant: true,
        required: false, // Will be set based on age
        parentalConsent: consent?.parentalConsent ?? false
      },
      terms: {
        accepted: consent?.termsAccepted ?? false,
        privacyAccepted: consent?.privacyPolicyAccepted ?? false
      }
    };

    return status;
  }

  private isEURegion(region: string): boolean {
    const euCountries = [
      'AT', 'BE', 'BG', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR',
      'GR', 'HR', 'HU', 'IE', 'IT', 'LT', 'LU', 'LV', 'MT', 'NL', 'PL',
      'PT', 'RO', 'SE', 'SI', 'SK'
    ];
    
    return euCountries.includes(region);
  }

  private calculateAge(birthDate: Date): number {
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    
    return age;
  }

  private async collectUserData(userId: string): Promise<any> {
    // Collect all user data for export
    const [profile, sounds, interactions, analytics, settings] = await Promise.all([
      this.firebaseService.getUserProfile(userId),
      this.firebaseService.getUserSounds(userId),
      this.firebaseService.getUserInteractions(userId),
      this.firebaseService.getUserAnalytics(userId),
      this.firebaseService.getUserSettings(userId)
    ]);

    return {
      profile,
      sounds,
      interactions,
      analytics,
      settings
    };
  }

  private async generateDownloadUrl(dataExport: DataExport): Promise<string> {
    // In real implementation, would upload to secure storage
    // and generate signed URL
    return `https://api.cliptap.app/exports/${dataExport.userId}/${Date.now()}.json`;
  }

  private async performContentAnalysis(content: any): Promise<ContentModerationResult> {
    // Simulate AI content moderation
    // In real implementation, would use ML models to detect:
    // - Copyright infringement
    // - Inappropriate content
    // - Hate speech
    // - Violence
    // - Spam

    const violations: string[] = [];
    let confidence = 0.95;
    let isApproved = true;
    let reviewNeeded = false;

    // Simulate random violations for demonstration
    if (Math.random() < 0.05) { // 5% chance of violation
      const possibleViolations = ['copyright', 'inappropriate', 'spam'];
      violations.push(possibleViolations[Math.floor(Math.random() * possibleViolations.length)]);
      isApproved = false;
      confidence = 0.8;
    }

    // Determine action
    let suggestedAction: 'approve' | 'flag' | 'reject' = 'approve';
    
    if (!isApproved) {
      suggestedAction = confidence > 0.9 ? 'reject' : 'flag';
      reviewNeeded = confidence < 0.9;
    }

    return {
      isApproved,
      confidence,
      violations,
      suggestedAction,
      reviewNeeded
    };
  }

  private async flagContent(contentId: string, contentType: string, reason: string): Promise<void> {
    await this.firebaseService.flagContent(contentId, contentType, reason);

    await this.analyticsService.logEvent('content_flagged', {
      contentId,
      contentType,
      reason,
      timestamp: Date.now()
    });
  }

  private async loadUserConsents(): Promise<void> {
    // Load recent user consents from Firebase
    const consents = await this.firebaseService.getRecentUserConsents(100);
    
    consents.forEach(consent => {
      this.userConsents.set(consent.userId, consent);
    });
  }
}