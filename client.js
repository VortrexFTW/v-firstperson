"use strict";

// ===========================================================================

// First person camera for Mafia 1, made with mafia.camera and the ped head/bone functions.
//
// There is no command. Other resources turn it on and off with the exports setEnabled/isEnabled/toggle.
//
// The camera sits at the local player's eyes (worked out from the neck bone, since the hidden head
// collapses onto it), the head is hidden so the camera doesn't clip into it, and the mouse looks
// around. On foot the player turns with the camera, in a vehicle the mouse looks around inside it.
// Holding lookBehindKey looks straight back (out the rear windshield in a vehicle) until it's released.
//
// Other resources can read where the camera looks with the getLookPosition export.

// ===========================================================================

let config = {
	mouseSensitivity: 0.1, // Degrees per mouse unit
	invertMouseY: false,
	fov: 75.0, // Degrees, null keeps the game's
	eyeHeight: 0.14, // Above the neck bone, on foot
	vehicleEyeHeight: 0.05, // Above the neck bone, in a vehicle (lower, so low roofs don't block the view)
	vehicleEyeHeightKey: "v.firstPersonHeight", // Element data on a vehicle that replaces vehicleEyeHeight for it (set by the server)
	eyeForward: 0.1, // In front of the neck bone
	onFootPitchLimit: 80.0,
	vehicleYawLimit: 165.0, // Looking around inside a vehicle, relative to its front (165 is far enough to see out the rear windshield)
	vehiclePitchLimit: 60.0,
	vehicleEyeFollowsLook: false, // In a vehicle, false keeps the eye in front of the neck relative to the vehicle, so looking back doesn't move it into the headrest

	// In a vehicle, turning the head moves the eye toward that side, like a real head turning on the neck.
	// Looking back puts the eye over that shoulder, so the headless neck isn't in view.
	// Offsets are relative to the vehicle (right is toward the side being looked at), and blend in as the head turns.
	headTurnOffsetEnabled: true,
	headTurnSideAt90: 0.1, // Sideways when looking straight to the side
	headTurnSideAt180: 0.25, // Sideways when looking straight back (over the shoulder)
	headTurnForwardAt90: 0.0, // Forward when looking straight to the side (negative is back)
	headTurnForwardAt180: 0.05, // Forward when looking straight back, keeps the eye ahead of the headrest
	headTurnUpAt90: 0.0, // Up when looking straight to the side
	headTurnUpAt180: 0.03, // Up when looking straight back, to see over the shoulder
	headTurnLookBehindSide: 1, // Which shoulder the look-behind key looks over: 1 is right, -1 is left

	// Holding this key looks straight back. Mouse look pauses while it's held, and the view goes back to where it was on release.
	lookBehindEnabled: true,
	lookBehindKey: SDLK_z,
	lookBehindInVehicle: true,
	lookBehindOnFoot: true, // The player keeps facing forward, only the camera turns
	lookBehindPitch: 0.0, // Degrees, the view's pitch while looking back

	// While aiming standing up the gun sits below/right of the eyes, so the camera moves to see it.
	// Offsets are added to the normal eye position, relative to where the camera looks.
	aimOffsetEnabled: true,
	aimOffsetWhileCrouched: false, // Crouched aiming already shows the gun
	aimOffsetForward: -0.15, // Negative pulls the camera back
	aimOffsetRight: 0.12,
	aimOffsetUp: -0.06,
	aimOffsetSpeed: 8.0, // How fast the camera moves into and out of the aim position (higher is faster)

	// On-screen readout of the aim state, for tracking down weapon/camera problems (setDebugEnabled export)
	debugPosition: [20, 300],
	debugTextSize: 14,
	debugTextColour: 0xFFFFFFFF,

	lookDistance: 20.0, // How far ahead of the eyes getLookPosition is
};

// ===========================================================================

let enabled = false;
let yaw = 0.0; // Degrees, absolute on foot and relative to the vehicle's front in one
let pitch = 0.0;
let wasInVehicle = false;
let aimBlend = 0.0; // 0 = normal eye position, 1 = full aim offset
let lookingBehind = false;
let debugEnabled = false;
let debugFont = null;

let lookPosition = null; // Where the camera looks, in the world (null while disabled)

// ===========================================================================

function toRadians(degrees) {
	return degrees * (Math.PI / 180.0);
}

function toDegrees(radians) {
	return radians * (180.0 / Math.PI);
}

function clamp(value, min, max) {
	return Math.min(Math.max(value, min), max);
}

function normaliseAngle(degrees) {
	degrees %= 360.0;
	if (degrees > 180.0) {
		degrees -= 360.0;
	} else if (degrees < -180.0) {
		degrees += 360.0;
	}
	return degrees;
}

// ===========================================================================

function resetLook() {
	wasInVehicle = (localPlayer != null && localPlayer.vehicle != null);
	yaw = (localPlayer != null && !wasInVehicle) ? toDegrees(localPlayer.heading) : 0.0;
	pitch = 0.0;
	aimBlend = 0.0;
	lookingBehind = false;
}

function setEnabled(state) {
	state = !!state;
	if (state == enabled) {
		return;
	}

	enabled = state;
	if (enabled) {
		resetLook();
		mafia.camera.scripted = true;
		if (config.fov != null) {
			mafia.camera.fov = config.fov;
		}
		if (localPlayer != null) {
			localPlayer.headVisible = false;
		}
	} else {
		mafia.camera.scripted = false;
		mafia.camera.playerTurnEnabled = true;
		mafia.camera.resetFov();
		if (localPlayer != null) {
			localPlayer.headVisible = true;
		}
		lookPosition = null;
	}
}

// ===========================================================================

function isAimOffsetWanted(vehicle) {
	if (!config.aimOffsetEnabled || vehicle != null || !localPlayer.aiming) {
		return false;
	}
	return config.aimOffsetWhileCrouched || !localPlayer.crouching;
}

function isLookBehindWanted(vehicle) {
	if (!config.lookBehindEnabled || config.lookBehindKey == null || gui.cursorEnabled || !isKeyDown(config.lookBehindKey)) {
		return false;
	}
	return (vehicle != null) ? config.lookBehindInVehicle : config.lookBehindOnFoot;
}

// Eye offset [side, forward, up] for a head turned yaw degrees from the vehicle's front.
// Side is positive to the right. Grows like a head turning on the neck up to 90, then on toward the shoulder up to 180.
function getHeadTurnOffset(yaw) {
	let amount = Math.min(Math.abs(yaw), 180.0);
	let side;
	let forward;
	let up;
	if (amount <= 90.0) {
		let t = Math.sin(toRadians(amount));
		side = config.headTurnSideAt90 * t;
		forward = config.headTurnForwardAt90 * t;
		up = config.headTurnUpAt90 * t;
	} else {
		let t = (amount - 90.0) / 90.0;
		t = t * t * (3.0 - 2.0 * t); // Smoothstep, so it eases in and out of the shoulder position
		side = config.headTurnSideAt90 + (config.headTurnSideAt180 - config.headTurnSideAt90) * t;
		forward = config.headTurnForwardAt90 + (config.headTurnForwardAt180 - config.headTurnForwardAt90) * t;
		up = config.headTurnUpAt90 + (config.headTurnUpAt180 - config.headTurnUpAt90) * t;
	}
	return [(yaw < 0.0) ? -side : side, forward, up];
}

function processFirstPerson(deltaTime) {
	if (localPlayer == null) {
		return;
	}

	// The local player can be recreated (respawn, skin change)
	if (localPlayer.headVisible) {
		localPlayer.headVisible = false;
	}

	let vehicle = localPlayer.vehicle;
	if ((vehicle != null) != wasInVehicle) {
		resetLook();
	}

	lookingBehind = isLookBehindWanted(vehicle);

	if (!gui.cursorEnabled && !lookingBehind) {
		let mouse = mafia.camera.mouseDelta;
		yaw += mouse.x * config.mouseSensitivity;
		pitch -= mouse.y * config.mouseSensitivity * (config.invertMouseY ? -1 : 1);
	}

	let absoluteYaw; // Where the camera looks
	let eyeYaw; // Which way the eye offsets from the neck point
	let frontYaw = 0.0; // The vehicle's front, in a vehicle
	let headTurn = null; // [side, forward, up] relative to the vehicle, in a vehicle
	if (vehicle != null) {
		mafia.camera.playerTurnEnabled = true;
		yaw = clamp(normaliseAngle(yaw), -config.vehicleYawLimit, config.vehicleYawLimit);
		pitch = clamp(pitch, -config.vehiclePitchLimit, config.vehiclePitchLimit);

		let front = vehicle.rotationFront;
		frontYaw = toDegrees(Math.atan2(front.x, front.z));
		absoluteYaw = frontYaw + (lookingBehind ? 180.0 : yaw);
		eyeYaw = (config.vehicleEyeFollowsLook && !lookingBehind) ? absoluteYaw : frontYaw;
		if (config.headTurnOffsetEnabled) {
			headTurn = getHeadTurnOffset(lookingBehind ? 180.0 * (config.headTurnLookBehindSide < 0 ? -1 : 1) : yaw);
		}
	} else {
		// The player faces wherever the camera looks, so walking forward goes that way
		mafia.camera.playerTurnEnabled = false;
		yaw = normaliseAngle(yaw);
		pitch = clamp(pitch, -config.onFootPitchLimit, config.onFootPitchLimit);
		localPlayer.heading = toRadians(yaw);
		absoluteYaw = lookingBehind ? yaw + 180.0 : yaw;
		eyeYaw = yaw;
	}

	let neck = localPlayer.getBonePosition("neck");
	if (neck == null) {
		return;
	}

	let yawRadians = toRadians(absoluteYaw);
	let eyeYawRadians = toRadians(eyeYaw);
	let pitchRadians = toRadians(lookingBehind ? config.lookBehindPitch : pitch);
	let aimTarget = (isAimOffsetWanted(vehicle) && !lookingBehind) ? 1.0 : 0.0;
	aimBlend += (aimTarget - aimBlend) * Math.min(1.0, config.aimOffsetSpeed * deltaTime);
	if (Math.abs(aimTarget - aimBlend) < 0.001) {
		aimBlend = aimTarget;
	}

	let forward = config.eyeForward + config.aimOffsetForward * aimBlend;
	let right = config.aimOffsetRight * aimBlend;
	let eyeHeight = config.eyeHeight;
	if (vehicle != null) {
		// Read every frame, so a change on the server shows right away
		let customEyeHeight = vehicle.getData(config.vehicleEyeHeightKey);
		eyeHeight = (typeof customEyeHeight == "number") ? customEyeHeight : config.vehicleEyeHeight;
	}
	let up = eyeHeight + config.aimOffsetUp * aimBlend;

	// Right of the eye direction (yaw 0 faces +Z, yaw 90 faces +X)
	let rightX = Math.cos(eyeYawRadians);
	let rightZ = -Math.sin(eyeYawRadians);
	let turnX = 0.0;
	let turnY = 0.0;
	let turnZ = 0.0;
	if (headTurn != null) {
		// Relative to the vehicle's front, whichever way the eye itself offsets
		let frontYawRadians = toRadians(frontYaw);
		turnX = Math.cos(frontYawRadians) * headTurn[0] + Math.sin(frontYawRadians) * headTurn[1];
		turnY = headTurn[2];
		turnZ = -Math.sin(frontYawRadians) * headTurn[0] + Math.cos(frontYawRadians) * headTurn[1];
	}
	let eye = new Vec3(
		neck.x + Math.sin(eyeYawRadians) * forward + rightX * right + turnX,
		neck.y + up + turnY,
		neck.z + Math.cos(eyeYawRadians) * forward + rightZ * right + turnZ
	);
	let direction = new Vec3(
		Math.sin(yawRadians) * Math.cos(pitchRadians),
		Math.sin(pitchRadians),
		Math.cos(yawRadians) * Math.cos(pitchRadians)
	);
	mafia.camera.setPositionAndDirection(eye, direction);

	lookPosition = new Vec3(eye.x + direction.x * config.lookDistance, eye.y + direction.y * config.lookDistance, eye.z + direction.z * config.lookDistance);
}

// ===========================================================================

let lastCameraProcessTime = 0;

addEventHandler("OnCameraProcess", function (event) {
	let now = Date.now();
	let deltaTime = (lastCameraProcessTime == 0) ? 0.0 : Math.min(0.1, (now - lastCameraProcessTime) / 1000.0);
	lastCameraProcessTime = now;
	if (!enabled) {
		return;
	}
	processFirstPerson(deltaTime);
});

// ===========================================================================

bindEventHandler("OnResourceReady", thisResource, function (event, resource) {
	if (game.game != 10) {
		event.preventDefault();
		thisResource.stop();
		return false;
	}
});

// ===========================================================================

bindEventHandler("OnResourceStop", thisResource, function (event, resource) {
	setEnabled(false);
});

// ===========================================================================

function formatNumber(value) {
	return (typeof value == "number") ? value.toFixed(3) : String(value);
}

function formatVector(vec) {
	return (vec == null) ? "null" : formatNumber(vec.x) + ", " + formatNumber(vec.y) + ", " + formatNumber(vec.z);
}

function getDebugText() {
	let lines = [
		"first person: " + enabled + "  lookingBehind " + lookingBehind + "  yaw " + formatNumber(yaw) + "  pitch " + formatNumber(pitch) + "  aimBlend " + formatNumber(aimBlend),
	];
	if (localPlayer == null) {
		return lines.join("\n");
	}

	let pose = null;
	try {
		pose = localPlayer.pose;
	} catch (error) {
	}
	lines.push("aiming " + localPlayer.aiming + "  crouching " + localPlayer.crouching + "  heading " + formatNumber(toDegrees(localPlayer.heading)));
	lines.push("pose " + formatVector(pose));
	if (pose != null) {
		let flat = Math.sqrt(pose.x * pose.x + pose.z * pose.z);
		lines.push("pose yaw " + formatNumber(toDegrees(Math.atan2(pose.x, pose.z))) + "  pose pitch " + formatNumber(toDegrees(Math.atan2(pose.y, flat))));
	}
	lines.push("neck " + formatVector(localPlayer.getBonePosition("neck")));
	lines.push("r_hand " + formatVector(localPlayer.getBonePosition("r_hand")));
	lines.push("camera state " + mafia.camera.state + "  fov " + formatNumber(mafia.camera.fov));
	return lines.join("\n");
}

addEventHandler("OnDrawnHUD", function (event) {
	if (!debugEnabled) {
		return;
	}
	if (debugFont == null) {
		debugFont = lucasFont.createDefaultFont(config.debugTextSize, "Arial", "Regular");
		if (debugFont == null) {
			return;
		}
	}
	debugFont.render(getDebugText(), config.debugPosition, game.width, 0.0, 0.0, debugFont.size, config.debugTextColour, false, true, false, true);
});

// ===========================================================================

exportFunction("setEnabled", setEnabled);
exportFunction("isEnabled", () => { return enabled; });
exportFunction("toggle", () => { setEnabled(!enabled); return enabled; });
exportFunction("setAimOffset", (forward, right, up) => { config.aimOffsetForward = forward; config.aimOffsetRight = right; config.aimOffsetUp = up; }); // For tuning the aim offset live
exportFunction("setVehicleEyeHeight", (height) => { config.vehicleEyeHeight = height; }); // For tuning the in-vehicle eye height live (not used in vehicles with vehicleEyeHeightKey data)
exportFunction("isLookingBehind", () => { return lookingBehind; });
exportFunction("setLookBehindKey", (key) => { config.lookBehindKey = key; }); // SDLK_ key code, or null to turn the key off
exportFunction("setDebugEnabled", (state) => { debugEnabled = !!state; });
exportFunction("getLookPosition", () => { return (lookPosition != null) ? [lookPosition.x, lookPosition.y, lookPosition.z] : null; }); // [x, y, z] or null

// ===========================================================================
