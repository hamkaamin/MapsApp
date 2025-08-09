import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import MapScreen from './components/MapScreen';
import { FavoritesProvider } from './context/favorites-context';
import { SocialLinksProvider } from './context/social-links-context';

export default function App(): React.JSX.Element {
  return (
    <FavoritesProvider>
      <SocialLinksProvider>
        <View style={styles.container}>
          <MapScreen />
          <StatusBar style="auto" />
        </View>
      </SocialLinksProvider>
    </FavoritesProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});


