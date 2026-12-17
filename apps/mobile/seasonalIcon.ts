import {requireOptionalNativeModule} from 'expo'
import {Platform} from 'react-native'
import {isChristmas} from '@dameeland/core/season'

// Puts the Christmas cap on the Android home-screen icon during the season and takes it off after.
// Needs an APK built with the seasonal-icon module. Older installs don't have it, so this quietly does nothing there.
// The icon only changes when the app is opened, so someone who doesn't open the app after 31 Dec keeps the cap until they do.
const syncLauncherIcon = () => {
  if (Platform.OS !== 'android') return
  try {
    requireOptionalNativeModule<{setChristmas(on: boolean): boolean}>('SeasonalIcon')?.setChristmas(isChristmas())
  } catch {}
}

setTimeout(syncLauncherIcon, 2000)
