import axios from 'axios';

const BASE_URL = 'http://192.168.18.42:3000';

const api = axios.create({ baseURL: BASE_URL, timeout: 10000, headers: { 'Content-Type': 'application/json' } });

export const apiService = {
  getHealth: async (): Promise<any> => {
    try { const response = await api.get('/health'); return response.data; } catch (error: any) { throw new Error(`Health check failed: ${error.message}`); }
  },
  getPlaceDetails: async (placeId: string): Promise<any> => {
    try { const response = await api.get('/api/places/details', { params: { placeId } }); return response.data; } catch (error: any) { throw new Error(`Failed to get place details: ${error.message}`); }
  },
  searchPlace: async (query: string, opts?: { latitude?: number; longitude?: number; radius?: number }): Promise<any> => {
    try {
      const response = await api.get('/api/places/search', { params: { query, ...opts } });
      return response.data;
    } catch (error: any) { throw new Error(`Failed to search place: ${error.message}`); }
  },
  getNearbyPlaces: async (latitude: number, longitude: number, radius = 1000, type?: string): Promise<any> => {
    try {
      const params: any = { latitude, longitude, radius };
      if (type) params.type = type;
      const response = await api.get('/api/places/nearby', { params });
      return response.data;
    } catch (error: any) { throw new Error(`Failed to get nearby places: ${error.message}`); }
  },
  saveFavorite: async (favoriteData: any): Promise<any> => {
    try { const response = await api.post('/api/favorites', favoriteData); return response.data; } catch (error: any) { throw new Error(`Failed to save favorite: ${error.message}`); }
  },
  getFavorites: async (): Promise<any> => {
    try { const response = await api.get('/api/favorites'); return response.data; } catch (error: any) { throw new Error(`Failed to get favorites: ${error.message}`); }
  },
  resolveSocialLink: async (payload: { url: string; latitude?: number; longitude?: number; radius?: number }): Promise<any> => {
    try { const response = await api.post('/api/social/resolve', payload); return response.data; } catch (error: any) { throw new Error(`Failed to resolve social link: ${error.message}`); }
  },
  igKeywords: async (payload: { url: string; limit?: number; debug?: boolean }): Promise<{ keywords: string[]; meta?: any; debug?: any }> => {
    try { const response = await api.post('/api/social/ig/keywords', payload); return response.data; } catch (error: any) { throw new Error(`Failed to extract IG keywords: ${error.message}`); }
  },
};

export default api;


