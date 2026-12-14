"use strict";

// ===========================================================================

// First person camera for Mafia 1, made with mafia.camera and the ped head/bone functions.
//
// Toggle it with /firstperson, or the exports setEnabled/isEnabled/toggle.
//
// The camera sits at the local player's eyes (worked out from the neck bone, since the hidden head
// collapses onto it), the head is hidden so the camera doesn't clip into it, and the mouse looks
// around. On foot the player turns with the camera, in a vehicle the mouse looks around inside it.
//
// Other resources can read where the camera looks with the getLookPosition export.

// ===========================================================================

let config = {
	mouseSensitivity: 0.1, // Degrees per mouse unit
	invertMouseY: false,
	fov: 75.0, // Degrees, null keeps the game's
	eyeHeight: 0.14, // Above the neck bone
	eyeForward: 0.1, // In front of the neck bone
	onFootPitchLimit: 80.0,
	vehicleYawLimit: 120.0, // Looking around inside a vehicle, relative to its front
	vehiclePitchLimit: 60.0,

	// While aiming standing up the gun sits below/right of the eyes, so the camera moves to see it.
	// Offsets are added to the normal eye position, relative to where the camera looks.
	aimOffsetEnabled: true,
	aimOffsetWhileCrouched: false, // Crouched aiming already shows the gun
	aimOffsetForward: -0.15, // Negative pulls the camera back
	aimOffsetRight: 0.12,
	aimOffsetUp: -0.06,
	aimOffsetSpeed: 8.0, // How fast the camera moves into and out of the aim position (higher is faster)
	aimTuneCommand: "", // e.g. "fpaim" for /fpaim [forward] [right] [up] to tune the offsets live, "" to disable

	// On-screen readout of the aim state, for tracking down weapon/camera problems
	debugCommand: "", // e.g. "fpdebug" to toggle the readout, "" to disable
	debugPosition: [20, 300],
	debugTextSize: 14,
	debugTextColour: 0xFFFFFFFF,


	toggleCommand: "firstperson",
	lookDistance: 20.0, // How far ahead of the eyes getLookPosition is
};

// ===========================================================================

let enabled = false;
let yaw = 0.0; // Degrees, absolute on foot and relative to the vehicle's front in one
let pitch = 0.0;
let wasInVehicle = false;
let aimBlend = 0.0; // 0 = normal eye position, 1 = full aim offset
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

	if (!gui.cursorEnabled) {
		let mouse = mafia.camera.mouseDelta;
		yaw += mouse.x * config.mouseSensitivity;
		pitch -= mouse.y * config.mouseSensitivity * (config.invertMouseY ? -1 : 1);
	}

	let absoluteYaw;
	if (vehicle != null) {
		mafia.camera.playerTurnEnabled = true;
		yaw = clamp(normaliseAngle(yaw), -config.vehicleYawLimit, config.vehicleYawLimit);
		pitch = clamp(pitch, -config.vehiclePitchLimit, config.vehiclePitchLimit);

		let front = vehicle.rotationFront;
		absoluteYaw = toDegrees(Math.atan2(front.x, front.z)) + yaw;
	} else {
		// The player faces wherever the camera looks, so walking forward goes that way
		mafia.camera.playerTurnEnabled = false;
		yaw = normaliseAngle(yaw);
		pitch = clamp(pitch, -config.onFootPitchLimit, config.onFootPitchLimit);
		localPlayer.heading = toRadians(yaw);
		absoluteYaw = yaw;
	}

	let neck = localPlayer.getBonePosition("neck");
	if (neck == null) {
		return;
	}

	let yawRadians = toRadians(absoluteYaw);
	let pitchRadians = toRadians(pitch);
	let aimTarget = isAimOffsetWanted(vehicle) ? 1.0 : 0.0;
	aimBlend += (aimTarget - aimBlend) * Math.min(1.0, config.aimOffsetSpeed * deltaTime);
	if (Math.abs(aimTarget - aimBlend) < 0.001) {
		aimBlend = aimTarget;
	}

	let forward = config.eyeForward + config.aimOffsetForward * aimBlend;
	let right = config.aimOffsetRight * aimBlend;
	let up = config.eyeHeight + config.aimOffsetUp * aimBlend;

	// Right of the look direction (yaw 0 faces +Z, yaw 90 faces +X)
	let rightX = Math.cos(yawRadians);
	let rightZ = -Math.sin(yawRadians);
	let eye = new Vec3(
		neck.x + Math.sin(yawRadians) * forward + rightX * right,
		neck.y + up,
		neck.z + Math.cos(yawRadians) * forward + rightZ * right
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

if (config.toggleCommand != "") {
	addCommandHandler(config.toggleCommand, function (command, params) {
		setEnabled(!enabled);
		message("First person camera " + (enabled ? "enabled" : "disabled"), COLOUR_WHITE);
	});
}

// ===========================================================================

if (config.aimTuneCommand != "") {
	addCommandHandler(config.aimTuneCommand, function (command, params) {
		let values = (params || "").trim().split(/\s+/).filter(v => v != "").map(Number);
		if (values.length > 0 && values.every(v => isFinite(v))) {
			if (values.length > 0) {
				config.aimOffsetForward = values[0];
			}
			if (values.length > 1) {
				config.aimOffsetRight = values[1];
			}
			if (values.length > 2) {
				config.aimOffsetUp = values[2];
			}
		}
		message("Aim offset: forward " + config.aimOffsetForward + ", right " + config.aimOffsetRight + ", up " + config.aimOffsetUp, COLOUR_WHITE);
	});
}

// ===========================================================================

function formatNumber(value) {
	return (typeof value == "number") ? value.toFixed(3) : String(value);
}

function formatVector(vec) {
	return (vec == null) ? "null" : formatNumber(vec.x) + ", " + formatNumber(vec.y) + ", " + formatNumber(vec.z);
}

function getDebugText() {
	let lines = [
		"first person: " + enabled + "  yaw " + formatNumber(yaw) + "  pitch " + formatNumber(pitch) + "  aimBlend " + formatNumber(aimBlend),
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

if (config.debugCommand != "") {
	addCommandHandler(config.debugCommand, function (command, params) {
		debugEnabled = !debugEnabled;
		message("First person debug " + (debugEnabled ? "enabled" : "disabled"), COLOUR_WHITE);
	});
}

// ===========================================================================

exportFunction("setEnabled", setEnabled);
exportFunction("isEnabled", () => { return enabled; });
exportFunction("toggle", () => { setEnabled(!enabled); return enabled; });
exportFunction("getLookPosition", () => { return (lookPosition != null) ? [lookPosition.x, lookPosition.y, lookPosition.z] : null; }); // [x, y, z] or null

// ===========================================================================
