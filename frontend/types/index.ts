export interface Coordinates {
  latitude: number;
  longitude: number;
}

export interface Region extends Coordinates {
  latitudeDelta: number;
  longitudeDelta: number;
}

export interface Place extends Coordinates {
  id: string;
  name: string;
  rating?: number;
  totalRatings?: number;
  priceLevel?: number | null;
  address?: string;
  phone?: string;
  isOpen?: boolean | null;
  hours?: string;
  category?: string;
  description?: string;
  type?: string;
}

export interface Favorite extends Coordinates {
  id: string;
  name: string;
  address?: string;
  rating?: number;
}

export interface SocialLink {
  id: string;
  placeId: string;
  url: string;
  platform: 'instagram' | 'tiktok' | 'youtube' | 'twitter' | 'facebook' | 'other';
  title?: string;
  thumbnailUrl?: string;
  addedAt: string;
}

export interface Filters {
  category: 'restaurant' | 'cafe' | 'bakery';
  minRating: number;
  maxDistanceMeters: number;
  sortBy: 'distance' | 'rating' | 'score';
}

export interface ScoredPlace extends Place {
  distanceMeters: number;
  score: number;
}


