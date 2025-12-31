# ClipTap - Viral Sound Bite Sharing App

A mobile application designed for instant sound bite sharing with viral mechanics at its core.

## Features

### Core MVP
- **Single-tap audio playback** - Tap the giant button to play trending sounds
- **Pre-caching system** - Sounds are cached in the background for instant playback
- **Share functionality** - Generate and share videos with animated waveforms and QR codes
- **Anonymous usage** - No login required for first 10 uses

### Viral Loop
- **Trending algorithm** - Sounds ranked by shares (40%), remixes (30%), saves (20%), and recency (10%)
- **Social sharing** - Auto-generated vertical videos optimized for social media
- **QR code integration** - Easy app downloads through shared content

### Monetization
- **Sponsored sounds** - Featured sounds with yellow "FEATURED" badge
- **Pro subscription** - $2.99/month for ad-free experience and premium features

## Tech Stack

- **Frontend**: React Native 0.73.0
- **Backend**: Firebase Firestore
- **Storage**: Cloudflare R2
- **Audio Processing**: FFmpeg
- **Analytics**: Firebase Analytics
- **Payments**: RevenueCat (for Pro subscriptions)

## Development Setup

### Prerequisites
- Node.js >= 18
- React Native development environment
- Firebase project setup

### Installation

1. Clone the repository
```bash
git clone <repository-url>
cd cliptap
```

2. Install dependencies
```bash
npm install
```

3. Set up Firebase
- Add `google-services.json` to `android/app/`
- Add `GoogleService-Info.plist` to `ios/`

4. Run the app
```bash
# iOS
npx react-native run-ios

# Android
npx react-native run-android
```

## Project Structure

```
src/
├── components/     # Reusable UI components
├── services/       # Business logic and API calls
│   ├── AudioEngine.ts        # Audio playback and caching
│   ├── FirebaseService.ts    # Firebase integration
│   ├── ShareService.ts       # Sharing functionality
│   └── Analytics.ts          # Analytics tracking
├── types/          # TypeScript type definitions
└── utils/          # Utility functions
```

## Database Structure

### Sounds Collection
```typescript
{
  id: string,
  audio_url: string,
  title: string,
  category: string,
  use_count: number,
  share_count: number,
  save_count: number,
  remix_count: number,
  trend_score: number,
  created_at: timestamp
}
```

### Trending Collection
```typescript
{
  hour_timestamp: number,
  sound_ids_array: string[],
  updated_at: timestamp
}
```

## Key Metrics

- **Target Downloads (Month 1)**: 10,000
- **Viral Coefficient Target**: >1.2
- **Average Shares per User**: >3
- **Session Length Target**: >2 minutes
- **D7 Retention Target**: >25%

## Development Phases

### Phase 1: Core MVP (Weeks 1-2)
- [x] React Native project setup
- [x] Single-tap audio playback
- [ ] Basic share video generator
- [ ] Firestore database deployment
- [ ] Initial sound library (100 clips)

### Phase 2: Virality Features (Weeks 3-4)
- [ ] Pre-caching system
- [ ] QR code generator
- [ ] Trending algorithm
- [ ] "Clip of the Hour" feature
- [ ] Anonymous analytics

### Phase 3: Monetization & Polish (Weeks 5-6)
- [ ] Sponsored label system
- [ ] Pro Kit subscription
- [ ] Audio download functionality
- [ ] Sound categories/filters
- [ ] App Store deployment

## Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Test thoroughly
5. Submit a pull request

## License

This project is licensed under the MIT License - see the LICENSE file for details.

## Support

For support, email support@cliptap.app or join our Discord server.