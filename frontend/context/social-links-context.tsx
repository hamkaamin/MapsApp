import React, { createContext, useCallback, useEffect, useMemo, useReducer } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Alert } from 'react-native';
import type { SocialLink } from '../types';

const STORAGE_KEY = 'social-links:v1';

interface State { links: SocialLink[]; isLoading: boolean }
type Action =
  | { type: 'hydrate'; links: SocialLink[] }
  | { type: 'add'; link: SocialLink }
  | { type: 'remove'; id: string };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'hydrate':
      return { ...state, links: action.links || [], isLoading: false };
    case 'add':
      if (state.links.some(l => l.id === action.link.id)) return state;
      return { ...state, links: [...state.links, action.link] };
    case 'remove':
      return { ...state, links: state.links.filter(l => l.id !== action.id) };
    default:
      return state;
  }
}

export interface SocialLinksContextValue {
  links: SocialLink[];
  isLoading: boolean;
  addLink: (input: { placeId: string; url: string; title?: string }) => void;
  removeLink: (id: string) => void;
  getLinksForPlace: (placeId: string) => SocialLink[];
}

export const SocialLinksContext = createContext<SocialLinksContextValue>({
  links: [],
  isLoading: true,
  addLink: () => {},
  removeLink: () => {},
  getLinksForPlace: () => [],
});

function detectPlatform(url: string): SocialLink['platform'] {
  const u = url.toLowerCase();
  if (/instagram\.com\//.test(u)) return 'instagram';
  if (/tiktok\.com\//.test(u)) return 'tiktok';
  if (/youtube\.com\//.test(u) || /youtu\.be\//.test(u)) return 'youtube';
  if (/twitter\.com\//.test(u) || /x\.com\//.test(u)) return 'twitter';
  if (/facebook\.com\//.test(u)) return 'facebook';
  return 'other';
}

function isValidSocialUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (!/^https?:$/.test(parsed.protocol)) return false;
    return /instagram\.com|tiktok\.com|youtube\.com|youtu\.be|twitter\.com|x\.com|facebook\.com/.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function SocialLinksProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(reducer, { links: [], isLoading: true });

  useEffect(() => {
    (async function load() {
      try {
        const json = await AsyncStorage.getItem(STORAGE_KEY);
        const links = json ? JSON.parse(json) as SocialLink[] : [];
        dispatch({ type: 'hydrate', links });
      } catch {
        dispatch({ type: 'hydrate', links: [] });
      }
    })();
  }, []);

  useEffect(() => {
    if (!state.isLoading) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state.links)).catch(() => {});
  }, [state.links, state.isLoading]);

  const addLink = useCallback((input: { placeId: string; url: string; title?: string }) => {
    const { placeId, url, title } = input;
    if (!placeId || !url) return;
    if (!isValidSocialUrl(url)) {
      Alert.alert('Invalid URL', 'Please enter a valid Instagram, TikTok, YouTube, Twitter/X, or Facebook link.');
      return;
    }
    const platform = detectPlatform(url);
    const link: SocialLink = {
      id: `${placeId}:${Date.now()}`,
      placeId,
      url,
      platform,
      title,
      thumbnailUrl: undefined,
      addedAt: new Date().toISOString(),
    };
    dispatch({ type: 'add', link });
  }, []);

  const removeLink = useCallback((id: string) => dispatch({ type: 'remove', id }), []);

  const getLinksForPlace = useCallback((placeId: string) => state.links.filter(l => l.placeId === placeId), [state.links]);

  const value = useMemo(() => ({
    links: state.links,
    isLoading: state.isLoading,
    addLink,
    removeLink,
    getLinksForPlace,
  }), [state.links, state.isLoading, addLink, removeLink, getLinksForPlace]);

  return <SocialLinksContext.Provider value={value}>{children}</SocialLinksContext.Provider>;
}


