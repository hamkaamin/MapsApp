# MapsApp 🗺️

A mobile application built with React Native/Expo that displays Google Maps as the main page with a Node.js backend API.

## Features

- 📍 **Current Location**: Shows user's current location on the map
- 🏷️ **Location Markers**: Tap anywhere on the map to add markers
- ⭐ **Favorites**: Save favorite locations to the backend
- 🔍 **Nearby Places**: View nearby restaurants and places of interest
- 🌐 **Backend API**: Full REST API built with Node.js and Express

## Project Structure

```
MapsApp/
├── frontend/          # React Native/Expo mobile app
│   ├── components/    # Reusable components
│   ├── services/      # API service layer
│   ├── App.js         # Main app component
│   └── package.json   # Frontend dependencies
└── backend/           # Node.js/Express API server
    ├── routes/        # API route handlers
    ├── server.js      # Main server file
    └── package.json   # Backend dependencies
```

## Setup Instructions

### Prerequisites

- Node.js (v16 or higher)
- npm or yarn
- Expo CLI: `npm install -g @expo/cli`
- Google Maps API Key

### 1. Backend Setup

```bash
cd backend

# Install dependencies
npm install

# Create .env file
touch .env
```

Add the following to your `.env` file:
```env
PORT=3000
NODE_ENV=development
GOOGLE_MAPS_API_KEY=your_actual_google_maps_api_key_here
```

```bash
# Start the development server
npm run dev
```

The backend will run on `http://localhost:3000`

### 2. Frontend Setup

```bash
cd frontend

# Install dependencies
npm install
```

**Configure Google Maps API Key:**

1. Replace `YOUR_GOOGLE_MAPS_API_KEY` in `app.json` with your actual Google Maps API key
2. Update both iOS and Android configurations:

```json
{
  "expo": {
    "ios": {
      "config": {
        "googleMapsApiKey": "YOUR_ACTUAL_API_KEY"
      }
    },
    "android": {
      "config": {
        "googleMaps": {
          "apiKey": "YOUR_ACTUAL_API_KEY"
        }
      }
    }
  }
}
```

```bash
# Start the Expo development server
npm start

# Or run on specific platforms
npm run android  # Android emulator
npm run ios      # iOS simulator
npm run web      # Web browser
```

### 3. Get Google Maps API Key

1. Go to [Google Cloud Console](https://console.cloud.google.com/)
2. Create a new project or select existing one
3. Enable these APIs:
   - Maps SDK for Android
   - Maps SDK for iOS
   - Places API
   - Geocoding API
4. Create credentials → API Key
5. Restrict the API key to your app (optional but recommended)

## API Endpoints

The backend provides these REST API endpoints:

- `GET /health` - Health check
- `GET /api/places/nearby` - Get nearby places
- `POST /api/favorites` - Save a favorite location
- `GET /api/favorites` - Get user's favorite locations

## Usage

1. **Location Permission**: The app will request location permission on first launch
2. **Current Location**: Your position will be shown with a blue marker
3. **Add Markers**: Tap anywhere on the map to add a marker and save as favorite
4. **View Places**: Use the "Show Places" button to see nearby restaurants
5. **API Integration**: The app automatically connects to the backend for data

## Development

### Running Both Services

Terminal 1 (Backend):
```bash
cd backend
npm run dev
```

Terminal 2 (Frontend):
```bash
cd frontend
npm start
```

### API Service Configuration

The frontend API service is configured in `frontend/services/api.js`. Update the `BASE_URL` for different environments:

```javascript
const BASE_URL = 'http://localhost:3000'; // Development
// const BASE_URL = 'https://your-deployed-backend.com'; // Production
```

## Troubleshooting

### Common Issues

1. **Maps not loading**: Check your Google Maps API key
2. **API connection failed**: Ensure backend is running on port 3000
3. **Location permission denied**: Enable location services in device settings
4. **Expo modules not found**: Run `npx expo install` to fix compatibility

### Android Development

For Android development, you may need to:
1. Add your SHA-1 fingerprint to Google Cloud Console
2. Configure Android SDK path in your environment

### iOS Development

For iOS development:
1. Ensure Xcode is installed
2. iOS Simulator or physical device is required

## Next Steps

To extend the application, consider adding:

- 🔐 User authentication
- 💾 Database integration (PostgreSQL, MongoDB)
- 🗺️ Directions and navigation
- 📱 Push notifications
- 🎨 Custom map styles
- 🔍 Advanced search functionality

## License

This project is open source and available under the MIT License.