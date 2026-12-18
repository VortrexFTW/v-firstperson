# v-firstperson
## First person camera for Mafia 1

**Note: This resource only works in Mafia Connected (Mafia 1). It stops itself on other games.**

### Instructions
* Put the `v-firstperson` resource into your server `resources` folder
* Add the `v-firstperson` resource to your server config and start the server
* Turn it on or off from another client script with `findResourceByName("v-firstperson").exports.toggle();` (there is no command)

### Usage
* The camera sits at the player's eyes and the head is hidden so the camera doesn't clip into it
* On foot, the player turns with the mouse. In a vehicle, the mouse looks around inside it.
* While aiming, the camera moves slightly so the gun can be seen

### Exports (client)
* `setEnabled(state)` = turn first person on or off
* `isEnabled()` = whether first person is on
* `toggle()` = switch first person on or off, returns the new state
* `setAimOffset(forward, right, up)` = change the aim offset live, for tuning it
* `setVehicleEyeHeight(height)` = change the in-vehicle eye height live, for tuning it (not used in vehicles with their own height, see vehicleEyeHeightKey)
* `setDebugEnabled(state)` = turn the on-screen debug readout on or off
* `getLookPosition()` = `[x, y, z]` position the camera is looking at, or `null` while off

### Config
*Configuration is in the `config` object at the top of `client.js`.*
* mouseSensitivity, invertMouseY = mouse look settings
* fov = (Number) camera field of view in degrees, `null` to keep the game's
* eyeHeight, eyeForward = (Number) camera position relative to the neck bone (eyeHeight is on foot only)
* vehicleEyeHeight = (Number) camera height above the neck bone while in a vehicle
* vehicleEyeHeightKey = (String) element data key. Set it on a vehicle with `vehicle.setData("v.firstPersonHeight", height, true)` on the server to give that vehicle its own height
* onFootPitchLimit, vehicleYawLimit, vehiclePitchLimit = (Number) how far the camera can turn, in degrees
* aimOffsetEnabled, aimOffsetWhileCrouched, aimOffsetForward/Right/Up, aimOffsetSpeed = camera offset while aiming
* lookDistance = (Number) how far ahead of the eyes `getLookPosition` is
