import { Platform } from 'react-native';
import Purchases, { 
  PurchasesOffering, 
  PurchasesPackage,
  CustomerInfo,
  PurchasesError
} from 'react-native-purchases';
import { ProFeatures, Sound } from '../types';
import { FirebaseService } from './FirebaseService';
import { Analytics } from './Analytics';
import { DeviceInfo } from '../utils/DeviceInfo';

export interface ProSubscriptionConfig {
  apiKey: string;
  appUserID?: string;
  observerMode: boolean;
  usesStoreKit2IfAvailable: boolean;
}

export interface ProPricing {
  monthly: {
    price: string;
    priceString: string;
    currency: string;
  };
  yearly: {
    price: string;
    priceString: string;
    currency: string;
  };
}

export class ProSubscriptionService {
  private static instance: ProSubscriptionService;
  private firebaseService: FirebaseService;
  private analytics: Analytics;
  private customerInfo: CustomerInfo | null = null;
  private isInitialized = false;

  private constructor() {
    this.firebaseService = new FirebaseService();
    this.analytics = new Analytics();
  }

  static getInstance(): ProSubscriptionService {
    if (!ProSubscriptionService.instance) {
      ProSubscriptionService.instance = new ProSubscriptionService();
    }
    return ProSubscriptionService.instance;
  }

  async initialize(config: ProSubscriptionConfig): Promise<void> {
    try {
      console.log('ProSubscriptionService: Initializing RevenueCat...');
      
      // Configure RevenueCat
      if (Platform.OS === 'ios') {
        await Purchases.configure({
          apiKey: config.apiKey,
          appUserID: config.appUserID,
          observerMode: config.observerMode,
          usesStoreKit2IfAvailable: config.usesStoreKit2IfAvailable
        });
      } else {
        await Purchases.configure({
          apiKey: config.apiKey,
          appUserID: config.appUserID,
          observerMode: config.observerMode
        });
      }

      // Set up listener for customer info updates
      this.setupCustomerInfoListener();
      
      // Load existing customer info
      await this.loadCustomerInfo();
      
      this.isInitialized = true;
      console.log('ProSubscriptionService: Initialization complete');
      
    } catch (error) {
      console.error('ProSubscriptionService: Initialization failed:', error);
      throw error;
    }
  }

  private setupCustomerInfoListener(): void {
    Purchases.addCustomerInfoUpdateListener((customerInfo) => {
      this.customerInfo = customerInfo;
      this.handleCustomerInfoUpdate(customerInfo);
    });
  }

  private async handleCustomerInfoUpdate(customerInfo: CustomerInfo): Promise<void> {
    try {
      const deviceId = DeviceInfo.getUniqueId();
      
      // Check if user has active subscription
      const hasPro = this.hasProSubscription(customerInfo);
      
      // Update Firebase with subscription status
      await this.firebaseService.updateUserSubscriptionStatus(deviceId, {
        hasPro,
        expirationDate: this.getExpirationDate(customerInfo),
        originalPurchaseDate: customerInfo.originalPurchaseDate,
        latestExpirationDate: customerInfo.latestExpirationDate
      });
      
      // Track subscription status change
      await this.analytics.trackEvent('subscription_status_updated', {
        deviceId,
        hasPro,
        activeSubscriptions: customerInfo.activeSubscriptions,
        allExpirationDates: Object.keys(customerInfo.allExpirationDates)
      });
      
    } catch (error) {
      console.error('ProSubscriptionService: Handle customer info update failed:', error);
    }
  }

  private async loadCustomerInfo(): Promise<void> {
    try {
      this.customerInfo = await Purchases.getCustomerInfo();
    } catch (error) {
      console.log('No existing customer info found');
      this.customerInfo = null;
    }
  }

  /**
   * Get Pro subscription offerings
   */
  async getOfferings(): Promise<PurchasesOffering | null> {
    try {
      const offerings = await Purchases.getOfferings();
      return offerings.current || null;
    } catch (error) {
      console.error('ProSubscriptionService: Get offerings failed:', error);
      return null;
    }
  }

  /**
   * Purchase Pro subscription
   */
  async purchasePro(packageToPurchase: PurchasesPackage): Promise<{ success: boolean; error?: string }> {
    try {
      if (!this.isInitialized) {
        throw new Error('ProSubscriptionService not initialized');
      }

      const purchaseResult = await Purchases.purchasePackage(packageToPurchase);
      
      // Track successful purchase
      await this.analytics.trackEvent('pro_purchase_completed', {
        productIdentifier: packageToPurchase.product.identifier,
        price: packageToPurchase.product.price,
        currency: packageToPurchase.product.currencyCode,
        deviceId: DeviceInfo.getUniqueId()
      });

      // Update Firebase with purchase
      await this.firebaseService.recordProPurchase({
        productIdentifier: packageToPurchase.product.identifier,
        price: packageToPurchase.product.price,
        currency: packageToPurchase.product.currencyCode,
        purchaseDate: new Date(),
        deviceId: DeviceInfo.getUniqueId()
      });

      return { success: true };
      
    } catch (error: any) {
      console.error('ProSubscriptionService: Purchase failed:', error);
      
      // Track failed purchase
      await this.analytics.trackEvent('pro_purchase_failed', {
        error: error.message,
        userCancelled: error.userCancelled || false,
        deviceId: DeviceInfo.getUniqueId()
      });

      return { 
        success: false, 
        error: error.userCancelled ? 'Purchase cancelled' : error.message 
      };
    }
  }

  /**
   * Restore purchases
   */
  async restorePurchases(): Promise<{ success: boolean; error?: string }> {
    try {
      const customerInfo = await Purchases.restorePurchases();
      
      await this.analytics.trackEvent('pro_restore_completed', {
        deviceId: DeviceInfo.getUniqueId(),
        restoredTransactions: customerInfo.allExpirationDates
      });

      return { success: true };
      
    } catch (error: any) {
      console.error('ProSubscriptionService: Restore purchases failed:', error);
      
      return { 
        success: false, 
        error: error.message 
      };
    }
  }

  /**
   * Check if user has Pro subscription
   */
  hasProSubscription(customerInfo?: CustomerInfo): boolean {
    const info = customerInfo || this.customerInfo;
    if (!info) return false;

    // Check for active Pro subscription
    const proEntitlements = ['pro', 'premium', 'clip_tap_pro'];
    
    for (const entitlement of proEntitlements) {
      if (info.entitlements.active[entitlement]) {
        return true;
      }
    }

    // Fallback: check active subscriptions
    const activeSubs = Object.keys(info.activeSubscriptions);
    return activeSubs.length > 0;
  }

  /**
   * Get Pro features for current user
   */
  getProFeatures(): ProFeatures {
    const hasPro = this.hasProSubscription();
    
    return {
      removeAds: hasPro,
      unlimitedDownloads: hasPro,
      earlyAccess: hasPro,
      customWatermarks: hasPro,
      priorityRequests: hasPro
    };
  }

  /**
   * Get subscription expiration date
   */
  getExpirationDate(customerInfo?: CustomerInfo): Date | null {
    const info = customerInfo || this.customerInfo;
    if (!info) return null;

    // Get the latest expiration date
    const allExpirations = Object.values(info.allExpirationDates).flat();
    if (allExpirations.length === 0) return null;

    return new Date(Math.max(...allExpirations.map(date => date.getTime())));
  }

  /**
   * Get Pro pricing information
   */
  async getProPricing(): Promise<ProPricing | null> {
    try {
      const offerings = await this.getOfferings();
      
      if (!offerings) {
        return null;
      }

      const monthlyPackage = offerings.availablePackages.find(
        pkg => pkg.product.identifier.includes('monthly')
      );
      
      const yearlyPackage = offerings.availablePackages.find(
        pkg => pkg.product.identifier.includes('yearly')
      );

      const pricing: ProPricing = {
        monthly: {
          price: monthlyPackage?.product.priceString || '$2.99',
          priceString: monthlyPackage?.product.priceString || '$2.99',
          currency: monthlyPackage?.product.currencyCode || 'USD'
        },
        yearly: {
          price: yearlyPackage?.product.priceString || '$29.99',
          priceString: yearlyPackage?.product.priceString || '$29.99',
          currency: yearlyPackage?.product.currencyCode || 'USD'
        }
      };

      return pricing;
      
    } catch (error) {
      console.error('ProSubscriptionService: Get Pro pricing failed:', error);
      return null;
    }
  }

  /**
   * Get Pro subscription management URL
   */
  async getManagementURL(): Promise<string | null> {
    try {
      return await Purchases.getCustomerInfo().then(info => {
        // Return platform-specific management URL
        if (Platform.OS === 'ios') {
          return 'https://apps.apple.com/account/subscriptions';
        } else {
          return 'https://play.google.com/store/account/subscriptions';
        }
      });
    } catch (error) {
      console.error('ProSubscriptionService: Get management URL failed:', error);
      return null;
    }
  }

  /**
   * Apply Pro benefits to sound (remove ads, add features)
   */
  applyProBenefits(sound: Sound): Sound {
    const hasPro = this.hasProSubscription();
    
    if (hasPro) {
      // Remove sponsored flag for Pro users
      sound.isSponsored = false;
      
      // Add Pro-exclusive metadata
      sound.proExclusive = true;
      sound.downloadEnabled = true;
      sound.customWatermark = true;
    }
    
    return sound;
  }

  /**
   * Check if user can download sounds (Pro feature)
   */
  canDownload(): boolean {
    return this.hasProSubscription();
  }

  /**
   * Check if user has early access (Pro feature)
   */
  hasEarlyAccess(): boolean {
    return this.hasProSubscription();
  }

  /**
   * Check if user can use custom watermarks (Pro feature)
   */
  canUseCustomWatermarks(): boolean {
    return this.hasProSubscription();
  }

  /**
   * Get Pro subscription analytics
   */
  async getProAnalytics(dateRange: { start: Date; end: Date }): Promise<any> {
    try {
      const analytics = await this.firebaseService.getProSubscriptionAnalytics(dateRange);
      
      return {
        totalSubscriptions: analytics.totalSubscriptions || 0,
        monthlySubscriptions: analytics.monthlySubscriptions || 0,
        yearlySubscriptions: analytics.yearlySubscriptions || 0,
        conversionRate: analytics.conversionRate || 0,
        churnRate: analytics.churnRate || 0,
        monthlyRecurringRevenue: analytics.monthlyRecurringRevenue || 0,
        annualRecurringRevenue: analytics.annualRecurringRevenue || 0,
        averageRevenuePerUser: analytics.averageRevenuePerUser || 0,
        dateRange
      };
      
    } catch (error) {
      console.error('ProSubscriptionService: Get Pro analytics failed:', error);
      return {
        totalSubscriptions: 0,
        monthlySubscriptions: 0,
        yearlySubscriptions: 0,
        conversionRate: 0,
        churnRate: 0,
        monthlyRecurringRevenue: 0,
        annualRecurringRevenue: 0,
        averageRevenuePerUser: 0,
        dateRange
      };
    }
  }

  /**
   * Track Pro feature usage
   */
  async trackProFeatureUsage(feature: string, soundId?: string): Promise<void> {
    try {
      await this.analytics.trackEvent('pro_feature_used', {
        feature,
        soundId,
        hasPro: this.hasProSubscription(),
        deviceId: DeviceInfo.getUniqueId()
      });
      
    } catch (error) {
      console.error('ProSubscriptionService: Track Pro feature usage failed:', error);
    }
  }

  /**
   * Present Pro paywall
   */
  async presentProPaywall(context: string): Promise<void> {
    try {
      await this.analytics.trackEvent('pro_paywall_shown', {
        context,
        hasPro: this.hasProSubscription(),
        deviceId: DeviceInfo.getUniqueId()
      });
      
      // In a real app, you would show a custom paywall UI
      // or use RevenueCat's paywall component
      
    } catch (error) {
      console.error('ProSubscriptionService: Present Pro paywall failed:', error);
    }
  }

  /**
   * Get Pro subscription promotional offers
   */
  async getPromotionalOffers(): Promise<any[]> {
    try {
      const offerings = await this.getOfferings();
      
      if (!offerings) {
        return [];
      }

      // Filter for promotional offers
      const promotionalOffers = offerings.availablePackages.filter(pkg => 
        pkg.product.identifier.includes('promo') ||
        pkg.product.identifier.includes('discount') ||
        pkg.product.identifier.includes('trial')
      );

      return promotionalOffers;
      
    } catch (error) {
      console.error('ProSubscriptionService: Get promotional offers failed:', error);
      return [];
    }
  }

  /**
   * Apply promotional offer
   */
  async applyPromotionalOffer(offerPackage: PurchasesPackage): Promise<{ success: boolean; error?: string }> {
    try {
      // Track promotional offer application
      await this.analytics.trackEvent('promotional_offer_applied', {
        productIdentifier: offerPackage.product.identifier,
        price: offerPackage.product.price,
        deviceId: DeviceInfo.getUniqueId()
      });

      // Purchase the promotional offer
      return await this.purchasePro(offerPackage);
      
    } catch (error: any) {
      console.error('ProSubscriptionService: Apply promotional offer failed:', error);
      return { success: false, error: error.message };
    }
  }

  /**
   * Get Pro subscription eligibility (for trials)
   */
  async getProEligibility(): Promise<{ eligible: boolean; reason?: string }> {
    try {
      const customerInfo = await Purchases.getCustomerInfo();
      
      // Check if user has had Pro before
      const hasHadPro = this.hasProSubscription(customerInfo);
      
      if (hasHadPro) {
        return { 
          eligible: false, 
          reason: 'User has previously had Pro subscription' 
        };
      }
      
      return { eligible: true };
      
    } catch (error) {
      console.error('ProSubscriptionService: Get Pro eligibility failed:', error);
      return { eligible: false, reason: 'Unable to determine eligibility' };
    }
  }

  /**
   * Cleanup function
   */
  cleanup(): void {
    // Remove listeners if any
    // RevenueCat manages its own listeners
  }
}

// Pro subscription analytics helper
export class ProSubscriptionAnalytics {
  static async trackConversionFunnel(
    stage: 'impression' | 'click' | 'purchase' | 'cancel',
    context: string,
    revenue?: number
  ): Promise<void> {
    console.log(`Pro conversion funnel: ${stage} in ${context}`);
    
    // In a real app, this would send to analytics service
    // with detailed funnel tracking
  }
  
  static async trackRevenue(revenue: number, currency: string = 'USD'): Promise<void> {
    console.log(`Pro revenue: $${revenue} ${currency}`);
    
    // Track revenue for business intelligence
    // This would integrate with revenue tracking systems
  }
  
  static calculateLifetimeValue(
    monthlyPrice: number,
    averageSubscriptionLengthMonths: number,
    churnRate: number
  ): number {
    // LTV = Monthly Price × (1 / Churn Rate)
    // But adjusted for average subscription length
    const theoreticalLTV = monthlyPrice * (1 / churnRate);
    const adjustedLTV = Math.min(theoreticalLTV, monthlyPrice * averageSubscriptionLengthMonths);
    
    return adjustedLTV;
  }
}

// Pro subscription UI helper
export class ProSubscriptionUI {
  static getProBenefits(): string[] {
    return [
      'Remove all ads',
      'Unlimited downloads',
      'Early access to new sounds',
      'Custom watermarks on shares',
      'Priority sound requests',
      'HD audio quality',
      'Advanced analytics'
    ];
  }
  
  static getProPricingText(pricing: ProPricing): string {
    return `Monthly: ${pricing.monthly.priceString}/month\nYearly: ${pricing.yearly.priceString}/year (Save 20%)`;
  }
  
  static formatPrice(price: number, currency: string): string {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency
    }).format(price);
  }
}