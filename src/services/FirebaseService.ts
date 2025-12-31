import firestore from '@react-native-firebase/firestore';
import storage from '@react-native-firebase/storage';
import { Sound, TrendingData, SponsoredSound, UserAction } from '../types';
import { DeviceInfo } from '../utils/DeviceInfo';

export class FirebaseService {
  private db: any;
  private storage: any;
  private deviceId: string;

  constructor() {
    this.db = firestore();
    this.storage = storage();
    this.deviceId = DeviceInfo.getUniqueId();
  }

  async getTrendingSounds(limit: number = 10): Promise<Sound[]> {
    try {
      const now = new Date();
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);

      // Get trending data for current hour
      const trendingSnapshot = await this.db
        .collection('trending')
        .where('hour_timestamp', '>=', oneHourAgo.getTime())
        .orderBy('hour_timestamp', 'desc')
        .limit(1)
        .get();

      let soundIds: string[] = [];

      if (!trendingSnapshot.empty) {
        const trendingData = trendingSnapshot.docs[0].data() as TrendingData;
        soundIds = trendingData.sound_ids_array || [];
      }

      if (soundIds.length === 0) {
        // Fallback to most used sounds
        const soundsSnapshot = await this.db
          .collection('sounds')
          .orderBy('use_count', 'desc')
          .limit(limit)
          .get();

        return soundsSnapshot.docs.map(doc => ({
          id: doc.id,
          ...doc.data(),
          createdAt: doc.data().created_at?.toDate() || new Date(),
        } as Sound));
      }

      // Get sound details for trending sounds
      const sounds: Sound[] = [];
      for (const soundId of soundIds.slice(0, limit)) {
        const sound = await this.getSoundById(soundId);
        if (sound) sounds.push(sound);
      }

      return sounds;
    } catch (error) {
      console.error('Get trending sounds failed:', error);
      return [];
    }
  }

  async getSoundById(id: string): Promise<Sound | null> {
    try {
      const doc = await this.db.collection('sounds').doc(id).get();
      
      if (doc.exists) {
        return {
          id: doc.id,
          ...doc.data(),
          createdAt: doc.data().created_at?.toDate() || new Date(),
        } as Sound;
      }
      
      return null;
    } catch (error) {
      console.error(`Get sound by ID ${id} failed:`, error);
      return null;
    }
  }

  async getRandomSound(): Promise<Sound | null> {
    try {
      // Get total count of sounds
      const countSnapshot = await this.db.collection('sounds').count().get();
      const totalCount = countSnapshot.data().count;

      if (totalCount === 0) return null;

      // Generate random offset
      const randomOffset = Math.floor(Math.random() * totalCount);

      // Get random sound
      const snapshot = await this.db
        .collection('sounds')
        .limit(1)
        .offset(randomOffset)
        .get();

      if (!snapshot.empty) {
        const doc = snapshot.docs[0];
        return {
          id: doc.id,
          ...doc.data(),
          createdAt: doc.data().created_at?.toDate() || new Date(),
        } as Sound;
      }

      return null;
    } catch (error) {
      console.error('Get random sound failed:', error);
      return null;
    }
  }

  async getActiveSponsoredSound(): Promise<Sound | null> {
    try {
      const now = new Date();
      
      const sponsoredSnapshot = await this.db
        .collection('sponsored')
        .where('start_date', '<=', now)
        .where('end_date', '>=', now)
        .orderBy('priority', 'desc')
        .limit(1)
        .get();

      if (!sponsoredSnapshot.empty) {
        const sponsoredData = sponsoredSnapshot.docs[0].data() as any;
        return this.getSoundById(sponsoredData.sound_id);
      }

      return null;
    } catch (error) {
      console.error('Get active sponsored sound failed:', error);
      return null;
    }
  }

  async incrementPlayCount(soundId: string): Promise<void> {
    try {
      const soundRef = this.db.collection('sounds').doc(soundId);
      
      await soundRef.update({
        use_count: firestore.FieldValue.increment(1),
        trend_score: firestore.FieldValue.increment(0.1),
        last_used: firestore.FieldValue.serverTimestamp(),
      });
    } catch (error) {
      console.error(`Increment play count for ${soundId} failed:`, error);
    }
  }

  async incrementShareCount(soundId: string, shareType: string): Promise<void> {
    try {
      const soundRef = this.db.collection('sounds').doc(soundId);
      
      await soundRef.update({
        share_count: firestore.FieldValue.increment(1),
        trend_score: firestore.FieldValue.increment(0.4), // 40% weight for shares
        [`share_types.${shareType}`]: firestore.FieldValue.increment(1),
      });
    } catch (error) {
      console.error(`Increment share count for ${soundId} failed:`, error);
    }
  }

  async incrementSaveCount(soundId: string): Promise<void> {
    try {
      const soundRef = this.db.collection('sounds').doc(soundId);
      
      await soundRef.update({
        save_count: firestore.FieldValue.increment(1),
        trend_score: firestore.FieldValue.increment(0.2), // 20% weight for saves
      });
    } catch (error) {
      console.error(`Increment save count for ${soundId} failed:`, error);
    }
  }

  async incrementRemixCount(soundId: string): Promise<void> {
    try {
      const soundRef = this.db.collection('sounds').doc(soundId);
      
      await soundRef.update({
        remix_count: firestore.FieldValue.increment(1),
        trend_score: firestore.FieldValue.increment(0.3), // 30% weight for remixes
      });
    } catch (error) {
      console.error(`Increment remix count for ${soundId} failed:`, error);
    }
  }

  async logUserAction(action: Omit<UserAction, 'deviceId'>): Promise<void> {
    try {
      await this.db.collection('user_actions').add({
        ...action,
        device_id: this.deviceId,
        timestamp: firestore.FieldValue.serverTimestamp(),
      });
    } catch (error) {
      console.error('Log user action failed:', error);
    }
  }

  async updateTrendingAlgorithm(): Promise<void> {
    try {
      const now = new Date();
      const hourTimestamp = Math.floor(now.getTime() / (1000 * 60 * 60)) * (1000 * 60 * 60);

      // Get top sounds from the last hour
      const oneHourAgo = new Date(now.getTime() - 60 * 60 * 1000);
      
      const topSounds = await this.db
        .collection('sounds')
        .where('last_used', '>=', oneHourAgo)
        .orderBy('trend_score', 'desc')
        .limit(100)
        .get();

      const soundIds = topSounds.docs.map(doc => doc.id);

      // Update trending collection
      await this.db.collection('trending').doc(hourTimestamp.toString()).set({
        hour_timestamp: hourTimestamp,
        sound_ids_array: soundIds,
        updated_at: firestore.FieldValue.serverTimestamp(),
      });

      // Reset trend scores for next hour (keep some momentum)
      for (const doc of topSounds.docs) {
        const currentScore = doc.data().trend_score || 0;
        const newScore = currentScore * 0.1; // Keep 10% momentum
        
        await doc.ref.update({
          trend_score: newScore,
        });
      }
    } catch (error) {
      console.error('Update trending algorithm failed:', error);
    }
  }

  async getAudioDownloadUrl(path: string): Promise<string> {
    try {
      const ref = this.storage.ref(path);
      return await ref.getDownloadURL();
    } catch (error) {
      console.error('Get audio download URL failed:', error);
      throw error;
    }
  }

  // Admin functions (would typically be in Cloud Functions)
  async addSound(sound: Omit<Sound, 'id'>): Promise<string> {
    try {
      const docRef = await this.db.collection('sounds').add({
        ...sound,
        created_at: firestore.FieldValue.serverTimestamp(),
        use_count: 0,
        share_count: 0,
        save_count: 0,
        remix_count: 0,
        trend_score: 0,
      });

      return docRef.id;
    } catch (error) {
      console.error('Add sound failed:', error);
      throw error;
    }
  }
}