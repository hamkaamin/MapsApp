import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { StyleSheet, View } from 'react-native';
import MapScreen from './components/MapScreen';
import { FavoritesProvider } from './context/favorites-context';

export default function App(): React.JSX.Element {
  return (
    <FavoritesProvider>
      <View style={styles.container}>
        <MapScreen />
        <StatusBar style="auto" />
      </View>
    </FavoritesProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});


