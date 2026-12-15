import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'ai.violetechoes.kittyplayer',
  appName: 'PAW Player',
  webDir: 'dist',
  android: {
    backgroundColor: '#110d18',
  },
  server: {
    androidScheme: 'https',
  },
}

export default config
