import { I18nManager } from 'react-native';
import * as Localization from 'expo-localization';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { FirebaseService } from './FirebaseService';
import { AnalyticsService } from './AnalyticsService';

interface TranslationSet {
  [key: string]: string;
}

interface LanguagePack {
  code: string;
  name: string;
  nativeName: string;
  translations: TranslationSet;
  rtl: boolean;
  region: string;
}

interface LocalizedContent {
  trendingSounds: string[];
  featuredCategories: string[];
  sponsoredSounds: string[];
  culturalEvents?: string[];
  localCreators?: string[];
}

interface RegionalConfig {
  currency: string;
  dateFormat: string;
  timeFormat: string;
  numberFormat: string;
  decimalSeparator: string;
  thousandsSeparator: string;
  measurementSystem: 'metric' | 'imperial';
  firstDayOfWeek: number;
  timezone: string;
}

export class LocalizationService {
  private firebaseService: FirebaseService;
  private analyticsService: AnalyticsService;
  private currentLanguage: string;
  private languagePacks: Map<string, LanguagePack> = new Map();
  private currentRegion: string;
  private regionalConfig: Map<string, RegionalConfig> = new Map();

  constructor(
    firebaseService: FirebaseService,
    analyticsService: AnalyticsService
  ) {
    this.firebaseService = firebaseService;
    this.analyticsService = analyticsService;
    this.currentLanguage = Localization.locale;
    this.currentRegion = Localization.region || 'US';
  }

  async initialize(): Promise<void> {
    // Load language packs
    await this.loadLanguagePacks();
    
    // Load regional configurations
    await this.loadRegionalConfigs();
    
    // Set initial language
    await this.setLanguage(this.currentLanguage);
    
    // Set initial region
    await this.setRegion(this.currentRegion);

    await this.analyticsService.logEvent('localization_initialized', {
      language: this.currentLanguage,
      region: this.currentRegion,
      timestamp: Date.now()
    });
  }

  private async loadLanguagePacks(): Promise<void> {
    // Load available language packs from Firebase
    const packs = await this.firebaseService.getLanguagePacks();
    
    packs.forEach(pack => {
      this.languagePacks.set(pack.code, pack);
    });

    // Load default English pack if not exists
    if (!this.languagePacks.has('en')) {
      const englishPack = await this.createDefaultEnglishPack();
      this.languagePacks.set('en', englishPack);
    }
  }

  private async loadRegionalConfigs(): Promise<void> {
    // Load regional configurations from Firebase
    const configs = await this.firebaseService.getRegionalConfigs();
    
    configs.forEach(config => {
      this.regionalConfig.set(config.region, config);
    });

    // Add default configurations for major regions
    this.addDefaultRegionalConfigs();
  }

  private addDefaultRegionalConfigs(): void {
    // US Configuration
    this.regionalConfig.set('US', {
      currency: 'USD',
      dateFormat: 'MM/DD/YYYY',
      timeFormat: '12h',
      numberFormat: '#,##0.##',
      decimalSeparator: '.',
      thousandsSeparator: ',',
      measurementSystem: 'imperial',
      firstDayOfWeek: 0, // Sunday
      timezone: 'America/New_York'
    });

    // UK Configuration
    this.regionalConfig.set('GB', {
      currency: 'GBP',
      dateFormat: 'DD/MM/YYYY',
      timeFormat: '24h',
      numberFormat: '#,##0.##',
      decimalSeparator: '.',
      thousandsSeparator: ',',
      measurementSystem: 'metric',
      firstDayOfWeek: 1, // Monday
      timezone: 'Europe/London'
    });

    // EU Configuration
    this.regionalConfig.set('EU', {
      currency: 'EUR',
      dateFormat: 'DD/MM/YYYY',
      timeFormat: '24h',
      numberFormat: '#,##0.##',
      decimalSeparator: ',',
      thousandsSeparator: '.',
      measurementSystem: 'metric',
      firstDayOfWeek: 1, // Monday
      timezone: 'Europe/Paris'
    });

    // Japan Configuration
    this.regionalConfig.set('JP', {
      currency: 'JPY',
      dateFormat: 'YYYY/MM/DD',
      timeFormat: '24h',
      numberFormat: '#,##0.##',
      decimalSeparator: '.',
      thousandsSeparator: ',',
      measurementSystem: 'metric',
      firstDayOfWeek: 0, // Sunday
      timezone: 'Asia/Tokyo'
    });
  }

  private async createDefaultEnglishPack(): Promise<LanguagePack> {
    return {
      code: 'en',
      name: 'English',
      nativeName: 'English',
      rtl: false,
      region: 'US',
      translations: {
        'app.name': 'ClipTap',
        'app.tagline': 'Instant Sound Bites',
        'tap.to.play': 'Tap to Play',
        'share.sound': 'Share Sound',
        'trending.sounds': 'Trending Sounds',
        'sound.categories': 'Categories',
        'pro.subscription': 'Pro Kit',
        'creator.upload': 'Upload Sound',
        'settings.language': 'Language',
        'settings.region': 'Region',
        'search.sounds': 'Search Sounds',
        'no.sounds.found': 'No sounds found',
        'loading.sounds': 'Loading sounds...',
        'error.loading': 'Error loading sounds',
        'try.again': 'Try Again',
        'sound.playing': 'Playing',
        'sound.paused': 'Paused',
        'download.pro': 'Download with Pro',
        'subscribe.pro': 'Get Pro Kit',
        'viral.coefficient': 'Viral Score',
        'sounds.shared': 'Sounds Shared',
        'friends.joined': 'Friends Joined',
        'clip.of.hour': 'Clip of the Hour',
        'discover.new': 'Discover New Sounds',
        'create.remix': 'Create Remix',
        'add.to.favorites': 'Add to Favorites',
        'remove.from.favorites': 'Remove from Favorites',
        'share.to.social': 'Share to Social Media',
        'copy.link': 'Copy Link',
        'qr.code': 'QR Code',
        'report.sound': 'Report Sound',
        'block.creator': 'Block Creator',
        'terms.of.service': 'Terms of Service',
        'privacy.policy': 'Privacy Policy',
        'contact.support': 'Contact Support',
        'about.app': 'About ClipTap',
        'version': 'Version',
        'logout': 'Logout',
        'delete.account': 'Delete Account',
        'confirm.delete': 'Are you sure you want to delete your account?',
        'yes.delete': 'Yes, Delete',
        'cancel': 'Cancel',
        'save': 'Save',
        'edit': 'Edit',
        'delete': 'Delete',
        'upload.sound': 'Upload Sound',
        'select.file': 'Select Audio File',
        'sound.title': 'Sound Title',
        'sound.description': 'Description',
        'sound.tags': 'Tags',
        'sound.category': 'Category',
        'allow.remix': 'Allow Others to Remix',
        'publish.sound': 'Publish Sound',
        'sound.uploaded': 'Sound Uploaded Successfully',
        'upload.failed': 'Upload Failed',
        'processing.sound': 'Processing Sound...',
        'sound.processed': 'Sound Ready',
        'my.sounds': 'My Sounds',
        'creator.dashboard': 'Creator Dashboard',
        'total.earnings': 'Total Earnings',
        'monthly.earnings': 'Monthly Earnings',
        'total.plays': 'Total Plays',
        'followers': 'Followers',
        'trending.rank': 'Trending Rank',
        'api.access': 'API Access',
        'generate.api.key': 'Generate API Key',
        'api.documentation': 'API Documentation',
        'rate.limits': 'Rate Limits',
        'usage.analytics': 'Usage Analytics',
        'webhooks': 'Webhooks'
      }
    };
  }

  async setLanguage(languageCode: string): Promise<void> {
    const pack = this.languagePacks.get(languageCode);
    
    if (!pack) {
      console.warn(`Language pack not found for: ${languageCode}`);
      return;
    }

    this.currentLanguage = languageCode;
    
    // Set RTL layout if needed
    if (pack.rtl !== I18nManager.isRTL) {
      I18nManager.allowRTL(pack.rtl);
      I18nManager.forceRTL(pack.rtl);
    }

    // Save preference
    await AsyncStorage.setItem('preferred_language', languageCode);

    await this.analyticsService.logEvent('language_changed', {
      language: languageCode,
      timestamp: Date.now()
    });
  }

  async setRegion(regionCode: string): Promise<void> {
    this.currentRegion = regionCode;
    
    // Save preference
    await AsyncStorage.setItem('preferred_region', regionCode);

    await this.analyticsService.logEvent('region_changed', {
      region: regionCode,
      timestamp: Date.now()
    });
  }

  translate(key: string, params: { [key: string]: string | number } = {}): string {
    const pack = this.languagePacks.get(this.currentLanguage);
    
    if (!pack) {
      return key;
    }

    let translation = pack.translations[key] || key;

    // Replace parameters
    Object.keys(params).forEach(param => {
      translation = translation.replace(`{${param}}`, String(params[param]));
    });

    return translation;
  }

  getCurrentLanguage(): string {
    return this.currentLanguage;
  }

  getCurrentRegion(): string {
    return this.currentRegion;
  }

  getAvailableLanguages(): Array<{ code: string; name: string; nativeName: string }> {
    return Array.from(this.languagePacks.values()).map(pack => ({
      code: pack.code,
      name: pack.name,
      nativeName: pack.nativeName
    }));
  }

  getRegionalConfig(): RegionalConfig {
    return this.regionalConfig.get(this.currentRegion) || this.regionalConfig.get('US')!;
  }

  formatCurrency(amount: number, currency?: string): string {
    const config = this.getRegionalConfig();
    const currencyCode = currency || config.currency;
    
    return new Intl.NumberFormat(this.currentLanguage, {
      style: 'currency',
      currency: currencyCode
    }).format(amount);
  }

  formatDate(date: Date): string {
    const config = this.getRegionalConfig();
    
    return new Intl.DateTimeFormat(this.currentLanguage, {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(date);
  }

  formatNumber(number: number): string {
    const config = this.getRegionalConfig();
    
    return new Intl.NumberFormat(this.currentLanguage).format(number);
  }

  async getLocalizedContent(): Promise<LocalizedContent> {
    // Get content specific to user's region and language
    const content = await this.firebaseService.getLocalizedContent(
      this.currentLanguage,
      this.currentRegion
    );

    return {
      trendingSounds: content.trendingSounds || [],
      featuredCategories: content.featuredCategories || [],
      sponsoredSounds: content.sponsoredSounds || [],
      culturalEvents: content.culturalEvents,
      localCreators: content.localCreators
    };
  }

  async getCulturalEvents(): Promise<any[]> {
    // Get current cultural events for the user's region
    const events = await this.firebaseService.getCulturalEvents(this.currentRegion);
    
    return events.map(event => ({
      ...event,
      localizedTitle: this.translate(`event.${event.code}.title`),
      localizedDescription: this.translate(`event.${event.code}.description`)
    }));
  }

  async getLocalCreators(): Promise<any[]> {
    // Get popular creators from the user's region
    return await this.firebaseService.getLocalCreators(this.currentRegion);
  }

  isRTL(): boolean {
    const pack = this.languagePacks.get(this.currentLanguage);
    return pack?.rtl || false;
  }

  async detectAndSetLanguage(): Promise<void> {
    const deviceLanguage = Localization.locale;
    const languageCode = deviceLanguage.split('-')[0];
    
    if (this.languagePacks.has(languageCode)) {
      await this.setLanguage(languageCode);
    } else {
      // Fall back to English
      await this.setLanguage('en');
    }
  }

  async detectAndSetRegion(): Promise<void> {
    const deviceRegion = Localization.region || 'US';
    
    if (this.regionalConfig.has(deviceRegion)) {
      await this.setRegion(deviceRegion);
    } else {
      // Fall back to US
      await this.setRegion('US');
    }
  }

  async addCustomLanguagePack(pack: LanguagePack): Promise<void> {
    this.languagePacks.set(pack.code, pack);
    
    // Save to Firebase
    await this.firebaseService.saveLanguagePack(pack);

    await this.analyticsService.logEvent('custom_language_pack_added', {
      language: pack.code,
      timestamp: Date.now()
    });
  }

  async updateTranslations(languageCode: string, translations: TranslationSet): Promise<void> {
    const pack = this.languagePacks.get(languageCode);
    
    if (pack) {
      pack.translations = { ...pack.translations, ...translations };
      
      // Save to Firebase
      await this.firebaseService.saveLanguagePack(pack);

      await this.analyticsService.logEvent('translations_updated', {
        language: languageCode,
        translationCount: Object.keys(translations).length,
        timestamp: Date.now()
      });
    }
  }

  getTranslationKey(text: string): string | null {
    // Find translation key for given text
    const pack = this.languagePacks.get(this.currentLanguage);
    
    if (!pack) {
      return null;
    }

    for (const [key, translation] of Object.entries(pack.translations)) {
      if (translation === text) {
        return key;
      }
    }

    return null;
  }

  async exportTranslations(languageCode: string): Promise<TranslationSet> {
    const pack = this.languagePacks.get(languageCode);
    
    if (!pack) {
      return {};
    }

    return pack.translations;
  }

  async importTranslations(languageCode: string, translations: TranslationSet): Promise<void> {
    let pack = this.languagePacks.get(languageCode);
    
    if (!pack) {
      // Create new language pack
      pack = {
        code: languageCode,
        name: languageCode,
        nativeName: languageCode,
        rtl: false,
        region: 'US',
        translations: {}
      };
    }

    pack.translations = translations;
    this.languagePacks.set(languageCode, pack);
    
    // Save to Firebase
    await this.firebaseService.saveLanguagePack(pack);

    await this.analyticsService.logEvent('translations_imported', {
      language: languageCode,
      translationCount: Object.keys(translations).length,
      timestamp: Date.now()
    });
  }
}