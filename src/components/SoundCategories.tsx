import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Animated,
  Dimensions,
  Platform
} from 'react-native';
import { Sound } from '../types';

const { width } = Dimensions.get('window');

interface SoundCategoriesProps {
  onCategorySelect?: (category: string) => void;
  selectedCategory?: string;
  showTrending?: boolean;
  compact?: boolean;
}

export const SoundCategories: React.FC<SoundCategoriesProps> = ({
  onCategorySelect,
  selectedCategory,
  showTrending = true,
  compact = false
}) => {
  const [categories] = useState([
    { id: 'all', name: 'All', icon: '🎵', color: '#FFFFFF' },
    { id: 'tiktok_classics', name: 'TikTok', icon: '📱', color: '#FF0050' },
    { id: 'movie_quotes', name: 'Movies', icon: '🎬', color: '#FFD700' },
    { id: 'viral_memes', name: 'Memes', icon: '😂', color: '#00FF88' },
    { id: 'internet_culture', name: 'Internet', icon: '💻', color: '#0088FF' },
    { id: 'tv_shows', name: 'TV Shows', icon: '📺', color: '#FF8800' },
  ]);

  const [trendingAnim] = useState(new Animated.Value(0));

  useEffect(() => {
    if (showTrending) {
      startTrendingAnimation();
    }
  }, [showTrending]);

  const startTrendingAnimation = () => {
    Animated.loop(
      Animated.sequence([
        Animated.timing(trendingAnim, {
          toValue: 1,
          duration: 2000,
          easing: Animated.Easing.inOut(Animated.Easing.ease),
          useNativeDriver: true
        }),
        Animated.timing(trendingAnim, {
          toValue: 0,
          duration: 2000,
          easing: Animated.Easing.inOut(Animated.Easing.ease),
          useNativeDriver: true
        })
      ])
    ).start();
  };

  const handleCategorySelect = (categoryId: string) => {
    if (onCategorySelect) {
      onCategorySelect(categoryId);
    }
  };

  const renderCategory = (category: typeof categories[0], index: number) => {
    const isSelected = selectedCategory === category.id;
    const isTrending = category.id === 'trending';

    return (
      <TouchableOpacity
        key={category.id}
        style={[
          styles.categoryItem,
          compact && styles.compactCategoryItem,
          isSelected && styles.selectedCategory,
          isTrending && styles.trendingCategory
        ]}
        onPress={() => handleCategorySelect(category.id)}
        activeOpacity={0.8}
      >
        <View style={[
          styles.categoryIcon,
          compact && styles.compactIcon,
          { backgroundColor: isSelected ? category.color : 'rgba(255,255,255,0.1)' }
        ]}>
          <Text style={[
            styles.iconText,
            compact && styles.compactIconText
          ]}>
            {category.icon}
          </Text>
        </View>
        
        <Text style={[
          styles.categoryName,
          compact && styles.compactName,
          isSelected && styles.selectedName
        ]}>
          {category.name}
        </Text>
        
        {isTrending && (
          <Animated.View style={[
            styles.trendingIndicator,
            { opacity: trendingAnim }
          ]}>
            <Text style={styles.trendingText}>🔥</Text>
          </Animated.View>
        )}
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          compact && styles.compactScrollContent
        ]}
      >
        {categories.map(renderCategory)}
        
        {showTrending && (
          <TouchableOpacity
            style={[
              styles.categoryItem,
              compact && styles.compactCategoryItem,
              styles.trendingCategory
            ]}
            onPress={() => handleCategorySelect('trending')}
            activeOpacity={0.8}
          >
            <View style={[
              styles.categoryIcon,
              compact && styles.compactIcon,
              { backgroundColor: '#FF6B35' }
            ]}>
              <Text style={[
                styles.iconText,
                compact && styles.compactIconText
              ]}>
                🔥
              </Text>
            </View>
            
            <Text style={[
              styles.categoryName,
              compact && styles.compactName,
              styles.trendingName
            ]}>
              Trending
            </Text>
            
            <Animated.View style={[
              styles.trendingIndicator,
              { opacity: trendingAnim }
            ]}>
              <Text style={styles.trendingText}>HOT</Text>
            </Animated.View>
          </TouchableOpacity>
        )}
      </ScrollView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    paddingVertical: 16,
  },
  scrollContent: {
    paddingHorizontal: 20,
    alignItems: 'center',
  },
  compactScrollContent: {
    paddingHorizontal: 16,
  },
  categoryItem: {
    alignItems: 'center',
    marginRight: 16,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.05)',
    borderWidth: 1,
    borderColor: 'transparent',
    minWidth: 80,
  },
  compactCategoryItem: {
    marginRight: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
    minWidth: 60,
  },
  selectedCategory: {
    backgroundColor: 'rgba(255,255,255,0.1)',
    borderColor: '#FFFFFF',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 5,
  },
  trendingCategory: {
    backgroundColor: 'rgba(255,107,53,0.1)',
    borderColor: '#FF6B35',
  },
  categoryIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
  },
  compactIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    marginBottom: 6,
  },
  iconText: {
    fontSize: 24,
  },
  compactIconText: {
    fontSize: 18,
  },
  categoryName: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    textAlign: 'center',
  },
  compactName: {
    fontSize: 12,
  },
  selectedName: {
    color: '#FFFFFF',
    fontWeight: 'bold',
  },
  trendingName: {
    color: '#FF6B35',
    fontWeight: 'bold',
  },
  trendingIndicator: {
    position: 'absolute',
    top: -5,
    right: -5,
    backgroundColor: '#FF0050',
    borderRadius: 10,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  trendingText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
  },
});

// Advanced category filters
export class SoundFilters {
  static filterByCategory(sounds: Sound[], category: string): Sound[] {
    if (category === 'all') {
      return sounds;
    }
    return sounds.filter(sound => sound.category === category);
  }
  
  static filterByTrending(sounds: Sound[]): Sound[] {
    return sounds.filter(sound => (sound.trendScore || 0) > 0.5);
  }
  
  static filterByPopularity(sounds: Sound[]): Sound[] {
    return sounds.sort((a, b) => (b.useCount || 0) - (a.useCount || 0));
  }
  
  static filterByRecency(sounds: Sound[]): Sound[] {
    return sounds.sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
  
  static searchSounds(sounds: Sound[], query: string): Sound[] {
    const lowercaseQuery = query.toLowerCase();
    return sounds.filter(sound => 
      sound.title.toLowerCase().includes(lowercaseQuery) ||
      sound.category.toLowerCase().includes(lowercaseQuery) ||
      (sound.tags && sound.tags.some(tag => tag.toLowerCase().includes(lowercaseQuery)))
    );
  }
}

// Category analytics helper
export class CategoryAnalytics {
  static getCategoryStats(sounds: Sound[]) {
    const categoryStats: Record<string, number> = {};
    
    sounds.forEach(sound => {
      categoryStats[sound.category] = (categoryStats[sound.category] || 0) + 1;
    });
    
    return categoryStats;
  }
  
  static getMostPopularCategory(sounds: Sound[]): string {
    const stats = this.getCategoryStats(sounds);
    return Object.keys(stats).reduce((a, b) => stats[a] > stats[b] ? a : b);
  }
  
  static getTrendingCategories(sounds: Sound[]): string[] {
    const trendingSounds = sounds.filter(sound => (sound.trendScore || 0) > 0.3);
    const trendingStats = this.getCategoryStats(trendingSounds);
    
    return Object.keys(trendingStats)
      .sort((a, b) => trendingStats[b] - trendingStats[a])
      .slice(0, 3);
  }
}