import React, { createContext, useCallback, useEffect, useMemo, useReducer } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Favorite } from '../types';

const STORAGE_KEY = 'favorites:v1';

interface State { items: Favorite[]; isLoading: boolean }
type Action = { type: 'hydrate'; items: Favorite[] } | { type: 'add'; item: Favorite } | { type: 'remove'; id: string };

function favoritesReducer(state: State, action: Action): State {
  switch (action.type) {
    case 'hydrate':
      return { ...state, items: action.items || [], isLoading: false };
    case 'add':
      if (state.items.some((f) => f.id === action.item.id)) return state;
      return { ...state, items: [...state.items, action.item] };
    case 'remove':
      return { ...state, items: state.items.filter((f) => f.id !== action.id) };
    default:
      return state;
  }
}

export const FavoritesContext = createContext<{
  items: Favorite[];
  isLoading: boolean;
  addFavorite: (item: Favorite) => void;
  removeFavorite: (id: string) => void;
  isFavorite: (id: string) => boolean;
}>({ items: [], isLoading: true, addFavorite: () => {}, removeFavorite: () => {}, isFavorite: () => false });

export function FavoritesProvider({ children }: { children: React.ReactNode }) {
  const [state, dispatch] = useReducer(favoritesReducer, { items: [], isLoading: true });

  useEffect(() => {
    (async function load() {
      try { const json = await AsyncStorage.getItem(STORAGE_KEY); const items = json ? JSON.parse(json) : []; dispatch({ type: 'hydrate', items }); }
      catch { dispatch({ type: 'hydrate', items: [] }); }
    })();
  }, []);

  useEffect(() => { if (!state.isLoading) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(state.items)).catch(() => {}); }, [state.items, state.isLoading]);

  const addFavorite = useCallback((item: Favorite) => dispatch({ type: 'add', item }), []);
  const removeFavorite = useCallback((id: string) => dispatch({ type: 'remove', id }), []);
  const isFavorite = useCallback((id: string) => state.items.some((f) => f.id === id), [state.items]);

  const value = useMemo(() => ({ items: state.items, isLoading: state.isLoading, addFavorite, removeFavorite, isFavorite }), [state.items, state.isLoading, addFavorite, removeFavorite, isFavorite]);

  return <FavoritesContext.Provider value={value}>{children}</FavoritesContext.Provider>;
}


