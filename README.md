# v-firstperson
## First person camera for Mafia 1

**Note: This resource only works in Mafia Connected (Mafia 1). It stops itself on other games.**

### Instructions
* Put the `v-firstperson` resource into your server `resources` folder
* Add the `v-firstperson` resource to your server config and start the server
* Use `/firstperson` to turn the first person camera on or off

### Usage
* The camera sits at the player's eyes and the head is hidden so the camera doesn't clip into it
* On foot, the player turns with the mouse. In a vehicle, the mouse looks around inside it.
* While aiming, the camera moves slightly so the gun can be seen

### Exports (client)
* `setEnabled(state)` = turn first person on or off
* `isEnabled()` = whether first person is on
* `toggle()` = switch first person on or off, returns the new state
* `getLookPosition()` = `[x, y, z]` position the camera is looking at, or `null` while off

### Config
*Configuration is in the `config` object at the top of `client.js`.*
* toggleCommand = (String) command to toggle first person
* mouseSensitivity, invertMouseY = mouse look settings
* fov = (Number) camera field of view in degrees, `null` to keep the game's
* eyeHeight, eyeForward = (Number) camera position relative to the neck bone
* onFootPitchLimit, vehicleYawLimit, vehiclePitchLimit = (Number) how far the camera can turn, in degrees
* aimOffsetEnabled, aimOffsetWhileCrouched, aimOffsetForward/Right/Up, aimOffsetSpeed = camera offset while aiming
* aimTuneCommand = (String) e.g. `"fpaim"` to add `/fpaim [forward] [right] [up]` for tuning the aim offset live, `""` to disable
* debugCommand = (String) e.g. `"fpdebug"` to add a command for an on-screen debug readout, `""` to disable
* lookDistance = (Number) how far ahead of the eyes `getLookPosition` is
