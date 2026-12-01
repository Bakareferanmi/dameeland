package expo.modules.seasonalicon

import android.content.ComponentName
import android.content.pm.PackageManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Switches the home-screen icon between the normal one and the Christmas one.
// AndroidManifest.xml has two launcher entries (LauncherDefault, LauncherChristmas); exactly one is enabled at a time.
class SeasonalIconModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("SeasonalIcon")

    // Returns true when the icon was changed, false when it was already right.
    Function("setChristmas") { on: Boolean ->
      switchIcon(on)
    }
  }

  private fun switchIcon(christmas: Boolean): Boolean {
    val context = appContext.reactContext ?: return false
    val packages = context.packageManager
    val normalIcon = ComponentName(context.packageName, "com.dameeland.app.LauncherDefault")
    val christmasIcon = ComponentName(context.packageName, "com.dameeland.app.LauncherChristmas")
    val christmasShowing = packages.getComponentEnabledSetting(christmasIcon) == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
    if (christmasShowing == christmas) return false
    // Turn the new icon on before the old one off, so the app always has a launcher icon.
    packages.setComponentEnabledSetting(
      if (christmas) christmasIcon else normalIcon,
      PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
      PackageManager.DONT_KILL_APP
    )
    packages.setComponentEnabledSetting(
      if (christmas) normalIcon else christmasIcon,
      PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
      PackageManager.DONT_KILL_APP
    )
    return true
  }
}
